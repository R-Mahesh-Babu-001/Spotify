"""Everything that runs FFmpeg. Blocking: call it through `asyncio.to_thread`."""

import json
import math
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from app.core.config import Settings

MAX_DURATION_SECONDS = 3 * 60 * 60
MAX_IMAGE_PIXELS = 50_000_000
LOUDNESS = "I=-14:TP=-1.5:LRA=11"
_TIMEOUT_SECONDS = 600


class MediaError(Exception):
    """The file itself is not usable. The message is shown to the person who uploaded it."""


@dataclass(frozen=True)
class AudioInfo:
    demuxer: str
    duration_ms: int
    has_artwork: bool


def sniff_audio(path: Path) -> str:
    """Name the FFmpeg demuxer from the file's first bytes, whatever its name claims."""
    with path.open("rb") as file:
        head = file.read(16)
    if head[:4] == b"fLaC":
        return "flac"
    if head[:4] in {b"RIFF", b"RF64"} and head[8:12] == b"WAVE":
        return "wav"
    if head[4:8] == b"ftyp":
        return "mov"
    if head[:3] == b"ID3" or (len(head) > 1 and head[0] == 0xFF and head[1] & 0xE6 == 0xE2):
        return "mp3"
    raise MediaError("This is not an MP3, WAV, FLAC or M4A file.")


def sniff_image(path: Path) -> str:
    with path.open("rb") as file:
        head = file.read(12)
    if head[:3] == b"\xff\xd8\xff":
        return "jpeg_pipe"
    if head[:8] == b"\x89PNG\r\n\x1a\n":
        return "png_pipe"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "webp_pipe"
    raise MediaError("The artwork is not a JPEG, PNG or WebP image.")


class Ffmpeg:
    def __init__(self, settings: Settings) -> None:
        self._ffmpeg = settings.ffmpeg_path
        self._ffprobe = settings.ffprobe_path

    def _run(self, command: list[str]) -> subprocess.CompletedProcess[str]:
        return subprocess.run(  # noqa: S603 - fixed arguments, no shell
            command,
            capture_output=True,
            encoding="utf-8",
            errors="replace",
            stdin=subprocess.DEVNULL,
            timeout=_TIMEOUT_SECONDS,
            check=False,
        )

    def _input(self, path: Path, demuxer: str) -> list[str]:
        # The demuxer is forced and only local files may be opened, so an upload
        # cannot make FFmpeg read a playlist, another file or the network.
        return ["-protocol_whitelist", "file,pipe", "-f", demuxer, "-i", str(path)]

    def _probe(self, path: Path, demuxer: str) -> dict[str, Any]:
        result = self._run(
            [self._ffprobe, "-v", "error", "-of", "json", "-show_format", "-show_streams"]
            + self._input(path, demuxer)
        )
        if result.returncode != 0:
            raise MediaError("The file is damaged or incomplete.")
        report: dict[str, Any] = json.loads(result.stdout)
        return report

    def inspect_audio(self, path: Path) -> AudioInfo:
        demuxer = sniff_audio(path)
        report = self._probe(path, demuxer)
        streams = report.get("streams", [])
        if not any(s.get("codec_type") == "audio" for s in streams):
            raise MediaError("The file contains no audio.")
        pictures = [s for s in streams if s.get("codec_type") == "video"]
        if any(not s.get("disposition", {}).get("attached_pic") for s in pictures):
            raise MediaError("The file is a video, not a song.")
        seconds = float(report.get("format", {}).get("duration") or 0)
        if seconds < 1:
            raise MediaError("The song is shorter than one second.")
        if seconds > MAX_DURATION_SECONDS:
            raise MediaError("The song is longer than three hours.")
        return AudioInfo(demuxer, round(seconds * 1000), bool(pictures))

    def _loudness_filter(self, path: Path, demuxer: str) -> str | None:
        """Measure first, so the second pass changes the volume without squashing the music."""
        result = self._run(
            [self._ffmpeg, "-hide_banner", "-nostats", *self._input(path, demuxer)]
            + ["-map", "0:a:0", "-af", f"loudnorm={LOUDNESS}:print_format=json", "-f", "null", "-"]
        )
        found = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", result.stderr)
        if result.returncode != 0 or not found:
            raise MediaError("The audio could not be read to the end.")
        measured = json.loads(found.group())
        values = [
            float(measured[name])
            for name in ("input_i", "input_tp", "input_lra", "input_thresh", "target_offset")
        ]
        if not all(math.isfinite(value) for value in values):
            return None  # Silence has no loudness to normalize.
        level, peak, lra, threshold, offset = values
        return (
            f"loudnorm={LOUDNESS}:linear=true:measured_I={level}:measured_TP={peak}"
            f":measured_LRA={lra}:measured_thresh={threshold}:offset={offset}"
        )

    def convert_audio(self, path: Path, demuxer: str, targets: dict[int, Path]) -> int:
        """Create one AAC file per bitrate and return the length in milliseconds."""
        loudness = self._loudness_filter(path, demuxer)
        command = [self._ffmpeg, "-v", "error", "-y", *self._input(path, demuxer)]
        for bitrate, target in targets.items():
            command += ["-map", "0:a:0", "-map_metadata", "-1", "-vn"]
            command += ["-af", loudness] if loudness else []
            command += ["-c:a", "aac", "-b:a", f"{bitrate}k", "-ar", "44100", "-ac", "2"]
            # The index goes first, so playback starts and seeks without the whole file.
            command += ["-movflags", "+faststart", "-f", "ipod", str(target)]
        if self._run(command).returncode != 0:
            raise MediaError("The audio could not be converted.")
        lengths = [self.inspect_audio(target).duration_ms for target in targets.values()]
        return lengths[0]

    def extract_artwork(self, path: Path, demuxer: str, target: Path) -> bool:
        result = self._run(
            [self._ffmpeg, "-v", "error", "-y", *self._input(path, demuxer)]
            + ["-map", "0:v:0", "-frames:v", "1", "-c", "copy", "-f", "image2pipe", str(target)]
        )
        return result.returncode == 0 and target.exists() and target.stat().st_size > 0

    def resize_artwork(self, path: Path, targets: dict[int, Path]) -> None:
        self.resize_image(path, {(size, size): target for size, target in targets.items()})

    def resize_image(self, path: Path, targets: dict[tuple[int, int], Path]) -> None:
        """Fill each size completely. What does not fit is cut off on both sides."""
        demuxer = sniff_image(path)
        streams = self._probe(path, demuxer).get("streams", [])
        width, height = (int(streams[0].get(side) or 0) for side in ("width", "height"))
        if not width or not height or width * height > MAX_IMAGE_PIXELS:
            raise MediaError("The artwork is damaged or too large.")
        command = [self._ffmpeg, "-v", "error", "-y", *self._input(path, demuxer)]
        for (wide, high), target in targets.items():
            fill = f"scale={wide}:{high}:force_original_aspect_ratio=increase:flags=lanczos"
            command += ["-map", "0:v:0", "-frames:v", "1", "-map_metadata", "-1"]
            command += ["-vf", f"{fill},crop={wide}:{high}"]
            command += ["-c:v", "libwebp", "-quality", "82", "-f", "webp", str(target)]
        if self._run(command).returncode != 0:
            raise MediaError("The artwork could not be converted.")
