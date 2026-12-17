/**
 * Сбор спрайтов из атласов ресурсов.
 *
 * Текстуры, которые атлас собирает при загрузке игры из палитры
 * (источник paletted_permutations: tfc:item/wood/boat + «_» + acacia → tfc:item/wood/boat_acacia)
 * — файла нет, а в игре текстура есть. Атласы всех паков и модов складываются, поэтому файлы
 * atlases/ читаются из каждого слоя, а не из первого.
 * Возвращает множество «ns:path».
 *
 * Перенесено и адаптировано из tfc-scripts/mcp/resources.mjs (функция atlasSprites),
 * без глобального jarIndex и без встроенных путей TFC. layers передаётся явно.
 */

import { resLoc } from './core.mjs';

/** Путь к файлу атласа: assets/<ns>/atlases/<name>.json. */
const isAtlas = (p) => /^assets\/[^/]+\/atlases\/[^/]+\.json$/.test(p);

/**
 * Собранные спрайты atlases по всем слоям: Set<'ns:path'>.
 * layers — массив слоёв в порядке приоритета.
 */
export function atlasSprites(layers) {
  const out = new Set();
  const add = (buf) => {
    let j;
    try {
      j = JSON.parse(buf.toString('utf8').replace(/^﻿/, ''));
    } catch {
      return;
    }
    for (const s of j?.sources ?? []) {
      if (String(s.type ?? '').replace(/^minecraft:/, '') !== 'paletted_permutations') continue;
      const sep = s.separator ?? '_';
      for (const t of s.textures ?? [])
        for (const k of Object.keys(s.permutations ?? {})) {
          const { ns, path: p } = resLoc(t);
          out.add(`${ns}:${p}${sep}${k}`);
        }
    }
  };
  for (const l of layers) {
    if (l.kind === 'jars' && l.list) {
      // Слой 'jars' с общей индексацией: перечисляем все ассет-пути этого слоя.
      for (const p of l.list('assets/')) if (isAtlas(p)) add(l.read(p) ?? Buffer.alloc(0));
    } else {
      for (const p of (l.list ? l.list('assets/') : [])) if (isAtlas(p)) add(l.read(p) ?? Buffer.alloc(0));
    }
  }
  return out;
}
