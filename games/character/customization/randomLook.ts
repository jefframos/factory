// randomLook.ts: a random outfit from the wardrobe's catalog, for made-up people (lava's runners, eggs' other players):
// one of each part, a hat about half the time, now and then glasses or a watch.

import type { CharacterLook, CharacterPack } from '../packs/types';
import { catalogFor, defaults, type Section } from './catalog';

export function randomLook(pack: CharacterPack, random: () => number = Math.random): CharacterLook {
    const look = defaults(pack);
    const items = catalogFor(pack).filter(item => !item.id.endsWith(':none'));
    const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)];
    const wear = (section: Section) => {
        const options = items.filter(item => item.section === section);
        if (!options.length) return;
        const item = pick(options);
        Object.assign(look, item.look);
        if (item.variations?.length) Object.assign(look, pick(item.variations).look);
    };
    for (const section of ['body', 'hair', 'hairColor', 'face', 'skin', 'top', 'pants', 'shoes'] as const) wear(section);
    if (random() < 0.55) wear('hats');
    if (random() < 0.3) wear('headAccessories');
    if (random() < 0.3) wear('handAccessories');
    return look;
}
