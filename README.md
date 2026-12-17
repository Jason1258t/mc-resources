# mc-resources

Чтение ресурсов Minecraft из jar и папок, слои ресурсов и разрешение моделей и текстур.

Имя npm-пакета: `@jason1258t/mc-resources`.

## Установка

Требуется Node.js >= 20 (см. поле `engines` в package.json). Пакет распространяется как чистый ESM, без сторонних зависимостей.

После публикации в npm:

```bash
npm i @jason1258t/mc-resources
```

## Пример использования

```js
import {
  dirLayer,
  zipLayer,
  texturePath,
  findResource,
  loadModel,
  resolveTexture,
} from "@jason1258t/mc-resources";
import fs from "node:fs";

// Слои в порядке приоритета: первый слой, в котором найден файл, побеждает.
// Источники и порядок задаёт потребитель; в пакете нет встроенных путей к
// WORK / MODS / TFC_PACK_ROOT и к структуре TFC.
const pack = dirLayer(
  "моя ресурс-пак",
  "/packs/my-pack/assets",
  "resourcepack",
);
const mod = zipLayer("example-mod", "/mods/example-1.0.0.jar", "mod");
const layers = [pack, mod];

// Найти ресурс в слоях и прочитать его
const stonePng = texturePath("minecraft:block/stone"); // assets/minecraft/textures/block/stone.png
const res = findResource(layers, stonePng);
if (res) {
  console.log("ресурс найден в слое", res.layer.label, "(", res.from, ")");
  // res.data — Buffer с содержимым файла
}

// Загрузить модель с цепочкой parent и разрешить текстуру стороны
const model = loadModel(layers, "minecraft:block/stone");
const side = resolveTexture(model.textures, "#side");
console.log("текстура стороны камня:", side);
```

## Документация

Полное описание API (слои, утилиты ресурсов, модели и текстуры, блокстейты, атласы, ZIP/jar IO) — в [описании API](https://github.com/Jason1258t/mc-resources/blob/main/docs/API.md).

Для метаданных JAR можно выбрать ограниченный ZIP32-режим: передайте `{ maxBytes }` в `zipEntries` и в `zipRead`.
Без опций обычный доступ к ресурсам и ZIP64 не меняется.

## Сборка

Исходники в `src/` собираются в `dist/` простым копированием `.mjs` файлов — чистый ESM, без транспиляции и без сторонних зависимостей:

```bash
npm run build
```

## Лицензия и происхождение кода

Наш код — MIT (свой), см. [LICENSE](LICENSE). Инвентаризация происхождения кода и лицензий — в [NOTICE](NOTICE). Сторонних зависимостей нет. Игровые и модовые ресурсы в пакет не включаются.

## Источник реализации

`src/` — канонический исходник: сборка копирует модули в `dist/`. Опубликованная `0.1.0` — исходная версия
совместимого API; история происхождения описана в SOURCE.md. Проверка поведения: `npm run check` на синтетических ресурсах.
История происхождения — [SOURCE.md](SOURCE.md). Подключение потребителей отслеживается в #865.
