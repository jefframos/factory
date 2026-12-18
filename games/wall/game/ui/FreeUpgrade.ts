// FreeUpgrade.ts
//
// PUNCH HARDER's next level for a video: a card of its own in the look offer's slot (the HUD's left column, never by the buy
// cards, so they never move when it comes or goes). CrazyGames' rules for it: the video's icon on it; it's there only after a
// level's been bought with cash, and once taken, not again till the next one's bought with cash; never while the level can be
// bought with the cash there is. The look offer and a video's bubble come first: it makes way for them.

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { Gameplay } from '../ads/Gameplay';
import { WallAudio } from '../audio/WallAudio';
import { WallProgress } from '../data/WallProgress';
import { toolAt, toolRarity } from '../data/WallConfig';
import { costStrip } from './Wardrobe';
import { flag, frame, sprite, text, write } from './parts';

/** As big as the look offer (its slot): the picture (`artY`), the level (`nameY`), the video button (`costY`). */
const CARD = { width: 168, height: 168, art: 86, artY: -28, nameY: 18, costY: 52 };

export interface FreeUpgradeActions {
    /** The level given (the scene shows it as it does a bought one). */
    give(): void;
}

export class FreeUpgrade extends PIXI.Container {
    private readonly body = new PIXI.Container();
    private readonly back = frame('ItemFrame02_Single_Green', [25, 28, 25, 27], CARD.width, CARD.height);
    private readonly focus = frame('ItemFrame_FocusLine', [36, 35, 36, 35], CARD.width + 14, CARD.height + 14);
    private readonly rays = sprite('Image_Effect_Rotate', 210);
    private readonly picture = new PIXI.Container();
    private readonly icon = new PIXI.Sprite();
    private readonly metal = new PIXI.Sprite();
    private readonly levelText = text('', 24, 0xffec82, 0x100e18, 6);
    private readonly flagText = text('FREE!', 24, 0xffffff);
    private readonly cost = costStrip({ video: true, can: true }, CARD.width - 26, CARD.costY);
    /** A level's been bought with cash since the last one taken here (not kept: a reload waits for the next buy). */
    private armed = false;
    private up = false;
    private busy = false;
    private shownLevel = -1;
    private clock = 0;

    public constructor(private readonly actions: FreeUpgradeActions) {
        super();
        this.visible = false;
        this.rays.y = -26;
        this.rays.alpha = 0.45;
        const inside = new PIXI.Graphics().beginFill(0xffffff).drawRoundedRect(-CARD.width / 2 + 7, -CARD.height / 2 + 8, CARD.width - 14, CARD.height - 16, 18).endFill();
        this.rays.mask = inside;
        this.icon.anchor.set(0.5);
        this.metal.anchor.set(0.5);
        this.picture.y = CARD.artY;
        this.picture.addChild(this.icon, this.metal);
        this.levelText.y = CARD.nameY;
        const tail = flag(this.flagText, 100);
        tail.y = -CARD.height / 2;
        this.body.addChild(this.focus, this.back, inside, this.rays, this.picture, this.levelText, this.cost, tail);
        this.addChild(this.body);
        this.eventMode = 'static';
        this.cursor = 'pointer';
        this.on('pointerdown', (event: PIXI.FederatedPointerEvent) => {
            event.stopPropagation();
            void this.take();
        });
    }

    /** A level of PUNCH HARDER bought with cash: the offer may come. */
    public arm(): void {
        this.armed = true;
    }

    /** `allowed`: a wall's being hit and nothing's open; `slotFree`: no look offer or bubble in the slot. */
    public update(delta: number, allowed: boolean, slotFree: boolean): void {
        if (this.busy) return;
        const level = WallProgress.punchLevel;
        const want = allowed && slotFree && this.armed && level > 0 && Gameplay.videos !== 'off' && !WallProgress.canPunchHarder;
        if (want !== this.up) this.setUp(want);
        if (!this.up) return;
        if (level !== this.shownLevel) this.draw(level);
        this.clock += delta;
        this.rays.rotation = this.clock * 0.5;
        this.focus.alpha = 0.6 + 0.4 * Math.sin(this.clock * 5);
        this.picture.y = CARD.artY + Math.sin(this.clock * 3) * 3;
    }

    /** The next level's tool, its metal's colour, and its number. */
    private draw(level: number): void {
        this.shownLevel = level;
        const next = toolAt(level + 1);
        this.back.texture = PIXI.Texture.from(`ItemFrame02_Single_${toolRarity(level + 1).frame}`);
        this.icon.texture = PIXI.Texture.from(`Wall_${next.base}`);
        this.icon.scale.set(CARD.art / Math.max(this.icon.texture.width, this.icon.texture.height, 1));
        this.metal.visible = !!next.tint;
        if (next.tint) {
            this.metal.texture = PIXI.Texture.from(`Wall_${next.base}_metal`);
            this.metal.scale.copyFrom(this.icon.scale);
            this.metal.tint = PIXI.utils.string2hex(next.tint);
        }
        write(this.levelText, `LV${level + 1}`, CARD.width - 30);
    }

    private setUp(up: boolean): void {
        this.up = up;
        gsap.killTweensOf(this.body.scale);
        if (up) {
            this.shownLevel = -1;
            this.visible = true;
            this.body.scale.set(0.1);
            gsap.to(this.body.scale, { x: 1, y: 1, duration: 0.45, ease: 'back.out(2.2)' });
            return;
        }
        gsap.to(this.body.scale, { x: 0, y: 0, duration: 0.2, ease: 'back.in(1.6)', onComplete: () => {
            if (!this.up) this.visible = false;
        } });
    }

    private async take(): Promise<void> {
        if (!this.up || this.busy) return;
        this.busy = true;
        const watched = await Gameplay.watchVideo();
        this.busy = false;
        if (this.destroyed) return;
        if (!watched) {
            WallAudio.play('error');
            return;
        }
        // (Taken: not again till a level's bought with cash.)
        this.armed = false;
        this.setUp(false);
        this.actions.give();
    }
}
