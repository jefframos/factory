import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { FreeController } from './game/FreeController';
import { CAMERA_MODES, CameraRig, type CameraMode } from './game/CameraRig';
import { Gym } from './game/Gym';
import { PlayerInput } from './game/PlayerInput';
import { disposeObject } from './packs/runtime';
import type { CharacterInstance, CharacterLook, CharacterPack } from './packs/types';
import { ItemEditor } from './weapons/ItemEditor';
import './style.css';

function element<T extends HTMLElement>(id: string, type: { new(): T }): T {
    const found = document.getElementById(id);
    if (!(found instanceof type)) throw new Error(`Missing playground element: ${id}`);
    return found;
}

const status = element('status', HTMLOutputElement);
function reportError(error: unknown): void {
    console.error('Character playground:', error);
    status.classList.add('error');
    status.value = error instanceof Error ? error.message : String(error);
}

function start(): () => void {
    const canvas = element('world', HTMLCanvasElement);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#a9cce0');
    scene.fog = new THREE.Fog('#a9cce0', 28, 65);
    scene.add(new THREE.HemisphereLight('#e5f4ff', '#7b8560', 2.5));
    const sun = new THREE.DirectionalLight('#fff0d9', 3);
    sun.position.set(8, 15, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, far: 60 });
    sun.shadow.normalBias = 0.025;
    scene.add(sun);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(50, 50), new THREE.MeshStandardMaterial({ color: '#87aa89', roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    const grid = new THREE.GridHelper(50, 50, '#5e8271', '#789b80');
    grid.position.y = 0.005;
    scene.add(grid);

    const camera = new THREE.PerspectiveCamera(52, 1, 0.05, 100);
    const controller = new FreeController();
    const orbit = new OrbitControls(camera, canvas);
    orbit.enabled = false;
    orbit.enablePan = false;
    orbit.minDistance = 0.6;
    orbit.maxDistance = 15;
    orbit.maxPolarAngle = Math.PI / 2;
    const cameraRig = new CameraRig(camera, canvas, orbit, () => equipment.dragging);
    const cameraSelect = element('camera-mode', HTMLSelectElement);
    for (const mode of CAMERA_MODES) cameraSelect.add(new Option(mode.label, mode.id));
    cameraSelect.value = cameraRig.mode;
    const setCamera = (mode: CameraMode) => {
        cameraSelect.value = mode;
        cameraRig.setMode(mode, controller.position, controller.heading);
        element('orbit-help', HTMLParagraphElement).hidden = mode !== 'orbit';
        element('third-help', HTMLParagraphElement).hidden = mode !== 'third';
        element('distance', HTMLInputElement).disabled = mode !== 'third' && mode !== 'rear';
        element('height', HTMLInputElement).disabled = mode !== 'third' && mode !== 'rear';
        canvas.dataset.camera = mode;
    };
    const grabButton = element('grab', HTMLButtonElement);
    const input = new PlayerInput(element('stick', HTMLDivElement), element('knob', HTMLDivElement), element('jump', HTMLButtonElement),
        grabButton, {
            jump: () => { if (!equipment.frozen && !character?.busy && !gym.heavy) controller.jump(); },
            interact: () => { if (!equipment.frozen) gym.interact(); },
            throw: () => { if (!equipment.frozen) gym.throwHeld(); },
            cycleCamera: () => {
                const index = CAMERA_MODES.findIndex((mode) => mode.id === cameraRig.mode);
                setCamera(CAMERA_MODES[(index + 1) % CAMERA_MODES.length].id);
            },
        });
    const packSelect = element('pack', HTMLSelectElement);
    const customization = element('customization', HTMLDivElement);
    const abort = new AbortController();
    const options = { signal: abort.signal };
    const looks = new Map<string, CharacterLook>();
    let activePack: CharacterPack | undefined;
    let displayedPack: CharacterPack | undefined;
    let character: CharacterInstance | undefined;
    let loadToken = 0;
    let packToken = 0;
    let disposed = false;
    const equipment = new ItemEditor({
        scene, camera, canvas, orbit,
        character: () => character, pack: () => displayedPack, grounded: () => controller.grounded,
        report: reportError,
        status: (message) => { status.classList.remove('error'); status.value = message; },
    });
    const setStatus = (message: string) => { status.classList.remove('error'); status.value = message; };
    const gym = new Gym({ scene, controller, equipment, character: () => character, status: setStatus, report: reportError });
    const prompt = element('prompt', HTMLDivElement);
    const panel = element('panel', HTMLElement);
    const panelToggle = element('panel-toggle', HTMLButtonElement);
    const setPanelCollapsed = (collapsed: boolean) => {
        panel.classList.toggle('collapsed', collapsed);
        panelToggle.textContent = collapsed ? '+' : '\u2212';
        panelToggle.setAttribute('aria-expanded', String(!collapsed));
        panelToggle.setAttribute('aria-label', collapsed ? 'Expand panel' : 'Collapse panel');
    };
    // Phones start collapsed so the play area and touch controls stay clear.
    setPanelCollapsed(window.matchMedia('(max-width: 600px), (pointer: coarse)').matches);
    panelToggle.addEventListener('click', () => {
        setPanelCollapsed(!panel.classList.contains('collapsed'));
        // Keep Space for jumping instead of re-toggling the focused button.
        panelToggle.blur();
    }, options);
    let grabLabel = '';
    const idleDirection = new THREE.Vector2();
    const carryDirection = new THREE.Vector2();
    const tabs = [element('appearance-tab', HTMLButtonElement), element('weapons-tab', HTMLButtonElement)];
    const panels = [element('appearance-panel', HTMLElement), element('weapons-panel', HTMLElement)];
    function selectTab(index: number): void {
        equipment.setVisible(index === 1);
        tabs.forEach((tab, i) => {
            tab.setAttribute('aria-selected', String(i === index));
            tab.tabIndex = i === index ? 0 : -1;
            panels[i].hidden = i !== index;
        });
    }
    tabs.forEach((tab, i) => {
        tab.addEventListener('click', () => selectTab(i), options);
        tab.addEventListener('keydown', (event) => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (i + 1) % tabs.length;
            selectTab(next);
            tabs[next].focus();
        }, options);
    });

    async function rebuild(pack: CharacterPack): Promise<void> {
        const token = ++loadToken;
        status.classList.remove('error');
        status.value = `Loading ${pack.label}...`;
        try {
            const look = looks.get(pack.id);
            if (!look) throw new Error(`No appearance configured for ${pack.id}`);
            const next = await pack.create({ ...look });
            if (disposed || token !== loadToken) {
                next.dispose();
                return;
            }
            equipment.detach();
            character?.dispose();
            character = next;
            displayedPack = pack;
            controller.configure(next.metrics);
            scene.add(next.root);
            status.value = `${pack.label} ready`;
            canvas.dataset.pack = pack.id;
            await equipment.equip();
        } catch (error) {
            if (!disposed && token === loadToken) reportError(error);
            else console.error('Superseded character load failed:', error);
        }
    }

    async function selectPack(): Promise<void> {
        const token = ++packToken;
        ++loadToken;
        customization.replaceChildren();
        activePack = undefined;
        const id = packSelect.value;
        try {
            const pack = id === 'dig' ? (await import('./packs/dig')).default
                : id === 'restaurant' ? (await import('./packs/restaurant')).default
                : id === 'block' ? (await import('./packs/block')).default : undefined;
            if (!pack) throw new Error(`Unknown character pack: ${id}`);
            if (disposed || token !== packToken) return;
            activePack = pack;
            if (!looks.has(pack.id)) looks.set(pack.id, Object.fromEntries(pack.fields.map((field) => [field.id, field.default])));
            const look = looks.get(pack.id)!;
            for (const field of pack.fields) {
                const label = document.createElement('label');
                label.textContent = field.label;
                let control: HTMLSelectElement | HTMLInputElement;
                if (field.options) {
                    control = document.createElement('select');
                    for (const choice of field.options) control.add(new Option(choice.label, choice.value));
                } else {
                    control = document.createElement('input');
                    control.type = field.range ? 'range' : 'color';
                    if (field.range) {
                        control.min = String(field.range.min);
                        control.max = String(field.range.max);
                        control.step = String(field.range.step);
                    }
                }
                control.id = `look-${field.id}`;
                control.value = look[field.id];
                control.addEventListener('change', () => {
                    look[field.id] = control.value;
                    void rebuild(pack);
                });
                label.append(control);
                customization.append(label);
            }
            await rebuild(pack);
        } catch (error) {
            if (!disposed && token === packToken) reportError(error);
            else console.error('Superseded pack load failed:', error);
        }
    }

    packSelect.addEventListener('change', () => { void selectPack(); }, options);
    cameraSelect.addEventListener('change', () => setCamera(cameraSelect.value as CameraMode), options);
    element('distance', HTMLInputElement).addEventListener('input', (event) => {
        if (event.target instanceof HTMLInputElement) cameraRig.distance = Number(event.target.value);
    }, options);
    element('height', HTMLInputElement).addEventListener('input', (event) => {
        if (event.target instanceof HTMLInputElement) cameraRig.height = Number(event.target.value);
    }, options);
    element('reset', HTMLButtonElement).addEventListener('click', () => {
        controller.reset();
        cameraRig.update(controller.position, controller.heading, 0, gym.physics.statics, true);
    }, options);
    const resize = () => {
        renderer.setSize(window.innerWidth, window.innerHeight, false);
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
    };
    window.addEventListener('resize', resize, options);
    resize();
    cameraRig.update(controller.position, controller.heading, 0, gym.physics.statics, true);
    setCamera(cameraRig.mode);
    void selectPack();

    let last = performance.now();
    let accumulator = 0;
    const fixedDelta = 1 / 120;
    let frame = 0;
    const tick = (now: number) => {
        if (disposed) return;
        const delta = Math.min((now - last) / 1000, 0.05);
        const simulationDelta = delta * equipment.playbackRate;
        last = now;
        accumulator += simulationDelta;
        const raw = input.read();
        const direction = gym.heavy ? carryDirection.copy(raw).clampLength(0, 0.6) : raw;
        const movementHeading = cameraRig.heading;
        while (accumulator >= fixedDelta) {
            if (character && activePack && !equipment.frozen) {
                controller.step(fixedDelta, character.movementLocked ? idleDirection : direction, movementHeading, gym.physics.colliders());
                gym.fixedUpdate(fixedDelta);
            }
            accumulator -= fixedDelta;
        }
        if (character) {
            character.root.position.copy(controller.position);
            character.root.rotation.y = controller.heading;
            if (!equipment.frozen) {
                gym.update(simulationDelta);
                character.update(simulationDelta, controller.movement, controller.grounded, controller.verticalVelocity);
            }
            canvas.dataset.animation = character.state;
        }
        gym.sync(equipment.frozen ? 0 : simulationDelta);
        equipment.update(simulationDelta);
        if (!equipment.dragging) cameraRig.update(controller.position, controller.heading, delta, gym.physics.statics, false, controller.mode !== 'air');
        if (prompt.textContent !== gym.promptText) prompt.textContent = gym.promptText;
        prompt.hidden = !gym.promptText;
        const label = gym.gripping ? 'LET GO' : 'GRAB';
        if (label !== grabLabel) {
            grabLabel = label;
            grabButton.textContent = label;
            grabButton.classList.toggle('release', gym.gripping);
        }
        canvas.dataset.mode = controller.mode;
        canvas.dataset.grounded = String(controller.grounded);
        canvas.dataset.position = controller.position.toArray().map((value) => value.toFixed(3)).join(',');
        renderer.render(scene, camera);
        frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
        disposed = true;
        ++loadToken;
        ++packToken;
        cancelAnimationFrame(frame);
        abort.abort();
        input.dispose();
        cameraRig.dispose();
        orbit.dispose();
        gym.dispose();
        equipment.dispose();
        character?.dispose();
        disposeObject(scene);
        renderer.dispose();
    };
}

try {
    const dispose = start();
    import.meta.hot?.dispose(dispose);
    window.addEventListener('pagehide', (event) => { if (!event.persisted) dispose(); }, { once: true });
} catch (error) {
    reportError(error);
}
