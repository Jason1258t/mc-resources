/**
 * Сборка автономного локального пакета: копирует src/*.mjs в dist/ без транспиляции.
 *
 * Восстановленный скрипт для локального пилота: канонические исходники пакета
 * отсутствовали в поставке 0.1.0, поэтому src/ получен побайтовым копированием
 * готового package/dist (см. NOTICE). Скрипт не меняет код по смыслу.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = path.join(root, "src");
const distDir = path.join(root, "dist");

const files = fs
  .readdirSync(srcDir, { withFileTypes: true })
  .filter((d) => d.isFile() && d.name.endsWith(".mjs"))
  .map((d) => d.name)
  .sort();

if (!files.length) throw new Error("в src/ нет .mjs файлов");

fs.mkdirSync(distDir, { recursive: true });
for (const name of files) {
  fs.copyFileSync(path.join(srcDir, name), path.join(distDir, name));
  console.log(`скопировано: src/${name} -> dist/${name}`);
}
