# @jason1258t/mc-resources — API

Автономная библиотека чтения ресурсов Minecraft из jar-архивов и папок: слои ресурсов,
разрешение моделей и текстур, работа с состоянием блокстейтов, сбор спрайтов из атласов.
Реализована на чистом ESM (Node.js), без сторонних зависимостей и без привязки к структуре TFC.

## Поддерживаемые версии

- Node.js `>=20` (поле `engines` в package.json).
- Встроенные модули используются: `node:fs`, `node:path`, `node:zlib`.

## Канонические исходники

Поведение функции перенесено и адаптировано из эталонных исходников (только для чтения):

- `tfc-scripts/mcp/resources.mjs` — `resLoc`, `modelPath`, `texturePath`, `blockstatePath`,
  `findResource`, `readJsonRes`, `loadModel`, `resolveTexture`, `resolveFaceTexture`,
  `parseState`, `stateText`, `whenMatches`, `statePropsOf`, `pickVariant`, `atlasSprites`,
  `dirLayer`, `zipLayer`, `jarLayer`.
- `tfc-scripts/mcp/jars.mjs` — `zipEntries`, `zipRead` (чтение центрального каталога ZIP).

Оба файла находятся в репозитории `tfc-scripts` (каталог `mcp/`), не в этом пакете, и не
копируются в дистрибутив.

## Установка и точка входа

```json
{
  "dependencies": {
    "@jason1258t/mc-resources": "^0.1.0"
  }
}
```

```js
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
} from "@jason1258t/mc-resources";
```

В этом репозитории исходники живут в `src/` и могут быть запущены напрямую:

```bash
node src/index.mjs   # только проверка импортов; само по себе ничего не печатает
```

Сборка в `dist/` и публикация — отдельные этапы (см. задачи #863/#864). Пока `private: true`.

## Общая модель: слои

Ресурсы ищутся по списку **слоёв** в порядке приоритета: первый слой, где файл есть, побеждает.
Слой — объект:

```ts
{
  label: string,     // подпись для отладки и сообщений `from`
  kind: string,      // произвольная строка ('resourcepack', 'addon', 'kubejs', 'jar', 'minecraft', …)
  has(path: string): boolean,
  read(path: string): Buffer | null,
  list?(prefix: string): string[],   // опционально: перечислить файлы с префиксом
  which?(path: string): string | null, // опционально: откуда взят файл (для jar-слоёв)
}
```

Источники и порядок слоёв передаются потребителем явно. В пакете нет встроенных путей
`WORK` / `MODS` / `TFC_PACK_ROOT` / `instance/` / `tools/` / `kubejs`. KubeJS и ресурсы
аддонов — обычные входные слои, не встроенная логика поиска.

## fabrики слоёв

### dirLayer(label, root, kind)

Слой из папки на диске (корень содержит `assets/` и/или `data/`).

- `label: string` — подпись слоя.
- `root: string` — абсолютный путь к папке ресурсов.
- `kind: string` — произвольная строка.
- Возвращает объект слоя с `has`, `read`, `list`.

Пример:

```js
const pack = dirLayer("ресурспак Main", "/packs/main/assets", "resourcepack");
```

### zipLayer(label, file, kind)

Слой из ZIP/JAR-файла на диске. Оглавление кешируется по времени изменения файла.

- `label: string` — подпись слоя.
- `file: string` — путь к `.zip` или `.jar`.
- `kind: string` — произвольная строка.
- Возвращает объект слоя с `has`, `read`, `list`.

Пример:

```js
const jar = zipLayer("мод ee-extras", "/mods/ee-extras-2.30.0.jar", "jar");
```

### jarLayer(jar, options)

Слой из jar, переданного как `Buffer` (или путь, который потребитель прочитал сам).

- `jar: Buffer | string` — байты архива или путь.
- `options.label?: string` — подпись (по умолчанию `jar <путь/buffer>`).
- `options.kind?: string` — строка (по умолчанию `'jar'`).
- `options.fireAndForget?: boolean` — не кешировать оглавление (для одноразовых буферов).
- Возвращает объект слоя с `has`, `read`, `list`.

Пример:

```js
import fs from "node:fs";
const buf = fs.readFileSync("/mods/some-mod.jar");
const layer = jarLayer(buf, { label: "some-mod", kind: "jar" });
```

## Утилиты ресурсов

### resLoc(id, def = 'minecraft')

Разбирает идентификатор ресурса `ns:path` на `{ ns, path }`. Если двоеточия нет —
namespace по умолчанию `minecraft`.

```js
resLoc("tfc:block/stone"); // { ns: 'tfc', path: 'block/stone' }
resLoc("stone"); // { ns: 'minecraft', path: 'stone' }
resLoc("tfc:block/stone", "tfc"); // { ns: 'tfc', path: 'block/stone' }
```

### modelPath(id)

Путь к файлу модели: `assets/<ns>/models/<path>.json`.

```js
modelPath("tfc:block/stone"); // 'assets/tfc/models/block/stone.json'
```

### texturePath(id)

Путь к файлу текстуры: `assets/<ns>/textures/<path>.png`.

```js
texturePath("tfc:block/stone"); // 'assets/tfc/textures/block/stone.png'
```

### blockstatePath(id)

Путь к файлу блокстейта: `assets/<ns>/blockstates/<path>.json`.

```js
blockstatePath("tfc:block/stone"); // 'assets/tfc/blockstates/block/stone.json'
```

### findResource(layers, p)

Возвращает файл из первого слоя, где он есть: `{ data: Buffer, layer, from }` или `null`.

- `layers` — массив слоёв в порядке приоритета.
- `p` — относительный путь ресурса (например `assets/tfc/models/block/stone.json`).

### readJsonRes(layers, p)

Как `findResource`, но парсит содержимое как JSON (с снятием BOM). Возвращает
`{ ...r, json }` или `{ ...r, json: null, error }` при ошибке разбора.

```js
const r = readJsonRes(layers, blockstatePath("tfc:block/stone"));
if (r?.json) console.log(r.json.variants);
```

## Модели и текстуры

### loadModel(layers, id)

Загружает модель с цепочкой `parent`. Возвращает объект:

```ts
{
  id: string,
  chain: Array<{ id: string, from: string }>, // цепочка parent от корня к листу
  textures: Record<string, string>,          // слитые ссылки на текстуры
  elements: any[] | null,                    // элементы ближайшей модели
  display: Record<string, any>,              // слитые transform-блоки
  generated: boolean,                        // встроенная builtin/generated
  entity: boolean,                           // встроенная builtin/entity
  missing: string[],                         // не найденные модели в цепочке
  errors: string[],                          // ошибки (циклы parent, bad JSON)
  loader: string | null,                     // имя кастомного загрузчика (minecraft:model и т.п.)
  loaderJson: any | null,                    // поля загрузчика
  children: any | null,                      // дочерние модели загрузчика
  overrides: any[] | null,                   // переопределения ближайшей модели
}
```

Встроенные модели `builtin/generated`, `builtin/entity`, `builtin/missing` обрабатываются
без чтения файла.

### resolveTexture(textures, ref)

Разрешает ссылку на текстуру из карты текстур модели.

- `ref` начинается с `#` — lookup в `textures[ref.slice(1)]`; цепочки ссылок `#` поддерживаются
  (до 16 итераций, защита от циклов).
- Если результат — объект, берётся его поле `sprite`.
- Готовый `ResourceLocation` (строка без `#`) возвращается как есть.
- Возвращает строку или `null`.

### resolveFaceTexture(textures, ref)

Как `resolveTexture`, но для `faces.texture` блочной модели: если `ref` не начинается с `#`,
добавляется `#` перед поиском (по правилам `BlockModel.getMaterial`).

## Состояние блокстейтов

### parseState(s)

Строка состояния в объект свойств.

```js
parseState("facing=north,roll=false"); // { facing: 'north', roll: 'false' }
parseState(""); // {}
```

### stateText(st)

Объект свойств обратно в строку состояния.

```js
stateText({ facing: "north", roll: "false" }); // 'facing=north,roll=false'
```

### whenMatches(when, st)

Проверяет, подходит ли условие multipart `when` к состоянию `st`. Поддерживает `OR`/`AND`
массивы, отрицание через `!`, несколько значений через `|`.

```js
whenMatches({ facing: "north" }, { facing: "north" }); // true
whenMatches(
  { OR: [{ facing: "north" }, { facing: "south" }] },
  { facing: "south" },
); // true
whenMatches({ facing: "!north" }, { facing: "south" }); // true
whenMatches({ facing: "north|south" }, { facing: "east" }); // false
```

### statePropsOf(bs)

Свойства и значения, упомянутые в блокстейте: `Map(свойство → Set(значения))`.
Обходит `variants` и `multipart[].when`.

### pickVariant(bs, want)

Выбирает вариант(ы) модели блокстейта для состояния `want`. Возвращает
`{ key: string, parts: Array<{ model, x, y, uvlock }> }`.

Для `variants` подбирает ключ, чьи свойства совпадают с `want`. Для `multipart`
собирает подходящие по `when` части, свойства без значения берут первыми упомянутыми.

## Атласы / спрайты

### atlasSprites(layers)

Собирает множество спрайтов `ns:path` из всех атласов слоёв (`assets/<ns>/atlases/*.json`).
Учитывает источники типа `paletted_permutations` (текстуры, генерируемые игрой из палитры,
файла которых нет в архиве). Возвращает `Set<string>`.

```js
const sprites = atlasSprites(layers);
// sprites — Set<'tfc:item/wood/boat_acacia', …>
```

## ZIP / jar IO (автономная реализация)

### zipEntries(file)

Читает центральный каталог ZIP без распаковки всего архива. Поддерживает ZIP64 и методы
сжатия 0 (хранение) и 8 (deflate).

- `file: string | Buffer` — путь к архиву или буфер байтов.
- Возвращает `Array<{ name, method, csize, size, off }>` (записи без каталогов, заканчивающихся на `/`).

Вариант `zipEntries(file, { maxBytes })` включает строгое чтение обычного ZIP32: проверяет диапазоны и полный
центральный каталог до чтения записей, ограничивает байты каталога. В возвращаемой записи дополнительно есть
`flags` и `directoryOffset` для безопасного чтения; без опций структура записи не меняется.

### zipRead(file, entry, options?)

Читает содержимое одной записи ZIP.

- `file: string | Buffer` — источник архива.
- `entry` — объект записи из `zipEntries`.
- Возвращает `Buffer` с распакованными данными.

Для `zipRead(file, entry, { maxBytes })` нужна запись из ограниченного `zipEntries`: диапазон проверяется до
выделения памяти, предел применяется к сжатым и распакованным байтам, deflate ограничен также объявленным размером.
Ограниченный режим отвергает ZIP64, шифрование, многодисковые и неполные записи; CRC не проверяется.
Без опций сохраняется прежний путь, включая ZIP64.

## Ограничения и ?”

- Игровые/модовые ресурсы не включаются в пакет (см. `files` в package.json: `dist`, `README.md`, `LICENSE`, `NOTICE`).
- `readJsonRes` парсит только чистый JSON (после снятия BOM); комментарии в стиле GSON не поддерживаются.
- Нет встроенных путей к инстансу сборки TFC; список и порядок слоёв задаёт потребитель.
