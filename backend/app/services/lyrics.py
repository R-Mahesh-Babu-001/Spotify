"""Lyrics as plain text or LRC, where lines start with a time like [01:23.45]."""

import re

from app.schemas.library import LyricLine

_TIME = re.compile(r"\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]")
_TAG = re.compile(r"^\[([a-z]+):([^\]]*)\]$", re.IGNORECASE)


def _milliseconds(minutes: str, seconds: str, fraction: str | None) -> int:
    return int(minutes) * 60_000 + int(seconds) * 1_000 + int((fraction or "0").ljust(3, "0"))


def parse_lyrics(source: str | None) -> list[LyricLine]:
    offset = 0
    plain: list[LyricLine] = []
    timed: list[tuple[int, str]] = []
    for raw in (source or "").strip().splitlines():
        line = raw.strip()
        if tag := _TAG.match(line):
            if tag[1].lower() == "offset" and re.fullmatch(r"\s*[+-]?\d+\s*", tag[2]):
                offset = int(tag[2])
            continue
        times = []
        # A line that is sung more than once can have several times.
        while found := _TIME.match(line):
            times.append(_milliseconds(found[1], found[2], found[3]))
            line = line[found.end() :].lstrip()
        timed += [(time, line) for time in times]
        plain.append(LyricLine(time_ms=None, text=line))
    if not timed:
        return plain
    # A positive offset makes the lyrics appear sooner.
    return [
        LyricLine(time_ms=max(0, time - offset), text=text)
        for time, text in sorted(timed, key=lambda item: item[0])
    ]
