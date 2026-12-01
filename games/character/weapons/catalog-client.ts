import { DEFAULT_CATALOG, ITEM_API, isRecord, parseCatalog, type CatalogSnapshot, type ItemDefinition } from './catalog';

export interface ItemEditorSession extends CatalogSnapshot { authoring: boolean }

async function snapshot(response: Response): Promise<CatalogSnapshot> {
    if (!response.headers.get('content-type')?.includes('application/json')) {
        throw new Error(`The item editor API returned HTTP ${response.status} without JSON. Open the standalone character editor on port 8010 to save or import items.`);
    }
    const data: unknown = await response.json();
    if (!response.ok) throw new Error(isRecord(data) && typeof data.error === 'string' ? data.error : `Item editor returned HTTP ${response.status}`);
    if (!isRecord(data) || typeof data.revision !== 'string') throw new Error('Item editor returned an invalid catalog response');
    return { catalog: parseCatalog(data.catalog), revision: data.revision };
}

export async function loadItems(): Promise<ItemEditorSession> {
    const preview = (): ItemEditorSession => ({ catalog: parseCatalog(DEFAULT_CATALOG), revision: '', authoring: false });
    if (!import.meta.env.DEV) return preview();
    const response = await fetch(ITEM_API, { cache: 'no-store' });
    // The factory's shared Vite server has no project-local authoring middleware.
    if (response.headers.get('content-type')?.includes('text/html') && (response.ok || response.status === 404)) return preview();
    return { ...await snapshot(response), authoring: true };
}

export async function saveItem(item: ItemDefinition, revision: string): Promise<CatalogSnapshot> {
    if (!import.meta.env.DEV) throw new Error('Saving to project files requires the local dev server');
    return snapshot(await fetch(ITEM_API, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': revision }, body: JSON.stringify(item),
    }));
}

export async function importItem(file: File, id: string, name: string, revision: string): Promise<CatalogSnapshot> {
    if (!import.meta.env.DEV) throw new Error('Importing meshes requires the local dev server');
    return snapshot(await fetch(`${ITEM_API}?id=${encodeURIComponent(id)}&name=${encodeURIComponent(name)}`, {
        method: 'POST', headers: { 'Content-Type': 'model/gltf-binary', 'If-Match': revision }, body: file,
    }));
}
