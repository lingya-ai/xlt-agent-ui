import {execFileSync} from "node:child_process";
import {existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import path from "node:path";

// 上游同步只读取提交快照，因此把同步点导出为本地目录，避免逐文件调用 git 与工作区脏改动干扰。
const PACKAGES = [
  "packages/ai/src",
  "packages/ui/src",
  "packages/file-preview/src",
  "packages/api/src",
  "packages/charts/src",
  "packages/search/src",
];

export function materialize(root: string, sourceRoot: string, ref: string): string {
  const target = path.join(root, "artifacts/upstream-src");
  const marker = path.join(target, ".ref");
  const stamp = `${ref}:${PACKAGES.join(",")}`;
  if (existsSync(marker) && readFileSync(marker, "utf8").trim() === stamp) return target;
  rmSync(target, {recursive: true, force: true});
  mkdirSync(target, {recursive: true});
  const archive = path.join(root, "artifacts/upstream-src.tar");
  const buffer = execFileSync("git", ["-C", sourceRoot, "archive", "--format=tar", ref, ...PACKAGES], {
    maxBuffer: 512 * 1024 * 1024,
  });
  writeFileSync(archive, buffer);
  execFileSync("tar", ["-xf", archive, "-C", target], {stdio: "ignore"});
  rmSync(archive, {force: true});
  writeFileSync(marker, `${stamp}\n`);
  return target;
}
