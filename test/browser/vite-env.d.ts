// Vite's client types, so the browser tests can import base.css for its side effect.
/// <reference types="vite-plus/client" />

// The custom commands in test/commands.ts, as the browser side calls them.
// The import makes this file a module, so the block below augments
// vite-plus/test/browser rather than replacing it.
import type { Step } from "../commands.ts";

declare module "vite-plus/test/browser" {
  interface BrowserCommands {
    colorsAt(html: string, selector: string, points: [number, number][]): Promise<number[][]>;
    columnAtScale(
      html: string,
      scale: number,
      selector: string,
      column: { x: number; from: number; to: number },
    ): Promise<number[]>;
    emulateForcedColors(active: boolean): Promise<void>;
    screenshotAtScale(html: string, scale: number, selector: string, path: string): Promise<void>;
    stepWithoutScripts(html: string, steps: Step[]): Promise<string[][]>;
  }
}
