export interface HairPreset {
    id: string;
    label: string;
    front: string;
    back: string;
    scale: number;
    preferredBody?: 'boy' | 'girl';
}

export const HAIR_PRESETS: readonly HairPreset[] = [
    { id: 'none', label: 'No hair', front: 'none', back: 'none', scale: 1.035 },
    { id: 'messy', label: 'Messy crop', front: 'HairFront_Messy', back: 'HairBack_Short', scale: 1.035, preferredBody: 'boy' },
    { id: 'quick-crop', label: 'Default boy', front: 'HairFront_QuicklyHair', back: 'HairBack_Buzzed', scale: 1.035, preferredBody: 'boy' },
    { id: 'fauxhawk', label: 'Fauxhawk', front: 'HairFront_Fohawk', back: 'HairBack_Buzzed', scale: 1.035, preferredBody: 'boy' },
    { id: 'swept', label: 'Swept back', front: 'HairFront_SweaptBack', back: 'HairBack_Short', scale: 1.035, preferredBody: 'boy' },
    { id: 'flicks', label: 'Side flicks', front: 'HairFront_BangSideFlicks', back: 'HairBack_Scrappy', scale: 1.035 },
    { id: 'bob', label: 'Classic bob', front: 'HairFront_Hime', back: 'HairBack_ShortBob', scale: 1.035, preferredBody: 'girl' },
    { id: 'long', label: 'Long sweep', front: 'HairFront_LongSweeps', back: 'HairBack_LongStreight', scale: 1.035, preferredBody: 'girl' },
    { id: 'pony', label: 'Default girl', front: 'HairFront_QuicklyHair', back: 'HairBack_PonyTailLong', scale: 1.035, preferredBody: 'girl' },
    { id: 'short-pony', label: 'Short ponytail', front: 'HairFront_LongSweeps', back: 'HairBack_PonyTailShort', scale: 1.035, preferredBody: 'girl' },
    { id: 'twins', label: 'Twin tails', front: 'HairFront_Hime', back: 'HairBack_TwinTailLong', scale: 1.035, preferredBody: 'girl' },
    { id: 'short-twins', label: 'Short twin tails', front: 'HairFront_BangSideFlicks', back: 'HairBack_TwinTailShort', scale: 1.035, preferredBody: 'girl' },
    { id: 'wolf', label: 'Wolf cut', front: 'HairFront_WolfCut', back: 'HairBack_Wild', scale: 1.035 },
    { id: 'dreads', label: 'Long dreads', front: 'Hairfront_HangingDreads', back: 'HairBack_LongDreads', scale: 1.035 },
    { id: 'swept-dreads', label: 'Swept dreads', front: 'HairFront_SweaptDreads', back: 'HairBack_DreadBack', scale: 1.035, preferredBody: 'boy' },
    { id: 'punk', label: 'Punk', front: 'HairFront_Fohawk', back: 'HairBack_Punk', scale: 1.035, preferredBody: 'boy' },
    { id: 'wild', label: 'Wild tail', front: 'HairFront_Messy', back: 'HairBack_WildTail', scale: 1.035 },
    { id: 'flare', label: 'Flared sweep', front: 'HairFront_LongSweeps', back: 'HairBack_Flare', scale: 1.035 },
];
