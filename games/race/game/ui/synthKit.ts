// synthKit.ts
//
// The synthwave UI's pieces (the race HUD's look: tools/build-hud.mjs draws them), shared by the HUD and the garage: the
// glass panel (stretched), a frame round something picked, a tab (and lit), a wide button (go: green; off: dim), the
// money's panel, a price (a coin and its count). One currency, one icon: the gold coin (the road's, the wallet's, the
// prices').

import * as PIXI from 'pixi.js';
import { text } from './parts';

/** The coin: the one currency's icon everywhere. */
export const COIN = 'ItemIcon_Money_Coin';
/** The panels' textures are twice their size. */
const RES = 2;

/** A picture `size` across (its longer side), its middle on 0, 0. */
export function hudIcon(frame: string, size: number): PIXI.Sprite {
    const made = PIXI.Sprite.from(frame);
    made.anchor.set(0.5);
    made.scale.set(size / Math.max(1, made.texture.width, made.texture.height));
    return made;
}

/** A shape stretched (its corners kept: `inset` design units of them), `width` by `height`, its middle on 0, 0. */
function stretched(frame: string, inset: number, width: number, height: number): PIXI.NineSlicePlane {
    const px = inset * RES;
    const plane = new PIXI.NineSlicePlane(PIXI.Texture.from(frame), px, px, px, px);
    plane.width = Math.max(px * 2 + 1, width * RES);
    plane.height = Math.max(px * 2 + 1, height * RES);
    plane.scale.set(1 / RES);
    plane.position.set(-width / 2, -height / 2);
    return plane;
}

/** The glass panel (the HUD's card), `width` by `height`, its middle on 0, 0. */
export function glass(width: number, height: number): PIXI.NineSlicePlane {
    return stretched('rhud_card', 28, width, height);
}

/** A frame round something `width` by `height` (white: tinted; cyan picked, green driven), its middle on 0, 0. */
export function frame(width: number, height: number, tint: number): PIXI.NineSlicePlane {
    const made = stretched('rhud_frame', 27, width, height);
    made.tint = tint;
    return made;
}

/** A wide button's back: go (green glass) or off (dim), `width` by `height`, its middle on 0, 0. */
export function wideButton(kind: 'go' | 'off', width: number, height: number): PIXI.NineSlicePlane {
    return stretched(kind === 'go' ? 'rhud_btn_go' : 'rhud_btn_off', 30, width, height);
}

/** A tab's (a tool's, a cell's) back: glass, or lit; `size` square, its middle on 0, 0. */
export function tabBack(on: boolean, size: number): PIXI.Sprite {
    const made = PIXI.Sprite.from(on ? 'rhud_tab_on' : 'rhud_tab');
    made.anchor.set(0.5);
    made.scale.set(size / Math.max(1, made.texture.width) / (86 / 100));
    return made;
}

/** The money's panel (the HUD's): the coin, its count; `width` by `height`, its middle on 0, 0. */
export function moneyPanel(width: number, height: number): { root: PIXI.Container; count: PIXI.Text; coinX: number } {
    const root = new PIXI.Container();
    const back = new PIXI.NineSlicePlane(PIXI.Texture.from('rhud_money'), 44, 0, 44, 0);
    back.height = height * RES;
    back.width = width * RES;
    back.scale.set(1 / RES);
    back.position.set(-width / 2, -height / 2);
    const coin = hudIcon(COIN, height * 0.86);
    coin.x = -width / 2 + height * 0.5;
    const count = text('0', Math.round(height * 0.47), 0xffffff, 0x0b0420, 5);
    count.skew.x = -0.2;
    count.x = coin.x / 2 + width * 0.16;
    root.addChild(back, coin, count);
    return { root, count, coinX: coin.x };
}

/** A price: the coin, its count (gold), its middle on 0, 0. */
export function priceTag(price: number, size: number): PIXI.Container {
    const tag = new PIXI.Container();
    const coin = hudIcon(COIN, size * 1.25);
    const count = text(String(price), size, 0xffe14a, 0x2a1600, Math.max(3, size / 5));
    count.anchor.set(0, 0.5);
    count.skew.x = -0.2;
    coin.x = -(coin.width + 4 + count.width) / 2 + coin.width / 2;
    count.x = coin.x + coin.width / 2 + 4;
    tag.addChild(coin, count);
    return tag;
}
