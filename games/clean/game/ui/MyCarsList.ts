// MyCarsList.ts
//
// Debug (Progression's MY CARS): the cars kept, as a list over the game (plain HTML: a tool, not the game's UI). Each:
// its slot, vehicle, when it was kept, how much it takes in the save and how much paint it has; LOAD brings it in, DELETE
// frees its slot.

import { MY_CARS, MyCars } from '../data/MyCars';

export function openMyCars(load: (slot: number) => void): void {
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(8,14,26,0.92);overflow:auto;font-family:system-ui,sans-serif;color:#fff;';
    const head = document.createElement('div');
    head.style.cssText = 'position:sticky;top:0;display:flex;justify-content:space-between;align-items:center;padding:12px 16px;background:#12263e;border-bottom:2px solid #2f5486;';
    const title = document.createElement('div');
    title.style.cssText = 'font-weight:800;font-size:16px;';
    const close = document.createElement('button');
    close.textContent = 'CLOSE';
    close.style.cssText = 'font-weight:800;padding:8px 16px;border:0;border-radius:8px;background:#e8343c;color:#fff;cursor:pointer;';
    head.append(title, close);
    const list = document.createElement('div');
    list.style.cssText = 'display:flex;flex-direction:column;gap:8px;padding:16px;max-width:720px;margin:0 auto;';
    overlay.append(head, list);
    document.body.appendChild(overlay);
    const shut = () => overlay.remove();
    close.onclick = shut;

    const button = (text: string, color: string, act: () => void) => {
        const b = document.createElement('button');
        b.textContent = text;
        b.style.cssText = `font-weight:800;padding:8px 14px;border:0;border-radius:8px;background:${color};color:#fff;cursor:pointer;`;
        b.onclick = act;
        return b;
    };

    const draw = () => {
        list.replaceChildren();
        let total = 0;
        MyCars.list.forEach((car, slot) => {
            const size = MyCars.sizeOf(slot);
            total += size;
            const row = document.createElement('div');
            row.style.cssText = 'display:flex;align-items:center;gap:12px;padding:10px 12px;border:2px solid #2f5486;border-radius:10px;background:#1c3352;';
            const text = document.createElement('div');
            text.style.cssText = 'flex:1;font-size:14px;font-weight:700;color:#cfe3ff;';
            if (!car) {
                text.textContent = `#${slot + 1} · (free)`;
                text.style.opacity = '0.5';
                row.append(text);
            } else {
                const when = new Date(car.at).toLocaleString();
                text.textContent = `#${slot + 1} · ${car.vehicle} · ${when} · ${(size / 1024).toFixed(1)} KB · ${car.style.decals.length} details`;
                row.append(
                    text,
                    button('LOAD', '#2f9e44', () => {
                        shut();
                        load(slot);
                    }),
                    button('DELETE', '#e8343c', () => {
                        MyCars.remove(slot);
                        draw();
                    }),
                );
            }
            list.appendChild(row);
        });
        title.textContent = `MY CARS · ${MyCars.list.filter(Boolean).length}/${MY_CARS.slots} · ${(total / 1024).toFixed(1)} KB in all`;
    };
    draw();
}
