/**
 * Проверка поведения @jason1258t/mc-resources.
 *
 * Воспроизводимые проверки формата/поведения (не формальные тесты, не копирующие
 * реализацию), использующие пакет. Выводит PASS/FAIL для каждой проверки и
 * завершается с кодом 0 при успехе.
 *
 * Использование:
 *   node tests/verify.mjs <путь к корню пакета>
 *   # где <путь к корню пакета> — каталог, в котором лежит src/ и package.json
 */

import {
  dirLayer,
  zipLayer,
  jarLayer,
  resLoc,
  modelPath,
  texturePath,
  blockstatePath,
  findResource,
  readJsonRes,
  parseState,
  stateText,
  whenMatches,
  statePropsOf,
  pickVariant,
  loadModel,
  resolveTexture,
  resolveFaceTexture,
  atlasSprites,
  zipEntries,
  zipRead,
} from "../src/index.mjs";

import fs from "node:fs";
import path from "node:path";

const ROOT =
  process.argv[2] ||
  new URL(".", import.meta.url).pathname.replace(/\/tests$/, "");
const FIX = path.join(ROOT, "tests", "fixtures");

// --- Слои фикстур ---
const high = dirLayer(
  "high-priority pack",
  path.join(FIX, "layers", "high"),
  "resourcepack",
);
const low = dirLayer(
  "low-priority pack",
  path.join(FIX, "layers", "low"),
  "resourcepack",
);
const jar = zipLayer("test jar", path.join(FIX, "jar", "test.jar"), "jar");

// layers = [high, low]: high побеждает при равных путях
const layers = [high, low];

let passed = 0;
let failed = 0;

function check(name, fn) {
  try {
    const ok = fn();
    if (ok) {
      console.log(`PASS  ${name}`);
      passed++;
    } else {
      console.log(`FAIL  ${name}`);
      failed++;
    }
  } catch (e) {
    console.log(`FAIL  ${name} — threw: ${e.message}`);
    failed++;
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || "assertion failed");
  return true;
}

// =======================================================================
// 1. Приоритет слоёв: findResource / readJsonRes
// =======================================================================

check(
  "findResource: первый слой с файлом побеждает (high gewinnt для stone.json)",
  () => {
    const r = findResource(layers, modelPath("test:block/stone"));
    assert(r !== null, "stone.json должен находиться");
    assert(r.layer === high, `ожидался слой high, получен ${r.layer.label}`);
    assert(r.from === high.label, `from должен быть ${high.label}`);
    return true;
  },
);

check("findResource: файл только из high-слоя находится через high", () => {
  const r = findResource(layers, modelPath("test:block/ore"));
  assert(r !== null, "ore.json должен находиться (только в high)");
  assert(r.layer === high, `ожидался слой high, получен ${r.layer.label}`);
  return true;
});

check("findResource: отсутствующий файл возвращает null", () => {
  const r = findResource(layers, modelPath("test:block/does_not_exist"));
  assert(r === null, `ожидался null для отсутствующего файла, получен ${r}`);
  return true;
});

check(
  "readJsonRes: парсит JSON из первого слоя (high), текстуры из high",
  () => {
    const r = readJsonRes(layers, modelPath("test:block/stone"));
    assert(r !== null && r.json !== null, "JSON должен распарситься");
    assert(
      r.json.textures.all === "test:block/stone_high",
      `ожидалось stone_high, получено ${r.json.textures.all}`,
    );
    assert(r.layer === high, `ожидался слой high`);
    return true;
  },
);

check("readJsonRes: файл только из low возвращает JSON low", () => {
  const r = readJsonRes(layers, modelPath("test:block/ore"));
  assert(r !== null && r.json !== null, "ore.json должен распарситься");
  assert(
    r.json.textures.all === "test:block/ore",
    `ожидалось ore, получено ${r.json.textures.all}`,
  );
  return true;
});

check("readJsonRes: отсутствующий файл возвращает null", () => {
  const r = readJsonRes(layers, modelPath("test:block/missing"));
  assert(r === null, `ожидался null, получен ${JSON.stringify(r)}`);
  return true;
});

// =======================================================================
// 2. loadModel: цепочка parent, слияние текстур, elements, display,
//    generated/missing, циклы parent
// =======================================================================

check(
  "loadModel: цепочка parent от корня к листу (stone → chain_root → cube_all missing)",
  () => {
    const m = loadModel(layers, "test:block/stone");
    assert(
      m.chain.length >= 2,
      `цепочка должна содержать минимум 2 элемента, длина ${m.chain.length}`,
    );
    assert(
      m.chain[0].id === "test:block/stone",
      `первый элемент chain должен быть stone, получен ${m.chain[0].id}`,
    );
    assert(
      m.chain[m.chain.length - 1].id === "test:block/chain_root",
      `последний элемент chain должен быть chain_root, получен ${m.chain[m.chain.length - 1].id}`,
    );
    assert(
      m.missing.includes("minecraft:block/cube_all"),
      `missing должен содержать minecraft:block/cube_all`,
    );
    return true;
  },
);

check(
  "loadModel: слияние текстур (текстуры из ближайшей модели не перезаписываются родительскими)",
  () => {
    const m = loadModel(layers, "test:block/stone");
    assert(
      m.textures.all === "test:block/stone_high",
      `all должен быть stone_high, получен ${m.textures.all}`,
    );
    assert(
      m.textures.side === "test:block/side_high",
      `side должен быть side_high, получен ${m.textures.side}`,
    );
    // root_all из chain_root не перезаписывает all из stone (stone ближе)
    assert(
      "root_all" in m.textures === false ||
        m.textures.all === "test:block/stone_high",
      "all не должен быть перезаписан root_all",
    );
    return true;
  },
);

check(
  "loadModel: elements берутся из ближайшей модели (stone, не chain_root)",
  () => {
    const m = loadModel(layers, "test:block/stone");
    assert(
      Array.isArray(m.elements) && m.elements.length === 1,
      "elements должен быть массивом из 1 элемента",
    );
    assert(
      m.elements[0].name === "stone_elem",
      `имя элемента должно быть stone_elem, получено ${m.elements[0].name}`,
    );
    return true;
  },
);

check("loadModel: display сливается по ключам", () => {
  const m = loadModel(layers, "test:block/stone");
  assert(
    m.display.thirdperson !== undefined,
    "display.thirdperson должен существовать",
  );
  assert(
    JSON.stringify(m.display.thirdperson.rotation) ===
      JSON.stringify([10, 20, 30]),
    "rotation должен быть [10,20,30]",
  );
  return true;
});

check("loadModel: missing модели в цепочке (cube_all не найден)", () => {
  const m = loadModel(layers, "test:block/stone");
  assert(
    Array.isArray(m.missing) && m.missing.includes("minecraft:block/cube_all"),
    `missing должен содержать minecraft:block/cube_all, получен ${JSON.stringify(m.missing)}`,
  );
  return true;
});

check(
  "loadModel: полностью отсутствующая модель (цепочка пуста, модель в missing)",
  () => {
    const m = loadModel(layers, "test:block/does_not_exist");
    assert(
      m.missing.includes("test:block/does_not_exist"),
      `missing должен содержать test:block/does_not_exist, получен ${JSON.stringify(m.missing)}`,
    );
    assert(
      m.chain.length === 0,
      `chain должен быть пустым для отсутствующей модели, длина ${m.chain.length}`,
    );
    return true;
  },
);

check("loadModel: встроенная модель builtin/generated", () => {
  const m = loadModel(layers, "builtin/generated");
  assert(
    m.generated === true,
    `generated должен быть true, получен ${m.generated}`,
  );
  assert(m.entity === false, `entity должен быть false`);
  assert(m.chain.length === 1, `chain должен содержать 1 элемент`);
  assert(
    m.chain[0].id === "minecraft:builtin/generated",
    `id должен быть minecraft:builtin/generated`,
  );
  return true;
});

check("loadModel: встроенная модель builtin/entity", () => {
  const m = loadModel(layers, "builtin/entity");
  assert(m.entity === true, `entity должен быть true`);
  assert(m.generated === false, `generated должен быть false`);
  return true;
});

check("loadModel: цикл parent записывается в ошибки", () => {
  const m = loadModel(layers, "test:block/cycle_a");
  assert(
    m.errors.length > 0,
    `ошибки должны быть непустыми, получено ${JSON.stringify(m.errors)}`,
  );
  assert(
    m.errors.some((e) => e.includes("цикл parent")),
    `ошибка должна содержать 'цикл parent', получено ${JSON.stringify(m.errors)}`,
  );
  return true;
});

// =======================================================================
// 3. resolveTexture / resolveFaceTexture
// =======================================================================

check("resolveTexture: простая ссылка #side → textures.side", () => {
  const r = resolveTexture(
    { side: "test:block/stone_high", all: "test:block/all" },
    "#side",
  );
  assert(
    r === "test:block/stone_high",
    `ожидалось test:block/stone_high, получено ${r}`,
  );
  return true;
});

check("resolveTexture: цепочка ссылок #a → #b → значение", () => {
  const r = resolveTexture({ a: "#b", b: "test:block/chain" }, "#a");
  assert(r === "test:block/chain", `ожидалось test:block/chain, получено ${r}`);
  return true;
});

check("resolveTexture: готовый ResourceLocation возвращается как есть", () => {
  const r = resolveTexture({ side: "minecraft:block/stone" }, "#side");
  assert(
    r === "minecraft:block/stone",
    `ожидалось minecraft:block/stone, получено ${r}`,
  );
  return true;
});

check("resolveTexture: объект { sprite } возвращает поле sprite", () => {
  const r = resolveTexture(
    { side: { sprite: "test:block/sprite_tex" } },
    "#side",
  );
  assert(
    r === "test:block/sprite_tex",
    `ожидалось test:block/sprite_tex, получено ${r}`,
  );
  return true;
});

check("resolveTexture: неразрешимая ссылка возвращает null", () => {
  const r = resolveTexture({ side: "#missing" }, "#side");
  assert(r === null, `ожидался null, получено ${r}`);
  return true;
});

check(
  "resolveTexture: защита от цикла ссылок (16 итераций) возвращает null",
  () => {
    const textures = { a: "#b", b: "#a" };
    const r = resolveTexture(textures, "#a");
    assert(r === null, `цикл ссылок должен вернуть null, получено ${r}`);
    return true;
  },
);

check("resolveFaceTexture: ключ без # добавляет # перед поиском", () => {
  const r = resolveFaceTexture({ all: "test:block/stone_high" }, "all");
  assert(
    r === "test:block/stone_high",
    `ожидалось test:block/stone_high, получено ${r}`,
  );
  return true;
});

check("resolveFaceTexture: ключ с # работает как есть", () => {
  const r = resolveFaceTexture({ all: "test:block/stone_high" }, "#all");
  assert(
    r === "test:block/stone_high",
    `ожидалось test:block/stone_high, получено ${r}`,
  );
  return true;
});

check("resolveFaceTexture: нестрока возвращает null", () => {
  const r = resolveFaceTexture({ all: "x" }, 123);
  assert(r === null, `ожидался null, получено ${r}`);
  return true;
});

// =======================================================================
// 4. atlasSprites: сбор спрайтов из атласов всех слоёв, включая paletted_permutations
// =======================================================================

check("atlasSprites: возвращает Set строк ns:path", () => {
  const sprites = atlasSprites(layers);
  assert(
    sprites instanceof Set,
    `результат должен быть Set, получен ${typeof sprites}`,
  );
  return true;
});

check(
  "atlasSprites: paletted_permutations из high-слоя (acacia, birch, oak)",
  () => {
    const sprites = atlasSprites(layers);
    assert(
      sprites.has("test:block/wood_acacia"),
      `должен содержать test:block/wood_acacia`,
    );
    assert(
      sprites.has("test:block/wood_birch"),
      `должен содержать test:block/wood_birch`,
    );
    assert(
      sprites.has("test:block/wood_oak"),
      `должен содержать test:block/wood_oak`,
    );
    return true;
  },
);

check("atlasSprites: paletted_permutations из low-слоя (spruce)", () => {
  const sprites = atlasSprites(layers);
  assert(
    sprites.has("test:block/wood_spruce"),
    `должен содержать test:block/wood_spruce`,
  );
  return true;
});

// =======================================================================
// 5. Блокстейт: parseState / stateText / whenMatches / statePropsOf / pickVariant
// =======================================================================

check("parseState: строка в объект свойств", () => {
  const s = parseState("facing=north,roll=false");
  assert(
    s.facing === "north" && s.roll === "false",
    `ожидалось {facing:north, roll:false}, получено ${JSON.stringify(s)}`,
  );
  return true;
});

check("parseState: пустая строка возвращает {}", () => {
  const s = parseState("");
  assert(
    Object.keys(s).length === 0,
    `ожидался пустой объект, получен ${JSON.stringify(s)}`,
  );
  return true;
});

check("stateText: объект обратно в строку", () => {
  const t = stateText({ facing: "north", roll: "false" });
  assert(
    t === "facing=north,roll=false",
    `ожидалось 'facing=north,roll=false', получено '${t}'`,
  );
  return true;
});

check("whenMatches: точное совпадение", () => {
  assert(whenMatches({ facing: "north" }, { facing: "north" }) === true);
  assert(whenMatches({ facing: "north" }, { facing: "south" }) === false);
  return true;
});

check("whenMatches: OR массив", () => {
  assert(
    whenMatches(
      { OR: [{ facing: "north" }, { facing: "south" }] },
      { facing: "south" },
    ) === true,
  );
  assert(
    whenMatches(
      { OR: [{ facing: "north" }, { facing: "south" }] },
      { facing: "east" },
    ) === false,
  );
  return true;
});

check("whenMatches: отрицание !", () => {
  assert(whenMatches({ facing: "!north" }, { facing: "south" }) === true);
  assert(whenMatches({ facing: "!north" }, { facing: "north" }) === false);
  return true;
});

check("whenMatches: несколько значений через |", () => {
  assert(whenMatches({ facing: "north|south" }, { facing: "south" }) === true);
  assert(whenMatches({ facing: "north|south" }, { facing: "east" }) === false);
  return true;
});

check("whenMatches: пустое условие возвращает true", () => {
  assert(whenMatches(null, { facing: "north" }) === true);
  assert(whenMatches({}, { facing: "north" }) === true);
  return true;
});

const bsVariants = JSON.parse(
  fs.readFileSync(
    path.join(
      FIX,
      "layers",
      "high",
      "assets",
      "test",
      "blockstates",
      "stone.json",
    ),
    "utf8",
  ),
);

check("statePropsOf: варианты блокстейта", () => {
  const props = statePropsOf(bsVariants);
  assert(props.has("facing"), `statePropsOf должен содержать facing`);
  assert(
    props.get("facing").has("north") &&
      props.get("facing").has("south") &&
      props.get("facing").has("east"),
    `facing должен содержать north, south, east`,
  );
  assert(props.get("roll").has("true"), `roll должен содержать true`);
  return true;
});

check("pickVariant: вариант по точному совпадению facing=north", () => {
  const p = pickVariant(bsVariants, { facing: "north" });
  assert(
    p.key === "facing=north",
    `ключ должен быть facing=north, получен '${p.key}'`,
  );
  assert(
    p.parts.length === 1 && p.parts[0].model === "test:block/stone",
    `модель должна быть test:block/stone`,
  );
  assert(p.parts[0].x === 0, `x должен быть 0`);
  return true;
});

check("pickVariant: вариант по facing=south", () => {
  const p = pickVariant(bsVariants, { facing: "south" });
  assert(
    p.key === "facing=south",
    `ключ должен быть facing=south, получен '${p.key}'`,
  );
  assert(p.parts[0].x === 180, `x должен быть 180`);
  return true;
});

const bsMultipart = JSON.parse(
  fs.readFileSync(
    path.join(
      FIX,
      "layers",
      "high",
      "assets",
      "test",
      "blockstates",
      "multipart.json",
    ),
    "utf8",
  ),
);

check(
  "pickVariant multipart: facing=north подходит под when {facing: north}",
  () => {
    const p = pickVariant(bsMultipart, { facing: "north" });
    assert(
      p.parts.length >= 1,
      `должны быть части, получено ${p.parts.length}`,
    );
    assert(
      p.parts.some((part) => part.model === "test:block/stone"),
      `должна быть часть с моделью test:block/stone`,
    );
    return true;
  },
);

check(
  "pickVariant multipart: facing=south подходит под OR [south, east]",
  () => {
    const p = pickVariant(bsMultipart, { facing: "south" });
    assert(
      p.parts.some((part) => part.model === "test:block/ore"),
      `должна быть часть с моделью test:block/ore`,
    );
    return true;
  },
);

check("pickVariant multipart: !north подходит для south", () => {
  const p = pickVariant(bsMultipart, { facing: "south" });
  assert(
    p.parts.some((part) => part.model === "test:block/stone"),
    `при !north и facing=south должна быть часть test:block/stone`,
  );
  return true;
});

// =======================================================================
// 6. zipEntries / zipRead на синтетическом jar
// =======================================================================

const jarPath = path.join(FIX, "jar", "test.jar");

check("ограниченный ZIP32: прежний каталог и байты обычных записей", () => {
  const limits = { maxBytes: 1024 * 1024 };
  const old = zipEntries(jarPath);
  const bounded = zipEntries(jarPath, limits);
  assert(old.length === bounded.length, "длина обычного каталога сохранилась");
  for (const [i, entry] of bounded.entries()) {
    const { flags, directoryOffset, ...publicEntry } = entry;
    assert(
      JSON.stringify(old[i]) === JSON.stringify(publicEntry),
      "путь, метод и размеры не изменились",
    );
    assert(
      zipRead(jarPath, entry, limits).equals(zipRead(jarPath, old[i])),
      "содержимое не изменилось",
    );
  }
  return true;
});

check(
  "ограниченный ZIP32: исправный архив и запись не превышают предел",
  () => {
    const limits = { maxBytes: 1 };
    let catalogueRejected = false;
    try {
      zipEntries(jarPath, limits);
    } catch {
      catalogueRejected = true;
    }
    assert(catalogueRejected, "каталог не читается за пределом");
    const entry = zipEntries(jarPath, { maxBytes: 1024 * 1024 }).find(
      ({ size }) => size > 1,
    );
    assert(entry, "в fixtures есть полезная запись");
    let memberRejected = false;
    try {
      zipRead(jarPath, entry, limits);
    } catch {
      memberRejected = true;
    }
    assert(memberRejected, "запись не читается за пределом");
    return true;
  },
);

check("zipEntries: возвращает записи архива без каталогов", () => {
  const entries = zipEntries(jarPath);
  assert(
    Array.isArray(entries) && entries.length === 3,
    `ожидалось 3 записи, получено ${entries.length}`,
  );
  const names = entries.map((e) => e.name);
  assert(
    names.includes("assets/test/models/block/jar_only.json"),
    `должен содержать jar_only.json`,
  );
  assert(
    names.includes("assets/test/models/block/stone.json"),
    `должен содержать stone.json`,
  );
  assert(
    names.includes("assets/test/textures/block/stone_jar.png"),
    `должен содержать stone_jar.png`,
  );
  // Каталоги (заканчивающиеся на /) не включаются
  assert(!names.some((n) => n.endsWith("/")), `каталоги не должны включаться`);
  return true;
});

check("zipEntries: записи имеют нужные поля", () => {
  const entries = zipEntries(jarPath);
  const e = entries.find(
    (x) => x.name === "assets/test/models/block/jar_only.json",
  );
  assert(e !== undefined, "запись jar_only.json должна существовать");
  assert(
    typeof e.method === "number" && e.method === 8,
    `method должен быть 8 (deflate), получен ${e.method}`,
  );
  assert(
    typeof e.size === "number" && e.size > 0,
    `size должен быть положительным`,
  );
  assert(typeof e.csize === "number", `csize должен быть числом`);
  assert(typeof e.off === "number", `off должен быть числом`);
  return true;
});

check("zipRead: читает содержимое записи jar_only.json", () => {
  const entries = zipEntries(jarPath);
  const e = entries.find(
    (x) => x.name === "assets/test/models/block/jar_only.json",
  );
  const data = zipRead(jarPath, e);
  const json = JSON.parse(data.toString("utf8"));
  assert(
    json.textures.all === "test:block/jar_only_tex",
    `ожидалось jar_only_tex, получено ${json.textures.all}`,
  );
  return true;
});

check("zipRead: читает содержимое записи stone_jar.png", () => {
  const entries = zipEntries(jarPath);
  const e = entries.find(
    (x) => x.name === "assets/test/textures/block/stone_jar.png",
  );
  const data = zipRead(jarPath, e);
  assert(
    data.toString("utf8") === "PNG_JAR_STONE_DUMMY_BYTES",
    `содержимое не совпадает`,
  );
  return true;
});

check("zipLayer: слой из jar работает с findResource", () => {
  const jarLayers = [jar, high];
  const r = findResource(jarLayers, modelPath("test:block/jar_only"));
  assert(
    r !== null && r.layer === jar,
    `jar_only должен находиться в jar-слое`,
  );
  return true;
});

// =======================================================================
// Итог
// =======================================================================

console.log(`\n${"=".repeat(50)}`);
console.log(
  `Итого: ${passed} пройдено, ${failed} не пройдено из ${passed + failed}`,
);
console.log(`${"=".repeat(50)}`);

process.exit(failed > 0 ? 1 : 0);
