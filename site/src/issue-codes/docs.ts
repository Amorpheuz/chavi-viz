import type { IssueCode } from "../../../src/issues.ts";

/** Where the page files a code. */
export type Group = "format" | "join" | "warning" | "importer";

/** A call that reports issues, as the page names it. */
export type Call =
  | "validate"
  | "check"
  | "render"
  | "importVia"
  | "importVial"
  | "importQmk"
  | "merge";

export interface IssueDoc {
  group: Group;
  /** Every severity the code is raised with. */
  severity: readonly ("error" | "warning")[];
  reportedBy: readonly Call[];
  meaning: string;
  fix: string;
}

export const issueDocs = {
  "missing-field": {
    group: "format",
    severity: ["error"],
    reportedBy: ["validate", "render", "importVia", "importVial", "importQmk"],
    meaning:
      "A required field is absent. A Key needs `x` and `y`; a rotated Key needs `rx` and `ry`; a Keymap needs `layout` and `layers`. A Layout with Keys on Halves needs `half` on every Key, and a Half with some Lines needs `line` on every Key of it. An Importer raises it too when a file it reads lacks a field it needs, such as a QMK Key's `matrix` or a keymap.json's `layers`.",
    fix: "Add the field at the path the issue gives.",
  },
  "invalid-type": {
    group: "format",
    severity: ["error"],
    reportedBy: ["validate", "render", "importVia", "importVial", "importQmk"],
    meaning:
      "A field holds the wrong kind of value, such as a string where a number goes, or a Binding that is neither a Label nor an object.",
    fix: "Write the field as the Format reference describes it. The message names the type it expects.",
  },
  "invalid-value": {
    group: "format",
    severity: ["error"],
    reportedBy: ["validate", "render", "importVia", "importVial", "importQmk"],
    meaning:
      "A field has the right type but a value that is not allowed: an empty or spaced `id`, a size of 0 or less, a `version` below the oldest this package reads, or a `line` that is not a whole number, 0 or more. An Importer raises it too for a file of another firmware, such as a ZMK editor's keymap.json given to `importQmk`, at the first binding that shows it.",
    fix: "Change the value to one the field allows. The message says which.",
  },
  "unknown-kind": {
    group: "format",
    severity: ["error"],
    reportedBy: ["validate", "render"],
    meaning: 'The document\'s `kind` is a string, but not `"layout"` or `"keymap"`.',
    fix: 'Set `kind` to `"layout"` or `"keymap"`.',
  },
  "wrong-kind": {
    group: "join",
    severity: ["error"],
    reportedBy: ["render", "importQmk"],
    meaning:
      "`render` took a Keymap as its first document or a Layout as its second, or `importQmk` took a Keymap as `keepLayout`. Each is valid alone, so `validate` accepts it.",
    fix: "Pass the Layout first and the Keymap second, and a Layout as `keepLayout`.",
  },
  "unsupported-version": {
    group: "format",
    severity: ["error"],
    reportedBy: ["validate", "render", "importVia", "importVial", "importQmk"],
    meaning:
      "The document's `version` is newer than this package reads. Checking stops there, because the rest of the document may mean something else.",
    fix: "Update `chavi-viz`.",
  },
  "outdated-version": {
    group: "warning",
    severity: ["warning"],
    reportedBy: ["validate", "render"],
    meaning:
      "The document is an older format version. It was upgraded in memory as it was read, so it still validates and renders.",
    fix: "Nothing to fix for now. Run `chavi migrate` to rewrite the file in the current version, before a later release stops reading the old one.",
  },
  "empty-list": {
    group: "format",
    severity: ["error"],
    reportedBy: ["validate", "render", "importVia", "importVial", "importQmk"],
    meaning:
      "A list that needs at least one item is empty: a Layout with no `keys`, a Keymap with no `layers`, a saved keymap with no Layers, a QMK layout with no Keys, or a QMK published file with no boards.",
    fix: "Add the missing items.",
  },
  "duplicate-id": {
    group: "format",
    severity: ["error"],
    reportedBy: ["validate", "render"],
    meaning: "Two Keys, two Layers or two Roles in one document have the same `id`.",
    fix: "Give each one its own `id`. The path points to the second of the pair.",
  },
  "transparent-on-base": {
    group: "format",
    severity: ["error"],
    reportedBy: ["validate", "check", "render"],
    meaning:
      "The base Layer has nothing below it to fall through to, so it cannot have transparent Bindings. `validate` raises it for a `null` Binding on the first Layer. `check` raises it when a first Layer keyed by Key id leaves a Key out, since an unnamed Key is transparent.",
    fix: 'Give the Key a Binding, or `{ "none": true }` if it does nothing.',
  },
  "layout-mismatch": {
    group: "join",
    severity: ["error"],
    reportedBy: ["check", "render"],
    meaning: "The Keymap's `layout` names a different Layout from the one it was joined to.",
    fix: "Join the Keymap to its own Layout, or change the Keymap's `layout` to the Layout's `id`.",
  },
  "binding-count-mismatch": {
    group: "join",
    severity: ["error"],
    reportedBy: ["check", "render"],
    meaning:
      "A Layer written as a list holds a different number of Bindings from the Layout's Keys.",
    fix: "Write one Binding per Key, in the Layout's key order, or key the Layer by Key id.",
  },
  "unknown-key": {
    group: "join",
    severity: ["error"],
    reportedBy: ["check", "render"],
    meaning: "A Layer keyed by Key id names a Key that no Key in the Layout has as its `id`.",
    fix: "Correct the Key id, or add the `id` to the Key in the Layout.",
  },
  "unknown-layer": {
    group: "format",
    severity: ["error"],
    reportedBy: ["validate", "render"],
    meaning: "A Layer action names a Layer id that no Layer in the Keymap has.",
    fix: "Correct the Layer id in the Layer action, or add the Layer.",
  },
  "conflicting-field": {
    group: "format",
    severity: ["error"],
    reportedBy: ["validate", "render"],
    meaning:
      'A Binding with `"none": true` also has a field that does something: `tap`, `hold`, `role`, `name` or `code`.',
    fix: "Remove the extra fields, or remove `none` if the Key does something.",
  },
  "unknown-role": {
    group: "format",
    severity: ["error"],
    reportedBy: ["validate", "render"],
    meaning: "A Binding's `role` names a Role the Keymap does not declare in `roles`.",
    fix: "Declare the Role in the Keymap's `roles`, or correct the id.",
  },
  "unused-match": {
    group: "warning",
    severity: ["warning"],
    reportedBy: ["validate"],
    meaning:
      "A Role has a `match` list that reaches no Binding. A match reaches a Binding whose first Label it lists, unless the Binding has its own `role` or an earlier Role lists that Label too.",
    fix: "Nothing is broken. Fix the Labels in `match`, or remove the `match` if you assign the Role with `role` on each Binding.",
  },
  "unknown-field": {
    group: "warning",
    severity: ["warning"],
    reportedBy: ["validate"],
    meaning:
      "An object has a field the format does not define. The field is left out. A later format version may have added it.",
    fix: "Check the spelling. If a newer release added the field, update `chavi-viz`. A `$schema` field is allowed and does not raise this.",
  },
  "unknown-value": {
    group: "warning",
    severity: ["warning"],
    reportedBy: ["validate"],
    meaning:
      "A Layer action's `mode` is a string this package does not know. The Key shows its Layer's name and does nothing more.",
    fix: 'Use one of the modes the message lists. A Layer active only while held is `"hold"`. If a newer release added the mode, update `chavi-viz`.',
  },
  "unreachable-layer": {
    group: "warning",
    severity: ["warning"],
    reportedBy: ["validate"],
    meaning:
      "No Key reaches this Layer: no Layer action names it on the base Layer, or on a Layer reached from there. Only its tab shows it.",
    fix: "Nothing to fix if you meant to show a Layer no Key reaches. Otherwise add the Layer action that reaches it.",
  },
  "lines-out-of-order": {
    group: "warning",
    severity: ["warning"],
    reportedBy: ["validate"],
    meaning:
      "A Line's Keys sit well above, on average, the Keys of a Line read before it. Lines are read in number order, smallest first, so the numbers may be wrong.",
    fix: "Check the `line` numbers. If the order is what you want, nothing needs to change.",
  },
  "column-in-line": {
    group: "warning",
    severity: ["warning"],
    reportedBy: ["validate"],
    meaning:
      "Two Keys of one Line sit one above the other, so the Line reads as a column, not a row.",
    fix: "Give the lower Key a Line of its own.",
  },
  "reading-order-unsure": {
    group: "warning",
    severity: ["warning"],
    reportedBy: ["validate"],
    meaning:
      "A Layout or Half with no Lines is read by geometry, and a Key sits close enough to the boundary between two rows that its position alone cannot settle which row it is in. `chavi validate --strict` does not fail on it.",
    fix: "Nothing to fix if the reading order is right. To settle it, give every Key of the Layout or Half a `line`; `chavi lines` prints the Lines geometry reads.",
  },
  "invalid-kle-row": {
    group: "importer",
    severity: ["error"],
    reportedBy: ["importVia", "importVial"],
    meaning:
      "A row of the definition's `layouts.keymap`, its Keyboard Layout Editor (KLE) data, breaks a rule, such as a rotation set after the row's first Key. The import stops.",
    fix: "Correct the row in the definition. The message says what is wrong with it.",
  },
  "unknown-layout-option": {
    group: "importer",
    severity: ["error"],
    reportedBy: ["importVia", "importVial"],
    meaning:
      "A layout option you passed, or one the Vial keymap saved, does not match the definition: no such option, no such choice, or a choice number past the last. The import stops.",
    fix: "Use an option and choice the definition lists; the message names them.",
  },
  "unknown-layout": {
    group: "importer",
    severity: ["error"],
    reportedBy: ["importQmk"],
    meaning:
      "The QMK keymap's `layout` names a layout the info does not have, either by that name or through its `layout_aliases`. The message lists the layouts the info has. The import stops.",
    fix: "Check that the keymap was made for this board, and set its `layout` to one the message lists.",
  },
  "unknown-keyboard": {
    group: "importer",
    severity: ["error"],
    reportedBy: ["importQmk"],
    meaning:
      "The info is a QMK published file holding several boards, and none of them is the one the keymap's `keyboard` names, or the keymap names none. The board may have been renamed: QMK still takes some boards by an old name, such as `lily58` for `lily58/rev1`, and names are compared exactly. The message lists the boards the file holds. The import stops.",
    fix: "Pass the info of the one board the keymap is for, or set the keymap's `keyboard` to one the message lists.",
  },
  "layout-options-defaulted": {
    group: "importer",
    severity: ["warning"],
    reportedBy: ["importVia", "importVial"],
    meaning:
      "The definition has layout options, but the files do not say which are fitted and you named none. Each option takes its first choice. VIA does not save the choices. Vial does, so for Vial this means the saved keymap lacks them.",
    fix: "Nothing to fix if the first choices are right. Otherwise pass the options you fit, with `options`, or `--option` in the CLI.",
  },
  "board-name-defaulted": {
    group: "importer",
    severity: ["warning"],
    reportedBy: ["importVial"],
    meaning:
      "The Vial definition has no `name`, which Vial does not require. The Layout is named `Keyboard`, and its id is `keyboard-` with the `uid` from the saved keymap, in hex and rounded as JavaScript reads it. Without a `uid` above 0, the id is `keyboard`.",
    fix: "Nothing to fix if that name will do. Otherwise add a `name` to the definition, before you edit what was imported: the ids are then made from the name, so `--out` in the CLI writes new files. Always add one before you import two such boards into one `--out` folder if they have the same `uid`, as some boards do, or none: they get the same id, and the second would overwrite the first.",
  },
  "keymap-matrix-mismatch": {
    group: "importer",
    severity: ["error"],
    reportedBy: ["importVia", "importVial"],
    meaning:
      "A saved Layer holds a different number of keycodes from the definition's matrix, which needs rows times columns. The import stops.",
    fix: "Check the saved keymap was made for this definition.",
  },
  "keymap-count-mismatch": {
    group: "importer",
    severity: ["error"],
    reportedBy: ["importQmk"],
    meaning:
      "A Layer of the QMK keymap holds a different number of keycodes from the Keys of its layout. A Layer saved as `[]`, as QMK Configurator saves an unused one, is not counted: it is read as all transparent. The import stops.",
    fix: "Check that the keymap was made for this board and its `layout`, and give the Layer one keycode per Key.",
  },
  "keymap-board-mismatch": {
    group: "importer",
    severity: ["warning"],
    reportedBy: ["importVia", "importQmk"],
    meaning:
      "The two files name different boards. For VIA, the keymap was saved from a board with other USB ids than the definition's. For QMK, the keymap's `keyboard` is not the board's folder that the info gives: its name in QMK's published file, or its `keyboard_folder`. What `qmk info` prints gives neither, and then nothing is compared; `keyboard_name` never is. QMK still takes some boards by an old name, which the files can't tell from a wrong one. The import goes ahead.",
    fix: "Check that the two files belong together. Nothing to fix if they do, as when the board was renamed.",
  },
  "split-rows-overlap": {
    group: "importer",
    severity: ["error"],
    reportedBy: ["importVia", "importVial", "importQmk"],
    meaning:
      "You asked for `split`, but the first half of the matrix's rows and the rest do not part the board into a left and a right Half: a Key wired to the left rows reaches right of one wired to the right rows, or all Keys sit on one side, as they always do when the matrix has one row. A QMK info that gives no row count, neither `matrix_size` nor `matrix_pins` to count, can't part it either. The import stops.",
    fix: "Import without `split` and set each Key's `half` in the Layout, or check the definition's matrix rows.",
  },
  "split-ignored": {
    group: "importer",
    severity: ["warning"],
    reportedBy: ["importQmk"],
    meaning:
      "The QMK info says the board is split, in `split.enabled`, so the Importer splits it by matrix row without being asked, but its rows do not part the board, as `split-rows-overlap` describes, or the info gives no row count. The board is imported as one piece.",
    fix: "Nothing to fix if one piece will do. To split it, set each Key's `half` in the Layout, or check the info's `matrix_size` and `matrix_pins`. In the API, `split: false` imports the board as one piece without this warning.",
  },
  "keys-overlap": {
    group: "importer",
    severity: ["warning"],
    reportedBy: ["importQmk"],
    meaning:
      "The QMK layout lists Keys drawn over each other: two unturned Keys share more than 0.1 square units, as QMK lists them and before an ISO Enter gets its second rectangle. A layout often lists the Keys of options a board can't fit together, such as a 2u Backspace and the two Keys that can take its place. Every Key is imported as listed, since the info does not say which are fitted, and the message names each one by its place in the layout and its matrix position. A Key turned without a point to turn about is drawn unturned, so it counts. On a layout too large to measure every pair of Keys, thousands of them, or to check every ISO Enter's space once they are measured, the message says which, and every ISO Enter is left as QMK lists it, with or without Keys found over each other.",
    fix: "Nothing to fix if the board is drawn as you want. Otherwise delete the Keys the board doesn't have from the Layout, with their Bindings from the Keymap, or move them where they belong. A Layout kept with `keepLayout` must list every Key of the layout, so delete Keys only from a Layout you won't keep.",
  },
  "unknown-keycode": {
    group: "importer",
    severity: ["warning"],
    reportedBy: ["importVia", "importVial", "importQmk"],
    meaning:
      "A keycode is one chavi-viz cannot name: a name it does not list, such as QMK's audio, music and MIDI codes, a VIA hex value, a custom keycode the definition does not name, a Layer number past the saved keymap's last Layer, a Layer named as a keymap.c names it, as in `MO(_NAV)`, or a tap dance the saved keymap does not define. The Key shows the code as written.",
    fix: "Nothing to fix if the code is what you want shown. To show a name, pass it as a Label, with `labels`. If it names a Layer or custom keycode that does not exist, check that the saved keymap and the definition belong together. If it names a Layer by name, give the Layer's number in its place.",
  },
  "layer-mod-dropped": {
    group: "importer",
    severity: ["warning"],
    reportedBy: ["importVia", "importVial", "importQmk"],
    meaning:
      "An `LM(layer, mod)` key holds a Layer with a modifier on. The Key shows the Layer, not the modifier.",
    fix: "Nothing to fix. The modifier is not shown. Add a Label by hand if you want it.",
  },
  "default-layer-unsupported": {
    group: "importer",
    severity: ["warning"],
    reportedBy: ["importVia", "importVial", "importQmk"],
    meaning:
      "A `DF(n)` key sets the default Layer, or a QMK `PDF(n)` key sets and saves it, which chavi-viz cannot show. The Key reads `DF n` or `PDF n`.",
    fix: "Nothing to fix. Name the Key by hand if you want something clearer.",
  },
  "tap-dance-partial": {
    group: "importer",
    severity: ["warning"],
    reportedBy: ["importVial"],
    meaning:
      "A Vial tap dance does more than a tap and a hold: it sets a double tap or a tap-and-hold slot, or its tap or hold slot does more than one thing. The Key shows the tap and hold only.",
    fix: "Nothing to fix. The extra actions are not shown.",
  },
  "combos-ignored": {
    group: "importer",
    severity: ["warning"],
    reportedBy: ["importVial"],
    meaning: "The saved keymap sets combos, which chavi-viz does not show.",
    fix: "Nothing to fix. Combos are left out.",
  },
  "key-overrides-ignored": {
    group: "importer",
    severity: ["warning"],
    reportedBy: ["importVial"],
    meaning:
      "The saved keymap sets key overrides that are turned on, which chavi-viz does not show.",
    fix: "Nothing to fix. Key overrides are left out.",
  },
  "encoders-ignored": {
    group: "importer",
    severity: ["warning"],
    reportedBy: ["importVial", "importQmk"],
    meaning:
      "The saved keymap sets encoders, which chavi-viz does not show: an encoder slot sends a keycode, neither transparent nor none. Vial saves them in `encoder_layout`, and a QMK keymap.json in `encoders`.",
    fix: "Nothing to fix. Encoders are left out.",
  },
  "binding-replaced": {
    group: "importer",
    severity: ["warning"],
    reportedBy: ["importVia", "importVial", "importQmk", "merge"],
    meaning:
      "A re-import with `previous` found a Binding whose firmware code changed since you edited it, or one you wrote without a `code`. The fresh Binding replaces the edited one.",
    fix: "Check the Binding at the path and re-apply your edit if you still want it. Give edited Bindings a `code` so a re-import can tell a change in the firmware from your edit.",
  },
  "lines-guessed": {
    group: "importer",
    severity: ["warning"],
    reportedBy: ["importVia", "importVial", "importQmk", "merge"],
    meaning:
      "A re-import with `previous` found a Key that is new since the last import, in a Half you had numbered. Its `line` is a guess: the Line of the Keys geometry reads it beside.",
    fix: "Check the `line` at the path, and correct it if the guess is wrong.",
  },
  "key-unmatched": {
    group: "importer",
    severity: ["warning"],
    reportedBy: ["importVia", "importVial", "importQmk", "merge"],
    meaning:
      "A re-import with `previous` found a Key of the previous Layout that no fresh Key matches, in any Half, by its `x`, `y`, size and turn, and it had an id or a Binding other than a transparent one. A layout option that takes a Key away does this, and so does a Key that moved or changed size. The Key is dropped, with its id and its Bindings. The path points into the previous Layout, and the message says where the Key was, since `--out` writes over that file.",
    fix: "If a fresh Key replaced it, as two Keys one key unit wide replace one two units wide, give that Key the id and edits you want. A Key you moved by hand goes back where the firmware has it: move it again.",
  },
  "key-order-changed": {
    group: "importer",
    severity: ["error"],
    reportedBy: ["importQmk"],
    meaning:
      "A QMK import found that a Layout it was given lists the board's Keys in another order than the QMK layout: the previous Layout of a re-import with `previous`, or a Layout kept with `keepLayout`. Keys are matched by `x`, `y`, size and turn across the whole board, whatever their Half. For a previous Layout, taking its Keys in their order, one matches a fresh Key listed before the one matched just ahead of it. For a kept Layout, one matches a fresh Key at another place in the list, as when the Layout is shifted by a place. A Layout imported from VIA or Vial often does this. In a re-import, VIA and QMK give many boards the same id, so `--out` takes the earlier VIA import as the previous one, and carried over by shape, its ids and edits could land on the wrong Keys. A kept Layout gives its k-th Key the keymap's k-th keycode, so there the keycodes would land on the wrong Keys. Either way the import stops and nothing is written. The path points at the first Key out of order, under `/previous/layout` or `/keepLayout`. Keys that match nothing, as a layout option adds or takes away or as a Key whose position was corrected, don't count, so a re-import from QMK over the same QMK layout goes through, and so does a QMK import kept with its turned Keys corrected. A Key moved exactly onto another Key's QMK position is taken for one out of order. A previous Keymap given without its Layout can't be checked.",
    fix: "In a re-import, import into an empty folder, or under another `id`, and move your edits across by hand. If the previous Layout did come from QMK, under another of the board's layouts, the same applies. For a kept Layout, keep one imported from QMK with the layout the keymap names, and change only its Keys' positions.",
  },
  "kept-layout-count-mismatch": {
    group: "importer",
    severity: ["error"],
    reportedBy: ["importQmk"],
    meaning:
      "A Layout kept with `keepLayout` has a different number of Keys from the QMK layout the keymap names. The keymap gives one keycode to each of the layout's Keys in its `LAYOUT` order, and the kept Layout's k-th Key takes the k-th, so the two must list the same Keys. The message names both counts. The import stops and nothing is written.",
    fix: "Keep a Layout imported from QMK with the layout the keymap names, and change only its Keys' positions. A keymap for another of the board's layouts needs a Layout of that layout: import it without `keepLayout` and correct it again.",
  },
  "kept-layout-unchecked": {
    group: "importer",
    severity: ["warning"],
    reportedBy: ["importQmk"],
    meaning:
      "Fewer than half the Keys of a Layout kept with `keepLayout` match a Key of the QMK layout by `x`, `y`, size and turn, so whether it lists them in the layout's `LAYOUT` order can't be checked, as `key-order-changed` checks it. It may be another board's Layout with the same Key count, or one moved as a whole. The import goes through, each kept Key taking the keymap's keycode at its place.",
    fix: "Check that the kept Layout is this board's, and that each Binding lands on the Key it should. If you moved the whole board, nothing is wrong.",
  },
} as const satisfies Record<IssueCode, IssueDoc>;
