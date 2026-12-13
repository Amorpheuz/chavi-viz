// The release scripts run as real processes against a real git remote. Only
// npm is a stand-in, since the registry is the one thing a test can't own.
import { execFileSync, spawnSync, type SpawnSyncReturns } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";

const scripts = fileURLToPath(new URL("../../scripts/", import.meta.url));

// `versions/<spec>` holds what `npm view chavi-viz@<spec> version` prints, and
// approving a staged version starts serving the one named in `approve-serves`.
// Every call also prints `stderr`, when it exists, to stderr.
const stubNpm = `#!/bin/sh
echo "$*" >> "$NPM_STATE/log"
if [ -f "$NPM_STATE/stderr" ]; then cat "$NPM_STATE/stderr" >&2; fi
case "$1 $2" in
  "view chavi-viz@"*)
    spec=\${2#chavi-viz@}
    if [ -f "$NPM_STATE/versions/$spec" ]; then
      cat "$NPM_STATE/versions/$spec"
    else
      echo "npm error code E404" >&2
      exit 1
    fi
    ;;
  "stage list") cat "$NPM_STATE/staged.json" ;;
  "stage approve")
    if [ -f "$NPM_STATE/approve-serves" ]; then
      served=$(cat "$NPM_STATE/approve-serves")
      echo "$served" > "$NPM_STATE/versions/$served"
    fi
    ;;
esac
`;

let root: string;
let work: string;
let npmState: string;
let outputFile: string;
let env: NodeJS.ProcessEnv;

function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: work, env, encoding: "utf8", stdio: "pipe" }).trim();
}

function commit(message: string): string {
  git("commit", "--allow-empty", "-m", message);
  return git("rev-parse", "HEAD");
}

function release(version: string): string {
  const sha = commit(`chore: release ${version}`);
  git("tag", `v${version}`);
  git("push", "origin", "main", `v${version}`);
  return sha;
}

function run(script: string, ...args: string[]): SpawnSyncReturns<string> {
  return spawnSync(join(scripts, script), args, { cwd: work, env, encoding: "utf8" });
}

function npmServes(spec: string, version: string): void {
  writeFileSync(join(npmState, "versions", spec), `${version}\n`);
}

function npmCalls(): string[] {
  const log = join(npmState, "log");
  return existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [];
}

function remoteDocsLive(): string | undefined {
  const line = git("ls-remote", "origin", "refs/heads/docs-live");
  return line === "" ? undefined : line.split("\t")[0];
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "chavi-release-"));
  work = join(root, "work");
  npmState = join(root, "npm");
  outputFile = join(root, "github-output");
  const bin = join(root, "bin");
  mkdirSync(join(npmState, "versions"), { recursive: true });
  mkdirSync(bin);
  mkdirSync(work);
  writeFileSync(join(bin, "npm"), stubNpm);
  // Waiting for the registry is real time a test shouldn't spend.
  writeFileSync(join(bin, "sleep"), "#!/bin/sh\n");
  chmodSync(join(bin, "npm"), 0o755);
  chmodSync(join(bin, "sleep"), 0o755);
  env = {
    ...process.env,
    PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`,
    NPM_STATE: npmState,
    GITHUB_OUTPUT: outputFile,
    // Keeps the developer's git config, commit signing included, out of it.
    GIT_CONFIG_GLOBAL: join(root, "gitconfig"),
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "Test",
    GIT_AUTHOR_EMAIL: "test@example.com",
    GIT_COMMITTER_NAME: "Test",
    GIT_COMMITTER_EMAIL: "test@example.com",
  };
  execFileSync("git", ["init", "--bare", "--initial-branch=main", join(root, "remote.git")], {
    env,
    stdio: "pipe",
  });
  git("init", "--initial-branch=main");
  git("remote", "add", "origin", join(root, "remote.git"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("sync-docs-live.sh", () => {
  test("fast-forwards docs-live to the tag of npm's latest", () => {
    const sha = release("0.1.0");
    npmServes("latest", "0.1.0");

    const result = run("sync-docs-live.sh");

    expect(result.status, result.stderr).toBe(0);
    expect(remoteDocsLive()).toBe(sha);
    expect(readFileSync(outputFile, "utf8")).toContain("moved=true");
    expect(result.stdout).toContain("waits for your approval");
  });

  test("leaves docs-live alone when npm's latest is not a plain version", () => {
    release("0.1.0");
    npmServes("latest", "0.1");

    const result = run("sync-docs-live.sh");

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("not a plain version");
    expect(remoteDocsLive()).toBeUndefined();
  });

  test("leaves docs-live alone without failing when npm's latest has no tag", () => {
    release("0.1.0");
    git("tag", "v0.2.0");
    npmServes("latest", "0.2.0");

    const result = run("sync-docs-live.sh");

    expect(result.status, result.stderr).toBe(0);
    expect(remoteDocsLive()).toBeUndefined();
  });

  test("fails when an explicitly named version has no tag on the remote", () => {
    release("0.1.0");
    git("tag", "v0.2.0");

    const result = run("sync-docs-live.sh", "0.2.0");

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("v0.2.0");
    expect(remoteDocsLive()).toBeUndefined();
  });

  test("refuses a tag whose commit is not on main", () => {
    release("0.1.0");
    git("switch", "-c", "elsewhere");
    commit("chore: never merged");
    git("tag", "v0.2.0");
    git("push", "origin", "v0.2.0");
    npmServes("latest", "0.2.0");

    const result = run("sync-docs-live.sh");

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("not on main");
    expect(remoteDocsLive()).toBeUndefined();
  });

  test("reports no move when docs-live is already at the release", () => {
    const sha = release("0.1.0");
    git("push", "origin", `${sha}:refs/heads/docs-live`);
    npmServes("latest", "0.1.0");

    const result = run("sync-docs-live.sh");

    expect(result.status, result.stderr).toBe(0);
    expect(remoteDocsLive()).toBe(sha);
    expect(existsSync(outputFile)).toBe(false);
    expect(result.stdout).toContain("If its deploy is still waiting, approve it");
    expect(result.stdout).not.toContain("waits for your approval");
  });

  test("will not overwrite a docs-live that has diverged", () => {
    release("0.1.0");
    git("switch", "-c", "stray");
    const stray = commit("docs: pushed straight to docs-live");
    git("push", "origin", "stray:docs-live");
    git("switch", "main");
    release("0.2.0");
    npmServes("latest", "0.2.0");

    const result = run("sync-docs-live.sh");

    expect(result.status).not.toBe(0);
    expect(remoteDocsLive()).toBe(stray);
  });

  test("reads the version from npm's output, not its warnings", () => {
    const sha = release("0.1.0");
    npmServes("latest", "0.1.0");
    writeFileSync(join(npmState, "stderr"), "npm warn config something is deprecated\n");

    const result = run("sync-docs-live.sh");

    expect(result.status, result.stderr).toBe(0);
    expect(remoteDocsLive()).toBe(sha);
  });

  test("does nothing before the package exists on npm", () => {
    release("0.1.0");

    const result = run("sync-docs-live.sh");

    expect(result.status, result.stderr).toBe(0);
    expect(remoteDocsLive()).toBeUndefined();
  });
});

describe("approve-release.sh", () => {
  const stagedEntries = (version: string) => [
    { id: "11111111-1111-4111-8111-111111111111", packageName: "other", version },
    { id: "22222222-2222-4222-8222-222222222222", packageName: "chavi-viz", version: "9.9.9" },
    { id: "33333333-3333-4333-8333-333333333333", packageName: "chavi-viz", version },
  ];

  function stage(version: string): void {
    writeFileSync(join(npmState, "staged.json"), JSON.stringify(stagedEntries(version)));
    writeFileSync(join(npmState, "approve-serves"), version);
  }

  test("approves the staged version, then moves docs-live to its tag", () => {
    const sha = release("0.1.0");
    stage("0.1.0");

    const result = run("approve-release.sh", "0.1.0");

    expect(result.status, result.stderr).toBe(0);
    expect(npmCalls()).toContain("stage approve 33333333-3333-4333-8333-333333333333");
    expect(remoteDocsLive()).toBe(sha);
    expect(result.stdout).toContain("waits for your approval");
  });

  test("passes a one-time password on to npm", () => {
    release("0.1.0");
    stage("0.1.0");

    const result = run("approve-release.sh", "0.1.0", "--otp=123456");

    expect(result.status, result.stderr).toBe(0);
    expect(npmCalls()).toContain("stage approve 33333333-3333-4333-8333-333333333333 --otp=123456");
  });

  test("moves docs-live without approving when npm already serves the version", () => {
    const sha = release("0.1.0");
    npmServes("0.1.0", "0.1.0");

    const result = run("approve-release.sh", "0.1.0");

    expect(result.status, result.stderr).toBe(0);
    expect(npmCalls().filter((call) => call.startsWith("stage "))).toEqual([]);
    expect(remoteDocsLive()).toBe(sha);
  });

  test("leaves docs-live alone when npm never serves the approved version", () => {
    release("0.1.0");
    stage("0.1.0");
    rmSync(join(npmState, "approve-serves"));

    const result = run("approve-release.sh", "0.1.0");

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("not serving 0.1.0");
    expect(remoteDocsLive()).toBeUndefined();
  });

  test("stops when nothing is staged for the version", () => {
    release("0.1.0");
    writeFileSync(join(npmState, "staged.json"), "[]");

    const result = run("approve-release.sh", "0.1.0");

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("nothing staged for 0.1.0");
    expect(npmCalls().filter((call) => call.startsWith("stage approve"))).toEqual([]);
    expect(remoteDocsLive()).toBeUndefined();
  });

  test("rejects anything but a plain version before asking npm", () => {
    const result = run("approve-release.sh", "latest");

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("not a plain version");
    expect(npmCalls()).toEqual([]);
  });
});
