import type * as THREE from 'three';
import type { SwingSettings } from './swing-config';

export type CharacterAction = 'roll' | 'mine' | 'slash' | 'shoot';
export type AnimationState = 'idle' | 'walk' | 'run' | 'jump' | 'fall' | 'land' | 'aim' | 'sit' | CharacterAction;
/** The clips; `sit` (seated, looping: riding a vehicle) is optional (without it a seated character stands still). */
export type AnimationSet = Record<Exclude<AnimationState, 'sit'>, THREE.AnimationClip> & { sit?: THREE.AnimationClip };
export type CharacterLook = Record<string, string>;

export interface CustomizationField {
    id: string;
    label: string;
    default: string;
    options?: { value: string; label: string }[];
    range?: { min: number; max: number; step: number };
}

/**
 * Procedural limb layer: carry poses are body-relative; climbing poses ('ledge', 'ladder') take world
 * targets for the hands and optionally the feet, and replace locomotion with a still body pose. 'seat' (riding a
 * vehicle) is the same with the knees bent up and forward: the host puts the hips on the seat, the feet reach the
 * footboard and the hands the wheel. 'grind' (on a rail): the feet on it, the knees bent a little, the arms out.
 */
export type HoldPose =
    | { kind: 'none' }
    | { kind: 'one-hand'; radius: number }
    | { kind: 'two-hand'; radius: number }
    | { kind: 'ledge' | 'ladder' | 'seat' | 'grind'; left: THREE.Vector3; right: THREE.Vector3; leftFoot?: THREE.Vector3; rightFoot?: THREE.Vector3 };

/** Rest-pose proportions measured from the rig, in world units. */
export interface CharacterMetrics {
    height: number;
    shoulder: number;
    shoulderWidth: number;
    arm: number;
    /** Distance between the hip joints. */
    hipWidth: number;
    /** Ankle (Foot bone) height above the soles. */
    ankle: number;
}

export interface CharacterInstance {
    readonly root: THREE.Group;
    readonly metrics: CharacterMetrics;
    readonly state: AnimationState | 'swing';
    readonly busy: boolean;
    readonly movementLocked: boolean;
    readonly striking: boolean;
    playAction(action: CharacterAction, speed?: number): void;
    playSwing(settings: SwingSettings, support?: THREE.Object3D, speed?: number): void;
    setSwingStance(settings?: SwingSettings, support?: THREE.Object3D): void;
    cancelAction(): void;
    setArmed(armed: boolean): void;
    /** Seated (a vehicle's seat): the pack's sitting loop instead of standing, walking or falling, until set false. */
    setSeated(seated: boolean): void;
    /** Pass `from` on pickup so the hands start at the object and travel into the carry pose. */
    setHold(pose: HoldPose, from?: THREE.Vector3): void;
    /** World position for the held object after the latest update; false when nothing is held. */
    holdPoint(target: THREE.Vector3): boolean;
    update(delta: number, movement: number, grounded: boolean, verticalVelocity: number): void;
    dispose(): void;
}

export interface CharacterPack {
    readonly id: string;
    readonly label: string;
    readonly fields: readonly CustomizationField[];
    create(look: Readonly<CharacterLook>): Promise<CharacterInstance>;
}
