import type * as THREE from 'three';
import type { SwingSettings } from './swing-config';

export type CharacterAction = 'roll' | 'mine' | 'slash' | 'shoot';
export type AnimationState = 'idle' | 'walk' | 'run' | 'jump' | 'fall' | 'land' | 'aim' | CharacterAction;
export type AnimationSet = Record<AnimationState, THREE.AnimationClip>;
export type CharacterLook = Record<string, string>;

export interface CustomizationField {
    id: string;
    label: string;
    default: string;
    options?: { value: string; label: string }[];
    range?: { min: number; max: number; step: number };
}

export interface CharacterInstance {
    readonly root: THREE.Group;
    readonly state: AnimationState | 'swing';
    readonly busy: boolean;
    readonly movementLocked: boolean;
    readonly striking: boolean;
    playAction(action: CharacterAction, speed?: number): void;
    playSwing(settings: SwingSettings, support?: THREE.Object3D, speed?: number): void;
    setSwingStance(settings?: SwingSettings, support?: THREE.Object3D): void;
    cancelAction(): void;
    setArmed(armed: boolean): void;
    update(delta: number, movement: number, grounded: boolean, verticalVelocity: number): void;
    dispose(): void;
}

export interface CharacterPack {
    readonly id: string;
    readonly label: string;
    readonly fields: readonly CustomizationField[];
    create(look: Readonly<CharacterLook>): Promise<CharacterInstance>;
}
