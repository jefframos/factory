import { createHash } from 'node:crypto';
import { readFile, writeFile, rename, rm } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { META_API, VEHICLES_API } from './item-editor-meta';
import { parseVehicleCatalog } from '../vehicles/VehicleTypes';
import { ITEM_API, isRecord, parseCatalog, parseItem, validItemId, type ItemCatalog } from '../weapons/catalog';

class EditorError extends Error {
    constructor(public readonly status: number, message: string) { super(message); }
}

function requestItem(value: unknown) {
    try { return parseItem(value); }
    catch (error) { throw new EditorError(400, error instanceof Error ? error.message : 'Invalid item'); }
}

async function body(request: IncomingMessage, limit: number): Promise<Buffer> {
    const chunks: Buffer[] = [];
    let length = 0;
    for await (const chunk of request) {
        const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        length += bytes.length;
        if (length > limit) throw new EditorError(413, `Request exceeds ${limit / 1024 / 1024} MB`);
        chunks.push(bytes);
    }
    return Buffer.concat(chunks);
}

function validateGlb(bytes: Buffer): void {
    if (bytes.length < 20 || bytes.toString('ascii', 0, 4) !== 'glTF' || bytes.readUInt32LE(4) !== 2
        || bytes.readUInt32LE(8) !== bytes.length || bytes.readUInt32LE(16) !== 0x4e4f534a) {
        throw new EditorError(400, 'Import a valid, self-contained GLB 2.0 mesh');
    }
    const end = 20 + bytes.readUInt32LE(12);
    if (end > bytes.length) throw new EditorError(400, 'GLB JSON chunk is truncated');
    const json: unknown = JSON.parse(bytes.toString('utf8', 20, end));
    if (!isRecord(json) || !Array.isArray(json.meshes) || !json.meshes.length) throw new EditorError(400, 'The GLB contains no mesh');
    for (const resources of [json.buffers, json.images]) {
        if (resources === undefined) continue;
        if (!Array.isArray(resources) || resources.some((resource) => !isRecord(resource)
            || resource.uri !== undefined && (typeof resource.uri !== 'string' || !resource.uri.startsWith('data:')))) {
            throw new EditorError(400, 'Embed all textures and buffers in the GLB before importing');
        }
    }
    if (Array.isArray(json.extensionsUsed) && json.extensionsUsed.includes('KHR_draco_mesh_compression')) {
        throw new EditorError(400, 'Draco meshes are not supported here; export an uncompressed or Meshopt GLB');
    }
}

/** What the editors remember (editor-meta.json, shared with the level editor's server): a section each. */
const META_SECTIONS = ['level', 'tools'];

export function itemEditor(gameRoot: string): Plugin {
    const metaFile = resolve(gameRoot, 'editor-meta.json');
    const catalogFile = resolve(gameRoot, 'weapons', 'items.json');
    const assets = resolve(gameRoot, 'weapons', 'assets');
    let writing = false;
    const read = async () => {
        const bytes = await readFile(catalogFile);
        return { catalog: parseCatalog(JSON.parse(bytes.toString('utf8'))), revision: createHash('sha256').update(bytes).digest('hex') };
    };
    const save = async (catalog: ItemCatalog) => {
        const temporary = `${catalogFile}.tmp`;
        const bytes = `${JSON.stringify(catalog, null, 2)}\n`;
        const snapshot = { catalog: parseCatalog(catalog), revision: createHash('sha256').update(bytes).digest('hex') };
        try {
            await writeFile(temporary, bytes, 'utf8');
            await rename(temporary, catalogFile);
        } catch (error) {
            await rm(temporary, { force: true });
            throw error;
        }
        return snapshot;
    };
    const json = (response: ServerResponse, data: unknown, status = 200) => {
        response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        response.end(JSON.stringify(data));
    };
    return {
        name: 'character-item-editor',
        apply: 'serve',
        configureServer(server) {
            // (The vehicles: the Tool Studio's Vehicles mode reads and saves vehicles/vehicles.json.)
            const vehiclesFile = resolve(gameRoot, 'vehicles', 'vehicles.json');
            server.middlewares.use((request, response, next) => {
                const url = new URL(request.url ?? '/', 'http://127.0.0.1');
                if (url.pathname !== VEHICLES_API) return next();
                const handle = async () => {
                    if (request.method === 'GET') return json(response, parseVehicleCatalog(JSON.parse(await readFile(vehiclesFile, 'utf8'))));
                    if (request.method !== 'PUT') throw new EditorError(405, 'Method not allowed');
                    if (request.headers.origin !== `http://${request.headers.host}`) throw new EditorError(403, 'Save vehicles from the local Tool Studio');
                    let catalog;
                    try { catalog = parseVehicleCatalog(JSON.parse((await body(request, 1024 * 1024)).toString('utf8'))); }
                    catch (error) { throw new EditorError(400, error instanceof Error ? error.message : 'Bad vehicles'); }
                    const temporary = `${vehiclesFile}.tmp`;
                    await writeFile(temporary, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
                    await rename(temporary, vehiclesFile);
                    json(response, catalog);
                };
                handle().catch((error: unknown) => json(response, { error: error instanceof Error ? error.message : String(error) },
                    error instanceof EditorError ? error.status : 500));
            });
            server.middlewares.use((request, response, next) => {
                const url = new URL(request.url ?? '/', 'http://127.0.0.1');
                if (url.pathname !== META_API) return next();
                const section = url.searchParams.get('section') ?? '';
                const handle = async () => {
                    if (!META_SECTIONS.includes(section)) throw new EditorError(400, 'Bad meta section');
                    const meta: Record<string, unknown> = await readFile(metaFile, 'utf8').then((text) => JSON.parse(text) as Record<string, unknown>).catch(() => ({}));
                    if (request.method === 'GET') return json(response, meta[section] ?? {});
                    if (request.method !== 'PUT') throw new EditorError(405, 'Method not allowed');
                    if (request.headers.origin !== `http://${request.headers.host}`) throw new EditorError(403, 'Save meta from the local editor page');
                    const value: unknown = JSON.parse((await body(request, 64 * 1024)).toString('utf8'));
                    if (!isRecord(value)) throw new EditorError(400, 'Meta must be an object');
                    await writeFile(metaFile, `${JSON.stringify({ ...meta, [section]: value }, null, 2)}\n`, 'utf8');
                    json(response, { ok: true });
                };
                handle().catch((error: unknown) => json(response, { error: error instanceof Error ? error.message : String(error) },
                    error instanceof EditorError ? error.status : 500));
            });
            server.middlewares.use((request, response, next) => {
                const url = new URL(request.url ?? '/', 'http://127.0.0.1');
                if (url.pathname !== ITEM_API && !url.pathname.startsWith(`${ITEM_API}/assets/`)) return next();
                const handle = async () => {
                    if (request.method === 'GET') {
                        if (url.pathname === ITEM_API) return json(response, await read());
                        const name = url.pathname.slice(`${ITEM_API}/assets/`.length);
                        if (!/^[a-z][a-z0-9-]{0,63}\.glb$/.test(name)) throw new EditorError(400, 'Invalid mesh filename');
                        const bytes = await readFile(resolve(assets, name));
                        response.writeHead(200, { 'Content-Type': 'model/gltf-binary', 'Cache-Control': 'no-store' });
                        response.end(bytes);
                        return;
                    }
                    if (url.pathname !== ITEM_API || !['PUT', 'POST'].includes(request.method ?? '')) throw new EditorError(405, 'Method not allowed');
                    if (request.headers.origin !== `http://${request.headers.host}`) throw new EditorError(403, 'Save items from the local character editor page');
                    if (writing) throw new EditorError(409, 'Another item save is in progress; try again');
                    writing = true;
                    try {
                        const snapshot = await read();
                        if (request.headers['if-match'] !== snapshot.revision) throw new EditorError(409, 'The item catalog changed on disk. Reload before saving to avoid overwriting it.');
                        if (request.method === 'PUT') {
                            if (!request.headers['content-type']?.startsWith('application/json')) throw new EditorError(415, 'Save expects JSON');
                            const item = requestItem(JSON.parse((await body(request, 1024 * 1024)).toString('utf8')));
                            const index = snapshot.catalog.items.findIndex((entry) => entry.id === item.id);
                            if (index < 0 || snapshot.catalog.items[index].asset !== item.asset) throw new EditorError(400, 'Import a new mesh before saving a new item');
                            snapshot.catalog.items[index] = item;
                            return json(response, await save(snapshot.catalog));
                        }
                        const id = url.searchParams.get('id');
                        const label = url.searchParams.get('name');
                        const item = requestItem({
                            id, label, asset: `${id}.glb`, action: 'mine', hold: 'relaxed', speed: 1,
                            fit: { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 }, fits: {},
                        });
                        if (!validItemId(id) || snapshot.catalog.items.some((entry) => entry.id === id)) throw new EditorError(409, 'Choose a unique item ID');
                        const bytes = await body(request, 32 * 1024 * 1024);
                        validateGlb(bytes);
                        const file = resolve(assets, item.asset);
                        await writeFile(file, bytes, { flag: 'wx' });
                        snapshot.catalog.items.push(item);
                        let updated;
                        try {
                            updated = await save(snapshot.catalog);
                        } catch (error) {
                            await rm(file);
                            throw error;
                        }
                        json(response, updated, 201);
                    } finally {
                        writing = false;
                    }
                };
                void handle().catch((error: unknown) => {
                    server.config.logger.error(`Character item editor: ${error instanceof Error ? error.message : String(error)}`);
                    const status = error instanceof EditorError ? error.status : error instanceof SyntaxError ? 400 : 500;
                    json(response, { error: error instanceof Error ? error.message : 'Item editor failed' }, status);
                });
            });
        },
    };
}
