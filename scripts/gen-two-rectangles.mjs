#!/usr/bin/env node
// Writes the two-rectangle section of src/theme.css: the CSS that draws a Key
// with a second rectangle, such as an ISO Enter, as one shape.
//
// The outline is the union of the two rectangles, worked out in CSS from the
// Key's custom properties. Written by hand it would be a few hundred lines of
// near-identical coordinates, so this script writes it and the theme keeps
// the result between two marker comments.
//
//   vpx scripts/gen-two-rectangles.mjs           rewrite the section in src/theme.css
//   vpx scripts/gen-two-rectangles.mjs --check   exit 1 if the section is out of date
//   vpx scripts/gen-two-rectangles.mjs <path>    work on another copy of the theme
//
// A test can import twoRectanglesCss() and section() and compare them with sameCss().

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const BEGIN =
  "/* Two-rectangle Keys: written by scripts/gen-two-rectangles.mjs. Edit the script, not this. */";
const END = "/* End of two-rectangle Keys. */";

const KEY = '.chavi-key[data-shape="two-rectangles"]';

// Chords per quarter circle in the polygon() outline, for browsers without
// shape(). Two keeps a corner within 0.08 of its radius of a true arc.
const CHORDS = 2;

// The outline runs clockwise through four quadrants. Each has a convex corner,
// a concave one and a convex one (a step), or collapses to one convex corner.
// in: the direction the outline runs into the quadrant's convex corners;
// out: the direction it runs out of them. The concave corner swaps the two.
// Each vertex is named by its x and y: box-x0, box-y0, box-x1 and box-y1 are the holding box's
// sides, and the rest are the ends of the sides that meet in a step.
const QUADRANTS = [
  {
    q: "tl",
    in: [0, -1],
    out: [1, 0],
    vertices: [
      ["box-x0", "tl-y"],
      ["tl-x", "tl-y"],
      ["tl-x", "box-y0"],
    ],
  },
  {
    q: "tr",
    in: [1, 0],
    out: [0, 1],
    vertices: [
      ["tr-x", "box-y0"],
      ["tr-x", "tr-y"],
      ["box-x1", "tr-y"],
    ],
  },
  {
    q: "br",
    in: [0, 1],
    out: [-1, 0],
    vertices: [
      ["box-x1", "br-y"],
      ["br-x", "br-y"],
      ["br-x", "box-y1"],
    ],
  },
  {
    q: "bl",
    in: [-1, 0],
    out: [0, -1],
    vertices: [
      ["bl-x", "box-y1"],
      ["bl-x", "bl-y"],
      ["box-x0", "bl-y"],
    ],
  },
];

// +1 for a coordinate on a left or top side, which an inset moves right or
// down; -1 for one on a right or bottom side.
const SIDE = {
  "box-x0": 1,
  "box-y0": 1,
  "tl-x": 1,
  "tl-y": 1,
  "tr-y": 1,
  "bl-x": 1,
  "box-x1": -1,
  "box-y1": -1,
  "tr-x": -1,
  "br-y": -1,
  "br-x": -1,
  "bl-y": -1,
};

// 0 for a direction across, along x; 1 for one down, along y.
const axisOf = (dir) => (dir[0] !== 0 ? 0 : 1);

const prop = (name) => `var(--_chavi-${name})`;
const num = (x) => {
  const r = +x.toFixed(4);
  return Object.is(r, -0) ? 0 : r;
};

// The coordinates snapping moves: every one but the holding box's own corner.
const SNAPPED = Object.keys(SIDE).filter((name) => name !== "box-x0" && name !== "box-y0");

// A coordinate of outline k, which is inset by --_chavi-inset-k. The
// outline reads each coordinate through its snapped copy,
// --_chavi-snapped-<name>, which the snapping block rounds where it can.
function at(name, k) {
  if (!SNAPPED.includes(name)) return prop(`inset-${k}`);
  return `${prop(`snapped-${name}`)} ${SIDE[name] > 0 ? "+" : "-"} ${prop(`inset-${k}`)}`;
}

// The edge's width, as every mark sets it.
const EDGE = "var(--_chavi-edge, 1px)";

// The display scales whose device pixel the outline snaps to.
const SCALES = [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 3];

// A Key whose snapping is left out: a turned Key's pixels aren't the screen's.
const UPRIGHT = `${KEY}:not([style*="--chavi-r:"])`;

// An edge width snapped as Chromium snaps a border's: down to whole device
// pixels, and at least one. A hair added first keeps an exact multiple, such
// as 4px at 1.25x, from losing a pixel to rounding error.
const snapWidth = (width) =>
  `max(var(--_chavi-dpx), round(down, calc(${width} + 0.001px), var(--_chavi-dpx)))`;

// The CSS that snaps the outline to the screen's pixels.
function snapping() {
  const queries = SCALES.map(
    (scale) =>
      `@media (resolution: ${scale}dppx) {\n  ${KEY} {\n    --_chavi-dpx: calc(1px / ${scale});\n  }\n}`,
  ).join("\n\n");
  const rounded = SNAPPED.map(
    (name) => `    --_chavi-snapped-${name}: round(var(--_chavi-${name}), var(--_chavi-dpx));`,
  ).join("\n");
  const double = snapWidth(EDGE);
  const line = `round(calc(${double} / 3), var(--_chavi-dpx))`;
  return `/*
 * Snapping the outline to the screen's pixels. Chromium snaps a border to
 * whole device pixels but leaves a clip where it falls, so at fractional
 * scales the outline's straight sides spread over two rows of pixels where a
 * 1u Key's border sits in one. A resolution query sets one device pixel in
 * CSS px, and the sides and the edge's width are rounded to it. The corners
 * keep their exact radius, as a native rounded border does. contain: paint
 * starts each pseudo-element on a whole device pixel wherever the page puts
 * the board, so rounding from its corner lands on the grid.
 *
 * At a scale no query names, one device pixel stays 1/64px, a layout unit,
 * and the outline is drawn as it falls. A turned Key, whose pixels aren't
 * the screen's, and a browser without round() draw it as it falls too.
 */
${queries}

@supports (width: round(1px, 1px)) {
  ${UPRIGHT}::before,
  ${UPRIGHT}::after {
    contain: paint;
  }

  ${UPRIGHT} {
${rounded}
  }

  ${UPRIGHT}::after {
    --_chavi-inset-1: ${snapWidth(EDGE)};
  }

  /*
   * Slot 1's double edge, split as Chromium splits a double border: each
   * line a third of the snapped width, rounded, and the gap the rest.
   */
  @media (forced-colors: active) {
    ${UPRIGHT}[data-role-slot="1"]::after {
      --_chavi-inset-1: ${line};
    }

    ${UPRIGHT}[data-role-slot="1"]::before {
      --_chavi-inset-0: calc(${double} - ${line});
      --_chavi-inset-1: ${double};
    }
  }
}`;
}

// " + expr * c", dropped when c is 0.
function plus(c, expr) {
  const n = num(c);
  if (n === 0) return "";
  const mag = Math.abs(n) === 1 ? expr : `${expr} * ${Math.abs(n)}`;
  return n > 0 ? ` + ${mag}` : ` - ${mag}`;
}
const calc = (base, terms) =>
  terms ? `calc(${base}${terms})` : base.includes(" ") ? `calc(${base})` : base;

// Radii of outline k: a convex corner's, and in each quadrant the step's
// convex and concave corners', which are 0 where the quadrant collapses.
const convex = (k) => prop(`round-${k}`);
const stepConvex = (q, k) => prop(`round-${k}-${q}`);
const stepConcave = (q, k) => prop(`hollow-${k}-${q}`);

// The points of one quadrant's corners for polygon(). A corner at V with
// radius r, entered along a and left along b, runs V + r(a(sin t - 1) +
// b(1 - cos t)) for t from 0 to 90 degrees. Where the quadrant collapses, its
// step corners shrink to a point at the start of the one convex corner left.
function polygonQuadrant({ q, in: a, out: b, vertices: vs }, k) {
  const ts = Array.from({ length: CHORDS + 1 }, (_, j) => ((Math.PI / 2) * j) / CHORDS);
  const ai = axisOf(a); // the axis the outline enters along
  const bi = 1 - ai;
  const point = (vertex, alongA, alongB) => {
    const p = [];
    p[ai] = calc(at(vertex[ai], k), alongA);
    p[bi] = calc(at(vertex[bi], k), alongB);
    return p.join(" ");
  };
  const pts = [];
  for (const t of ts) {
    const [s, c] = [Math.sin(t), Math.cos(t)];
    pts.push(
      point(
        vs[0],
        plus(a[ai] * s, stepConvex(q, k)) + plus(-a[ai], convex(k)),
        plus(b[bi] * (1 - c), stepConvex(q, k)),
      ),
    );
  }
  for (const t of ts) {
    const [s, c] = [Math.sin(t), Math.cos(t)];
    pts.push(
      point(
        vs[1],
        plus(a[ai] * (1 - c), stepConcave(q, k)) +
          plus(-a[ai], convex(k)) +
          plus(a[ai], stepConvex(q, k)),
        plus(b[bi] * (s - 1), stepConcave(q, k)),
      ),
    );
  }
  for (const t of ts) {
    const [s, c] = [Math.sin(t), Math.cos(t)];
    pts.push(point(vs[2], plus(a[ai] * (s - 1), convex(k)), plus(b[bi] * (1 - c), convex(k))));
  }
  return pts;
}

// Each outline starts and ends halfway down its left side, so the bridge
// between two outlines is one straight line, drawn there and back.
const start = (k) => `${prop(`inset-${k}`)} ${prop("mid")}`;

function polygonOutline(k) {
  return [start(k), ...QUADRANTS.flatMap((quadrant) => polygonQuadrant(quadrant, k)), start(k)];
}

// The same outline as shape() commands after its first point, with true arcs.
function shapeOutline(k) {
  const cmds = [];
  for (const { q, in: a, out: b, vertices: vs } of QUADRANTS) {
    const ai = axisOf(a);
    const bi = 1 - ai;
    const line = (axis) => (axis === 0 ? "hline to" : "vline to");
    const by = (r) =>
      [a[0] + b[0], a[1] + b[1]]
        .map((d) => (d === 1 ? r : d === -1 ? `calc(${r} * -1)` : "0px"))
        .join(" ");
    cmds.push(`${line(ai)} ${calc(at(vs[0][ai], k), plus(-a[ai], convex(k)))}`);
    cmds.push(`arc by ${by(stepConvex(q, k))} of ${stepConvex(q, k)} cw`);
    cmds.push(`${line(bi)} ${calc(at(vs[1][bi], k), plus(-b[bi], stepConcave(q, k)))}`);
    cmds.push(`arc by ${by(stepConcave(q, k))} of ${stepConcave(q, k)} ccw`);
    cmds.push(`${line(ai)} ${calc(at(vs[2][ai], k), plus(-a[ai], convex(k)))}`);
    cmds.push(`arc by ${by(convex(k))} of ${convex(k)} cw`);
  }
  cmds.push(`vline to ${prop("mid")}`, "close");
  return cmds;
}

function radii(k) {
  const indent = "  ";
  const lines = [
    `${indent}--_chavi-round-${k}: max(0px, var(--_chavi-radius) - var(--_chavi-inset-${k}));`,
  ];
  for (const { q } of QUADRANTS) {
    lines.push(
      `${indent}--_chavi-round-${k}-${q}: calc(var(--_chavi-step-${q}) * var(--_chavi-round-${k}));`,
    );
    lines.push(
      `${indent}--_chavi-hollow-${k}-${q}: calc(var(--_chavi-step-${q}) * (var(--_chavi-radius) + var(--_chavi-inset-${k})));`,
    );
  }
  return lines.join("\n");
}

const list = (items, indent) => items.map((item) => `\n${indent}${item}`).join(",");

// The dashed or dotted edge's mask, on the outer outline: each corner a solid
// square, each side between them a run of dashes. Sides are taken clockwise;
// a vertex's side leaves it along the quadrant's out direction from its outer
// corners and along its in direction from its concave one.
function dashSides() {
  const coordinate = (name) => (name === "box-x0" || name === "box-y0" ? "0px" : prop(name));
  const vertices = [];
  for (const { q, in: a, out: b, vertices: vs } of QUADRANTS) {
    [b, a, b].forEach((dir, i) => vertices.push({ vertex: vs[i], id: `${q}${i + 1}`, dir }));
  }
  // A collapsed quadrant's three vertices meet at its one convex corner, so
  // its outer two keep a full corner and only the concave one shrinks away.
  const corners = vertices.map(({ id, vertex }, i) => ({
    id,
    vertex,
    half:
      i % 3 === 1
        ? `calc(var(--_chavi-step-${id.slice(0, 2)}) * (var(--_chavi-radius) + var(--_chavi-edge-w)))`
        : "calc(var(--_chavi-radius) + var(--_chavi-edge-w))",
  }));
  const sides = vertices.map((from, i) => {
    const to = vertices[(i + 1) % vertices.length];
    const axis = axisOf(from.dir);
    const [lo, hi] = from.dir[axis] > 0 ? [from.id, to.id] : [to.id, from.id];
    return { n: i + 1, axis, lo, hi, across: from.vertex[1 - axis] };
  });
  const xy = ["x", "y"];

  // Each corner square's sides, and each side's band across the edge.
  const bounds = [];
  for (const c of corners) {
    c.vertex.forEach((name, axis) => {
      bounds.push([`${c.id}-${xy[axis]}0`, `${coordinate(name)} - var(--_chavi-corner-${c.id})`]);
      bounds.push([`${c.id}-${xy[axis]}1`, `${coordinate(name)} + var(--_chavi-corner-${c.id})`]);
    });
  }
  for (const s of sides) {
    // A px to spare either side, so a band put on whole px still covers the edge.
    bounds.push([`band-${s.n}-0`, `${coordinate(s.across)} - var(--_chavi-edge-w) - 1px`]);
    bounds.push([`band-${s.n}-1`, `${coordinate(s.across)} + var(--_chavi-edge-w) + 1px`]);
  }

  const props = [];
  for (const c of corners) props.push(`  --_chavi-corner-${c.id}: ${c.half};`);
  for (const [name, expr] of bounds) props.push(`  --_chavi-${name}: calc(${expr});`);
  for (const s of sides) {
    const a = xy[s.axis];
    props.push(
      `  --_chavi-side-${s.n}: calc(var(--_chavi-${s.hi}-${a}0) - var(--_chavi-${s.lo}-${a}1));`,
    );
  }
  for (const s of sides) {
    props.push(`  --_chavi-period-${s.n}: var(--_chavi-dash-period);`);
    props.push(`  --_chavi-space-${s.n}: var(--_chavi-dash-gap);`);
  }

  // With round(): every bound on a whole px, and each side's count of dashes
  // and the stretch that fits them. tan(atan2()) divides one length by another.
  const snapped = bounds.map(([name, expr]) => `    --_chavi-${name}: round(${expr}, 1px);`);
  const fitted = [];
  for (const s of sides) {
    const side = `var(--_chavi-side-${s.n})`;
    fitted.push(
      `    --_chavi-count-${s.n}: max(0, round(tan(atan2(${side} - var(--_chavi-dash-gap), var(--_chavi-dash-period)))));`,
      `    --_chavi-stretch-${s.n}: tan(atan2(max(0px, ${side}), var(--_chavi-count-${s.n}) * var(--_chavi-dash-period) + var(--_chavi-dash-gap)));`,
      `    --_chavi-period-${s.n}: calc(var(--_chavi-dash-period) * var(--_chavi-stretch-${s.n}));`,
      `    --_chavi-space-${s.n}: calc(var(--_chavi-dash-gap) * var(--_chavi-stretch-${s.n}));`,
    );
  }

  const image = [];
  const position = [];
  const size = [];
  for (const c of corners) {
    image.push("linear-gradient(#000 0 0)");
    position.push(`var(--_chavi-${c.id}-x0) var(--_chavi-${c.id}-y0)`);
    size.push(
      `calc(var(--_chavi-${c.id}-x1) - var(--_chavi-${c.id}-x0)) calc(var(--_chavi-${c.id}-y1) - var(--_chavi-${c.id}-y0))`,
    );
  }
  for (const s of sides) {
    const a = xy[s.axis];
    image.push(
      `repeating-linear-gradient(${s.axis === 0 ? "90deg" : "180deg"}, transparent 0 var(--_chavi-space-${s.n}), #000 0 var(--_chavi-period-${s.n}))`,
    );
    const along = `var(--_chavi-${s.lo}-${a}1)`;
    const across = `var(--_chavi-band-${s.n}-0)`;
    const length = `max(0px, var(--_chavi-side-${s.n}))`;
    const width = `calc(var(--_chavi-band-${s.n}-1) - var(--_chavi-band-${s.n}-0))`;
    position.push(s.axis === 0 ? `${along} ${across}` : `${across} ${along}`);
    size.push(s.axis === 0 ? `${length} ${width}` : `${width} ${length}`);
  }
  return { props, snapped, fitted, image, position, size };
}

export function twoRectanglesCss() {
  const dash = dashSides();
  const shapeRing = `shape(evenodd from ${start(0)}, var(--_chavi-path-0), move to ${start(1)}, var(--_chavi-path-1))`;
  const polygonRing = `polygon(evenodd, var(--_chavi-outline-0), var(--_chavi-outline-1), ${start(0)})`;
  const supportsShape = "@supports (clip-path: shape(from 0 0, arc by 1px 1px of 1px cw, close))";

  return `${BEGIN}

/*
 * A Key with a second rectangle, such as an ISO Enter, draws as one shape:
 * the outline of the union of its two rectangles, worked out from its custom
 * properties. Its ::before is the fill, clipped to the outline. Its ::after
 * is the edge, clipped to the outline less a copy inset by the edge's width.
 * No two drawn pieces meet end to end, which at fractional device pixels
 * leaves a seam, and no fill is laid twice. Both are translucent like any
 * other Key, so they need no paper behind them.
 */
${KEY} {
  /* The box that holds both rectangles, in key units from the Key's corner. */
  --_chavi-left: min(0, var(--chavi-x2));
  --_chavi-top: min(0, var(--chavi-y2));
  --_chavi-right: max(var(--chavi-w), var(--chavi-x2) + var(--chavi-w2));
  --_chavi-bottom: max(var(--chavi-h), var(--chavi-y2) + var(--chavi-h2));
  /*
   * How far each side of the second rectangle lies inside the Key's own, in
   * key units: positive where the Key's own side is further out.
   */
  --_chavi-in-left: var(--chavi-x2);
  --_chavi-in-top: var(--chavi-y2);
  --_chavi-in-right: calc(var(--chavi-w) - var(--chavi-x2) - var(--chavi-w2));
  --_chavi-in-bottom: calc(var(--chavi-h) - var(--chavi-y2) - var(--chavi-h2));
  /*
   * Each quadrant of the outline is drawn by one rectangle's side across and
   * one's side down. Each flag is 1 where the Key's own rectangle draws that
   * side, and 0 where the second one does. Where both reach as far, the
   * rectangle that also reaches furthest along the other side wins, so a
   * quadrant whose two sides come from one rectangle collapses to one corner.
   */
  --_chavi-own-tl-top: clamp(0, var(--_chavi-in-top) * 10000 + clamp(0, var(--_chavi-in-left) * 10000 + 1, 1), 1);
  --_chavi-own-tl-left: clamp(0, var(--_chavi-in-left) * 10000 + clamp(0, var(--_chavi-in-top) * 10000 + 1, 1), 1);
  --_chavi-own-tr-top: clamp(0, var(--_chavi-in-top) * 10000 + clamp(0, var(--_chavi-in-right) * 10000 + 1, 1), 1);
  --_chavi-own-tr-right: clamp(0, var(--_chavi-in-right) * 10000 + clamp(0, var(--_chavi-in-top) * 10000 + 1, 1), 1);
  --_chavi-own-br-right: clamp(0, var(--_chavi-in-right) * 10000 + clamp(0, var(--_chavi-in-bottom) * 10000 + 1, 1), 1);
  --_chavi-own-br-bottom: clamp(0, var(--_chavi-in-bottom) * 10000 + clamp(0, var(--_chavi-in-right) * 10000 + 1, 1), 1);
  --_chavi-own-bl-bottom: clamp(0, var(--_chavi-in-bottom) * 10000 + clamp(0, var(--_chavi-in-left) * 10000 + 1, 1), 1);
  --_chavi-own-bl-left: clamp(0, var(--_chavi-in-left) * 10000 + clamp(0, var(--_chavi-in-bottom) * 10000 + 1, 1), 1);
  /* 1 where a quadrant steps: its two sides come from different rectangles. */
  --_chavi-step-tl: calc(var(--_chavi-own-tl-top) + var(--_chavi-own-tl-left) - 2 * var(--_chavi-own-tl-top) * var(--_chavi-own-tl-left));
  --_chavi-step-tr: calc(var(--_chavi-own-tr-top) + var(--_chavi-own-tr-right) - 2 * var(--_chavi-own-tr-top) * var(--_chavi-own-tr-right));
  --_chavi-step-br: calc(var(--_chavi-own-br-right) + var(--_chavi-own-br-bottom) - 2 * var(--_chavi-own-br-right) * var(--_chavi-own-br-bottom));
  --_chavi-step-bl: calc(var(--_chavi-own-bl-bottom) + var(--_chavi-own-bl-left) - 2 * var(--_chavi-own-bl-bottom) * var(--_chavi-own-bl-left));
  /*
   * The outline's coordinates in px, from the holding box's corner: its far
   * sides, then where each quadrant's sides end. A right or bottom side stops
   * a gap short, as a Key's box does.
   */
  --_chavi-box-x1: calc((var(--_chavi-right) - var(--_chavi-left)) * var(--chavi-u) - var(--chavi-gap, 0.25rem));
  --_chavi-box-y1: calc((var(--_chavi-bottom) - var(--_chavi-top)) * var(--chavi-u) - var(--chavi-gap, 0.25rem));
  --_chavi-tl-x: calc(((1 - var(--_chavi-own-tl-top)) * var(--chavi-x2) - var(--_chavi-left)) * var(--chavi-u));
  --_chavi-tl-y: calc(((1 - var(--_chavi-own-tl-left)) * var(--chavi-y2) - var(--_chavi-top)) * var(--chavi-u));
  --_chavi-tr-x: calc((var(--_chavi-own-tr-top) * var(--chavi-w) + (1 - var(--_chavi-own-tr-top)) * (var(--chavi-x2) + var(--chavi-w2)) - var(--_chavi-left)) * var(--chavi-u) - var(--chavi-gap, 0.25rem));
  --_chavi-tr-y: calc(((1 - var(--_chavi-own-tr-right)) * var(--chavi-y2) - var(--_chavi-top)) * var(--chavi-u));
  --_chavi-br-y: calc((var(--_chavi-own-br-right) * var(--chavi-h) + (1 - var(--_chavi-own-br-right)) * (var(--chavi-y2) + var(--chavi-h2)) - var(--_chavi-top)) * var(--chavi-u) - var(--chavi-gap, 0.25rem));
  --_chavi-br-x: calc((var(--_chavi-own-br-bottom) * var(--chavi-w) + (1 - var(--_chavi-own-br-bottom)) * (var(--chavi-x2) + var(--chavi-w2)) - var(--_chavi-left)) * var(--chavi-u) - var(--chavi-gap, 0.25rem));
  --_chavi-bl-x: calc(((1 - var(--_chavi-own-bl-bottom)) * var(--chavi-x2) - var(--_chavi-left)) * var(--chavi-u));
  --_chavi-bl-y: calc((var(--_chavi-own-bl-left) * var(--chavi-h) + (1 - var(--_chavi-own-bl-left)) * (var(--chavi-y2) + var(--chavi-h2)) - var(--_chavi-top)) * var(--chavi-u) - var(--chavi-gap, 0.25rem));
  --_chavi-mid: calc((var(--_chavi-tl-y) + var(--_chavi-bl-y)) / 2);
  /* The coordinates the outline reads, as they fall; the snapping block at the end rounds them. */
${SNAPPED.map((name) => `  --_chavi-snapped-${name}: var(--_chavi-${name});`).join("\n")}
  /* One device pixel in CSS px; 1/64px, a layout unit, until a query at the end names the scale. */
  --_chavi-dpx: 0.015625px;
  /* Every corner is rounded alike, the inner ones too, as on a keycap. */
  --_chavi-radius: calc(var(--chavi-u) * 0.1);
  overflow: visible;
  background: none;
}

/* Both pseudo-elements cover the holding box, and turn with the Key. */
${KEY}::before,
${KEY}::after {
  content: "";
  position: absolute;
  inset: auto;
  top: calc(var(--_chavi-top) * var(--chavi-u));
  left: calc(var(--_chavi-left) * var(--chavi-u));
  z-index: -1;
  box-sizing: border-box;
  width: var(--_chavi-box-x1);
  height: var(--_chavi-box-y1);
  border: 0;
  border-radius: 0;
  /*
   * A clip limits where the pointer hits as well as what is drawn, so the
   * pointer finds the Key anywhere inside its outline and nowhere outside.
   */
  /* Outline 0 is the shape's own; outline 1 is inset by the edge's width. */
  --_chavi-inset-0: 0px;
  --_chavi-inset-1: ${EDGE};
${radii(0)}
${radii(1)}
  --_chavi-outline-0:${list(polygonOutline(0), "    ")};
  --_chavi-outline-1:${list(polygonOutline(1), "    ")};
}

/*
 * The fill, its hatch tiles placed from the Key's own corner as on any Key,
 * and its notch at the outline's top-right: the right end of its top side.
 */
${KEY}::before {
  background-color: color-mix(in srgb, currentColor var(--_chavi-fill, 0%), transparent);
  background-image: var(--_chavi-notch, none), var(--_chavi-hatch, none);
  background-position:
    calc(var(--_chavi-tr-x) - var(--_chavi-notch-size)) 0px,
    calc(var(--_chavi-left) * var(--chavi-u) * -1) calc(var(--_chavi-top) * var(--chavi-u) * -1);
  background-size:
    var(--_chavi-notch-size) var(--_chavi-notch-size),
    7px 7px;
  background-repeat: no-repeat, repeat;
  clip-path: polygon(var(--_chavi-outline-0));
}

/* The edge: outline 0 less outline 1, even-odd. */
${KEY}::after {
  background: var(--_chavi-edge-ink, var(--chavi-line));
  clip-path: ${polygonRing};
}

/*
 * shape() draws true arcs where polygon() draws chords. It is checked with
 * @supports, not left to fall back: a declaration that uses var() is only
 * found invalid once its value is computed, and then it is unset, not
 * skipped.
 */
${supportsShape} {
  ${KEY}::before,
  ${KEY}::after {
    --_chavi-path-0:${list(shapeOutline(0), "      ")};
    --_chavi-path-1:${list(shapeOutline(1), "      ")};
  }

  ${KEY}::before {
    clip-path: shape(nonzero from ${start(0)}, var(--_chavi-path-0));
  }

  ${KEY}::after {
    clip-path: ${shapeRing};
  }
}

/*
 * A dashed or dotted edge is the edge masked: each corner solid, then each
 * side a run of dashes that starts and ends on a gap beside its corners.
 */
${KEY}:is([data-role-slot="5"], [data-binding="transparent"])::after {
  --_chavi-edge-w: ${EDGE};
${dash.props.join("\n")}
  mask-image:${list(dash.image, "    ")};
  mask-position:${list(dash.position, "    ")};
  mask-size:${list(dash.size, "    ")};
  mask-repeat: no-repeat;
}

/* Dashes twice the edge's width, with gaps one and a half times it: between Chromium's and Firefox's own. */
${KEY}[data-role-slot="5"]::after {
  --_chavi-dash-period: calc(var(--_chavi-edge-w) * 3.5);
  --_chavi-dash-gap: calc(var(--_chavi-edge-w) * 1.5);
}

/* Dots as long as the edge is wide, and as far apart. */
${KEY}[data-binding="transparent"]:not([data-role-slot="5"])::after {
  --_chavi-dash-period: calc(var(--_chavi-edge-w) * 2);
  --_chavi-dash-gap: var(--_chavi-edge-w);
}

/*
 * Each side fits a whole number of dashes, one gap more than dashes,
 * stretching the dashes and gaps a little, so it ends on a gap as it starts.
 * Chromium moves each mask layer to a whole CSS px, so the mask is laid out
 * on whole px from the edge's box, and moves as one, by under half a px.
 * A browser without round() keeps the plain spacing: each side still starts
 * on a gap, but may end on part of a dash.
 */
@supports (width: round(1px, 1px)) {
  ${KEY}:is([data-role-slot="5"], [data-binding="transparent"])::after {
${dash.snapped.join("\n")}
${dash.fitted.join("\n")}
  }
}

/*
 * Forced colours would draw the edge's background in the ground, so the edge
 * opts out and draws in the user's text colour, a none Key's too, as a 1u
 * none Key keeps its forced outline. Slot 1's double edge is the
 * edge's outer third, and its inner third drawn by the fill, which forced
 * colours leave empty.
 */
@media (forced-colors: active) {
  ${KEY}::after {
    forced-color-adjust: none;
    background: CanvasText;
  }

  ${KEY}[data-role-slot="1"]::after {
    --_chavi-inset-1: calc(${EDGE} / 3);
    mask: none;
  }

  ${KEY}[data-role-slot="1"]::before {
    --_chavi-inset-0: calc(${EDGE} * 2 / 3);
    --_chavi-inset-1: ${EDGE};
    forced-color-adjust: none;
    background: CanvasText;
    clip-path: ${polygonRing};
  }

  ${supportsShape} {
    ${KEY}[data-role-slot="1"]::before {
      clip-path: ${shapeRing};
    }
  }
}

${snapping()}

${END}`;
}

// The theme's two-rectangle section, markers included.
export function section(theme) {
  const a = theme.indexOf(BEGIN);
  const b = theme.indexOf(END);
  if (a < 0 || b < a) throw new Error("The theme has no two-rectangle markers.");
  return theme.slice(a, b + END.length);
}

// The formatter only rewraps the section, so it is compared without whitespace.
export const sameCss = (a, b) => a.replace(/\s+/g, "") === b.replace(/\s+/g, "");

// The theme with its two-rectangle section rewritten, or unchanged when the
// section only differs in how the formatter wrapped it.
function splice(theme) {
  const old = section(theme);
  const next = twoRectanglesCss();
  return sameCss(old, next) ? theme : theme.replace(old, () => next);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const args = process.argv.slice(2);
  const check = args.includes("--check");
  const path =
    args.find((arg) => arg !== "--check") ??
    fileURLToPath(new URL("../src/theme.css", import.meta.url));
  const theme = readFileSync(path, "utf8");
  const next = splice(theme);
  if (check) {
    if (next !== theme) {
      console.error(`${path}: the two-rectangle section is out of date.`);
      console.error("Run vpx scripts/gen-two-rectangles.mjs, then vp fmt.");
      process.exit(1);
    }
  } else if (next !== theme) {
    writeFileSync(path, next);
    console.log(`${path}: rewrote the two-rectangle section. Run vp fmt to wrap it.`);
  }
}
