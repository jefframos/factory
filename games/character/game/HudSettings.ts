import * as PIXI from 'pixi.js';
import { WardrobeParts } from '../customization/parts';
import { keyLabel, setTouchControls } from './Controls';
import type { CameraMode } from './CameraRig';
import type { AudioSettings } from '../../../core/audio/AudioChannels';
import type { CustomizationTheme } from '../customization/Popup';

interface SettingsState {
    camera: CameraMode;
    canCaptureMouse: boolean;
    mouseCaptured: boolean;
}
interface SettingsActions {
    toggled(open: boolean, commercial: boolean): void;
    cycleCamera(): void;
    toggleMouseCapture(): void;
    releaseMouse(): void;
    report(error: unknown): void;
}
const CAMERA_NAMES: Record<CameraMode, string> = {
    third: 'THIRD PERSON', rear: 'REAR CHASE', top: 'TOP DOWN',
    iso: 'ISOMETRIC', side: 'SIDE VIEW', orbit: 'ORBIT',
};

/** Wall-style settings, with only the options supported by this host's controller. */
export class HudSettings extends PIXI.Container {
    public isOpen = false;
    private readonly dim = new PIXI.Graphics();
    private readonly panel = new PIXI.Container();
    private state: SettingsState = { camera: 'third', canCaptureMouse: false, mouseCaptured: false };
    private touch = false;
    private help = false;
    private screenWidth = 0;
    private screenHeight = 0;
    private theme: Pick<CustomizationTheme, 'masterColor' | 'pattern' | 'patternOpacity'> = {
        masterColor: '#4479cf', pattern: 'stars', patternOpacity: 0.1,
    };
    private readonly abort = new AbortController();

    public constructor(private readonly parts: WardrobeParts, private readonly actions: SettingsActions,
        private readonly audio?: AudioSettings, private readonly soundOnly = false) {
        super();
        this.visible = false;
        this.name = 'hud-settings';
        this.dim.eventMode = 'static';
        this.dim.on('pointerdown', event => event.stopPropagation());
        this.dim.on('pointertap', () => this.setOpen(false));
        this.addChild(this.dim, this.panel);
        window.addEventListener('keydown', event => {
            if (!this.isOpen) return;
            if (event.code === 'Escape' || event.code === 'KeyH') this.setOpen(false);
            event.preventDefault();
            event.stopImmediatePropagation();
        }, { capture: true, signal: this.abort.signal });
    }

    public setOpen(open: boolean, help = false, commercial = true): void {
        if (open === this.isOpen && (!open || help === this.help)) return;
        this.isOpen = this.visible = open;
        // (Sound only: no controls guide either.)
        this.help = help && !this.soundOnly;
        if (open) { this.actions.releaseMouse(); this.build(); }
        this.actions.toggled(open, commercial);
    }

    public update(state: SettingsState, touch: boolean, width: number, height: number): void {
        const changed = this.state.camera !== state.camera || this.state.canCaptureMouse !== state.canCaptureMouse
            || this.state.mouseCaptured !== state.mouseCaptured || this.touch !== touch || this.screenWidth !== width || this.screenHeight !== height;
        this.state = { ...state };
        this.touch = touch;
        this.screenWidth = width;
        this.screenHeight = height;
        if (changed && this.isOpen) this.build();
    }

    public setTheme(theme: Partial<CustomizationTheme>): void {
        this.theme = { ...this.theme, ...theme };
        if (this.isOpen) this.build();
    }

    private button(parent: PIXI.Container, name: string, label: string, x: number, y: number,
        width: number, action: () => void, color: 'Blue' | 'Red' | 'Yellow' = 'Blue'): void {
        const button = new PIXI.Container();
        button.name = name;
        button.position.set(x, y);
        button.addChild(this.parts.button(color, width, 76), this.parts.text(label, 27, 0xffffff, width - 18));
        button.eventMode = 'static';
        button.cursor = 'pointer';
        button.hitArea = new PIXI.Rectangle(-width / 2, -46, width, 92);
        button.on('pointerdown', event => event.stopPropagation());
        button.on('pointertap', event => {
            event.stopPropagation();
            try { action(); } catch (error) { this.actions.report(error); }
        });
        parent.addChild(button);
    }

    private build(): void {
        const ui = this.parts;
        ui.clear(this.panel);
        const lock = !this.touch && this.state.camera === 'third' && this.state.canCaptureMouse;
        const columns = !this.help && this.screenWidth > this.screenHeight * 1.3 ? 2 : 1;
        const panelWidth = columns * 600;
        const body = new PIXI.Container();
        let y = 154;
        let index = 0;
        const row = (icon: string, label: string, value: string, name: string, action: () => void): void => {
            const x = index % columns * 600;
            y = 154 + Math.floor(index / columns) * 104;
            const picture = ui.sprite(icon, 44);
            picture.position.set(x + 48, y);
            const text = ui.text(label, 26, 0xffffff, 188);
            text.anchor.x = 0;
            text.position.set(x + 82, y);
            body.addChild(picture, text);
            this.button(body, name, value, x + 422, y, 270, action);
            index++;
        };
        const toggle = (icon: string, label: string, name: string, on: boolean, action: () => void): void => {
            row(icon, label, '', name, action);
            const button = body.getChildByName<PIXI.Container>(name)!;
            ui.clear(button);
            button.addChild(ui.frame('Switch_Single_Bg', [24, 24, 24, 24], 160, 66));
            const handle = new PIXI.Container();
            handle.x = on ? 31 : -31;
            handle.addChild(ui.frame('Switch_Single_Handle', [24, 23, 24, 26], 92, 60),
                ui.text(on ? 'ON' : 'OFF', 26));
            button.addChild(handle);
        };
        if (!this.help) {
            if (this.audio) {
                const audio = this.audio;
                toggle(audio.musicOn ? 'PictoIcon_Music_1' : 'PictoIcon_Music_1_Off', 'MUSIC', 'settings-music', audio.musicOn,
                    () => { audio.setMusic(!audio.musicOn); this.build(); });
                toggle(audio.sfxOn ? 'PictoIcon_Sound' : 'PictoIcon_Sound_Off', 'SOUNDS', 'settings-sounds', audio.sfxOn,
                    () => { audio.setSfx(!audio.sfxOn); this.build(); });
            }
            if (this.soundOnly) { this.finish(body, columns, panelWidth, y + 80); return; }
            toggle('PictoIcon_Hand_Touch', 'MOBILE MODE', 'settings-mobile', this.touch, () => {
                setTouchControls(!this.touch);
                this.touch = !this.touch;
                this.build();
            });
            row('PictoIcon_Camera', 'CAMERA', CAMERA_NAMES[this.state.camera], 'settings-camera', this.actions.cycleCamera);
            if (lock) {
                toggle('PictoIcon_Target', 'MOUSE LOCK', 'settings-lock', this.state.mouseCaptured, () => {
                    this.setOpen(false, false, false);
                    this.actions.toggleMouseCapture();
                });
            }
        }
        row('PictoIcon_Help_1', 'CONTROLS', this.help ? 'HIDE GUIDE' : 'SHOW GUIDE', 'settings-help', () => {
            this.help = !this.help;
            this.build();
        });
        y += 80;
        if (this.help) {
            const guide = ui.text(this.instructions(), 25);
            guide.name = 'settings-guide';
            guide.anchor.set(0, 0);
            guide.style.wordWrap = true;
            guide.style.wordWrapWidth = 504;
            guide.position.set(48, y);
            body.addChild(guide);
            y += guide.height;
        }
        this.finish(body, columns, panelWidth, y);
    }

    /** The panel round `body` (its content down to `y`): the frame, the title, the close button, fitted to the screen. */
    private finish(body: PIXI.Container, _columns: number, panelWidth: number, y: number): void {
        const ui = this.parts;
        const panelHeight = y + 26;
        const scale = Math.min((this.screenWidth - 32) / panelWidth, this.screenHeight * 0.84 / panelHeight, 1);
        this.panel.scale.set(scale);
        this.panel.position.set((this.screenWidth - panelWidth * scale) / 2, (this.screenHeight - panelHeight * scale) / 2);
        this.dim.clear().beginFill(0x071023, 0.7).drawRect(0, 0, this.screenWidth, this.screenHeight).endFill();
        const back = ui.panelFrame(panelWidth, panelHeight, PIXI.utils.string2hex(this.theme.masterColor));
        back.eventMode = 'static';
        back.on('pointerdown', event => event.stopPropagation());
        back.on('pointertap', event => event.stopPropagation());
        this.panel.addChild(back);
        if (this.theme.pattern !== 'none') {
            ui.panelPattern(this.panel, panelWidth, panelHeight, this.theme.patternOpacity, ui.texture(`Pattern_${this.theme.pattern}`));
        }
        const { ribbon, title } = ui.ribbonTitle('SETTINGS', panelWidth, -26, 'Sky');
        ribbon.name = 'settings-title-ribbon';
        const close = ui.closeButton('settings-close', () => this.setOpen(false));
        close.position.set(panelWidth - 40, 38);
        const hit = Math.max(76, 44 / scale);
        close.hitArea = new PIXI.Rectangle(-hit / 2, -hit / 2, hit, hit);
        this.panel.addChild(ribbon, title, body, close);
    }

    private instructions(): string {
        const look = this.state.camera === 'third' || this.state.camera === 'orbit' ? 'Drag world: look' : 'Camera follows automatically';
        return this.touch
            ? `Left stick: Move\nRUN: Toggle walk / run\nJUMP: Jump / climb ledge\nGRAB: Grab / release / climb ladder\nATTACK / MINE / FIRE: Use tool\nTHROW: Throw   ROLL: Roll\n${look}\nShirt button: Customize`
            : `WASD / arrows: Walk\nHold ${keyLabel('run')}: Run\n${keyLabel('jump')}: Jump / climb ledge\n${keyLabel('interact')}: Grab / release / climb ladder\n${keyLabel('attack')}: Use tool   ${keyLabel('throw')}: Throw   ${keyLabel('roll')}: Roll\n${keyLabel('cycleCamera')}: Camera   ${keyLabel('customize')}: Customize\n${keyLabel('help')}: Controls   ESC: Close settings\n${look}${this.state.camera === 'third' && this.state.canCaptureMouse ? `\n${keyLabel('mouseCapture')}: Mouse lock (optional)` : ''}`;
    }

    public dispose(): void { this.abort.abort(); this.destroy({ children: true }); }
}
