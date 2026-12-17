/**
 * @jason1258t/mc-resources — точка входа public API.
 *
 * Читает ресурсы Minecraft из jar и папок, слои ресурсов, разрешает модели и текстуры.
 * Автономная реализация на чистом ESM, без сторонних зависимостей и без привязки к структуре TFC.
 *
 * Канонические исходники (эталон поведения, только для чтения):
 *   - /var/lib/ocworker/agent/projects/tfc-scripts/mcp/resources.mjs
 *   - /var/lib/ocworker/agent/projects/tfc-scripts/mcp/jars.mjs   (zipEntries, zipRead)
 *
 * Имена функций и семантика сохранены близко к оригиналу. Источники слоёв и их порядок
 * передаются потребителем явно; в пакете нет вbuilt-in путей WORK / MODS /
 * TFC_PACK_ROOT / instance / tools / kubejs и нет игровых/модовых ресурсов.
 */

// --- ZIP / jar IO (автономная реализация центрального каталога ZIP)
export { zipEntries, zipRead } from './zip.mjs';

// --- Фабрики слоёв ресурсов
export { dirLayer, zipLayer, jarLayer } from './layers.mjs';

// --- Имена ресурсов и пути
export { resLoc, modelPath, texturePath, blockstatePath } from './core.mjs';

// --- Поиск по слоям и чтение JSON
export { findResource, readJsonRes } from './core.mjs';

// --- Состояние блокстейтов
export {
  parseState,
  stateText,
  whenMatches,
  statePropsOf,
  pickVariant,
} from './core.mjs';

// --- Модели и текстуры
export { loadModel, resolveTexture, resolveFaceTexture } from './models.mjs';

// --- Атласы / спрайты
export { atlasSprites } from './atlas.mjs';
