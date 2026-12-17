/**
 * Автономное чтение центрального каталога ZIP (jar — это тоже ZIP).
 * Реализация на чистом Node.js ESM, без сторонних зависимостей.
 * Поддерживает обычные ZIP и ZIP64 (большие архивы), методы сжатия 0 (хранение) и 8 (deflate).
 * Источник байтов — файл на диске или Buffer (для вложенных jar).
 *
 * Экспортируемое API:
 *   zipEntries(file) -> Array<{ name, method, csize, size, off }>
 *   zipRead(file, entry) -> Buffer
 *
 * Перенесено и адаптировано из tfc-scripts/mcp/jars.mjs (функции zipEntries, zipRead),
 * без импортов WORK / MODS / TFC_PACK_ROOT / instance / tools / kubejs.
 */

import fs from 'node:fs';
import zlib from 'node:zlib';

const EOCD_SIG = 0x06054b50; // конец центрального каталога
const ZIP64_EOCD_SIG = 0x07064b50; // ZIP64locator
const CDH_SIG = 0x02014b50; // заголовок записи центрального каталога
const LFH_SIG = 0x04034b50; // локальный заголовок файла

const METHOD_STORED = 0;
const METHOD_DEFLATE = 8;

/** Источник байтов zip: файл на диске или Buffer. */
function source(src) {
  if (Buffer.isBuffer(src)) {
    return {
      size: src.length,
      read: (buf, pos) => src.copy(buf, 0, pos, pos + buf.length),
      close() {},
    };
  }
  const fd = fs.openSync(src, 'r');
  return {
    size: fs.fstatSync(fd).size,
    read: (buf, pos) => fs.readSync(fd, buf, 0, buf.length, pos),
    close: () => fs.closeSync(fd),
  };
}

/**
 * Записи архива: { name, method, csize, size, off }.
 * file — путь к файлу или Buffer.
 */
export function zipEntries(file) {
  const src = source(file);
  try {
    const size = src.size;
    const tailLen = Math.min(size, 65557);
    const tail = Buffer.alloc(tailLen);
    src.read(tail, size - tailLen);

    let eocd = -1;
    for (let i = tailLen - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === EOCD_SIG) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) {
      throw new Error(
        `${Buffer.isBuffer(file) ? 'вложенный jar' : typeof file === 'string' ? file : 'buffer'}: не zip`,
      );
    }

    let count = tail.readUInt16LE(eocd + 10);
    let cdSize = tail.readUInt32LE(eocd + 12);
    let cdOff = tail.readUInt32LE(eocd + 16);

    // ZIP64: если поля EOCD содержат 0xffffffff — читаем ZIP64 запись конца каталога.
    if ((cdOff === 0xffffffff || count === 0xffff) && eocd >= 20 && tail.readUInt32LE(eocd - 20) === ZIP64_EOCD_SIG) {
      const z = Buffer.alloc(56);
      src.read(z, Number(tail.readBigUInt64LE(eocd - 20 + 8)));
      count = Number(z.readBigUInt64LE(32));
      cdSize = Number(z.readBigUInt64LE(40));
      cdOff = Number(z.readBigUInt64LE(48));
    }

    const cd = Buffer.alloc(cdSize);
    src.read(cd, cdOff);

    const out = [];
    for (let p = 0; p + 46 <= cd.length && cd.readUInt32LE(p) === CDH_SIG; ) {
      const nameLen = cd.readUInt16LE(p + 28);
      const extraLen = cd.readUInt16LE(p + 30);
      const commentLen = cd.readUInt16LE(p + 32);
      const e = {
        name: cd.toString('utf8', p + 46, p + 46 + nameLen),
        method: cd.readUInt16LE(p + 10),
        csize: cd.readUInt32LE(p + 20),
        size: cd.readUInt32LE(p + 24),
        off: cd.readUInt32LE(p + 42),
      };
      // ZIP64: настоящие размеры и смещение — в доп. поле 0x0001.
      for (let x = p + 46 + nameLen; x + 4 <= p + 46 + nameLen + extraLen; ) {
        const id = cd.readUInt16LE(x);
        const len = cd.readUInt16LE(x + 2);
        if (id === 1) {
          let q = x + 4;
          for (const k of ['size', 'csize', 'off']) {
            if (e[k] === 0xffffffff) {
              e[k] = Number(cd.readBigUInt64LE(q));
              q += 8;
            }
          }
        }
        x += 4 + len;
      }
      if (!e.name.endsWith('/')) out.push(e);
      p += 46 + nameLen + extraLen + commentLen;
    }
    return out;
  } finally {
    src.close();
  }
}

/** Содержимое записи zip; file — путь к файлу или Buffer. */
export function zipRead(file, entry) {
  const src = source(file);
  try {
    const h = Buffer.alloc(30);
    src.read(h, entry.off);
    if (h.readUInt32LE(0) !== LFH_SIG) {
      throw new Error(`запись ${entry.name}: неверный локальный заголовок`);
    }
    const start = entry.off + 30 + h.readUInt16LE(26) + h.readUInt16LE(28);
    const data = Buffer.alloc(entry.csize);
    src.read(data, start);
    if (entry.method === METHOD_STORED) return data;
    if (entry.method === METHOD_DEFLATE) return zlib.inflateRawSync(data);
    throw new Error(`сжатие ${entry.method} не поддерживается`);
  } finally {
    src.close();
  }
}
