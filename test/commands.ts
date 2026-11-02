// Custom commands for the browser project. They run in Node, beside
// Playwright, and the tests call them through `commands` from
// vite-plus/test/browser.
import type { BrowserCommand } from "vite-plus/test/node";
import type {} from "vite-plus/test/browser-playwright";

/** One thing a visitor does: click an element, or press a key on the focused one. */
export type Step = { click: string } | { press: string };

/**
 * Opens `html` in a fresh page with JavaScript turned off, then takes each
 * step in turn. Returns the `data-layer` of every visible Layer before the
 * first step and after each one.
 */
export const stepWithoutScripts: BrowserCommand<[html: string, steps: Step[]]> = async (
  { context },
  html,
  steps,
) => {
  const browser = context.browser();
  if (browser === null) throw new Error("The test browser has no Browser to open a context in.");
  const noScripts = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await noScripts.newPage();
    await page.setContent(html);
    const shown = async () =>
      Promise.all(
        (await page.locator(".chavi-layer").filter({ visible: true }).all()).map(
          async (layer) => (await layer.getAttribute("data-layer")) ?? "",
        ),
      );
    const seen = [await shown()];
    for (const step of steps) {
      if ("click" in step) await page.click(step.click);
      else await page.keyboard.press(step.press);
      seen.push(await shown());
    }
    return seen;
  } finally {
    await noScripts.close();
  }
};

/**
 * Turns emulated `forced-colors: active` on or off for the page the tests run
 * in, as Windows High Contrast would set it.
 */
export const emulateForcedColors: BrowserCommand<[active: boolean]> = async ({ page }, active) => {
  await page.emulateMedia({ forcedColors: active ? "active" : "none" });
};

/**
 * A browser of `name`'s type launched at a real display scale, as Windows
 * scaling sets it: Chromium through its scale flag, Firefox through its
 * device-pixel preference. A page's deviceScaleFactor isn't the same, since
 * Chromium then lays out on whole CSS px, which hides how a shape lands
 * between device pixels. WebKit has neither, so it gets that instead.
 */
async function launchAtScale(name: string, scale: number) {
  const playwright = await import("playwright");
  if (name === "chromium") {
    const browser = await playwright.chromium.launch({
      args: [`--force-device-scale-factor=${scale}`, "--window-size=1280,800"],
    });
    return { browser, page: await browser.newPage({ viewport: null }) };
  }
  if (name === "firefox") {
    const browser = await playwright.firefox.launch({
      firefoxUserPrefs: { "layout.css.devPixelsPerPx": String(scale) },
    });
    // A set viewport would put the page back at 1x.
    return { browser, page: await browser.newPage({ viewport: null }) };
  }
  const browser = await playwright.webkit.launch();
  const page = await browser.newPage({
    deviceScaleFactor: scale,
    viewport: { width: 1280, height: 800 },
  });
  return { browser, page };
}

/**
 * Opens `html` at a real display scale of `scale` device pixels per CSS
 * pixel, as a Windows display at 125% or 150% would, in a browser of the test
 * browser's type, and saves a screenshot of the first element matching
 * `selector` to `path`, from the repo root. The test page itself always runs
 * at 1x, where edges fall on whole pixels.
 */
export const screenshotAtScale: BrowserCommand<
  [html: string, scale: number, selector: string, path: string]
> = async ({ context, project }, html, scale, selector, path) => {
  const name = context.browser()?.browserType().name() ?? "chromium";
  const { browser, page } = await launchAtScale(name, scale);
  try {
    await page.setContent(html);
    await page
      .locator(selector)
      .first()
      .screenshot({ path: `${project.config.root}/${path}` });
  } finally {
    await browser.close();
  }
};

/**
 * Opens `html` in a fresh page and reads the colour drawn at each point, in
 * CSS px from the top-left corner of the first element matching `selector`,
 * as [red, green, blue] from 0 to 255. It reads the screen, so it sees what
 * clips and masks leave of a shape.
 */
export const colorsAt: BrowserCommand<
  [html: string, selector: string, points: [number, number][]]
> = async ({ context }, html, selector, points) => {
  const browser = context.browser();
  if (browser === null) throw new Error("The test browser has no Browser to open a context in.");
  const fresh = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    const page = await fresh.newPage();
    await page.setContent(html);
    const box = await page.locator(selector).first().boundingBox();
    if (box === null) throw new Error(`Nothing matches ${selector}.`);
    const shot = await page.screenshot({ type: "png" });
    return await page.evaluate(
      async ({ png, origin, at }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${png}`;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const drawing = canvas.getContext("2d")!;
        drawing.drawImage(image, 0, 0);
        return at.map(([x, y]) => {
          const [r = 0, g = 0, b = 0] = drawing.getImageData(
            Math.round(origin.x + x),
            Math.round(origin.y + y),
            1,
            1,
          ).data;
          return [r, g, b];
        });
      },
      { png: shot.toString("base64"), origin: { x: box.x, y: box.y }, at: points },
    );
  } finally {
    await fresh.close();
  }
};

/**
 * Opens `html` in a Chromium of its own at a real display scale, and reads
 * down a column of device pixels: the red channel, from 0 to 255, at `x` CSS
 * px across the first element matching `selector`, for each device row from
 * `from` to `to` CSS px down it.
 */
export const columnAtScale: BrowserCommand<
  [html: string, scale: number, selector: string, column: { x: number; from: number; to: number }]
> = async (_context, html, scale, selector, { x, from, to }) => {
  const { browser, page } = await launchAtScale("chromium", scale);
  try {
    await page.setContent(html);
    const box = await page.locator(selector).first().boundingBox();
    if (box === null) throw new Error(`Nothing matches ${selector}.`);
    const shot = await page.screenshot({ type: "png" });
    return await page.evaluate(
      async ({ png, column, top, bottom, ratio }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${png}`;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const drawing = canvas.getContext("2d")!;
        drawing.drawImage(image, 0, 0);
        const reds: number[] = [];
        for (let y = Math.floor(top * ratio); y <= Math.ceil(bottom * ratio); y += 1) {
          reds.push(drawing.getImageData(Math.floor(column * ratio), y, 1, 1).data[0]!);
        }
        return reds;
      },
      {
        png: shot.toString("base64"),
        column: box.x + x,
        top: box.y + from,
        bottom: box.y + to,
        ratio: scale,
      },
    );
  } finally {
    await browser.close();
  }
};
