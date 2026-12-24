/* Original cover art for the demo catalog, drawn as SVG. Development only. */
import type { ArtworkSource } from '@/components/music/types';

function cover(tint: string, body: string): ArtworkSource {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="800" height="800">${body}</svg>`;
  return { src: `data:image/svg+xml,${encodeURIComponent(svg)}`, tint };
}

const n = (value: number): string => value.toFixed(1);
const range = (count: number): number[] => Array.from({ length: count }, (_, i) => i);
const fill = (color: string): string => `<rect width="400" height="400" fill="${color}"/>`;

function label(title: string, color: string, x: number, y: number, size: number, extra = ''): string {
  return `<text x="${String(x)}" y="${String(y)}" font-family="Georgia,serif" font-size="${String(size)}" fill="${color}" ${extra}>${title}</text>`;
}

export const art = {
  harbor: cover(
    '#8a3f7a',
    fill('#efc9a0') +
      '<circle cx="200" cy="168" r="88" fill="#d9482b"/>' +
      range(9)
        .map((i) => {
          const y = 176 + i * 26;
          const color = ['#e08a5b', '#b95c48', '#83465a', '#51395f', '#2c2c56'][Math.floor(i / 2)] ?? '#2c2c56';
          return `<path d="M0 ${String(y)}q50 -16 100 0t100 0t100 0t100 0V400H0z" fill="${color}"/>`;
        })
        .join('') +
      label('Harbor Lights', '#fbeed9', 26, 374, 30),
  ),
  orbit: cover(
    '#3d62b8',
    fill('#101b3f') +
      range(8)
        .map((i) => `<ellipse cx="200" cy="200" rx="${String(188 - i * 6)}" ry="${String(40 + i * 18)}" fill="none" stroke="${i % 2 ? '#6f95e8' : '#f0c75e'}" stroke-width="3" transform="rotate(${String(i * 22)} 200 200)"/>`)
        .join('') +
      '<circle cx="200" cy="200" r="54" fill="#f26b4e"/><circle cx="332" cy="112" r="15" fill="#f8f0da"/>',
  ),
  terraces: cover(
    '#2f7d5b',
    fill('#f1e3bd') +
      range(7)
        .map((i) => `<path d="M${String(-40 + i * 26)} 400A${String(230 - i * 26)} ${String(300 - i * 36)} 0 0 1 ${String(420 - i * 26)} 400z" fill="${['#174b3c', '#2f7d5b', '#8fb35a', '#e7b53c', '#e0793a', '#bf3f34', '#f1e3bd'][i] ?? '#174b3c'}"/>`)
        .join('') +
      label('GREEN HOURS', '#174b3c', 24, 46, 24, 'letter-spacing="5"'),
  ),
  signal: cover(
    '#c23a78',
    fill('#22112f') +
      range(20)
        .map((i) => {
          const height = 40 + 250 * Math.abs(Math.sin(i * 0.62) * Math.cos(i * 0.21));
          return `<rect x="${String(20 + i * 18.2)}" y="${n(200 - height / 2)}" width="11" height="${n(height)}" fill="${['#ff5a8a', '#ff9466', '#ffd166'][i % 3] ?? '#ff5a8a'}"/>`;
        })
        .join(''),
  ),
  clay: cover(
    '#a5512f',
    fill('#e7a977') +
      range(12)
        .map((i) => `<ellipse cx="200" cy="112" rx="40" ry="104" fill="${i % 2 ? '#8c2f22' : '#c85a32'}" fill-opacity=".86" transform="rotate(${String(i * 30)} 200 200)"/>`)
        .join('') +
      '<circle cx="200" cy="200" r="34" fill="#fbe3b5"/>',
  ),
  rain: cover(
    '#2b7f94',
    fill('#0e3444') +
      range(70)
        .map((i) => {
          const x = (i * 67) % 420;
          const y = (i * 113) % 380;
          return `<path d="M${String(x)} ${String(y)}l-14 44" stroke="${i % 5 ? '#4fb3c4' : '#f5d06f'}" stroke-width="4" stroke-linecap="round"/>`;
        })
        .join('') +
      '<path d="M88 262a112 112 0 0 1 224 0z" fill="#f0563f"/><path d="M200 262v72q0 22 -24 22t-24 -20" fill="none" stroke="#f7ead0" stroke-width="8" stroke-linecap="round"/>',
  ),
  moon: cover(
    '#6d55b8',
    fill('#241b4d') +
      range(40)
        .map((i) => `<circle cx="${String((i * 97) % 400)}" cy="${String((i * 53) % 260)}" r="${String(1 + (i % 3))}" fill="#e9defc"/>`)
        .join('') +
      '<circle cx="256" cy="138" r="82" fill="#f4d9a4"/><circle cx="224" cy="120" r="74" fill="#241b4d"/>' +
      '<path d="M0 330L90 220l70 80 80-120 160 170v50H0z" fill="#5b459e"/><path d="M0 360l120-70 90 60 110-80 80 60v70H0z" fill="#130e2e"/>',
  ),
  tape: cover(
    '#d09a1f',
    fill('#f3b92f') +
      '<rect x="44" y="96" width="312" height="208" rx="16" fill="#23202b"/><rect x="72" y="122" width="256" height="96" fill="#f6ead0"/>' +
      '<circle cx="136" cy="170" r="30" fill="#d8472f"/><circle cx="264" cy="170" r="30" fill="#d8472f"/><circle cx="136" cy="170" r="10" fill="#f6ead0"/><circle cx="264" cy="170" r="10" fill="#f6ead0"/>' +
      '<path d="M110 304l18-52h144l18 52z" fill="#46414f"/>' +
      label('loose tapes', '#23202b', 44, 362, 34, 'font-style="italic"'),
  ),
  sea: cover(
    '#1f6fae',
    fill('#f2ead9') +
      range(13)
        .map((i) => {
          const y = 60 + i * 27;
          return `<path d="M-20 ${String(y)}q55 ${String(-46 + i * 3)} 110 0t110 0t110 0t110 0" fill="none" stroke="${['#0f3f72', '#1f6fae', '#54a6c9', '#e26d4a'][i % 4] ?? '#0f3f72'}" stroke-width="13"/>`;
        })
        .join(''),
  ),
};
