import type { CharacterLook } from '../types';

export function bodyDefaults(body: string): CharacterLook {
    return body === 'girl'
        ? { body: 'girl', hair: 'HairFront_QuicklyHair', hairBack: 'HairBack_PonyTailLong', hairColor: '#382335', shirt: '#ff5189', pants: '#493b86', topPattern: 'stars', pantsPattern: 'solid' }
        : { body: 'boy', hair: 'HairFront_QuicklyHair', hairBack: 'HairBack_Buzzed', hairColor: '#302139', shirt: '#3478f6', pants: '#233254', topPattern: 'bolt', pantsPattern: 'solid' };
}

/** Change the starter hairstyle with the body, but never replace a player's custom hair. */
export function bodyChange(look: Readonly<CharacterLook>, body: string): CharacterLook {
    const previous = bodyDefaults(look.body);
    const next = bodyDefaults(body);
    return look.hair === previous.hair && look.hairBack === previous.hairBack
        ? { body, hair: next.hair, hairBack: next.hairBack }
        : { body };
}
