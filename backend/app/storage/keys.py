"""Where each file lives in the bucket."""

from uuid import UUID

COVER_SIZES = {"small": 128, "medium": 320, "large": 640}


def source_audio(song_id: UUID) -> str:
    return f"uploads/{song_id}/audio"


def source_artwork(song_id: UUID) -> str:
    return f"uploads/{song_id}/artwork"


def original_audio(song_id: UUID, version: str | None = None) -> str:
    return f"originals/{song_id}/{version}" if version else f"originals/{song_id}"


def track(song_id: UUID, bitrate: int, version: str | None = None) -> str:
    """Audio that replaces other audio has a version, so the old files stay until it is ready."""
    folder = f"tracks/{song_id}/{version}" if version else f"tracks/{song_id}"
    return f"{folder}/{bitrate}.m4a"


def audio_files(song_id: UUID, version: str | None = None) -> list[str]:
    """Everything that can be made from one uploaded audio file."""
    tracks = [track(song_id, bitrate, version) for bitrate in (128, 256)]
    return [*tracks, original_audio(song_id, version)]


def version_of_upload(source_key: str) -> str | None:
    """The first upload of a song has no version."""
    name = source_key.rsplit("/", 1)[-1]
    return None if name == "audio" else name


def version_of_track(audio_key: str) -> str | None:
    parts = audio_key.split("/")
    return parts[2] if len(parts) == 4 else None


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
