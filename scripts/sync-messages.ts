import {readFileSync, readdirSync, writeFileSync} from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";

// 增量合并上游 Intlayer 字典到 Registry 内置双语目录；不删除文件、不改写源码。
const root = process.cwd();
const sourceRoot = path.resolve(root, "../xiaolingtong-fe");
const messagesFile = path.join(root, "packages/registry/src/i18n/messages.ts");
const PACKAGES = ["ai", "ui", "file-preview", "api"];

function walk(dir: string): string[] {
  return readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

const declarations = {
  t: (locales: Record<string, unknown>) => ({
    locales: Object.fromEntries(Object.entries(locales).map(([key, value]) => [
      key, (value as {template?: unknown} | null)?.template ?? value,
    ])),
    ...(Object.values(locales).some(value => (value as {insert?: boolean} | null)?.insert) ? {insert: true} : {}),
  }),
  insert: (node: unknown) => typeof node === "string"
    ? {template: node, insert: true}
    : {...(node as object), insert: true},
};

const dictionaries = new Map<string, unknown>();
for (const pkg of PACKAGES) {
  const dir = path.join(sourceRoot, "packages", pkg, "src");
  for (const file of walk(dir).filter(file => file.endsWith(".content.ts"))) {
    const module = {exports: {} as {default?: {key?: string; content?: unknown}}};
    const code = ts.transpileModule(readFileSync(file, "utf8"), {
      compilerOptions: {module: ts.ModuleKind.CommonJS},
    }).outputText;
    try {
      vm.runInNewContext(code, {exports: module.exports, module, require: () => declarations});
    } catch (error) {
      throw new Error(`${file}: ${(error as Error).message}`);
    }
    const value = module.exports.default;
    if (value?.key) dictionaries.set(value.key, value.content);
  }
}

const sources = walk(path.join(root, "packages/registry/src"))
  .filter(file => /\.(?:tsx?)$/.test(file) && !file.endsWith("messages.ts"));
const used = new Set<string>();
for (const file of sources) {
  for (const match of readFileSync(file, "utf8").matchAll(/useAgentMessages\(["']([^"']+)["']\)/g)) used.add(match[1]!);
}

const text = readFileSync(messagesFile, "utf8");
const body = text.match(/export const messages = (\{[\s\S]*\}) as const;/)?.[1];
if (!body) throw new Error("无法解析 i18n/messages.ts");
const current = JSON.parse(body) as Record<string, unknown>;

let added = 0;
let updated = 0;
for (const key of [...used].sort()) {
  const dictionary = dictionaries.get(key);
  // Registry 自有的示例条目没有上游字典，保留既有内容。
  if (dictionary === undefined) {
    if (key in current) continue;
    throw new Error(`缺失上游字典 ${key}`);
  }
  if (!(key in current)) { current[key] = dictionary; added += 1; continue; }
  if (JSON.stringify(current[key]) !== JSON.stringify(dictionary)) { current[key] = dictionary; updated += 1; }
}
const missing = [...dictionaries.keys()].filter(key => !used.has(key));
const sorted = Object.fromEntries(Object.entries(current).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(messagesFile, `// 来源字典的增量转换；后续直接维护此双语数据\nexport const messages = ${JSON.stringify(sorted, null, 2)} as const;\n`);
console.log(`文案同步完成：新增 ${added}，更新 ${updated}，使用中 ${used.size}，未被引用 ${missing.length}`);
if (missing.length > 0) console.log(`未被引用的字典：${missing.join(", ")}`);
