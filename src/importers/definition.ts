// A board's definition as VIA and Vial both write one: its name, matrix and
// KLE rows, with the names it gives its own keycodes. Each app's reader
// reads it here, under its own app's name.
import { isFields, type Fields } from "../fields.ts";
import type { Issues } from "../issues.ts";
import type { Matrix } from "./geometry.ts";
import type { KeyLabel } from "./keycodes.ts";

/** What a reader takes from a definition. */
export interface Definition {
  fields: Fields;
  /** The board's name, or the app's default when the definition has none. */
  name: string;
  /** Whether the definition gave the name. */
  named: boolean;
  matrix: Matrix;
  layouts: Fields;
  /** The KLE rows, as written. */
  rows: unknown;
}

/**
 * The parts of a definition the stages need, or undefined when any is
 * missing. `app` names the definition in messages, as "VIA" or "Vial". An
 * app that lets a definition leave out its name passes a `defaultName`,
 * which such a board takes with a `board-name-defaulted` warning.
 */
export function readDefinition(
  definition: unknown,
  app: string,
  issues: Issues,
  defaultName?: string,
): Definition | undefined {
  const subject = `A ${app} definition`;
  if (!isFields(definition)) {
    issues.error("invalid-type", "/definition", `${subject} must be an object.`);
    return undefined;
  }
  const { matrix, layouts } = definition;
  const named = definition.name !== undefined;
  const name = named ? definition.name : defaultName;
  if (!named && defaultName !== undefined) {
    issues.warning(
      "board-name-defaulted",
      "/definition/name",
      `The definition doesn't name the board, so it is called ${JSON.stringify(defaultName)}. Add a "name" to the definition to give the board its own name and ids.`,
    );
  } else if (name === undefined) {
    issues.error("missing-field", "/definition/name", `${subject} needs the board's "name".`);
  } else if (typeof name !== "string") {
    issues.error("invalid-type", "/definition/name", `${subject}'s "name" must be a string.`);
  }
  let size: Matrix | undefined;
  if (matrix === undefined) {
    issues.error(
      "missing-field",
      "/definition/matrix",
      `${subject} needs its "matrix": { rows, cols }.`,
    );
  } else if (!isFields(matrix)) {
    issues.error(
      "invalid-type",
      "/definition/matrix",
      `${subject}'s "matrix" must be { rows, cols }.`,
    );
  } else {
    const [rows, cols] = (["rows", "cols"] as const).map((field) => {
      const count = matrix[field];
      if (typeof count === "number" && Number.isInteger(count) && count > 0) return count;
      issues.error(
        count === undefined ? "missing-field" : "invalid-value",
        `/definition/matrix/${field}`,
        `${subject}'s matrix needs its ${field} as a whole number from 1.`,
      );
      return undefined;
    });
    if (rows !== undefined && cols !== undefined) size = { rows, cols };
  }
  let rows: unknown;
  if (!isFields(layouts)) {
    issues.error(
      layouts === undefined ? "missing-field" : "invalid-type",
      "/definition/layouts",
      `${subject} needs "layouts": { keymap }, its keys as KLE rows.`,
    );
  } else if (layouts.keymap === undefined) {
    issues.error(
      "missing-field",
      "/definition/layouts/keymap",
      `${subject} needs its keys as KLE rows in "layouts": { "keymap" }.`,
    );
  } else {
    rows = layouts.keymap;
  }
  if (typeof name !== "string" || size === undefined || !isFields(layouts) || rows === undefined) {
    return undefined;
  }
  return { fields: definition, name, named, matrix: size, layouts, rows };
}

/**
 * The names a definition gives the board's own keycodes, `CUSTOM(n)` or
 * `USERnn` by n: the short name the app shows on a key, spoken as the full
 * name, or the name alone. An entry without a name names nothing, and a
 * list that isn't one names no keycode.
 */
export function customKeycodes(list: unknown): (KeyLabel | undefined)[] {
  if (!Array.isArray(list)) return [];
  return list.map((entry: unknown) => {
    if (!isFields(entry) || typeof entry.name !== "string" || entry.name === "") return undefined;
    const { name, shortName } = entry;
    if (typeof shortName !== "string" || shortName === "" || shortName === name) {
      return { label: name };
    }
    return { label: shortName, name };
  });
}
