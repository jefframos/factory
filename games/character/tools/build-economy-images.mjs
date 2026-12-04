import { copyFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const library = resolve(root, '../../library3d/2d/ResourcesData/Sprites/Components');
const raw = resolve(root, 'raw-assets/images');
const economy = resolve(raw, 'economy{tps}');
const controls = resolve(raw, 'controls{tps}');
await mkdir(economy, { recursive: true });
for (const [source, name] of [
    ['IconMisc/Icon_Setting.png', 'Icon_Setting'],
    ['UI_Etc/Switch_Single_Bg.png', 'Switch_Single_Bg'],
    ['UI_Etc/Switch_Single_Handle.png', 'Switch_Single_Handle'],
]) await copyFile(resolve(library, source), resolve(controls, `${name}.png`));
for (const name of ['CardFrame03_n_Bg', 'CardFrame03_n_InnerBg']) {
    await copyFile(resolve(raw, 'customization{tps}', `${name}.png`), resolve(controls, `${name}.png`));
}
for (const name of ['Title_Ribbon01_Purple', 'Button_Round06_Red', 'Icon_Close02', 'Pattern_stars', 'Pattern_diamonds', 'Pattern_dots']) {
    await copyFile(resolve(raw, 'customization{tps}', `${name}.png`), resolve(controls, `${name}.png`));
}
for (const name of ['Title_Ribbon01_Yellow', 'Title_Ribbon01_Sky']) {
    await copyFile(resolve(library, 'Label', `${name}.png`), resolve(controls, `${name}.png`));
}
for (const name of ['Slider_Basic01_Bg_Single', 'Slider_Basic01_Fill_Green', 'Slider_Basic01_Fill_Blue']) {
    await copyFile(resolve(library, 'Slider', `${name}.png`), resolve(controls, `${name}.png`));
}
for (const name of ['ChestClosed', 'ChestOpen', 'Image_Effect_Rotate']) {
    await copyFile(resolve(root, '../../core/ui/chest/assets', `${name}.png`), resolve(controls, `${name}.png`));
}
await copyFile(resolve(raw, 'customization{tps}/Button_Round06_Red.png'), resolve(economy, 'Button_Round06_Red.png'));
for (const name of ['PictoIcon_Music_1', 'PictoIcon_Music_1_Off', 'PictoIcon_Sound', 'PictoIcon_Sound_Off']) {
    await copyFile(resolve(root, '../wall/raw-assets/images/ui{tps}', `${name}.png`), resolve(controls, `${name}.png`));
}
const hud = [
    ['Icon_ItemIcons/Original/ItemIcon_Money_Coin.png', 'Economy_Coin'],
    ['Icon_ItemIcons/Original/ItemIcon_Money_Bill.png', 'Economy_Cash'],
    ['Icon_ItemIcons/Original/ItemIcon_Gem_Diamond_Purple.png', 'Economy_Gem'],
    ['Icon_ItemIcons/Original/ItemIcon_Chest_Gold.png', 'Economy_Chest'],
    ['Icon_ItemIcons/Original/ItemIcon_Chest_Wood.png', 'Economy_Chest_Wood'],
    ['Icon_ItemIcons/Original/ItemIcon_Chest_Premium.png', 'Economy_Chest_Premium'],
    ['Icon_ItemIcons/Original/ItemIcon_Trophy_Gold.png', 'Economy_Trophy'],
];
for (const [source, name] of hud) {
    for (const folder of [economy, controls]) await copyFile(resolve(library, source), resolve(folder, `${name}.png`));
}
for (const name of ['Button01_s_Green', 'Button01_s_Yellow', 'Button01_s_Blue', 'Button01_s_Red', 'Button01_s_Purple',
    'Button01_s_Pink', 'BasicFrame_Round12', 'CardFrame03_n_Bg', 'CardFrame03_n_InnerBg',
    'Pattern_stars', 'Pattern_diamonds', 'Pattern_dots',
    'ItemFrame02_Single_Green', 'ItemFrame02_Single_Blue', 'ItemFrame02_Single_Purple',
    'Icon_Close02', 'ItemIcon_Video', 'PictoIcon_Sword_1', 'PictoIcon_Pickax', 'PictoIcon_Target']) {
    const folder = existsSync(resolve(controls, `${name}.png`)) ? controls : resolve(raw, 'customization{tps}');
    await copyFile(resolve(folder, `${name}.png`), resolve(economy, `${name}.png`));
}
for (const [source, name] of [
    ['Label/Title_Ribbon01_Orange.png', 'Title_Ribbon01_Orange'],
    ['Icon_ItemIcons/Original/ItemIcon_Chest_Wood.png', 'Economy_Chest_Wood'],
    ['Icon_ItemIcons/Original/ItemIcon_Chest_Premium.png', 'Economy_Chest_Premium'],
    ['Icon_ShopItem/ShopItem_l_CoinPack_2.png', 'Economy_CoinPack'],
    ['Icon_ShopItem/ShopItem_l_CoinPack_4.png', 'Economy_CoinVault'],
    ['Icon_ShopItem/ShopItem_l_GemPack_2.png', 'Economy_GemPack'],
    ['Icon_ShopItem/ShopItem_l_GemPack_5.png', 'Economy_GemVault'],
]) await copyFile(resolve(library, source), resolve(economy, `${name}.png`));
