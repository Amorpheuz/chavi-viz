// Vite's client types, so the browser tests can import base.css for its side effect.
/// <reference types="vite-plus/client" />

// The custom commands in test/commands.ts, as the browser side calls them.
// The export makes this file a module, so the block below augments
// vite-plus/test/browser rather than replacing it.
export {};

declare module "vite-plus/test/browser" {
  interface BrowserCommands {
    clickWithoutScripts(html: string, clicks: string[]): Promise<string[][]>;
  }
}
