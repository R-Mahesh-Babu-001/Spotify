"""Where each file lives in the bucket."""

from uuid import UUID

COVER_SIZES = {"small": 128, "medium": 320, "large": 640}


def source_audio(song_id: UUID) -> str:
    return f"uploads/{song_id}/audio"


def source_artwork(song_id: UUID) -> str:
    return f"uploads/{song_id}/artwork"


def original_audio(song_id: UUID) -> str:
    return f"originals/{song_id}"


def track(song_id: UUID, bitrate: int) -> str:
    return f"tracks/{song_id}/{bitrate}.m4a"


def cover_prefix(owner_id: UUID) -> str:
    return f"covers/{owner_id}"


def cover(prefix: str, size: int) -> str:
    return f"{prefix}/{size}.webp"


def covers(prefix: str) -> list[str]:
    return [cover(prefix, size) for size in COVER_SIZES.values()]
