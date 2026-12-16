// The Build stage: one build of a definition, from the layout options chosen.
// A definition draws each option's choices apart from the board, and every
// app moves the chosen one into place by a rule of its own.
import { Issues, type Issue } from "../issues.ts";
import type { Half } from "../types.ts";
import type { KleGeometry } from "./kle.ts";
import type { SourceKey } from "./geometry.ts";

/** A point in key units. */
export interface Point {
  x: number;
  y: number;
}

/** How an app moves a chosen option's Keys into place, and where it puts the board's origin. */
export interface PlacementRule {
  /**
   * How far to move a group's chosen Keys so that they sit where its first
   * choice's are drawn. Given the first choice's Keys and the chosen ones.
   */
  shift(first: readonly SourceKey[], chosen: readonly SourceKey[]): Point;
  /**
   * Which way a shift moves a turned Key: along its own turned axes, as its
   * position is written before turning (`"turned"`), or across the page
   * once turned, moving its rotation point with it (`"page"`).
   */
  frame: "turned" | "page";
  /**
   * The point that becomes the board's top-left corner, given the Keys of
   * the build made of every group's first choice and of the build chosen.
   */
  origin(firsts: readonly SourceKey[], build: readonly SourceKey[]): Point;
}

/** A Key of one build, placed and turned in key units, with its matrix position. */
export interface BuiltKey extends KleGeometry {
  row: number;
  col: number;
  /** A JSON Pointer to where the input lists the Key: its KLE string, or its object in a QMK layout. */
  path: string;
  /** The Half the Key sits on, once the Halves stage has split the board. */
  half?: Half;
  /** The Line the Key is read in, when the board's Lines rule gives its Half Lines. */
  line?: number;
}

/**
 * The layout options a caller names: a toggle by `true` or `false`, or by a
 * word for one, such as "yes" or "off"; a list by the name of its choice.
 */
export type LayoutOptions = Record<string, boolean | string>;

/**
 * The words git takes for a boolean, in any case, as `git -c name=value`
 * does: a command line can only pass a toggle as a string.
 */
const toggleWords = new Map([
  ...["true", "yes", "on", "1"].map((word) => [word, true] as const),
  ...["false", "no", "off", "0", ""].map((word) => [word, false] as const),
]);
const words = [...toggleWords.keys()].map((word) => JSON.stringify(word)).join(", ");

/**
 * Turns options named by a definition's `labels` into the choice for each
 * group: a toggle, written as its name, is choice 1 when on; a list,
 * written `[name, …choices]`, is the place of the choice named. A group the
 * caller leaves unnamed takes its first choice. An option or choice the
 * labels don't have is an error, and that group takes its first choice too.
 * A definition without labels has no options, so it gives no group a choice.
 */
export function chooseOptions(
  labels: unknown,
  given: LayoutOptions | undefined,
  path: string,
): { choices: Map<number, number>; issues: Issue[] } {
  const issues = new Issues();
  const choices = new Map<number, number>();
  const groups = new Map<string, { group: number; choices?: string[] }>();
  if (labels !== undefined && !Array.isArray(labels)) {
    issues.error("invalid-type", path, "A definition's layout option labels must be a list.");
  } else if (Array.isArray(labels)) {
    labels.forEach((label: unknown, group) => {
      choices.set(group, 0);
      if (typeof label === "string") {
        groups.set(label, { group });
      } else if (
        Array.isArray(label) &&
        label.length >= 2 &&
        label.every((part) => typeof part === "string")
      ) {
        const [name, ...names] = label as string[];
        groups.set(name!, { group, choices: names });
      } else {
        issues.error(
          "invalid-type",
          `${path}/${group}`,
          "A layout option's label must be its name, or a list of its name and at least one choice.",
        );
      }
    });
  }

  for (const [name, value] of Object.entries(given ?? {})) {
    const found = groups.get(name);
    if (found === undefined) {
      const known = [...groups.keys()].map((known) => JSON.stringify(known)).join(", ");
      issues.error(
        "unknown-layout-option",
        path,
        `The definition has no layout option ${JSON.stringify(name)}${known === "" ? "" : `; it has ${known}`}.`,
      );
      continue;
    }
    const at = `${path}/${found.group}`;
    if (found.choices === undefined) {
      const on = typeof value === "string" ? toggleWords.get(value.toLowerCase()) : value;
      if (typeof on === "boolean") {
        choices.set(found.group, on ? 1 : 0);
      } else {
        issues.error(
          "unknown-layout-option",
          at,
          `${JSON.stringify(name)} is on or off, not ${JSON.stringify(value)}; it takes true or false, or one of the words ${words}.`,
        );
      }
      continue;
    }
    const choice = typeof value === "string" ? found.choices.indexOf(value) : -1;
    if (choice === -1) {
      const known = found.choices.map((known) => JSON.stringify(known)).join(", ");
      issues.error(
        "unknown-layout-option",
        at,
        `${JSON.stringify(name)} has no choice ${JSON.stringify(value)}; its choices are ${known}.`,
      );
      continue;
    }
    choices.set(found.group, choice);
  }
  return { choices, issues: issues.list };
}

/**
 * The Keys of one build, in the order the definition writes them: every Key
 * in no group, and each group's chosen Keys, moved into place by `rule`. A
 * group with no choice is left out. Then every Key moves so that the rule's
 * origin is the board's top-left corner.
 */
export function buildKeys(
  keys: readonly SourceKey[],
  choices: ReadonlyMap<number, number>,
  rule: PlacementRule,
): BuiltKey[] {
  const inChoice = (group: number, choice: number) =>
    keys.filter(({ option }) => option?.group === group && option.choice === choice);
  const shifts = new Map<number, Point>();
  for (const [group, choice] of choices) {
    const first = inChoice(group, 0);
    const chosen = inChoice(group, choice);
    shifts.set(
      group,
      choice === 0 || first.length === 0 || chosen.length === 0
        ? { x: 0, y: 0 }
        : rule.shift(first, chosen),
    );
  }

  const firsts = keys.filter(({ option }) => option === undefined || option.choice === 0);
  const build = keys.flatMap((key) => {
    if (key.option === undefined) return [key];
    const { group, choice } = key.option;
    const shift = shifts.get(group);
    if (choices.get(group) !== choice || shift === undefined) return [];
    const moved = { ...key, x: key.x - shift.x, y: key.y - shift.y };
    if (rule.frame === "page") Object.assign(moved, { rx: key.rx - shift.x, ry: key.ry - shift.y });
    return [moved];
  });
  const origin = rule.origin(firsts, build);
  return build.map(({ option: _option, ...key }) => ({
    ...key,
    x: key.x - origin.x,
    y: key.y - origin.y,
    rx: key.rx - origin.x,
    ry: key.ry - origin.y,
  }));
}

/**
 * The box a Key's outline fills once turned: both its rectangles' corners,
 * turned about its rotation point.
 */
export function turnedBox(key: KleGeometry): {
  left: number;
  top: number;
  right: number;
  bottom: number;
} {
  const left = Math.min(key.x, key.x + key.x2);
  const top = Math.min(key.y, key.y + key.y2);
  const right = Math.max(key.x + key.w, key.x + key.x2 + key.w2);
  const bottom = Math.max(key.y + key.h, key.y + key.y2 + key.h2);
  const corners = [
    [left, top],
    [right, top],
    [left, bottom],
    [right, bottom],
  ].map(([x, y]) => turnPoint(key, x!, y!));
  const xs = corners.map(({ x }) => x);
  const ys = corners.map(({ y }) => y);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

/**
 * The box a Key's outline fills once turned, each of its rectangles turned
 * on its own. That is tighter than {@link turnedBox}, which boxes the two
 * rectangles before turning, so a turned ISO Enter's box hugs its shape.
 */
export function outlineBox(key: KleGeometry): {
  left: number;
  top: number;
  right: number;
  bottom: number;
} {
  const corners = [
    [key.x, key.y, key.w, key.h],
    [key.x + key.x2, key.y + key.y2, key.w2, key.h2],
  ].flatMap(([x, y, w, h]) =>
    [
      [x!, y!],
      [x! + w!, y!],
      [x!, y! + h!],
      [x! + w!, y! + h!],
    ].map(([cx, cy]) => turnPoint(key, cx!, cy!)),
  );
  const xs = corners.map(({ x }) => x);
  const ys = corners.map(({ y }) => y);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

/** A point beside a Key, turned with it by `r` degrees clockwise about (`rx`, `ry`). */
export function turnPoint(key: KleGeometry, x: number, y: number): Point {
  const angle = (key.r * Math.PI) / 180;
  const dx = x - key.rx;
  const dy = y - key.ry;
  return {
    x: key.rx + dx * Math.cos(angle) - dy * Math.sin(angle),
    y: key.ry + dx * Math.sin(angle) + dy * Math.cos(angle),
  };
}
