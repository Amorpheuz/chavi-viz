import { afterEach, beforeEach, expect } from "vite-plus/test";
import { commands, server } from "vite-plus/test/browser";

/** A colour as 8-bit-scale channels and alpha. */
export type Rgba = [r: number, g: number, b: number, alpha: number];

/**
 * A computed colour's channels: a browser writes a mixed colour as
 * color(srgb …), on a 0–1 scale, and a plain one as rgb().
 */
export function channels(color: string): Rgba {
  const [r = 0, g = 0, b = 0, a = 1] = (color.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);
  const scale = color.startsWith("color(") ? 255 : 1;
  return [r * scale, g * scale, b * scale, a];
}

/**
 * Runs each test in the calling `describe` under emulated forced colours.
 * WebKit has no forced colours mode to emulate, so it skips them. Anywhere
 * else, emulation that stops working fails rather than skipping every check.
 */
export function underForcedColours(): void {
  beforeEach(async (context) => {
    if (server.browser === "webkit") context.skip("WebKit has no forced colours mode");
    await commands.emulateForcedColors(true);
    expect(matchMedia("(forced-colors: active)").matches).toBe(true);
  });

  afterEach(async () => {
    if (server.browser !== "webkit") await commands.emulateForcedColors(false);
  });
}
