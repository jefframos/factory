// SwordButton.ts
//
// The HOLO KATANA's button, over HOLD (data/SuperSword): on the pack's hologram card, the sword's picture with its blade
// running through the colours. Ready: rays turning behind it, it wiggles, a green bar with the video's icon (claim it).
// In hand: gold, its time running out on the bar. Cooling down: grey, the bar filling back up with the seconds on it
// (tapped then, a shake: it's just 30 seconds).

import { bakedIcon } from 'core/ui/BakedIcon';
import gsap from 'gsap';
import * as PIXI from 'pixi.js';
import { Gameplay } from '../ads/Gameplay';
import { WallAnalytics } from '../analytics/WallAnalytics';
import { WallAudio } from '../audio/WallAudio';
import { SUPER_SWORD, SuperSword } from '../data/SuperSword';
import { WallProgress } from '../data/WallProgress';
import { FillButton, frame, sprite, text, write } from './parts';

/** Its card, the sword on it, the bar under it (its height, how far under), the rays behind it when ready. */
export const SWORD_BUTTON = { size: 96, icon: 78, bar: { width: 104, height: 34, below: 14 }, rays: 190 };
/** The blade's colours go round this fast (turns a second). */
const HUE_SPEED = 0.45;

export class SwordButton extends PIXI.Container {
    private readonly body = new PIXI.Container();
    private readonly rays = sprite('Image_Effect_Rotate', SWORD_BUTTON.rays);
    private readonly back = frame('ItemFrame02_Single_Hologram1', [25, 28, 25, 27], SWORD_BUTTON.size, SWORD_BUTTON.size);
    private readonly blade = new PIXI.Container();
    private readonly metal = bakedIcon('Wall_sword_metal', SWORD_BUTTON.icon);
    /** The picture's hue turning (holographic), and brighter. */
    private readonly shimmer = new PIXI.ColorMatrixFilter();
    private readonly bar = new FillButton(SWORD_BUTTON.bar.width, SWORD_BUTTON.bar.height, 'Green');
    private readonly words = text('', 22, 0xffffff, 0x100e18, 6);
    private readonly video = bakedIcon('ItemIcon_Video', 30);
    /** Ready: "3x" and the damage's burst (what it does). */
    private readonly hit = bakedIcon('ItemIcon_Damage', 26);
    private clock = 0;
    private busy = false;
    private seen = false;
    private shownPhase = '';

    /** `said`: the big words in the middle as it's claimed. */
    public constructor(private readonly said: (words: string, sub: string) => void) {
        super();
        this.rays.alpha = 0.55;
        this.blade.addChild(bakedIcon('Wall_sword', SWORD_BUTTON.icon), this.metal);
        this.metal.blendMode = PIXI.BLEND_MODES.ADD;
        this.shimmer.resolution = 2;
        this.blade.filters = [this.shimmer];
        this.blade.rotation = -0.12;
        const under = new PIXI.Container();
        under.y = SWORD_BUTTON.size / 2 + SWORD_BUTTON.bar.below;
        this.video.position.set(-SWORD_BUTTON.bar.width / 2 + 22, -2);
        this.words.y = -2;
        under.addChild(this.bar, this.video, this.words, this.hit);
        this.hit.y = -3;
        this.body.addChild(this.rays, this.back, this.blade, under);
        this.addChild(this.body);
        this.eventMode = 'static';
        this.cursor = 'pointer';
        this.hitArea = new PIXI.Rectangle(-SWORD_BUTTON.bar.width / 2, -SWORD_BUTTON.size / 2 - 6, SWORD_BUTTON.bar.width, SWORD_BUTTON.size + SWORD_BUTTON.bar.below + SWORD_BUTTON.bar.height);
        this.on('pointerdown', (event: PIXI.FederatedPointerEvent) => {
            // (Not a punch too.)
            event.stopPropagation();
            void this.tap();
        });
        this.visible = false;
    }

    /** `open`: nothing's over the wall. */
    public update(delta: number, open: boolean): void {
        // (Not while it cools: it comes back as a new offer, a minute on.)
        this.visible = open && SUPER_SWORD.on && WallProgress.best >= SUPER_SWORD.fromWall && SuperSword.phase !== 'cooling';
        if (!this.visible) return;
        if (!this.seen) {
            this.seen = true;
            WallAnalytics.powerShown('katana');
        }
        this.clock += delta;
        const { phase } = SuperSword;
        const ready = phase === 'ready';
        // (The blade through the colours, always: it's what it is.)
        const turn = ((this.clock * HUE_SPEED) % 1) * 360;
        this.shimmer.hue(turn, false);
        this.shimmer.saturate(0.6, true);
        this.shimmer.brightness(1.15, true);
        this.metal.tint = new PIXI.Color({ h: (turn + 120) % 360, s: 90, l: 65 }).toNumber();
        this.rays.visible = phase !== 'cooling';
        this.rays.rotation = this.clock * (ready ? 0.6 : 1.6);
        this.rays.tint = phase === 'active' ? 0xffd23c : 0xffffff;
        this.blade.rotation = -0.12 + (ready ? Math.sin(this.clock * 6) * 0.12 : phase === 'active' ? Math.sin(this.clock * 22) * 0.05 : 0);
        this.body.scale.set(ready ? 1 + 0.04 * Math.sin(this.clock * 5) : 1);
        this.back.alpha = this.blade.alpha = phase === 'cooling' ? 0.55 : 1;
        const video = ready && SUPER_SWORD.video && Gameplay.videos === 'on';
        this.video.visible = video;
        this.hit.visible = ready;
        if (phase !== this.shownPhase) {
            this.shownPhase = phase;
            if (ready) this.bar.set(1, 'Green');
        }
        if (ready) {
            write(this.words, `${SUPER_SWORD.damage}x`, SWORD_BUTTON.bar.width - (video ? 76 : 44));
            // (The video's icon at the left; "3x" and the burst centred together in what's left.)
            const left = video ? -SWORD_BUTTON.bar.width / 2 + 38 : -SWORD_BUTTON.bar.width / 2 + 6;
            const span = this.words.width + 2 + this.hit.width;
            const start = (left + SWORD_BUTTON.bar.width / 2 - 6) / 2 - span / 2;
            this.words.x = start + this.words.width / 2;
            this.hit.x = start + this.words.width + 2 + this.hit.width / 2;
        }
        else {
            this.bar.set(SuperSword.share, phase === 'active' ? 'Yellow' : 'Blue');
            write(this.words, `${Math.ceil(SuperSword.left)}s`, SWORD_BUTTON.bar.width - 16);
            this.words.x = 0;
        }
    }

    private async tap(): Promise<void> {
        if (this.busy) return;
        if (SuperSword.phase !== 'ready') {
            this.refuse();
            return;
        }
        let how: 'used' | 'video' = 'used';
        if (SUPER_SWORD.video && Gameplay.videos === 'on') {
            this.busy = true;
            const watched = await Gameplay.watchVideo();
            this.busy = false;
            if (this.destroyed) return;
            if (!watched) {
                WallAnalytics.power('katana', 'no-video');
                this.refuse();
                return;
            }
            how = 'video';
        }
        SuperSword.start();
        WallAnalytics.power('katana', how);
        WallAudio.play('tool', 1, 0.8);
        WallAudio.play('claim', 0.8, 1.2);
        this.said('HOLO KATANA!', `x${SUPER_SWORD.damage} DAMAGE`);
        gsap.killTweensOf(this.scale);
        this.scale.set(1.35);
        gsap.to(this.scale, { x: 1, y: 1, duration: 0.5, ease: 'back.out(2.4)' });
    }

    private refuse(): void {
        WallAudio.play('error');
        gsap.killTweensOf(this.body);
        gsap.fromTo(this.body, { x: 9 }, { x: 0, duration: 0.35, ease: 'elastic.out(1, 0.2)' });
    }
}
