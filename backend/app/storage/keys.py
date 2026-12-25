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


def replacement(song_id: UUID, upload_id: UUID) -> str:
    # A new name each time, so a late deletion of the last upload cannot hit this one.
    return f"uploads/{song_id}/{upload_id}"


def source_image(image_id: UUID) -> str:
    return f"uploads/images/{image_id}"


def cover_prefix(owner_id: UUID) -> str:
    return f"covers/{owner_id}"


def cover(prefix: str, size: int) -> str:
    return f"{prefix}/{size}.webp"


def wide(prefix: str) -> str:
    """A 16:9 picture, for banners and notifications."""
    return f"{prefix}/wide.webp"


def covers(prefix: str) -> list[str]:
    return [cover(prefix, size) for size in COVER_SIZES.values()]
