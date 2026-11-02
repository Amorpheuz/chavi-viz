// Types for scripts/gen-two-rectangles.mjs, so its unit test can import it.

/** The comment that opens the two-rectangle section of the theme. */
export declare const BEGIN: string;
/** The comment that closes it. */
export declare const END: string;
/** The two-rectangle section as the script writes it, markers included. */
export declare function twoRectanglesCss(): string;
/** The theme's two-rectangle section, markers included. */
export declare function section(theme: string): string;
/** Whether two stretches of CSS are the same once whitespace is ignored. */
export declare const sameCss: (a: string, b: string) => boolean;
/** The theme with its two-rectangle section rewritten, or unchanged when only whitespace differs. */
export declare function splice(theme: string): string;
