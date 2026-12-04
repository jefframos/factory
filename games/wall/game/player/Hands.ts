// Hands.ts
//
// The player's hands, in front of everything: their own little scene and camera, drawn over the wall after it (so they're
// never inside it, and a punch lands where the finger is on the screen, however far the wall). Bare, they punch in turn: the
// hand snaps out to the spot and back. With a tool (ui/wall.json `tools`), the right one swings it in an arc, its head
// landing on the spot (swing.ts); with two hands (setTwo) the left has one too and they take turns. What lands when is the caller's: punch() says in how many seconds.
//
// Units are metres, the eyes at the origin looking along -z.

import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { fx } from '../config/Effects';
import { Look } from '../data/Looks';
import { HandDress, paintMetal } from './HandDress';
import { HandModel, Side } from './HandModel';
import { HandPose, HoldPose, SHOULDER, SNAP, SwingSettings, Vec3, contactInHand, snapDuration, snapLands, snapPose, swingDuration, swingLands, swingPose } from './swing';

export interface ToolLook {
    id: string;
    /** Its model's id, its metal's colour and shine. */
    base: string;
    tint: string;
    glow: number;
    hold: HoldPose;
    swing: SwingSettings;
    /** The HOLO KATANA: its blade through the colours, sparkling, a burst where it lands (data/SuperSword). */
    holo?: boolean;
}

/** The holo blade: how fast its colours go round (turns a second), its glow; its sparkles (a second, in a burst, life (s), size and drift (m), a burst's speed (m/s), at most). */
const HOLO = { speed: 0.5, glow: 0.75 };
const SPARKS = { perSecond: 50, burst: 24, life: 0.6, size: 0.026, drift: 0.1, burstSpeed: 0.9, most: 140 };

interface Spark {
    sprite: THREE.Sprite;
    velocity: THREE.Vector3;
    life: number;
    lives: number;
    size: number;
}

/** A soft white dot (the sparkles' picture). */
function sparkTexture(): THREE.Texture {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const g = canvas.getContext('2d')!;
    const glow = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    glow.addColorStop(0, 'rgba(255,255,255,1)');
    glow.addColorStop(0.25, 'rgba(255,255,255,0.85)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, 64, 64);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

const FOV = 46;
/** A hand at rest: ahead of the eyes, `over` the cards (a share of the screen) or, on a wide screen, below the middle, turned; `two*`: both at it, further apart; `held`: a tool leans out (so it's not over the wall). */
const READY = { ahead: 0.95, over: 0.066, wideDown: 0.52, side: 0.56, maxSide: 0.25, pitch: -0.1, roll: 1.05, held: -0.12, twoSide: 0.72, twoMax: 0.34, yaw: 0.22, bob: 0.006, bobSpeed: 1.9 };
/**
 * Boxing gloves. In the fist's frame (its pose's cocked wrist): which way the glove points, where its thumb is, where the wrist is.
 * At rest, a guard: pointing on along the forearm, thumbs in, the backs of them to the eyes (`dir`, `thumb`: the right one's),
 * this much lower.
 */
const GLOVE = { dir: new THREE.Vector3(0.14, 0.43, -0.89), thumb: new THREE.Vector3(-0.09, 0.9, 0.42), wrist: new THREE.Vector3(0.03, 0, 0.075) };
const GUARD = { dir: new THREE.Vector3(-0.16, 0.6, -0.78), thumb: new THREE.Vector3(-1, 0.12, 0), down: 0.05 };

/** The right fist's turn that has the glove point along `dir`, its thumb towards `thumb`; the left's is it in a mirror. */
function gloveTurn(dir: THREE.Vector3, thumb: THREE.Vector3): Record<Side, THREE.Quaternion> {
    const basis = (along: THREE.Vector3, up: THREE.Vector3) => {
        const x = along.clone().normalize();
        const y = up.clone().addScaledVector(x, -up.dot(x)).normalize();
        return new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y));
    };
    const q = new THREE.Quaternion().setFromRotationMatrix(basis(dir, thumb).multiply(basis(GLOVE.dir, GLOVE.thumb).transpose()));
    return { 1: q, [-1]: new THREE.Quaternion(q.x, -q.y, -q.z, q.w) } as Record<Side, THREE.Quaternion>;
}

const GUARD_TURN = gloveTurn(GUARD.dir, GUARD.thumb);
/** Straight ahead, thumb up: a punch's, before it's turned to its spot and rolled. */
const PUNCH_TURN = gloveTurn(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0));

/** Shown off (the wardrobe): nearer, side by side, turning. */
const SHOW = { ahead: 0.82, down: 0.5, side: 0.15, pitch: 0.35, yaw: 0.35, turn: 0.75, roll: 0.35, speed: 1.1 };
/** The `tool` pose is round a handle half this thick; the thinner one is, the more the fingers close (at most so much). */
const GRIP = { thick: 0.032, most: 0.6 };
const closedOn = ({ grip, scale }: HoldPose): number => (grip ? THREE.MathUtils.clamp(1 - (grip * scale) / GRIP.thick, 0, GRIP.most) : 0);

/** The other hand, out of the way while a tool's held. */
const IDLE_DROP = 0.1;
/** How far off the spot is taken to be: a punch's knuckles, a tool's head. */
const REACH = 1.35;
/** A punch: seconds out, held there, and back; the knuckles are this far ahead of the fist's centre. */
const PUNCH = { out: 0.065, hold: 0.03, back: 0.2, knuckles: 0.06, recoil: 0.018 };
/** The hands drawn this much bigger than life. */
const HAND_SCALE = 1.1;
/** The sleeve: from the wrist to an elbow off the screen. */
const ARM = { elbowSide: 0.34, elbowDown: 0.72, elbowBack: -0.2, wrist: 0.036, elbow: 0.055, cuff: 0.043, cuffLength: 0.036 };

interface Arm {
    hand: HandModel;
    dress: HandDress;
    sleeve: THREE.Mesh;
    cuff: THREE.Mesh;
    /** Seconds into a punch (-1: none), and the spot it goes to. */
    time: number;
    target: THREE.Vector3;
    at: THREE.Vector3;
    turn: THREE.Quaternion;
    startAt: THREE.Vector3;
    startTurn: THREE.Quaternion;
    /** Seconds into a tool's swing (-1: none), where it goes, from where. */
    swingTime: number;
    swingFrom: HandPose | null;
    swingTarget: THREE.Vector3;
}

/** What a picture's taken with, and where its arm goes. */
const PICTURE = { camera: new THREE.PerspectiveCamera(24, 1, 0.02, 5), at: new THREE.Vector3(-0.03, 0.004, -0.56), elbow: new THREE.Vector3(0.3, -0.4, -0.4) };
/** A linear byte as sRGB. */
const SRGB = Uint8ClampedArray.from({ length: 256 }, (_, i) => {
    const v = i / 255;
    return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
});

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeInOut = (t: number) => t * t * (3 - 2 * t);

export class Hands {
    public readonly scene = new THREE.Scene();
    public readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.02, 10);
    private readonly arms: Arm[] = [];
    private readonly tools = new Map<string, THREE.Object3D>();
    private glove?: THREE.Object3D;
    private tool?: ToolLook;
    private contact: Vec3 = [0, 0, 0];
    /** The left hand has one too, and they hit in turn. */
    private two = false;
    /** The holo blade's sparkles (a pool), the next one due, the bursts due (s), sparkles on at all. */
    private readonly sparks: Spark[] = [];
    private sparkDue = 0;
    private bursts: number[] = [];
    private sparkMap?: THREE.Texture;
    private readonly bladeBox = new THREE.Box3();
    private readonly sparkAt = new THREE.Vector3();
    public sparkles = true;
    private apart = 0;
    private readonly leftTools = new Map<string, THREE.Object3D>();
    /** This hit's a snap, not a swing. */
    private snaps = false;
    private clock = 0;
    private next: 0 | 1 = 0;
    /** Swapping tools: 0 ready .. 1 down out of sight. */
    private away = 0;
    private awayTo = 0;
    private pending?: ToolLook;
    private swap = false;
    private look?: Look;
    /** They've boxing gloves on. */
    private gloved = false;
    private showing = false;
    private floor?: number;
    private floorTo?: number;
    /** Towards the show pose: 0 at rest, 1 there. */
    private shown = 0;
    private target?: THREE.WebGLRenderTarget;
    private readonly wrist = new THREE.Vector3();
    private readonly elbow = new THREE.Vector3();
    private readonly spot = new THREE.Vector3();
    private readonly shoulder = new THREE.Vector3();
    private readonly along = new THREE.Vector3();
    private readonly quaternion = new THREE.Quaternion();
    private readonly quaternion2 = new THREE.Quaternion();
    private readonly euler = new THREE.Euler();

    public constructor() {
        this.scene.add(new THREE.HemisphereLight(0xffffff, 0xa08ab0, 2.1));
        const key = new THREE.DirectionalLight(0xfff6ea, 2.4);
        key.position.set(-0.6, 1.2, 0.9);
        this.scene.add(key);
    }

    /** The hands, loaded (both in one). */
    public setModels(hands: GLTF): void {
        const sleeveShape = new THREE.CylinderGeometry(ARM.elbow, ARM.wrist, 1, 18, 1, true).translate(0, 0.5, 0);
        const cuffShape = new THREE.CylinderGeometry(ARM.cuff, ARM.cuff, ARM.cuffLength, 18).translate(0, ARM.cuffLength / 2, 0);
        for (const side of [1, -1] as Side[]) {
            const hand = new HandModel(hands.scene, side, this.scene);
            const sleeve = new THREE.Mesh(sleeveShape);
            const cuff = new THREE.Mesh(cuffShape);
            const dress = new HandDress(hand, sleeve, cuff, this.glove);
            this.scene.add(sleeve, cuff, dress.wrist);
            const arm: Arm = {
                hand, dress, sleeve, cuff, time: -1, target: new THREE.Vector3(), at: new THREE.Vector3(), turn: new THREE.Quaternion(),
                startAt: new THREE.Vector3(), startTurn: new THREE.Quaternion(), swingTime: -1, swingFrom: null, swingTarget: new THREE.Vector3(),
            };
            this.arms.push(arm);
            hand.fist.scale.setScalar(HAND_SCALE);
            hand.pose('fist');
            this.ready(arm, arm.at, arm.turn);
        }
        for (const model of this.tools.values()) this.arms[0].hand.fist.add(model);
        for (const model of this.leftTools.values()) this.arms[1].hand.fist.add(model);
        if (this.look) this.wearLook(this.look);
        if (this.pending) this.wear(this.pending);
        this.pending = undefined;
    }

    /** A tool's model, loaded (in the hand, if it's the one it holds). */
    public addTool(id: string, model: THREE.Object3D): void {
        model.visible = false;
        this.tools.set(id, model);
        this.arms[0]?.hand.fist.add(model);
        const left = model.clone(true);
        left.traverse((child) => (child.userData = {}));
        this.leftTools.set(id, left);
        this.arms[1]?.hand.fist.add(left);
        if (this.tool?.base === id) this.wear(this.tool);
    }

    /** A boxing glove's, loaded (the left one). */
    public setGlove(model: THREE.Object3D): void {
        this.glove = model;
        this.arms.forEach(({ dress }) => dress.setGlove(model));
        if (this.look) this.wearLook(this.look);
    }

    /** A tool in the right hand (undefined: bare). `at once`: no swap (the start). */
    public setTool(tool: ToolLook | undefined, atOnce = false): void {
        if (tool?.id === this.tool?.id && !this.pending) return;
        this.pending = tool;
        if (!this.arms.length) return;
        if (atOnce) {
            this.wear(tool);
            this.pending = undefined;
            return;
        }
        // Down out of sight, changed there, and up again.
        this.swap = true;
        this.awayTo = 1;
    }

    /** Both hands at it, the left one with the same tool; or not. */
    public setTwo(two: boolean): void {
        if (two === this.two) return;
        this.two = two;
        if (this.arms[1]) this.arms[1].swingTime = this.arms[1].time = -1;
        this.holdLeft();
    }

    private holdLeft(): void {
        const held = this.two ? this.tool : undefined;
        for (const [id, model] of this.leftTools) model.visible = id === held?.base;
        const model = held && this.leftTools.get(held.base);
        if (held && model) {
            // (The right one's, seen in a mirror.)
            const [x, y, z] = held.hold.rotation.map((degrees) => THREE.MathUtils.degToRad(degrees));
            const size = held.hold.scale / HAND_SCALE;
            paintMetal(model, held.tint, held.glow);
            model.rotation.set(x, -y, -z);
            model.scale.set(-size, size, size);
        }
        this.arms[1]?.hand.pose(held ? 'tool' : 'fist', held && closedOn(held.hold));
    }

    /** What they wear. */
    public wearLook(look: Look): void {
        this.look = look;
        this.gloved = !!look.gloves.boxing && !!this.glove;
        this.arms.forEach(({ dress }) => dress.wear(look));
    }

    /** Held up to be looked at (the wardrobe), or back. */
    public show(on: boolean): void {
        this.showing = on;
    }

    /** The right hand in a look, as a picture `size` across (its pixels, upside down as WebGL has them). */
    public picture(renderer: THREE.WebGLRenderer, look: Look, size: number): ImageData | null {
        const arm = this.arms[0];
        if (!arm || !this.look || (look.gloves.boxing && !this.glove)) return null;
        const worn = this.look;
        const { hand } = arm;
        const tool = this.tool && this.tools.get(this.tool.base);
        const hidden = this.scene.children.filter((child) => child.visible && ![hand.fist, hand.mesh, arm.sleeve, arm.cuff, arm.dress.wrist].includes(child as never) && !(child as THREE.Light).isLight);
        hidden.forEach((child) => (child.visible = false));
        if (tool) tool.visible = false;
        arm.dress.wear(look);
        // The fist from the side: its back, the fingers and the wrist.
        hand.fist.position.copy(PICTURE.at);
        hand.fist.quaternion.setFromEuler(this.euler.set(0.3, 0.8, 0.3, 'YXZ'));
        const target = (this.target ??= new THREE.WebGLRenderTarget(size, size, { samples: 4 }));
        const pixels = new Uint8Array(size * size * 4);
        const color = renderer.getClearColor(new THREE.Color()).clone();
        const alpha = renderer.getClearAlpha();
        renderer.setRenderTarget(target);
        renderer.setClearColor(0x000000, 0);
        renderer.clear();
        hand.inPose('fist', () => {
            arm.dress.update();
            this.placeSleeve(arm, PICTURE.elbow);
            this.scene.updateMatrixWorld(true);
            hand.mesh.skeleton.update();
            renderer.render(this.scene, PICTURE.camera);
        });
        renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
        renderer.setRenderTarget(null);
        renderer.setClearColor(color, alpha);
        arm.dress.wear(worn);
        hidden.forEach((child) => (child.visible = true));
        if (tool) tool.visible = true;
        // Back where it was.
        hand.fist.position.copy(arm.at);
        hand.fist.quaternion.copy(arm.turn);
        this.placeSleeve(arm);
        // (A render target's linear; and the right way up.)
        const image = new ImageData(size, size);
        let seen = false;
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
            const from = ((size - 1 - y) * size + x) * 4;
            const to = (y * size + x) * 4;
            for (let k = 0; k < 3; k++) image.data[to + k] = SRGB[pixels[from + k]];
            image.data[to + 3] = pixels[from + 3];
            if (pixels[from + 3] > 0) seen = true;
        }
        // (Nothing drawn: not ready. Asked again, rather than an empty card.)
        return seen ? image : null;
    }

    private wear(tool: ToolLook | undefined): void {
        this.tool = tool;
        this.arms.forEach((arm) => (arm.swingTime = -1));
        for (const [id, model] of this.tools) model.visible = id === tool?.base;
        const model = tool && this.tools.get(tool.base);
        if (tool && model) {
            const [x, y, z] = tool.hold.rotation.map((degrees) => THREE.MathUtils.degToRad(degrees));
            paintMetal(model, tool.tint, tool.glow);
            model.rotation.set(x, y, z);
            model.scale.setScalar(tool.hold.scale / HAND_SCALE);
            this.contact = contactInHand(tool.hold);
        }
        this.arms[0]?.hand.pose(tool ? 'tool' : 'fist', tool && closedOn(tool.hold));
        this.holdLeft();
    }

    /** A hit at a spot on the screen (-1..1, y up): the seconds until it lands. `side`: the hand it's with (else in turn). */
    public punch(x: number, y: number, side?: Side): number {
        if (!this.arms.length) return 0;
        const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
        this.spot.set(x * tan * this.camera.aspect, y * tan, -1).normalize().multiplyScalar(REACH);
        if (this.tool) {
            if (side && this.two) this.next = side > 0 ? 0 : 1;
            const arm = this.arms[this.two ? this.next : 0];
            this.next = this.next === 0 ? 1 : 0;
            arm.swingTarget.copy(this.spot);
            arm.swingTime = 0;
            arm.swingFrom = null;
            arm.startTurn.copy(arm.turn);
            this.snaps = fx('toolSnap') > 0;
            const lands = this.snaps ? snapLands : swingLands(this.tool.swing);
            if (this.tool.holo) this.bursts.push(lands);
            return lands;
        }
        // In turn; the one that's free if the other isn't back yet.
        if (side) this.next = side > 0 ? 0 : 1;
        const arm = this.arms[this.next];
        this.next = this.next === 0 ? 1 : 0;
        arm.time = 0;
        arm.target.copy(this.spot);
        arm.startAt.copy(arm.at);
        arm.startTurn.copy(arm.turn);
        return PUNCH.out;
    }

    /** How far up the screen the cards come (undefined: they're not under the hands). */
    public setFloor(floor: number | undefined): void {
        // (Eased up as more's laid out under them; there at once the first time.)
        if (floor === undefined || this.floor === undefined) this.floor = floor;
        this.floorTo = floor;
    }

    public resize(aspect: number): void {
        this.camera.aspect = aspect;
        this.camera.updateProjectionMatrix();
    }

    /** A hand's place at rest. */
    private ready(arm: Arm, at: THREE.Vector3, turn: THREE.Quaternion): void {
        const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
        const height = READY.ahead * tan;
        // (Further apart when both are at it, eased.)
        const side = THREE.MathUtils.lerp(
            Math.min(READY.maxSide, height * this.camera.aspect * READY.side),
            Math.min(READY.twoMax, height * this.camera.aspect * READY.twoSide),
            this.apart,
        );
        const bob = Math.sin(this.clock * READY.bobSpeed + (arm.hand.side > 0 ? 0 : 1.3)) * READY.bob * fx('handBob');
        const held = this.tool && (arm.hand.side > 0 || this.two);
        const idle = this.tool && !held ? IDLE_DROP : 0;
        const low = this.floor === undefined ? READY.wideDown : 1 - 2 * (this.floor + READY.over);
        at.set(arm.hand.side * side, -height * low - idle - this.away * 0.45 + bob, -READY.ahead);
        this.euler.set(READY.pitch + this.away * 0.6, arm.hand.side * READY.yaw, arm.hand.side * (held ? READY.held : READY.roll), 'YXZ');
        turn.setFromEuler(this.euler);
        if (this.gloved) {
            at.y -= GUARD.down;
            turn.copy(GUARD_TURN[arm.hand.side]);
            if (this.away > 0.002) turn.premultiply(this.quaternion.setFromEuler(this.euler.set(this.away * 0.6, 0, 0, 'YXZ')));
            at.sub(this.gloveOff(arm, turn));
        }
        if (this.shown < 0.002) return;
        const near = SHOW.ahead * tan;
        this.spot.set(arm.hand.side * Math.min(SHOW.side, near * this.camera.aspect * 0.5), -near * SHOW.down + bob, -SHOW.ahead);
        at.lerp(this.spot, this.shown);
        this.euler.set(SHOW.pitch, arm.hand.side * (SHOW.yaw + Math.sin(this.clock * SHOW.speed) * SHOW.turn), arm.hand.side * SHOW.roll, 'YXZ');
        turn.slerp(this.quaternion.setFromEuler(this.euler), this.shown);
    }

    public update(delta: number): void {
        if (!this.arms.length) return;
        this.clock += delta;
        if (this.floor !== undefined && this.floorTo !== undefined) this.floor += (this.floorTo - this.floor) * (1 - Math.exp(-delta * 4));
        this.away += (this.awayTo - this.away) * (1 - Math.exp(-delta * 16));
        this.apart += ((this.two ? 1 : 0) - this.apart) * (1 - Math.exp(-delta * 8));
        this.shown += ((this.showing ? 1 : 0) - this.shown) * (1 - Math.exp(-delta * 10));
        if (this.swap && this.away > 0.94) {
            this.wear(this.pending);
            this.pending = undefined;
            this.swap = false;
            this.awayTo = 0;
        }
        for (const arm of this.arms) {
            const swinging = this.tool && (arm.hand.side > 0 || this.two);
            if (swinging) this.swing(arm, delta);
            else this.jab(arm, delta);
            arm.hand.fist.position.copy(arm.at);
            arm.hand.fist.quaternion.copy(arm.turn);
            arm.hand.update(delta);
            arm.dress.update();
            this.placeSleeve(arm);
        }
        this.updateHolo(delta);
    }

    /** The holo blade (in each hand that has it): its colours going round, sparkles along it, a burst as it lands. */
    private updateHolo(delta: number): void {
        const tool = this.tool;
        const holo = !!tool?.holo && !this.swap;
        const blades = holo ? [this.tools.get(tool.base), this.two ? this.leftTools.get(tool.base) : undefined].filter((model): model is THREE.Object3D => !!model?.visible) : [];
        const hue = (this.clock * HOLO.speed) % 1;
        for (const blade of blades) {
            blade.traverse((child) => {
                const material = (child as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
                if (!(child as THREE.Mesh).isMesh || !material?.isMeshStandardMaterial) return;
                material.color.setHSL(hue, 0.85, 0.72);
                material.emissive.setHSL((hue + 0.33) % 1, 1, 0.5).multiplyScalar(HOLO.glow);
            });
        }
        const sparkling = this.sparkles && blades.length > 0;
        if (sparkling) {
            this.sparkDue -= delta * SPARKS.perSecond;
            while (this.sparkDue < 0) {
                this.sparkDue += 1;
                const blade = blades[Math.floor(Math.random() * blades.length)];
                this.spark(this.pointOn(blade), SPARKS.drift, (hue + Math.random() * 0.3) % 1, 1);
            }
        }
        this.bursts = this.bursts.map((due) => due - delta);
        for (const due of this.bursts) {
            if (due > 0 || !sparkling) continue;
            // (Where it lands: the blade's far end, all colours.)
            const blade = blades[0];
            for (let i = 0; i < SPARKS.burst; i++) this.spark(this.pointOn(blade, 0.6), SPARKS.burstSpeed * (0.4 + Math.random() * 0.6), Math.random(), 1.6);
        }
        this.bursts = this.bursts.filter((due) => due > 0);
        for (const spark of this.sparks) {
            if (spark.life <= 0) continue;
            spark.life -= delta;
            const left = Math.max(0, spark.life / spark.lives);
            spark.sprite.visible = left > 0;
            spark.sprite.position.addScaledVector(spark.velocity, delta);
            spark.velocity.multiplyScalar(Math.exp(-delta * 4));
            spark.velocity.y += delta * 0.05;
            (spark.sprite.material as THREE.SpriteMaterial).opacity = left;
            spark.sprite.scale.setScalar(spark.size * (0.4 + 0.6 * left));
        }
    }

    /** A point somewhere in the blade (its bounds), from this share along it on (0: anywhere). */
    private pointOn(blade: THREE.Object3D, from = 0): THREE.Vector3 {
        const box = this.bladeBox.setFromObject(blade);
        const pick = (min: number, max: number, share: number) => min + (max - min) * share;
        // (Its longest side is along the blade.)
        const size = box.getSize(this.sparkAt);
        const along = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z';
        const point = new THREE.Vector3(pick(box.min.x, box.max.x, Math.random()), pick(box.min.y, box.max.y, Math.random()), pick(box.min.z, box.max.z, Math.random()));
        if (from > 0) point[along] = pick(box.min[along], box.max[along], from + Math.random() * (1 - from));
        return point;
    }

    /** One sparkle: at a point, off at a speed in any direction, a colour (hue), a size (times). */
    private spark(at: THREE.Vector3, speed: number, hue: number, size: number): void {
        let spark = this.sparks.find((one) => one.life <= 0);
        if (!spark) {
            if (this.sparks.length >= SPARKS.most) return;
            this.sparkMap ??= sparkTexture();
            const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.sparkMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
            sprite.renderOrder = 10;
            this.scene.add(sprite);
            spark = { sprite, velocity: new THREE.Vector3(), life: 0, lives: 1, size: 1 };
            this.sparks.push(spark);
        }
        spark.sprite.position.copy(at);
        spark.velocity.set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(speed);
        (spark.sprite.material as THREE.SpriteMaterial).color.setHSL(hue, 1, 0.65);
        spark.lives = spark.life = SPARKS.life * (0.6 + Math.random() * 0.6);
        spark.size = SPARKS.size * size * (0.6 + Math.random() * 0.8);
        spark.sprite.visible = true;
    }

    private readonly off = new THREE.Vector3();
    private readonly alongGlove = new THREE.Vector3();

    /** How far to the side of its fist's middle a glove is, the fist turned so (what it points along goes through it, then). */
    private gloveOff(arm: Arm, turn: THREE.Quaternion): THREE.Vector3 {
        this.alongGlove.copy(GLOVE.dir).normalize();
        this.off.copy(GLOVE.wrist).addScaledVector(this.alongGlove, -GLOVE.wrist.dot(this.alongGlove)).multiplyScalar(HAND_SCALE);
        return this.off.setX(this.off.x * arm.hand.side).applyQuaternion(turn);
    }

    private readonly readyAt = new THREE.Vector3();
    private readonly readyTurn = new THREE.Quaternion();

    /** A bare hand: at rest, or snapping out to its spot and back. */
    private jab(arm: Arm, delta: number): void {
        this.ready(arm, this.readyAt, this.readyTurn);
        if (arm.time < 0) {
            const follow = 1 - Math.exp(-delta * 14);
            arm.at.lerp(this.readyAt, follow);
            arm.turn.slerp(this.readyTurn, follow);
            return;
        }
        arm.time += delta;
        // Knuckles on the spot, from this side's shoulder, the fist turned along the way.
        this.shoulder.set(arm.hand.side * SHOULDER.side, -SHOULDER.down, 0);
        this.along.copy(arm.target).sub(this.shoulder).normalize();
        this.spot.copy(arm.target).addScaledVector(this.along, -PUNCH.knuckles);
        this.euler.set(Math.asin(THREE.MathUtils.clamp(this.along.y, -1, 1)), Math.atan2(-this.along.x, -this.along.z), arm.hand.side * READY.roll, 'YXZ');
        this.quaternion.setFromEuler(this.euler);
        if (this.gloved) {
            this.quaternion.multiply(PUNCH_TURN[arm.hand.side]);
            this.spot.sub(this.gloveOff(arm, this.quaternion));
        }
        const { out, hold, back } = PUNCH;
        if (arm.time < out) {
            const t = easeOut(arm.time / out);
            arm.at.lerpVectors(arm.startAt, this.spot, t);
            arm.turn.copy(arm.startTurn).slerp(this.quaternion, t);
        } else if (arm.time < out + hold) {
            arm.at.copy(this.spot).addScaledVector(this.along, -PUNCH.recoil * ((arm.time - out) / hold));
            arm.turn.copy(this.quaternion);
        } else {
            const t = easeInOut(Math.min(1, (arm.time - out - hold) / back));
            arm.at.copy(this.spot).addScaledVector(this.along, -PUNCH.recoil).lerp(this.readyAt, t);
            arm.turn.copy(this.quaternion).slerp(this.readyTurn, t);
            if (t >= 1) arm.time = -1;
        }
    }

    private readonly mirrorAt = new THREE.Vector3();
    private readonly mirrorTarget = new THREE.Vector3();
    private readonly mirrorTurn = new THREE.Quaternion();
    private readonly mirrorStart = new THREE.Quaternion();

    /** A hand with the tool: at rest, or somewhere along its swing (the left one's worked out as the right one's, in a mirror). */
    private swing(arm: Arm, delta: number): void {
        const tool = this.tool!;
        this.ready(arm, this.readyAt, this.readyTurn);
        if (arm.swingTime >= 0) arm.swingTime += delta;
        if (arm.swingTime < 0 || arm.swingTime > (this.snaps ? snapDuration : swingDuration(tool.swing))) {
            arm.swingTime = -1;
            const follow = 1 - Math.exp(-delta * 14);
            arm.at.lerp(this.readyAt, follow);
            arm.turn.slerp(this.readyTurn, follow);
            return;
        }
        const left = arm.hand.side < 0;
        const flip = (at: THREE.Vector3) => (left ? at.setX(-at.x) : at);
        const flipTurn = (turn: THREE.Quaternion) => (left ? turn.set(turn.x, -turn.y, -turn.z, turn.w) : turn);
        const at = flip(this.mirrorAt.copy(arm.at));
        const turn = flipTurn(this.mirrorTurn.copy(arm.turn));
        const startTurn = flipTurn(this.mirrorStart.copy(arm.startTurn));
        const swingTarget = flip(this.mirrorTarget.copy(arm.swingTarget));
        flip(this.readyAt);
        flipTurn(this.readyTurn);
        // Into the swing's frame: at the shoulder, turned to face the spot.
        this.shoulder.set(SHOULDER.side * Math.min(1, this.camera.aspect * 1.4), -SHOULDER.down, 0);
        this.along.copy(swingTarget).sub(this.shoulder);
        const yaw = Math.atan2(-this.along.x, -this.along.z);
        this.quaternion.setFromAxisAngle(UP, yaw);
        this.quaternion2.copy(this.quaternion).invert();
        const inFrame = (at: THREE.Vector3): Vec3 => {
            const v = this.spot.copy(at).sub(this.shoulder).applyQuaternion(this.quaternion2);
            return [v.x, v.y, v.z];
        };
        const pitchOf = (turn: THREE.Quaternion) => this.euler.setFromQuaternion(turn, 'YXZ').x;
        const target = inFrame(swingTarget);
        const ready: HandPose = { pos: inFrame(this.readyAt), pitch: pitchOf(this.readyTurn), roll: READY.held };
        arm.swingFrom ??= { pos: inFrame(at), pitch: pitchOf(turn), roll: 0 };
        const pose = (this.snaps ? snapPose : swingPose)(tool.swing, this.contact, target, arm.swingFrom, ready, arm.swingTime);
        arm.at.set(...pose.pos).applyQuaternion(this.quaternion).add(this.shoulder);
        this.euler.set(pose.pitch, yaw, pose.roll, 'YXZ');
        arm.turn.setFromEuler(this.euler);
        if (this.snaps) {
            // (Its own turn while it only stirs; eased back to it after.)
            const back = arm.swingTime - snapLands - SNAP.hold;
            if (arm.swingTime < SNAP.stir) {
                this.euler.set(SNAP.pitch * easeOut(arm.swingTime / SNAP.stir), 0, 0);
                arm.turn.copy(startTurn).multiply(this.quaternion2.setFromEuler(this.euler));
            } else if (back > 0) arm.turn.slerp(this.readyTurn, easeInOut(Math.min(1, back / SNAP.back)));
        }
        flip(arm.at);
        flipTurn(arm.turn);
    }

    /** The sleeve from the wrist off the bottom of the screen. */
    private placeSleeve(arm: Arm, elbow?: THREE.Vector3): void {
        arm.hand.wristPosition(this.wrist);
        this.elbow.set(arm.hand.side * ARM.elbowSide * Math.min(1, this.camera.aspect * 1.3), -ARM.elbowDown, ARM.elbowBack);
        if (elbow) this.elbow.copy(elbow);
        this.along.copy(this.elbow).sub(this.wrist);
        const length = this.along.length();
        this.quaternion.setFromUnitVectors(UP, this.along.divideScalar(Math.max(1e-4, length)));
        arm.sleeve.position.copy(this.wrist);
        arm.sleeve.quaternion.copy(this.quaternion);
        arm.sleeve.scale.set(1, length, 1);
        arm.cuff.position.copy(this.wrist);
        arm.cuff.quaternion.copy(this.quaternion);
        arm.dress.wrist.position.copy(this.wrist);
        arm.dress.wrist.quaternion.copy(this.quaternion);
    }
}

const UP = new THREE.Vector3(0, 1, 0);
