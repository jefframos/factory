import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ui = resolve(root, 'raw-assets/images/customization{tps}');
const sources = {
    Top: 'PictoIcon_Clothes.png', Pants: 'Wardrobe_Trousers_Base.png', Hats: 'PictoIcon_Hat.png',
    Shoes: 'PictoIcon_Sheos.png', HairColor: 'PictoIcon_Brush.png', Face: 'PictoIcon_Face.png',
    Skin: 'PictoIcon_User.png', HeadAccessories: 'PictoIcon_Glasses.png', Aura: 'PictoIcon_Effect.png',
    Boy: 'PictoIcon_Male.png', Girl: 'PictoIcon_Female.png',
    None: 'Wardrobe_None.png',
    Hair: '../../non-preload/block/hair/quick-crop.png',
};
for (const [name, source] of Object.entries(sources)) {
    const image = await sharp(await readFile(resolve(ui, source))).trim().resize(100, 100, { fit: 'inside' }).png().toBuffer();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128">
        <defs><filter id="outline" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB">
            <feMorphology in="SourceAlpha" operator="dilate" radius="3" result="edge"/>
            <feFlood flood-color="#24344e"/><feComposite in2="edge" operator="in" result="stroke"/>
            <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 1 0" result="white"/>
            <feMerge><feMergeNode in="stroke"/><feMergeNode in="white"/></feMerge>
        </filter></defs>
        <image x="14" y="14" width="100" height="100" href="data:image/png;base64,${image.toString('base64')}" filter="url(#outline)"/>
    </svg>`;
    await sharp(Buffer.from(svg)).png().toFile(resolve(ui, `Category_${name}.png`));
}
const watch = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128">
    <g fill="white" stroke="#24344e" stroke-width="6" stroke-linejoin="round" stroke-linecap="round">
        <path d="M48 38L51 11H77L80 38 M48 90L51 117H77L80 90"/>
        <circle cx="64" cy="64" r="33"/>
        <path d="M64 44V64L78 73" fill="none"/>
    </g>
</svg>`;
await sharp(Buffer.from(watch)).png().toFile(resolve(ui, 'Category_HandAccessories.png'));
