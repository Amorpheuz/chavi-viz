// Custom commands for the browser project. They run in Node, beside
// Playwright, and the tests call them through `commands` from
// vite-plus/test/browser.
import type { BrowserCommand } from "vite-plus/test/node";
import type {} from "vite-plus/test/browser-playwright";

/**
 * Opens `html` in a fresh page with JavaScript turned off, then clicks each
 * selector in turn. Returns the `data-layer` of every visible Layer before
 * the first click and after each one.
 */
export const clickWithoutScripts: BrowserCommand<[html: string, clicks: string[]]> = async (
  { context },
  html,
  clicks,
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
    for (const selector of clicks) {
      await page.click(selector);
      seen.push(await shown());
    }
    return seen;
  } finally {
    await noScripts.close();
  }
};
