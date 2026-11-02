// Types for scripts/gen-two-rectangles.mjs, so its unit test can import it.

/** The two-rectangle section as the script writes it, markers included. */
export declare function twoRectanglesCss(): string;
/** The theme's two-rectangle section, markers included. */
export declare function section(theme: string): string;
/** Whether two stretches of CSS are the same once whitespace is ignored. */
export declare const sameCss: (a: string, b: string) => boolean;
