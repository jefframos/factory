// Sky.ts: a blue sky with soft cartoon clouds drifting over it, all drawn by one dome's shader (no texture to fetch):
// the zenith's blue easing to the fog's haze at the horizon (so the far ground melts into it), clouds from layered
// noise on a high flat layer (thinning to the horizon), lit on top and shaded underneath, a soft glow round the sun.
// Loaded after the first frame (index.ts imports it lazily); the scene's flat colour stands in till then.

import * as THREE from 'three';

export const SKY = {
    zenith: '#3d9df5', horizon: '#cdeaff',
    /** How much of the sky is cloud (0..1) and how soft their edges are. */
    cover: 0.46, softness: 0.12,
    /** Cloud size (bigger: smaller clouds) and drift (per second, in the layer's units). */
    scale: 1.6, wind: [0.012, 0.004] as [number, number],
    /** Towards the sun (the scene's light comes from it). */
    sun: [0.45, 0.75, -0.25] as [number, number, number],
    radius: 300,
};

const vertexShader = /* glsl */`
    varying vec3 vDirection;
    void main() {
        vDirection = position;
        vec4 world = modelMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * world;
        gl_Position.z = gl_Position.w; // (always at the back)
    }
`;

const fragmentShader = /* glsl */`
    uniform vec3 uZenith;
    uniform vec3 uHorizon;
    uniform vec3 uSun;
    uniform float uTime;
    uniform float uCover;
    uniform float uSoftness;
    uniform float uScale;
    uniform vec2 uWind;
    varying vec3 vDirection;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
    }
    float fbm(vec2 p) {
        float sum = 0.0, amp = 0.5;
        for (int i = 0; i < 5; i++) { sum += amp * noise(p); p = p * 2.03 + vec2(1.7, 9.2); amp *= 0.5; }
        return sum;
    }

    void main() {
        vec3 dir = normalize(vDirection);
        float up = max(dir.y, 0.0);
        vec3 sky = mix(uHorizon, uZenith, pow(smoothstep(0.0, 0.65, up), 0.8));
        // (A soft glow round the sun.)
        float sun = max(dot(dir, normalize(uSun)), 0.0);
        sky += vec3(1.0, 0.95, 0.8) * (pow(sun, 64.0) * 0.6 + pow(sun, 6.0) * 0.12);
        // (Clouds on a flat layer overhead: the view ray's crossing, so they shrink and crowd towards the horizon.)
        if (dir.y > 0.0) {
            vec2 layer = dir.xz / (dir.y + 0.12) * uScale + uWind * uTime;
            float shape = fbm(layer);
            float edge = 1.0 - uCover;
            float cloud = smoothstep(edge, edge + uSoftness, shape);
            // (Lit from above: a sample a step towards the sun, thicker there means shade underneath.)
            float toward = fbm(layer + normalize(uSun.xz + 0.0001) * 0.08);
            float shade = clamp((toward - shape) * 4.0 + 0.6, 0.0, 1.0);
            vec3 colour = mix(vec3(0.80, 0.86, 0.95), vec3(1.0), shade);
            float fade = smoothstep(0.02, 0.22, dir.y);
            sky = mix(sky, colour, cloud * fade * 0.95);
        }
        gl_FragColor = vec4(sky, 1.0);
        #include <colorspace_fragment>
    }
`;

export class Sky {
    public readonly mesh: THREE.Mesh;
    private readonly material: THREE.ShaderMaterial;

    public constructor() {
        this.material = new THREE.ShaderMaterial({
            vertexShader, fragmentShader, side: THREE.BackSide, depthWrite: false, fog: false,
            uniforms: {
                uZenith: { value: new THREE.Color(SKY.zenith) },
                uHorizon: { value: new THREE.Color(SKY.horizon) },
                uSun: { value: new THREE.Vector3(...SKY.sun) },
                uTime: { value: 0 },
                uCover: { value: SKY.cover },
                uSoftness: { value: SKY.softness },
                uScale: { value: SKY.scale },
                uWind: { value: new THREE.Vector2(...SKY.wind) },
            },
        });
        this.mesh = new THREE.Mesh(new THREE.SphereGeometry(SKY.radius, 32, 16), this.material);
        this.mesh.name = 'sky';
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = -1000;
    }

    /** Each frame: centred on the camera (never reached), the clouds drifting. */
    public update(delta: number, camera: THREE.Camera): void {
        this.mesh.position.copy(camera.position);
        this.material.uniforms.uTime.value += delta;
    }

    public dispose(): void {
        this.mesh.geometry.dispose();
        this.material.dispose();
    }
}
