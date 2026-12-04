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
}
/** Matches core/Game's UI design resolution without importing the engine into this package. */
export const HUD_DESIGN_SIZE = { width: 720, height: 1080 } as const;

class HudButton extends PIXI.Container {
    private readonly body = new PIXI.Container();
    private readonly icon: PIXI.Sprite;
    private readonly label: PIXI.Text;
    private readonly badge = new PIXI.Container();
    private readonly face: PIXI.Sprite | PIXI.NineSlicePlane;
    private pressed = false;

    public constructor(private readonly parts: WardrobeParts, label: string, icon: string, color: ButtonColor,
        width: number, height: number, action: () => void, horizontal = false, shortcut = '', release?: () => void) {
        super();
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

    public setLabel(value: string, icon?: string): void {
        if (this.label.text !== value) this.label.text = value;
        if (icon) this.icon.texture = this.parts.texture(icon);
    }
    public showShortcut(show: boolean): void { this.badge.visible = show; }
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
    private readonly roll: HudButton;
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
    private itemCounter?: { economy: Economy; id: string; view: PIXI.Container; text: PIXI.Text; revision: number };
    private readonly parts: WardrobeParts;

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
        this.customize.name = 'hud-customize';
        this.roll = new HudButton(parts, 'ROLL', 'PictoIcon_Again_1', 'Blue', 104, 104, actions.roll, false, keyLabel('roll'));
        this.runButton = new HudButton(parts, 'RUN', 'PictoIcon_Boots', 'Green', 104, 104, actions.toggleRun);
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
        }, audio);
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
            this.promptView, this.statusView);
        this.toolbar.addChild(this.customize, this.settingsButton);
        this.app.stage.addChild(this.settings);
        const options = { signal: this.abort.signal };
        onControlModeChange(() => { this.actions.releaseMouse(); this.clearStick(); this.setTouchMode(usesTouchControls()); }, options.signal);
        this.update('', false, undefined, false, '');
    }

    private buttons(): HudButton[] {
        return [this.jump, this.grab, this.attack, this.throwButton, this.customize, this.roll, this.runButton, this.settingsButton];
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
    public setModal(open: boolean, showWallet = false): void {
        this.view.visible = !open;
        this.toolbar.visible = !open || showWallet;
        this.customize.visible = this.settingsButton.visible = !open;
        if (this.wheelButton) this.wheelButton.visible = !open;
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
    public attachWheel(button: PIXI.Container): void {
        this.wheelButton = button;
        this.toolbar.addChild(button);
        this.lastLayout = '';
    }
    public attachItemCounter(economy: Economy, id: string): void {
        const item = economy.config.items.find(item => item.id === id);
        if (!item) throw new Error(`Unknown HUD item: ${id}`);
        this.itemCounter?.view.destroy({ children: true });
        const view = new PIXI.Container();
        view.name = `item-counter:${id}`;
        view.eventMode = 'none';
        const text = this.parts.text('', 29);
        text.y = 48;
        view.addChild(this.parts.sprite(item.icon, 70), text);
        this.itemCounter = { economy, id, view, text, revision: -1 };
        this.toolbar.addChild(view);
        this.lastLayout = '';
    }
    public rewardTarget(currency?: string, item?: string): PIXI.Point {
        return currency && this.wallet ? this.wallet.target(currency)
            : (this.itemCounter && this.itemCounter.id === item ? this.itemCounter.view : this.customize).toGlobal(new PIXI.Point());
    }
    public update(prompt: string, grabbing: boolean, action: string | undefined, canThrow: boolean, status: string,
        controls: HudControlState = this.controlState, delta = 1 / 60): void {
        this.controlState = controls;
        this.wallet?.update();
        if (this.itemCounter && this.itemCounter.revision !== this.itemCounter.economy.revision) {
            this.itemCounter.revision = this.itemCounter.economy.revision;
            this.itemCounter.text.text = formatBalance(this.itemCounter.economy.snapshot().inventory[this.itemCounter.id] ?? 0);
        }
        this.progression.update(delta);
        this.view.eventMode = controls.mouseCaptured ? 'none' : 'auto';
        this.toolbar.eventMode = controls.mouseCaptured ? 'none' : 'auto';
        this.settings.update(controls, this.touchMode, this.app.screen.width, this.app.screen.height);
        this.prompt.text = this.touchMode ? touchInstructions(prompt, action) : prompt;
        this.status.text = this.touchMode ? touchInstructions(status, action) : status;
        this.promptView.visible = !!prompt;
        this.statusView.visible = !!status;
        this.grab.setLabel(grabbing ? 'LET GO' : 'GRAB');
        this.stick.visible = this.jump.visible = this.touchMode;
        this.grab.visible = this.touchMode && this.shown.grab;
        this.runButton.visible = this.touchMode && this.shown.run;
        this.attack.visible = this.touchMode && !!action;
        this.throwButton.visible = this.touchMode && canThrow && !grabbing;
        this.roll.visible = this.touchMode && controls.canRoll && !grabbing;
        this.runButton.setLabel(controls.running ? 'RUN ON' : 'RUN');
        this.runButton.alpha = controls.running ? 1 : 0.75;
        if (action) this.attack.setLabel(action, action === 'FIRE' ? 'PictoIcon_Target'
            : action === 'MINE' ? 'PictoIcon_Pickax' : 'PictoIcon_Sword_1');
        this.layout();
    }
    private layout(): void {
        const { width, height } = this.app.screen;
        this.progression.layout(width, height);
        const key = `${width}|${height}|${this.progression.bottomInset}|${this.prompt.text}|${this.status.text}|${this.touchMode}|${this.controlState.camera}|${this.controlState.mouseCaptured}|${this.controlState.canCaptureMouse}`;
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
        const toolbarScale = Math.min(width / 720, height / 600, 0.85);
        this.toolbar.scale.set(toolbarScale);
        const toolbarWidth = width / toolbarScale;
        const compact = toolbarWidth < 920;
        this.wallet?.position.set(toolbarWidth / 2, 52);
        this.settingsButton.position.set(62, compact && this.wallet ? 164 : 62);
        this.customize.position.set(toolbarWidth - 62, compact && this.wallet ? 164 : 62);
        this.wheelButton?.position.set(70, compact && this.wallet ? 302 : 200);
        this.itemCounter?.view.position.set(toolbarWidth - 70, compact && this.wallet ? 302 : 200);
        this.stick.position.set(left + 148, bottom - 154);
        this.jump.position.set(right - 106, bottom - 114);
        this.grab.position.set(right - 266, bottom - 102);
        this.attack.position.set(right - 106, bottom - 280);
        this.throwButton.position.set(right - 266, bottom - 254);
        this.roll.position.set(left + 148, bottom - 330);
        this.runButton.position.set(left + 320, bottom - 276);
        const narrow = right - left < 1000;
        this.prompt.style.wordWrapWidth = narrow ? right - left - 64 : right - left - 770;
        this.promptView.position.set(center, bottom - (narrow ? 400 : 54));
        this.status.style.wordWrapWidth = narrow ? right - left - 82 : right - left - 770;
        this.statusView.position.set(center, top + ((this.wallet ? compact ? 244 : 202 : 144) * toolbarScale) / scale);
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
