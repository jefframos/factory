// RailPose.ts: the rider's stance grinding a rail on foot (RailGrind): turned side-on to the rail, the feet on it a
// shoulder's width apart (the leading foot the way it slides), a crouch, the arms out along the rail for balance,
// swaying a little. The limb layer (packs/HoldLayer, its 'grind' pose) does the reaching.

import * as THREE from 'three';
import type { CharacterMetrics, HoldPose } from '../packs/types';

/** The stance's look: the crouch (share of the height), the feet apart (m), the arms' reach out (share of the arm), the
 *  balance sway (m, per second). */
export const RAIL_POSE = { crouch: 0.13, feet: 0.3, reach: 0.8, sway: 0.06, swayRate: 2.3 };

/**
 * The stance for feet on the rail at `feet`, sliding `ahead` (unit): the root's turn (radians: side-on, the rail along
 * its left), how far the root drops (the crouch), and the hold pose for the hands and feet. `time`: for the sway.
 */
export function railStance(metrics: CharacterMetrics, feet: THREE.Vector3, ahead: THREE.Vector3, heading: number, time: number):
    { yaw: number; drop: number; pose: HoldPose } {
    const along = new THREE.Vector3(ahead.x, 0, ahead.z);
    if (along.lengthSq() < 1e-6) along.set(Math.sin(heading), 0, Math.cos(heading));
    along.normalize();
    // (Side-on: facing the rider's right of the way it slides. The model faces +z and its left is +x: turned so, its
    // left is along the rail, ahead.)
    const yaw = heading - Math.PI / 2;
    const facing = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const drop = metrics.height * RAIL_POSE.crouch;
    // (The feet on the rail's top, along it; the rail's own rise between them kept.)
    const half = RAIL_POSE.feet;
    const leftFoot = feet.clone().addScaledVector(along, half).setY(feet.y + ahead.y * half);
    const rightFoot = feet.clone().addScaledVector(along, -half).setY(feet.y - ahead.y * half);
    // (The arms out along the rail at shoulder height (crouched), a little in front; swaying, one up as the other's down.)
    const shoulders = feet.clone().setY(feet.y - drop + metrics.shoulder).addScaledVector(facing, 0.08);
    const reach = metrics.shoulderWidth / 2 + metrics.arm * RAIL_POSE.reach;
    const sway = Math.sin(time * RAIL_POSE.swayRate) * RAIL_POSE.sway;
    const left = shoulders.clone().addScaledVector(along, reach).setY(shoulders.y - 0.05 + sway);
    const right = shoulders.clone().addScaledVector(along, -reach).setY(shoulders.y - 0.05 - sway);
    return { yaw, drop, pose: { kind: 'grind', left, right, leftFoot, rightFoot } };
}
