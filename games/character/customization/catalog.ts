import type { CharacterLook, CharacterPack } from '../packs/types';
import { HAIR_PRESETS } from './hair-presets';
import { bodyDefaults } from '../packs/block/defaults';

export interface CosmeticVariation {
    label: string;
    color: string;
    look: CharacterLook;
}

export type Section = 'body' | 'hair' | 'face' | 'skin' | 'top' | 'pants' | 'shoes' | 'hats' | 'accessories' | 'aura';
export type AuraId = 'none' | 'sunset-trail' | 'ocean-trail' | 'sparkles' | 'embers';
export interface Cosmetic {
    id: string;
    label: string;
    section: Section;
    look: CharacterLook;
    aura?: AuraId;
    free: boolean;
    price?: number;
    rewarded?: boolean;
    color?: string;
    icon?: string;
    thumbnail?: string;
    pattern?: string;
    variations?: readonly CosmeticVariation[];
    hidden?: boolean;
}
export const SECTIONS: readonly Section[] = ['body', 'hair', 'face', 'skin', 'top', 'pants', 'shoes', 'hats', 'accessories', 'aura'];
export const LABELS: Record<Section, string> = {
    body: 'Body', hair: 'Hair', face: 'Faces', skin: 'Skin', top: 'Top', pants: 'Pants', shoes: 'Shoes', hats: 'Hats', accessories: 'Accessories', aura: 'Aura',
};
export const SECTION_ICONS: Partial<Record<Section, string>> = {
    top: 'Wardrobe_Shirt_Base', pants: 'Wardrobe_Trousers_Base', hats: 'Wardrobe_Hat_Base',
};
const PALETTE = ['#eef1ed', '#263044', '#36a3bd', '#e86d73', '#9c78ce', '#e6bb55', '#497c55', '#33466b'];
const SKIN = ['#eab084', '#f4d2b6', '#d5966c', '#ac704c', '#77472e', '#4c3025',
    '#af75ef', '#7250ce', '#71bfff', '#3482df', '#70dd95', '#21aa88', '#ff92c4', '#ed6592', '#ffd34e', '#ff9854'];
const SKIN_NAMES = ['Warm', 'Peach', 'Golden', 'Caramel', 'Cocoa', 'Deep',
    'Lavender', 'Violet', 'Sky Blue', 'Ocean Blue', 'Alien Green', 'Emerald', 'Bubblegum', 'Rose', 'Sunshine', 'Tangerine'];
const HAIR_COLORS = ['#593825', '#201d22', '#b87538', '#ead092', '#e9e9ef', '#db759e'];

export function defaults(pack: CharacterPack): CharacterLook {
    return Object.fromEntries(pack.fields.map((field) => [field.id, field.default]));
}

/** Only metadata and URLs are imported here; thumbnails are requested by the visible section. */
export function catalogFor(pack: CharacterPack): Cosmetic[] {
    const items: Cosmetic[] = [];
    const add = (section: Section, key: string, value: string, label: string, index: number, extra: Partial<Cosmetic> = {}) => {
        items.push({
            id: `${pack.id}:${key}:${value}`, label, section, look: { [key]: value },
            free: index < 2, price: index < 2 ? undefined : 100 + index * 25, rewarded: index >= 2, ...extra,
        });
    };
    const field = (key: string) => pack.fields.find((entry) => entry.id === key);
    if (field('body')) {
        for (const [i, option] of field('body')!.options!.entries()) add('body', 'body', option.value, option.label, i, { thumbnail: `block/body/${option.value}` });
    }
    if (pack.id === 'block') {
        HAIR_PRESETS.forEach((preset, i) => add('hair', 'hairPreset', preset.id, preset.label, i, {
            look: { hair: preset.front, hairBack: preset.back, hairScale: String(preset.scale) }, thumbnail: `block/hair/${preset.id}`,
            free: ['none', 'messy', 'quick-crop', 'pony'].includes(preset.id),
        }));
        [field('hairColor')!.default, '#382335', ...HAIR_COLORS].filter((color, i, all) => all.indexOf(color) === i)
            .forEach((color, i) => add('hair', 'hairColor', color, `Hair color ${i + 1}`, i, { color, free: true, price: undefined, rewarded: false }));
    } else if (field('hair') && !field('hair')!.options) {
        HAIR_COLORS.forEach((color, i) => add('hair', 'hair', color, `Hair color ${i + 1}`, i, { color, free: true, price: undefined, rewarded: false }));
    }
    for (const section of ['skin', 'top', 'pants', 'shoes'] as const) {
        const key = section === 'skin' ? (field('skin') ? 'skin' : 'color')
            : section === 'top' ? (field('shirt') ? 'shirt' : 'top')
            : section === 'pants' ? (field('pants') ? 'pants' : 'bottom') : 'shoes';
        const source = field(key);
        if (!source) continue;
        const colors = [source.default, ...(section === 'skin' ? SKIN : PALETTE)].filter((value, i, all) => all.indexOf(value) === i);
        colors.forEach((color, i) => add(section, key, color, section === 'skin' && SKIN.includes(color)
            ? SKIN_NAMES[SKIN.indexOf(color)] : `${LABELS[section]} ${i + 1}`, i, {
            color, icon: SECTION_ICONS[section], free: section === 'skin' || i < 2,
            price: section === 'skin' || i < 2 ? undefined : 100 + i * 25, rewarded: section !== 'skin' && i >= 2,
            hidden: ((section === 'top' || section === 'pants') && !!field(section === 'top' ? 'topPattern' : 'pantsPattern'))
                || (section === 'shoes' && !!field('shoePattern')),
            thumbnail: section === 'shoes' ? `${pack.id}/shoes/color-${i}` : undefined,
        }));
    }
    if (field('shoePattern')) {
        const designs = [
            ['cloud', 'Cloud Runners', '#eef1ed', '#16bfc9', 'runner'],
            ['court', 'Court Club', '#263044', '#ffb52e', 'court'],
            ['electric', 'Volt Dash', '#713cdb', '#b5ff3b', 'bolt'],
            ['skate', 'Checker Kicks', '#f3eddf', '#263044', 'checks'],
            ['candy', 'Candy Confetti', '#ff80bf', '#6739cc', 'speckle'],
            ['flame', 'Sunset Sprint', '#ff673b', '#ffe056', 'runner'],
            ['ice', 'Ice Court', '#69d6f1', '#ffffff', 'court'],
            ['midnight', 'Midnight Neon', '#252b42', '#fe4b92', 'bolt'],
            ['citrus', 'Citrus Court', '#f7d83b', '#7745d2', 'court'],
            ['berry', 'Berry Runners', '#b9338e', '#86f7e5', 'runner'],
            ['pixel', 'Pixel Skate', '#2958cd', '#f8f2d9', 'checks'],
            ['galaxy', 'Galaxy Confetti', '#29294e', '#a180ff', 'speckle'],
            ['cherry', 'Cherry Court', '#d73758', '#fff1df', 'court'],
            ['toxic', 'Toxic Dash', '#85d83b', '#32233e', 'bolt'],
            ['peach', 'Peach Pop', '#ffb290', '#ff4c94', 'speckle'],
        ];
        designs.forEach(([id, label, color, accent, pattern], i) => {
            const look = { shoes: color, shoeAccent: accent, shoePattern: pattern };
            add('shoes', 'shoeDesign', id, label, i, {
                look, color, pattern, thumbnail: `${pack.id}/shoes/${id}`,
                variations: [
                    { label: 'Original', color, look },
                    { label: 'Neon', color: '#b5ff3b', look: { shoes: '#252b42', shoeAccent: '#b5ff3b', shoePattern: pattern } },
                    { label: 'Ocean', color: '#18aee8', look: { shoes: '#18aee8', shoeAccent: '#ffffff', shoePattern: pattern } },
                    { label: 'Mono', color: '#eef1ed', look: { shoes: '#eef1ed', shoeAccent: '#263044', shoePattern: pattern } },
                ],
            });
        });
    }
    field('expression')?.options?.forEach((option, i) => add('face', 'expression', option.value, option.label, i, {
        thumbnail: `${pack.id}/face/${option.value}`,
        free: i < 2 || option.value === 'face-smile-1' || option.value === 'face-cutie-1',
    }));
    for (const [section, key] of [['top', 'topPattern'], ['pants', 'pantsPattern']] as const) {
        field(key)?.options?.forEach((option, i) => add(section, key, option.value, `${option.label} pattern`, i, {
            icon: SECTION_ICONS[section], pattern: option.value, color: section === 'top' ? '#36a3bd' : '#33466b',
            hidden: true,
        }));
    }
    for (const section of ['top', 'pants'] as const) {
        const patternKey = section === 'top' ? 'topPattern' : 'pantsPattern';
        if (!field(patternKey)) continue;
        const colorKey = section === 'top' ? (field('shirt') ? 'shirt' : 'top') : (field('pants') ? 'pants' : 'bottom');
        const designs = section === 'top' ? [
            ['electric', 'Electric Tee', '#3478f6', 'bolt'],
            ['superstar', 'Superstar', '#ff5189', 'stars'],
            ['racer', 'Racer Tee', '#ff6538', 'sport'],
            ['mint', 'Mint Club', '#16c9a0', 'sport'],
            ['sunshine', 'Sunshine Tee', '#ffbb26', 'stripes'],
            ['berry', 'Berry Pop', '#a34df4', 'dots'],
            ['arcade', 'Arcade Check', '#ea387f', 'checks'],
            ['wave', 'Ocean Wave', '#18aee8', 'diagonal'],
            ['comet', 'Comet Club', '#232b50', 'stars'],
            ['toxic', 'Toxic Bolt', '#8cdb39', 'bolt'],
            ['cherry', 'Cherry Check', '#ef3b53', 'checks'],
            ['peach', 'Peach Party', '#ffac79', 'dots'],
            ['cosmic', 'Cosmic Racer', '#7541dc', 'sport'],
            ['lemon', 'Lemon Flash', '#f4c92f', 'bolt'],
            ['night', 'Night Lines', '#30364d', 'stripes'],
        ] : [
            ['midnight', 'Midnight Joggers', '#233254', 'solid'],
            ['violet', 'Violet Joggers', '#493b86', 'solid'],
            ['racer', 'Track Club', '#234c77', 'stripes'],
            ['arcade', 'Arcade Pants', '#963bd2', 'checks'],
            ['sunset', 'Sunset Chinos', '#ed693f', 'solid'],
            ['mint', 'Mint Joggers', '#149e87', 'solid'],
            ['electric', 'Electric Lines', '#3478f6', 'diagonal'],
            ['cherry', 'Cherry Track', '#c93662', 'stripes'],
            ['cosmic', 'Cosmic Check', '#443478', 'checks'],
            ['citrus', 'Citrus Joggers', '#d6a52a', 'solid'],
            ['sky', 'Sky Track', '#38b8d5', 'stripes'],
            ['bubblegum', 'Bubblegum Dots', '#e457a4', 'dots'],
            ['forest', 'Forest Check', '#258368', 'checks'],
            ['slate', 'Slate Dash', '#52677f', 'diagonal'],
            ['peach', 'Peach Joggers', '#e79b74', 'solid'],
        ];
        designs.forEach(([id, label, color, pattern], i) => {
            const look = { [colorKey]: color, [patternKey]: pattern };
            const variations = [
                { label: 'Original', color, look },
                { label: 'Remix', color: section === 'top' ? '#ff5189' : '#493b86',
                    look: { [colorKey]: section === 'top' ? '#ff5189' : '#493b86', [patternKey]: pattern } },
                { label: 'Ocean', color: '#18aee8', look: { [colorKey]: '#18aee8', [patternKey]: pattern } },
                { label: 'Plain', color, look: { [colorKey]: color, [patternKey]: 'solid' } },
            ];
            add(section, `${section}Design`, id, label, i, {
                look, color, pattern, variations, thumbnail: `${pack.id}/${section}/${id}`,
            });
        });
    }
    if (pack.id === 'block') {
        for (const body of ['boy', 'girl']) {
            const look = bodyDefaults(body);
            for (const key of ['shirt', 'pants', 'topPattern', 'hair', 'hairBack', 'hairColor']) {
                if (!items.some((item) => item.free && item.look[key] === look[key])) {
                    add('body', `starter-${key}`, look[key], `${body} starter`, 0, { look: { [key]: look[key] }, hidden: true });
                }
            }
        }
    }
    for (const key of ['outfit', 'hat', 'glasses', 'watch', 'face']) {
        const source = field(key);
        source?.options?.forEach((option, i) => add(key === 'outfit' ? 'top' : key === 'face' ? 'face' : key === 'hat' ? 'hats' : 'accessories', key, option.value, option.label, i, {
            free: option.value === source.default || i === 0,
            thumbnail: `${pack.id}/${key}/${option.value}`,
            icon: key === 'hat' ? 'Wardrobe_Hat_Base' : undefined,
        }));
    }
    const auras: { id: AuraId; label: string; color?: string }[] = [
        { id: 'none', label: 'No aura' }, { id: 'sunset-trail', label: 'Sunset trail', color: '#ff9862' },
        { id: 'ocean-trail', label: 'Ocean trail', color: '#61cafa' },
        { id: 'sparkles', label: 'Starlight', color: '#e9cb58' }, { id: 'embers', label: 'Embers', color: '#ff6347' },
    ];
    auras.forEach((aura, i) => items.push({
        id: `aura:${aura.id}`, section: 'aura', label: aura.label, look: {}, aura: aura.id, color: aura.color,
        free: i === 0, price: i ? i * 200 : undefined, rewarded: i > 0,
    }));
    return items;
}
