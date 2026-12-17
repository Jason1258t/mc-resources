/**
 * Загрузка модели с цепочкой parent и разрешение текстур.
 *
 * Перенесено и адаптировано из tfc-scripts/mcp/resources.mjs:
 *   loadModel, resolveTexture, resolveFaceTexture.
 */

import { readJsonRes, modelPath, resLoc } from './core.mjs';

const BUILTIN = new Set(['builtin/generated', 'builtin/entity', 'builtin/missing']);

/**
 * Модель с цепочкой parent:
 *   { id, chain: [{ id, from }], textures (слитые), elements (ближайшие), display (слитые по ключу),
 *     generated (предмет из слоёв текстур), entity (рисуется кодом), missing: [id],
 *     errors: [], loader, loaderJson, children, overrides }.
 * layers — массив слоёв в порядке приоритета.
 */
export function loadModel(layers, id) {
  const out = {
    id,
    chain: [],
    textures: {},
    elements: null,
    display: {},
    generated: false,
    entity: false,
    missing: [],
    errors: [],
    loader: null,
    loaderJson: null,
    children: null,
    overrides: null,
  };
  let cur = id;
  const seen = new Set();
  while (cur) {
    const { ns, path: p } = resLoc(cur);
    const key = `${ns}:${p}`;
    if (seen.has(key)) {
      out.errors.push(`цикл parent на ${key}`);
      break;
    }
    seen.add(key);
    if (BUILTIN.has(p) && ns === 'minecraft') {
      out.chain.push({ id: key, from: 'встроенная' });
      if (p === 'builtin/generated') out.generated = true;
      if (p === 'builtin/entity') out.entity = true;
      break;
    }
    const r = readJsonRes(layers, modelPath(key));
    if (!r) {
      out.missing.push(key);
      break;
    }
    out.chain.push({ id: key, from: r.from });
    if (!r.json) {
      out.errors.push(`${key}: JSON не разобрался (${r.error})`);
      break;
    }
    const m = r.json;
    for (const [k, v] of Object.entries(m.textures ?? {})) if (!(k in out.textures)) out.textures[k] = v;
    if (!out.elements && Array.isArray(m.elements)) out.elements = m.elements;
    for (const [k, v] of Object.entries(m.display ?? {})) if (!(k in out.display)) out.display[k] = v;
    if (!out.overrides && Array.isArray(m.overrides)) out.overrides = m.overrides;
    if (!out.loader && m.loader) {
      out.loader = m.loader;
      out.loaderJson = m;
      if (m.children) out.children = m.children;
    }
    cur = typeof m.parent === 'string' ? m.parent : null;
  }
  return out;
}

/**
 * Текстура по ссылке модели: «#side» → textures.side; готовый ResourceLocation остаётся как есть.
 * Поддерживает цепочки до 16 ссылок. Если ссылка ведёт на объект { sprite }, возвращаетその sprite.
 */
export function resolveTexture(textures, ref) {
  let r = ref;
  for (let i = 0; i < 16 && typeof r === 'string' && r.startsWith('#'); i++) r = textures[r.slice(1)];
  if (r && typeof r === 'object') r = r.sprite;
  return typeof r === 'string' && !r.startsWith('#') ? r : null;
}

/** faces.texture — ключ textures с «#» или без него, по правилам BlockModel.getMaterial. */
export function resolveFaceTexture(textures, ref) {
  if (typeof ref !== 'string') return null;
  return resolveTexture(textures, ref.startsWith('#') ? ref : `#${ref}`);
}
