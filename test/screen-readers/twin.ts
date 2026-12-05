// A release check (ticket 24): a real screen reader reads the Twin golden
// page, VoiceOver on macOS in WebKit or NVDA on Windows in Chromium, both
// driven by Guidepup. It reads the Base Layer, switches to Nav by its radio
// as a user would, reads Nav, and checks that the key phrases were spoken.
// What was said and a screen recording go to .screen-readers/ for a person to
// review. Run by .github/workflows/release-checks.yml, after `guidepup setup`
// and `guidepup install`; it needs a desktop session, so not locally in WSL.
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  MacOSKeyCodes,
  NVDAKeyCodeCommands,
  WindowsKeyCodes,
  WindowsModifiers,
  macOSActivateId,
  nvda,
  voiceOver,
  voiceOverKeyCodeCommands,
} from "@guidepup/guidepup";
import { chromium, webkit, type Page } from "playwright";

const mac = process.platform === "darwin";
if (!mac && process.platform !== "win32") throw new Error("Run this on macOS or Windows.");
const reader = mac ? voiceOver : nvda;
const name = mac ? "voiceover" : "nvda";
const out = resolve(".screen-readers");
mkdirSync(out, { recursive: true });

const delay = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Each step of the walk and what was said, in order. */
const walked: string[] = [];
const log = (line: string) => {
  walked.push(line);
  console.log(line);
};

/**
 * Records the screen: screencapture on macOS, which `guidepup setup` lets
 * record, and ffmpeg on Windows at 5 frames a second, which keeps the file
 * small. A recording that fails to start is logged, not fatal.
 */
const recording = resolve(out, mac ? `${name}.mov` : `${name}.mp4`);

function record(): ChildProcess {
  const file = recording;
  const recorder = mac
    ? spawn("screencapture", ["-v", "-C", "-x", file], { stdio: ["pipe", "ignore", "inherit"] })
    : spawn(
        "ffmpeg",
        // prettier-ignore
        ["-y", "-f", "gdigrab", "-framerate", "5", "-i", "desktop", "-vf", "scale=1280:-2",
          "-pix_fmt", "yuv420p", "-c:v", "libx264", "-crf", "32", file],
        { stdio: ["pipe", "ignore", "inherit"] },
      );
  recorder.on("error", (error) => log(`The recording didn't start: ${error.message}`));
  return recorder;
}

/**
 * Stops the recording, and warns on the run when it left no file. The spoken
 * log is the check; the recording is for a person to watch.
 */
async function stopRecording(recorder: ChildProcess) {
  if (recorder.exitCode === null && recorder.pid !== undefined) {
    const closed = new Promise((done) => recorder.once("close", done));
    const asked = Date.now();
    if (mac) recorder.kill("SIGINT");
    else recorder.stdin?.end("q");
    // screencapture has taken over 20 s to write its file.
    await Promise.race([closed, delay(60_000)]);
    if (recorder.exitCode === null && recorder.signalCode === null) {
      recorder.kill("SIGKILL");
      await Promise.race([closed, delay(5_000)]);
    }
    log(`The recorder stopped ${Math.round((Date.now() - asked) / 1000)} s after being asked.`);
  }
  if (!existsSync(recording)) {
    const how = `exit code ${recorder.exitCode}, signal ${recorder.signalCode}`;
    console.log(`::warning::The screen recording is missing (the recorder ended with ${how}).`);
    log(`The screen recording is missing (${how}).`);
  }
}

/** Puts VoiceOver's cursor in the page through the Item Chooser, as @guidepup/playwright does. */
async function voiceOverToPage(page: Page) {
  await macOSActivateId("org.webkit.Playwright");
  await page.bringToFront();
  for (let attempt = 1; attempt <= 5; attempt++) {
    await voiceOver.perform({ keyCode: MacOSKeyCodes.Control }, { capture: false });
    await voiceOver.perform({ keyCode: MacOSKeyCodes.Escape }, { capture: false });
    await voiceOver.perform(voiceOverKeyCodeCommands.openItemChooser);
    if (!/item chooser/i.test(await voiceOver.lastSpokenPhrase())) continue;
    await voiceOver.type("web content", { capture: "initial" });
    await voiceOver.perform({ keyCode: MacOSKeyCodes.Enter }, { capture: false });
    await voiceOver.interact({ capture: false });
    return;
  }
  throw new Error("VoiceOver didn't reach the page through the Item Chooser.");
}

/** Puts NVDA at the top of the page in browse mode, as @guidepup/playwright does. */
async function nvdaToPage(page: Page) {
  const title = await page.title();
  for (let attempt = 1; attempt <= 10; attempt++) {
    await nvda.perform(NVDAKeyCodeCommands.reportTitle);
    if ((await nvda.lastSpokenPhrase()).includes(title)) break;
    await nvda.perform(
      { keyCode: [WindowsKeyCodes.Escape], modifiers: [WindowsModifiers.Alt] },
      { capture: false },
    );
    await delay(500);
  }
  await page.bringToFront();
  await page.locator("body").click();
  await nvda.perform(NVDAKeyCodeCommands.exitFocusMode, { capture: false });
  // The click can move NVDA's cursor after the jump to the top, so check it got there.
  for (let attempt = 1; attempt <= 5; attempt++) {
    await delay(500);
    await nvda.perform({ keyCode: [WindowsKeyCodes.Home], modifiers: [WindowsModifiers.Control] });
    if (/Screen reader check/.test(await nvda.lastSpokenPhrase())) return;
  }
  throw new Error("NVDA didn't reach the top of the page.");
}

/** Moves item by item, logging what each says, until `until` matches; false if it never does. */
async function walk(label: string, until: RegExp, { back = false, steps = 80 } = {}) {
  for (let step = 1; step <= steps; step++) {
    await (back ? reader.previous() : reader.next());
    const said = await reader.lastSpokenPhrase();
    log(`${label} ${step}: ${said}`);
    if (until.test(said)) return true;
  }
  return false;
}

const endOfPage = /End of page/;
// VoiceOver: "Nav radio button, 2 of 2". NVDA in browse mode leaves the name
// to the next item: "radio button, not checked", then "Nav".
const navRadio = mac ? /Nav.*radio button/ : /radio button, not checked/;

const recorder = record();
const browser = await (mac ? webkit : chromium).launch({ headless: false });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(pathToFileURL(resolve("test/golden/twin.html")).href);
await page.evaluate(() => {
  document.body.insertAdjacentHTML("afterbegin", "<h1>Screen reader check</h1>");
  document.body.insertAdjacentHTML("beforeend", "<p>End of page</p>");
});

const problems: string[] = [];
try {
  await reader.start({ capture: "initial" });
  await delay(2_000);
  await (mac ? voiceOverToPage(page) : nvdaToPage(page));

  if (!(await walk("Base", endOfPage))) problems.push("never reached the end of the Base Layer");
  if (await walk("to the Nav radio", navRadio, { back: true })) {
    await reader.act();
    await delay(700);
    log(`pressed it: ${await reader.lastSpokenPhrase()}`);
  }
  if (await page.locator("#twin-main-layer-nav").isChecked()) {
    if (!mac) await nvda.perform(NVDAKeyCodeCommands.exitFocusMode, { capture: false });
    if (!(await walk("Nav", endOfPage))) problems.push("never reached the end of the Nav Layer");
  } else {
    problems.push("pressing the Nav radio didn't switch to Nav");
  }
} catch (error) {
  problems.push(`stopped: ${(error as Error).stack}`);
} finally {
  writeFileSync(
    resolve(out, `${name}-spoken.json`),
    JSON.stringify(await reader.spokenPhraseLog().catch(() => []), null, 2),
  );
  await reader.stop().catch((error) => log(`${name} didn't stop: ${error}`));
  await stopRecording(recorder);
  await browser.close();
}

// Each key phrase must be one thing said, on the Layer named, or anywhere.
// NVDA says "1 of 2" only once a radio has focus, so the group is checked
// anywhere; it also keeps both commas of "Space, , hold:Nav".
const said = (layer: string) =>
  walked
    .filter((line) => layer === "any" || line.startsWith(`${layer} `))
    .map((line) => line.replace(/^.*?: /, ""));
const expected: [string, string, RegExp][] = [
  ["the board's named region", "Base", /Twin Daily.*region|region.*Twin Daily/],
  ["the radio group of Layers", "any", /radio button.*[12] of 2/],
  ["a list for the left Half", "Base", /Left half.*list|list.*Left half/],
  ["a list for the right Half", "Base", /Right half.*list|list.*Right half/],
  ["a held Layer key", "Base", /Space[, ]+hold: ?Nav/],
  ["a toggle Layer key", "Base", /Toggle Nav/],
  ["a Key named by the Key it sits on", "Nav", /(↓|down arrow) *, on U/],
  ["a Layer key back to Base", "Nav", /Switch to Base[, ]+on Esc/],
];
for (const [what, layer, phrase] of expected) {
  const heard = said(layer).some((line) => phrase.test(line));
  log(`${heard ? "heard" : "MISSING"}: ${what}${layer === "any" ? "" : `, on ${layer}`}`);
  if (!heard) problems.push(`never heard ${what} on ${layer}`);
}
for (const problem of problems) log(`PROBLEM: ${problem}`);
writeFileSync(resolve(out, `${name}-walk.txt`), `${walked.join("\n")}\n`);
if (problems.length > 0) process.exitCode = 1;
