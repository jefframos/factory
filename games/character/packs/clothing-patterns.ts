import * as THREE from 'three';
import type { CharacterLook } from './types';

export const CLOTHING_PATTERNS = [
    { value: 'solid', label: 'Solid' },
    { value: 'stripes', label: 'Stripes' },
    { value: 'checks', label: 'Checks' },
    { value: 'dots', label: 'Dots' },
    { value: 'diagonal', label: 'Diagonal' },
    { value: 'bolt', label: 'Lightning' },
    { value: 'stars', label: 'Star' },
    { value: 'sport', label: 'Sport' },
] as const;

export const SHOE_PATTERNS = [
    { value: 'solid', label: 'Plain' },
    { value: 'runner', label: 'Velocity panels' },
    { value: 'court', label: 'Court chevrons' },
    { value: 'checks', label: 'Checker skate' },
    { value: 'bolt', label: 'Electric zigzag' },
    { value: 'speckle', label: 'Confetti' },
] as const;

const patternId = (name: string) => {
    const index = CLOTHING_PATTERNS.findIndex((entry) => entry.value === name);
    if (index < 0) throw new Error(`Unknown clothing pattern: ${name}`);
    return index;
};

/** Rest-space projection follows the skinned mesh and does not require authored UVs. */
export function applyClothingPatterns(model: THREE.Object3D, look: Readonly<CharacterLook>): void {
    const top = patternId(look.topPattern ?? 'solid');
    const pants = patternId(look.pantsPattern ?? 'solid');
    const shoes = SHOE_PATTERNS.findIndex((entry) => entry.value === (look.shoePattern ?? 'solid'));
    if (shoes < 0) throw new Error(`Unknown sneaker design: ${look.shoePattern}`);
    if (!top && !pants && !shoes) return;
    const bounds = new THREE.Box3();
    model.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.computeBoundingBox();
        if (object.geometry.boundingBox) bounds.union(object.geometry.boundingBox);
    });
    const scale = 1.8 / Math.max(0.01, bounds.getSize(new THREE.Vector3()).y);
    model.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const materials = [object.material].flat();
        const authoredMask = object.geometry.getAttribute('clothingRegion');
        if (!authoredMask) {
            const name = materials[0]?.name;
            const region = name === 'shirt' ? 2 : name === 'pants' ? 3 : name === 'shoes' ? 4 : name === 'sole' ? 6 : 0;
            if (!region) return;
            object.geometry.setAttribute('clothingRegion', new THREE.Float32BufferAttribute(
                new Float32Array(object.geometry.getAttribute('position').count).fill(region), 1,
            ));
        }
        for (const material of materials) {
            if (!(material instanceof THREE.MeshStandardMaterial)) continue;
            material.onBeforeCompile = (shader) => {
                shader.uniforms.clothingPatterns = { value: new THREE.Vector3(top, pants, shoes) };
                shader.uniforms.clothingScale = { value: scale };
                shader.uniforms.shoeAccent = { value: new THREE.Color(look.shoeAccent ?? '#16bfc9') };
                shader.vertexShader = `
                    attribute float clothingRegion;
                    varying float vClothingRegion;
                    varying vec3 vClothingPosition;
                    uniform float clothingScale;
                ` + shader.vertexShader;
                shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
                    #include <begin_vertex>
                    vClothingPosition = position * clothingScale;
                    vClothingRegion = clothingRegion;
                `);
                shader.fragmentShader = `
                    uniform vec3 clothingPatterns;
                    uniform vec3 shoeAccent;
                    varying float vClothingRegion;
                    varying vec3 vClothingPosition;
                    float shoeMark(float kind, vec3 point) {
                        vec2 side = vec2(point.z, point.y);
                        if (kind < 1.5) {
                            float panel = abs(side.y - side.x * 0.45 - 0.065);
                            return 1.0 - smoothstep(0.022, 0.027, panel);
                        }
                        if (kind < 2.5) {
                            float chevron = abs(side.x + abs(side.y - 0.12) * 1.1 - 0.08);
                            return 1.0 - smoothstep(0.017, 0.022, chevron);
                        }
                        if (kind < 3.5) return step(0.0, sin(side.x * 160.0) * sin(side.y * 160.0));
                        if (kind < 4.5) {
                            float zigzag = abs(side.y - 0.12 + (abs(fract(side.x * 8.0) - 0.5) - 0.25) * 0.16);
                            return 1.0 - smoothstep(0.015, 0.02, zigzag);
                        }
                        return 1.0 - smoothstep(0.16, 0.23, length(fract(side * 65.0) - 0.5));
                    }
                    float clothingMark(float kind, vec3 point) {
                        vec2 p = vec2(point.x + point.z * 0.6, point.y) * 13.0;
                        if (kind < 0.5) return 0.0;
                        if (kind < 1.5) {
                            float wave = sin(p.y * 6.283185);
                            return smoothstep(-fwidth(wave), fwidth(wave), wave);
                        }
                        if (kind < 2.5) {
                            float wave = sin(p.x * 6.283185) * sin(p.y * 6.283185);
                            return smoothstep(-fwidth(wave), fwidth(wave), wave);
                        }
                        if (kind < 3.5) {
                            float distanceToDot = length(fract(p) - 0.5);
                            return 1.0 - smoothstep(0.23 - fwidth(distanceToDot), 0.23 + fwidth(distanceToDot), distanceToDot);
                        }
                        if (kind < 4.5) {
                            float wave = sin((p.x + p.y) * 6.283185);
                            return smoothstep(-fwidth(wave), fwidth(wave), wave);
                        }
                        vec2 badge = vec2(point.x, point.y - 1.17);
                        float front = smoothstep(0.08, 0.12, point.z);
                        if (kind < 5.5) {
                            vec2 q = badge / vec2(0.09, 0.15);
                            float center = q.y > 0.0 ? 0.25 : -0.25;
                            float bolt = max(abs(q.x + q.y * 0.48 - center) - 0.36, abs(q.y) - 1.0);
                            return (1.0 - smoothstep(-0.035, 0.035, bolt)) * front;
                        }
                        if (kind < 6.5) {
                            float angle = atan(badge.x, badge.y);
                            float radius = mix(0.055, 0.12, pow(0.5 + 0.5 * cos(angle * 5.0), 2.0));
                            return (1.0 - smoothstep(radius - 0.003, radius + 0.003, length(badge))) * front;
                        }
                        return (1.0 - smoothstep(0.022, 0.026, abs(abs(point.y - 1.2) - 0.055)));
                    }
                ` + shader.fragmentShader;
                shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
                    #include <color_fragment>
                    float region = floor(vClothingRegion + 0.5);
                    if (region == 2.0 || region == 3.0) {
                        float kind = region == 2.0 ? clothingPatterns.x : clothingPatterns.y;
                        float mark = clothingMark(kind, vClothingPosition);
                        vec3 accent = kind > 4.5 && kind < 6.5
                            ? vec3(1.0, 0.76, 0.12) : mix(diffuseColor.rgb, vec3(1.0), 0.85);
                        diffuseColor.rgb = mix(diffuseColor.rgb, accent, mark);
                    }
                    if ((region == 4.0 || region == 6.0) && clothingPatterns.z > 0.5) {
                        vec3 p = vClothingPosition;
                        if (region == 6.0) {
                            float tread = step(0.55, fract(p.z * 65.0)) * (1.0 - smoothstep(0.025, 0.035, p.y));
                            diffuseColor.rgb = mix(vec3(0.88, 0.9, 0.92), shoeAccent * 0.28, tread);
                        } else {
                            float mark = shoeMark(clothingPatterns.z, p);
                            diffuseColor.rgb = mix(diffuseColor.rgb, shoeAccent, mark);
                            float toe = smoothstep(0.19, 0.23, p.z);
                            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.55, toe);
                            float sole = 1.0 - smoothstep(0.05, 0.065, p.y);
                            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.95), sole);
                        }
                    }
                `);
            };
            material.customProgramCacheKey = () => `clothing-patterns-v3:${top}:${pants}:${shoes}`;
            material.needsUpdate = true;
        }
    });
}
