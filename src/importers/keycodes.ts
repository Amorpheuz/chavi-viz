// chavi-viz's own table of QMK's core keycodes, written for this package
// from the keys they stand for, not taken from VIA's, Vial's or QMK's
// tables. Each entry is listed under every spelling a VIA or Vial file uses
// for it, and QMK's current one.

/** What a Key shows for a keycode: a short word or symbol, and its spoken name when it reads badly aloud. */
export interface KeyLabel {
  /** The text the Key shows. */
  label: string;
  /** What a screen reader says in its place, when the Label reads badly aloud. */
  name?: string;
}

/** Labels by keycode, as one firmware's files spell them. An Importer reads Bindings through one. */
export type KeycodeTable = ReadonlyMap<string, KeyLabel>;

/**
 * An owner's Labels by keycode, as the source files spell it, read before
 * chavi-viz's own: `{ "KC_LGUI": "⌘" }`, or with a spoken name,
 * `{ "KC_LALT": { "label": "⌥", "name": "Option" } }`.
 */
export type Labels = Readonly<Record<string, string | KeyLabel>>;

/** Each entry: its Label, its spellings separated by spaces, and its spoken name when it needs one. */
type Entry = [label: string, spellings: string, name?: string];

/** A to Z, and 1 to 9 then 0 as a number row has them. */
const alphabet = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i));
const numberRow = Array.from({ length: 10 }, (_, i) => String((i + 1) % 10));

const letters: Entry[] = alphabet.map((letter) => [letter, `KC_${letter}`]);
const digits: Entry[] = numberRow.map((digit) => [digit, `KC_${digit}`]);
const functionKeys: Entry[] = Array.from({ length: 24 }, (_, i) => [`F${i + 1}`, `KC_F${i + 1}`]);
const keypadDigits: Entry[] = numberRow.map((digit) => [digit, `KC_P${digit} KC_KP_${digit}`]);
const mouseButtons: Entry[] = Array.from({ length: 5 }, (_, i) => [
  `Btn ${i + 1}`,
  `KC_BTN${i + 1} KC_MS_BTN${i + 1} MS_BTN${i + 1}`,
  `Mouse button ${i + 1}`,
]);
const mouseSpeeds: Entry[] = Array.from({ length: 3 }, (_, i) => [
  `Accel ${i}`,
  `KC_ACL${i} KC_MS_ACCEL${i} MS_ACL${i}`,
  `Mouse speed ${i}`,
]);

const entries: Entry[] = [
  ...letters,
  ...digits,
  ["Enter", "KC_ENT KC_ENTER"],
  ["Esc", "KC_ESC KC_ESCAPE"],
  ["Bksp", "KC_BSPC KC_BSPACE KC_BACKSPACE"],
  ["Tab", "KC_TAB"],
  ["Space", "KC_SPC KC_SPACE"],
  ["-", "KC_MINS KC_MINUS"],
  ["=", "KC_EQL KC_EQUAL"],
  ["[", "KC_LBRC KC_LBRACKET KC_LEFT_BRACKET"],
  ["]", "KC_RBRC KC_RBRACKET KC_RIGHT_BRACKET"],
  ["\\", "KC_BSLS KC_BSLASH KC_BACKSLASH"],
  // The ISO key beside Enter, and the one beside left Shift.
  ["#", "KC_NUHS KC_NONUS_HASH"],
  ["\\", "KC_NUBS KC_NONUS_BSLASH KC_NONUS_BACKSLASH"],
  [";", "KC_SCLN KC_SCOLON KC_SEMICOLON"],
  ["'", "KC_QUOT KC_QUOTE"],
  ["`", "KC_GRV KC_GRAVE"],
  [",", "KC_COMM KC_COMMA"],
  [".", "KC_DOT"],
  ["/", "KC_SLSH KC_SLASH"],
  ["Caps", "KC_CAPS KC_CAPSLOCK KC_CAPS_LOCK"],
  ...functionKeys,

  ["PrtSc", "KC_PSCR KC_PSCREEN KC_PRINT_SCREEN"],
  ["ScrLk", "KC_SLCK KC_SCROLLLOCK KC_SCRL KC_SCROLL_LOCK"],
  ["Pause", "KC_PAUS KC_PAUSE KC_BRK"],
  ["Ins", "KC_INS KC_INSERT"],
  ["Home", "KC_HOME"],
  ["PgUp", "KC_PGUP KC_PAGE_UP"],
  ["Del", "KC_DEL KC_DELETE"],
  ["End", "KC_END"],
  ["PgDn", "KC_PGDN KC_PGDOWN KC_PAGE_DOWN"],
  ["→", "KC_RGHT KC_RIGHT", "Right"],
  ["←", "KC_LEFT", "Left"],
  ["↓", "KC_DOWN", "Down"],
  ["↑", "KC_UP", "Up"],

  ["Num", "KC_NLCK KC_NUMLOCK KC_NUM KC_NUM_LOCK"],
  ["/", "KC_PSLS KC_KP_SLASH"],
  ["*", "KC_PAST KC_KP_ASTERISK"],
  ["-", "KC_PMNS KC_KP_MINUS"],
  ["+", "KC_PPLS KC_KP_PLUS"],
  ["Enter", "KC_PENT KC_KP_ENTER"],
  ...keypadDigits,
  [".", "KC_PDOT KC_KP_DOT"],
  ["=", "KC_PEQL KC_KP_EQUAL"],
  [",", "KC_PCMM KC_KP_COMMA"],

  ["Menu", "KC_APP KC_APPLICATION"],
  ["Power", "KC_POWER KC_KB_POWER"],
  ["Exec", "KC_EXEC KC_EXECUTE"],
  ["Help", "KC_HELP"],
  ["Menu", "KC_MENU"],
  ["Select", "KC_SLCT KC_SELECT"],
  ["Stop", "KC_STOP"],
  ["Again", "KC_AGIN KC_AGAIN"],
  ["Undo", "KC_UNDO"],
  ["Cut", "KC_CUT"],
  ["Copy", "KC_COPY"],
  ["Paste", "KC_PSTE KC_PASTE"],
  ["Find", "KC_FIND"],

  ["Ro", "KC_RO KC_INT1 KC_INTERNATIONAL_1"],
  ["Kana", "KC_KANA KC_INT2 KC_INTERNATIONAL_2"],
  ["¥", "KC_JYEN KC_INT3 KC_INTERNATIONAL_3", "Yen"],
  ["Henkan", "KC_HENK KC_INT4 KC_INTERNATIONAL_4"],
  ["Muhenkan", "KC_MHEN KC_INT5 KC_INTERNATIONAL_5"],
  ["한/영", "KC_LANG1 KC_LNG1 KC_LANGUAGE_1", "Han/Yeong"],
  ["漢字", "KC_LANG2 KC_LNG2 KC_LANGUAGE_2", "Hanja"],

  // Left and right modifiers read alike.
  ["Ctrl", "KC_LCTL KC_LCTRL KC_LEFT_CTRL"],
  ["Shift", "KC_LSFT KC_LSHIFT KC_LEFT_SHIFT"],
  ["Alt", "KC_LALT KC_LOPT KC_LEFT_ALT"],
  ["GUI", "KC_LGUI KC_LCMD KC_LWIN KC_LEFT_GUI"],
  ["Ctrl", "KC_RCTL KC_RCTRL KC_RIGHT_CTRL"],
  ["Shift", "KC_RSFT KC_RSHIFT KC_RIGHT_SHIFT"],
  ["Alt", "KC_RALT KC_ROPT KC_ALGR KC_RIGHT_ALT"],
  ["GUI", "KC_RGUI KC_RCMD KC_RWIN KC_RIGHT_GUI"],

  ["🔇", "KC_MUTE KC_AUDIO_MUTE KC__MUTE KC_KB_MUTE", "Mute"],
  ["🔊", "KC_VOLU KC_AUDIO_VOL_UP KC__VOLUP KC_KB_VOLUME_UP", "Volume up"],
  ["🔉", "KC_VOLD KC_AUDIO_VOL_DOWN KC__VOLDOWN KC_KB_VOLUME_DOWN", "Volume down"],
  ["⏭", "KC_MNXT KC_MEDIA_NEXT_TRACK", "Next track"],
  ["⏮", "KC_MPRV KC_MEDIA_PREV_TRACK", "Previous track"],
  ["⏹", "KC_MSTP KC_MEDIA_STOP", "Stop"],
  ["⏯", "KC_MPLY KC_MEDIA_PLAY_PAUSE", "Play/Pause"],
  ["Media", "KC_MSEL KC_MEDIA_SELECT"],
  ["⏏", "KC_EJCT KC_MEDIA_EJECT", "Eject"],
  ["⏩", "KC_MFFD KC_MEDIA_FAST_FORWARD", "Fast forward"],
  ["⏪", "KC_MRWD KC_MEDIA_REWIND", "Rewind"],
  ["🔆", "KC_BRIU KC_BRIGHTNESS_UP", "Brightness up"],
  ["🔅", "KC_BRID KC_BRIGHTNESS_DOWN", "Brightness down"],

  ["Power", "KC_PWR KC_SYSTEM_POWER"],
  ["Sleep", "KC_SLEP KC_SYSTEM_SLEEP"],
  ["Wake", "KC_WAKE KC_SYSTEM_WAKE"],
  ["Mail", "KC_MAIL"],
  ["Calc", "KC_CALC KC_CALCULATOR"],
  ["My PC", "KC_MYCM KC_MY_COMPUTER"],
  ["Search", "KC_WSCH KC_WWW_SEARCH"],
  ["Web", "KC_WHOM KC_WWW_HOME", "Web home"],
  ["Back", "KC_WBAK KC_WWW_BACK"],
  ["Forward", "KC_WFWD KC_WWW_FORWARD"],
  ["Stop", "KC_WSTP KC_WWW_STOP"],
  ["Refresh", "KC_WREF KC_WWW_REFRESH"],
  ["Favs", "KC_WFAV KC_WWW_FAVORITES", "Favourites"],
  ["Mission", "KC_MCTL KC_MISSION_CONTROL", "Mission Control"],
  ["Launch", "KC_LPAD KC_LAUNCHPAD", "Launchpad"],

  ["Mouse ↑", "KC_MS_U KC_MS_UP MS_UP", "Mouse up"],
  ["Mouse ↓", "KC_MS_D KC_MS_DOWN MS_DOWN", "Mouse down"],
  ["Mouse ←", "KC_MS_L KC_MS_LEFT MS_LEFT", "Mouse left"],
  ["Mouse →", "KC_MS_R KC_MS_RIGHT MS_RGHT", "Mouse right"],
  ...mouseButtons,
  ["Wheel ↑", "KC_WH_U KC_MS_WH_UP MS_WHLU", "Wheel up"],
  ["Wheel ↓", "KC_WH_D KC_MS_WH_DOWN MS_WHLD", "Wheel down"],
  ["Wheel ←", "KC_WH_L KC_MS_WH_LEFT MS_WHLL", "Wheel left"],
  ["Wheel →", "KC_WH_R KC_MS_WH_RIGHT MS_WHLR", "Wheel right"],
  ...mouseSpeeds,

  ["Boot", "RESET QK_BOOT QK_BOOTLOADER", "Bootloader"],
  ["Reboot", "QK_RBT QK_REBOOT"],
  ["Debug", "DEBUG DB_TOGG QK_DEBUG_TOGGLE"],
  ["EE Clear", "EEP_RST EE_CLR QK_CLEAR_EEPROM", "Clear EEPROM"],
  ["Esc", "KC_GESC GRAVE_ESC QK_GESC QK_GRAVE_ESCAPE", "Escape or grave"],
  ["Leader", "KC_LEAD QK_LEAD QK_LEADER"],
  ["Lock", "KC_LOCK QK_LOCK"],
  ["Repeat", "QK_REP QK_REPEAT_KEY"],
  ["Alt Repeat", "QK_AREP QK_ALT_REPEAT_KEY"],
  ["Caps Word", "CW_TOGG QK_CAPS_WORD_TOGGLE"],
  ["Alt⇄GUI", "MAGIC_TOGGLE_ALT_GUI AG_TOGG QK_MAGIC_TOGGLE_ALT_GUI", "Swap Alt and GUI"],
  ["Alt⇄GUI On", "MAGIC_SWAP_ALT_GUI AG_SWAP QK_MAGIC_SWAP_ALT_GUI", "Swap Alt and GUI on"],
  ["Alt⇄GUI Off", "MAGIC_UNSWAP_ALT_GUI AG_NORM QK_MAGIC_UNSWAP_ALT_GUI", "Swap Alt and GUI off"],
  ["GUI Lock", "MAGIC_TOGGLE_GUI GU_TOGG QK_MAGIC_TOGGLE_GUI"],
  ["NKRO", "MAGIC_TOGGLE_NKRO NK_TOGG QK_MAGIC_TOGGLE_NKRO", "N-key rollover on/off"],
  // Tri-layer keys: the firmware, not the keymap, sets the Layers they reach.
  ["Lower", "FN_MO13 TL_LOWR QK_TRI_LAYER_LOWER", "Tri-layer lower"],
  ["Upper", "FN_MO23 TL_UPPR QK_TRI_LAYER_UPPER", "Tri-layer upper"],

  ["BL", "BL_TOGG", "Backlight"],
  ["BL Step", "BL_STEP", "Backlight step"],
  ["BL On", "BL_ON", "Backlight on"],
  ["BL Off", "BL_OFF", "Backlight off"],
  ["BL+", "BL_INC BL_UP", "Backlight up"],
  ["BL-", "BL_DEC BL_DOWN", "Backlight down"],
  ["BL Breathe", "BL_BRTG", "Backlight breathing"],
  ["RGB", "RGB_TOG UG_TOGG RM_TOGG", "RGB toggle"],
  ["RGB Next", "RGB_MOD RGB_MODE_FORWARD UG_NEXT RM_NEXT", "Next RGB mode"],
  ["RGB Prev", "RGB_RMOD RGB_MODE_REVERSE UG_PREV RM_PREV", "Previous RGB mode"],
  ["Hue+", "RGB_HUI UG_HUEU RM_HUEU", "Hue up"],
  ["Hue-", "RGB_HUD UG_HUED RM_HUED", "Hue down"],
  ["Sat+", "RGB_SAI UG_SATU RM_SATU", "Saturation up"],
  ["Sat-", "RGB_SAD UG_SATD RM_SATD", "Saturation down"],
  ["Bright+", "RGB_VAI UG_VALU RM_VALU", "Brightness up"],
  ["Bright-", "RGB_VAD UG_VALD RM_VALD", "Brightness down"],
  ["Speed+", "RGB_SPI UG_SPDU RM_SPDU", "Speed up"],
  ["Speed-", "RGB_SPD UG_SPDD RM_SPDD", "Speed down"],
  // Keys that pick one lighting mode, as QMK names the modes.
  ["RGB Plain", "RGB_M_P RGB_MODE_PLAIN", "Plain RGB mode"],
  ["RGB Breathe", "RGB_M_B RGB_MODE_BREATHE", "Breathing RGB mode"],
  ["RGB Rainbow", "RGB_M_R RGB_MODE_RAINBOW", "Rainbow RGB mode"],
  ["RGB Swirl", "RGB_M_SW RGB_MODE_SWIRL", "Swirl RGB mode"],
  ["RGB Snake", "RGB_M_SN RGB_MODE_SNAKE", "Snake RGB mode"],
  ["RGB Knight", "RGB_M_K RGB_MODE_KNIGHT", "Knight Rider RGB mode"],
  ["RGB Xmas", "RGB_M_X RGB_MODE_XMAS", "Christmas RGB mode"],
  ["RGB Gradient", "RGB_M_G RGB_MODE_GRADIENT", "Gradient RGB mode"],
  ["RGB Test", "RGB_M_T RGB_MODE_RGBTEST", "RGB test mode"],
  ["RGB Twinkle", "RGB_M_TW RGB_MODE_TWINKLE", "Twinkle RGB mode"],

  // Shifted symbols, which some files name on their own.
  ["~", "KC_TILD KC_TILDE"],
  ["!", "KC_EXLM KC_EXCLAIM"],
  ["@", "KC_AT"],
  ["#", "KC_HASH"],
  ["$", "KC_DLR KC_DOLLAR"],
  ["%", "KC_PERC KC_PERCENT"],
  ["^", "KC_CIRC KC_CIRCUMFLEX"],
  ["&", "KC_AMPR KC_AMPERSAND"],
  ["*", "KC_ASTR KC_ASTERISK"],
  ["(", "KC_LPRN KC_LEFT_PAREN"],
  [")", "KC_RPRN KC_RIGHT_PAREN"],
  ["_", "KC_UNDS KC_UNDERSCORE"],
  ["+", "KC_PLUS"],
  ["{", "KC_LCBR KC_LEFT_CURLY_BRACE"],
  ["}", "KC_RCBR KC_RIGHT_CURLY_BRACE"],
  ["|", "KC_PIPE"],
  [":", "KC_COLN KC_COLON"],
  ['"', "KC_DQUO KC_DQT KC_DOUBLE_QUOTE"],
  ["<", "KC_LABK KC_LT KC_LEFT_ANGLE_BRACKET"],
  [">", "KC_RABK KC_GT KC_RIGHT_ANGLE_BRACKET"],
  ["?", "KC_QUES KC_QUESTION"],
];

/** QMK's core keycodes, by every spelling VIA, Vial and current QMK give them. */
export const keycodes: KeycodeTable = new Map(
  entries.flatMap(([label, spellings, name]) => {
    const entry: KeyLabel = name === undefined ? { label } : { label, name };
    return spellings.split(" ").map((spelling) => [spelling, entry] as const);
  }),
);
