// Builds the site against a packed tarball.
//
//   pnpm --filter chavi-viz-site run build [path/to/chavi-viz-x.y.z.tgz]
//
// With no argument it packs the repo's root package first.
import { spawnSync } from "node:child_process";
import { readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { installTarball } from "./install-tarball.mjs";

const site = fileURLToPath(new URL("..", import.meta.url));
const root = path.resolve(site, "..");

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

let tarball = process.argv[2];
if (tarball === undefined) {
  // A folder of its own, emptied first, so the only tarball in it is this one.
  const packed = path.join(root, "packed", "site");
  rmSync(packed, { recursive: true, force: true });
  run("pnpm", ["pack", "--pack-destination", packed], root);
  tarball = path.join(packed, readdirSync(packed).find((name) => name.endsWith(".tgz")) ?? "");
} else {
  tarball = path.resolve(process.env.INIT_CWD ?? process.cwd(), tarball);
}

await installTarball(tarball);
run("pnpm", ["exec", "astro", "check"], site);
run("pnpm", ["exec", "astro", "build"], site);
run(process.execPath, [path.join(site, "scripts/check-dist.mjs")], site);
