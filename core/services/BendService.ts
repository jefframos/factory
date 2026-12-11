import * as THREE from 'three';

/**
 * Structural shape every world-bend flavor shares — `BendService` itself
 * (a plain radial dip) and `RunnerBendService` (a more interactive one, see
 * that file). Lets shared geometry builders take "whichever bend service
 * this scene is using" as a plain parameter instead of hardcoding an
 * import, so a scene's environment setup can hand each part the bend it
 * actually wants applied to its own materials.
 */
export interface WorldBendService {
    applyBend(material: THREE.Material): void;
    updateOrigin(position: THREE.Vector3): void;
}

/**
 * Radial world-bend: the ground (and everything else bent) curves away from
 * the player in all directions.
 *
 * Injects into #include <project_vertex> (not <begin_vertex>) so it works in
 * world-Y regardless of the object's own rotation (e.g. a floor rotated
 * -PI/2 on X, which would otherwise make a begin_vertex injection bend along
 * the wrong axis).
 *
 * Tuning: uBendStrength = world-Y drop per unit^2 of XZ distance from origin.
 *   0.001 = very subtle   0.002 = gentle horizon   0.005 = exaggerated planet
 */
export class BendService {
    public static uniforms = {
        uBendOrigin: { value: new THREE.Vector3() },
        uBendStrength: { value: 0.002 },
    };

    public static updateOrigin(position: THREE.Vector3): void {
        this.uniforms.uBendOrigin.value.copy(position);
    }

    /** Remembers the strength while switched off, so setEnabled(true) restores whatever it was tuned to. */
    private static lastStrength = BendService.uniforms.uBendStrength.value;

    /**
     * Turns the bend off (strength 0) or back on, everywhere at once: every bent material reads the same uniform, so
     * nothing is rebuilt or recompiled.
     */
    public static setEnabled(enabled: boolean): void {
        if (enabled === this.enabled) return;
        if (enabled) {
            this.uniforms.uBendStrength.value = this.lastStrength;
        } else {
            this.lastStrength = this.uniforms.uBendStrength.value;
            this.uniforms.uBendStrength.value = 0;
        }
    }

    public static get enabled(): boolean { return this.uniforms.uBendStrength.value !== 0; }

    /** Sets the strength (world-Y drop per unit^2); while switched off, the one setEnabled(true) brings back. */
    public static setStrength(strength: number): void {
        if (this.enabled) this.uniforms.uBendStrength.value = strength;
        else this.lastStrength = strength;
    }

    /**
     * How many segments a flat span of `length` world units needs to follow the bend: the bend moves vertices, so a
     * long one-segment face stays straight between its corners and sinks into the curved ground (by strength * (L/2)^2).
     */
    public static segmentsForSpan(length: number, segment = 1, max = 128): number {
        return Math.min(max, Math.max(1, Math.ceil(length / segment)));
    }

    /** applyBend() on every material under `root` (meshes, lines, points). Cheap to repeat: bent materials are skipped. */
    public static applyBendToObject(root: THREE.Object3D): void {
        root.traverse((child) => {
            const material = (child as THREE.Mesh | THREE.Line | THREE.Points).material;
            if (!material) return;
            if (Array.isArray(material)) material.forEach((each) => BendService.applyBend(each));
            else BendService.applyBend(material);
        });
    }

    /**
     * Materials bent more than once (e.g. a mesh traversal calling applyBend()
     * per submesh, when several submeshes share one material) would otherwise
     * chain onBeforeCompile twice, duplicating the uniform declaration and
     * failing to compile. This guard lets any caller call applyBend() as many
     * times as convenient on the same material with no ill effect.
     */
    private static readonly bentMaterials = new WeakSet<THREE.Material>();

    public static applyBend(material: THREE.Material): void {
        if (BendService.bentMaterials.has(material)) {
            return;
        }
        BendService.bentMaterials.add(material);

        // (three.js keys its compiled programs on this, by default the outermost onBeforeCompile's source text only:
        // tag it, so a bent and an unbent material with the same hooks below never share a program.)
        const prevKey = material.customProgramCacheKey.bind(material);
        material.customProgramCacheKey = () => `${prevKey()}|bend`;
        const prev = material.onBeforeCompile;
        material.onBeforeCompile = (shader, renderer) => {
            prev(shader, renderer);
            // (Already bent: a copy of a bent material whose hooks were carried over (e.g. CameraOcclusion's).)
            if (shader.vertexShader.includes('uniform float uBendStrength')) return;
            shader.uniforms.uBendOrigin = BendService.uniforms.uBendOrigin;
            shader.uniforms.uBendStrength = BendService.uniforms.uBendStrength;

            shader.vertexShader = `
                uniform vec3  uBendOrigin;
                uniform float uBendStrength;
            ` + shader.vertexShader;

            // Sprites (SpriteMaterial) have no <project_vertex>: they billboard round their centre, modelViewMatrix[3].
            // Bend that centre instead, so a halo sinks with the thing it sits on and still faces the camera.
            shader.vertexShader = shader.vertexShader.replace(
                `vec4 mvPosition = modelViewMatrix[ 3 ];`,
                `
                vec4 _bendCenter = modelMatrix[ 3 ];
                float _sx = _bendCenter.x - uBendOrigin.x;
                float _sz = _bendCenter.z - uBendOrigin.z;
                _bendCenter.y -= ( _sx * _sx + _sz * _sz ) * uBendStrength;
                vec4 mvPosition = viewMatrix * _bendCenter;
                `
            );

            // Working in world space (after modelMatrix) means the bend is always
            // in world-Y regardless of the object's local rotation or scale.
            shader.vertexShader = shader.vertexShader.replace(
                `#include <project_vertex>`,
                `
                vec4 _bendLocal = vec4( transformed, 1.0 );
                #ifdef USE_INSTANCING
                    _bendLocal = instanceMatrix * _bendLocal;
                #endif
                vec4 _bendWorld = modelMatrix * _bendLocal;
                float _dx = _bendWorld.x - uBendOrigin.x;
                float _dz = _bendWorld.z - uBendOrigin.z;
                _bendWorld.y -= ( _dx * _dx + _dz * _dz ) * uBendStrength;
                vec4 mvPosition = viewMatrix * _bendWorld;
                gl_Position = projectionMatrix * mvPosition;
                `
            );
        };
        material.needsUpdate = true;
    }
}
