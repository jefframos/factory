import * as THREE from 'three';

/** The humanoid bones the helpers know (a character facing +Z, its left toward +X). */
export type HumanoidBone =
    | 'hips' | 'spine' | 'chest' | 'neck' | 'head' | 'headTop'
    | 'upperArmL' | 'lowerArmL' | 'handL' | 'upperArmR' | 'lowerArmR' | 'handR'
    | 'upperLegL' | 'lowerLegL' | 'footL' | 'upperLegR' | 'lowerLegR' | 'footR';

/**
 * The names each bone goes by, simplified (lower case, letters and digits only, no "prefix:"), most
 * likely first: Mixamo's (mixamorig:LeftForeArm), then the usual _L / .L / Left variants.
 */
const NAMES: Record<HumanoidBone, string[]> = {
    hips: ['hips', 'pelvis', 'hip'],
    spine: ['spine', 'spine01', 'spinelower'],
    chest: ['spine2', 'spine1', 'chest', 'upperchest', 'spine02', 'spine03'],
    neck: ['neck', 'neck01'],
    head: ['head'],
    headTop: ['headtopend', 'headtop', 'headend'],
    upperArmL: ['leftarm', 'upperarml', 'lupperarm', 'leftupperarm', 'arml', 'upperarmleft'],
    lowerArmL: ['leftforearm', 'forearml', 'lowerarml', 'lforearm', 'leftlowerarm', 'forearmleft'],
    handL: ['lefthand', 'handl', 'lhand', 'handleft'],
    upperArmR: ['rightarm', 'upperarmr', 'rupperarm', 'rightupperarm', 'armr', 'upperarmright'],
    lowerArmR: ['rightforearm', 'forearmr', 'lowerarmr', 'rforearm', 'rightlowerarm', 'forearmright'],
    handR: ['righthand', 'handr', 'rhand', 'handright'],
    upperLegL: ['leftupleg', 'upperlegl', 'thighl', 'leftupperleg', 'lthigh', 'leftthigh'],
    lowerLegL: ['leftleg', 'lowerlegl', 'calfl', 'shinl', 'leftlowerleg', 'lcalf', 'leftshin'],
    footL: ['leftfoot', 'footl', 'lfoot', 'footleft'],
    upperLegR: ['rightupleg', 'upperlegr', 'thighr', 'rightupperleg', 'rthigh', 'rightthigh'],
    lowerLegR: ['rightleg', 'lowerlegr', 'calfr', 'shinr', 'rightlowerleg', 'rcalf', 'rightshin'],
    footR: ['rightfoot', 'footr', 'rfoot', 'footright'],
};

/** A node's name simplified for matching: no "prefix:" (mixamorig:), lower case, letters and digits only. */
function simplify(name: string): string {
    return name.replace(/^.*:/, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * A humanoid model's bones, by what they are: each node named as one of the known bones (Mixamo's
 * names and the usual variants - see NAMES), the most likely name winning. Any node counts (a GLB
 * with no skin has its bones as plain nodes). Missing bones are left out.
 */
export function findHumanoidBones(model: THREE.Object3D): Partial<Record<HumanoidBone, THREE.Object3D>> {
    const byName = new Map<string, THREE.Object3D>();

    model.traverse((object) => {
        const name = simplify(object.name);

        if (name && !byName.has(name)) {
            byName.set(name, object);
        }
    });

    const found: Partial<Record<HumanoidBone, THREE.Object3D>> = {};

    for (const [bone, names] of Object.entries(NAMES) as [HumanoidBone, string[]][]) {
        const node = names.map((name) => byName.get(name)).find(Boolean);

        if (node) {
            found[bone] = node;
        }
    }

    return found;
}
