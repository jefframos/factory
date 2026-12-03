import * as PIXI from 'pixi.js';
import { loadUiAtlas, loadImageTexture, thumbnailUrl } from './assets';
import { LABELS, SECTIONS, SECTION_ICONS, type Cosmetic, type Section } from './catalog';
import { WardrobeParts } from './parts';
import { Preview } from './Preview';
import { Wardrobe, type Acquisition } from './Wardrobe';

export interface CustomizationTheme {
    masterColor: string;
    pattern: 'stars' | 'diamonds' | 'dots' | 'none';
    patternUrl?: string;
    patternOpacity: number;
    patternSeconds: number;
}
export const DEFAULT_THEME: CustomizationTheme = {
    masterColor: '#4479cf', pattern: 'stars', patternOpacity: 0.1, patternSeconds: 40,
};
export interface PopupMount {
    stage: PIXI.Container;
    screen(): { width: number; height: number };
}
interface CardPicture { sprite: PIXI.Sprite; key: string; y: number; loading: boolean }

/**
 * PIXI-only wardrobe, using Wall's nine-slice buttons, card frames, typography and masked drag scrolling.
 * Supply a stage to use the host's renderer; otherwise the gym gets an independent transparent PIXI overlay.
 */
export class CustomizationPopup {
    public readonly view = new PIXI.Container();
    public isOpen = false;
    private app?: PIXI.Application;
    private parts?: WardrobeParts;
    private preview?: Preview;
    private previewTexture?: PIXI.Texture;
    private readonly panel = new PIXI.Container();
    private readonly cards = new PIXI.Container();
    private readonly mask = new PIXI.Graphics();
    private readonly scrollbar = new PIXI.Graphics();
    private readonly buttons = new PIXI.Container();
    private pattern?: PIXI.TilingSprite;
    private status?: PIXI.Text;
    private section: Section = 'body';
    private selected?: Cosmetic;
    private variation?: number;
    private theme: CustomizationTheme;
    private working = false;
    private disposed = false;
    private token = 0;
    private gridToken = 0;
    private scroll = 0;
    private scrollMax = 0;
    private gridX = 0;
    private gridY = 0;
    private gridWidth = 0;
    private gridHeight = 0;
    private width = 0;
    private height = 0;
    private cardWidth = 0;
    private readonly cardHeight = 172;
    private columns = 4;
    private footerY = 0;
    private message = '';
    private failed = false;
    private drag?: { pointer: number; y: number; scroll: number; moved: boolean };
    private rotate?: { pointer: number; x: number };
    private pictures: CardPicture[] = [];
    private readonly textures = new Map<string, PIXI.Texture>();
    private pendingPictures = 0;
    private customPattern?: PIXI.Texture;
    private abort?: AbortController;
    private returnFocus?: HTMLElement;
    private lastSize = '';
    private readonly inertElements = new Map<HTMLElement, boolean>();

    public constructor(
        public readonly wardrobe: Wardrobe,
        private readonly toggled: (open: boolean) => void,
        theme: Partial<CustomizationTheme> = {},
        private readonly mount?: PopupMount,
    ) {
        this.theme = { ...DEFAULT_THEME, ...theme };
        this.view.visible = false;
    }

    public setTheme(theme: Partial<CustomizationTheme>): void {
        const next = { ...this.theme, ...theme };
        if (!/^#[0-9a-f]{6}$/i.test(next.masterColor) || !Number.isFinite(next.patternOpacity)
            || next.patternOpacity < 0 || next.patternOpacity > 1 || !Number.isFinite(next.patternSeconds) || next.patternSeconds <= 0) {
            throw new Error('Invalid customization theme');
        }
        const changedPattern = next.patternUrl !== this.theme.patternUrl;
        this.theme = next;
        if (changedPattern) {
            this.customPattern?.destroy(true);
            this.customPattern = undefined;
        }
        if (this.isOpen && this.parts) {
            if (next.patternUrl && !this.customPattern) void this.loadCustomPattern();
            else this.build();
        }
    }

    private async loadCustomPattern(): Promise<void> {
        const url = this.theme.patternUrl;
        if (!url) return;
        try {
            const texture = await loadImageTexture(url);
            if (!this.isOpen || url !== this.theme.patternUrl) { texture.destroy(true); return; }
            this.customPattern = texture;
            this.build();
        } catch (error) { this.error(error); }
    }

    public async open(): Promise<void> {
        if (this.disposed) throw new Error('Customization popup is disposed');
        if (this.isOpen) return;
        const token = ++this.token;
        this.isOpen = true;
        this.view.visible = true;
        this.returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
        this.abort = new AbortController();
        window.addEventListener('keydown', (event) => {
            if (!this.isOpen) return;
            if (event.code === 'Escape') { event.preventDefault(); this.close(); }
            if (event.code === 'Tab' && !this.mount) event.preventDefault();
            event.stopImmediatePropagation();
        }, { capture: true, signal: this.abort.signal });
        if (this.mount) this.mount.stage.addChild(this.view);
        else {
            this.app = new PIXI.Application({
                resizeTo: window, backgroundAlpha: 0, antialias: true, resolution: Math.min(devicePixelRatio, 2), autoDensity: true,
            });
            const canvas = this.app.view;
            if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Customization needs an HTML canvas');
            canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:1000;touch-action:none';
            canvas.tabIndex = 0;
            canvas.setAttribute('role', 'dialog');
            canvas.setAttribute('aria-modal', 'true');
            canvas.setAttribute('aria-label', 'Customize avatar. Drag cards to scroll, drag avatar to rotate. Escape closes.');
            for (const child of document.body.children) {
                if (child instanceof HTMLElement && child.tagName !== 'SCRIPT') {
                    this.inertElements.set(child, child.inert);
                    child.inert = true;
                }
            }
            document.body.append(canvas);
            canvas.focus();
            this.app.stage.addChild(this.view);
            this.app.ticker.add(this.update);
        }
        this.toggled(true);
        const loading = new PIXI.Text('Loading wardrobe...', { fill: 0xffffff, fontSize: 24 });
        loading.position.set(24, 24);
        this.view.addChild(loading);
        try {
            this.parts = new WardrobeParts(await loadUiAtlas());
            if (!this.isOpen || token !== this.token) return;
            loading.destroy();
            this.preview = new Preview(this.wardrobe.pack);
            this.section = SECTIONS.find((section) => this.wardrobe.items.some((item) => item.section === section)) ?? 'aura';
            this.selected = undefined;
            this.scroll = 0;
            this.message = 'Owned: tap to wear. Locked: tap to try on.';
            this.failed = false;
            this.build();
            await this.preview.show(this.wardrobe.snapshot());
            if (this.theme.patternUrl) await this.loadCustomPattern();
        } catch (error) { this.error(error); }
    }

    /** Host-rendered popups call update each frame; the standalone overlay does this with its own ticker. */
    public readonly update = (): void => {
        if (!this.isOpen || !this.parts) return;
        const size = this.mount?.screen() ?? this.app?.screen;
        if (!size) return;
        const key = `${size.width}|${size.height}`;
        if (key !== this.lastSize) { this.lastSize = key; this.build(); }
        const delta = Math.min(this.app?.ticker.deltaMS ? this.app.ticker.deltaMS / 1000 : 1 / 60, 0.05);
        if (this.pattern) {
            const shift = 128 * delta / this.theme.patternSeconds;
            if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                this.pattern.tilePosition.x += shift;
                this.pattern.tilePosition.y += shift;
            }
        }
        this.preview?.render(delta);
        this.previewTexture?.baseTexture.update();
        this.loadVisiblePictures();
    };

    private build(): void {
        const ui = this.parts;
        const screen = this.mount?.screen() ?? this.app?.screen;
        if (!ui || !screen || !this.isOpen) return;
        this.pattern = undefined;
        this.drag = this.rotate = undefined;
        ui.clear(this.cards);
        ui.clear(this.buttons);
        this.cards.removeFromParent();
        this.buttons.removeFromParent();
        this.mask.removeFromParent();
        this.scrollbar.removeFromParent();
        this.panel.removeFromParent();
        ui.clear(this.panel);
        ui.clear(this.view);
        const backdrop = new PIXI.Graphics().beginFill(0x0b1021, 0.8).drawRect(0, 0, screen.width, screen.height).endFill();
        backdrop.eventMode = 'static';
        backdrop.on('pointertap', () => this.close());
        this.view.addChild(backdrop, this.panel);
        const portrait = screen.height > screen.width * 1.05;
        this.width = portrait ? 700 : 1100;
        const scale = Math.min((screen.width - 20) / this.width, (screen.height - 20) / (portrait ? 1000 : 620), 1.3);
        this.height = Math.min(portrait ? 1700 : 820, (screen.height - 20) / scale);
        this.panel.scale.set(scale);
        this.panel.position.set((screen.width - this.width * scale) / 2, (screen.height - this.height * scale) / 2);
        const master = PIXI.utils.string2hex(this.theme.masterColor);
        const back = ui.frame('CardFrame03_n_Bg', [30, 29, 30, 33], this.width, this.height, 0.8);
        back.position.set(0, 0);
        back.tint = master;
        back.eventMode = 'static';
        back.on('pointerdown', (event) => event.stopPropagation());
        this.panel.addChild(back);
        const texture = this.customPattern ?? (this.theme.pattern === 'none' ? undefined : ui.texture(`Pattern_${this.theme.pattern}`));
        if (texture) {
            const patternMask = new PIXI.Graphics().beginFill(0xffffff).drawRoundedRect(9, 9, this.width - 18, this.height - 18, 30).endFill();
            this.pattern = new PIXI.TilingSprite(texture, this.width - 18, this.height - 18);
            this.pattern.position.set(9, 9);
            this.pattern.alpha = this.theme.patternOpacity;
            this.pattern.mask = patternMask;
            this.pattern.eventMode = 'none';
            this.panel.addChild(this.pattern, patternMask);
        }
        const title = ui.text('CUSTOMIZE', 36);
        title.position.set(this.width / 2, 38);
        this.panel.addChild(title);
        const close = new PIXI.Container();
        close.addChild(ui.sprite('Button_Round06_Red', 54), ui.sprite('Icon_Close02', 26));
        close.position.set(this.width - 40, 38);
        this.tap(close, () => this.close());
        this.panel.addChild(close);

        const previewRect = portrait
            ? new PIXI.Rectangle(18, 78, 410, 340)
            : new PIXI.Rectangle(18, 80, 264, this.height - 106);
        const previewBack = ui.frame('CardFrame03_n_InnerBg', [16, 16, 16, 16], previewRect.width, previewRect.height, 0.7);
        previewBack.position.set(previewRect.x, previewRect.y);
        previewBack.tint = 0x182b48;
        previewBack.alpha = 0.45;
        this.panel.addChild(previewBack);
        this.preview?.resize(previewRect.width, previewRect.height);
        if (this.preview) {
            // A resized WebGL canvas needs a fresh texture frame before PIXI fits the sprite.
            this.previewTexture?.destroy(true);
            const canvas = this.preview!.canvas;
            this.previewTexture = new PIXI.Texture(new PIXI.BaseTexture(canvas));
            const art = new PIXI.Sprite(this.previewTexture);
            art.position.set(previewRect.x, previewRect.y);
            art.width = previewRect.width;
            art.height = previewRect.height;
            art.eventMode = 'static';
            art.cursor = 'grab';
            art.on('pointerdown', (event: PIXI.FederatedPointerEvent) => { this.rotate = { pointer: event.pointerId, x: event.global.x }; });
            art.on('globalpointermove', (event: PIXI.FederatedPointerEvent) => {
                if (!this.rotate || event.pointerId !== this.rotate.pointer) return;
                this.preview?.rotate((event.global.x - this.rotate.x) * -0.012);
                this.rotate.x = event.global.x;
            });
            for (const name of ['pointerup', 'pointerupoutside', 'pointercancel'] as const) art.on(name, () => { this.rotate = undefined; });
            art.on('wheel', (event: PIXI.FederatedWheelEvent) => { event.preventDefault(); this.preview?.zoom(event.deltaY); });
            this.panel.addChild(art);
        }
        const hint = ui.text('DRAG TO ROTATE', 18, 0xe4edff, previewRect.width - 20);
        hint.position.set(previewRect.x + previewRect.width / 2, previewRect.bottom - 12);
        this.panel.addChild(hint);

        this.gridX = portrait ? 18 : 300;
        this.gridWidth = this.width - this.gridX - 18;
        this.columns = portrait ? 4 : 5;
        const tabY = 99;
        const sections = SECTIONS.filter((section) => this.wardrobe.items.some((item) => item.section === section));
        const tabColumns = portrait ? 1 : Math.min(4, sections.length);
        const tabWidth = portrait ? this.width - previewRect.right - 32 : (this.gridWidth - (tabColumns - 1) * 6) / tabColumns;
        const tabStep = portrait ? Math.min(43, (previewRect.height - 28) / sections.length) : 42;
        const tabStartX = portrait ? previewRect.right + 14 : this.gridX;
        const tabStartY = portrait ? previewRect.y + 20 : tabY;
        sections.forEach((section, index) => {
            const tab = new PIXI.Container();
            const face = ui.frame('CardFrame03_n_Bg', [30, 29, 30, 33], tabWidth, Math.min(38, tabStep - 4), 0.4);
            face.tint = section === this.section ? 0xf6c84c : 0x253c63;
            tab.addChild(face, ui.text(LABELS[section].toUpperCase(), 21, section === this.section ? 0xfff1b1 : 0xffffff, tabWidth - 12));
            tab.position.set(tabStartX + tabWidth / 2 + (index % tabColumns) * (tabWidth + 6), tabStartY + Math.floor(index / tabColumns) * tabStep);
            this.tap(tab, () => {
                this.section = section;
                this.selected = undefined;
                this.scroll = 0;
                void this.preview?.show(this.wardrobe.snapshot()).catch((error: unknown) => this.error(error));
                this.build();
            });
            this.panel.addChild(tab);
        });
        this.gridY = portrait ? previewRect.bottom + 12 : tabY + Math.ceil(sections.length / tabColumns) * tabStep - 14;
        const hasActions = this.selected && !this.wardrobe.wearing(this.selected);
        this.footerY = this.height - (hasActions ? 105 : 49);
        this.gridHeight = this.footerY - this.gridY - (this.selected?.variations ? 78 : this.selected ? 23 : 8);
        this.mask.clear().beginFill(0xffffff).drawRect(this.gridX - 4, this.gridY, this.gridWidth + 8, this.gridHeight).endFill();
        this.cards.mask = this.mask;
        this.panel.addChild(this.mask, this.cards, this.scrollbar, this.buttons);
        this.buildCards();
        const viewport = new PIXI.Graphics().beginFill(0xffffff, 0.001).drawRect(this.gridX, this.gridY, this.gridWidth, this.gridHeight).endFill();
        viewport.eventMode = 'static';
        // Put it below the cards; pointer events from cards bubble to panel.
        this.panel.addChildAt(viewport, this.panel.getChildIndex(this.cards));
        this.panel.eventMode = 'static';
        this.panel.removeAllListeners();
        this.panel.on('pointerdown', (event: PIXI.FederatedPointerEvent) => {
            const point = this.panel.toLocal(event.global);
            if (point.x < this.gridX || point.y < this.gridY || point.y > this.gridY + this.gridHeight) return;
            this.drag = { pointer: event.pointerId, y: point.y, scroll: this.scroll, moved: false };
        });
        this.panel.on('globalpointermove', (event: PIXI.FederatedPointerEvent) => {
            if (!this.drag || event.pointerId !== this.drag.pointer) return;
            const moved = this.panel.toLocal(event.global).y - this.drag.y;
            if (Math.abs(moved) > 10) this.drag.moved = true;
            if (this.drag.moved) this.setScroll(this.drag.scroll - moved);
        });
        for (const name of ['pointerup', 'pointerupoutside', 'pointercancel'] as const) this.panel.on(name, () => {
            const drag = this.drag;
            window.setTimeout(() => { if (this.drag === drag) this.drag = undefined; }, 0);
        });
        this.panel.on('wheel', (event: PIXI.FederatedWheelEvent) => {
            const point = this.panel.toLocal(event.global);
            if (point.x < this.gridX || point.y < this.gridY || point.y > this.gridY + this.gridHeight) return;
            event.preventDefault();
            this.setScroll(this.scroll + event.deltaY / scale);
        });
        this.status = ui.text(this.message, 19, this.failed ? 0xffac9d : 0xffffff, this.gridWidth);
        this.status.position.set(this.gridX + this.gridWidth / 2, this.height - 28);
        this.panel.addChild(this.status);
        this.buildActions();
    }

    private buildCards(): void {
        const ui = this.parts!;
        ui.clear(this.cards);
        ++this.gridToken;
        this.pictures = [];
        const gap = 9;
        const columns = this.columns;
        this.cardWidth = (this.gridWidth - gap * (columns - 1)) / columns;
        const items = this.wardrobe.items.filter((item) => item.section === this.section && !item.hidden);
        for (const [index, item] of items.entries()) {
            const card = new PIXI.Container();
            const owned = this.wardrobe.owns(item);
            const wearing = this.wardrobe.wearing(item);
            const selected = this.selected === item;
            const face = ui.frame(`ItemFrame02_Single_${wearing ? 'Green' : selected ? 'Purple' : owned ? 'Blue' : 'Gray'}`,
                [25, 27, 25, 27], this.cardWidth, this.cardHeight);
            if (!owned) face.tint = 0xaaaabb;
            card.addChild(face);
            const picture = new PIXI.Sprite(PIXI.Texture.EMPTY);
            picture.anchor.set(0.5);
            picture.y = -22;
            picture.alpha = owned ? 1 : 0.6;
            const url = item.thumbnail ? thumbnailUrl(item.thumbnail) : undefined;
            if (url) {
                this.pictures.push({ sprite: picture, key: url, y: Math.floor(index / columns) * (this.cardHeight + gap), loading: false });
            } else if (item.color && (item.section === 'top' || item.section === 'pants')) {
                const look = this.wardrobe.snapshot().look;
                const key = item.section === 'top' ? (look.shirt ? 'shirt' : 'top') : (look.pants ? 'pants' : 'bottom');
                const art = ui.clothing(item.section, item.pattern ? look[key] ?? item.color : item.color,
                    item.pattern ?? 'solid', 93);
                art.y = -22;
                art.alpha = owned ? 1 : 0.65;
                card.addChild(art);
            } else if (item.color) {
                const color = new PIXI.Graphics().lineStyle(3, 0xffffff, 0.9).beginFill(PIXI.utils.string2hex(item.color)).drawCircle(0, -22, 29).endFill();
                card.addChild(color);
            } else {
                picture.texture = ui.texture(item.icon ?? SECTION_ICONS[item.section] ?? 'Wardrobe_None');
                picture.scale.set(84 / Math.max(picture.texture.width, picture.texture.height));
            }
            card.addChild(picture);
            const label = ui.text(item.label, 20, 0xffffff, this.cardWidth - 16);
            label.position.set(0, this.cardHeight / 2 - 49);
            card.addChild(label);
            const state = new PIXI.Container();
            state.addChild(ui.button(!owned ? 'Yellow' : wearing ? 'Green' : 'Blue', this.cardWidth - 16, 31),
                ui.text(wearing ? 'WEARING' : owned ? 'OWNED' : `${item.price ?? 'REWARD'}`, 21, 0xffffff, this.cardWidth - 25));
            state.y = this.cardHeight / 2 - 23;
            card.addChild(state);
            if (!owned) {
                const lock = ui.sprite('Icon_Lock01_s', 28);
                lock.position.set(this.cardWidth / 2 - 21, -this.cardHeight / 2 + 22);
                card.addChild(lock);
            } else if (wearing) {
                const check = ui.sprite('Icon_Check02', 27);
                check.position.set(this.cardWidth / 2 - 21, -this.cardHeight / 2 + 22);
                card.addChild(check);
            }
            card.position.set(this.cardWidth / 2 + index % columns * (this.cardWidth + gap), this.cardHeight / 2 + Math.floor(index / columns) * (this.cardHeight + gap));
            this.tap(card, () => { if (!this.drag?.moved) void this.select(item); });
            this.cards.addChild(card);
        }
        this.scrollMax = Math.max(0, Math.ceil(items.length / columns) * (this.cardHeight + gap) - gap - this.gridHeight);
        this.setScroll(this.scroll);
    }

    private setScroll(value: number): void {
        this.scroll = Math.max(0, Math.min(this.scrollMax, value));
        this.cards.position.set(this.gridX, this.gridY - this.scroll);
        this.scrollbar.clear();
        if (this.scrollMax <= 0) return;
        const size = this.gridHeight * this.gridHeight / (this.gridHeight + this.scrollMax);
        const x = this.gridX + this.gridWidth + 4;
        this.scrollbar.beginFill(0x10172d, 0.6).drawRoundedRect(x, this.gridY, 7, this.gridHeight, 3).endFill();
        this.scrollbar.beginFill(0xe4edff).drawRoundedRect(x, this.gridY + (this.gridHeight - size) * this.scroll / this.scrollMax, 7, size, 3).endFill();
    }

    private loadVisiblePictures(): void {
        for (const entry of this.pictures) {
            if (entry.sprite.destroyed || entry.loading || entry.y + this.cardHeight < this.scroll || entry.y > this.scroll + this.gridHeight) continue;
            const cached = this.textures.get(entry.key);
            if (cached && !cached.destroyed) { this.setPicture(entry.sprite, cached); entry.loading = true; continue; }
            if (this.pendingPictures >= 2) break;
            const token = this.token;
            const gridToken = this.gridToken;
            entry.loading = true;
            ++this.pendingPictures;
            void loadImageTexture(entry.key).then((texture) => {
                if (!this.isOpen || token !== this.token) { texture.destroy(true); return; }
                this.textures.set(entry.key, texture);
                if (gridToken === this.gridToken && !entry.sprite.destroyed) this.setPicture(entry.sprite, texture);
            }).catch((error: unknown) => { if (this.isOpen && token === this.token) this.error(error); })
                .finally(() => { --this.pendingPictures; });
        }
    }
    private setPicture(sprite: PIXI.Sprite, texture: PIXI.Texture): void {
        sprite.texture = texture;
        sprite.scale.set(Math.min((this.cardWidth - 16) / texture.width, 100 / texture.height));
    }
    private buildActions(): void {
        const ui = this.parts!;
        ui.clear(this.buttons);
        const item = this.selected;
        if (item?.variations) {
            item.variations.forEach((variation, index) => {
                const chip = new PIXI.Container();
                const width = (this.gridWidth - 24) / item.variations!.length;
                chip.addChild(ui.button(index === (this.variation ?? 0) ? 'Green' : 'Blue', width - 6, 39));
                const swatch = new PIXI.Graphics().beginFill(PIXI.utils.string2hex(variation.color)).drawCircle(-width / 2 + 19, -2, 9).endFill();
                chip.addChild(swatch);
                const label = ui.text(variation.label, 18, 0xffffff, width - 35);
                label.position.set(10, -2);
                chip.addChild(label);
                chip.position.set(this.gridX + 12 + width * (index + 0.5), this.footerY - 30);
                this.tap(chip, () => { void this.operation(async () => {
                    this.variation = index;
                    if (this.wardrobe.owns(item)) {
                        await this.wardrobe.equip(item, index);
                        await this.preview?.show(this.wardrobe.snapshot());
                    } else await this.preview?.show(this.wardrobe.preview(item, index));
                    this.say(`${item.label}: ${variation.label}${this.wardrobe.owns(item) ? '' : ' (try-on)'}`);
                }); });
                this.buttons.addChild(chip);
            });
        } else if (item) {
            const info = ui.text(item.label, 22, 0xffffff, this.gridWidth);
            info.position.set(this.gridX + this.gridWidth / 2, this.footerY - 5);
            this.buttons.addChild(info);
        }
        const actions: { label: string; color: 'Yellow' | 'Pink' | 'Blue' | 'Green'; icon?: string; run(): Promise<void> }[] = [];
        if (item) {
            if (!this.wardrobe.owns(item)) {
                if (item.price !== undefined) actions.push({ label: `BUY ${item.price}`, color: 'Yellow', icon: 'ItemIcon_Money_Coin', run: () => this.acquire(item, 'currency') });
                if (item.rewarded) actions.push({ label: 'REWARD AD', color: 'Pink', icon: 'ItemIcon_Video', run: () => this.acquire(item, 'rewarded') });
                actions.push({ label: 'REMOVE TRY-ON', color: 'Blue', run: async () => {
                    this.selected = undefined;
                    await this.preview?.show(this.wardrobe.snapshot());
                    this.say('Showing your equipped appearance.');
                } });
            } else if (!this.wardrobe.wearing(item)) {
                actions.push({ label: 'WEAR', color: 'Green', run: async () => {
                    await this.wardrobe.equip(item, this.variation);
                    await this.preview?.show(this.wardrobe.snapshot());
                    this.say(`${item.label} equipped.`);
                } });
            }
        }
        const gap = 10;
        const width = Math.min(260, (this.gridWidth - Math.max(0, actions.length - 1) * gap) / Math.max(1, actions.length));
        const total = actions.length * (width + gap) - gap;
        actions.forEach((action, index) => {
            const button = new PIXI.Container();
            button.addChild(ui.button(action.color, width, 44));
            const label = ui.text(action.label, 23, 0xffffff, width - (action.icon ? 45 : 14));
            label.position.set(action.icon ? 16 : 0, -3);
            button.addChild(label);
            if (action.icon) {
                const icon = ui.sprite(action.icon, 29);
                icon.position.set(-width / 2 + 25, -3);
                button.addChild(icon);
            }
            button.position.set(this.gridX + this.gridWidth / 2 - total / 2 + width / 2 + index * (width + gap), this.footerY + 33);
            this.tap(button, () => { void this.operation(action.run); });
            button.alpha = this.working ? 0.6 : 1;
            this.buttons.addChild(button);
        });
    }
    private tap(container: PIXI.Container, callback: () => void): void {
        container.eventMode = 'static';
        container.cursor = 'pointer';
        container.on('pointertap', () => { if (!this.working) callback(); });
    }
    private async select(item: Cosmetic): Promise<void> {
        await this.operation(async () => {
            this.selected = item;
            this.variation = undefined;
            this.say('Loading preview...');
            if (this.wardrobe.owns(item)) {
                await this.wardrobe.equip(item);
                await this.preview?.show(this.wardrobe.snapshot());
                this.say(`${item.label} equipped.`);
            } else {
                await this.preview?.show(this.wardrobe.preview(item));
                this.say(`Trying ${item.label}. Not equipped or saved.`);
            }
        });
    }
    private async acquire(item: Cosmetic, method: Acquisition): Promise<void> {
        this.say(method === 'currency' ? 'Confirming purchase...' : 'Waiting for rewarded ad...');
        this.say(await this.wardrobe.acquire(item, method) ? `${item.label} unlocked. Tap Wear to equip.` : 'Cancelled. Nothing was unlocked.');
    }
    private async operation(task: () => Promise<void>): Promise<void> {
        if (this.working) return;
        this.working = true;
        this.buildActions();
        try { await task(); } catch (error) { this.error(error); }
        finally {
            this.working = false;
            if (!this.disposed && this.isOpen) this.build();
        }
    }
    private say(message: string, error = false): void {
        this.message = message;
        this.failed = error;
        if (this.status && !this.status.destroyed) {
            this.status.text = message;
            this.status.style.fill = error ? 0xffac9d : 0xffffff;
            this.status.scale.set(Math.min(1, this.gridWidth / Math.max(1, this.status.texture.width)));
        }
    }
    private error(error: unknown): void {
        this.say(error instanceof Error ? error.message : String(error), true);
        this.wardrobe.host.report(error);
    }
    public close(): void {
        if (!this.isOpen) return;
        if (this.working || this.wardrobe.busy) { this.say('Please wait for the current operation.'); return; }
        this.release();
        this.toggled(false);
        this.returnFocus?.focus();
    }
    private release(): void {
        this.isOpen = false;
        ++this.token;
        this.abort?.abort();
        this.view.visible = false;
        this.view.removeFromParent();
        this.previewTexture?.destroy(true);
        this.previewTexture = undefined;
        this.preview?.dispose();
        this.preview = undefined;
        this.app?.destroy(true, { children: false });
        this.app = undefined;
        this.customPattern?.destroy(true);
        this.customPattern = undefined;
        for (const texture of this.textures.values()) texture.destroy(true);
        this.textures.clear();
        for (const [element, inert] of this.inertElements) element.inert = inert;
        this.inertElements.clear();
        this.lastSize = '';
    }
    public dispose(): void {
        this.disposed = true;
        const open = this.isOpen;
        this.release();
        if (open) this.toggled(false);
        this.view.destroy({ children: true });
        if (!this.panel.destroyed) this.panel.destroy({ children: true });
    }
}
