# Design reference

Source: Stitch project "1" (`2556176954664012423`), files in `stitch/`. Values come from the theme in the HTML and from
measuring each page in Edge at 390px. Counts are how many times a value appears across the 20 files.
All 20 files contain the same theme: 47 colors, 12 text styles, 4 radii and 7 spacing steps, with no conflicts between them.
Stitch has a dark theme and 390px mobile layouts only. It has **no desktop layouts and no light theme**.

The app is called **Mahesh Music** everywhere. Stitch shows "Music", "Pulse", "Pulse Audio" and "SoundPulse".

## Screens
Every screen has `NAME-mobile.html` and `NAME-mobile.png`. Four also have `NAME-mobile.rendered.png`, made here from the
HTML: Stitch's own images of Home, Playlist and the hidden Library are mostly blank, and Search uses a fallback font.

| File name | Area | Desktop |
|---|---|---|
| `home` | Listener | missing |
| `search` | Listener | missing |
| `library` | Listener | missing |
| `playlist` | Listener | missing |
| `now-playing` | Listener | missing |
| `admin-dashboard` | Admin | missing |
| `admin-songs` | Admin | missing |
| `admin-upload-song` | Admin | missing |
| `admin-users` | Admin | missing |
| `admin-user-details` | Admin | missing |
| `admin-more` | Admin | missing |
| `admin-analytics` | Admin | missing |
| `admin-home-manager` | Admin | missing |
| `admin-notifications` | Admin | missing |
| `admin-catalog` | Admin | missing |
| `admin-playlists` | Admin | missing |
| `admin-requests-reports` | Admin | missing |
| `admin-roles` | Admin | missing |
| `admin-settings` | Admin | missing |
| `library-hidden-draft` | Listener, hidden in Stitch: reference only | missing |

## Colors
"Uses" counts Tailwind classes in the HTML. Zero means the theme defines it but no screen uses it.

| Token | Value | Uses |
|---|---|---|
| `on-surface` | `#e5e2e1` | 596 |
| `on-surface-variant` | `#e2bfb0` | 471 |
| `surface-container-high` | `#2a2a2a` | 384 |
| `primary-container` | `#ff6b00` | 286 |
| `surface-container-low` | `#1c1b1b` | 165 |
| `surface-container` | `#201f1f` | 126 |
| `surface-container-lowest` | `#0e0e0e` | 61 |
| `on-primary-fixed` | `#351000` | 39 |
| `surface-variant` | `#353534` | 26 |
| `outline` | `#a98a7d` | 23 |
| `error` | `#ffb4ab` | 23 |
| `surface` | `#131313` | 14 |
| `error-container` | `#93000a` | 13 |
| `surface-container-highest` | `#353534` | 8 |
| `outline-variant` | `#5a4136` | 5 |
| `tertiary` | `#9ccaff` | 4 |
| `background` | `#131313` | 3 |
| `on-background` | `#e5e2e1` | 2 |
| `tertiary-container` | `#059eff` | 1 |
| `surface-bright` | `#3a3939` | 1 |
| `on-primary-container` | `#572000` | 1 |
| `on-secondary-container` | `#ffa173` | 0 |
| `on-tertiary-fixed` | `#001d35` | 0 |
| `inverse-on-surface` | `#313030` | 0 |
| `on-tertiary-fixed-variant` | `#00497b` | 0 |
| `surface-tint` | `#ffb693` | 0 |
| `secondary-fixed` | `#ffdbcc` | 0 |
| `on-secondary-fixed-variant` | `#783207` | 0 |
| `primary-fixed-dim` | `#ffb693` | 0 |
| `on-secondary` | `#561f00` | 0 |
| `primary-fixed` | `#ffdbcc` | 0 |
| `on-error-container` | `#ffdad6` | 0 |
| `tertiary-fixed` | `#d0e4ff` | 0 |
| `primary` | `#ffb693` | 0 |
| `on-primary` | `#561f00` | 0 |
| `on-secondary-fixed` | `#351000` | 0 |
| `on-primary-fixed-variant` | `#7a3000` | 0 |
| `surface-dim` | `#131313` | 0 |
| `on-error` | `#690005` | 0 |
| `secondary-fixed-dim` | `#ffb693` | 0 |
| `tertiary-fixed-dim` | `#9ccaff` | 0 |
| `secondary-container` | `#7b3409` | 0 |
| `secondary` | `#ffb693` | 0 |
| `on-tertiary-container` | `#003357` | 0 |
| `inverse-surface` | `#e5e2e1` | 0 |
| `inverse-primary` | `#a04100` | 0 |
| `on-tertiary` | `#003257` | 0 |

Written directly in classes, outside the theme: `#a3a3a3` (18), `#0a0a0a` (8), `#2a2a2a` (8), `#222222` (7), `#1f1f1f` (7), `#141414` (6), `#1c1b1b` (5), `#ff6b00` (4), `#2e2e2e` (1), `#353534` (1), `#161616` (1).
Transparent backgrounds: `#ff6b00 at 75%` (13), `#ff6b00 at 55%` (11), `#ff6b00 at 25%` (10), `#ff6b00 at 15%` (7), `#ff6b00 at 40%` (6), `#93000a at 20%` (2), `#ff6b00 at 70%` (1), `#ff6b00 at 45%` (1), `#93000a at 30%` (1), `#9ccaff at 15%` (1), `#93000a at 25%` (1), `#0e0e0e at 50%` (1), `#059eff at 20%` (1), `#93000a at 40%` (1), `#131313 at 95%` (1).

Main roles, as seen on the screens:
- Page `#0a0a0a` (home, library, library-hidden-draft, playlist, search); `#0e0e0e` (admin-analytics, admin-catalog, admin-dashboard, admin-home-manager, admin-more, admin-notifications, admin-playlists, admin-requests-reports, admin-roles, admin-settings, admin-upload-song, admin-users, now-playing); `#131313` (admin-songs, admin-user-details)
- Cards and rows `#1c1b1b`; bars, headers and raised controls `#201f1f`; tracks and hover `#2a2a2a`
- Text `#e5e2e1`; secondary text and icons `#e2bfb0`; faint text `#a98a7d`
- Orange `#ff6b00`: main buttons, active items, progress, links, chart marks. Text on it is `#351000`
- Errors: `#ffb4ab` on `#93000a` at 20-40%. Blue `#9ccaff`: Scheduled and New badges

## Text
Font: Plus Jakarta Sans, weights 400, 500, 600, 700, 800.

| Style | Size | Line | Weight | Letter spacing |
|---|---|---|---|---|
| `headline-lg` | 28px | 36px | 700 | -0.02em |
| `headline-md` | 24px | 32px | 700 | -0.015em |
| `headline-sm` | 20px | 28px | 600 | -0.01em |
| `title-lg` | 18px | 24px | 600 | 0 |
| `title-md` | 16px | 22px | 600 | 0 |
| `body-lg` | 16px | 24px | 400 | 0 |
| `title-sm` | 14px | 20px | 600 | 0 |
| `body-md` | 14px | 20px | 400 | 0 |
| `label-lg` | 14px | 20px | 600 | 0 |
| `label-md` | 13px | 16px | 500 | 0 |
| `body-sm` | 13px | 18px | 400 | 0 |
| `label-sm` | 11px | 14px | 500 | 0.02em |

Measured on the pages (size, weight, line height): 11px/500/14px ×210, 13px/400/18px ×122, 13px/500/16px ×103, 14px/600/20px ×102, 16px/600/22px ×75, 11px/600/14px ×31, 14px/400/20px ×14, 18px/700/24px ×12, 13px/600/16px ×10, 10px/400/15px ×10, 20px/600/28px ×10, 24px/700/32px ×7, 28px/700/36px ×6, 14px/500/20px ×6, 16px/400/24px ×6, 16px/600/24px ×6, 13px/400/19.5px ×6, 13px/500/19.5px ×5, 11px/500/16.5px ×4, 14px/700/20px ×2.

## Spacing
Theme: `space-xs` 4px, `space-sm` and `gutter` 8px, `space-md` and `margin` 16px, `space-lg` 24px, `space-xl` 32px.

Padding: `12px` ×52, `0px 16px` ×45, `8px 16px` ×35, `8px` ×22, `14px` ×20, `16px` ×20, `2px 8px` ×16, `0px 8px` ×14, `16px 16px 112px` ×12, `8px 12px` ×12, `4px 10px` ×10, `10px 14px` ×9, `4px` ×7, `2px 10px` ×7, `4px 0px 0px` ×7, `8px 0px` ×6, `0px 12px` ×6, `6px` ×6, `0px 14px` ×5, `0px 4px` ×5.

Gaps: `8px` ×110, `12px` ×107, `4px` ×73, `6px` ×17, `16px` ×11, `10px` ×10, `2px` ×6, `14px` ×1, `4px 12px` ×1.

## Corner radius
Theme: `DEFAULT` 4px, `lg` 8px, `xl` 12px, `full`. Measured: `9999px` ×310, `12px` ×144, `8px` ×105, `4px` ×62, `2px 2px 0px 0px` ×7, `2px` ×4, `100%` ×3.

## Borders
1px `#2a2a2a` ×200, 1px `#222222` ×7, 1px `#e2bfb0` ×6, 1px `#ff6b00` ×3, 1px `#ffb4ab at 40%` ×3, 2px `#e2bfb0` ×2, 1px `#2a2a2a at 60%` ×2, 1px `#5a4136` ×1, 2px `#ff6b00` ×1, 1px `#353534` ×1, 2px `#1c1b1b` ×1, 1px `#2e2e2e` ×1. Upload areas use a dashed border.

## Shadows
Almost none; depth comes from surface color. Exact values: `rgba(0, 0, 0, 0.1) 0px 1px 3px 0px, rgba(0, 0, 0, 0.1) 0px 1px 2px -1px` ×4; `rgb(14, 14, 14) 0px 0px 0px 4px` ×1; `rgba(0, 0, 0, 0.1) 0px 10px 15px -3px, rgba(0, 0, 0, 0.1) 0px 4px 6px -4px` ×1.

## Icons
Material Symbols Outlined, weight 400, fill 0 (fill 1 for active items). Sizes: `24px` ×201, `20px` ×27, `14px` ×22, `18px` ×21, `22px` ×7, `16px` ×7, `26px` ×3, `28px` ×1.

70 icons: `add`, `add_circle`, `add_photo_alternate`, `admin_panel_settings`, `album`, `analytics`, `arrow_back`, `battery_full`, `block`, `calendar_today`, `campaign`, `check_circle`, `chevron_right`, `close`, `crop`, `dashboard`, `database`, `delete`, `delete_forever`, `devices`, `download`, `drag_indicator`, `edit`, `equalizer`, `expand_more`, `favorite`, `flag`, `graphic_eq`, `group`, `headphones`, `home`, `hourglass_top`, `keyboard_arrow_down`, `library_music`, `lock_reset`, `lyrics`, `mail`, `merge`, `mic`, `more_horiz`, `more_vert`, `music_note`, `notifications`, `pause`, `person`, `play_arrow`, `publish`, `queue_music`, `repeat`, `schedule`, `search`, `search_off`, `send`, `settings`, `shield_person`, `shuffle`, `signal_cellular_alt`, `skip_next`, `skip_previous`, `swap_vert`, `sync`, `timelapse`, `trending_up`, `tune`, `upload`, `view_carousel`, `visibility`, `visibility_off`, `warning`, `wifi`.

## Motion
Press: `scale(0.95)`. Transitions: mostly 150ms, 200ms for switches, 300ms for charts. All stop with `prefers-reduced-motion`.

## Components
- **Header:** 56px, `#201f1f`, padding 0 16px (admin); 60px, padding 8px 16px (listener). Sticky.
- **Bottom navigation:** 64px (admin), 60px (listener), `#201f1f`. 24px icon, 11px label, active `#ff6b00`
- **Now Playing:** padding 16px 16px 24px; artwork 358×358, radius 8px, 1px `#2a2a2a`; seek track 4px `#2a2a2a` with orange fill and
  14px thumb inside a 24px area; play button 64px; other controls 44px; Lyrics and Queue pills 44px high on `#201f1f`
- **Play button on a playlist:** 56px, `#ff6b00`, icon `#351000`
- **Song row:** 64px, 48px artwork, padding 8px, gap 12px, radius 8px; the playing row is `#1c1b1b` with an orange title
- **Library row:** 74px card, padding 8px, 56px artwork, radius 12px
- **Genre tile:** 173×96, radius 12px, padding 12px. **Shortcut on Home:** 175×56, 44px artwork, padding 6px
- **Cover card on Home:** 120px artwork, padding 12px, radius 12px
- **Stat card:** 175×106, padding 14px, gap 8px, radius 12px
- **Badge:** padding 2px 8px, `label-sm` at 600, color at 15% behind it
- **Switch:** 48×28 with a 24px knob; the one in Roles is 44×24. On `#ff6b00`
- **Checkbox:** 20px, radius 4px, 1px `#e2bfb0`. **Radio row:** 50px, padding 14px, selected border `#ff6b00`
- **Progress bar:** 8px (storage), 4px (seek), 2-3px (mini player)
- **Upload footer:** 77px, padding 14px 16px

### Controls measured

| Type | Height | Radius | Background | Text | Border | Font | Padding | Count | Example |
|---|---|---|---|---|---|---|---|---|---|
| button | 44 | 9999px | none | #e2bfb0 | none | 16px / 400 | 0px | 23 | Search (admin-dashboard) |
| button | 44 | 9999px | none | #e5e2e1 | none | 16px / 400 | 0px | 12 | Go back (admin-catalog) |
| button | 44 | 0px | none | #e2bfb0 | none | 16px / 400 | 0px | 12 | More options for Paper Satel (playlist) |
| button | 34 | 9999px | #1c1b1b | #e5e2e1 | 1px #2a2a2a | 13px / 500 | 8px 16px | 11 | 30 Days (admin-analytics) |
| button | 44 | 9999px | none | #e2bfb0 | none | 14px / 400 | 0px | 9 | Add featured item (admin-home-manager) |
| button | 44 | 0px | none | #e5e2e1 | none | 16px / 400 | 0px | 7 | Select Midnight Pulse (admin-songs) |
| button | 44 | 9999px | none | #e5e2e1 | none | 14px / 400 | 0px | 6 | Go back (admin-home-manager) |
| button | 14 | 0px | none | #ff6b00 | none | 11px / 500 | 0px | 6 | Edit featured chevron_right (admin-home-manager) |
| button | 44 | 9999px | #1c1b1b | #e5e2e1 | 1px #2a2a2a | 13px / 500 | 0px 16px | 6 | New (admin-requests-reports) |
| button | 56 | 12px | #1c1b1b | #e5e2e1 | none | 16px / 400 | 6px | 6 | Midnight Echoes (home) |
| button | 44 | 9999px | none | #a3a3a3 | none | 16px / 400 | 0px | 6 | More options (library) |
| input | 42 | 12px | #1c1b1b | #e5e2e1 | 1px #2a2a2a | 14px / 400 | 10px 14px | 5 | (admin-upload-song) |
| button | 44 | 9999px | #201f1f | #e5e2e1 | 1px #2a2a2a | 13px / 500 | 0px 14px | 4 | Edit (admin-catalog) |
| button | 44 | 9999px | none | #ffb4ab | none | 16px / 400 | 0px | 4 | Delete Soren Vale (admin-catalog) |
| button | 44 | 0px | none | #e2bfb0 | none | 14px / 400 | 0px | 4 | Drag to reorder Recently Pla (admin-home-manager) |
| button | 24 | 9999px | #ff6b00 | #e5e2e1 | none | 14px / 400 | 2px | 4 | (admin-roles) |
| button | 44 | 9999px | none | #ff6b00 | none | 13px / 500 | 0px 12px | 4 | Review chevron_right (admin-requests-reports) |
| button | 30 | 9999px | #1c1b1b | #e5e2e1 | 1px #2a2a2a | 13px / 500 | 6px 14px | 4 | Energetic (admin-upload-song) |
| button | 44 | 0px | none | #e2bfb0 | none | 13px / 500 | 0px | 4 | See all (home) |
| button | 44 | 9999px | none | #ffffff | none | 16px / 400 | 0px | 4 | Play or pause (library-hidden-draft) |
| button | 28 | 9999px | #ff6b00 | #e5e2e1 | 2px none | 14px / 400 | 0px | 3 | Toggle Recently Played (admin-home-manager) |
| button | 44 | 9999px | none | #a98a7d | none | 16px / 400 | 0px | 3 | Remove Midnight Pulse (admin-playlists) |
| button | 44 | 9999px | #201f1f | #e5e2e1 | 1px #2a2a2a | 14px / 600 | 0px 16px | 3 | Discard (admin-playlists) |
| button | 32 | 9999px | #ff6b00 | #351000 | none | 13px / 600 | 8px 16px | 3 | All (admin-songs) |
| button | 44 | 0px | none | #ff6b00 | none | 16px / 400 | 0px | 3 | Pulse Audio (home) |
| button | 44 | 9999px | #1c1b1b | #e5e2e1 | none | 16px / 400 | 0px | 3 | Settings (home) |
| button | 34 | 9999px | #1c1b1b | #e2bfb0 | 1px #2a2a2a | 13px / 500 | 8px 16px | 3 | Sessions (admin-user-details) |
| button | 36 | 9999px | #1c1b1b | #ffffff | 1px #2a2a2a | 13px / 500 | 0px 16px | 3 | Songs (library) |
| button | 36 | 9999px | #ff6b00 | #351000 | none | 14px / 600 | 0px 16px | 2 | Add (admin-catalog) |
| button | 40 | 8px | none | #e2bfb0 | none | 14px / 600 | 0px | 2 | Albums (admin-catalog) |
| input | 48 | 12px | #1c1b1b | #e5e2e1 | 1px #2a2a2a | 16px / 400 | 8px 16px 8px 44px | 2 | (admin-catalog) |
| button | 38 | 9999px | #1c1b1b | #e5e2e1 | 1px #2a2a2a | 14px / 600 | 8px 16px | 2 | Today (admin-dashboard) |
| button | 44 | 9999px | #0e0e0e | #e5e2e1 | 1px #2a2a2a | 14px / 600 | 8px 16px | 2 | Active (admin-notifications) |
| button | 36 | 9999px | #ff6b00 | #0e0e0e | none | 14px / 600 | 0px 16px | 2 | + Create (admin-playlists) |
| button | 56 | 12px | #1c1b1b | #e5e2e1 | 1px #2a2a2a | 14px / 400 | 10px 12px | 2 | Editor 2 members (admin-roles) |
| button | 44 | 8px | none | #e2bfb0 | none | 13px / 500 | 0px | 2 | Reported songs (admin-requests-reports) |
| button | 40 | 8px | #201f1f | #e5e2e1 | 1px #2a2a2a | 13px / 500 | 0px | 2 | Publish (admin-songs) |
| input | 50 | 12px | #1c1b1b | #e5e2e1 | 1px #2a2a2a | 16px / 400 | 12px 14px | 2 | (admin-upload-song) |
| button | 28 | 9999px | #ff6b00 | #e5e2e1 | none | 16px / 400 | 4px | 2 | (admin-upload-song) |
| button | 48 | 9999px | #1c1b1b | #e5e2e1 | 1px #2a2a2a | 14px / 600 | 0px 16px | 2 | Send message (admin-user-details) |
| button | 48 | 9999px | #93000a at 20% | #ffb4ab | 1px #ffb4ab at 40% | 14px / 600 | 0px 16px | 2 | Block user (admin-user-details) |
| button | 44 | 9999px | none | #ff6b00 | none | 16px / 400 | 0px | 2 | Pulse audio (library-hidden-draft) |
| button | 44 | 0px | none | #ffffff | none | 16px / 400 | 0px | 2 | Pause Paper Satellites (playlist) |
| button | 40 | 8px | #ff6b00 | #351000 | none | 14px / 600 | 0px | 1 | Artists (admin-catalog) |
| button | 44 | 9999px | #201f1f | #e5e2e1 | 1px #2a2a2a | 13px / 500 | 0px 16px | 1 | Merge duplicates (admin-catalog) |
| button | 36 | 9999px | #ff6b00 | #0e0e0e | none | 13px / 600 | 0px 14px | 1 | Export CSV (admin-analytics) |
| button | 32 | 9999px | #e5e2e1 | #0e0e0e | none | 13px / 600 | 8px 16px | 1 | 7 Days (admin-analytics) |
| button | 36 | 9999px | #ff6b00 | #351000 | none | 14px / 600 | 8px 16px | 1 | 7 days (admin-dashboard) |
| button | 28 | 9999px | #353534 | #e5e2e1 | 2px none | 14px / 400 | 0px | 1 | Toggle New Releases (admin-home-manager) |
| input | 46 | 12px | #0e0e0e | #e5e2e1 | 1px #2a2a2a | 16px / 400 | 10px 14px | 1 | (admin-notifications) |
| textarea | 82 | 12px | #0e0e0e | #e5e2e1 | 1px #2a2a2a | 14px / 400 | 10px 14px | 1 | Stream the latest nocturnal  (admin-notifications) |
| button | 44 | 9999px | #e5e2e1 | #0e0e0e | none | 14px / 600 | 8px 16px | 1 | All (admin-notifications) |
| button | 40 | 9999px | #2a2a2a | #e5e2e1 | none | 13px / 500 | 0px | 1 | Send now (admin-notifications) |
| button | 40 | 9999px | none | #e2bfb0 | none | 13px / 500 | 0px | 1 | Schedule (admin-notifications) |
| button | 48 | 9999px | #ff6b00 | #0e0e0e | none | 14px / 600 | 0px | 1 | Send Notification (admin-notifications) |
| button | 96 | 8px | #201f1f | #e2bfb0 | 1px #2a2a2a | 16px / 400 | 0px | 1 | Cover (admin-playlists) |
| input | 44 | 12px | #201f1f | #e5e2e1 | 1px #2a2a2a | 14px / 400 | 8px 12px | 1 | (admin-playlists) |
| textarea | 62 | 12px | #201f1f | #e5e2e1 | 1px #2a2a2a | 13px / 400 | 12px | 1 | Nocturnal ambient electronic (admin-playlists) |
| button | 44 | 9999px | #ff6b00 | #0e0e0e | none | 14px / 600 | 0px 20px | 1 | Save Playlist (admin-playlists) |
| button | 56 | 12px | #1c1b1b | #e5e2e1 | 1px #ff6b00 | 14px / 400 | 10px 12px | 1 | Owner 1 member (admin-roles) |
| button | 44 | 8px | #ff6b00 | #351000 | none | 13px / 600 | 0px | 1 | Song requests (admin-requests-reports) |
| button | 44 | 9999px | #e5e2e1 | #0e0e0e | none | 13px / 600 | 0px 16px | 1 | All (admin-requests-reports) |
| input | 46 | 12px | #201f1f | #e5e2e1 | 1px #2a2a2a | 16px / 400 | 10px 14px | 1 | (admin-settings) |
| button | 38 | 9999px | #201f1f | #e5e2e1 | 1px #2a2a2a | 14px / 600 | 8px 16px | 1 | Upload Logo (admin-settings) |
| select | 42 | 12px | #201f1f | #e5e2e1 | 1px #2a2a2a | 14px / 400 | 10px 40px 10px 14px | 1 | 50 MB 100 MB 200 MB 500 MB (admin-settings) |
| button | 28 | 9999px | #ff6b00 | #e5e2e1 | 2px none | 16px / 400 | 0px | 1 | (admin-settings) |
| button | 28 | 9999px | #2a2a2a | #e5e2e1 | 2px none | 16px / 400 | 0px | 1 | (admin-settings) |
| button | 48 | 9999px | #ff6b00 | #0e0e0e | none | 14px / 600 | 14px 24px | 1 | Save Changes (admin-settings) |
| button | 40 | 9999px | #1c1b1b | #e5e2e1 | 1px #2a2a2a | 13px / 500 | 0px 12px | 1 | Most Played (admin-songs) |
| input | 44 | 12px | #1c1b1b | #e5e2e1 | 1px #2a2a2a | 14px / 400 | 8px 16px 8px 40px | 1 | (admin-songs) |
| button | 44 | 0px | none | #e5e2e1 | none | 14px / 600 | 0px 8px 0px 0px | 1 | Select all (admin-songs) |
| button | 40 | 8px | #93000a at 30% | #ffb4ab | 1px #ffb4ab at 40% | 13px / 500 | 0px | 1 | Delete (admin-songs) |
| button | 40 | 8px | #ff6b00 | #351000 | none | 14px / 600 | 10px 0px | 1 | Single song (admin-upload-song) |
| button | 40 | 8px | none | #e2bfb0 | none | 14px / 600 | 10px 0px | 1 | Bulk upload (admin-upload-song) |
| button | 44 | 9999px | #ff6b00 | #351000 | none | 16px / 400 | 0px | 1 | Play preview (admin-upload-song) |
| button | 42 | 9999px | #201f1f | #e5e2e1 | 1px #2a2a2a | 13px / 500 | 8px 14px | 1 | Crop (admin-upload-song) |
| select | 50 | 12px | #1c1b1b | #e5e2e1 | 1px #2a2a2a | 16px / 400 | 12px 14px | 1 | Select primary genre Electro (admin-upload-song) |
| button | 30 | 9999px | #e5e2e1 | #0e0e0e | none | 13px / 500 | 6px 14px | 1 | Nocturnal (admin-upload-song) |
| textarea | 82 | 12px | #1c1b1b | #e5e2e1 | 1px #2a2a2a | 14px / 400 | 10px 14px | 1 | (admin-upload-song) |
| button | 28 | 9999px | #2a2a2a | #e5e2e1 | none | 16px / 400 | 4px | 1 | (admin-upload-song) |
| button | 48 | 9999px | #2a2a2a | #e5e2e1 | 1px #353534 | 14px / 600 | 0px | 1 | Save draft (admin-upload-song) |
| button | 48 | 9999px | #ff6b00 | #351000 | none | 14px / 700 | 0px | 1 | Publish song (admin-upload-song) |
| button | 64 | 9999px | #ff6b00 | #0e0e0e | none | 14px / 400 | 0px | 1 | Pause (now-playing) |
| button | 44 | 9999px | #ff6b00 | #351000 | none | 14px / 600 | 0px 16px | 1 | Create playlist (library-hidden-draft) |
| button | 44 | 9999px | #e5e2e1 | #131313 | none | 13px / 500 | 0px 16px | 1 | Playlists (library-hidden-draft) |
| button | 40 | 9999px | #ff6b00 | #0a0a0a | none | 14px / 600 | 0px 16px | 1 | Create playlist (library) |
| button | 36 | 9999px | #ffffff | #0a0a0a | none | 13px / 500 | 0px 16px | 1 | Playlists (library) |
| button | 36 | 0px | none | #a3a3a3 | none | 13px / 500 | 0px | 1 | Recently played (library) |
| button | 56 | 9999px | #ff6b00 | #351000 | none | 16px / 400 | 0px | 1 | Play playlist (playlist) |
| input | 24 | 0px | none | #e5e2e1 | none | 16px / 400 | 0px | 1 | (search) |
| button | 44 | 0px | none | #e2bfb0 | none | 13px / 400 | 0px 8px | 1 | Clear all (search) |

## Accessibility fixes
The smallest change that passes. Everything not listed stays as in Stitch. Text contrast on all screens already passes.

- **Placeholder, Upload Song:** `#e2bfb0` at 50% (3.50:1) → 61% (4.56:1)
- **Placeholder, Users search:** `#e2bfb0` at 60% (4.46:1) → 61%
- **Input outlines:** `#2a2a2a` (1.20-1.34:1) → `#6a6a6a` (at least 3:1 on every surface). Cards keep `#2a2a2a`
- **Touch targets:** controls under 44px keep their look and get an invisible 44px hit area. This covers filter chips (32-38px),
  segmented tabs (40px), header buttons (36px), switches (24-28px high), mood tags (30px) and "Edit featured" (14px)
- **Keyboard focus:** none designed, and some switches remove it → 2px `#ffb693` outline, 2px offset, only for keyboard focus
- **Zoom:** Home Manager and Now Playing block pinch zoom → allowed
- **Labels, nothing visible:** names for 9 unlabelled switches and buttons, alt text for images, correct roles for the Users filter,
  keyboard scrolling for the 3 rows on Home, and the seek bar as a real slider with arrow keys

Done on all screens and in the shared components: input outlines, keyboard focus, touch targets and scrolling rows by
keyboard. Also added, nothing visible: cards on Home are real buttons, "See all" names its section, and the greeting row's
settings button is a link.

- **Library:** Create playlist (40px), the chips (36px) and the sort button (36px) keep their size and have a 44px hit area
- **Search box:** outline `#2a2a2a` → `#6a6a6a`, as for all fields
- **Toggles that are on** (shuffle, repeat) also get a dot, so they do not rely on color alone

- **Admin fields:** placeholders `#e2bfb0` at 50-60% → 100%, dashed upload areas `#2a2a2a` → `#6a6a6a`, small fields 42px → 44px high
- **Admin lists:** the song and hours line of Users `#e2bfb0` at 80% → 100%. Charts also have a table for screen readers
- **Song status, roles, trends:** always words or signs next to the color

**Admin screens, other differences from Stitch**
- Upload button: raised everywhere. "More" is lit on every page it leads to
- Initials instead of photos: accounts have no pictures
- Dashboard: "Every minute" instead of "Real-time", and the chart starts at 0. Analytics: hours stand under their own column,
  and "Growth" instead of "Monthly streams"
- Songs: scheduled songs show their time. Official Playlists: "Add songs", "Visible to listeners" and delete were missing
- Notifications: a note that they arrive in the app. Roles: a fifth row. Settings: PNG, JPG or WebP instead of SVG
- No "Lossless", "Hi-Res", billing or revenue

**Visual check of admin screens:** the app is drawn with the names and numbers of Stitch (`tests/browser/stitch-samples.mjs`), pictures
are left out, and so are controls that Stitch does not have. Pixels that differ at 390px, in all and outside the edges of text
and icons: most pages 0.3-2.4% and 0-1.8%, Settings 4.0% and 1.6%, Upload Song 5.8% and 3.8%. What remains is mostly the clearer outlines and placeholders above, and fields 2px higher.

**Added without a design:** the Downloads page, the offline bar, the install suggestion on Home (only where the browser can
install), the update message and a small mark on downloaded songs. The Download button of Playlist is back, as in Stitch.

**Visual check of listener screens:** `npm run compare`. Pixels that differ at 390px, in all and outside the edges of text and icons:
Home 0.2% and 0%, Search 0.3% and 0.2% (the outline above), Library 0.1% and 0%, Playlist 0.6% and 0%, Now Playing 0.4%
and 0.02%. The mini player and navigation are compared on Home only, because Stitch draws them differently on each page.

## Where Stitch disagrees with itself
Proposed choice first. Each is a question in `/PLAN.md` where it matters.
- **Page background:** three near-black values, listed under Colors. Keep each as drawn.
- **Library:** the visible version uses neutral grays (`#141414`, `#161616`, `#a3a3a3`, `#222222`); the hidden one uses the theme. Use the visible one.
- **Selected filter:** white in Library, Analytics, Notifications and Requests; orange in Dashboard, Songs, Users and User Details. Keep each as drawn.
- **Admin Upload tab:** raised orange circle on Dashboard, Songs, Users and More; a flat icon elsewhere. Use the raised one everywhere.
- **Mini player:** side margin 8px on Home and 16px elsewhere, progress 2px or 3px. One component: 16px and 2px.
- **Text on orange:** `#351000`, but `#0e0e0e` on + Create, + Invite, Export CSV and Pause. Keep each as drawn.
