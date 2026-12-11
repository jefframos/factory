// The bike's level editor (`npm run editor` with GAME=bike): the character package's editor (games/character/web), run on
// bike's own levels (levels/*.json: the climb) with its own memory (editor-meta.json). Play opens the game (the dev
// server, :8000) on the level.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = process.env.EDITOR_PORT ? Number(process.env.EDITOR_PORT) : 4760;
const HERE = path.dirname(fileURLToPath(import.meta.url));
process.env.EDITOR_PORT = String(PORT);
process.env.EDITOR_LEVELS_DIR ??= path.join(HERE, '..', 'levels');
process.env.EDITOR_META ??= path.join(HERE, '..', 'editor-meta.json');
process.env.EDITOR_DEFAULT_LEVEL ??= 'climb';
process.env.EDITOR_TITLE ??= 'bike-editor';
// (Its city: the props' models (assets/models: picked, and the library's imported into assets/models/library), and
// its road tiles (game/city.json).)
process.env.EDITOR_MODELS_DIR ??= path.join(HERE, '..', 'assets', 'models');
process.env.EDITOR_CITY_KIT ??= path.join(HERE, '..', 'game', 'city.json');
await import('../../character/web/server.mjs');
