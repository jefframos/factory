import * as PIXI from 'pixi.js';
import { WardrobeParts } from '../customization/parts';
import { keyLabel, onControlModeChange, usesTouchControls, touchInstructions } from './Controls';
import type { CameraMode } from './CameraRig';
import { WalletHud, formatBalance, type WalletOptions } from '../economy/WalletHud';
import type { Economy } from '../economy/Economy';
import { HudSettings } from './HudSettings';
import type { AudioSettings } from '../../../core/audio/AudioChannels';
import type { CustomizationTheme } from '../customization/Popup';
import { ProgressionBars } from './ProgressionBars';

export interface HudActions {
    move(x: number, y: number): void;
    jump(): void;
    /** Optional: the jump button let go. Given, jump fires on press (not on tap) and this on release (variable jumps). */
    jumpRelease?(): void;
    grab(): void;
    attack(): void;
    throw(): void;
    customize(): void;
    roll(): void;
    cycleCamera(): void;
    toggleMouseCapture(): void;
    releaseMouse(): void;
    toggleRun(): void;
    settingsToggled?(open: boolean, commercial: boolean): void;
    report?(error: unknown): void;
}

export interface HudControlState {
    camera: CameraMode;
    canCaptureMouse: boolean;
    mouseCaptured: boolean;
    canRoll: boolean;
    running: boolean;
}

type ButtonColor = 'Yellow' | 'Green' | 'Blue' | 'Red' | 'Purple';
const ROUND_COLORS: Record<ButtonColor, number> = {
    Yellow: 0x9b865e, Green: 0x508a84, Blue: 0x507eac, Red: 0xa16870, Purple: 0x7d769c,
};
export interface HudTheme {
    jump: ButtonColor;
    grab: ButtonColor;
    attack: ButtonColor;
    throw: ButtonColor;
    customize: ButtonColor;
}
export const DEFAULT_HUD_THEME: HudTheme = {
    jump: 'Green', grab: 'Yellow', attack: 'Red', throw: 'Purple', customize: 'Blue',
};
/** Which optional touch buttons a game shows (all by default): a jump-only game hides grab and run. */
export interface HudButtons {
    grab: boolean;
    run: boolean;
    /** The touch jump button (default shown): a game with its own big action button there hides it. */
    jump?: boolean;
    /** The settings panel: everything (default), or just music and sounds (a release build's). */
    settings?: 'all' | 'sound';
}
/**
 * Optional layout for wide (landscape) screens, off by default (the original layout). Sizes are shares of the screen's
 * height: on a phone held sideways the design scale makes the touch buttons tiny and the top bar huge.
 */
export interface HudLandscape {
    /** The top toolbar (wallet, wheel, counters, buttons) and the bottom bars, scaled by this (1 = as before). */
    toolbar: number;
    bars: number;
    /** The jump button: square (a rounded box, a bigger target), `size` tall and wide, its middle `up` from the bottom and
     * `in` from the right edge (shares of the height). */
    jump: { size: number; up: number; in: number };
    /** The stick: its middle `up` from the bottom and `in` from the left edge, and its size (`scale`, 1 = as designed). */
    stick: { up: number; in: number; scale: number };
}

/** Matches core/Game's UI design resolution without importing the engine into this package. */
export const HUD_DESIGN_SIZE = { width: 720, height: 1080 } as const;

class HudButton extends PIXI.Container {
    private readonly body = new PIXI.Container();
    private readonly icon: PIXI.Sprite;
    private readonly label: PIXI.Text;
    private readonly badge = new PIXI.Container();
    private face: PIXI.Sprite | PIXI.NineSlicePlane;
    private pressed = false;
    private shape = '';
    private readonly iconScale: number;
    private readonly width0: number;

    public constructor(private readonly parts: WardrobeParts, label: string, icon: string, private readonly color: ButtonColor,
        width: number, height: number, action: () => void, private readonly horizontal = false, shortcut = '',
        release?: () => void) {
        super();
        this.width0 = width;
        const small = horizontal && width < 240;
        this.face = horizontal ? parts.button(color, width, height) : parts.sprite('Button_Circle122', width);
        if (!horizontal) {
            this.face.tint = ROUND_COLORS[color];
            this.face.width = this.face.height = width;
        }
        this.face.alpha = horizontal ? 0.9 : 0.72;
        const iconOnly = !label;
        this.icon = parts.sprite(icon, iconOnly ? 54 : small ? 36 : 48);
        this.label = parts.text(label, small ? 26 : 30);
        this.iconScale = this.icon.scale.x;
        if (iconOnly) {
            this.icon.position.set(0, -3);
            this.label.visible = false;
        } else if (horizontal) {
            this.icon.position.set(-width / 2 + (small ? 30 : 44), -3);
            this.label.position.set(small ? 18 : 29, -3);
        } else {
            this.icon.y = -22;
            this.label.y = 30;
        }
        this.icon.eventMode = this.label.eventMode = 'none';
        this.body.addChild(this.face, this.icon, this.label);
        this.addChild(this.body, this.badge);
        if (shortcut) {
            const key = parts.text(shortcut, shortcut.length > 1 ? 18 : 22);
            const back = parts.frame('BasicFrame_Round12', [12, 12, 12, 12], Math.max(40, key.width + 16), 32);
            back.tint = 0x152338;
            back.alpha = 0.92;
            this.badge.addChild(back, key);
            this.badge.position.set(width / 2 - 12, -height / 2 + 8);
            this.badge.eventMode = 'none';
        }
        this.eventMode = 'static';
        this.cursor = 'pointer';
        this.hitArea = horizontal ? new PIXI.RoundedRectangle(-width / 2, -height / 2, width, height, 27)
            : new PIXI.Circle(0, 0, width / 2 + 6);
        this.on('pointerdown', (event: PIXI.FederatedPointerEvent) => {
            event.stopPropagation();
            this.pressed = true;
            this.body.scale.set(0.94);
            this.body.y = 5;
            this.face.alpha = 1;
            // (A hold button acts on press, and tells its release.)
            if (release) action();
        });
        for (const event of ['pointerup', 'pointerupoutside', 'pointercancel'] as const) {
            this.on(event, () => {
                if (release && this.pressed) release();
                this.reset();
            });
        }
        this.on('pointerover', () => { this.face.alpha = 1; });
        this.on('pointerout', () => {
            if (release && this.pressed) release();
            this.reset();
        });
        this.on('pointertap', (event: PIXI.FederatedPointerEvent) => { event.stopPropagation(); if (!release) action(); });
    }

    /** A round button as a square one (`size` across, design units), or back (undefined). */
    public reshape(size?: number): void {
        const key = size === undefined ? '' : `${size}`;
        if (key === this.shape || this.horizontal) return;
        this.shape = key;
        const old = this.face;
        const square = size !== undefined;
        const width = size ?? this.width0;
        const face = square ? this.parts.button(this.color, width, width) : this.parts.sprite('Button_Circle122', width);
        if (!square) {
            face.tint = ROUND_COLORS[this.color];
            face.width = face.height = width;
        }
        face.alpha = old.alpha;
        this.body.addChildAt(face, 0);
        old.destroy();
        this.face = face;
        const grow = width / this.width0;
        this.icon.scale.set(this.iconScale * grow);
        this.icon.y = -22 * grow;
        this.label.scale.set(grow);
        this.label.y = 30 * grow;
        this.badge.position.set(width / 2 - 12, -width / 2 + 8);
        this.hitArea = square ? new PIXI.RoundedRectangle(-width / 2 - 8, -width / 2 - 8, width + 16, width + 16, 27)
            : new PIXI.Circle(0, 0, width / 2 + 6);
    }

    public setLabel(value: string, icon?: string): void {
        if (this.label.text !== value) this.label.text = value;
        if (icon) this.icon.texture = this.parts.texture(icon);
    }
    public showShortcut(show: boolean): void { this.badge.visible = show; }
    /** The icon turned (radians) and/or mirrored (an arrow pointing the other way). */
    public turnIcon(rotation: number, mirror = false): void {
        this.icon.rotation = rotation;
        this.icon.scale.x = Math.abs(this.icon.scale.x) * (mirror ? -1 : 1);
    }
    public reset(): void {
        this.pressed = false;
        this.body.scale.set(1);
        this.body.y = 0;
        this.body.alpha = 1;
        this.face.alpha = 0.78;
    }
}

/** Canvas-only controls using the same atlas primitives and typography as the wardrobe. */
export class PlayHud {
    public readonly app: PIXI.Application;
    public readonly view = new PIXI.Container();
    public readonly progression: ProgressionBars;
    private readonly stick = new PIXI.Container();
    private readonly knob: PIXI.Sprite;
    private readonly jump: HudButton;
    private readonly grab: HudButton;
    private readonly attack: HudButton;
    private readonly throwButton: HudButton;
    private readonly customize: HudButton;
    private readonly customizeNotice = new PIXI.Container();
    private readonly roll: HudButton;
    /** Driving (a vehicle): steer left / right on the left, gas and brake on the right, held. */
    private driving = false;
    /** Driving something that hops (a bike): the jump button stays. */
    private hopping = false;
    private readonly held = { left: false, right: false, gas: false, brake: false };
    private readonly steerLeft: HudButton;
    private readonly steerRight: HudButton;
    private readonly gas: HudButton;
    private readonly brake: HudButton;
    private readonly runButton: HudButton;
    private readonly settingsButton: HudButton;
    private readonly settings: HudSettings;
    private readonly toolbar = new PIXI.Container();
    private readonly prompt: PIXI.Text;
    private readonly status: PIXI.Text;
    private readonly promptPlate: PIXI.NineSlicePlane;
    private readonly statusPlate: PIXI.NineSlicePlane;
    private readonly promptView = new PIXI.Container();
    private readonly statusView = new PIXI.Container();
    private readonly abort = new AbortController();
    private touchMode = usesTouchControls();
    private controlState: HudControlState = { camera: 'third', canCaptureMouse: false, mouseCaptured: false, canRoll: false, running: false };
    private pointer?: number;
    private lastLayout = '';
    public wallet?: WalletHud;
    private wheelButton?: PIXI.Container;
    /** A game's own button in the top right corner (attachCornerButton): where the wardrobe's goes, under it when that's shown. */
    private cornerButton?: HudButton;
    /** The side counters (the trophies, keys...), stacked down the right under the toolbar's button. */
    private readonly counters: { economy: Economy; id: string; kind: 'item' | 'currency'; view: PIXI.Container; icon: PIXI.Sprite;
        text: PIXI.Text; width: number; revision: number }[] = [];
    private readonly parts: WardrobeParts;
    /** The wide-screen layout (see HudLandscape); undefined: the original layout everywhere. */
    public landscape?: HudLandscape;
    private toolbarScale_ = 1;
    /** The top toolbar's scale (screen pixels per design pixel), for a game's own HUD bits placed beside it. */
    public get toolbarScale(): number { return this.toolbarScale_; }
    /** Lays the HUD out again next update (after `landscape` changed). */
    public relayout(): void { this.lastLayout = ''; }

    public constructor(private readonly actions: HudActions, textures: Record<string, PIXI.Texture>,
        theme: HudTheme = DEFAULT_HUD_THEME, audio?: AudioSettings, private readonly shown: HudButtons = { grab: true, run: true }) {
        const parts = new WardrobeParts(textures);
        this.parts = parts;
        this.progression = new ProgressionBars(parts);
        this.app = new PIXI.Application({ resizeTo: window, backgroundAlpha: 0, antialias: true,
            resolution: Math.min(devicePixelRatio, 2), autoDensity: true });
        const canvas = this.app.view;
        if (!(canvas instanceof HTMLCanvasElement)) throw new Error('PIXI HUD requires a canvas');
        canvas.id = 'hud';
        canvas.setAttribute('aria-label', 'Gameplay controls');
        document.body.append(canvas);
        this.app.stage.addChild(this.view, this.toolbar, this.progression);
        const base = parts.sprite('Joystick_play_wheel_bg', 216);
        base.alpha = 0.4;
        const center = parts.sprite('Joystick_play_wheel_bg_center', 68);
        center.alpha = 0.2;
        this.knob = parts.sprite('Joystick_play_wheel_handle', 96);
        this.stick.addChild(base, center, this.knob);
        this.stick.eventMode = 'static';
        this.stick.hitArea = new PIXI.Circle(0, 0, 114);
        this.stick.on('pointerdown', (event: PIXI.FederatedPointerEvent) => {
            if (this.pointer !== undefined) return;
            event.stopPropagation();
            this.pointer = event.pointerId;
            base.alpha = 0.65;
            this.moveStick(event);
        });
        this.stick.on('globalpointermove', (event: PIXI.FederatedPointerEvent) => this.moveStick(event));
        for (const name of ['pointerup', 'pointerupoutside', 'pointercancel'] as const) this.stick.on(name, (event: PIXI.FederatedPointerEvent) => {
            if (event.pointerId === this.pointer) { base.alpha = 0.4; this.clearStick(); }
        });
        this.jump = new HudButton(parts, 'JUMP', 'PictoIcon_Arrow_Up', theme.jump, 148, 140, actions.jump, false, keyLabel('jump'),
            actions.jumpRelease && (() => actions.jumpRelease?.()));
        this.grab = new HudButton(parts, 'GRAB', 'PictoIcon_Hand_Touch', theme.grab, 132, 120, actions.grab, false, keyLabel('interact'));
        this.attack = new HudButton(parts, 'ATTACK', 'PictoIcon_Sword_1', theme.attack, 148, 136, actions.attack, false, keyLabel('attack'));
        this.throwButton = new HudButton(parts, 'THROW', 'PictoIcon_Arrow_Right_1', theme.throw, 132, 120, actions.throw, false, keyLabel('throw'));
        this.customize = new HudButton(parts, '', 'PictoIcon_Clothes', theme.customize, 96, 96, actions.customize, true, keyLabel('customize'));
        const noticeBack = new PIXI.Graphics().lineStyle(3, 0xffffff).beginFill(0xe52e3e).drawCircle(0, 0, 19).endFill();
        const noticeText = parts.text('!', 30);
        noticeText.y = -2;
        this.customizeNotice.addChild(noticeBack, noticeText);
        this.customizeNotice.position.set(38, -38);
        this.customizeNotice.eventMode = 'none';
        this.customizeNotice.visible = false;
        this.customize.addChild(this.customizeNotice);
        this.customize.name = 'hud-customize';
        this.roll = new HudButton(parts, 'ROLL', 'PictoIcon_Again_1', 'Blue', 104, 104, actions.roll, false, keyLabel('roll'));
        this.runButton = new HudButton(parts, 'RUN', 'PictoIcon_Boots', 'Green', 104, 104, actions.toggleRun);
        const hold = (key: keyof PlayHud['held']) => [() => { this.held[key] = true; }, () => { this.held[key] = false; }] as const;
        const [leftDown, leftUp] = hold('left');
        const [rightDown, rightUp] = hold('right');
        const [gasDown, gasUp] = hold('gas');
        const [brakeDown, brakeUp] = hold('brake');
        this.steerLeft = new HudButton(parts, '', 'PictoIcon_Arrow_Right_1', 'Blue', 150, 150, leftDown, false, '', leftUp);
        this.steerLeft.turnIcon(0, true);
        this.steerRight = new HudButton(parts, '', 'PictoIcon_Arrow_Right_1', 'Blue', 150, 150, rightDown, false, '', rightUp);
        this.gas = new HudButton(parts, 'GAS', 'PictoIcon_Arrow_Up', 'Green', 168, 168, gasDown, false, '', gasUp);
        this.brake = new HudButton(parts, 'BRAKE', 'PictoIcon_Arrow_Up', 'Red', 140, 140, brakeDown, false, '', brakeUp);
        this.brake.turnIcon(Math.PI);
        this.settingsButton = new HudButton(parts, '', 'Icon_Setting', 'Blue', 96, 96,
            () => this.settings.setOpen(!this.settings.isOpen), true);
        this.settingsButton.name = 'hud-settings-button';
        this.settings = new HudSettings(parts, {
            cycleCamera: actions.cycleCamera, toggleMouseCapture: actions.toggleMouseCapture, releaseMouse: actions.releaseMouse,
            toggled: (open, commercial) => {
                this.clearStick();
                actions.settingsToggled?.(open, commercial);
            },
            report: error => { if (actions.report) actions.report(error); else console.error('HUD settings:', error); },
        }, audio, shown.settings === 'sound');
        for (const button of this.buttons()) button.showShortcut(!this.touchMode);
        this.prompt = parts.text('', 36);
        this.status = parts.text('', 29, 0xe6f4ff);
        for (const text of [this.prompt, this.status]) {
            text.style.align = 'center';
            text.style.wordWrap = true;
            text.eventMode = 'none';
        }
        this.promptPlate = parts.frame('BasicFrame_Round12', [12, 12, 12, 12], 100, 40);
        this.statusPlate = parts.frame('BasicFrame_Round12', [12, 12, 12, 12], 100, 34);
        for (const plate of [this.promptPlate, this.statusPlate]) {
            plate.tint = 0x182940;
            plate.alpha = 0.86;
        }
        this.promptView.addChild(this.promptPlate, this.prompt);
        this.statusView.addChild(this.statusPlate, this.status);
        this.promptView.eventMode = this.statusView.eventMode = 'none';
        this.view.addChild(this.stick, this.jump, this.grab, this.attack, this.throwButton, this.roll, this.runButton,
            this.steerLeft, this.steerRight, this.gas, this.brake, this.promptView, this.statusView);
        this.toolbar.addChild(this.customize, this.settingsButton);
        this.app.stage.addChild(this.settings);
        const options = { signal: this.abort.signal };
        onControlModeChange(() => { this.actions.releaseMouse(); this.clearStick(); this.setTouchMode(usesTouchControls()); }, options.signal);
        // (The stick must never stay held without a finger on it: a finger slid off the screen, a system gesture, the
        // page losing focus, can all swallow the release PIXI would see. Whatever ends that pointer anywhere lets go;
        // no finger left on the screen at all lets go; so does leaving the page.)
        const release = (event: PointerEvent) => { if (event.pointerId === this.pointer) this.clearStick(); };
        for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
            window.addEventListener(name, release, { ...options, capture: true });
        }
        const fingers = (event: TouchEvent) => { if (this.pointer !== undefined && event.touches.length === 0) this.clearStick(); };
        for (const name of ['touchend', 'touchcancel'] as const) window.addEventListener(name, fingers, { ...options, capture: true });
        window.addEventListener('blur', () => { if (this.pointer !== undefined) this.clearStick(); }, options);
        document.addEventListener('visibilitychange', () => { if (document.hidden && this.pointer !== undefined) this.clearStick(); }, options);
        this.update('', false, undefined, false, '');
    }

    private buttons(): HudButton[] {
        return [this.jump, this.grab, this.attack, this.throwButton, this.customize, this.roll, this.runButton, this.settingsButton,
            this.steerLeft, this.steerRight, this.gas, this.brake];
    }

    /** Driving a vehicle: the touch controls become a car's (steer left / right, gas, brake; GRAB gets out). */
    public setDriving(driving: boolean, hop = false): void {
        if (driving === this.driving && hop === this.hopping) return;
        this.hopping = hop;
        if (driving === this.driving) { this.lastLayout = ''; return; }
        this.driving = driving;
        this.clearStick();
        for (const key of Object.keys(this.held) as (keyof PlayHud['held'])[]) this.held[key] = false;
        for (const button of [this.steerLeft, this.steerRight, this.gas, this.brake]) button.reset();
        this.lastLayout = '';
    }
    /** The held driving buttons: steer (-1 left .. 1 right), throttle (1 gas, -1 brake / reverse). */
    public get driveInput(): { steer: number; throttle: number } {
        return { steer: Number(this.held.right) - Number(this.held.left), throttle: Number(this.held.gas) - Number(this.held.brake) };
    }

    private setTouchMode(touch: boolean): void {
        if (this.touchMode === touch) return;
        this.touchMode = touch;
        for (const button of this.buttons()) button.showShortcut(!touch);
        this.lastLayout = '';
        this.layout();
    }

    public toggleControls(): void {
        this.settings.setOpen(!this.settings.isOpen, true);
    }

    public get controlsOpen(): boolean { return this.settings.isOpen; }
    public tutorialTarget(action: 'move' | 'jump'): PIXI.Point {
        return (action === 'move' ? this.stick : this.jump).toGlobal(new PIXI.Point());
    }
    public setTheme(theme: Partial<CustomizationTheme>): void { this.settings.setTheme(theme); }

    private moveStick(event: PIXI.FederatedPointerEvent): void {
        if (event.pointerId !== this.pointer) return;
        const point = this.stick.toLocal(event.global);
        const magnitude = Math.hypot(point.x, point.y);
        const factor = magnitude > 60 ? 60 / magnitude : 1;
        this.knob.position.set(point.x * factor, point.y * factor);
        this.actions.move(this.knob.x / 60, this.knob.y / 60);
    }
    private clearStick(): void {
        this.pointer = undefined;
        this.stick.children[0].alpha = 0.4;
        this.knob.position.set(0, 0);
        this.actions.move(0, 0);
    }
    private customizeAllowed = true;
    private modal = false;
    /** Unseen cosmetics acquired by the host; opening the wardrobe acknowledges them. */
    public setCustomizeNotice(visible: boolean): void { this.customizeNotice.visible = visible; }
    /** The wardrobe's button shown (default) or not (a game that opens its wardrobe later on). */
    public allowCustomize(allowed: boolean): void {
        if (allowed === this.customizeAllowed) return;
        this.customizeAllowed = allowed;
        this.customize.visible = allowed && !this.modal;
        this.relayout();
    }
    public setModal(open: boolean, showWallet = false): void {
        this.modal = open;
        this.view.visible = !open;
        this.toolbar.visible = !open || showWallet;
        this.settingsButton.visible = !open;
        this.customize.visible = !open && this.customizeAllowed;
        if (this.wheelButton) this.wheelButton.visible = !open;
        if (this.cornerButton) this.cornerButton.visible = !open;
        this.progression.visible = !open;
        if (open) {
            this.clearStick();
            for (const button of this.buttons()) button.reset();
        }
    }
    public attachEconomy(economy: Economy, open: (currency?: string, lane?: string) => void, options?: WalletOptions): void {
        this.wallet?.destroy({ children: true });
        this.wallet = new WalletHud(economy, this.parts, open, options);
        this.toolbar.addChild(this.wallet);
        this.lastLayout = '';
    }
    /** A game's own round button in the top right (e.g. restart): `icon` a UI kit picto, `shortcut` its key's label. */
    public attachCornerButton(icon: string, color: ButtonColor, action: () => void, shortcut = ''): void {
        this.cornerButton?.destroy({ children: true });
        this.cornerButton = new HudButton(this.parts, '', icon, color, 96, 96, action, true, shortcut);
        this.cornerButton.name = 'hud-corner-button';
        this.cornerButton.showShortcut(!this.touchMode && !!shortcut);
        this.toolbar.addChild(this.cornerButton);
        this.lastLayout = '';
    }
    public attachWheel(button: PIXI.Container): void {
        this.wheelButton = button;
        this.toolbar.addChild(button);
        this.lastLayout = '';
    }
    /** An item's count (the trophies, say) as a side counter. */
    public attachItemCounter(economy: Economy, id: string): void { this.attachCounter(economy, id); }
    /**
     * A side counter down the right: a pill, the item's or currency's icon popping out of its left end, the count; `plus`:
     * a green + on its right end (tap: that, a currency's shop, say). A currency shown here: leave it out of the wallet
     * (attachEconomy's `hidden`). The same id again: replaced.
     */
    public attachCounter(economy: Economy, id: string, options: { kind?: 'item' | 'currency'; plus?: () => void } = {}): void {
        const kind = options.kind ?? 'item';
        const def = kind === 'item' ? economy.config.items.find(item => item.id === id) : economy.config.currencies.find(currency => currency.id === id);
        if (!def) throw new Error(`Unknown HUD ${kind}: ${id}`);
        const old = this.counters.findIndex(counter => counter.id === id);
        if (old >= 0) this.counters.splice(old, 1)[0].view.destroy({ children: true });
        const width = options.plus ? 158 : 124, height = 48;
        const view = new PIXI.Container();
        view.name = `counter:${id}`;
        const plate = new PIXI.Graphics();
        plate.lineStyle(3, 0xffffff, 0.22);
        plate.beginFill(0x182940, 0.94);
        plate.drawRoundedRect(-width / 2, -height / 2, width, height, height / 2);
        plate.endFill();
        const icon = this.parts.sprite(def.icon, 58);
        icon.position.set(-width / 2 + 18, -3);
        const text = this.parts.text('', 26, 'color' in def ? def.color : 0xffffff, width - 82);
        text.x = options.plus ? 2 : 14;
        view.addChild(plate, icon, text);
        if (options.plus) {
            const plus = new PIXI.Container();
            plus.position.set(width / 2 - 24, 0);
            plus.addChild(this.parts.button('Green', 36, 36), this.parts.text('+', 30));
            view.addChild(plus);
            view.eventMode = 'static';
            view.cursor = 'pointer';
            view.hitArea = new PIXI.Rectangle(-width / 2, -height / 2 - 8, width, height + 16);
            view.on('pointerdown', event => event.stopPropagation());
            const tap = options.plus;
            view.on('pointertap', event => { event.stopPropagation(); tap(); });
        } else view.eventMode = 'none';
        this.counters.push({ economy, id, kind, view, icon, text, width, revision: -1 });
        this.toolbar.addChild(view);
        this.lastLayout = '';
    }
    /** Under the last side counter, at its right edge (global): where a game stacks its own buttons on, right aligned. */
    public countersBottom(): PIXI.Point {
        const last = this.counters[this.counters.length - 1];
        return last ? last.view.toGlobal(new PIXI.Point(last.width / 2, 30)) : this.customize.toGlobal(new PIXI.Point(48, 60));
    }
    public rewardTarget(currency?: string, item?: string): PIXI.Point {
        const counter = this.counters.find(counter => counter.kind === 'currency' ? counter.id === currency && !item : counter.id === item);
        if (counter) return counter.icon.toGlobal(new PIXI.Point());
        return currency && this.wallet ? this.wallet.target(currency) : this.customize.toGlobal(new PIXI.Point());
    }
    public update(prompt: string, grabbing: boolean, action: string | undefined, canThrow: boolean, status: string,
        controls: HudControlState = this.controlState, delta = 1 / 60): void {
        this.controlState = controls;
        this.wallet?.update();
        for (const counter of this.counters) {
            // (A currency's counts up as its reward lands, like the wallet's.)
            if (counter.kind === 'item' && counter.revision === counter.economy.revision) continue;
            counter.revision = counter.economy.revision;
            const value = counter.kind === 'item' ? counter.economy.snapshot().inventory[counter.id] ?? 0
                : this.wallet?.displayBalance(counter.id) ?? counter.economy.balance(counter.id);
            const text = formatBalance(value);
            if (counter.text.text !== text) counter.text.text = text;
        }
        this.progression.update(delta);
        this.view.eventMode = controls.mouseCaptured ? 'none' : 'auto';
        this.toolbar.eventMode = controls.mouseCaptured ? 'none' : 'auto';
        this.settings.update(controls, this.touchMode, this.app.screen.width, this.app.screen.height);
        this.prompt.text = this.touchMode ? touchInstructions(prompt, action) : prompt;
        this.status.text = this.touchMode ? touchInstructions(status, action) : status;
        this.promptView.visible = !!prompt;
        this.statusView.visible = !!status;
        this.grab.setLabel(this.driving ? 'GET OUT' : grabbing ? 'LET GO' : 'GRAB');
        const walking = this.touchMode && !this.driving;
        this.stick.visible = walking;
        this.jump.visible = (walking || this.touchMode && this.driving && this.hopping) && this.shown.jump !== false;
        this.jump.setLabel(this.driving ? 'HOP' : 'JUMP');
        this.grab.visible = this.touchMode && (this.shown.grab || this.driving);
        this.runButton.visible = walking && this.shown.run;
        this.attack.visible = walking && !!action;
        this.throwButton.visible = walking && canThrow && !grabbing;
        this.roll.visible = walking && controls.canRoll && !grabbing;
        for (const button of [this.steerLeft, this.steerRight, this.gas, this.brake]) button.visible = this.touchMode && this.driving;
        this.runButton.setLabel(controls.running ? 'RUN ON' : 'RUN');
        this.runButton.alpha = controls.running ? 1 : 0.75;
        if (action) this.attack.setLabel(action, action === 'FIRE' ? 'PictoIcon_Target'
            : action === 'MINE' ? 'PictoIcon_Pickax' : 'PictoIcon_Sword_1');
        this.layout();
    }
    private layout(): void {
        const { width, height } = this.app.screen;
        const wide = this.landscape && width > height ? this.landscape : undefined;
        this.progression.layout(width, height, wide?.bars);
        const key = `${width}|${height}|${!!wide}|${this.driving}|${this.hopping}|${this.progression.bottomInset}|${this.prompt.text}|${this.status.text}|${this.touchMode}|${this.controlState.camera}|${this.controlState.mouseCaptured}|${this.controlState.canCaptureMouse}`;
        if (key === this.lastLayout) return;
        this.lastLayout = key;
        const scale = Math.min(width / HUD_DESIGN_SIZE.width, height / HUD_DESIGN_SIZE.height);
        this.view.scale.set(scale);
        this.view.position.set((width - HUD_DESIGN_SIZE.width * scale) / 2, (height - HUD_DESIGN_SIZE.height * scale) / 2);
        const left = -this.view.x / scale;
        const top = -this.view.y / scale;
        const right = left + width / scale;
        const bottom = top + (height - this.progression.bottomInset) / scale;
        const center = (left + right) / 2;
        const toolbarScale = Math.min(width / 720, height / 600, 0.85) * (wide?.toolbar ?? 1);
        this.toolbarScale_ = toolbarScale;
        this.toolbar.scale.set(toolbarScale);
        const toolbarWidth = width / toolbarScale;
        const compact = toolbarWidth < 920;
        this.wallet?.position.set(toolbarWidth / 2, 52);
        // (Narrow: the buttons go under the wallet, under every row of it (a fourth currency wraps onto a second).)
        const drop = compact && this.wallet ? (this.wallet.rows - 1) * 86 : 0;
        this.settingsButton.position.set(62, compact && this.wallet ? 164 + drop : 62);
        this.customize.position.set(toolbarWidth - 62, compact && this.wallet ? 164 + drop : 62);
        this.cornerButton?.position.set(toolbarWidth - 62, (compact && this.wallet ? 164 + drop : 62) + (this.customize.visible ? 118 : 0));
        this.wheelButton?.position.set(70, compact && this.wallet ? 302 + drop : 200);
        this.counters.forEach((counter, i) => counter.view.position.set(toolbarWidth - 18 - counter.width / 2,
            (compact && this.wallet ? 260 + drop : 170) + i * 62));
        this.stick.position.set(left + 148, bottom - 154);
        this.jump.position.set(right - 106, bottom - 114);
        this.stick.scale.set(1);
        this.jump.reshape(undefined);
        if (wide) {
            // (Shares of the screen's height, into design units.)
            const unit = height / scale;
            const size = wide.jump.size * unit;
            this.jump.reshape(size);
            this.jump.position.set(right - wide.jump.in * unit, top + (1 - wide.jump.up) * unit);
            this.stick.scale.set(wide.stick.scale);
            this.stick.position.set(left + wide.stick.in * unit, top + (1 - wide.stick.up) * unit);
        }
        this.grab.position.set(right - 266, bottom - 102);
        this.attack.position.set(right - 106, bottom - 280);
        this.throwButton.position.set(right - 266, bottom - 254);
        this.roll.position.set(left + 148, bottom - 330);
        this.runButton.position.set(left + 320, bottom - 276);
        // (Driving: steering on the left thumb, the pedals on the right; getting out above them.)
        this.steerLeft.position.set(left + 110, bottom - 120);
        this.steerRight.position.set(left + 290, bottom - 120);
        this.gas.position.set(right - 112, bottom - 124);
        this.brake.position.set(right - 290, bottom - 104);
        if (this.driving) {
            this.grab.position.set(right - 300, bottom - 300);
            // (A bike's hop above the gas.)
            this.jump.reshape(undefined);
            this.jump.position.set(right - 112, bottom - 330);
        }
        const narrow = right - left < 1000;
        this.prompt.style.wordWrapWidth = narrow ? right - left - 64 : right - left - 770;
        this.promptView.position.set(center, bottom - (narrow ? 400 : 54));
        this.status.style.wordWrapWidth = narrow ? right - left - 82 : right - left - 770;
        this.statusView.position.set(center, top + ((this.wallet ? compact ? 244 + drop : 202 : 144) * toolbarScale) / scale);
        for (const [plate, text] of [[this.promptPlate, this.prompt], [this.statusPlate, this.status]] as const) {
            plate.width = Math.max(170, text.width + 48);
            plate.height = text.height + 28;
            plate.position.set(-plate.width / 2, -plate.height / 2);
        }
    }
    /** Used by camera/gizmo listeners so a HUD press cannot start a world drag. */
    public containsPoint(x: number, y: number): boolean {
        if (!this.view.visible || this.settings.isOpen) return true;
        return [this.stick, ...this.buttons(), ...(this.wallet ? [this.wallet] : []), ...(this.wheelButton ? [this.wheelButton] : [])]
            .some((item) => item.visible && item.getBounds().contains(x, y));
    }
    public dispose(): void { this.abort.abort(); this.clearStick(); this.settings.dispose(); this.app.destroy(true, { children: true }); }
}
