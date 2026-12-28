"""Lightweight Indic-script transliteration for learner-facing romanization.

This is a best-effort fallback used only when the model omits romanization for
a language test option. It covers the common Brahmic scripts (Devanagari,
Kannada, Telugu, Tamil, Malayalam, Bengali, Gujarati) well enough to give a
beginner a readable Latin approximation. It is not a scholarly transliterator.
"""

from __future__ import annotations

# Independent vowels (U+0900 block offsets differ per script, so we map by
# Unicode code point ranges for the scripts we support).
_VOWELS = {
    0x0904: "a", 0x0905: "a", 0x0906: "aa", 0x0907: "i", 0x0908: "ee",
    0x0909: "u", 0x090A: "oo", 0x090B: "ri", 0x090C: "li", 0x090D: "e",
    0x090E: "e", 0x090F: "e", 0x0910: "ai", 0x0911: "o", 0x0912: "o",
    0x0913: "o", 0x0914: "au",
}
_CONSONANTS = {
    0x0915: "k", 0x0916: "kh", 0x0917: "g", 0x0918: "gh", 0x0919: "ng",
    0x091A: "ch", 0x091B: "chh", 0x091C: "j", 0x091D: "jh", 0x091E: "ny",
    0x091F: "t", 0x0920: "th", 0x0921: "d", 0x0922: "dh", 0x0923: "n",
    0x0924: "t", 0x0925: "th", 0x0926: "d", 0x0927: "dh", 0x0928: "n", 0x0929: "n",
    0x092A: "p", 0x092B: "ph", 0x092C: "b", 0x092D: "bh", 0x092E: "m",
    0x092F: "y", 0x0930: "r", 0x0931: "r", 0x0932: "l", 0x0933: "l", 0x0934: "zh", 0x0935: "v", 0x0936: "sh",
    0x0937: "sh", 0x0938: "s", 0x0939: "h",
}
_MATRAS = {
    0x093E: "aa", 0x093F: "i", 0x0940: "ee", 0x0941: "u", 0x0942: "oo",
    0x0943: "ri", 0x0946: "e", 0x0947: "e", 0x0948: "ai", 0x094A: "o", 0x094B: "o", 0x094C: "au",
}
_VIRAMA = 0x094D
_ANUSVARA = 0x0902
_VISARGA = 0x0903

# Script block starts (the offset from the Devanagari base for shared letters).
_SCRIPT_BASES = (
    0x0900,  # Devanagari
    0x0980,  # Bengali
    0x0A80,  # Gujarati
    0x0B80,  # Tamil
    0x0C00,  # Telugu
    0x0C80,  # Kannada
    0x0D00,  # Malayalam
)


def _script_base(cp: int) -> int | None:
    for base in _SCRIPT_BASES:
        if base <= cp < base + 0x80:
            return base
    return None


def transliterate(text: str) -> str:
    """Return a readable Latin approximation of an Indic-script string."""
    out: list[str] = []
    chars = list(text)
    for i, ch in enumerate(chars):
        cp = ord(ch)
        base = _script_base(cp)
        if base is None:
            out.append(ch)
            continue
        rel = cp - base
        # Map the script-relative offset back to the Devanagari reference table.
        ref = 0x0900 + rel
        if ref in _VOWELS:
            out.append(_VOWELS[ref])
        elif ref in _CONSONANTS:
            out.append(_CONSONANTS[ref])
            # A consonant carries an inherent "a" unless the next character is
            # a matra (vowel sign), a virama (vowel killer), or another mark.
            nxt = ord(chars[i + 1]) if i + 1 < len(chars) else 0
            nxt_base = _script_base(nxt)
            nxt_ref = 0x0900 + (nxt - nxt_base) if nxt_base is not None else None
            if nxt_ref not in _MATRAS and nxt_ref != _VIRAMA:
                out.append("a")
        elif ref in _MATRAS:
            out.append(_MATRAS[ref])
        elif ref == _VIRAMA:
            # Virama suppresses the inherent vowel; nothing to emit.
            continue
        elif ref == _ANUSVARA:
            out.append("n")
        elif ref == _VISARGA:
            out.append("h")
        elif ref == 0x0901:  # candrabindu
            out.append("n")
        else:
            # Unknown mark in the block — skip it rather than emit garbage.
            continue
    result = "".join(out).strip()
    return result or text
