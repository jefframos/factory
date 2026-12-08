// Bend.ts: the world curving down away from the camera's focus (the player; the treat and the egg while they fly), as
// mob, mow and the restaurant do: each bent material's vertices drop by strength × (distance from the origin)² in world
// space. Only vertices move, so big flat pieces are cut into small ones (bendSegments). Signs (sprites) can't take the
// shader: they're moved down by the same amount instead. Strength 0 is flat (EGGS_FX.worldBend off), no recompiling.

import * as THREE from 'three';

/** How long a piece of flat geometry gets (m). */
const SEGMENT = 2;

export const bendUniforms = {
    uBendOrigin: { value: new THREE.Vector3() },
    uBendStrength: { value: 0 },
};

const bent = new WeakSet<THREE.Material>();

/** How many pieces something `length` long needs to follow the bend. */
export const bendSegments = (length: number): number => Math.max(1, Math.ceil(length / SEGMENT));

export function updateBend(origin: THREE.Vector3, strength: number): void {
    bendUniforms.uBendOrigin.value.copy(origin);
    bendUniforms.uBendStrength.value = strength;
}

/** How far the bend drops a point at (x, z) now. */
export function bendDrop(x: number, z: number): number {
    const origin = bendUniforms.uBendOrigin.value;
    const dx = x - origin.x, dz = z - origin.z;
    return (dx * dx + dz * dz) * bendUniforms.uBendStrength.value;
}

/**
 * Bends one material (once). The bend goes in the program's cache key, or an unbent copy of the same material could
 * share a compiled program with it. Instanced meshes too (the instance's matrix first).
 */
export function applyBend(material: THREE.Material): void {
    if (bent.has(material)) return;
    bent.add(material);
    const previousKey = material.customProgramCacheKey.bind(material);
    material.customProgramCacheKey = () => `${previousKey()}|bend`;
    const previous = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
        previous(shader, renderer);
        shader.uniforms.uBendOrigin = bendUniforms.uBendOrigin;
        shader.uniforms.uBendStrength = bendUniforms.uBendStrength;
        shader.vertexShader = `uniform vec3 uBendOrigin;\nuniform float uBendStrength;\n${shader.vertexShader}`.replace('#include <project_vertex>', `
            vec4 _bendLocal = vec4(transformed, 1.0);
            #ifdef USE_INSTANCING
                _bendLocal = instanceMatrix * _bendLocal;
            #endif
            vec4 _bendWorld = modelMatrix * _bendLocal;
            float _bendX = _bendWorld.x - uBendOrigin.x;
            float _bendZ = _bendWorld.z - uBendOrigin.z;
            _bendWorld.y -= (_bendX * _bendX + _bendZ * _bendZ) * uBendStrength;
            vec4 mvPosition = viewMatrix * _bendWorld;
            gl_Position = projectionMatrix * mvPosition;
        `);
    };
    material.needsUpdate = true;
}

const where = new THREE.Vector3();
/**
 * Bends everything under `root`: new materials get the shader (cheap to call each frame: done ones are skipped), signs
 * are lowered by the drop at their place (from the height they were given).
 */
export function bendScene(root: THREE.Object3D): void {
    root.traverse(child => {
        if ((child as THREE.Sprite).isSprite) {
            const data = child.userData as { bendBaseY?: number };
            data.bendBaseY ??= child.position.y;
            child.getWorldPosition(where);
            child.position.y = data.bendBaseY - bendDrop(where.x, where.z);
            return;
        }
        const material = (child as THREE.Mesh).material;
        if (!material || (child as THREE.Points).isPoints) return;
        for (const m of Array.isArray(material) ? material : [material]) if (!(m instanceof THREE.ShaderMaterial)) applyBend(m);
    });
}
