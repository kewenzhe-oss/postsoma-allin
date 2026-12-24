"""
ai_action_parser.py — Hardened multi-pass action parser for AI responses.

Pass 1: JSON parse (supports structured JSON output with reasoning/confidence/tags).
Pass 2: Explicit anchor search (matches 'Decision: <ACTION> [amount]' or 'Action: <ACTION>').
Pass 3: Last line decision parse (matches single action on the final line, immune to CoT words).
Pass 4: Emergency safe-action fallback if all passes fail.

Prevents reasoning sentences like "I won't ALL-IN, so I fold" from falsely triggering ALL-IN.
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

    # ── Pass 1: JSON parse ────────────────────────────────────────────────────
    json_result = _try_json_parse(text, valid, available_actions)
    if json_result:
        logger.info("Parser: JSON parse succeeded → %s %s", json_result.action, json_result.amount)
        return json_result

    # ── Pass 2: Explicit anchor search (e.g. 'Decision: CALL') ───────────────
    anchor_result = _try_anchored_parse(text, valid, available_actions)
    if anchor_result:
        logger.info("Parser: anchor parse succeeded → %s %s", anchor_result.action, anchor_result.amount)
        return anchor_result

    # ── Pass 3: Last line decision parse (e.g. final line 'FOLD') ───────────
    last_line_result = _try_last_line_parse(text, valid, available_actions)
    if last_line_result:
        logger.info("Parser: last line parse succeeded → %s %s", last_line_result.action, last_line_result.amount)
        return last_line_result

    # ── Pass 4: Emergency safe fallback ──────────────────────────────────────
    safe = _safe_fallback(valid)
    logger.warning("Parser: emergency fallback → %s", safe)
    return ParseResult(
        action=safe,
        parse_status="emergency_fallback",
        fallback_reason="could not parse response",
    )


# ── Pass 1: JSON ──────────────────────────────────────────────────────────────

def _try_json_parse(
    text: str,
    valid: set,
    available_actions: List[Dict[str, Any]],
) -> Optional[ParseResult]:
    """Attempt to extract and parse a JSON object from the response."""
    obj = None
    decoder = json.JSONDecoder()
    pos = text.find('{')
    while pos != -1:
        try:
            candidate, _ = decoder.raw_decode(text[pos:])
        except ValueError:
            candidate = None
        if isinstance(candidate, dict) and "action" in candidate:
            obj = candidate
            break
        pos = text.find('{', pos + 1)
    if obj is None:
        return None

    raw_action = str(obj.get("action", "")).upper().strip()
    normalized = _normalize_action(raw_action)
    if not normalized or normalized not in valid:
        return None

    amount = _parse_amount(obj.get("amount"), normalized, available_actions)
    raw_confidence = obj.get("confidence")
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
    reason = str(obj.get("reason", ""))[:200]
    tags = [str(t) for t in (obj.get("strategy_tags") if isinstance(obj.get("strategy_tags"), list) else []) if isinstance(t, str)][:5]

    return ParseResult(
        action=normalized,
        amount=amount,
        confidence=confidence,
        confidence_reported=confidence_reported,
        reason=reason,
        strategy_tags=tags,
        parse_status="json_ok",
    )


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
    reason = " ".join(reason_parts).strip()[:220]
    return reason, tags[:4]


# ── Pass 2: Anchor search ─────────────────────────────────────────────────────

def _try_anchored_parse(
    text: str,
    valid: set,
    available_actions: List[Dict[str, Any]],
) -> Optional[ParseResult]:
    """
    Search for lines with explicit decision markers, e.g.:
      'Decision: RAISE 30'
      '**Action**: CALL'
      'Final Decision: ALL_IN'
    Scans from bottom to top so that final conclusion takes precedence.
    """
    lines = [l.strip() for l in text.strip().splitlines() if l.strip()]
    anchor_pattern = re.compile(
        r'(?:DECISION|ACTION|FINAL\s+ACTION|CHOICE|MY\s+MOVE)\s*[:：\-]\s*[*`_]*'
        r'(ALL[-_ ]?IN|RAISE|BET|CALL|CHECK|FOLD)\b[*`_]*(?:\s+to)?(?:\s+[*`_]*\$?(\d+)[*`_]*)?',
        re.IGNORECASE
    )

    for rev_idx, line in enumerate(reversed(lines)):
        line_idx = len(lines) - 1 - rev_idx
        m = anchor_pattern.search(line)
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
                reason, tags = _extract_reason_and_tags(lines, line_idx)
                return ParseResult(
                    action=normalized,
                    amount=amount,
                    reason=reason,
                    strategy_tags=tags,
                    parse_status="anchored_ok",
                )

    return None


# ── Pass 3: Last line parse ───────────────────────────────────────────────────

def _try_last_line_parse(
    text: str,
    valid: set,
    available_actions: List[Dict[str, Any]],
) -> Optional[ParseResult]:
    """
    Check if the last non-empty line contains a single decision action word, e.g.:
      'RAISE 50'
      'FOLD'
      '**CALL**'
    """
    lines = [l.strip() for l in text.strip().splitlines() if l.strip()]
    if not lines:
        return None

    # Inspect up to the last 2 lines in reverse
    start_idx = max(0, len(lines) - 2)
    for idx in range(len(lines) - 1, start_idx - 1, -1):
        line = lines[idx]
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
                return ParseResult(
                    action=normalized,
                    amount=amount,
                    reason=reason,
                    strategy_tags=tags,
                    parse_status="last_line_ok",
                )

    return None


# ── Pass 4: Safe fallback ─────────────────────────────────────────────────────

def _safe_fallback(valid: set) -> str:
    for preferred in ("CHECK", "FOLD", "CALL"):
        if preferred in valid:
            return preferred
    return next(iter(valid))  # last resort: first available


# ── Helpers ───────────────────────────────────────────────────────────────────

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
