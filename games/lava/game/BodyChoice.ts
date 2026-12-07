// BodyChoice.ts
//
// The first time: BOY or GIRL. Two cards over the dimmed game, each a picture of that starter look (the real character,
// rendered once off screen: the cards show who you'll play), its word on a coloured band under it. A tap picks it
// (`picked`), and the cards go. Nothing else can be touched while it's up.

import * as PIXI from 'pixi.js';
import * as THREE from 'three';
import gsap from 'gsap';
import type { CharacterPack } from '../../character/packs/types';
import { bodyDefaults } from '../../character/packs/block/defaults';
import { defaults } from '../../character/customization/catalog';

export type Body = 'boy' | 'girl';

/** The cards' most width (px at scale 1), their gap, the band's colours, the picture's size (px). */
export const BODY_CHOICE = { card: 300, gap: 40, colors: { boy: 0x3478f6, girl: 0xff5189 } as Record<Body, number>, picture: [320, 400] };

const FONT = 'CharacterWardrobe, Arial Black, sans-serif';

/** A full-length picture of `body`'s starter look: its own little renderer (gone after), a canvas with a clear background. */
async function portrait(pack: CharacterPack, body: Body): Promise<HTMLCanvasElement> {
    const [width, height] = BODY_CHOICE.picture;
    // (The starter pieces over the pack's every default: a whole look.)
    const character = await pack.create({ ...defaults(pack), ...bodyDefaults(body) });
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    try {
        renderer.setSize(width, height, false);
        renderer.setClearColor(0x000000, 0);
        const scene = new THREE.Scene();
        scene.add(new THREE.HemisphereLight('#ffffff', '#c99a7a', 2.6));
        const light = new THREE.DirectionalLight('#ffffff', 2);
        light.position.set(1.5, 3, 4);
        scene.add(light, character.root);
        character.root.rotation.y = -0.3;
        character.update(1 / 60, 0, true, 0);
        const tall = character.metrics.height;
        const camera = new THREE.PerspectiveCamera(28, width / height, 0.05, 50);
        const distance = tall * 0.62 / Math.tan(THREE.MathUtils.degToRad(14));
        camera.position.set(0, tall * 0.55, distance);
        camera.lookAt(0, tall * 0.5, 0);
        renderer.render(scene, camera);
        const out = document.createElement('canvas');
        out.width = width;
        out.height = height;
        out.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
        return out;
    } finally {
        character.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
    }
}

export class BodyChoice {
    public readonly view = new PIXI.Container();
    public isOpen = true;
    private readonly shade = new PIXI.Graphics();
    private readonly title: PIXI.Text;
    private readonly cards: { body: Body; view: PIXI.Container }[] = [];
    private size = '';
    private busy = false;
    private readonly animations: gsap.core.Animation[] = [];

    private constructor(private readonly screen: () => PIXI.Rectangle, private readonly picked: (body: Body) => Promise<void>,
        pictures: Record<Body, HTMLCanvasElement>, private readonly report: (error: unknown) => void) {
        this.view.eventMode = 'static';
        // (The shade takes every tap: nothing under it moves.)
        this.shade.eventMode = 'static';
        this.title = new PIXI.Text('PICK YOUR PLAYER', { fontFamily: FONT, fontSize: 54, fill: 0xffffff, stroke: 0x241d18, strokeThickness: 10 });
        this.title.anchor.set(0.5);
        this.view.addChild(this.shade, this.title);
        for (const body of ['boy', 'girl'] as const) this.cards.push({ body, view: this.card(body, pictures[body]) });
    }

    /** Both pictures made first (the cards come up whole). */
    public static async create(pack: CharacterPack, screen: () => PIXI.Rectangle, picked: (body: Body) => Promise<void>,
        report: (error: unknown) => void): Promise<BodyChoice> {
        const [boy, girl] = await Promise.all([portrait(pack, 'boy'), portrait(pack, 'girl')]);
        return new BodyChoice(screen, picked, { boy, girl }, report);
    }

    /** Each frame: laid out again when the screen's size changes. */
    public update(): void {
        const screen = this.screen();
        const size = `${screen.width}x${screen.height}`;
        if (size === this.size) return;
        this.size = size;
        this.shade.clear().beginFill(0x120806, 0.72).drawRect(0, 0, screen.width, screen.height).endFill();
        const { card, gap } = BODY_CHOICE;
        // (Side by side: as wide as fits, and the card's height (1.42 its width) under the title.)
        const scale = Math.min(1, (screen.width - gap * 3) / (card * 2 + gap), (screen.height * 0.72) / (card * 1.42));
        this.title.scale.set(Math.min(1, screen.width / 720));
        const top = screen.height / 2 - card * 1.42 * scale / 2;
        this.title.position.set(screen.width / 2, Math.max(this.title.height / 2 + 12, top - this.title.height / 2 - 20 * scale));
        this.cards.forEach(({ view }, i) => {
            view.scale.set(scale);
            view.position.set(screen.width / 2 + (i === 0 ? -1 : 1) * (card + gap) / 2 * scale, screen.height / 2 + 24 * scale);
        });
    }

    public destroy(): void {
        this.isOpen = false;
        for (const animation of this.animations) animation.kill();
        this.view.destroy({ children: true, texture: true, baseTexture: true });
    }

    /** A blue/pink card, a dark rim, the picture, its word on the band; its middle at (0, 0). */
    private card(body: Body, picture: HTMLCanvasElement): PIXI.Container {
        const { card: width } = BODY_CHOICE;
        const height = width * 1.42, band = 74, color = BODY_CHOICE.colors[body];
        const view = new PIXI.Container();
        const back = new PIXI.Graphics()
            .lineStyle(8, 0x241d18).beginFill(color).drawRoundedRect(-width / 2, -height / 2, width, height, 34).endFill()
            .lineStyle(0).beginFill(0xffffff, 0.2).drawRoundedRect(-width / 2 + 10, -height / 2 + 10, width - 20, height - band - 30, 26).endFill()
            .lineStyle(6, 0x241d18).beginFill(color).drawRoundedRect(-width / 2 + 14, height / 2 - band - 14, width - 28, band, 26).endFill();
        const sprite = new PIXI.Sprite(PIXI.Texture.from(picture));
        sprite.anchor.set(0.5, 1);
        const room = height - band - 40;
        sprite.scale.set(Math.min((width - 24) / picture.width, room / picture.height));
        sprite.position.set(0, height / 2 - band - 22);
        if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            this.animations.push(gsap.to(sprite, { y: sprite.y - 10, rotation: body === 'boy' ? 0.025 : -0.025,
                duration: 1.1, repeat: -1, yoyo: true, ease: 'sine.inOut', delay: body === 'boy' ? 0 : 0.3 }));
        }
        const word = new PIXI.Text(body.toUpperCase(), { fontFamily: FONT, fontSize: 46, fill: 0xffffff, stroke: 0x241d18, strokeThickness: 8 });
        word.anchor.set(0.5);
        word.position.set(0, height / 2 - 14 - band / 2);
        view.addChild(back, sprite, word);
        view.eventMode = 'static';
        view.cursor = 'pointer';
        view.on('pointerdown', () => { if (!this.busy) view.scale.set(view.scale.x * 0.95); });
        view.on('pointerupoutside', () => { this.size = ''; });
        view.on('pointertap', () => {
            if (this.busy) return;
            this.busy = true;
            void this.picked(body).then(() => this.destroy()).catch((error: unknown) => {
                this.busy = false;
                this.size = '';
                this.report(error);
            });
        });
        this.view.addChild(view);
        return view;
    }
}
