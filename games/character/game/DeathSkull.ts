// DeathSkull.ts: a death's moment: a cartoon skull (white, the black stroke the game's icons have) pops up over the
// player's head, bobs there, and fades as they're put back. It follows whatever it's given each frame (the head, also
// while a ragdoll tumbles), drawn over everything so it's never hidden.
//
//   const skull = new DeathSkull(scene);
//   skull.show(delay);                   // a death
//   skull.update(delta, headPosition);   // each frame
//   skull.hide();                        // put back

import * as THREE from 'three';

/** A death: how long before being put back (s; lava, a fall: a ragdoll's own time is its own), how long a ragdoll
 *  tumbles before the skull (s). */
export const DEATH = { wait: 1.3, ragdollSkull: 0.35 };

export const DEATH_SKULL = {
    /** Its size (m) and how far over the head (m). */
    size: 0.85,
    above: 0.55,
    /** Its pop (s), its fade out (s). */
    pop: 0.28,
    fade: 0.2,
};

/** The skull, drawn once: a round cranium and a jaw, dark eye sockets and nose, teeth; a thick black outline. */
function skullTexture(): THREE.Texture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const c = canvas.getContext('2d')!;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    const outline = () => { c.lineWidth = 14; c.strokeStyle = '#111111'; c.stroke(); };
    const skull = () => {
        c.beginPath();
        c.arc(128, 108, 84, Math.PI * 0.82, Math.PI * 2.18);
        // (The jaw: in under the cheeks, a rounded bottom.)
        c.lineTo(178, 168);
        c.lineTo(178, 206);
        c.quadraticCurveTo(178, 222, 162, 222);
        c.lineTo(94, 222);
        c.quadraticCurveTo(78, 222, 78, 206);
        c.lineTo(78, 168);
        c.closePath();
    };
    skull();
    outline();
    c.fillStyle = '#ffffff';
    c.fill();
    // (A little shade down its right side.)
    c.save();
    skull();
    c.clip();
    c.fillStyle = 'rgba(150,160,180,0.35)';
    c.beginPath();
    c.ellipse(196, 140, 50, 110, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
    // (The eye sockets and the nose.)
    c.fillStyle = '#111111';
    for (const x of [94, 162]) {
        c.beginPath();
        c.ellipse(x, 122, 26, 30, x < 128 ? 0.15 : -0.15, 0, Math.PI * 2);
        c.fill();
    }
    c.beginPath();
    c.moveTo(128, 150);
    c.lineTo(115, 174);
    c.lineTo(141, 174);
    c.closePath();
    c.fill();
    // (The teeth.)
    c.lineWidth = 7;
    c.strokeStyle = '#111111';
    for (const x of [106, 128, 150]) {
        c.beginPath();
        c.moveTo(x, 192);
        c.lineTo(x, 222);
        c.stroke();
    }
    // (Its eyes' glints.)
    c.fillStyle = '#ffffff';
    for (const x of [86, 154]) {
        c.beginPath();
        c.arc(x, 112, 6, 0, Math.PI * 2);
        c.fill();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

/** 0 → 1 overshooting a little, then settling (the pop). */
function backOut(t: number): number {
    const s = 2.2;
    const u = t - 1;
    return 1 + (s + 1) * u * u * u + s * u * u;
}

export class DeathSkull {
    private readonly sprite: THREE.Sprite;
    /** Since it showed (s; below 0: still waiting to); since it started hiding (s; -1: showing). */
    private time = 0;
    private hiding = -1;
    private shown = false;
    private readonly base = new THREE.Vector3();

    public constructor(scene: THREE.Scene) {
        this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: skullTexture(), transparent: true, depthTest: false, depthWrite: false, fog: false }));
        this.sprite.renderOrder = 10;
        this.sprite.visible = false;
        scene.add(this.sprite);
    }

    public get showing(): boolean { return this.shown; }

    /** A death: it pops up after `delay` (s). */
    public show(delay = 0): void {
        this.time = -delay;
        this.hiding = -1;
        this.shown = true;
    }

    /** Put back: it fades. */
    public hide(): void {
        if (this.shown && this.hiding < 0) this.hiding = 0;
    }

    /** Each frame: over `head` (none: where it was). */
    public update(delta: number, head?: THREE.Vector3): void {
        if (!this.shown) return;
        this.time += delta;
        if (this.hiding >= 0) this.hiding += delta;
        const { size, above, pop, fade } = DEATH_SKULL;
        if (this.hiding >= fade) { this.shown = false; this.sprite.visible = false; return; }
        if (this.time < 0) { this.sprite.visible = false; return; }
        this.sprite.visible = true;
        const grow = backOut(Math.min(1, this.time / pop));
        const out = this.hiding < 0 ? 1 : 1 - this.hiding / fade;
        this.sprite.scale.setScalar(size * Math.max(0.01, grow) * (0.7 + 0.3 * out));
        this.sprite.material.opacity = out;
        // (A wobble that settles, a slow bob.)
        this.sprite.material.rotation = Math.sin(this.time * 9) * 0.22 * Math.exp(-this.time * 2.5);
        if (head) this.base.copy(head);
        this.sprite.position.copy(this.base);
        this.sprite.position.y += above + Math.min(1, this.time / pop) * 0.12 + Math.sin(this.time * 3) * 0.04;
    }

    public dispose(): void {
        this.sprite.removeFromParent();
        this.sprite.material.map?.dispose();
        this.sprite.material.dispose();
    }
}
