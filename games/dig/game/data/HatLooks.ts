// HatLooks.ts
//
// A wardrobe hat's model: its own (the id is a MODELS.Hats key), or, for a colour variant, its base hat's (`model`)
// recoloured (`recolor`, utils/HatPaint).

import MODELS from '../../registry/assetsRegistry/modelsRegistry';
import { DIG, type WardrobeItem } from './DigConfig';

export type HatModel = (typeof MODELS.Hats)[keyof typeof MODELS.Hats];

/** The hat with this id in the wardrobe, if there is one. */
export function hatItem(id: string): WardrobeItem | undefined {
    return DIG.wardrobe.hats.find((hat) => hat.id === id);
}

/** The model a hat wears (a variant: its base hat's). */
export function hatModel(item: WardrobeItem | string): HatModel | undefined {
    const key = typeof item === 'string' ? hatItem(item)?.model ?? item : item.model ?? item.id;
    return MODELS.Hats[key as keyof typeof MODELS.Hats];
}
