/**
 * Фабрики слоёв ресурсов Minecraft.
 *
 * Каждый слой — объект { label, kind, root?, jar?, has(p), read(p), list(prefix)?, which?(p) }.
 * Источники и порядок слоёв передаются явно параметрами (потребитель сам собирает список слоёв).
 * Нет встроенных путей WORK / MODS / TFC_PACK_ROOT / instance / tools / kubejs.
 *
 * Перенесено и адаптировано из tfc-scripts/mcp/resources.mjs (функции dirLayer, zipLayer, jarLayer).
 */

import fs from 'node:fs';
import path from 'node:path';
import { zipEntries, zipRead } from './zip.mjs';

const zipCache = new Map(); // файл → { mtime, byName }

/**
 * Слой из папки на диске (root содержит assets/ и/или data/).
 * label — подпись слоя, kind — произвольная строка (например 'resourcepack', 'addon', 'kubejs').
 */
export function dirLayer(label, root, kind) {
  return {
    label,
    kind,
    root,
    has: (p) => fs.existsSync(path.join(root, p)),
    read: (p) => {
      try {
        return fs.readFileSync(path.join(root, p));
      } catch {
        return null;
      }
    },
    list(prefix) {
      const out = [];
      const walk = (rel) => {
        const abs = path.join(root, rel);
        let names;
        try {
          names = fs.readdirSync(abs, { withFileTypes: true });
        } catch {
          return;
        }
        for (const d of names) {
          const r = rel ? `${rel}/${d.name}` : d.name;
          if (d.isDirectory()) walk(r);
          else out.push(r);
        }
      };
      walk(prefix.replace(/\/$/, ''));
      return out;
    },
  };
}

/**
 * Слой из zip/ jar-файла на диске с кешированием оглавления по времени изменения файла.
 * label — подпись, file — путь к .zip/.jar, kind — произвольная строка.
 */
export function zipLayer(label, file, kind) {
  const toc = () => {
    const mtime = fs.statSync(file).mtimeMs;
    let c = zipCache.get(file);
    if (!c || c.mtime !== mtime) {
      c = { mtime, byName: new Map(zipEntries(file).map((e) => [e.name, e])) };
      zipCache.set(file, c);
    }
    return c.byName;
  };
  return {
    label,
    kind,
    file,
    has: (p) => toc().has(p),
    read: (p) => {
      const e = toc().get(p);
      return e ? zipRead(file, e) : null;
    },
    list: (prefix) => [...toc().keys()].filter((n) => n.startsWith(prefix) && !n.endsWith('/')),
  };
}

/**
 * Слой из jar-мода, переданного как Buffer (или путь к файлу, прочитанный потребителем).
 * label — подпись, jar — Buffer с байтами архива или строка пути (потребитель читает файл сам),
 * kind — произвольная строка (например 'jar').
 * fireAndForget — если true, не кешировать оглавление (для одноразовых буферов).
 */
export function jarLayer(jar, { label = `jar ${typeof jar === 'string' ? jar : 'buffer'}`, kind = 'jar', fireAndForget = false } = {}) {
  let byName = null;
  let mtime = null;

  const ensureToc = () => {
    if (byName && !fireAndForget) return byName;
    const entries = Buffer.isBuffer(jar) ? zipEntries(jar) : zipEntries(jar);
    byName = new Map(entries.map((e) => [e.name, e]));
    return byName;
  };

  return {
    label,
    kind,
    jar,
    has: (p) => ensureToc().has(p),
    read: (p) => {
      const e = ensureToc().get(p);
      return e ? zipRead(jar, e) : null;
    },
    list: (prefix) =>
      [...ensureToc().keys()].filter((n) => n.startsWith(prefix) && !n.endsWith('/')),
  };
}
