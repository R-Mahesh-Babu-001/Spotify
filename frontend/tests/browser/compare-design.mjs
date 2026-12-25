/*
 * Compares each page with its saved Stitch design, both filled with the same seeded content, and
 * saves "design | Mahesh Music | difference" images in screenshots/. Also checks every page at other
 * widths for broken layouts and accessibility. Needs the API (seeded) and `npm run dev`, plus a
 * listener on that database (`python -m tests.demo --history-for EMAIL` in backend gives it recent songs):
 *
 *   COMPARE_EMAIL=... COMPARE_PASSWORD=... npm run compare              (all pages)
 *   COMPARE_EMAIL=... COMPARE_PASSWORD=... npm run compare -- search    (one page)
 *
 * Admin pages also need COMPARE_ADMIN_EMAIL and COMPARE_ADMIN_PASSWORD of an owner. For the picture
 * beside Stitch they show the names and numbers of Stitch; at the other widths, the real data.
 * ONLY_DESIGN=1 leaves out the other widths. SHIFTS=1 lists the texts that moved or look different.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { AxeBuilder } from '@axe-core/playwright';
import { chromium } from '@playwright/test';
import { onlyTestData } from './guard.mjs';
import { adminSamples } from './stitch-samples.mjs';

const base = process.env.BASE_URL ?? 'http://localhost:5173';
await onlyTestData();
const { COMPARE_EMAIL: email, COMPARE_PASSWORD: password } = process.env;
if (!email || !password) throw new Error('Set COMPARE_EMAIL and COMPARE_PASSWORD');
const { COMPARE_ADMIN_EMAIL: adminEmail, COMPARE_ADMIN_PASSWORD: adminPassword } = process.env;
const only = process.argv.slice(2);

const EVENING = new Date().setHours(20, 0, 0, 0);
const PLAYED = 0.428; // as drawn in Stitch
const CHANNEL_TOLERANCE = 24;
const CURRENT = 'Paper Satellites';

await mkdir('screenshots', { recursive: true });
const browser = await chromium.launch({
  channel: process.env.PW_CHANNEL ?? 'msedge',
});

// Seeded content, for both sides of the comparison.
const signIn = await browser.newContext();
const login = await signIn.request.post(`${base}/api/v1/auth/login`, {
  data: { email, password },
});
if (!login.ok()) throw new Error(`Login failed: ${login.status()}`);
const session = await login.json();
let owner = null;
if (adminEmail && adminPassword) {
  const response = await signIn.request.post(`${base}/api/v1/auth/login`, {
    data: { email: adminEmail, password: adminPassword },
  });
  if (!response.ok()) throw new Error(`Admin login failed: ${response.status()}`);
  owner = await response.json();
}
const send = (method, path, data) =>
  signIn.request.fetch(`${base}/api/v1/${path}`, {
    method,
    data,
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
const get = async (path) => {
  const response = await signIn.request.get(`${base}/api/v1/${path}`, {
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (!response.ok()) throw new Error(`${path}: ${response.status()}`);
  return response.json();
};
// Library needs something to show.
const everything = (await get('songs')).items;
if ((await get('library')).filter(({ kind }) => kind === 'playlist').length < 2) {
  for (const [title, from] of [
    ['Late Night Drive', 0],
    ['Deep Focus', 5],
  ]) {
    const { id } = await (await send('POST', 'playlists', { title })).json();
    for (const { id: songId } of everything.slice(from, from + 5))
      await send('POST', `playlists/${id}/songs`, { song_id: songId });
  }
  for (const { id } of everything.slice(0, 6)) await send('PUT', `likes/${id}`);
}
const [home, genres, current, artist, other, playlistCard, library] = await Promise.all([
  get('home'),
  get('genres'),
  get(`search?q=${encodeURIComponent(CURRENT)}`).then((found) => found.songs[0]),
  get('search?q=aria').then((found) => found.artists[0]),
  get('search?q=neon%20horizon').then((found) => found.songs[0]),
  get('home').then((sections) => sections.flatMap((section) => section.playlists)[0]),
  get('library'),
]);
const mostHeard = home.flatMap((section) => section.songs).find((item) => item.title === 'Midnight Echoes');
const playlist = await get(`playlists/${playlistCard.id}`);
const adminGet = async (path) =>
  (
    await signIn.request.get(`${base}/api/v1/admin/${path}`, {
      headers: { Authorization: `Bearer ${owner.access_token}` },
    })
  ).json();
const someSong = owner && (await adminGet('songs?limit=1')).items[0];
const someUser = owner && (await adminGet(`users?q=${encodeURIComponent(email)}`)).items[0];
await signIn.close();

const homeContent = {};
for (const section of home) {
  for (const item of section.songs)
    homeContent[item.title] = {
      subtitle: item.artist.name,
      image: item.artwork,
    };
  for (const list of section.playlists) homeContent[list.title] = { subtitle: list.subtitle, image: list.artwork };
}
const recents = [
  {
    kind: 'artist',
    id: artist.id,
    title: artist.name,
    detail: '',
    image: artist.artwork,
  },
  {
    kind: 'song',
    id: other.id,
    title: other.title,
    detail: other.artist.name,
    image: other.artwork,
  },
];
const time = (ms) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
// Whole seconds, because the seek bar moves in seconds.
const position = (item) => Math.round((item.duration_ms * PLAYED) / 1000) * 1000;
const listed = library.filter(({ kind }) => kind === 'playlist' || kind === 'liked');

/*
 * `fill` runs in the Stitch page and puts the seeded content into its own markup, without touching
 * its styles. `hide` lists what only one side has. The player and navigation are drawn a little
 * differently on every Stitch page; Mahesh Music has one version, from Home, so only Home compares them.
 */
const shell = {
  design: ['body > nav', 'nav', '.fixed'],
  app: ['nav', 'section[aria-label="Now playing"]'],
};
const pages = {
  home: {
    path: '/',
    design: 'home-mobile',
    data: homeContent,
    song: mostHeard,
    fill: (songs) => {
      for (const element of document.querySelectorAll('span, p')) {
        const item = songs[element.textContent.trim()];
        if (!item) continue;
        const image = element.closest('.rounded-xl')?.querySelector('img');
        // The file the browser would choose for this size.
        if (image && item.image) image.src = image.clientWidth <= 128 ? item.image.small : item.image.medium;
        if (element.tagName === 'P' && element.nextElementSibling)
          element.nextElementSibling.textContent = item.subtitle;
      }
    },
  },
  search: {
    path: '/search',
    design: 'search-mobile',
    hide: shell,
    data: { recents, genres },
    fill: ({ recents: items, genres: all }) => {
      const rows = [...document.querySelectorAll('.recent-item')];
      rows.forEach((row, i) => {
        const item = items[i];
        if (!item) return row.remove();
        row.querySelector('img').src = item.image?.small ?? '';
        const [title, detail] = row.querySelectorAll('p');
        title.textContent = item.title;
        detail.textContent = [item.kind[0].toUpperCase() + item.kind.slice(1), item.detail].filter(Boolean).join(' • ');
      });
      const grid = document.querySelector('main section:last-of-type .grid');
      const tile = grid.firstElementChild;
      grid.replaceChildren(
        ...all.map((genre) => {
          const copy = tile.cloneNode(true);
          copy.querySelector('span').textContent = genre.name;
          if (genre.artwork) copy.querySelector('img').src = genre.artwork.small;
          else copy.querySelector('img').remove();
          return copy;
        }),
      );
    },
  },
  library: {
    path: '/library?sort=title',
    design: 'library-mobile',
    hide: shell,
    data: listed.toSorted((a, b) => a.title.localeCompare(b.title)),
    fill: (items) => {
      const list = document.querySelector('#library-list');
      const row = list.firstElementChild;
      list.replaceChildren(
        ...items.map((item) => {
          const copy = row.cloneNode(true);
          copy.querySelector('img').src = item.artwork?.small ?? '';
          const [title, detail] = copy.querySelectorAll('p');
          title.textContent = item.title;
          detail.textContent = `Playlist • ${item.song_count} ${item.song_count === 1 ? 'song' : 'songs'}`;
          return copy;
        }),
      );
      document.querySelector('#item-count').textContent = `${items.length} ${items.length === 1 ? 'item' : 'items'}`;
      document.querySelector('#sort-label').textContent = 'Alphabetical';
      // This Stitch file forgot to load the font of the design.
      document.body.style.fontFamily = "'Plus Jakarta Sans', sans-serif";
    },
  },
  playlist: {
    path: `/playlist/${playlist.id}`,
    design: 'playlist-mobile',
    hide: shell,
    data: {
      ...playlist,
      songs: playlist.songs.map((item) => ({
        ...item,
        time: time(item.duration_ms),
      })),
    },
    fill: ({ title, artwork, songs }) => {
      const main = document.querySelector('main');
      main.querySelector('h1').textContent = title;
      const minutes = Math.max(1, Math.round(songs.reduce((sum, item) => sum + item.duration_ms, 0) / 60_000));
      main.querySelector('h1').parentElement.querySelector('p').textContent = `${songs.length} songs • ${minutes} min`;
      main.querySelector('img').src = (artwork ?? songs[0].artwork).large;
      const names = [...main.querySelectorAll('img')].slice(1).map((image) => {
        let row = image;
        while (row.querySelectorAll('button').length < 2) row = row.parentElement;
        return row;
      });
      const plain =
        names.find((row) => !row.querySelector('.text-primary-container, [data-icon="equalizer"]')) ?? names[0];
      plain.parentElement.replaceChildren(
        ...songs.map((item) => {
          const copy = plain.cloneNode(true);
          copy.querySelector('img').src = item.artwork.small;
          const [name, detail] = copy.querySelectorAll('h3, p');
          name.textContent = item.title;
          detail.textContent = `${item.artist.name} • ${item.time}`;
          return copy;
        }),
      );
    },
  },
  'now-playing': {
    path: '/now-playing',
    design: 'now-playing-mobile',
    data: {
      ...current,
      source: CURRENT,
      played: time(position(current)),
      length: time(current.duration_ms),
      percent: (position(current) / current.duration_ms) * 100,
    },
    fill: (data) => {
      document.querySelector('main h1, h1').textContent = data.title;
      document.querySelector('h1').nextElementSibling.textContent = data.artist.name;
      document.querySelector('img').src = data.artwork.large;
      for (const element of document.querySelectorAll('header span, header p, header div')) {
        if (element.children.length === 0 && element.textContent.trim() === 'Late Night Signals')
          element.textContent = data.source;
        if (element.children.length === 0 && /playing from playlist/i.test(element.textContent))
          element.textContent = 'PLAYING SONG';
      }
      const elapsed = document.querySelector('#elapsed-time');
      document.querySelector('#seek-fill').style.width = document.querySelector('#seek-thumb').style.left =
        `${data.percent}%`;
      elapsed.textContent = data.played;
      elapsed.nextElementSibling.textContent = data.length;
      for (const icon of document.querySelectorAll('[data-icon="play_arrow"]')) icon.textContent = 'pause';
    },
  },
  // Not designed in Stitch. Checked for layout and accessibility only.
  results: { path: '/search?q=midnight' },
  'library-songs': { path: '/library?show=songs' },
  recent: { path: '/recent' },
  downloads: {
    path: '/downloads',
    prepare: async (page) => {
      await page.goto(`${base}/playlist/${playlist.id}`);
      await page.getByRole('button', { name: /^Download / }).click();
      await page.getByRole('button', { name: /^Remove downloads of/ }).waitFor();
      await page.goto(`${base}/downloads`);
      await page.getByRole('list', { name: 'Downloaded songs' }).waitFor();
    },
  },
  artist: { path: `/artist/${artist.id}` },
  profile: { path: '/profile' },
  privacy: { path: '/privacy' },
  login: { path: '/login', guest: true },
  signup: { path: '/signup', guest: true },
  notifications: { path: '/notifications' },
};

const samples = adminSamples(EVENING);
/** `sample` is the address with the content of Stitch, when it differs. `texts` changes words on the Stitch side. */
const admin = (path, design, { texts = {}, ...more } = {}) => ({
  path: `/admin${path}`,
  admin: true,
  design: `admin-${design}-mobile`,
  data: texts,
  fill: (words) => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const word = words[walker.currentNode.textContent.trim()];
      if (word !== undefined) walker.currentNode.textContent = word;
    }
    for (const field of document.querySelectorAll('input')) if (field.value === 'Music') field.value = 'Mahesh Music';
  },
  ...more,
});
// These Stitch pages draw the upload button small. Mahesh Music has one bar, with the raised button.
const plainBar = {
  hide: {
    design: ['body > nav', 'nav'],
    app: ['nav[aria-label="Admin navigation"]'],
  },
};
if (owner) {
  Object.assign(pages, {
    'admin-dashboard': admin('', 'dashboard', {
      texts: { 'Real-time': 'Every minute' },
    }),
    'admin-analytics': admin('/analytics', 'analytics', {
      ...plainBar,
      texts: { 'Monthly streams': 'Growth' },
    }),
    'admin-songs': admin('/songs', 'songs'),
    'admin-song': { path: `/admin/songs/${someSong.id}`, admin: true },
    'admin-upload': admin('/upload', 'upload-song', {
      // The chosen file, which the page only shows after choosing one.
      leaveOut: {
        design: ['main section div:has(> div button:has-text("play_arrow"))'],
      },
      prepare: async (page) => {
        await page.getByRole('button', { name: 'Nocturnal' }).click();
        await page.getByRole('switch', { name: 'Feature on Home' }).click();
      },
    }),
    'admin-users': admin('/users', 'users'),
    'admin-user': admin(`/users/${someUser.id}`, 'user-details', {
      ...plainBar,
      sample: `/admin/users/${samples.person.id}`,
    }),
    'admin-more': admin('/more', 'more'),
    'admin-home': admin('/home', 'home-manager', plainBar),
    'admin-catalog': admin('/catalog/artists', 'catalog', plainBar),
    'admin-playlists': admin('/playlists', 'playlists', {
      ...plainBar,
      // Stitch has no way to add songs or to publish.
      leaveOut: {
        app: ['button:text-is("Add songs")', 'label:has-text("Visible to listeners")', 'button[aria-label^="Delete"]'],
      },
      sample: '/admin/playlists?edit=sample',
    }),
    'admin-notifications': admin('/notifications', 'notifications', {
      ...plainBar,
      leaveOut: { app: ['p:has-text("For now it arrives")'] },
      texts: { SoundPulse: 'Mahesh Music' },
      prepare: async (page) => {
        await page.getByRole('textbox', { name: 'Title' }).fill('New Release: Midnight Pulse');
        await page
          .getByRole('textbox', { name: 'Message' })
          .fill('Stream the latest nocturnal synthwave EP in lossless spatial audio.');
      },
    }),
    'admin-requests': admin('/requests', 'requests-reports', plainBar),
    'admin-roles': admin('/roles', 'roles', {
      ...plainBar,
      leaveOut: { app: ['li:has-text("Help listeners")'] },
      texts: { '3 active roles': '3 roles', '5 members': '4 members' },
    }),
    'admin-settings': admin('/settings', 'settings', plainBar),
  });
} else {
  console.log('Admin pages are skipped: COMPARE_ADMIN_EMAIL and COMPARE_ADMIN_PASSWORD are not set.');
}

async function openApp(
  { path, guest, song = current, admin: isAdmin, sample, prepare, design },
  width,
  height,
  likeStitch = false,
) {
  const context = await browser.newContext({
    viewport: { width, height },
    reducedMotion: 'reduce',
  });
  context.setDefaultTimeout(15_000);
  // One login for everything: logins are rate limited, and a refresh token works only once.
  await context.route('**/api/v1/auth/refresh', (route) =>
    guest
      ? route.fulfill({
          status: 401,
          json: { code: 'unauthorized', detail: '' },
        })
      : route.fulfill({ json: isAdmin ? owner : session }),
  );
  // Looking at pages is not listening.
  await context.route('**/api/v1/events', (route) => route.fulfill({ status: 204 }));
  if (isAdmin && likeStitch) {
    await context.route(/\/api\/v1\/(admin\/|notifications\/unread)/, (route) => {
      const name = new URL(route.request().url()).pathname.replace('/api/v1/', '');
      // Some pages of Stitch show the dot of the bell, others don't. Without it, the page is the same.
      const json = name === 'notifications/unread' ? { count: 0 } : samples.responses[name];
      return json ? route.fulfill({ json }) : route.continue();
    });
  }
  const page = await context.newPage();
  const problems = [];
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type()) && !(guest && message.text().includes('401')))
      problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(String(error)));
  await page.clock.setFixedTime(EVENING);
  await page.addInitScript(
    ({ userId, tracks, positionMs, searches }) => {
      // The song really loads, but stands still, so that every picture is the same.
      const NativeAudio = window.Audio;
      window.Audio = function Audio() {
        const audio = new NativeAudio();
        audio.play = async () => {
          audio.dispatchEvent(new Event('playing'));
        };
        window.testAudio = audio;
        return audio;
      };
      const queue = {
        userId,
        tracks,
        originalOrder: null,
        index: 0,
        repeat: 'off',
        positionMs,
        source: { kind: 'song', id: tracks[0].id, title: tracks[0].title },
      };
      localStorage.setItem('lowtide-data', '2'); // Or the app removes the rest: lib/old-data.ts
      localStorage.setItem('lowtide-player', JSON.stringify(queue));
      localStorage.setItem(`lowtide-searches:${userId}`, JSON.stringify(searches));
    },
    {
      userId: session.user.id,
      positionMs: position(song),
      tracks: [song, other].map((item) => ({
        id: item.id,
        title: item.title,
        artists: [item.artist],
        album: item.album,
        durationMs: item.duration_ms,
        explicit: item.explicit,
        available: true,
        artwork: null,
      })),
      searches: recents.map(({ kind, id, title, detail }) => ({
        kind,
        id,
        title,
        detail,
      })),
    },
  );
  await page.goto(base + ((likeStitch && sample) || path), {
    waitUntil: 'networkidle',
  });
  await page.locator('h1').first().waitFor();
  if (likeStitch || !design) await prepare?.(page);
  if (!guest && !isAdmin && path !== '/privacy') {
    await page.getByRole('button', { name: 'Play', exact: true }).first().click();
    await page.waitForFunction(() => window.testAudio.readyState >= 1 && !window.testAudio.seeking);
    await page.waitForLoadState('networkidle');
  }
  await page.evaluate(() => document.activeElement?.blur());
  await page.mouse.move(0, 0);
  await page.evaluate(async () => {
    await document.fonts.ready;
    for (const image of document.images) image.loading = 'eager';
    await Promise.all([...document.images].map((image) => image.decode().catch(() => undefined)));
  });
  return { page, context, problems };
}

// Shared, so that the fonts on the web are fetched only once.
const designs = await browser.newContext({ reducedMotion: 'reduce' });

async function openDesign({ design, data, fill }, width, height) {
  const page = await designs.newPage();
  await page.setViewportSize({ width, height });
  await page.setContent(await readFile(`design/stitch/${design}.html`, 'utf8'), { waitUntil: 'networkidle' });
  await page.evaluate(fill, data);
  await page.evaluate(async () => {
    for (const element of document.querySelectorAll('header span')) {
      if (element.textContent.trim() === 'Music') element.textContent = 'Mahesh Music';
    }
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => image.decode().catch(() => undefined)));
  });
  return { page };
}

const hide = (page, selectors = []) =>
  selectors.length > 0 &&
  page.evaluate((all) => {
    for (const element of document.querySelectorAll(all)) {
      // Elements that float over the page leave no gap. Others keep their place.
      const floats = getComputedStyle(element).position === 'fixed';
      element.style.setProperty(...(floats ? ['display', 'none'] : ['visibility', 'hidden']), 'important');
    }
  }, selectors.join(', '));

/** Takes out what only one side has, so that the rest can be compared. Playwright selectors. */
async function leaveOut(page, selectors = []) {
  for (const selector of selectors) {
    await page
      .locator(selector)
      .first()
      .evaluate((element) => {
        element.remove();
      });
  }
}

/** Text and icons, where two font files may draw edges a little differently. */
const textBoxes = (page) =>
  page.evaluate(() => {
    const boxes = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      if (!walker.currentNode.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(walker.currentNode);
      for (const { x, y, width, height } of range.getClientRects()) boxes.push([x, y, width, height]);
    }
    return boxes;
  });

const textStyles = (page) =>
  page.evaluate(() => {
    const found = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent.trim().replaceAll(/\s+/g, ' ');
      const element = walker.currentNode.parentElement;
      const style = getComputedStyle(element);
      if (!text || !element.checkVisibility({ visibilityProperty: true }) || /Symbols/.test(style.fontFamily)) continue;
      const range = document.createRange();
      range.selectNodeContents(walker.currentNode);
      const { x, y, width } = range.getBoundingClientRect();
      if (width > 1.5)
        found.push({
          text,
          x,
          y,
          style: `${style.fontSize} ${style.fontWeight} ${style.color}`,
        });
    }
    return found;
  });

const pictureBoxes = (page) =>
  page.evaluate(() =>
    [...document.images].map((image) => {
      const { x, y, width, height } = image.getBoundingClientRect();
      return [x - 1, y - 1, width + 2, height + 2];
    }),
  );

async function makeComparison(design, mine, boxes, pictures, name) {
  const page = await browser.newPage();
  const result = await page.evaluate(
    async ({ sources, boxes, pictures, tolerance }) => {
      const [a, b] = await Promise.all(
        sources.map(async (source) => createImageBitmap(await (await fetch(source)).blob())),
      );
      const { width, height } = a;
      const gap = 24;
      const canvas = document.createElement('canvas');
      canvas.width = width * 3 + gap * 2;
      canvas.height = height + 40;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = '#000000';
      context.font = '600 18px sans-serif';
      ['Stitch design', 'Mahesh Music', 'Difference'].forEach((label, i) => {
        context.fillText(label, i * (width + gap) + 8, 26);
      });
      context.drawImage(a, 0, 40);
      context.drawImage(b, width + gap, 40);
      const left = context.getImageData(0, 40, width, height).data;
      const right = context.getImageData(width + gap, 40, width, height).data;
      const mark = (all) => {
        const marked = new Uint8Array(width * height);
        for (const [x, y, w, h] of all) {
          for (let row = Math.max(0, Math.floor(y)); row < Math.min(height, y + h); row++) {
            marked.fill(1, row * width + Math.max(0, Math.floor(x)), row * width + Math.min(width, Math.ceil(x + w)));
          }
        }
        return marked;
      };
      const inText = mark(boxes);
      const inPicture = mark(pictures);
      const output = context.createImageData(width, height);
      let changed = 0;
      let outside = 0;
      let bounds = null;
      for (let i = 0; i < width * height; i++) {
        const p = i * 4;
        const delta = Math.max(...[0, 1, 2].map((c) => Math.abs(left[p + c] - right[p + c])));
        const differs = delta > tolerance && !inPicture[i];
        const grey = (left[p] + left[p + 1] + left[p + 2]) / 12;
        output.data.set(differs ? (inText[i] ? [255, 200, 0, 255] : [255, 0, 60, 255]) : [grey, grey, grey, 255], p);
        if (!differs) continue;
        changed++;
        if (inText[i]) continue;
        outside++;
        const [x, y] = [i % width, Math.floor(i / width)];
        bounds = bounds
          ? [Math.min(bounds[0], x), Math.min(bounds[1], y), Math.max(bounds[2], x), Math.max(bounds[3], y)]
          : [x, y, x, y];
      }
      context.putImageData(output, (width + gap) * 2, 40);
      const percent = (count) => Number(((count / (width * height)) * 100).toFixed(3));
      return {
        image: canvas.toDataURL('image/png'),
        all: percent(changed),
        outside: percent(outside),
        bounds,
      };
    },
    {
      sources: [design, mine].map((image) => `data:image/png;base64,${image.toString('base64')}`),
      boxes,
      pictures,
      tolerance: CHANNEL_TOLERANCE,
    },
  );
  await page.close();
  await writeFile(`screenshots/${name}`, Buffer.from(result.image.split(',')[1], 'base64'));
  console.log(
    `${name}: ${result.all}% of pixels differ, ${result.outside}% outside text` +
      (result.bounds ? ` (between x,y ${result.bounds.join(' ')})` : ''),
  );
}

let failed = false;

async function compare(name, width, height) {
  const spec = pages[name];
  const design = await openDesign(spec, width, height);
  const full = await design.page.evaluate(() => document.documentElement.scrollHeight);
  // Tall enough to show the whole page at once, including what the player would cover.
  const tall = name === 'now-playing' ? height : Math.max(height, full);
  await design.page.setViewportSize({ width, height: tall });
  const app = await openApp(spec, width, tall, true);
  await Promise.all([hide(design.page, spec.hide?.design), hide(app.page, spec.hide?.app)]);
  await Promise.all([leaveOut(design.page, spec.leaveOut?.design), leaveOut(app.page, spec.leaveOut?.app)]);
  const boxes = await textBoxes(design.page);
  // Admin pages have other pictures than Stitch, or initials instead of photos.
  const pictures = spec.admin ? await pictureBoxes(design.page) : [];
  if (process.env.SHIFTS) {
    const [theirs, ours] = await Promise.all([textStyles(design.page), textStyles(app.page)]);
    const lines = [];
    let moved = 0;
    for (const { text, x, y, style } of theirs) {
      const match = ours.findIndex((item) => item.text === text && Math.abs(item.y - y - moved) < 60);
      if (match < 0) {
        lines.push(`  only in Stitch: ${text}`);
        continue;
      }
      const [mine] = ours.splice(match, 1);
      const shift = mine.y - y;
      const notes = [];
      if (Math.abs(shift - moved) > 0.6) notes.push(`moves ${(shift - moved).toFixed(1)}px down`);
      if (Math.abs(mine.x - x) > 1.5) notes.push(`x ${x.toFixed(0)} → ${mine.x.toFixed(0)}`);
      if (mine.style !== style) notes.push(`${style} → ${mine.style}`);
      moved = shift;
      if (notes.length > 0) lines.push(`  ${text.slice(0, 40)}: ${notes.join(', ')}`);
    }
    console.log(`${name}\n${lines.join('\n')}`);
  }
  const images = await Promise.all([design.page.screenshot(), app.page.screenshot()]);
  await makeComparison(...images, boxes, pictures, `compare-${name}-${width}.png`);
  await design.page.close();
  await app.context.close();
}

async function check(name, width, height) {
  const { page, context, problems } = await openApp(pages[name], width, height);
  const layout = await page.evaluate(() => {
    const viewport = document.documentElement.clientWidth;
    const inRow = (element) => element.closest('.overflow-x-auto');
    const cut = [...document.querySelectorAll('button, a, h1, h2, img')].filter((element) => {
      const box = element.getBoundingClientRect();
      return (
        box.width > 1 &&
        !inRow(element) &&
        !element.closest('.overflow-hidden') &&
        (box.left < 0 || box.right > viewport + 0.5)
      );
    });
    const small = [...document.querySelectorAll('button, a, input:not([type=range])')].filter((element) => {
      // The whole line of a check box, radio button or switch reacts.
      const target = /checkbox|radio/.test(element.type) ? (element.closest('label') ?? element) : element;
      const box = target.getBoundingClientRect();
      // Some controls are drawn smaller, as designed, and widened with ::before.
      const extra = -2 * (parseFloat(getComputedStyle(target, '::before').top) || 0);
      const inSentence = getComputedStyle(element).display === 'inline';
      return (
        box.height > 1 &&
        !inSentence &&
        element.checkVisibility() &&
        (box.height + Math.max(0, extra) < (element.role === 'tab' && viewport >= 1024 ? 40 : 43.5) || box.width < 24)
      );
    });
    return {
      sideways: document.documentElement.scrollWidth - viewport,
      cut: cut.map((element) => element.textContent),
      small: small.map((element) => element.getAttribute('aria-label') ?? element.textContent),
    };
  });
  if (layout.sideways > 0) problems.push(`scrolls sideways by ${layout.sideways}px`);
  if (layout.cut.length > 0) problems.push(`cut off: ${layout.cut.join(', ')}`);
  if (layout.small.length > 0) problems.push(`under 44px: ${layout.small.join(', ')}`);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  for (const { id, nodes } of violations)
    problems.push(
      `${id}: ${nodes
        .map((node) => node.target.join(' '))
        .slice(0, 4)
        .join(' | ')}`,
    );
  await page.screenshot({ path: `screenshots/${name}-${width}.png` });
  await context.close();
  if (problems.length > 0) failed = true;
  console.log(`${name} at ${width}: ${problems.length > 0 ? `\n  ${problems.join('\n  ')}` : 'ok'}`);
}

const names = Object.keys(pages).filter((name) => only.length === 0 || only.includes(name));
const jobs = names.flatMap((name) => [
  ...(pages[name].design ? [() => compare(name, 390, 844)] : []),
  // There is no desktop design. Home shows how far the proposal is from the phone design.
  ...(name === 'home' ? [() => compare(name, 1440, 900)] : []),
  ...(process.env.ONLY_DESIGN
    ? []
    : [
        [360, 740],
        [768, 1024],
        [1024, 768],
        [1440, 900],
      ]
  ).map((size) => () => check(name, ...size)),
]);
// Three at a time keeps this quick without overloading a small laptop.
await Promise.all(
  [1, 2, 3].map(async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      await job().catch((error) => {
        failed = true;
        console.log(`FAILED ${error.message.split('\n').slice(0, 4).join(' ')}`);
      });
    }
  }),
);
await browser.close();
process.exitCode = failed ? 1 : 0;
