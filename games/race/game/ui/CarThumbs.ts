// CarThumbs.ts
//
// The cars' pictures for the garage's car shop: each car's model (as it comes) drawn once off screen, a three-quarter view
// lit like the garage, into a texture the UI can show (kept: asked again, the same one). One at a time, in the background,
// as they're asked for; until then, none.

import * as PIXI from 'pixi.js';
import * as THREE from 'three';
import SetupThree from 'core/scene/SetupThree';
import ModelLoaderManager from 'core/three/ModelLoaderManager';
import { DirtyCar, type CarStyle } from '../car/DirtyCar';
import { STARTER_CAR } from '../data/RaceCars';
import { modelOf } from '../data/RaceProgress';

/** The pictures' size (pixels); the frames between one and the next. */
const THUMB = { width: 256, height: 176, spacing: 4 };
const MODELS = './race/models/cars/';

const made = new Map<string, PIXI.Texture>();
const waiting: { name: string; key: string; style: CarStyle | null; scale: number; done: (texture: PIXI.Texture) => void }[] = [];
let busy = false;

/**
 * A car's picture (as it comes, or in this look; `scale`: times THUMB's size, for a big one sharp): now if it's made,
 * else made in turn (`done` then).
 */
export function carThumb(name: string, style: CarStyle | null, done: (texture: PIXI.Texture) => void, scale?: number): void;
export function carThumb(name: string, done: (texture: PIXI.Texture) => void): void;
export function carThumb(name: string, a: CarStyle | null | ((texture: PIXI.Texture) => void), b?: (texture: PIXI.Texture) => void, scale = 1): void {
    const style = typeof a === 'function' ? null : a;
    const done = typeof a === 'function' ? a : b!;
    const key = `${style ? `${name}|${JSON.stringify(style)}` : name}@${scale}`;
    const have = made.get(key);
    if (have) {
        done(have);
        return;
    }
    waiting.push({ name, key, style, scale, done });
    void next();
}

async function next(): Promise<void> {
    if (busy) return;
    const job = waiting.shift();
    if (!job) return;
    busy = true;
    try {
        const have = made.get(job.key) ?? (await draw(job.name, job.style, job.scale));
        made.set(job.key, have);
        // (Anyone else waiting for the same one.)
        for (let k = waiting.length - 1; k >= 0; k--) {
            if (waiting[k].key !== job.key) continue;
            waiting[k].done(have);
            waiting.splice(k, 1);
        }
        job.done(have);
    } catch (error) {
        console.warn('car picture', job.name, error);
    }
    busy = false;
    // (The next one a few frames on: reading a picture back stalls the GPU, so they're spread out.)
    let frames = THUMB.spacing;
    const wait = () => (--frames <= 0 ? void next() : requestAnimationFrame(wait));
    requestAnimationFrame(wait);
}

async function draw(name: string, style: CarStyle | null = null, scale = 1): Promise<PIXI.Texture> {
    const width = Math.round(THUMB.width * scale);
    const height = Math.round(THUMB.height * scale);
    const model = await ModelLoaderManager.instance.loadModel(`${MODELS}${name}.glb`);
    // (In a look: the painted car (clean, its colour and stripes on), turned as the kit's model faces.)
    let painted: DirtyCar | null = null;
    if (style) {
        painted = new DirtyCar(model.clone(true), 0.3);
        painted.cleanOut(['dirt', 'caked', 'grime', 'bare', 'coat']);
        painted.importStyle(style);
        painted.group.rotation.y = -Math.PI / 2;
    }
    const renderer = SetupThree.renderer;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xeaf2ff, 0x3a3f4a, 2.4));
    const sun = new THREE.DirectionalLight(0xffffff, 2.6);
    sun.position.set(4, 8, 5);
    scene.add(sun);
    const object = painted?.group ?? model.clone(true);
    scene.add(object);
    const box = new THREE.Box3().setFromObject(object);
    const centre = box.getCenter(new THREE.Vector3());
    const radius = box.getSize(new THREE.Vector3()).length() / 2;
    const camera = new THREE.PerspectiveCamera(28, width / height, 0.1, 200);
    const distance = (radius / Math.sin(THREE.MathUtils.degToRad(14))) * 0.78;
    camera.position.copy(centre).add(new THREE.Vector3(1.15, 0.55, 1).normalize().multiplyScalar(distance));
    camera.lookAt(centre);
    const target = new THREE.WebGLRenderTarget(width, height, { samples: 4 });
    target.texture.colorSpace = THREE.SRGBColorSpace;
    const before = renderer.getRenderTarget();
    const clear = renderer.getClearAlpha();
    renderer.setRenderTarget(target);
    renderer.setClearAlpha(0);
    renderer.clear();
    renderer.render(scene, camera);
    const pixels = new Uint8Array(width * height * 4);
    renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
    renderer.setRenderTarget(before);
    renderer.setClearAlpha(clear);
    target.dispose();
    painted?.dispose();
    // (Read bottom up: turned the right way up, onto a canvas the UI can take.)
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext('2d')!;
    const image = g.createImageData(width, height);
    const row = width * 4;
    for (let y = 0; y < height; y++) image.data.set(pixels.subarray((height - 1 - y) * row, (height - y) * row), y * row);
    g.putImageData(image, 0, 0);
    return PIXI.Texture.from(canvas);
}

/**
 * The stripes' pictures (the sticker cards'): the starter car from a little above, its body grey and faded (`car`), and each
 * stripe alone (white, shaded as on the car: tinted the sticker's colour over the faded car). Drawn once, when first asked.
 * How: the car drawn with the stripes off (the body), then each stripe on in white and in black: where those two differ
 * is the stripe (the white one's light its shade).
 */
export interface StripeShots {
    car: PIXI.Texture;
    racing: PIXI.Texture;
    side: PIXI.Texture;
}

/** The stripe pictures' size (pixels), how faded the car under them is, the view (from a little above, to see the top). */
export const STRIPE_SHOT = { width: 256, height: 176, carAlpha: 0.38, zoom: 0.58, view: new THREE.Vector3(1.15, 0.95, 1) };

let stripeShots: Promise<StripeShots> | null = null;

export function stripePictures(): Promise<StripeShots> {
    stripeShots ??= drawStripes();
    return stripeShots;
}

async function drawStripes(): Promise<StripeShots> {
    const model = await ModelLoaderManager.instance.loadModel(`${MODELS}${modelOf(STARTER_CAR)}.glb`);
    const car = new DirtyCar(model.clone(true), 0.3);
    car.cleanOut(['dirt', 'caked', 'grime', 'bare', 'coat']);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xeaf2ff, 0x3a3f4a, 2.4));
    const sun = new THREE.DirectionalLight(0xffffff, 2.6);
    sun.position.set(4, 8, 5);
    scene.add(sun);
    scene.add(car.group);
    const { width, height } = STRIPE_SHOT;
    const box = new THREE.Box3().setFromObject(car.group);
    const centre = box.getCenter(new THREE.Vector3());
    const radius = box.getSize(new THREE.Vector3()).length() / 2;
    const camera = new THREE.PerspectiveCamera(28, width / height, 0.1, 200);
    const distance = (radius / Math.sin(THREE.MathUtils.degToRad(14))) * STRIPE_SHOT.zoom;
    camera.position.copy(centre).add(STRIPE_SHOT.view.clone().normalize().multiplyScalar(distance));
    camera.lookAt(centre);
    const shoot = (racing: number | null, side: number | null): Uint8Array => {
        car.setStripe('racing', racing);
        car.setStripe('side', side);
        return render(scene, camera, width, height);
    };
    const bare = shoot(null, null);
    const racingWhite = shoot(0xffffff, null);
    const racingBlack = shoot(0x000000, null);
    const sideWhite = shoot(null, 0xffffff);
    const sideBlack = shoot(null, 0x000000);
    scene.remove(car.group);
    car.dispose();
    // The car: grey (its light), faded.
    const carPixels = new Uint8ClampedArray(bare.length);
    for (let i = 0; i < bare.length; i += 4) {
        const light = bare[i] * 0.2126 + bare[i + 1] * 0.7152 + bare[i + 2] * 0.0722;
        carPixels[i] = carPixels[i + 1] = carPixels[i + 2] = light;
        carPixels[i + 3] = bare[i + 3] * STRIPE_SHOT.carAlpha;
    }
    // A stripe: where white and black differ, white in the white one's light.
    const stripe = (white: Uint8Array, black: Uint8Array): Uint8ClampedArray => {
        const out = new Uint8ClampedArray(white.length);
        for (let i = 0; i < white.length; i += 4) {
            const differ = (white[i] - black[i] + white[i + 1] - black[i + 1] + white[i + 2] - black[i + 2]) / 3;
            const light = Math.min(255, (white[i] * 0.2126 + white[i + 1] * 0.7152 + white[i + 2] * 0.0722) * 1.1);
            out[i] = out[i + 1] = out[i + 2] = light;
            out[i + 3] = Math.max(0, Math.min(255, (differ - 12) * 4)) * (white[i + 3] / 255);
        }
        return out;
    };
    return {
        car: texture(carPixels, width, height),
        racing: texture(stripe(racingWhite, racingBlack), width, height),
        side: texture(stripe(sideWhite, sideBlack), width, height),
    };
}

/** The scene drawn off screen (clear behind), its pixels read back (bottom up). */
function render(scene: THREE.Scene, camera: THREE.Camera, width: number, height: number): Uint8Array {
    const renderer = SetupThree.renderer;
    const target = new THREE.WebGLRenderTarget(width, height, { samples: 4 });
    target.texture.colorSpace = THREE.SRGBColorSpace;
    const before = renderer.getRenderTarget();
    const clear = renderer.getClearAlpha();
    renderer.setRenderTarget(target);
    renderer.setClearAlpha(0);
    renderer.clear();
    renderer.render(scene, camera);
    const pixels = new Uint8Array(width * height * 4);
    renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
    renderer.setRenderTarget(before);
    renderer.setClearAlpha(clear);
    target.dispose();
    return pixels;
}

/** Pixels read bottom up, turned the right way up, as a texture the UI can take. */
function texture(pixels: Uint8Array | Uint8ClampedArray, width: number, height: number): PIXI.Texture {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext('2d')!;
    const image = g.createImageData(width, height);
    const row = width * 4;
    for (let y = 0; y < height; y++) image.data.set(pixels.subarray((height - 1 - y) * row, (height - y) * row), y * row);
    g.putImageData(image, 0, 0);
    return PIXI.Texture.from(canvas);
}
