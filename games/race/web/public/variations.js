// The Variations tab: the cars in the game (left); the one picked, its looks (middle): its own look (as the model comes:
// in the game or not) and its variations, each with its picture. A variation's made and changed in the game's garage
// (the variation maker: the game opened at `?variation=<car>&id=<variation>&editor=<here>`; the garage's paint gun,
// stickers and stripes, and the whole body's colour, then Save there); here it's renamed or deleted. Coming back to this
// tab (the window's focus) reads the file again: what was saved in the game shows.

import { api, el, toast } from './shared.js';

export async function initVariationsTab(root, { gameUrl }) {
    let data = await api('/api/cars');
    const models = await api('/api/models');
    const modelThumb = new Map(models.filter((model) => model.path.startsWith('cars/') && model.thumb).map((model) => [model.path.slice(5).replace(/\.glb$/, ''), `/thumbs/${encodeURIComponent(model.thumb)}`]));
    let picked = localStorage.getItem('raceEditor.variationsCar') ?? data.cars[0];

    const carList = el('div', { class: 'stack' });
    const leftovers = el('p', { class: 'small muted' });
    const cleanButton = el('button', { class: 'block danger', onclick: async () => {
        try {
            const result = await api('/api/variations/cleanup', { method: 'POST', body: '{}' });
            toast(`Cleaned up: ${result.variations} variations of ${result.cars} cars not in the game`);
            await reload();
        } catch (error) {
            toast(error.message, 'error');
        }
    } }, '🧹 Clean up');
    const left = el('aside', { class: 'sidebar left' },
        el('section', { class: 'card-section stack' }, el('h2', {}, 'Cars in the game'), carList),
        el('section', { class: 'card-section stack' }, el('h2', {}, 'Clean up'), leftovers, cleanButton));
    const title = el('h3', {});
    // (The picked car out of the game, and its variations with it.)
    const removeCar = el('button', { class: 'danger', onclick: () => {
        const count = (data.variations[picked] ?? []).length;
        if (!window.confirm(`Take ${picked} out of the game${count ? `, and delete its ${count} variation${count === 1 ? '' : 's'}` : ''}?`)) return;
        void post('/api/cars/remove', { car: picked, variations: true }, `${picked} taken out of the game`);
    } }, '✕ Take this car out of the game');
    const grid = el('div', { class: 'cars-grid' });
    const middle = el('div', { class: 'stage-area' }, el('div', { class: 'toolbar' }, title, el('span', { class: 'spacer' }), removeCar), grid);
    const right = el('aside', { class: 'sidebar right' }, el('section', { class: 'card-section stack' },
        el('h2', {}, 'How'),
        el('p', { class: 'small' }, '＋ New variation (or ✎ on one) opens the game in its garage with that car.'),
        el('p', { class: 'small' }, 'There: the panel at the top left paints the whole body (its shades kept: a two-tone car stays two-tone) or gives its own paint back; the garage\'s paint gun and detail tool add strokes, stickers and stripes. Name it and Save.'),
        el('p', { class: 'small' }, 'Back here it shows. The rivals race in a look of their car picked at random: its own (unless it\'s left out) or one of its variations.'),
        el('p', { class: 'small muted' }, 'The game needs to be running (npm run dev) and this editor too.')),
        el('section', { class: 'card-section stack' },
            el('h2', {}, 'Pictures'),
            el('p', { class: 'small' }, 'A variation gets its picture when it\'s saved in the game. These open the game and take them for every variation without one (or all of them again).'),
            el('button', { class: 'block primary', onclick: () => pictures('missing') }, '📷 Make the missing pictures'),
            el('button', { class: 'block', onclick: () => pictures('all') }, '📷 Make every picture again')),
        el('section', { class: 'card-section stack' },
            el('h2', {}, 'Test variations'),
            el('p', { class: 'small' }, 'Every vehicle in magenta, to see which take a repaint. Never in a race: only the game\'s car test (Race → Player car → TEST NEXT 5 CARS) shows them.'),
            el('button', { class: 'block primary', onclick: async () => {
                await post('/api/variations/test', { on: true }, 'Test variations made again: taking their pictures');
                pictures('test');
            } }, '🧪 Rebake the test variations'),
            el('button', { class: 'block danger', onclick: () => {
                if (window.confirm('Take the test variation off every vehicle?')) void post('/api/variations/test', { on: false }, 'Test variations removed');
            } }, '🧹 Remove the test variations')));
    root.append(left, middle, right);

    const play = (car, id) => {
        const url = new URL(gameUrl);
        url.searchParams.set('variation', car);
        if (id) url.searchParams.set('id', id);
        url.searchParams.set('editor', window.location.origin);
        window.open(url.toString(), 'race-variation');
    };

    const pictures = (which) => {
        const url = new URL(gameUrl);
        url.searchParams.set('pictures', which);
        url.searchParams.set('editor', window.location.origin);
        window.open(url.toString(), 'race-variation');
    };

    async function reload() {
        try {
            data = await api('/api/cars');
            render();
        } catch (error) {
            toast(error.message, 'error');
        }
    }

    async function post(path, body, done) {
        try {
            await api(path, { method: 'POST', body: JSON.stringify(body) });
            if (done) toast(done);
            await reload();
        } catch (error) {
            toast(error.message, 'error');
        }
    }

    function render() {
        if (!data.cars.includes(picked)) picked = data.cars[0];
        carList.replaceChildren(...data.cars.map((car) => {
            const count = (data.variations[car] ?? []).length;
            const own = !data.noOwn.includes(car);
            return el('button', { class: `block${car === picked ? ' primary' : ''}`, style: { display: 'flex', justifyContent: 'space-between' }, onclick: () => { picked = car; localStorage.setItem('raceEditor.variationsCar', car); render(); } },
                el('span', {}, car), el('span', { class: 'muted' }, `${count + (own ? 1 : 0)} look${count + (own ? 1 : 0) === 1 ? '' : 's'}`));
        }));
        // (What's left of cars taken out of the game: their variations, to clean up.)
        const gone = Object.keys(data.variations).filter((car) => !data.cars.includes(car));
        const goneCount = gone.reduce((sum, car) => sum + data.variations[car].length, 0);
        leftovers.textContent = gone.length ? `${goneCount} variation${goneCount === 1 ? '' : 's'} of ${gone.length} car${gone.length === 1 ? '' : 's'} not in the game (${gone.join(', ')}): Clean up deletes them, pictures too.` : 'Nothing to clean up: every variation is of a car in the game.';
        cleanButton.disabled = !gone.length;
        removeCar.hidden = !picked;
        if (!picked) return grid.replaceChildren(el('p', { class: 'muted' }, 'No cars in the game: pick some in the Cars tab.'));
        const variations = data.variations[picked] ?? [];
        const own = !data.noOwn.includes(picked);
        title.textContent = `${picked}: ${variations.length} variation${variations.length === 1 ? '' : 's'}`;
        const picture = (src) => (src ? el('img', { src, alt: '' }) : el('div', { class: 'no-thumb' }, 'no picture'));
        const ownCard = el('div', { class: `car-card ${own ? 'in' : 'out'}`, title: 'Click: its own look in the game or not', onclick: () => post('/api/variations/own', { car: picked, on: !own }) },
            picture(modelThumb.get(picked)),
            el('div', { class: 'name' }, 'Its own look', el('span', { class: 'kind' }, own ? 'in' : 'left out')),
            el('div', { class: 'tick' }, '✓'));
        const cards = variations.map((variation) => el('div', { class: `car-card ${variation.test ? 'out' : 'in'}`, title: variation.test ? 'A test: never in a race' : '' },
            picture(variation.thumb),
            el('div', { class: 'name' }, variation.name, variation.test ? el('span', { class: 'kind' }, 'test: not in races') : null),
            el('div', { class: 'row', style: { marginTop: '6px', gap: '4px' } },
                el('button', { title: 'Change it in the game\'s garage', onclick: () => play(picked, variation.id) }, '✎ Edit'),
                el('button', { title: 'Rename', onclick: () => {
                    const name = window.prompt('Its name', variation.name);
                    if (name?.trim()) void post('/api/variations/rename', { car: picked, id: variation.id, name }, 'Renamed');
                } }, 'Aa'),
                el('button', { class: 'danger', title: 'Delete', onclick: () => {
                    if (window.confirm(`Delete ${variation.name}?`)) void post('/api/variations/delete', { car: picked, id: variation.id }, 'Deleted');
                } }, '🗑'))));
        const add = el('div', { class: 'car-card', title: 'Make one in the game\'s garage', onclick: () => play(picked, null), style: { display: 'grid', placeItems: 'center', minHeight: '160px' } },
            el('div', { style: { textAlign: 'center' } }, el('div', { style: { fontSize: '34px' } }, '＋'), 'New variation'));
        grid.replaceChildren(ownCard, ...cards, add);
    }

    window.addEventListener('focus', () => {
        if (!root.hidden) void reload();
    });
    render();
    return { reload };
}
