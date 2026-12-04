import sharp from 'sharp';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const expressions = [
    { id: 'rosy-smile', eyes: 'open', mouth: 'smile', iris: '#6f459a' },
    { id: 'sparkle-girl', eyes: 'open', mouth: 'grin', iris: '#329f9c', sparkle: true },
    { id: 'playful-wink', eyes: 'wink', mouth: 'grin', iris: '#76479f' },
    { id: 'sweet-laugh', eyes: 'happy', mouth: 'laugh', iris: '#5f8cbb' },
    { id: 'confident-girl', eyes: 'open', mouth: 'smirk', iris: '#a15b36' },
    { id: 'soft-smile', eyes: 'open', mouth: 'smile', iris: '#5789bb', freckles: true },
    { id: 'heart-girl', eyes: 'hearts', mouth: 'smile', iris: '#e35b88' },
    { id: 'cheeky-girl', eyes: 'wink', mouth: 'smirk', iris: '#6ca34c', freckles: true },
];
for (const face of expressions) {
    const eyes = [76, 180].map((x, i) => {
        const closed = face.eyes === 'happy' || face.eyes === 'wink' && i === 1;
        const eye = closed
            ? `<path d="M${x - 24} 128 Q${x} 102 ${x + 24} 127" fill="none" stroke="#302438" stroke-width="8"/>`
            : face.eyes === 'hearts'
                ? `<path d="M${x} 138 C${x - 58} 108 ${x - 18} 76 ${x} 99 C${x + 18} 76 ${x + 58} 108 ${x} 138Z" fill="#ed648a" stroke="#773847" stroke-width="4"/>`
                : `<ellipse cx="${x}" cy="116" rx="26" ry="31" fill="#fffdf8" stroke="#302438" stroke-width="5"/>
                    <ellipse cx="${x + 3}" cy="121" rx="17" ry="23" fill="${face.iris}"/>
                    <ellipse cx="${x + 4}" cy="122" rx="10" ry="17" fill="#302438"/>
                    <ellipse cx="${x - 2}" cy="110" rx="6" ry="8" fill="white"/>
                    <circle cx="${x + 12}" cy="129" r="3" fill="white"/>`;
        return `${eye}
            <path d="M${x - 25} 104 L${x - 34} 95 M${x - 18} 96 L${x - 25} 85" fill="none" stroke="#302438" stroke-width="6"/>
            <path d="M${x - 21} 70 Q${x} ${face.mouth === 'smirk' ? 56 + i * 10 : 61} ${x + 20} 71" fill="none" stroke="#503343" stroke-width="5"/>`;
    }).join('');
    const mouth = face.mouth === 'laugh' || face.mouth === 'grin'
        ? `<path d="M96 167 Q128 181 160 167 Q155 ${face.mouth === 'laugh' ? 218 : 202} 128 204 Q101 202 96 167Z" fill="#50283b" stroke="#50283b" stroke-width="5"/>
            <path d="M101 172 Q128 181 155 172 L151 182 Q128 188 105 182Z" fill="#fffdf8"/>
            <path d="M112 199 Q128 185 144 199" fill="#ef819d"/>`
        : `<path d="M102 176 Q128 ${face.mouth === 'smirk' ? 198 : 200} 155 ${face.mouth === 'smirk' ? 167 : 176}" fill="none" stroke="#a34268" stroke-width="6"/>
            <path d="M121 190 Q128 193 135 190" fill="none" stroke="#ef9aaf" stroke-width="3"/>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
        <g stroke-linecap="round" stroke-linejoin="round">
            <ellipse cx="46" cy="158" rx="22" ry="11" fill="#f28da7" opacity=".65"/>
            <ellipse cx="210" cy="158" rx="22" ry="11" fill="#f28da7" opacity=".65"/>
            ${eyes}${mouth}
            ${face.freckles ? '<g fill="#b97053"><circle cx="42" cy="151" r="2"/><circle cx="54" cy="157" r="2"/><circle cx="64" cy="151" r="2"/><circle cx="192" cy="151" r="2"/><circle cx="204" cy="157" r="2"/><circle cx="216" cy="151" r="2"/></g>' : ''}
            ${face.sparkle ? '<path d="M222 77L225 86L234 89L225 92L222 101L219 92L210 89L219 86Z" fill="#e9b64f"/>' : ''}
        </g>
    </svg>`;
    await sharp(Buffer.from(svg)).png().toFile(resolve(root, `packs/block/assets/faces/face-${face.id}.png`));
}
