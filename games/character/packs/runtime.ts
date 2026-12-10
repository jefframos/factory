import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { AnimationSet, AnimationState, CharacterAction, CharacterInstance, CharacterMetrics, CustomizationField, CharacterLook, HoldPose } from './types';
import { HoldLayer } from './HoldLayer';
import { ProceduralSwing } from './ProceduralSwing';
import type { SwingSettings } from './swing-config';

export const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

export function requiredAsset(assets: Record<string, string>, suffix: string): string {
    const entry = Object.entries(assets).find(([name]) => name.endsWith(suffix));
    if (!entry) throw new Error(`Character asset not found: ${suffix}`);
    return entry[1];
}

export function validateLook(fields: readonly CustomizationField[], look: Readonly<CharacterLook>): void {
    for (const field of fields) {
        const value = look[field.id];
        const valid = field.options ? field.options.some((option) => option.value === value)
            : field.range ? value !== undefined && value.trim() !== '' && Number.isFinite(Number(value))
                && Number(value) >= field.range.min && Number(value) <= field.range.max
            : /^#[0-9a-f]{6}$/i.test(value ?? '');
        if (!valid) {
            throw new Error(`Invalid ${field.label}: ${value}`);
        }
    }
}

export function disposeObject(root: THREE.Object3D): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    const skeletons = new Set<THREE.Skeleton>();
    root.traverse((object) => {
        if (!(object instanceof THREE.Mesh) && !(object instanceof THREE.Line)) return;
        geometries.add(object.geometry);
        if (object instanceof THREE.SkinnedMesh) skeletons.add(object.skeleton);
        for (const material of [object.material].flat()) {
            materials.add(material);
            for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
        }
    });
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
    textures.forEach((texture) => texture.dispose());
    skeletons.forEach((skeleton) => skeleton.dispose());
    root.removeFromParent();
}

export function animationSet(clips: readonly THREE.AnimationClip[]): AnimationSet {
    const find = (name: AnimationState): THREE.AnimationClip => {
        const clip = clips.find((candidate) => candidate.name === name);
        if (!clip) throw new Error(`Character pack is missing required animation: ${name}`);
        return clip;
    };
    return {
        idle: find('idle'), walk: find('walk'), run: find('run'), jump: find('jump'), fall: find('fall'), land: find('land'),
        roll: find('roll'), mine: find('mine'), slash: find('slash'), shoot: find('shoot'), aim: find('aim'),
        sit: clips.find((candidate) => candidate.name === 'sit'),
    };
}

type UpperState = 'mine' | 'slash' | 'shoot' | 'aim';
type BaseState = Exclude<AnimationState, UpperState>;
const BASE_STATES: readonly BaseState[] = ['idle', 'walk', 'run', 'jump', 'fall', 'land', 'roll', 'sit'];
const UPPER_STATES: readonly UpperState[] = ['mine', 'slash', 'shoot', 'aim'];
const FADE_DURATION = 0.12;

export class AnimatedCharacter implements CharacterInstance {
    public readonly root = new THREE.Group();
    private readonly mixer: THREE.AnimationMixer;
    private readonly swing = new ProceduralSwing(this.root);
    private readonly hold = new HoldLayer(this.root);
    public readonly metrics: CharacterMetrics;
    private readonly base = new Map<BaseState, { lower: THREE.AnimationAction; upper: THREE.AnimationAction }>();
    private readonly overlays = new Map<UpperState, THREE.AnimationAction>();
    private baseState: BaseState = 'idle';
    private upperState?: UpperState;
    private wasGrounded = true;
    private wasClimbing = false;
    private landingTime = 0;
    private armed = false;
    private actionState?: CharacterAction;
    private actionTime = 0;
    private fadeTime = 0;
    private readonly fadeWeights = new Map<BaseState, number>();
    private upperFadeTime = 0;
    private readonly upperFadeWeights = new Map<UpperState, number>();

    public get busy(): boolean { return this.actionTime > 0 || this.swing.active; }
    public get movementLocked(): boolean { return this.actionTime > 0 && this.actionState === 'roll'; }
    public get state(): AnimationState | 'swing' { return this.swing.active ? 'swing' : this.upperState ?? this.baseState; }
    public get striking(): boolean { return this.swing.striking; }

    public setArmed(armed: boolean): void { this.armed = armed; }
    private seated = false;
    public setSeated(seated: boolean): void { this.seated = seated; }
    public setHold(pose: HoldPose, from?: THREE.Vector3): void { this.hold.set(pose, from); }
    public holdPoint(target: THREE.Vector3): boolean { return this.hold.holdPoint(target); }

    public setSwingStance(settings?: SwingSettings, support?: THREE.Object3D): void {
        this.swing.setStance(settings, support);
    }

    public playSwing(settings: SwingSettings, support?: THREE.Object3D, speed = 1): void {
        if (this.busy || !this.wasGrounded) throw new Error('Wait until the current action finishes and the character is grounded');
        this.actionState = undefined;
        this.swing.start(settings, support, speed);
        this.transitionUpper();
    }

    public cancelAction(): void {
        this.swing.cancel();
        this.actionState = undefined;
        this.actionTime = 0;
        this.transitionUpper();
    }

    public playAction(action: CharacterAction, speed = 1): void {
        if (this.busy || !this.wasGrounded) throw new Error('Wait until the current action finishes and the character is grounded');
        if (!Number.isFinite(speed) || speed <= 0) throw new Error('Action playback speed must be positive and finite');
        this.swing.suspend();
        this.actionState = action;
        if (action === 'roll') {
            const actions = this.base.get('roll')!;
            this.actionTime = actions.lower.getClip().duration / speed;
            this.transitionBase('roll', true);
            actions.lower.setEffectiveTimeScale(speed);
            actions.upper.setEffectiveTimeScale(speed);
            this.transitionUpper();
        } else {
            const overlay = this.overlays.get(action)!;
            this.actionTime = overlay.getClip().duration / speed;
            this.transitionUpper(action, true);
            overlay.setEffectiveTimeScale(speed);
        }
    }

    private transitionBase(next: BaseState, restart = false): void {
        if (next === this.baseState && !restart) return;
        this.fadeWeights.clear();
        for (const [id, actions] of this.base) {
            this.fadeWeights.set(id, actions.lower.getEffectiveWeight());
        }
        const actions = this.base.get(next)!;
        for (const action of [actions.lower, actions.upper]) {
            action.reset().setEffectiveWeight(this.fadeWeights.get(next) ?? 0).play();
        }
        this.fadeTime = 0;
        this.baseState = next;
    }

    private transitionUpper(next?: UpperState, restart = false): void {
        if (next === this.upperState && !restart) return;
        this.upperFadeWeights.clear();
        for (const [id, action] of this.overlays) {
            this.upperFadeWeights.set(id, action.getEffectiveWeight());
        }
        if (next) {
            this.overlays.get(next)!.reset().setEffectiveTimeScale(1).setEffectiveWeight(this.upperFadeWeights.get(next) ?? 0).play();
        }
        this.upperFadeTime = 0;
        this.upperState = next;
    }

    public constructor(model: THREE.Object3D, clips: AnimationSet) {
        this.root.add(model);
        model.traverse((object) => {
            if (object instanceof THREE.Mesh) {
                object.castShadow = true;
                object.receiveShadow = true;
                object.frustumCulled = false;
            }
        });
        this.mixer = new THREE.AnimationMixer(model);
        const spine = model.getObjectByName('Spine');
        if (!spine) throw new Error('Character animation layering requires a Spine bone');
        const upperBones = new Set<string>();
        spine.traverse((bone) => { if (bone instanceof THREE.Bone) upperBones.add(bone.name); });
        const isUpper = (track: THREE.KeyframeTrack) => upperBones.has(THREE.PropertyBinding.parseTrackName(track.name).nodeName);
        const maskedAction = (clip: THREE.AnimationClip, upper: boolean) => this.mixer.clipAction(new THREE.AnimationClip(
            `${clip.name}__${upper ? 'upper' : 'lower'}`, clip.duration, clip.tracks.filter((track) => isUpper(track) === upper),
        )).setEffectiveWeight(0);
        for (const state of BASE_STATES) {
            const clip = clips[state];
            // (No sitting clip in this pack: seated, it stands still.)
            if (!clip) continue;
            const lower = maskedAction(clip, false);
            const upper = maskedAction(clip, true);
            if (state !== 'idle' && state !== 'walk' && state !== 'run' && state !== 'sit') {
                for (const action of [lower, upper]) {
                    action.setLoop(THREE.LoopOnce, 1);
                    action.clampWhenFinished = true;
                }
            }
            this.base.set(state, { lower, upper });
        }
        for (const state of UPPER_STATES) {
            const action = maskedAction(clips[state], true).setLoop(THREE.LoopOnce, 1);
            action.clampWhenFinished = true;
            this.overlays.set(state, action);
        }
        const idle = this.base.get('idle')!;
        idle.lower.setEffectiveWeight(1).play();
        idle.upper.setEffectiveWeight(1).play();
        this.mixer.update(0);
        this.root.updateMatrixWorld(true);
        const at = (name: string) => {
            const joint = model.getObjectByName(name);
            if (!joint) throw new Error(`Character metrics require ${name}`);
            return joint.getWorldPosition(new THREE.Vector3());
        };
        const shoulder = at('RightArm');
        const elbow = at('RightForeArm');
        this.metrics = {
            height: Math.max(new THREE.Box3().setFromObject(model).max.y, at('Head').y),
            shoulder: shoulder.y,
            shoulderWidth: shoulder.distanceTo(at('LeftArm')),
            arm: shoulder.distanceTo(elbow) + elbow.distanceTo(at('RightHand')),
            hipWidth: at('RightUpLeg').distanceTo(at('LeftUpLeg')),
            ankle: Math.max(0.03, Math.min(at('RightFoot').y, at('LeftFoot').y)),
        };
    }

    public update(delta: number, movement: number, grounded: boolean, verticalVelocity: number): void {
        this.hold.restore();
        this.swing.restore();
        // Climbing poses replace jump/fall with a still body; finishing a climb is not a landing.
        const climbing = this.hold.climbing;
        if (grounded && !this.wasGrounded && !this.wasClimbing) this.landingTime = this.base.get('land')!.lower.getClip().duration;
        this.wasGrounded = grounded;
        this.wasClimbing = climbing;
        this.landingTime = Math.max(0, this.landingTime - delta);
        this.actionTime = Math.max(0, this.actionTime - delta);
        if (!grounded) {
            this.swing.cancel(false);
            this.actionState = undefined;
            this.actionTime = 0;
        }
        const next: BaseState = this.seated ? (this.base.has('sit') ? 'sit' : 'idle') : climbing ? 'idle' : !grounded ? (verticalVelocity > 0 ? 'jump' : 'fall')
            : this.movementLocked ? 'roll'
            : this.landingTime > 0 && movement < 0.05 ? 'land'
            : movement < 0.05 ? 'idle' : movement < 0.65 ? 'walk' : 'run';
        const upper = this.seated || !grounded || this.movementLocked || this.swing.active ? undefined
            : this.actionTime > 0 && this.actionState && this.actionState !== 'roll' ? this.actionState
            : this.armed ? 'aim' : undefined;
        this.transitionBase(next);
        this.transitionUpper(upper);
        this.upperFadeTime = Math.min(FADE_DURATION, this.upperFadeTime + delta);
        let upperWeight = 0;
        for (const [id, action] of this.overlays) {
            const start = this.upperFadeWeights.get(id) ?? 0;
            const weight = THREE.MathUtils.lerp(start, id === this.upperState ? 1 : 0, this.upperFadeTime / FADE_DURATION);
            action.setEffectiveWeight(weight);
            upperWeight += weight;
            if (weight === 0) action.stop();
        }
        this.fadeTime = Math.min(FADE_DURATION, this.fadeTime + delta);
        const blend = this.fadeTime / FADE_DURATION;
        for (const [id, actions] of this.base) {
            const start = this.fadeWeights.get(id) ?? (id === this.baseState ? 1 : 0);
            const weight = THREE.MathUtils.lerp(start, id === this.baseState ? 1 : 0, blend);
            actions.lower.setEffectiveWeight(weight);
            // Complementary weights make the upper layer an override, not a 50/50 pose average.
            actions.upper.setEffectiveWeight(weight * (1 - THREE.MathUtils.clamp(upperWeight, 0, 1)));
            if (blend === 1 && id !== this.baseState) {
                actions.lower.stop();
                actions.upper.stop();
            }
        }
        this.mixer.update(delta);
        if (grounded && this.actionTime === 0) this.swing.update(delta);
        this.hold.update(delta);
    }

    public dispose(): void {
        this.hold.restore();
        this.swing.cancel();
        this.mixer.stopAllAction();
        this.mixer.uncacheRoot(this.mixer.getRoot());
        disposeObject(this.root);
    }
}
