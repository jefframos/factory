import type { CharacterLook, CharacterPack } from '../packs/types';
import { HAIR_PRESETS } from './hair-presets';
import { bodyDefaults } from '../packs/block/defaults';

export interface CosmeticVariation {
    label: string;
    color: string;
    look: CharacterLook;
}

export type Section = 'body' | 'hair' | 'hairColor' | 'face' | 'skin' | 'top' | 'pants' | 'shoes' | 'hats' | 'headAccessories' | 'handAccessories' | 'aura';
export const AURA_STYLES = {
    none: { label: 'No aura', colors: ['#ffffff'] },
    'sunset-trail': { label: 'Sunset trail', colors: ['#ff9862'] },
    'ocean-trail': { label: 'Ocean trail', colors: ['#61cafa'] },
    sparkles: { label: 'Starlight', colors: ['#e9cb58'] },
    embers: { label: 'Embers', colors: ['#ff6347'] },
    'rainbow-trail': { label: 'Rainbow trail', colors: ['#ff516d', '#ffbc38', '#ffee58', '#55eaa5', '#45bfff', '#a370ff'] },
    'candy-trail': { label: 'Candy swirl', colors: ['#ff65c5', '#a87dff', '#63edff'] },
    'aurora-trail': { label: 'Aurora trail', colors: ['#43ffc6', '#48a7ff', '#bf77ff'] },
    confetti: { label: 'Confetti', colors: ['#ff5189', '#ffdf46', '#53eab0', '#6fa6ff', '#bc77ff'] },
    galaxy: { label: 'Galaxy glow', colors: ['#8c68ff', '#ed7dff', '#6fddff'] },
} as const;
export type AuraId = keyof typeof AURA_STYLES;
export function isAuraId(value: unknown): value is AuraId {
    return typeof value === 'string' && Object.prototype.hasOwnProperty.call(AURA_STYLES, value);
}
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
    colors?: readonly string[];
    icon?: string;
    thumbnail?: string;
    thumbnailsByBody?: Readonly<Record<'boy' | 'girl', string>>;
    /** Presentation hint only; never restricts ownership or equipping. */
    preferredBody?: 'boy' | 'girl';
    pattern?: string;
    variations?: readonly CosmeticVariation[];
    hidden?: boolean;
}
export const SECTIONS: readonly Section[] = ['body', 'hair', 'hairColor', 'face', 'skin', 'top', 'pants', 'shoes', 'hats', 'headAccessories', 'handAccessories', 'aura'];
export const LABELS: Record<Section, string> = {
    body: 'Body', hair: 'Hair', hairColor: 'Hair color', face: 'Faces', skin: 'Skin', top: 'Top', pants: 'Pants', shoes: 'Shoes', hats: 'Hats',
    headAccessories: 'Head', handAccessories: 'Hands', aura: 'Aura',
};
export const SECTION_ICONS: Partial<Record<Section, string>> = {
    top: 'Category_Top', pants: 'Category_Pants', hats: 'Category_Hats',
    body: 'Category_Skin', hair: 'Category_Hair', hairColor: 'Category_HairColor', face: 'Category_Face', skin: 'Category_Skin',
    shoes: 'Category_Shoes', headAccessories: 'Category_HeadAccessories', handAccessories: 'Category_HandAccessories', aura: 'Category_Aura',
};
const LEGACY_FACES = new Set([
    'cat', 'clown', 'dog', 'panda', 'devil', 'custom', 'face-bandit-1',
    'cool', 'face-glasses-1', 'face-sunglasses-2', 'face-mustache-1',
]);
export function hiddenFace(value: string): boolean { return LEGACY_FACES.has(value); }
const PALETTE = ['#eef1ed', '#263044', '#36a3bd', '#e86d73', '#9c78ce', '#e6bb55', '#497c55', '#33466b'];
const SKIN = ['#eab084', '#f4d2b6', '#d5966c', '#ac704c', '#77472e', '#4c3025',
    '#af75ef', '#7250ce', '#71bfff', '#3482df', '#70dd95', '#21aa88', '#ff92c4', '#ed6592', '#ffd34e', '#ff9854'];
const SKIN_NAMES = ['Warm', 'Peach', 'Golden', 'Caramel', 'Cocoa', 'Deep',
    'Lavender', 'Violet', 'Sky Blue', 'Ocean Blue', 'Alien Green', 'Emerald', 'Bubblegum', 'Rose', 'Sunshine', 'Tangerine'];
const HAIR_COLORS = ['#593825', '#201d22', '#b87538', '#ead092', '#e9e9ef', '#db759e'];

export function defaults(pack: CharacterPack): CharacterLook {
    return Object.fromEntries(pack.fields.map((field) => [field.id, field.default]));
}

export function cosmeticThumbnail(item: Cosmetic, body?: string): string | undefined {
    return (body === 'boy' || body === 'girl' ? item.thumbnailsByBody?.[body] : undefined) ?? item.thumbnail;
}

/** Reorder only: matching styles, shared styles, then other styles. Keep starter hair first. */
export function cosmeticsForBody(items: readonly Cosmetic[], body?: string): Cosmetic[] {
    const rank = (item: Cosmetic): number => {
        if (body !== 'boy' && body !== 'girl') return 0;
        if (item.section === 'hair' && item.id === `block:hairPreset:${body === 'girl' ? 'pony' : 'quick-crop'}`) return -1;
        return item.preferredBody === body ? 0 : item.preferredBody === undefined ? 1 : 2;
    };
    return [...items].sort((a, b) => rank(a) - rank(b));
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
        const starterHair = (preset: typeof HAIR_PRESETS[number]) => preset.id === 'quick-crop' || preset.id === 'pony';
        const presets = [...HAIR_PRESETS.filter(starterHair), ...HAIR_PRESETS.filter((preset) => !starterHair(preset))];
        presets.forEach((preset) => add('hair', 'hairPreset', preset.id, preset.label, HAIR_PRESETS.indexOf(preset), {
            look: { hair: preset.front, hairBack: preset.back, hairScale: String(preset.scale) },
            thumbnail: preset.id === 'none' ? undefined : `block/hair/${preset.id}`, icon: preset.id === 'none' ? 'Category_None' : undefined,
            preferredBody: preset.preferredBody,
            thumbnailsByBody: preset.id === 'none' ? undefined : {
                boy: `block/hair/boy/${preset.id}`, girl: `block/hair/girl/${preset.id}`,
            },
            free: ['none', 'messy', 'quick-crop', 'pony'].includes(preset.id),
        }));
        [field('hairColor')!.default, '#302139', '#382335', ...HAIR_COLORS].filter((color, i, all) => all.indexOf(color) === i)
            .forEach((color, i) => add('hairColor', 'hairColor', color, `Solid ${i + 1}`, i, {
                look: { hairColor: color, hairColorTip: color }, color, free: true, price: undefined, rewarded: false,
            }));
        [
            ['dark-pink', 'Midnight pink', '#201d22', '#ff65b5'],
            ['dark-blue', 'Midnight blue', '#201d22', '#4f8dff'],
            ['dark-purple', 'Violet tips', '#201d22', '#a87dff'],
            ['blue-ice', 'Blue ice', '#243c85', '#7feaff'],
            ['sunset', 'Sunset dip', '#713c55', '#ffb65c'],
            ['mint', 'Mint ends', '#263044', '#66efbc'],
            ['rose', 'Rose gold', '#b87544', '#ffd3e5'],
        ].forEach(([id, label, top, tip], i) => add('hairColor', 'hairDye', id, label, i, {
            look: { hairColor: top, hairColorTip: tip }, color: top, colors: [top, tip],
            free: true, price: undefined, rewarded: false,
        }));
    } else if (field('hair') && !field('hair')!.options) {
        HAIR_COLORS.forEach((color, i) => add('hairColor', 'hair', color, `Hair color ${i + 1}`, i, { color, free: true, price: undefined, rewarded: false }));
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
        preferredBody: pack.id === 'block' ? (['face-rosy-smile', 'face-sparkle-girl', 'face-playful-wink', 'face-sweet-laugh',
            'face-confident-girl', 'face-soft-smile', 'face-heart-girl', 'face-cheeky-girl'].includes(option.value) ? 'girl' : 'boy') : undefined,
        thumbnailsByBody: pack.id === 'block' ? {
            boy: `block/face/boy/${option.value}`, girl: `block/face/girl/${option.value}`,
        } : undefined,
        hidden: hiddenFace(option.value),
        free: i < 2 || option.value === 'face-smile-1' || option.value === 'face-cutie-1'
            || option.value === 'face-rosy-smile' || option.value === 'face-playful-wink',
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
            for (const key of Object.keys(look)) {
                if (!items.some((item) => item.free && item.look[key] === look[key])) {
                    add('body', `starter-${key}`, look[key], `${body} starter`, 0, { look: { [key]: look[key] }, hidden: true });
                }
            }
        }
    }
    for (const key of ['outfit', 'hat', 'glasses', 'watch', 'face']) {
        const source = field(key);
        source?.options?.forEach((option, i) => add(key === 'outfit' ? 'top' : key === 'face' ? 'face' : key === 'hat' ? 'hats'
            : key === 'watch' ? 'handAccessories' : 'headAccessories', key, option.value, option.label, i, {
            free: option.value === source.default || i < 2,
            thumbnail: option.value === 'none' ? undefined : `${pack.id}/${key}/${option.value}`,
            ...(option.value === 'none' ? { icon: 'Category_None' } : {}),
            hidden: key === 'face' && hiddenFace(option.value),
        }));
    }
    Object.entries(AURA_STYLES).forEach(([id, aura], i) => {
        if (!isAuraId(id)) throw new Error(`Unknown aura: ${id}`);
        items.push({
            id: `aura:${id}`, section: 'aura', label: aura.label, look: {}, aura: id,
            color: id === 'none' ? undefined : aura.colors[0], colors: id === 'none' ? undefined : aura.colors,
            free: i === 0, price: i ? i * 200 : undefined, rewarded: i > 0,
        });
    });
    return items;
}
