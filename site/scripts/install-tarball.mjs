// Puts a packed chavi-viz tarball into node_modules/chavi-viz. The package has
// no runtime dependencies, so unpacking it is the same as installing it. It is
// deliberately not a dependency in package.json: a `file:` tarball's integrity
// hash goes in the lockfile, and every source change would break a frozen
// install.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Where the tarball is unpacked, and so where the site imports the package from. */
export const installedPackage = fileURLToPath(
  new URL("../node_modules/chavi-viz", import.meta.url),
);

export async function installTarball(tarball) {
  const target = installedPackage;
  await rm(target, { recursive: true, force: true });
  await mkdir(target, { recursive: true });
  execFileSync("tar", ["-xzf", path.resolve(tarball), "-C", target, "--strip-components=1"]);
  const manifest = path.join(target, "package.json");
  if (!existsSync(manifest) || JSON.parse(readFileSync(manifest, "utf8")).name !== "chavi-viz") {
    throw new Error(`${tarball} is not a chavi-viz tarball.`);
  }
  return target;
}

// `node scripts/install-tarball.mjs <tarball>`, for CI jobs that type-check
// the site's sources without building it.
if (import.meta.main) {
  const [tarball] = process.argv.slice(2);
  if (tarball === undefined) throw new Error("Usage: install-tarball.mjs <tarball>");
  await installTarball(tarball);
}
