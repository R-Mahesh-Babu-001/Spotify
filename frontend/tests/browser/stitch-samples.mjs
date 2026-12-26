/*
 * What the admin screens show in Stitch, in the shape of the API. Only the visual check uses it, to
 * draw Music with the same names and numbers as the design. The app itself never loads this file.
 */
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function adminSamples(now) {
  const ago = (ms) => new Date(now - ms).toISOString();
  let next = 0;
  const id = () => `00000000-0000-4000-8000-${String(++next).padStart(12, '0')}`;
  const day = (back) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now - back * DAY);
  const days = (values) => values.map((value, i) => ({ day: day(values.length - 1 - i), value }));
  const page = (items, more = {}) => ({ items, next_cursor: null, ...more });
  const artist = (name) => ({ id: id(), name });
  const listed = (title, by, plays) => ({
    id: id(),
    title,
    artist: by,
    artwork: null,
    plays,
  });
  const song = (title, by, more = {}) => ({
    id: id(),
    title,
    artist: artist(by),
    album: null,
    genre: null,
    featured_artists: null,
    duration_ms: 222_000,
    release_date: null,
    explicit: false,
    allow_download: true,
    artwork: null,
    plays: 0,
    feature_on_home: false,
    is_playable: true,
    publish_status: 'published',
    publish_at: null,
    processing_status: 'ready',
    failure_code: null,
    failure_detail: null,
    can_retry: false,
    source_filename: null,
    stored_bytes: 1,
    language: null,
    moods: [],
    lyrics: null,
    credits: null,
    created_at: ago(DAY),
    updated_at: ago(DAY),
    ...more,
  });
  const user = (display_name, state, lastSeen, songs_played, listening_ms) => ({
    id: id(),
    display_name,
    email: `${display_name.split(' ')[0].toLowerCase()}.sharma@pulse.audio`,
    role: 'user',
    state,
    created_at: '2025-01-14T06:00:00Z',
    last_active_at: ago(lastSeen),
    songs_played,
    listening_ms,
  });
  const metric = (value, percent) => ({ value, change: percent });
  const catalog = (name, album_count, song_count) => ({
    id: id(),
    name,
    artist: null,
    release_date: null,
    bio: null,
    album_count,
    song_count,
    artwork: null,
  });
  const request = (user_name, song_title, artist_name, message, status, age) => ({
    id: id(),
    kind: 'song',
    status,
    user_name,
    song_id: null,
    song_title,
    artist_name,
    message,
    created_at: ago(age),
  });
  const play = (title, started_at, played_ms, completed) => ({
    id: id(),
    title,
    artist: '',
    artwork: null,
    started_at,
    played_ms,
    completed,
    skipped: !completed,
  });
  const at = (back, clock) => new Date(`${day(back)}T${clock}:00+05:30`).toISOString();
  const member = (display_name, role) => ({
    id: id(),
    display_name,
    email: `${display_name.split(' ')[0].toLowerCase()}@nocturne.fm`,
    role,
  });
  const entry = (actor_name, action, target_name, details, age) => ({
    id: id(),
    actor_name,
    action,
    target_type: 'song',
    target_name,
    details,
    created_at: ago(age),
  });
  const playlist = (title, song_count, age) => ({
    id: id(),
    title,
    description: null,
    is_public: true,
    song_count,
    artwork: null,
    updated_at: ago(age),
  });
  const broadcast = (title, audience, send_at, opened) => ({
    id: id(),
    title,
    body: '',
    audience,
    send_at,
    delivered: true,
    recipients: 1000,
    opened,
  });
  const section = (kind, title, is_enabled, pinned = []) => ({
    id: id(),
    kind,
    title,
    is_enabled,
    pinned,
  });
  // Darker cells of the heatmap were heard more. One value for each three hours.
  const hours = ['01234541', '00123344', '11245541', '01234553', '12345554', '23455543', '12334520'].map((row) =>
    [...row].flatMap((level) => [0, Number(level), 0]),
  );

  const person = user('Ananya Sharma', 'active', 2 * MINUTE, 342, 24.25 * HOUR);
  return {
    person,
    responses: {
      'admin/dashboard': {
        total_users: metric(48_290, 12.4),
        active_users: metric(18_450, 8.1),
        songs_played: metric(142_800, 15.3),
        listening_ms: metric(9_840 * HOUR, 6.7),
        average_ms: metric(32 * MINUTE, 4.2),
        signups: metric(1_284, 18.9),
        plays_per_day: days([14_000, 16_500, 15_400, 20_000, 18_900, 23_100, 24_500]),
        plays_change: 15.3,
        top_songs: [
          listed('Midnight Pulse', 'Soren Vale', 24_180),
          listed('Paper Satellites', 'Juno & The Pines', 19_420),
          listed('Orbital Planes', 'Aura Echo', 15_890),
          listed('Concrete Echoes', 'Soren Vale', 12_340),
          listed('Subzero Static', 'Kaelen Voss', 9_870),
        ],
      },
      'admin/activity': [
        {
          kind: 'played',
          user_id: id(),
          user_name: 'Ananya',
          song_title: 'Midnight Rain',
          at: ago(2 * MINUTE),
        },
        {
          kind: 'played',
          user_id: id(),
          user_name: 'Marcus',
          song_title: 'Paper Satellites',
          at: ago(4 * MINUTE),
        },
        {
          kind: 'signed_up',
          user_id: id(),
          user_name: 'Elena',
          song_title: null,
          at: ago(7 * MINUTE),
        },
      ],
      'admin/analytics': {
        returning: 76.4,
        returning_change: 4.2,
        devices: [
          { device: 'ios', share: 54 },
          { device: 'android', share: 38 },
          { device: 'web', share: 8 },
        ],
        plays_by_hour: hours,
        peak_hour: 20,
        top_genres: [
          { name: 'Electronic', share: 42.8 },
          { name: 'Ambient', share: 28.5 },
          { name: 'Indie', share: 19.2 },
        ],
        top_artists: [
          ['Soren Vale', 'Electronic', 142_800, 18],
          ['Juno & The Pines', 'Indie', 98_400, 11],
          ['Aura Echo', 'Ambient', 84_100, 6],
        ].map(([name, genre, plays, percent]) => ({
          id: id(),
          name,
          genre,
          artwork: null,
          plays,
          change: percent,
        })),
        top_songs: [
          listed('Obsidian Horizon', 'Soren Vale', 48_200),
          listed('Cedar & Static', 'Juno & The Pines', 39_700),
          listed('Stillwater Drift', 'Aura Echo', 31_500),
        ],
        most_skipped: [
          {
            id: id(),
            title: 'Neon Overdrive (Intro)',
            artist: 'Kaelen',
            skips: 6_800,
            rate: 41.2,
          },
          {
            id: id(),
            title: 'White Noise Study',
            artist: 'Aura Echo',
            skips: 4_300,
            rate: 34.8,
          },
        ],
        search_misses: [
          ['synthwave 1984', 412],
          ['acoustic lofi', 328],
          ['dark techno 140bpm', 195],
          ['binaural rain', 147],
        ].map(([term, count]) => ({ term, count })),
      },
      'admin/songs': page(
        [
          song('Midnight Pulse', 'Soren Vale', { plays: 24_180 }),
          song('Paper Satellites', 'Juno & The Pines', { plays: 19_420 }),
          song('Orbital Planes', 'Aura Echo', {
            plays: 15_890,
            publish_status: 'scheduled',
            publish_at: ago(-DAY),
          }),
          song('Subzero Static', 'Kaelen Voss', {
            plays: 9_870,
            publish_status: 'draft',
          }),
          song('Concrete Echoes', 'Soren Vale', {
            plays: 12_340,
            publish_status: 'hidden',
          }),
        ],
        { total: 5 },
      ),
      'admin/users': page([
        person,
        user('Marcus Vance', 'active', 2 * HOUR, 189, 880 * MINUTE),
        user('Elena Rostova', 'new', 0, 12, 48 * MINUTE),
        user('Devon Brooks', 'inactive', 14 * DAY, 64, 250 * MINUTE),
        user('Kaelen Thorne', 'blocked', 20 * DAY, 91, 380 * MINUTE),
      ]),
      [`admin/users/${person.id}`]: {
        ...person,
        status: 'active',
        app_ms: 1_570 * MINUTE,
        average_session_ms: 34 * MINUTE,
        devices: [],
        top_songs: [],
        playlists: [],
        ms_per_day: days([24, 38, 29, 48, 32, 43, 36].map((minutes) => minutes * MINUTE)),
      },
      [`admin/users/${person.id}/plays`]: page([
        play('Midnight Rain', at(0, '23:42'), 228_000, true),
        play('Paper Satellites', at(0, '23:36'), 72_000, false),
        play('Velvet Static', at(0, '22:58'), 245_000, true),
        play('Glass Harbor', at(1, '21:14'), 202_000, true),
      ]),
      'admin/requests/count': { new: 4 },
      'admin/home': {
        sections: [
          section('recently_played', 'Recently Played', true),
          section('made_for_you', 'Made for You', true),
          section('trending', 'Trending Now', true),
          section('new_releases', 'New Releases', false, [
            song('Midnight Pulse', 'Kaelen Vance'),
            song('Paper Satellites', 'Nora & The Echoes', {
              duration_ms: 255_000,
            }),
          ]),
        ],
        banner: {
          title: 'Nocturnal Sessions Vol. 4',
          image: 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=',
          playlist_id: null,
        },
      },
      'admin/catalog/artists': page(
        [
          catalog('Soren Vale', 3, 14),
          catalog('Juno & The Pines', 4, 22),
          catalog('Aura Echo', 2, 9),
          catalog('Kaelen Voss', 5, 31),
        ],
        { total: 4 },
      ),
      'admin/playlists': [
        playlist('Nocturnal Frequencies', 24, 2 * HOUR),
        playlist('Concrete & Reverb', 18, 1.1 * DAY),
        playlist('Analog Warmth', 32, 4 * DAY),
      ],
      'admin/playlists/sample': {
        id: 'sample',
        title: 'Late Night Signals',
        description: 'Nocturnal ambient electronics, analog synths, and late-hour pulse for deep focus.',
        is_public: false,
        song_count: 3,
        artwork: null,
        updated_at: ago(HOUR),
        songs: [
          song('Midnight Pulse', 'Kaelen Vance'),
          song('Paper Satellites', 'Sora & The Echo'),
          song('Orbital Planes', 'Monoframe'),
        ],
      },
      'admin/notifications': [
        broadcast('New Release: Midnight Pulse', 'all', at(0, '14:15'), 684),
        broadcast('Weekly Mixtape: Deep Focus', 'active', ago(5 * DAY), 541),
        broadcast('We Miss You: 30 Days Hi-Res Free', 'inactive', ago(9 * DAY), 318),
      ],
      'admin/requests': page([
        request(
          'Maya Lin',
          'Midnight City (2024 Remaster)',
          'M83',
          'Would love to have the lossless FLAC version of the 2024 remaster added to the synthwave catalog.',
          'new',
          12 * MINUTE,
        ),
        request(
          'Jordan Vance',
          'After Hours (Live at SoFi)',
          'The Weeknd',
          'Requesting the live stadium recording from the recent tour. Currently only the studio album is available.',
          'in_progress',
          HOUR,
        ),
        request(
          'Elena Rostova',
          'Nights',
          'Frank Ocean',
          'Please add the explicit studio master version with synced lyrics support.',
          'new',
          4 * HOUR,
        ),
        request(
          'Devon Brooks',
          'Resonance',
          'HOME',
          'Classic chillwave track missing from the curated late-night focus playlist.',
          'resolved',
          1.2 * DAY,
        ),
      ]),
      'admin/team': [
        member('Alex Mercer', 'owner'),
        member('Elena Vance', 'editor'),
        member('Marcus Chen', 'editor'),
        member('Sora Takahashi', 'viewer'),
      ],
      'admin/audit-log': page([
        entry('Alex M.', 'song.published', 'Midnight Pulse', null, 12 * MINUTE),
        entry('Elena V.', 'artist.updated', 'Aura Echo', null, HOUR),
        entry('Alex M.', 'user.invited', 'Sora Takahashi', { role: 'viewer' }, 3 * HOUR),
      ]),
      'admin/settings': {
        app_name: 'Music',
        logo: null,
        allow_signups: true,
        maintenance_mode: false,
        sends_email: true,
        upload_max_mb: 200,
      },
      'admin/storage': {
        used_bytes: 64.2e9,
        limit_bytes: 100e9,
        warning: false,
        full: false,
        upload_max_mb: 200,
      },
    },
  };
}
