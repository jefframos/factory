// Followers.ts: pets trotting after someone (the player, or a made-up player), as on Roblox: each in its own spot of a
// small formation behind its owner, catching up faster the further it's fallen behind, hopping as it goes, turning to
// where it walks; idle when it's there. Any number of owners, each with its own Followers. Animals are made once per
// pet (the same models and looks as the pens'), smaller than in the pens.

import * as THREE from 'three';
import type { Appearance, Size, Species } from '../../simulator/config/balance';
import { FOLLOW } from '../EggsConfig';
import { createAnimal, type AnimalView } from './Animals';

export interface Pet { id: string; species: Species; look: Appearance; size: Size; variant?: number }

interface Follower {
    id: string;
    view: AnimalView;
    slot: number;
    clip: string;
    hop: number;
}

const forward = new THREE.Vector3(), right = new THREE.Vector3(), spot = new THREE.Vector3(), step = new THREE.Vector3();

export class Followers {
    public readonly group = new THREE.Group();
    private readonly pets = new Map<string, Follower>();
    private readonly loading = new Set<string>();
    private wanted: string[] = [];
    private disposed = false;

    public constructor(private readonly report: (error: unknown) => void, name = 'Followers') {
        this.group.name = name;
    }

    public get count(): number { return this.pets.size; }

    /**
     * The pets that should follow now, in formation order. New ones appear beside `around` (the owner: never far away
     * popping in); gone ones are removed.
     */
    public sync(pets: readonly Pet[], around: THREE.Vector3): void {
        this.wanted = pets.map(p => p.id);
        for (const [id, pet] of this.pets) {
            if (this.wanted.includes(id)) continue;
            this.group.remove(pet.view.root);
            pet.view.mixer.stopAllAction();
            this.pets.delete(id);
        }
        pets.forEach((p, slot) => {
            const existing = this.pets.get(p.id);
            if (existing) { existing.slot = slot; return; }
            if (this.loading.has(p.id)) return;
            this.loading.add(p.id);
            createAnimal(p.species, p.look, p.size, p.variant).then(view => {
                this.loading.delete(p.id);
                if (this.disposed || !this.wanted.includes(p.id)) return;
                view.root.scale.setScalar(FOLLOW.scale);
                view.root.position.copy(around).add(new THREE.Vector3((Math.random() - 0.5) * 1.5, 0, (Math.random() - 0.5) * 1.5));
                this.group.add(view.root);
                this.pets.set(p.id, { id: p.id, view, slot: this.wanted.indexOf(p.id), clip: 'idle', hop: Math.random() * Math.PI });
            }).catch(error => { this.loading.delete(p.id); this.report(error); });
        });
    }

    /** Each frame: every pet towards its spot behind the owner (`at`, facing `heading`), animated. */
    public update(delta: number, at: THREE.Vector3, heading: number): void {
        forward.set(Math.sin(heading), 0, Math.cos(heading));
        right.set(Math.cos(heading), 0, -Math.sin(heading));
        for (const pet of this.pets.values()) {
            const [side, back] = FOLLOW.formation[pet.slot % FOLLOW.formation.length];
            spot.copy(at).addScaledVector(right, side).addScaledVector(forward, -back).setY(at.y);
            const root = pet.view.root;
            step.copy(spot).sub(root.position).setY(0);
            const distance = step.length();
            // (Far behind (a teleport, a respawn): straight there.)
            if (distance > FOLLOW.snap) { root.position.copy(spot); continue; }
            const speed = Math.min(FOLLOW.maxSpeed, distance * FOLLOW.catchUp);
            const moving = distance > 0.15;
            if (moving) {
                root.position.addScaledVector(step.normalize(), Math.min(distance, speed * delta));
                const target = Math.atan2(step.x, step.z);
                const turn = Math.atan2(Math.sin(target - root.rotation.y), Math.cos(target - root.rotation.y));
                root.rotation.y += turn * Math.min(1, delta * 10);
            } else {
                // (Arrived: face the way the owner looks.)
                const turn = Math.atan2(Math.sin(heading - root.rotation.y), Math.cos(heading - root.rotation.y));
                root.rotation.y += turn * Math.min(1, delta * 4);
            }
            // (A little hop while it trots.)
            pet.hop += delta * (moving ? 12 : 0);
            root.position.y = at.y + (moving ? Math.abs(Math.sin(pet.hop)) * FOLLOW.hop : 0);
            const clip = speed > 3 ? 'run' : moving ? 'walk' : 'idle';
            if (clip !== pet.clip) { pet.clip = clip; pet.view.play(clip); }
            pet.view.mixer.update(delta);
        }
    }

    public dispose(): void {
        this.disposed = true;
        for (const pet of this.pets.values()) pet.view.mixer.stopAllAction();
        this.pets.clear();
        this.group.removeFromParent();
    }
}
