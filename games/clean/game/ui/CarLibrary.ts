// CarLibrary.ts
//
// Debug (Progression's CAR LIBRARY): every car the game has, as thumbnails in a popup over the game (plain HTML: it's a
// tool, not the game's UI). Each is drawn once, as it is (clean, its own paint), from three quarters above, by a small
// renderer of its own (thrown away on close); the grid fills in as they're drawn. A thumbnail tapped: that car's brought in.

import * as THREE from 'three';

/** A thumbnail's size (pixels), the camera's field (degrees) and the way it looks at the car (from front-left, above). */
const THUMB = { width: 200, height: 140, fov: 28, from: new THREE.Vector3(1.1, 0.75, 1.3) };

/**
 * Opens the library: `names` the cars in order, `load` gets one's model, `pick` brings car `index` in (the popup closes).
 */
export function openCarLibrary(names: string[], load: (name: string) => Promise<THREE.Object3D>, pick: (index: number) => void): void {
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(8,14,26,0.92);overflow:auto;font-family:system-ui,sans-serif;color:#fff;';
    const head = document.createElement('div');
    head.style.cssText = 'position:sticky;top:0;display:flex;justify-content:space-between;align-items:center;padding:12px 16px;background:#12263e;border-bottom:2px solid #2f5486;';
    const title = document.createElement('div');
    title.textContent = `CAR LIBRARY · ${names.length} cars (tap one to bring it in)`;
    title.style.cssText = 'font-weight:800;font-size:16px;';
    const close = document.createElement('button');
    close.textContent = 'CLOSE';
    close.style.cssText = 'font-weight:800;padding:8px 16px;border:0;border-radius:8px;background:#e8343c;color:#fff;cursor:pointer;';
    head.append(title, close);
    const grid = document.createElement('div');
    grid.style.cssText = `display:grid;grid-template-columns:repeat(auto-fill,minmax(${THUMB.width}px,1fr));gap:12px;padding:16px;`;
    overlay.append(head, grid);
    document.body.appendChild(overlay);

    const images = names.map((name, index) => {
        const card = document.createElement('button');
        card.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:6px;padding:8px;border:2px solid #2f5486;border-radius:10px;background:#1c3352;color:#cfe3ff;cursor:pointer;';
        const img = document.createElement('img');
        img.width = THUMB.width;
        img.height = THUMB.height;
        img.style.cssText = `width:100%;max-width:${THUMB.width}px;aspect-ratio:${THUMB.width}/${THUMB.height};background:#0d1b2e;border-radius:6px;object-fit:contain;`;
        const label = document.createElement('div');
        label.textContent = `#${index + 1} · ${name}`;
        label.style.cssText = 'font-size:13px;font-weight:700;';
        card.append(img, label);
        card.onclick = () => {
            shut();
            pick(index);
        };
        grid.appendChild(card);
        return img;
    });

    // The drawing: a small renderer of its own, a stage lit as the garage's (a sky and a key light).
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(THUMB.width, THUMB.height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xc4d8ff, 0x141c29, 1.4));
    const key = new THREE.DirectionalLight(0xfff2dc, 2.2);
    key.position.set(3, 6, 4);
    scene.add(key);
    const camera = new THREE.PerspectiveCamera(THUMB.fov, THUMB.width / THUMB.height, 0.01, 100);
    let open = true;

    function shut(): void {
        if (!open) return;
        open = false;
        overlay.remove();
        renderer.dispose();
        renderer.forceContextLoss();
    }
    close.onclick = shut;

    void (async () => {
        for (let i = 0; i < names.length && open; i++) {
            let source: THREE.Object3D;
            try {
                source = await load(names[i]);
            } catch {
                continue;
            }
            if (!open) return;
            const model = source.clone(true);
            const box = new THREE.Box3().setFromObject(model);
            const middle = box.getCenter(new THREE.Vector3());
            const size = box.getSize(new THREE.Vector3());
            model.position.sub(middle);
            scene.add(model);
            // Far enough back to fit it whatever its shape.
            const reach = size.length() / 2;
            const distance = reach / Math.sin(THREE.MathUtils.degToRad(THUMB.fov / 2)) * 0.95;
            camera.position.copy(THUMB.from).normalize().multiplyScalar(distance);
            camera.lookAt(0, 0, 0);
            renderer.render(scene, camera);
            images[i].src = renderer.domElement.toDataURL('image/png');
            scene.remove(model);
        }
    })();
}
