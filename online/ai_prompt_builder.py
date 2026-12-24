"""
ai_prompt_builder.py — Opponent profile text for the AI decision prompt.

The decision prompt itself lives in poker_ai_engine._build_prompt.
"""


def build_opponent_profile_summary(profile) -> str:
    """
    Convert an OpponentProfile into a compact human-readable string
    suitable for prompt injection.
    """
    if not profile:
        return "Opponent: unknown — no data yet."

    total_actions = (
        profile.raise_count + profile.call_count +
        profile.fold_count + profile.check_count + profile.all_in_count
    )
    if profile.hands_observed < 1 and total_actions < 1 and not profile.recent_notes:
        return "Opponent: unknown — no data yet."

    labels_str = "; ".join(profile.tendency_labels)
    notes_str = ""
    if profile.recent_notes:
        notes_str = " Recent hands: " + " || ".join(profile.recent_notes[-4:]) + "."

    guidance = ""
    if getattr(profile, "adaptation_guidance", ""):
        guidance = f" Adaptation hint: {profile.adaptation_guidance}."

    # The display name is user-controlled text, so it never enters the prompt.
    return (
        f"Opponent: {labels_str}. "
        f"Observed action aggression={profile.aggression_score:.2f} VPIP={profile.looseness_score:.2f}. "
        f"Stats: R={profile.raise_count} C={profile.call_count} "
        f"F={profile.fold_count} Chk={profile.check_count} AI={profile.all_in_count} RiverAgg={getattr(profile, 'river_aggression_count', 0)}. "
        f"Showdown: {profile.showdown_win_count}/{profile.showdown_count} wins."
        f"{notes_str}{guidance}"
    )
