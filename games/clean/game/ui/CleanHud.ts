// CleanHud.ts
//
// Over the garage: up top, which car this is (a badge) and how clean it is (a bar, its share in it); big words in the
// middle when one's done; and a line at the foot that says what to do (scrub the car; drag beside it to turn it), till
// it's been done. Kept inside the phone's safe area.

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { Game } from 'core/Game';
import { HudBar } from './HudBar';
import { fit, sprite, text, write } from './parts';

const BAR = { width: 420, height: 46, top: 70, color: 0x35c7ff, done: 0x5cf03c };
const BADGE = { size: 82, in: 4 };
const HINT = { up: 150, size: 30 };

export class CleanHud extends PIXI.Container {
    private readonly top = new PIXI.Container();
    private readonly bar = new HudBar(BAR.width, BAR.height, BAR.color);
    private readonly share = text('0%', 30, 0xffffff, 0x0a2a4a, 7);
    private readonly label = text('CLEAN', 22, 0xbfeaff, 0x0a2a4a, 5);
    private readonly carNumber = text('1', 34, 0xffffff, 0x1f49a8, 7);
    private readonly banner = new PIXI.Container();
    private readonly bannerText = text('', 66, 0xfff27a, 0x0a3a6a, 12);
    private readonly hint = text('', HINT.size, 0xffffff, 0x0a2a4a, 7);
    private shown = -1;

    public constructor() {
        super();
        this.bar.x = -BAR.width / 2;
        this.bar.setFrom(BADGE.size / 2 - BADGE.in);
        const badge = sprite('Slider_Level02_Icon_Badge_Blue', BADGE.size);
        badge.x = -BAR.width / 2 + BADGE.in;
        this.carNumber.position.set(badge.x, -2);
        this.share.y = -2;
        this.label.position.set(0, -BAR.height / 2 - 14);
        this.top.addChild(this.bar, this.label, this.share, badge, this.carNumber);
        this.banner.addChild(this.bannerText);
        this.banner.visible = false;
        this.hint.alpha = 0;
        this.addChild(this.top, this.hint, this.banner);
        this.eventMode = 'none';
    }

    /** Which car this is (counting all cleaned). */
    public setCar(number: number): void {
        write(this.carNumber, String(number), BADGE.size - 26);
    }

    /** How clean it is (0 to 1). */
    public setClean(share: number): void {
        const percent = Math.floor(share * 100);
        this.bar.setShare(share);
        this.bar.setColor(share >= 1 ? BAR.done : BAR.color);
        if (percent === this.shown) return;
        this.shown = percent;
        write(this.share, `${percent}%`);
    }

    /** Big words in the middle for a moment. */
    public announce(words: string, seconds = 1.2): void {
        gsap.killTweensOf([this.banner, this.banner.scale]);
        this.bannerText.text = words;
        const screen = Game.safeScreenData ?? Game.overlayScreenData;
        if (screen) fit(this.bannerText, screen.width - 60);
        this.banner.visible = true;
        this.banner.alpha = 1;
        this.banner.scale.set(0.3);
        gsap.to(this.banner.scale, { x: 1, y: 1, duration: 0.4, ease: 'back.out(2.4)' });
        gsap.to(this.banner, { alpha: 0, duration: 0.3, delay: seconds, onComplete: () => void (this.banner.visible = false) });
    }

    /** What to do, at the foot ('' : gone). */
    public setHint(words: string): void {
        gsap.killTweensOf(this.hint);
        if (!words) {
            gsap.to(this.hint, { alpha: 0, duration: 0.3 });
            return;
        }
        this.hint.text = words;
        const screen = Game.safeScreenData ?? Game.overlayScreenData;
        if (screen) fit(this.hint, screen.width - 40);
        gsap.to(this.hint, { alpha: 1, duration: 0.3 });
    }

    public reposition(): void {
        const screen = Game.safeScreenData ?? Game.overlayScreenData;
        if (!screen) return;
        const { topLeft, width, height, center } = screen;
        this.top.position.set(center.x, topLeft.y + BAR.top);
        this.top.scale.set(Math.min(1, (width - 40) / (BAR.width + 40)));
        this.hint.position.set(center.x, topLeft.y + height - HINT.up);
        this.banner.position.set(center.x, topLeft.y + height * 0.3);
    }

    public override destroy(): void {
        gsap.killTweensOf([this.banner, this.banner.scale, this.hint]);
        super.destroy({ children: true });
    }
}
