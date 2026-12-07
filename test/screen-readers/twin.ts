// A release check: a real screen reader reads the Twin golden
// page, VoiceOver on macOS in WebKit or NVDA on Windows in Chromium, both
// driven by Guidepup. It reads the Base Layer, switches to Nav by its radio
// as a user would, reads Nav, and checks that the key phrases were spoken.
// What was said and a screen recording go to .screen-readers/ for a person to
// review. Run by .github/workflows/release-checks.yml, after `guidepup setup`
// and `guidepup install`; it needs a desktop session, so not locally in WSL.
import { spawn, type ChildProcess } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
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
import { chromium, webkit, type Browser, type Page } from "playwright";

const mac = process.platform === "darwin";
if (!mac && process.platform !== "win32") throw new Error("Run this on macOS or Windows.");
const reader = mac ? voiceOver : nvda;
const readerName = mac ? "voiceover" : "nvda";
const outDir = resolve(".screen-readers");
mkdirSync(outDir, { recursive: true });
const walkFile = resolve(outDir, `${readerName}-walk.txt`);
const recording = resolve(outDir, `${readerName}.mp4`);
writeFileSync(walkFile, "");

const delay = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Logs a step of the walk, to the file as it happens, so a run that times out keeps it. */
const log = (line: string) => {
  appendFileSync(walkFile, `${line}\n`);
  console.log(line);
};

/** Where in the walk a phrase was said. */
type Where = "Base" | "to the Nav radio" | "pressed" | "Nav";

/** Everything the reader said, in order, apart from the script's own notes. */
const spoken: { where: Where; phrase: string }[] = [];

async function hear(where: Where): Promise<string> {
  const phrase = await reader.lastSpokenPhrase();
  spoken.push({ where, phrase });
  return phrase;
}

/**
 * Records the screen with ffmpeg, from AVFoundation on macOS and GDI on
 * Windows, at 5 frames a second, which keeps the file small. A recording that
 * fails to start is logged, not fatal.
 */
function record(): ChildProcess {
  const input = mac
    ? ["-f", "avfoundation", "-capture_cursor", "1", "-i", "Capture screen 0:none"]
    : ["-f", "gdigrab", "-i", "desktop"];
  // prettier-ignore
  const output = ["-vf", "scale=1280:-2", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-crf", "32",
    recording];
  const recorder = spawn("ffmpeg", ["-y", "-framerate", "5", ...input, ...output], {
    stdio: ["pipe", "ignore", "inherit"],
  });
  recorder.on("error", (error) => log(`The recording didn't start: ${error.message}`));
  return recorder;
}

/**
 * Stops the recording, and warns on the run unless ffmpeg finished it: one
 * that's killed or fails leaves a file that won't play, or none. The spoken
 * log is the check; the recording is for a person to watch.
 */
async function stopRecording(recorder: ChildProcess) {
  const running =
    recorder.exitCode === null && recorder.signalCode === null && recorder.pid !== undefined;
  if (running) {
    const closed = new Promise((done) => recorder.once("close", done));
    const asked = Date.now();
    recorder.stdin?.end("q");
    // ffmpeg has always stopped within a second of reading "q"; past 30 s
    // it's stuck, and waiting longer won't save the file.
    await Promise.race([closed, delay(30_000)]);
    if (recorder.exitCode === null && recorder.signalCode === null) {
      recorder.kill("SIGKILL");
      await Promise.race([closed, delay(5_000)]);
    }
    log(`The recorder stopped ${Math.round((Date.now() - asked) / 1000)} s after being asked.`);
  }
  if (recorder.exitCode !== 0 || !existsSync(recording)) {
    const what = existsSync(recording) ? "unfinished" : "missing";
    const how = `exit code ${recorder.exitCode}, signal ${recorder.signalCode}`;
    console.log(`::warning::The screen recording is ${what} (the recorder ended with ${how}).`);
    log(`The screen recording is ${what} (${how}).`);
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
  let foundWindow = false;
  for (let attempt = 1; attempt <= 10 && !foundWindow; attempt++) {
    await nvda.perform(NVDAKeyCodeCommands.reportTitle);
    foundWindow = (await nvda.lastSpokenPhrase()).includes(title);
    if (foundWindow) break;
    await nvda.perform(
      { keyCode: [WindowsKeyCodes.Escape], modifiers: [WindowsModifiers.Alt] },
      { capture: false },
    );
    await delay(500);
  }
  // Going on is safe: the check for the top of the page below fails if NVDA isn't in it.
  if (!foundWindow) log(`NVDA never reported the window "${title}"; going on.`);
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
async function walk(where: Where, until: RegExp, { back = false, steps = 80 } = {}) {
  const forward = () => reader.next();
  const backward = () => reader.previous();
  const [move, moveBack] = back ? [backward, forward] : [forward, backward];
  for (let step = 1; step <= steps; step++) {
    await move();
    let phrase = await hear(where);
    // Guidepup now and then catches nothing (VoiceOver once, on entering a
    // list); step off the item and back to hear it again. A notice on the run
    // shows how often that happens.
    if (phrase.trim() === "") {
      console.log(`::notice::Caught nothing at ${where} ${step}; heard it again.`);
      log(`${where} ${step}: (nothing caught; hearing it again)`);
      await moveBack();
      await move();
      phrase = await hear(where);
    }
    log(`${where} ${step}: ${phrase}`);
    if (until.test(phrase)) return true;
  }
  return false;
}

const endOfPage = /End of page/;
// VoiceOver: "Nav radio button, 2 of 2". NVDA in browse mode leaves the name
// to the next item: "radio button, not checked", then "Nav".
const navRadio = mac ? /Nav.*radio button/ : /radio button, not checked/;

const problems: string[] = [];
const recorder = record();
let browser: Browser | undefined;
try {
  browser = await (mac ? webkit : chromium).launch({ headless: false });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(pathToFileURL(resolve("test/golden/twin.html")).href);
  await page.evaluate(() => {
    document.body.insertAdjacentHTML("afterbegin", "<h1>Screen reader check</h1>");
    document.body.insertAdjacentHTML("beforeend", "<p>End of page</p>");
  });

  await reader.start({ capture: "initial" });
  await delay(2_000);
  await (mac ? voiceOverToPage(page) : nvdaToPage(page));

  if (!(await walk("Base", endOfPage))) problems.push("never reached the end of the Base Layer");
  if (!(await walk("to the Nav radio", navRadio, { back: true }))) {
    problems.push("never found the Nav radio, walking back from the end");
  } else {
    await reader.act();
    await delay(700);
    log(`pressed it: ${await hear("pressed")}`);
    if (!(await page.locator("#twin-main-layer-nav").isChecked())) {
      problems.push("pressing the Nav radio didn't switch to Nav");
    } else {
      if (!mac) await nvda.perform(NVDAKeyCodeCommands.exitFocusMode, { capture: false });
      if (!(await walk("Nav", endOfPage))) problems.push("never reached the end of the Nav Layer");
    }
  }
} catch (error) {
  // Guidepup wraps what went wrong, as when VoiceOver "cannot be started".
  let cause = (error as Error).cause;
  let because = "";
  while (cause instanceof Error) {
    because += `\n  because: ${cause.stack}`;
    cause = cause.cause;
  }
  problems.push(`stopped: ${(error as Error).stack}${because}`);
} finally {
  writeFileSync(
    resolve(outDir, `${readerName}-spoken.json`),
    JSON.stringify(await reader.spokenPhraseLog().catch(() => []), null, 2),
  );
  await reader.stop().catch((error) => log(`${readerName} didn't stop: ${error}`));
  await stopRecording(recorder);
  await browser?.close().catch((error) => log(`The browser didn't close: ${error}`));
}

// Each key phrase must be one thing said, where in the walk it's named, or
// anywhere. NVDA says "1 of 2" only once a radio has focus, so the group is
// checked anywhere; it also keeps both commas of "Space, , hold:Nav". A Half
// must be called a list next to its name: NVDA says "out of list" on leaving
// the one before.
const expected: { what: string; where?: Where; phrase: RegExp }[] = [
  {
    what: "the board's named region",
    where: "Base",
    phrase: /Twin Daily.*region|region.*Twin Daily/,
  },
  {
    what: "a radio named by its Layer, one of two",
    phrase: /^(selected )?(Base|Nav),? (selected )?radio button.*[12] of 2/,
  },
  {
    what: "the left Half as a list",
    where: "Base",
    phrase: /(^|, )list Left half|Left half, list/,
  },
  {
    what: "the right Half as a list",
    where: "Base",
    phrase: /(^|, )list Right half|Right half, list/,
  },
  { what: "a held Layer action", where: "Base", phrase: /Space[, ]+hold: ?Nav/ },
  { what: "a toggled Layer action", where: "Base", phrase: /Toggle Nav/ },
  {
    what: "a Label read with the Base Label beneath it",
    where: "Nav",
    phrase: /(↓|down arrow) *, on U/,
  },
  { what: "a Layer action back to Base", where: "Nav", phrase: /Switch to Base[, ]+on Esc/ },
];
for (const { what, where, phrase } of expected) {
  const heard = spoken.some(
    (said) => (where === undefined || said.where === where) && phrase.test(said.phrase),
  );
  const on = where === undefined ? "" : `, on ${where}`;
  log(`${heard ? "heard" : "MISSING"}: ${what}${on}`);
  if (!heard) problems.push(`never heard ${what}${on}`);
}
for (const problem of problems) log(`PROBLEM: ${problem}`);
if (problems.length > 0) process.exitCode = 1;
