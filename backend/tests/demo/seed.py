"""Test catalog: the songs, artists and artwork shown in the Stitch design, with generated audio.

Only for tests. Nothing in `app` imports it, and the image does not contain it.

Stitch credits some songs to real musicians. Here those songs belong to fictional artists.
"""

import asyncio
import subprocess
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import UUID, uuid5

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.db.session import Sessions
from app.media.ffmpeg import Ffmpeg
from app.models import (
    Genre,
    HomeSection,
    PlayEvent,
    Playlist,
    PlaylistSong,
    ProcessingStatus,
    PublishStatus,
    SectionKind,
    Song,
    User,
    UserStatus,
)
from app.services.processing import SongProcessor
from app.services.songs import find_or_create_album, find_or_create_artist, search_text
from app.storage import keys
from app.storage.client import ObjectStorage

ARTWORK = Path(__file__).resolve().parent / "artwork"
NAMESPACE = UUID("6f0f7a52-6f1b-4a51-9f0e-0d1f7ad5c3b1")
DEMO_LISTENER = "demo-listener@lowtide.invalid"
_WAV_SECONDS = 40

GENRES = {
    "electronic": "Electronic",
    "ambient": "Ambient",
    "indie": "Indie",
    "jazz": "Jazz",
    "hip-hop": "Hip-Hop",
    "classical": "Classical",
    "synthwave": "Synthwave",
}

# Title, artist, genre, album. Newest release first.
SONGS: list[tuple[str, str, str, str | None]] = [
    ("Eclipse Theory", "Kaelen Vance", "electronic", None),
    ("Monolith", "Kaelen Voss", "electronic", None),
    ("Phase Shift", "Aura Echo", "ambient", None),
    ("Midnight Echoes", "Aria Chen", "electronic", None),
    ("Analog Dreams", "Mara Thorne", "synthwave", None),
    ("Neon Silence", "Soren Lindqvist", "electronic", None),
    ("Cinder & Ash", "Kieran Vale", "indie", None),
    ("Velvet Static", "Sora & Mireille", "electronic", None),
    ("Solaris Drift", "Aura Echo", "ambient", None),
    ("Obsidian Pulse", "Kaelen Voss", "electronic", None),
    ("Amber Horizon", "Soren Vale", "ambient", None),
    ("Nocturne IV", "Dusk Analog", "classical", None),
    ("Midnight Pulse", "Soren Vale", "electronic", None),
    ("Paper Satellites", "Juno & The Pines", "indie", None),
    ("Orbital Planes", "Aura Echo", "ambient", None),
    ("Subzero Static", "Kaelen Voss", "electronic", "Subzero Static"),
    ("Concrete Echoes", "Soren Vale", "electronic", "Concrete Echoes"),
    ("Glass Harbor", "Kieran Vale", "indie", None),
    ("Static Bloom", "Sora & Mireille", "electronic", None),
    ("Ambergris", "Dusk Analog", "ambient", None),
    ("Low Tide", "Nadia Vance", "jazz", None),
    ("Neon Horizon", "Soren Lindqvist", "synthwave", None),
    ("Midnight Telemetry", "Kaelen Vance", "electronic", None),
    ("Midnight Rain", "Nadia Vance", "hip-hop", None),
]
ARTISTS_WITH_ARTWORK = (
    "Aria Chen",
    "Aura Echo",
    "Juno & The Pines",
    "Kaelen Vance",
    "Kaelen Voss",
    "Mara Thorne",
    "Soren Vale",
)
# Made for you shows the last ones first.
PLAYLISTS: list[tuple[str, list[str]]] = [
    ("Analog Warmth", ["Analog Dreams", "Neon Horizon", "Low Tide"]),
    ("Concrete & Reverb", ["Concrete Echoes", "Monolith", "Glass Harbor"]),
    ("Nocturnal Frequencies", ["Midnight Pulse", "Paper Satellites", "Orbital Planes"]),
    ("Deep Focus", ["Solaris Drift", "Phase Shift", "Ambergris", "Nocturne IV"]),
    ("Late Night Drive", ["Midnight Telemetry", "Neon Horizon", "Midnight Rain"]),
    (
        "Nocturne Sessions",
        ["Paper Satellites", "Glass Harbor", "Static Bloom", "Ambergris", "Low Tide"],
    ),
    ("Subtle Frequencies", ["Solaris Drift", "Low Tide", "Phase Shift"]),
    ("Late Night Focus", ["Nocturne IV", "Eclipse Theory", "Amber Horizon"]),
    ("Daily Mix 01", ["Midnight Echoes", "Obsidian Pulse", "Velvet Static", "Cinder & Ash"]),
]
TRENDING = ("Analog Dreams", "Neon Silence", "Cinder & Ash", "Midnight Pulse", "Paper Satellites")
RECENT = (
    "Midnight Echoes",
    "Velvet Static",
    "Solaris Drift",
    "Obsidian Pulse",
    "Amber Horizon",
    "Nocturne IV",
)
# Written for this demo. Times fit the generated songs, which last about 40 seconds.
LYRICS = {
    "Midnight Echoes": """[00:03.00]Streetlights hum a borrowed tune
[00:08.00]Windows hold a paper moon
[00:13.50]Every footstep comes back slow
[00:18.50]Something only midnights know
[00:24.00]
[00:26.00]Echo, echo, lead me round
[00:31.00]Half a word and half a sound
[00:36.00]Leave the morning where it lies""",
    "Paper Satellites": """[00:03.00]We folded up the evening news
[00:08.50]And threw it from the roof
[00:14.00]Paper satellites in twos
[00:19.50]Turning without proof
[00:26.00]Come down, come down
[00:31.00]The kitchen light is on""",
    "Low Tide": """The boats lie down, the water leaves
The harbor learns to breathe
We walk out where the anchors were
And find what waits beneath""",
}
SECTIONS = {
    SectionKind.recently_played: "Recently played",
    SectionKind.made_for_you: "Made for you",
    SectionKind.trending: "Trending now",
    SectionKind.new_releases: "New releases",
}


def demo_id(kind: str, name: str) -> UUID:
    """The same ID every time, so seeding again changes nothing."""
    return uuid5(NAMESPACE, f"{kind}:{name}")


def slug(name: str) -> str:
    return "-".join(name.lower().replace("&", "and").split())


def artwork_file(kind: str, name: str) -> Path:
    return ARTWORK / f"{kind}-{slug(name)}.webp"


def generate_audio(settings: Settings, index: int, target: Path) -> None:
    """A slow chord with a soft pulse. Each song has its own key, chord, tempo and length."""
    root = 110 * 2 ** ((index * 5 % 12) / 12)
    third = (1.2, 1.25)[index % 2]
    beat = 0.5 + (index % 6) * 0.08
    swell = 0.08 + (index % 5) * 0.03
    pad = "+".join(
        f"0.11*sin(2*PI*{root * ratio * detune:.3f}*t)*(0.6+0.4*sin(2*PI*{swell * speed:.3f}*t))"
        for ratio, speed in ((1, 1), (third, 1.3), (1.5, 0.7), (2, 1.9))
        for detune in (1, 1.003)
    )
    pulse = f"0.3*exp(-7*mod(t,{beat:.2f}))*sin(2*PI*{root / 2:.3f}*t)"
    seconds = _WAV_SECONDS + index % 9
    source = f"aevalsrc='{pad}+{pulse}':s=44100:d={seconds}"
    fades = f"afade=in:d=1.5,afade=out:st={seconds - 3}:d=3"
    subprocess.run(
        [settings.ffmpeg_path, "-v", "error", "-y", "-f", "lavfi", "-i", source]
        + ["-af", fades, "-f", "wav", str(target)],
        check=True,
        timeout=120,
    )


class Seeder:
    def __init__(
        self,
        sessions: Sessions,
        storage: ObjectStorage,
        settings: Settings,
        say: Callable[[str], None],
    ) -> None:
        self._sessions = sessions
        self._storage = storage
        self._settings = settings
        self._say = say
        self._ffmpeg = Ffmpeg(settings)
        self._processor = SongProcessor(sessions, storage, settings)

    async def run(self, history_for: str | None = None) -> None:
        with TemporaryDirectory(prefix="lowtide-seed-", ignore_cleanup_errors=True) as folder:
            work = Path(folder)
            async with self._sessions.begin() as session:
                await self._genres(session)
                await self._artists(session)
            await self._covers(work)
            for index, song in enumerate(SONGS):
                await self._song(work, index, *song)
        async with self._sessions.begin() as session:
            await self._playlists(session)
            await self._home(session)
            await self._lyrics(session)
            await self._plays(session, history_for)

    async def _genres(self, session: AsyncSession) -> None:
        for name_slug, name in GENRES.items():
            has_artwork = artwork_file("genre", name).exists()
            genre_id = demo_id("genre", name_slug)
            row = insert(Genre).values(
                id=genre_id,
                name=name,
                slug=name_slug,
                artwork_key=keys.cover_prefix(genre_id) if has_artwork else None,
            )
            await session.execute(row.on_conflict_do_nothing())

    async def _artists(self, session: AsyncSession) -> None:
        for name in sorted({song[1] for song in SONGS}):
            artist = await find_or_create_artist(session, name)
            if name in ARTISTS_WITH_ARTWORK:
                artist.artwork_key = keys.cover_prefix(demo_id("artist", name))

    async def _covers(self, work: Path) -> None:
        wanted = [("genre", name, demo_id("genre", key)) for key, name in GENRES.items()]
        wanted += [("artist", name, demo_id("artist", name)) for name in ARTISTS_WITH_ARTWORK]
        wanted += [("playlist", name, demo_id("playlist", name)) for name, _ in PLAYLISTS]
        for kind, name, owner in wanted:
            source = artwork_file(kind, name)
            prefix = keys.cover_prefix(owner)
            if not source.exists() or await self._storage.head(keys.cover(prefix, 640)):
                continue
            targets = {size: work / f"{size}.webp" for size in keys.COVER_SIZES.values()}
            await asyncio.to_thread(self._ffmpeg.resize_artwork, source, targets)
            for size, path in targets.items():
                await self._storage.upload(path, keys.cover(prefix, size), "image/webp")

    async def _song(
        self, work: Path, index: int, title: str, artist_name: str, genre: str, album: str | None
    ) -> None:
        song_id = demo_id("song", title)
        async with self._sessions.begin() as session:
            existing = await session.get(Song, song_id)
            if existing and existing.processing_status is ProcessingStatus.ready:
                return
            self._say(f"  {index + 1:2}/{len(SONGS)}  {title} - {artist_name}")
            audio = work / "song.wav"
            await asyncio.to_thread(generate_audio, self._settings, index, audio)
            await self._storage.upload(audio, keys.source_audio(song_id), "audio/wav")
            picture = artwork_file("song", title)
            await self._storage.upload(picture, keys.source_artwork(song_id), "image/webp")

            artist = await find_or_create_artist(session, artist_name)
            found = await find_or_create_album(session, artist.id, album) if album else None
            released = datetime.now(UTC).date() - timedelta(days=3 + index * 9)
            if found:
                found.release_date = released
            song = existing or Song(id=song_id)
            song.title = title
            song.artist_id = artist.id
            song.album_id = found.id if found else None
            song.genre_id = demo_id("genre", genre)
            song.release_date = date(released.year, released.month, released.day)
            song.publish_status = PublishStatus.published
            song.processing_status = ProcessingStatus.queued
            song.source_key = keys.source_audio(song_id)
            song.artwork_source_key = keys.source_artwork(song_id)
            song.search_text = search_text(title, artist_name, album, None)
            session.add(song)
        await self._processor.process(song_id)
        async with self._sessions() as session:
            done = await session.get_one(Song, song_id)
            if done.processing_status is not ProcessingStatus.ready:
                msg = f"{title} could not be processed: {done.failure_detail}"
                raise RuntimeError(msg)

    async def _playlists(self, session: AsyncSession) -> None:
        for number, (title, songs) in enumerate(PLAYLISTS):
            # Ordered like time-ordered IDs: the first bytes say which one is newer.
            playlist_id = UUID(int=(number + 1) << 96 | demo_id("playlist", title).int >> 32)
            row = insert(Playlist).values(
                id=playlist_id,
                title=title,
                is_official=True,
                is_public=True,
                artwork_key=keys.cover_prefix(demo_id("playlist", title)),
            )
            await session.execute(row.on_conflict_do_nothing())
            for position, song in enumerate(songs):
                entry = insert(PlaylistSong).values(
                    playlist_id=playlist_id, song_id=demo_id("song", song), position=position
                )
                await session.execute(entry.on_conflict_do_nothing(constraint="pk_playlist_songs"))

    async def _home(self, session: AsyncSession) -> None:
        if await session.scalar(select(HomeSection.id).limit(1)):
            return  # Somebody may have arranged it already.
        for position, (kind, title) in enumerate(SECTIONS.items()):
            session.add(HomeSection(kind=kind, title=title, position=position))

    async def _lyrics(self, session: AsyncSession) -> None:
        for title, lyrics in LYRICS.items():
            song = await session.get(Song, demo_id("song", title))
            if song and song.lyrics is None:
                song.lyrics = lyrics

    async def _plays(self, session: AsyncSession, history_for: str | None) -> None:
        # Nobody can log in to this account: its password hash is not a hash.
        listener = insert(User).values(
            id=demo_id("user", DEMO_LISTENER),
            email=DEMO_LISTENER,
            display_name="Demo listener",
            password_hash="!",
            status=UserStatus.blocked,
        )
        await session.execute(listener.on_conflict_do_nothing())
        now = datetime.now(UTC)
        plays = [
            (demo_id("user", DEMO_LISTENER), title, now - timedelta(hours=1 + rank * 7 + repeat))
            for rank, title in enumerate(TRENDING)
            for repeat in range(3 * (len(TRENDING) - rank) + 2)
        ]
        if history_for:
            user_id = await session.scalar(select(User.id).where(User.email == history_for))
            if user_id is None:
                msg = f"There is no account for {history_for}. Sign up first."
                raise LookupError(msg)
            plays += [
                (user_id, title, now - timedelta(minutes=5 * (rank + 1)))
                for rank, title in enumerate(RECENT)
            ]
        for number, (user_id, title, started_at) in enumerate(plays):
            event_id = demo_id("play", f"{user_id}:{title}:{number}")
            event = insert(PlayEvent).values(
                id=event_id,
                client_event_id=event_id,
                user_id=user_id,
                song_id=demo_id("song", title),
                started_at=started_at,
                played_ms=_WAV_SECONDS * 1000,
                counted=True,
                completed=True,
                source="seed",
            )
            await session.execute(
                event.on_conflict_do_update(
                    index_elements=[PlayEvent.id], set_={"started_at": started_at}
                )
            )
