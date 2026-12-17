/**
 * Автономное чтение центрального каталога ZIP (jar — это тоже ZIP).
 * Реализация на чистом Node.js ESM, без сторонних зависимостей.
 * Поддерживает обычные ZIP и ZIP64 (большие архивы), методы сжатия 0 (хранение) и 8 (deflate).
 * Источник байтов — файл на диске или Buffer (для вложенных jar).
 *
 * Экспортируемое API:
 *   zipEntries(file, { maxBytes }?) -> Array<{ name, method, csize, size, off }>
 *   zipRead(file, entry, { maxBytes }?) -> Buffer
 *
 * Перенесено и адаптировано из tfc-scripts/mcp/jars.mjs (функции zipEntries, zipRead),
 * без импортов WORK / MODS / TFC_PACK_ROOT / instance / tools / kubejs.
 */

import fs from "node:fs";
import zlib from "node:zlib";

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
      regular: true,
      read: (buf, pos) => src.copy(buf, 0, pos, pos + buf.length),
      close() {},
    };
  }
  const fd = fs.openSync(src, "r");
  const stat = fs.fstatSync(fd);
  return {
    size: stat.size,
    regular: stat.isFile(),
    read: (buf, pos) => fs.readSync(fd, buf, 0, buf.length, pos),
    close: () => fs.closeSync(fd),
  };
}

function byteLimit(options) {
  if (options === undefined) return null;
  if (!Number.isSafeInteger(options.maxBytes) || options.maxBytes <= 0) {
    throw new TypeError("maxBytes — положительное целое число");
  }
  return options.maxBytes;
}

/** При заданном лимите проверяет диапазон до выделения и не принимает неполное чтение. */
function readRange(src, offset, length, bounded, end = src.size) {
  if (
    bounded &&
    (!Number.isSafeInteger(offset) ||
      offset < 0 ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      end > src.size ||
      offset > end ||
      length > end - offset)
  ) {
    throw new Error("Запись ZIP находится за пределами допустимых данных");
  }
  const bytes = Buffer.alloc(length);
  if (!bounded) src.read(bytes, offset);
  else {
    let read = 0;
    while (read < length) {
      const n = src.read(bytes.subarray(read), offset + read);
      if (!n) throw new Error("Не удалось прочитать запись ZIP целиком");
      read += n;
    }
  }
  return bytes;
}

/**
 * Записи архива: { name, method, csize, size, off }.
 * file — путь к файлу или Buffer. { maxBytes } включает строгий ZIP32 и ограничивает размер каталога.
 */
export function zipEntries(file, options) {
  const limit = byteLimit(options);
  const bounded = limit !== null;
  const src = source(file);
  try {
    if (bounded && !src.regular) throw new Error("Ожидался файл ZIP");
    const size = src.size;
    const tailLen = Math.min(size, 65557);
    const tail = readRange(src, size - tailLen, tailLen, bounded);

    let eocd = -1;
    for (let i = tailLen - 22; i >= 0; i--) {
      if (
        tail.readUInt32LE(i) === EOCD_SIG &&
        (!bounded || i + 22 + tail.readUInt16LE(i + 20) === tail.length)
      ) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) {
      throw new Error(
        `${Buffer.isBuffer(file) ? "вложенный jar" : typeof file === "string" ? file : "buffer"}: не zip`,
      );
    }

    let count = tail.readUInt16LE(eocd + 10);
    let cdSize = tail.readUInt32LE(eocd + 12);
    let cdOff = tail.readUInt32LE(eocd + 16);

    if (bounded) {
      if (
        tail.readUInt16LE(eocd + 4) ||
        tail.readUInt16LE(eocd + 6) ||
        count !== tail.readUInt16LE(eocd + 8) ||
        count === 0xffff ||
        cdSize === 0xffffffff ||
        cdOff === 0xffffffff
      ) {
        throw new Error("Для ограниченного чтения нужен обычный ZIP32");
      }
      if (cdSize > limit)
        throw new Error("Центральный каталог ZIP больше лимита");
    }

    // ZIP64: если поля EOCD содержат 0xffffffff — читаем ZIP64 запись конца каталога.
    if (
      (cdOff === 0xffffffff || count === 0xffff) &&
      eocd >= 20 &&
      tail.readUInt32LE(eocd - 20) === ZIP64_EOCD_SIG
    ) {
      const z = Buffer.alloc(56);
      src.read(z, Number(tail.readBigUInt64LE(eocd - 20 + 8)));
      count = Number(z.readBigUInt64LE(32));
      cdSize = Number(z.readBigUInt64LE(40));
      cdOff = Number(z.readBigUInt64LE(48));
    }

    const cd = readRange(src, cdOff, cdSize, bounded, size - tailLen + eocd);

    const out = [];
    let p = 0;
    let parsed = 0;
    while (
      (!bounded || parsed < count) &&
      p + 46 <= cd.length &&
      cd.readUInt32LE(p) === CDH_SIG
    ) {
      const nameLen = cd.readUInt16LE(p + 28);
      const extraLen = cd.readUInt16LE(p + 30);
      const commentLen = cd.readUInt16LE(p + 32);
      const e = {
        name: cd.toString("utf8", p + 46, p + 46 + nameLen),
        method: cd.readUInt16LE(p + 10),
        csize: cd.readUInt32LE(p + 20),
        size: cd.readUInt32LE(p + 24),
        off: cd.readUInt32LE(p + 42),
      };
      const next = p + 46 + nameLen + extraLen + commentLen;
      if (bounded) {
        if (
          next > cd.length ||
          cd.readUInt16LE(p + 34) ||
          [e.size, e.csize, e.off].includes(0xffffffff)
        ) {
          throw new Error(
            "Неподдерживаемая запись центрального каталога ZIP32",
          );
        }
        e.flags = cd.readUInt16LE(p + 8);
        e.directoryOffset = cdOff;
      }
      // ZIP64: настоящие размеры и смещение — в доп. поле 0x0001.
      for (
        let x = p + 46 + nameLen;
        !bounded && x + 4 <= p + 46 + nameLen + extraLen;
      ) {
        const id = cd.readUInt16LE(x);
        const len = cd.readUInt16LE(x + 2);
        if (id === 1) {
          let q = x + 4;
          for (const k of ["size", "csize", "off"]) {
            if (e[k] === 0xffffffff) {
              e[k] = Number(cd.readBigUInt64LE(q));
              q += 8;
            }
          }
        }
        x += 4 + len;
      }
      if (!e.name.endsWith("/")) out.push(e);
      p = next;
      parsed++;
    }
    if (bounded && parsed !== count)
      throw new Error("Центральный каталог ZIP не прочитан полностью");
    return out;
  } finally {
    src.close();
  }
}

/** { maxBytes } ограничивает сжатые и распакованные байты; нужна запись из ограниченного zipEntries. */
export function zipRead(file, entry, options) {
  const limit = byteLimit(options);
  const bounded = limit !== null;
  if (
    bounded &&
    (!Number.isSafeInteger(entry.directoryOffset) ||
      !Number.isInteger(entry.flags) ||
      entry.flags & 1 ||
      !Number.isSafeInteger(entry.size) ||
      entry.size < 0 ||
      entry.size > limit ||
      !Number.isSafeInteger(entry.csize) ||
      entry.csize < 0 ||
      entry.csize > limit ||
      (entry.method !== METHOD_STORED && entry.method !== METHOD_DEFLATE))
  ) {
    throw new Error("Запись ZIP за пределами лимита или не поддерживается");
  }
  const src = source(file);
  try {
    if (bounded && !src.regular) throw new Error("Ожидался файл ZIP");
    const h = readRange(src, entry.off, 30, bounded, entry.directoryOffset);
    if (
      h.readUInt32LE(0) !== LFH_SIG ||
      (bounded && (h.readUInt16LE(6) & 1 || h.readUInt16LE(8) !== entry.method))
    ) {
      throw new Error(`запись ${entry.name}: неверный локальный заголовок`);
    }
    const start = entry.off + 30 + h.readUInt16LE(26) + h.readUInt16LE(28);
    const data = readRange(
      src,
      start,
      entry.csize,
      bounded,
      entry.directoryOffset,
    );
    let output;
    if (entry.method === METHOD_STORED) output = data;
    else if (entry.method === METHOD_DEFLATE) {
      output = bounded
        ? zlib.inflateRawSync(data, {
            maxOutputLength: Math.max(entry.size, 1),
          })
        : zlib.inflateRawSync(data);
    } else throw new Error(`сжатие ${entry.method} не поддерживается`);
    if (bounded && output.length !== entry.size)
      throw new Error("Размер записи ZIP не совпадает с заявленным");
    return output;
  } finally {
    src.close();
  }
}
