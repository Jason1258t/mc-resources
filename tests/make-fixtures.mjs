/**
 * Генератор синтетических fixtures для проверок mc-resources.
 * Не использует игровые/модовые ресурсы и сеть: все файлы и zip создаются локально.
 *
 * Использование:
 *   node package/tests/make-fixtures.mjs [каталог-fixtures]
 * По умолчанию: package/tests/fixtures
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++)
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Минимальный писатель zip: записи { name, data, method } (0 — stored, 8 — deflate).
 * Формат совместим с центральным каталогом, который читают zipEntries/zipRead.
 */
export function makeZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const dosTime = 0;
  const dosDate = (1 << 5) | 1; // 1980-01-01

  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const raw = Buffer.isBuffer(entry.data)
      ? entry.data
      : Buffer.from(String(entry.data), "utf8");
    const method = entry.method ?? 8;
    if (method !== 0 && method !== 8)
      throw new Error(`неподдерживаемый метод ${method}`);
    const body = method === 8 ? zlib.deflateRawSync(raw) : raw;
    const crc = crc32(raw);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, name, body);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, name);

    offset += local.length + name.length + body.length;
  }

  const localBlock = Buffer.concat(localParts);
  const centralBlock = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBlock.length, 12);
  eocd.writeUInt32LE(localBlock.length, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([localBlock, centralBlock, eocd]);
}

function write(root, rel, content) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (Buffer.isBuffer(content)) fs.writeFileSync(file, content);
  else if (typeof content === "string") fs.writeFileSync(file, content, "utf8");
  else fs.writeFileSync(file, `${JSON.stringify(content, null, 2)}\n`, "utf8");
}

/**
 * Создаёт синтетические fixtures в root.
 * Формат совпадает с тем, что ожидает verify-original.mjs.
 */
export function createFixtures(root) {
  fs.mkdirSync(root, { recursive: true });
  const high = path.join(root, "layers", "high");
  const low = path.join(root, "layers", "low");

  // --- high-priority pack ---
  write(high, "assets/test/models/block/stone.json", {
    parent: "test:block/chain_root",
    textures: {
      all: "test:block/stone_high",
      side: "test:block/side_high",
    },
    elements: [{ name: "stone_elem", from: [0, 0, 0], to: [16, 16, 16] }],
    display: {
      thirdperson: { rotation: [10, 20, 30] },
    },
  });
  write(high, "assets/test/models/block/chain_root.json", {
    parent: "minecraft:block/cube_all",
    textures: {
      all: "test:block/root_all",
      side: "test:block/side_root",
    },
    elements: [{ name: "root_elem" }],
    display: {
      thirdperson: { rotation: [90, 90, 90] },
      gui: { rotation: [0, 0, 0] },
    },
  });
  write(high, "assets/test/models/block/ore.json", {
    textures: { all: "test:block/ore" },
  });
  write(high, "assets/test/models/block/cycle_a.json", {
    parent: "test:block/cycle_b",
  });
  write(high, "assets/test/models/block/cycle_b.json", {
    parent: "test:block/cycle_a",
  });

  write(high, "assets/test/blockstates/stone.json", {
    variants: {
      "facing=north": { model: "test:block/stone", x: 0 },
      "facing=south": { model: "test:block/stone", x: 180 },
      "facing=east,roll=true": { model: "test:block/stone", x: 90, y: 90 },
    },
  });
  write(high, "assets/test/blockstates/multipart.json", {
    multipart: [
      { when: { facing: "north" }, apply: { model: "test:block/stone" } },
      {
        when: { OR: [{ facing: "south" }, { facing: "east" }] },
        apply: { model: "test:block/ore" },
      },
      { when: { facing: "!north" }, apply: { model: "test:block/stone" } },
    ],
  });

  write(high, "assets/test/atlases/blocks.json", {
    sources: [
      {
        type: "minecraft:paletted_permutations",
        textures: ["test:block/wood"],
        separator: "_",
        permutations: { acacia: "a", birch: "b", oak: "o" },
      },
      { type: "minecraft:single", resource: "test:block/ignored" },
    ],
  });

  write(high, "assets/test/textures/block/stone_high.png", "PNG_HIGH_DUMMY");
  write(high, "assets/test/textures/block/side_high.png", "PNG_SIDE_DUMMY");

  // --- low-priority pack ---
  write(low, "assets/test/models/block/stone.json", {
    parent: "test:block/chain_root",
    textures: {
      all: "test:block/stone_low",
      side: "test:block/side_low",
    },
    elements: [{ name: "low_elem" }],
    display: {
      thirdperson: { rotation: [1, 2, 3] },
    },
  });
  write(low, "assets/test/models/block/chain_root.json", {
    parent: "minecraft:block/cube_all",
    textures: { all: "test:block/root_low" },
  });
  write(low, "assets/test/atlases/blocks.json", {
    sources: [
      {
        type: "paletted_permutations",
        textures: ["test:block/wood"],
        permutations: { spruce: "s" },
      },
    ],
  });

  // --- synthetic jar (3 file entries, deflate) ---
  const jarDir = path.join(root, "jar");
  fs.mkdirSync(jarDir, { recursive: true });
  const jar = makeZip([
    {
      name: "assets/test/models/block/jar_only.json",
      data: JSON.stringify({ textures: { all: "test:block/jar_only_tex" } }),
      method: 8,
    },
    {
      name: "assets/test/models/block/stone.json",
      data: JSON.stringify({ textures: { all: "test:block/stone_jar" } }),
      method: 8,
    },
    {
      name: "assets/test/textures/block/stone_jar.png",
      data: "PNG_JAR_STONE_DUMMY_BYTES",
      method: 8,
    },
  ]);
  fs.writeFileSync(path.join(jarDir, "test.jar"), jar);

  // Дополнительный zip со stored-записью для проверки установленного tgz.
  const mixed = makeZip([
    {
      name: "assets/mix/models/block/stored.json",
      data: JSON.stringify({ textures: { all: "mix:block/stored" } }),
      method: 0,
    },
    {
      name: "assets/mix/atlases/extra.json",
      data: JSON.stringify({
        sources: [
          {
            type: "paletted_permutations",
            textures: ["mix:block/gem"],
            separator: "-",
            permutations: { red: "r" },
          },
        ],
      }),
      method: 8,
    },
  ]);
  fs.writeFileSync(path.join(jarDir, "mixed.zip"), mixed);

  return root;
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root =
    process.argv[2] ??
    path.join(
      path.resolve(path.dirname(fileURLToPath(import.meta.url))),
      "fixtures",
    );
  createFixtures(root);
  console.log(`Синтетические fixtures созданы: ${root}`);
}
