// Sky.ts: the sky by height. Low down a day sky and fog; climbing, it deepens to blue, the fog thins; toward
// the top (the finish: "space") it goes dark and the stars come out.

import * as THREE from 'three';
import { SKY } from './BikeConfig';

export class Sky {
    public readonly group = new THREE.Group();
    private readonly stars: THREE.Points;
    private readonly starMaterial: THREE.PointsMaterial;
    private readonly colors = { day: new THREE.Color(SKY.day), high: new THREE.Color(SKY.high), space: new THREE.Color(SKY.space) };
    private readonly color = new THREE.Color();

    /** `top`: the climb's top (the finish's height: all space there). */
    public constructor(private readonly scene: THREE.Scene, private readonly top: number) {
        this.group.name = 'Sky';
        // (Stars: on a big sphere round the camera, drawn behind everything.)
        const points: number[] = [];
        for (let i = 0; i < 1400; i++) {
            const v = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 1.2 - 0.2, Math.random() * 2 - 1).normalize().multiplyScalar(700);
            points.push(v.x, v.y, v.z);
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
        this.starMaterial = new THREE.PointsMaterial({ color: '#ffffff', size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false });
        this.stars = new THREE.Points(geometry, this.starMaterial);
        this.stars.renderOrder = -1;
        this.group.add(this.stars);
        scene.add(this.group);
        scene.background = this.color.clone();
        scene.fog = new THREE.Fog(SKY.day, SKY.fogNear, SKY.fogFar);
    }

    /** Each frame: the sky for the camera's height. */
    public update(camera: THREE.Camera): void {
        const k = THREE.MathUtils.clamp(camera.position.y / Math.max(1, this.top), 0, 1.2);
        // (Day to deep blue over the first half, deep blue to space over the rest.)
        if (k < 0.5) this.color.copy(this.colors.day).lerp(this.colors.high, k / 0.5);
        else this.color.copy(this.colors.high).lerp(this.colors.space, Math.min(1, (k - 0.5) / 0.5));
        (this.scene.background as THREE.Color).copy(this.color);
        const fog = this.scene.fog as THREE.Fog;
        fog.color.copy(this.color);
        // (Up high the air's clear: the fog pushed far off.)
        fog.near = SKY.fogNear * (1 + k * 2);
        fog.far = SKY.fogFar * (1 + k * 1.6);
        this.starMaterial.opacity = THREE.MathUtils.clamp((k - SKY.starsFrom) / (1 - SKY.starsFrom), 0, 1);
        this.stars.position.copy(camera.position);
    }

    public dispose(): void {
        this.group.removeFromParent();
        this.stars.geometry.dispose();
        this.starMaterial.dispose();
    }
}
