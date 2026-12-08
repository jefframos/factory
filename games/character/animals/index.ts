// The character package's animals: 24 animated low-poly animals in any colours (palette recolours, not tints), looks,
// hats and sizes. See animals.ts; recolor.ts works on any palette-textured model.
export { ANIMAL_COLORS, ANIMAL_HATS, ANIMAL_IDS, createAnimal, preloadAnimal, updateAnimalLooks } from './animals';
export type { AnimalClip, AnimalLook, AnimalOptions, AnimalView, ColorMap } from './animals';
export { PALETTE, listSwatches, recolorModel } from './recolor';
