import type { CharacterLook } from '../types';

export function bodyDefaults(body: string): CharacterLook {
    return body === 'girl'
        ? { body: 'girl', hair: 'HairFront_QuicklyHair', hairBack: 'HairBack_PonyTailLong', hairScale: '1.035',
            hairColor: '#201d22', hairColorTip: '#ff65b5', shirt: '#ff5189', pants: '#493b86', topPattern: 'stars', pantsPattern: 'solid',
            shoes: '#eef1ed', shoeAccent: '#fe4b92', shoePattern: 'runner', expression: 'face-rosy-smile' }
        : { body: 'boy', hair: 'HairFront_QuicklyHair', hairBack: 'HairBack_Buzzed', hairScale: '1.035',
            hairColor: '#201d22', hairColorTip: '#4f8dff', shirt: '#3478f6', pants: '#233254', topPattern: 'bolt', pantsPattern: 'solid',
            shoes: '#eef1ed', shoeAccent: '#16bfc9', shoePattern: 'runner', expression: 'brave' };
}

export function isStarterHair(look: Readonly<CharacterLook>): boolean {
    return ['boy', 'girl'].some((body) => {
        const starter = bodyDefaults(body);
        return look.hair === starter.hair && look.hairBack === starter.hairBack;
    });
}

/** Switch untouched starter pieces with the body; preserve independently customized pieces. */
export function bodyChange(look: Readonly<CharacterLook>, body: string): CharacterLook {
    const previous = bodyDefaults(look.body);
    const next = bodyDefaults(body);
    const changes: CharacterLook = { body };
    if (isStarterHair(look)) Object.assign(changes, { hair: next.hair, hairBack: next.hairBack });
    for (const keys of [
        ['hairColor', 'hairColorTip'], ['shirt', 'topPattern'], ['pants', 'pantsPattern'], ['shoes', 'shoeAccent', 'shoePattern'], ['expression'],
    ]) {
        if (keys.every((key) => (look[key] ?? (key === 'hairColorTip' ? look.hairColor : undefined)) === previous[key])) {
            for (const key of keys) changes[key] = next[key];
        }
    }
    return changes;
}
