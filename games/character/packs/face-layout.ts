export const FACE_TEXTURE_SIZE = 256;
export const FACE_EYE_PIXEL = 116;

// Authored eye centers, including closed/symbol eyes, in the original 256px artwork.
export const FACE_EYE_CENTERS: Readonly<Record<string, number>> = {
    cat: 118.5, clown: 113, cool: 90, devil: 128, dog: 115.5, panda: 113.5,
    'face-1': 90,
    'face-bandit-1': 107.5,
    'face-brave-1': 117,
    'face-chaching-1': 88,
    'face-cheeky-girl': 116,
    'face-confident-girl': 116,
    'face-crying-1': 117.5,
    'face-crying-2': 117.5,
    'face-cutie-1': 116,
    'face-dizzy-1': 104.5,
    'face-dizzy-2': 78.5,
    'face-fire-1': 135.5,
    'face-glasses-1': 116.5,
    'face-grumpy-1': 115.5,
    'face-heart-girl': 116,
    'face-hearts-1': 112,
    'face-laughing-1': 116,
    'face-money-1': 88,
    'face-mustache-1': 117,
    'face-playful-wink': 116,
    'face-rosy-smile': 116,
    'face-scary-1': 114,
    'face-scary-2': 114.5,
    'face-sleepy-1': 126,
    'face-smile-1': 104,
    'face-smile-3': 95,
    'face-smiling-2': 124,
    'face-smirk-1': 117,
    'face-smitten-1': 111,
    'face-sneaky-1': 117,
    'face-soft-smile': 116,
    'face-sparkle-girl': 116,
    'face-star-1': 92,
    'face-starstruck-1': 92,
    'face-sunglasses-2': 92,
    'face-sweet-laugh': 116,
    'face-toothy-1': 99.5,
    'face-woozy-1': 104.5,
};

export function faceArtworkOffset(id: string): number {
    const center = FACE_EYE_CENTERS[id];
    if (!Number.isFinite(center)) throw new Error(`Missing eye-line anchor for face: ${id}`);
    return (center - FACE_EYE_PIXEL) / FACE_TEXTURE_SIZE;
}

export const STUDIO_FACE_SIZE = 0.39;
export const STUDIO_FACE_Y = -0.015;
export const STUDIO_EYE_LINE = STUDIO_FACE_Y + (0.5 - FACE_EYE_PIXEL / FACE_TEXTURE_SIZE) * STUDIO_FACE_SIZE;
