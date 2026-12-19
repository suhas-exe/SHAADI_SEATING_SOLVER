"""Plain-language rule parser (B-11, P2): the regex fallback for `POST /parse-rule`.

Turns "Keep Raju Verma away from Mohan Verma" into
    {"type": "keep_apart", "guestIds": ["G002", "G117"],
     "text": "Keep Raju Verma away from Mohan Verma"}
for the UI to confirm before anything is saved. Returns None when the sentence isn't
understood or a name doesn't pick out exactly one guest: a wrong rule is worse than none.

Names match case-insensitively, as the full name ("raju verma"), a guest id ("G117"), or
a part of a name that only one guest has ("Raju"). Guest ids come back in the order the
sentence names them.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from .model import Guest

MAX_TEXT = 200  # the UI sends one short sentence; refuse essays rather than parse them

KEEP_APART = "keep_apart"
KEEP_TOGETHER = "keep_together"

_VERB = r"(?:keep|seat|put|sit|place)"
_NOT = r"(?:must not|mustn't|should not|shouldn't|cannot|can not|can't|must never|should never)"
_AND = r"(?:and|&)"
_SAME_TABLE = r"(?:at|on) (?:the same|one) table"


@dataclass(frozen=True)
class _Pattern:
    type: str
    prefix: str  # regex before the first name
    sep: str  # regex between the two names
    suffix: str  # regex after the second name


# Tried in order: the "apart" and negated forms first, so "don't seat X with Y" never
# reads as "seat X with Y".
_PATTERNS = [
    # keep X away from Y / keep X apart from Y
    _Pattern(
        KEEP_APART,
        _VERB,
        r"(?:away from|apart from|far from|far away from|separately from|separate from)",
        "",
    ),
    # keep X and Y apart / seat X and Y at different tables
    _Pattern(
        KEEP_APART,
        _VERB,
        _AND,
        r"(?:apart|separately|separate|(?:at|on) (?:different|separate) tables)",
    ),
    # separate X and Y / separate X from Y
    _Pattern(KEEP_APART, r"separate", r"(?:and|&|from)", ""),
    # don't seat X with Y / never put X next to Y
    _Pattern(
        KEEP_APART,
        r"(?:do not|don't|dont|never) " + _VERB,
        r"(?:with|next to|near|beside|together with|alongside|" + _SAME_TABLE + r" as)",
        "",
    ),
    # don't seat X and Y together
    _Pattern(
        KEEP_APART,
        r"(?:do not|don't|dont|never) " + _VERB,
        _AND,
        r"(?:together|" + _SAME_TABLE + r")",
    ),
    # X and Y must not sit together
    _Pattern(
        KEEP_APART,
        "",
        _AND,
        _NOT + r" (?:sit|be seated|be) (?:together|" + _SAME_TABLE + r")",
    ),
    # X must not sit with Y
    _Pattern(
        KEEP_APART,
        "",
        _NOT + r" (?:sit|be seated|be) (?:with|next to|near|beside)",
        "",
    ),
    # keep X with Y / seat X next to Y
    _Pattern(
        KEEP_TOGETHER,
        _VERB,
        r"(?:with|next to|beside|together with|alongside|near|" + _SAME_TABLE + r" as)",
        "",
    ),
    # keep X and Y together
    _Pattern(KEEP_TOGETHER, _VERB, _AND, r"(?:together|" + _SAME_TABLE + r")"),
    # X and Y must sit together
    _Pattern(
        KEEP_TOGETHER,
        "",
        _AND,
        r"(?:must|should) (?:sit|be seated|be) (?:together|" + _SAME_TABLE + r")",
    ),
    # X must sit with Y
    _Pattern(
        KEEP_TOGETHER,
        "",
        r"(?:must|should) (?:sit|be seated|be) (?:with|next to|beside)",
        "",
    ),
]

_COMPILED = [
    (
        p,
        re.compile(
            "^"
            + (p.prefix + " " if p.prefix else "")
            + r"(?P<body>.+?)"
            + (" " + p.suffix if p.suffix else "")
            + "$"
        ),
        re.compile(" " + p.sep + " "),
    )
    for p in _PATTERNS
]


# Words that join a second thing onto a name: a fragment holding one of these next to a
# guest's name is more than one person, or more than one rule.
_CONNECTORS = {"and", "&", "or", "nor", "not", "but", "plus", "also", "with", ";", ","}
_TOKEN = re.compile(r"[a-z0-9']+|[;,&]")


def _fold(text: str) -> str:
    """Lower case, straight apostrophes, no double quotes, single spaces. Applied the
    same way to the sentence and to guest names, so "D\u2019Souza" matches "d'souza"."""
    s = text.lower().replace("\u2019", "'").replace("\u2018", "'")
    s = re.sub(r"[\"\u201c\u201d]", "", s)
    return re.sub(r"\s+", " ", s).strip()


def _normalise(text: str) -> str:
    s = _fold(text)
    s = s.rstrip(".!")
    s = re.sub(r"^please,? ", "", s)
    s = re.sub(r",? please$", "", s)
    return s.strip()


def _clean_name(s: str) -> str:
    return re.sub(r"\s+", " ", s.strip(" ,.;:!?'")).strip()


class _Names:
    """Case-insensitive lookup from a fragment of text to exactly one guest id."""

    def __init__(self, guests: list[Guest]):
        self.by_name: dict[str, list[str]] = {}
        self.by_id: dict[str, str] = {}
        self.names: list[tuple[str, str]] = []  # (folded name, guest id)
        self.words: set[str] = set()  # every word of every guest's name, and every id
        for g in guests:
            low = _clean_name(_fold(g.name))
            self.by_name.setdefault(low, []).append(g.guest_id)
            self.by_id[g.guest_id.lower()] = g.guest_id
            self.names.append((low, g.guest_id))
            self.words.update(_TOKEN.findall(low))
            self.words.add(g.guest_id.lower())

    def _only_one_name(self, fragment: str, name: str) -> bool:
        """True if the words around `name` in `fragment` are plain extras ("uncle"),
        not a connector or another guest ("and his wife", "; keep G001", "not")."""
        rest = re.sub(r"\b" + re.escape(name) + r"\b", " ", fragment, count=1)
        return not any(t in _CONNECTORS or t in self.words for t in _TOKEN.findall(rest))

    def resolve(self, fragment: str) -> str | None:
        f = _clean_name(fragment)
        if not f:
            return None
        exact = self.by_name.get(f)
        if exact:
            return exact[0] if len(exact) == 1 else None
        if f in self.by_id:
            return self.by_id[f]
        # A part of one guest's name ("raju"), or one guest's full name inside the
        # fragment ("uncle raju verma"). Either must point at exactly one guest.
        word = re.compile(r"\b" + re.escape(f) + r"\b")
        hits = {gid for low, gid in self.names if word.search(low)}
        if hits:
            return hits.pop() if len(hits) == 1 else None
        inside = [
            (low, gid) for low, gid in self.names if re.search(r"\b" + re.escape(low) + r"\b", f)
        ]
        if len({gid for _, gid in inside}) != 1:
            return None
        low, gid = inside[0]
        return gid if self._only_one_name(f, low) else None


def parse_rule_text(text: str, guests: list[Guest]) -> dict | None:
    """{"type": "keep_apart" | "keep_together", "guestIds": [a, b], "text": text} or None."""
    if not isinstance(text, str):
        return None
    original = re.sub(r"\s+", " ", text).strip()
    if not original or len(original) > MAX_TEXT:
        return None
    s = _normalise(original)
    names = _Names(guests)

    for pattern, whole, sep in _COMPILED:
        m = whole.match(s)
        if not m:
            continue
        body = m.group("body")
        # Try every place the separator occurs, so a name containing "and" or "with"
        # still splits where both sides are real guests.
        for split in sep.finditer(" " + body + " "):
            left = body[: max(split.start() - 1, 0)] if split.start() else ""
            right = body[split.end() - 1 :]
            a, b = names.resolve(left), names.resolve(right)
            if a and b and a != b:
                return {"type": pattern.type, "guestIds": [a, b], "text": original}
    return None
