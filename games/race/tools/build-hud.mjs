// build-hud.mjs: the race HUD's panels (mockup-v1 of games/race/racing-hud-package: its shapes, the package's style: a
// dark indigo glass body, a soft cyan glow round it, a rim from pink at the top to cyan, a faint gloss across it), each
// written as an SVG (games/race/racing-hud-package/v1: to edit) and a PNG at twice its size into the UI atlas
// (raw-assets/images/ui{tps}: rhud_*). The live parts (numbers, icons, fills, markers) are the game's own, drawn over.
//
// node games/race/tools/build-hud.mjs, then rebuild the atlas (GAME=race: tools/image/build-image.mjs).

import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const svgOut = path.join(here, '..', 'racing-hud-package', 'v1');
const atlas = path.join(here, '..', 'raw-assets', 'images', 'ui{tps}');
fs.mkdirSync(svgOut, { recursive: true });

const DEFS = `<linearGradient id="body" x2="0" y2="1"><stop stop-color="#38345f"/><stop offset=".22" stop-color="#181438"/><stop offset=".65" stop-color="#0b0420"/><stop offset="1" stop-color="#25104c"/></linearGradient>
<linearGradient id="rim" x2="0" y2="1"><stop stop-color="#ff9df4"/><stop offset=".28" stop-color="#8ae7ff"/><stop offset=".65" stop-color="#00e5ff"/><stop offset="1" stop-color="#48f8ff"/></linearGradient>
<linearGradient id="blue" x2="0" y2="1"><stop stop-color="#4fb4ff"/><stop offset=".45" stop-color="#1f7cf0"/><stop offset="1" stop-color="#0b46c4"/></linearGradient>
<linearGradient id="blueRim" x2="0" y2="1"><stop stop-color="#bfe6ff"/><stop offset="1" stop-color="#3aa0ff"/></linearGradient>
<linearGradient id="fin" x2="0" y2="1"><stop stop-color="#5fd0ff"/><stop offset="1" stop-color="#1a5fd8"/></linearGradient>
<linearGradient id="pink" x2="0" y2="1"><stop stop-color="#ff5fd6"/><stop offset="1" stop-color="#b0128f"/></linearGradient>
<linearGradient id="go" x2="0" y2="1"><stop stop-color="#45f27e"/><stop offset=".45" stop-color="#12c255"/><stop offset="1" stop-color="#067a34"/></linearGradient>
<linearGradient id="off" x2="0" y2="1"><stop stop-color="#4a4670"/><stop offset=".5" stop-color="#2a2648"/><stop offset="1" stop-color="#1a1636"/></linearGradient>
<linearGradient id="on" x2="0" y2="1"><stop stop-color="#7a2bb8"/><stop offset=".5" stop-color="#3d1480"/><stop offset="1" stop-color="#22095a"/></linearGradient>
<radialGradient id="disc" cx=".5" cy=".38" r=".62"><stop stop-color="#3a3a74"/><stop offset=".6" stop-color="#14123a"/><stop offset="1" stop-color="#0b0420"/></radialGradient>`;

/**
 * A panel: its shape `d` (a path) `w` by `h`: a soft cyan glow round it (two wide faint strokes), the body (`fill`: the
 * glass, or blue), its rim, a gloss across its top-left (clipped to it); `extra`: more drawn over (fins, a head).
 */
function panel(w, h, d, { fill = 'url(#body)', rim = 'url(#rim)', rimWidth = 2.4, glow = true, gloss = true, extra = '', under = '' } = {}) {
    const halo = glow
        ? `<path d="${d}" fill="none" stroke="#00caff" stroke-opacity=".14" stroke-width="9" stroke-linejoin="round"/>
<path d="${d}" fill="none" stroke="#00e5ff" stroke-opacity=".26" stroke-width="5" stroke-linejoin="round"/>`
        : '';
    const shine = gloss ? `<path d="M 0,0 H ${w * 0.7} L ${w * 0.18},${h * 0.62} H 0 Z" fill="#a0a8ff" opacity=".08" clip-path="url(#clip)"/>` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${DEFS}<clipPath id="clip"><path d="${d}"/></clipPath></defs>
${under}${halo}<path d="${d}" fill="${fill}" stroke="${rim}" stroke-width="${rimWidth}" stroke-linejoin="round"/>${shine}${extra}</svg>`;
}

/** A rounded rectangle's path. */
const rounded = (x, y, w, h, r) => `M ${x + r},${y} H ${x + w - r} Q ${x + w},${y} ${x + w},${y + r} V ${y + h - r} Q ${x + w},${y + h} ${x + w - r},${y + h} H ${x + r} Q ${x},${y + h} ${x},${y + h - r} V ${y + r} Q ${x},${y} ${x + r},${y} Z`;
/** A circle's path. */
const circle = (cx, cy, r) => `M ${cx - r},${cy} A ${r},${r} 0 1 0 ${cx + r},${cy} A ${r},${r} 0 1 0 ${cx - r},${cy} Z`;

const PANELS = {
    // The place: a panel leaning right, both its sides slanted, its corners rounded (the number, the count, POS on it).
    rhud_position: [228, 124, panel(228, 124, 'M 34,8 H 214 Q 224,8 221,18 L 198,108 Q 195,116 185,116 H 14 Q 4,116 7,106 L 28,16 Q 30,8 40,8 Z')],
    // The race's progress: a slim pill (its ends round: stretched between them).
    rhud_progress: [96, 26, panel(96, 26, rounded(4, 4, 88, 18, 9), { gloss: false, rimWidth: 2 })],
    // The money: a capsule (the cash, the count on it; stretched between its ends).
    rhud_money: [120, 64, panel(120, 64, rounded(5, 6, 110, 52, 18))],
    // The garage: a blue rounded square (its glyph on it).
    rhud_button: [84, 84, panel(84, 84, rounded(6, 6, 72, 72, 16), { fill: 'url(#blue)', rim: 'url(#blueRim)', rimWidth: 3, glow: false })],
    // A gauge lying along: a round head at its left (its icon in it), a pill to its right (the fuel's, under the speed).
    rhud_gauge_h: [352, 72, panel(352, 72, rounded(48, 11, 298, 50, 25), {
        extra: `<path d="${circle(38, 36, 32)}" fill="none" stroke="#00e5ff" stroke-opacity=".26" stroke-width="5"/>
<path d="${circle(38, 36, 32)}" fill="url(#disc)" stroke="url(#rim)" stroke-width="2.6"/>`,
    })],
    // A label's pill: magenta, a light rim (POS under the place).
    rhud_pill: [96, 34, panel(96, 34, rounded(3, 3, 90, 28, 14), { fill: 'url(#pink)', rim: '#ffb8ef', rimWidth: 2, glow: false, gloss: false })],
    // A gauge standing up: a pill, a round head at its top (its icon in it): the nitro's, beside its button.
    rhud_fuel: [72, 352, panel(72, 352, rounded(11, 48, 50, 298, 25), {
        extra: `<path d="${circle(36, 38, 32)}" fill="none" stroke="#00e5ff" stroke-opacity=".26" stroke-width="5"/>
<path d="${circle(36, 38, 32)}" fill="url(#disc)" stroke="url(#rim)" stroke-width="2.6"/>`,
    })],
    // A segment of the fuel (white: tinted red to pink up it).
    rhud_fuel_seg: [34, 14, `<svg xmlns="http://www.w3.org/2000/svg" width="34" height="14" viewBox="0 0 34 14"><rect x="1" y="1" width="32" height="12" rx="3" fill="#fff"/><rect x="1" y="1" width="32" height="4" rx="2" fill="#fff" opacity=".55"/></svg>`],
    // The speed: a dashboard narrowing to its top, a blue fin each side at its foot.
    rhud_speed: [400, 132, panel(400, 132, 'M 92,10 H 308 Q 322,10 330,22 L 362,108 Q 366,122 352,122 H 48 Q 34,122 38,108 L 70,22 Q 78,10 92,10 Z')],
    // A segment of the speed (white: tinted blue to lilac along it).
    rhud_speed_seg: [14, 24, `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="24" viewBox="0 0 14 24"><rect x="1" y="1" width="12" height="22" rx="2.5" fill="#fff"/></svg>`],
    // The nitro: a round button (the bottle in it), a glowing ring round it (its charge drawn on that).
    rhud_nitro: [168, 168, panel(168, 168, circle(84, 84, 70), { fill: 'url(#disc)', rimWidth: 3, gloss: false })],
    // The end screen's go button: wide, green glass, a light rim (the flag on it).
    rhud_btn_go: [280, 96, panel(280, 96, rounded(6, 8, 268, 80, 24), { fill: 'url(#go)', rim: '#c4ffd2', rimWidth: 3 })],
    // The end screen's card: a wide glass panel (the rewards on it; stretched between its ends).
    rhud_card: [200, 120, panel(200, 120, rounded(6, 6, 188, 108, 22))],
    // A button that can't be used now (not enough coins, done): dim glass.
    rhud_btn_off: [280, 96, panel(280, 96, rounded(6, 8, 268, 80, 24), { fill: 'url(#off)', rim: '#8a86b0', rimWidth: 2.5, glow: false })],
    // A tab, a tool, a sticker's cell: a glass square; and lit (the one open, in hand): violet, a bright rim.
    rhud_tab: [100, 100, panel(100, 100, rounded(7, 7, 86, 86, 18), { rimWidth: 2 })],
    rhud_tab_on: [100, 100, panel(100, 100, rounded(7, 7, 86, 86, 18), { fill: 'url(#on)', rim: '#ffffff', rimWidth: 3.5 })],
    // A colour's swatch: its fill (white: tinted), its gloss over it, a dark edge round it; the frame round the one picked.
    rhud_swatch: [64, 64, `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="10" fill="#fff"/></svg>`],
    rhud_swatch_gloss: [64, 64, `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".5"/><stop offset=".45" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient></defs><rect x="4" y="4" width="56" height="56" rx="10" fill="url(#g)"/><rect x="4" y="4" width="56" height="56" rx="10" fill="none" stroke="#0b0420" stroke-width="3"/></svg>`],
    rhud_swatch_on: [80, 80, `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80"><rect x="6" y="6" width="68" height="68" rx="15" fill="none" stroke="#00e5ff" stroke-opacity=".3" stroke-width="9"/><rect x="6" y="6" width="68" height="68" rx="15" fill="none" stroke="#ffffff" stroke-width="4"/></svg>`],
    // A frame (white: tinted): round a card picked (cyan), the car driven (green).
    rhud_frame: [100, 100, `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><rect x="5" y="5" width="90" height="90" rx="22" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="9"/><rect x="5" y="5" width="90" height="90" rx="22" fill="none" stroke="#fff" stroke-width="3.5"/></svg>`],
    // The race's markers: the player's (yellow, a dark edge), a rival's (white).
    rhud_marker: [30, 30, `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 30 30"><circle cx="15" cy="15" r="11" fill="#ffd23c" stroke="#1a0e30" stroke-width="4"/><circle cx="12" cy="11" r="3.5" fill="#fff" opacity=".55"/></svg>`],
    rhud_dot: [16, 16, `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5" fill="#fff" stroke="#1a0e30" stroke-width="2.5"/></svg>`],
};

for (const [name, [w, h, svg]] of Object.entries(PANELS)) {
    fs.writeFileSync(path.join(svgOut, `${name}.svg`), svg);
    await sharp(Buffer.from(svg), { density: 144 }).resize(w * 2, h * 2).png().toFile(path.join(atlas, `${name}.png`));
    console.log(`${name}: ${w} x ${h}`);
}
