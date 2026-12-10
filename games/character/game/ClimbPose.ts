// ClimbPose.ts: hands and feet on a ledge or a ladder, for any game on the free controller. Hanging: the hands grip the
// edge, shoulder-width, the feet braced on the wall below, both stepping (LimbStepper) as the player shimmies; pulling
// up: the hands stay planted, one foot steps onto the top, then both stand. On a ladder: hands and feet on the rungs,
// alternating. (Was the gym's own; Eggs and Lava had simpler copies.)
//
//   const climbPose = new ClimbPose(controller);
//   const pose = climbPose.update(character.metrics, delta);       // each frame, before character.update
//   character.setHold(pose ?? heldItemPose ?? { kind: 'none' });

import * as THREE from 'three';
import type { CharacterMetrics, HoldPose } from '../packs/types';
import type { FreeController, Ladder, Ledge } from './FreeController';
import { LimbStepper, stepPair } from './LimbStepper';

export class ClimbPose {
    private readonly hands = { right: new LimbStepper(0.15), left: new LimbStepper(0.15) };
    private readonly feet = { right: new LimbStepper(0.18), left: new LimbStepper(0.18) };
    private limbMode = '';

    public constructor(private readonly controller: FreeController) {}

    /** The pose while hanging, pulling up or on a ladder; undefined otherwise (the game's own hold, or none). */
    public update(metrics: CharacterMetrics, delta: number): HoldPose | undefined {
        const controller = this.controller;
        if (controller.mode !== this.limbMode) {
            this.limbMode = controller.mode;
            for (const limb of [this.hands.right, this.hands.left, this.feet.right, this.feet.left]) limb.reset();
        }
        const ledge = controller.ledge;
        if (ledge && (controller.mode === 'hang' || controller.mode === 'climb')) return this.ledgePose(metrics, ledge, delta);
        if (controller.ladder && controller.mode === 'ladder') return this.ladderPose(metrics, controller.ladder, delta);
        return undefined;
    }

    private axes(): { right: THREE.Vector3; forward: THREE.Vector3 } {
        const heading = this.controller.heading;
        return { right: new THREE.Vector3(-Math.cos(heading), 0, Math.sin(heading)), forward: new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading)) };
    }

    /** Feet against the wall below a hang, knees slightly bent. */
    private bracedFeet(metrics: CharacterMetrics): { right: THREE.Vector3; left: THREE.Vector3 } {
        const { right, forward } = this.axes();
        const base = this.controller.position.clone().addScaledVector(forward, 0.2);
        base.y += metrics.ankle + 0.1;
        return { right: base.clone().addScaledVector(right, metrics.hipWidth / 2), left: base.clone().addScaledVector(right, -metrics.hipWidth / 2) };
    }

    private ledgePose(metrics: CharacterMetrics, ledge: Ledge, delta: number): HoldPose {
        const controller = this.controller;
        const { right } = this.axes();
        const width = metrics.shoulderWidth * 0.55 + 0.05;
        const grip = ledge.point.clone().addScaledVector(ledge.normal, -0.04);
        grip.y += 0.03;
        const idealRight = grip.clone().addScaledVector(right, width);
        const idealLeft = grip.clone().addScaledVector(right, -width);
        const braced = this.bracedFeet(metrics);
        const { hands, feet } = this;
        if (controller.mode === 'hang') {
            const moving = Math.abs(controller.climbSpeed) > 0.05;
            const lead = moving ? ledge.tangent.clone().multiplyScalar(Math.sign(controller.climbSpeed) * 0.1) : new THREE.Vector3();
            const threshold = moving ? 0.14 : 0.04;
            stepPair(hands.right, hands.left, idealRight, idealLeft, threshold, lead,
                new THREE.Vector3(0, 0.07, 0).addScaledVector(ledge.normal, 0.05), delta);
            stepPair(feet.right, feet.left, braced.right, braced.left, threshold, lead.clone().multiplyScalar(0.8),
                new THREE.Vector3(0, 0.05, 0).addScaledVector(ledge.normal, 0.1), delta);
        } else {
            // Climbing up: hands stay planted, one foot steps onto the top, then both feet stand.
            if (!hands.right.placed) hands.right.place(idealRight);
            if (!hands.left.placed) hands.left.place(idealLeft);
            const p = controller.climbProgress;
            const stand = (sign: number) => controller.position.clone().addScaledVector(right, sign * metrics.hipWidth / 2).setY(controller.position.y + metrics.ankle);
            const onTop = ledge.point.clone().addScaledVector(ledge.normal, -0.15).addScaledVector(right, metrics.hipWidth / 2);
            onTop.y = ledge.point.y + metrics.ankle;
            feet.right.place(p < 0.3 ? braced.right : p < 0.75 ? onTop : stand(1));
            feet.left.place(p < 0.6 ? braced.left : stand(-1));
        }
        return { kind: 'ledge', right: hands.right.position, left: hands.left.position, rightFoot: feet.right.position, leftFoot: feet.left.position };
    }

    private ladderPose(metrics: CharacterMetrics, ladder: Ladder, delta: number): HoldPose {
        const position = this.controller.position;
        const { right } = this.axes();
        const { base, normal, rungSpacing, top } = ladder;
        const count = Math.floor((top - 0.1 - base.y) / rungSpacing);
        // Rung i sits at base + spacing * (i + 1); index `count` is the top edge, -1 the floor.
        const rungY = (index: number) => index >= count ? top : base.y + rungSpacing * (index + 1);
        const nearest = (height: number, parity: number, min: number) => {
            const index = Math.round(((height - base.y) / rungSpacing - 1 - parity) / 2) * 2 + parity;
            return THREE.MathUtils.clamp(index, min, count);
        };
        const handHeight = position.y + metrics.shoulder + 0.3;
        const hand = (parity: number, sign: number) => {
            const index = nearest(handHeight, parity, 0);
            const point = base.clone().addScaledVector(right, sign * ladder.width * 0.35);
            if (index >= count) point.addScaledVector(normal, -0.04).setY(top + 0.03);
            else point.addScaledVector(normal, 0.16).setY(rungY(index) - 0.06);
            return point;
        };
        const foot = (parity: number, sign: number) => {
            const index = nearest(position.y, parity, -1);
            return base.clone().addScaledVector(normal, 0.2).addScaledVector(right, sign * metrics.hipWidth / 2)
                .setY((index < 0 ? base.y : rungY(Math.min(index, count - 1))) + metrics.ankle);
        };
        const { hands, feet } = this;
        const away = normal.clone().multiplyScalar(0.1);
        stepPair(hands.right, hands.left, hand(0, 1), hand(1, -1), 0.05, new THREE.Vector3(), away, delta);
        stepPair(feet.right, feet.left, foot(1, 1), foot(0, -1), 0.05, new THREE.Vector3(), away.clone().setY(0.04), delta);
        return { kind: 'ladder', right: hands.right.position, left: hands.left.position, rightFoot: feet.right.position, leftFoot: feet.left.position };
    }
}
