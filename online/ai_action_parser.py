"""
ai_action_parser.py — Hardened multi-pass action parser for AI responses.

Pass 1: Explicit anchor search (matches 'Decision: <ACTION> [amount]' or 'Action: <ACTION>').
Pass 2: Last line decision parse (matches single action on the final line, immune to CoT words).
Pass 3: JSON parse (supports structured JSON output with reasoning/confidence/tags).
Pass 4: Emergency safe-action fallback if all passes fail.

Prevents reasoning sentences like "I won't ALL-IN, so I fold" from falsely triggering ALL-IN.
When a model includes a JSON draft followed by a final explicit decision, the final
decision wins. JSON inside the draft is masked during prose parsing so a key such
as `"reason": "Decision: CALL"` cannot override the actual final line. If several
valid decisions are present, the candidate ending latest in the response wins.
Decision anchors that describe a rejected option are ignored.
"""

import re
import json
import logging
from dataclasses import dataclass, field
from typing import List, Optional, Dict, Any

logger = logging.getLogger(__name__)

# Action normalization table
_NORMALIZE: Dict[str, str] = {
    "ALL_IN":  "ALL_IN",
    "ALL-IN":  "ALL_IN",
    "ALLIN":   "ALL_IN",
    "ALL IN":  "ALL_IN",
    "RAISE":   "RAISE",
    "BET":     "RAISE",
    "CALL":    "CALL",
    "CHECK":   "CHECK",
    "FOLD":    "FOLD",
}


@dataclass
class ParseResult:
    action: str
    amount: Optional[int] = None
    confidence: float = 0.5
    confidence_reported: bool = False
    reason: str = ""
    strategy_tags: List[str] = field(default_factory=list)
    parse_status: str = "ok"          # "json_ok" | "anchored_ok" | "last_line_ok" | "emergency_fallback"
    fallback_reason: Optional[str] = None


def _sanitize_reason(value: Any, limit: int = 220) -> str:
    """Keep model-authored reasoning to one printable line for later prompts."""
    text = re.sub(r"[\x00-\x1f\x7f]+", " ", str(value or ""))
    return " ".join(text.split())[:limit]


def parse_response(
    text: str,
    available_actions: List[Dict[str, Any]],
) -> ParseResult:
    """
    Parse the raw LLM response into a ParseResult.
    Never raises. Always returns a valid action from available_actions.
    """
    if not available_actions:
        return ParseResult(action="FOLD", parse_status="emergency_fallback",
                           fallback_reason="no available actions")

    valid = {a["action"].upper() for a in available_actions}

    # Explicit prose decisions take precedence over structured drafts. This
    # handles models that emit a JSON sketch and then correct themselves.
    prose_text = _mask_action_json_objects(text)

    candidates = [
        _try_anchored_parse(prose_text, valid, available_actions),
        _try_last_line_parse(prose_text, valid, available_actions),
        _try_json_parse(text, valid, available_actions),
    ]
    valid_candidates = [candidate for candidate in candidates if candidate is not None]
    if valid_candidates:
        result, _ = max(valid_candidates, key=lambda candidate: candidate[1])
        logger.info("Parser: %s parse succeeded → %s %s", result.parse_status, result.action, result.amount)
        return result

    # ── Pass 4: Emergency safe fallback ──────────────────────────────────────
    safe = _safe_fallback(valid)
    logger.warning("Parser: emergency fallback → %s", safe)
    return ParseResult(
        action=safe,
        parse_status="emergency_fallback",
        fallback_reason="could not parse response",
    )


# ── Pass 3: JSON ──────────────────────────────────────────────────────────────

def _mask_action_json_objects(text: str) -> str:
    """Blank action-bearing JSON objects while preserving line structure."""
    chars = list(text)
    decoder = json.JSONDecoder()
    search_from = 0

    while search_from < len(text):
        start = text.find("{", search_from)
        if start == -1:
            break
        try:
            candidate, end_offset = decoder.raw_decode(text[start:])
        except (ValueError, RecursionError):
            search_from = start + 1
            continue

        if isinstance(candidate, dict) and "action" in candidate:
            end = start + end_offset
            for index in range(start, end):
                if chars[index] != "\n":
                    chars[index] = " "
            search_from = end
        else:
            search_from = start + 1

    return "".join(chars)


def _try_json_parse(
    text: str,
    valid: set,
    available_actions: List[Dict[str, Any]],
) -> Optional[tuple[ParseResult, int]]:
    """Attempt to extract and parse a JSON object from the response."""
    result = None
    result_end = -1
    decoder = json.JSONDecoder()
    pos = text.find('{')
    while pos != -1:
        try:
            candidate, candidate_end = decoder.raw_decode(text[pos:])
        except ValueError:
            candidate = None
        if isinstance(candidate, dict) and "action" in candidate:
            raw_action = str(candidate.get("action", "")).upper().strip()
            normalized = _normalize_action(raw_action)
            if normalized and normalized in valid:
                amount = _parse_amount(candidate.get("amount"), normalized, available_actions)
                raw_confidence = candidate.get("confidence")
                confidence_reported = (
                    isinstance(raw_confidence, (int, float))
                    and not isinstance(raw_confidence, bool)
                )
                try:
                    confidence = float(raw_confidence if confidence_reported else 0.5)
                except (ValueError, TypeError):
                    confidence = 0.5
                    confidence_reported = False
                confidence = max(0.0, min(1.0, confidence))
                reason = _sanitize_reason(candidate.get("reason"), limit=200)
                raw_tags = candidate.get("strategy_tags")
                tags = [
                    str(tag)
                    for tag in (raw_tags if isinstance(raw_tags, list) else [])
                    if isinstance(tag, str)
                ][:5]
                result = ParseResult(
                    action=normalized,
                    amount=amount,
                    confidence=confidence,
                    confidence_reported=confidence_reported,
                    reason=reason,
                    strategy_tags=tags,
                    parse_status="json_ok",
                )
                result_end = pos + candidate_end
        pos = text.find('{', pos + 1)
    if result is None:
        return None
    return result, result_end


def _extract_reason_and_tags(lines: List[str], decision_line_idx: int) -> tuple[str, List[str]]:
    """Extract concise reasoning and optional tags from lines preceding the final decision."""
    reason_parts: List[str] = []
    tags: List[str] = []
    for idx, line in enumerate(lines):
        if idx == decision_line_idx:
            continue
        cleaned = re.sub(r'[*`_#>]', '', line).strip()
        tag_match = re.match(r'^(?:TAGS|STRATEGY_TAGS)\s*[:：\-]\s*(.+)$', cleaned, re.IGNORECASE)
        if tag_match:
            raw_tags = [t.strip() for t in re.split(r'[,;/|]', tag_match.group(1)) if t.strip()]
            tags.extend(raw_tags[:4])
            continue
        reason_match = re.match(r'^(?:REASON|REASONING|THOUGHT|ANALYSIS|NOTE)\s*[:：\-]\s*(.+)$', cleaned, re.IGNORECASE)
        if reason_match:
            reason_parts.append(reason_match.group(1).strip())
        elif len(lines) <= 4 and not re.match(r'^(?:DECISION|ACTION|FINAL\s+ACTION|CHOICE|MY\s+MOVE)\b', cleaned, re.IGNORECASE):
            reason_parts.append(cleaned)
    reason = _sanitize_reason(" ".join(reason_parts), limit=220)
    return reason, tags[:4]


# ── Pass 2: Anchor search ─────────────────────────────────────────────────────

def _try_anchored_parse(
    text: str,
    valid: set,
    available_actions: List[Dict[str, Any]],
) -> Optional[tuple[ParseResult, int]]:
    """
    Search for lines with explicit decision markers, e.g.:
      'Decision: RAISE 30'
      '**Action**: CALL'
      'Final Decision: ALL_IN'
    Scans from bottom to top so that final conclusion takes precedence.
    """
    lines_with_offsets = _lines_with_offsets(text)
    lines = [line for line, _ in lines_with_offsets]
    anchor_pattern = re.compile(
        r'(?:DECISION|ACTION|FINAL\s+ACTION|CHOICE|MY\s+MOVE)\s*[*`_]*\s*[:：\-]\s*[*`_]*'
        r'(ALL[-_ ]?IN|RAISE|BET|CALL|CHECK|FOLD)\b[*`_]*(?:\s+to)?(?:\s+[*`_]*\$?(\d+)[*`_]*)?',
        re.IGNORECASE
    )

    for rev_idx, line in enumerate(reversed(lines)):
        line_idx = len(lines) - 1 - rev_idx
        line_start = lines_with_offsets[line_idx][1]
        for m in reversed(list(anchor_pattern.finditer(line))):
            absolute_start = line_start + m.start()
            absolute_end = line_start + m.end()
            if _is_negated_decision(text, absolute_start, absolute_end):
                continue
            raw_act = m.group(1).upper().replace("-", "_").replace(" ", "_")
            normalized = _normalize_action(raw_act)
            if normalized and normalized in valid:
                amount = None
                if normalized == "RAISE":
                    raw_amt = m.group(2)
                    if raw_amt:
                        amount = int(raw_amt)
                    amount = _validate_raise_bounds(amount, available_actions)
                reason, tags = _extract_reason_and_tags(lines, line_idx)
                return (
                    ParseResult(
                        action=normalized,
                        amount=amount,
                        reason=reason,
                        strategy_tags=tags,
                        parse_status="anchored_ok",
                    ),
                    absolute_end,
                )

    return None


# ── Pass 3: Last line parse ───────────────────────────────────────────────────

def _try_last_line_parse(
    text: str,
    valid: set,
    available_actions: List[Dict[str, Any]],
) -> Optional[tuple[ParseResult, int]]:
    """
    Check if the last non-empty line contains a single decision action word, e.g.:
      'RAISE 50'
      'FOLD'
      '**CALL**'
    """
    lines_with_offsets = _lines_with_offsets(text)
    lines = [line for line, _ in lines_with_offsets]
    if not lines:
        return None

    # Inspect up to the last 2 lines in reverse
    start_idx = max(0, len(lines) - 2)
    for idx in range(len(lines) - 1, start_idx - 1, -1):
        line = lines[idx]
        line_start = lines_with_offsets[idx][1]
        # Strip common markdown formatting
        cleaned = re.sub(r'[*`_#>]', '', line).strip()
        # Match single action word, optionally followed by an amount
        m = re.match(
            r'^(?:I\s+)?(ALL[-_]?IN|ALL\s+IN|RAISE|BET|CALL|CHECK|FOLD)(?:\s+\$?(\d+))?[.!]?$',
            cleaned,
            re.IGNORECASE
        )
        if m:
            raw_act = m.group(1).upper().replace("-", "_").replace(" ", "_")
            normalized = _normalize_action(raw_act)
            if normalized and normalized in valid:
                amount = None
                if normalized == "RAISE":
                    raw_amt = m.group(2)
                    if raw_amt:
                        amount = int(raw_amt)
                    amount = _validate_raise_bounds(amount, available_actions)
                reason, tags = _extract_reason_and_tags(lines, idx)
                return (
                    ParseResult(
                        action=normalized,
                        amount=amount,
                        reason=reason,
                        strategy_tags=tags,
                        parse_status="last_line_ok",
                    ),
                    line_start + m.end(),
                )

    return None


# ── Pass 4: Safe fallback ─────────────────────────────────────────────────────

def _safe_fallback(valid: set) -> str:
    for preferred in ("CHECK", "FOLD", "CALL"):
        if preferred in valid:
            return preferred
    return next(iter(valid))  # last resort: first available


# ── Helpers ───────────────────────────────────────────────────────────────────

def _lines_with_offsets(text: str) -> List[tuple[str, int]]:
    """Return non-empty stripped lines with their absolute start offsets."""
    lines: List[tuple[str, int]] = []
    offset = 0
    for raw_line in text.splitlines(keepends=True):
        stripped = raw_line.strip()
        if stripped:
            leading_whitespace = len(raw_line) - len(raw_line.lstrip())
            lines.append((stripped, offset + leading_whitespace))
        offset += len(raw_line)
    return lines


_PREFIX_NEGATION = re.compile(
    r"\b(?:consider(?:ed|ing)?|reject(?:ed|ing)?|avoid(?:ed|ing)?|"
    r"declin(?:e|ed|ing)|discard(?:ed|ing)?|dismiss(?:ed|ing)?|"
    r"do\s+not|don't|did\s+not|didn't|will\s+not|won't|"
    r"would\s+not|wouldn't|cannot|can't)\b",
    re.IGNORECASE,
)
_SUFFIX_REJECTION = re.compile(
    r"^(?:(?:but|and|then|however|yet)\s+)?(?:I\s+)?"
    r"(?:reject(?:ed|ing)?|discard(?:ed|ing)?|declin(?:e|ed|ing)|"
    r"dismiss(?:ed|ing)?|avoid(?:ed|ing)?|withdraw(?:n)?|"
    r"backed\s+out|changed\s+my\s+mind|"
    r"will\s+not|won't|would\s+not|wouldn't|"
    r"do\s+not|don't|did\s+not|didn't|not)\b",
    re.IGNORECASE,
)


def _is_negated_decision(text: str, start: int, end: int) -> bool:
    """Detect an anchor that describes a considered or rejected draft action."""
    prefix = text[max(0, start - 160):start]
    prefix_segments = re.split(
        r"(?:[.!?;\n,]|\bbut\b|\bhowever\b|\byet\b)",
        prefix,
        flags=re.IGNORECASE,
    )
    if _PREFIX_NEGATION.search(prefix_segments[-1]):
        return True

    suffix = text[end:end + 120]
    suffix = re.split(r"[.!?;\n]", suffix, maxsplit=1)[0].strip()
    return bool(suffix and _SUFFIX_REJECTION.match(suffix))


def _normalize_action(raw: str) -> Optional[str]:
    """Normalize action string to canonical form, or None if unrecognized."""
    clean = re.sub(r'[^A-Z_\- ]', '', raw.upper().strip())
    clean = clean.replace("-", "_").replace(" ", "_")
    return _NORMALIZE.get(clean)


def _parse_amount(
    raw_amount: Any,
    action: str,
    available_actions: List[Dict[str, Any]],
) -> Optional[int]:
    """Parse and clamp RAISE amount. Returns None for non-RAISE actions."""
    if action != "RAISE":
        return None
    if raw_amount is None:
        return None
    try:
        amount = int(raw_amount)
    except (ValueError, TypeError):
        return None
    return _validate_raise_bounds(amount, available_actions)


def _validate_raise_bounds(amount: Optional[int], available_actions: List[Dict[str, Any]]) -> Optional[int]:
    """Return the amount if it is within [min_amount, max_amount], else None (never silently adjusts)."""
    if amount is None:
        return None
    for a in available_actions:
        if a["action"] == "RAISE":
            lo = a.get("min_amount") or 0
            hi = a.get("max_amount") or amount
            return amount if lo <= amount <= hi else None
    return amount
