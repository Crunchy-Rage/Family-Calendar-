"""Tag rules: decide an event's color (and optionally trim its title).

Rules are checked in order and the first enabled rule that matches wins:
  prefix    - title starts with the text ("Johnny" matches "Johnny: Dentist")
  contains  - title contains the text anywhere ("soccer")
  calendar  - event comes from the calendar with this name ("Work")
All matching ignores upper/lower case. If nothing matches, the event uses its
calendar's color.
"""

import re

_SEPARATORS = re.compile(r"^[\s:\-–—|,/]+")


def _starts_with_word(title, word):
    """True if title starts with word and the match ends at a word boundary."""
    if not title.lower().startswith(word.lower()):
        return False
    rest = title[len(word):]
    return rest == "" or not rest[0].isalnum() or not word[-1].isalnum()


def match_rule(rule, title, calendar_name):
    if not rule.get("enabled", True):
        return False
    text = rule["match"]
    t = title.strip()
    kind = rule["type"]
    if kind == "prefix":
        return _starts_with_word(t, text)
    if kind == "contains":
        return text.lower() in t.lower()
    if kind == "calendar":
        return text.strip().lower() == (calendar_name or "").strip().lower()
    return False


def apply_tags(title, calendar_name, calendar_color, rules, default_color="#9aa5b1"):
    """Return (color, display_title, rule_id_or_None)."""
    for rule in rules:
        if match_rule(rule, title, calendar_name):
            shown = title.strip()
            rest = shown[len(rule["match"]):]
            possessive = rest[:1] in ("'", "\u2019")  # "Johnny's party" reads better kept whole
            if rule["type"] == "prefix" and rule.get("strip") and not possessive:
                trimmed = _SEPARATORS.sub("", shown[len(rule["match"]):])
                shown = trimmed or shown
            return rule["color"], shown, rule["id"]
    return calendar_color or default_color, title.strip(), None
