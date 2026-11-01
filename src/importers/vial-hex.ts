// Vial saves a keycode its own table can't name as hex, such as `0x5022`.
// At vial_protocol 6 the numbers are QMK's from 0.19 on, so the bit-packed
// forms can be spelled out again: a key with modifiers, a mod-tap, a
// layer-tap, a Layer key with a modifier, and the other Layer keys.

/**
 * QMK's basic keycodes by number, as Vial spells them, from 0x04: the USB
 * HID keyboard page's order. A gap is a number QMK gives no keycode.
 */
const basic = [
  ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890".split("").map((key) => `KC_${key}`),
  ...(
    "KC_ENTER KC_ESCAPE KC_BSPACE KC_TAB KC_SPACE KC_MINUS KC_EQUAL KC_LBRACKET " +
    "KC_RBRACKET KC_BSLASH KC_NONUS_HASH KC_SCOLON KC_QUOTE KC_GRAVE KC_COMMA KC_DOT " +
    "KC_SLASH KC_CAPSLOCK"
  ).split(" "),
  ...Array.from({ length: 12 }, (_, i) => `KC_F${i + 1}`),
  ...(
    "KC_PSCREEN KC_SCROLLLOCK KC_PAUSE KC_INSERT KC_HOME KC_PGUP KC_DELETE KC_END " +
    "KC_PGDOWN KC_RIGHT KC_LEFT KC_DOWN KC_UP KC_NUMLOCK KC_KP_SLASH KC_KP_ASTERISK " +
    "KC_KP_MINUS KC_KP_PLUS KC_KP_ENTER KC_KP_1 KC_KP_2 KC_KP_3 KC_KP_4 KC_KP_5 KC_KP_6 " +
    "KC_KP_7 KC_KP_8 KC_KP_9 KC_KP_0 KC_KP_DOT KC_NONUS_BSLASH KC_APPLICATION KC_KB_POWER " +
    "KC_KP_EQUAL"
  ).split(" "),
  ...Array.from({ length: 12 }, (_, i) => `KC_F${i + 13}`),
  ...(
    "KC_EXECUTE KC_HELP KC_MENU KC_SELECT KC_STOP KC_AGAIN KC_UNDO KC_CUT KC_COPY " +
    "KC_PASTE KC_FIND KC_KB_MUTE KC_KB_VOLUME_UP KC_KB_VOLUME_DOWN KC_LOCKING_CAPS_LOCK " +
    "KC_LOCKING_NUM_LOCK KC_LOCKING_SCROLL_LOCK KC_KP_COMMA KC_KP_EQUAL_AS400"
  ).split(" "),
  ...Array.from({ length: 9 }, (_, i) => `KC_INT${i + 1}`),
  ...Array.from({ length: 9 }, (_, i) => `KC_LANG${i + 1}`),
  ...(
    "KC_ALT_ERASE KC_SYSTEM_REQUEST KC_CANCEL KC_CLEAR KC_PRIOR KC_RETURN KC_SEPARATOR " +
    "KC_OUT KC_OPER KC_CLEAR_AGAIN KC_CRSEL KC_EXSEL KC_SYSTEM_POWER KC_SYSTEM_SLEEP " +
    "KC_SYSTEM_WAKE KC_AUDIO_MUTE KC_AUDIO_VOL_UP KC_AUDIO_VOL_DOWN KC_MEDIA_NEXT_TRACK " +
    "KC_MEDIA_PREV_TRACK KC_MEDIA_STOP KC_MEDIA_PLAY_PAUSE KC_MEDIA_SELECT KC_MEDIA_EJECT " +
    "KC_MAIL KC_CALCULATOR KC_MY_COMPUTER KC_WWW_SEARCH KC_WWW_HOME KC_WWW_BACK " +
    "KC_WWW_FORWARD KC_WWW_STOP KC_WWW_REFRESH KC_WWW_FAVORITES KC_MEDIA_FAST_FORWARD " +
    "KC_MEDIA_REWIND KC_BRIGHTNESS_UP KC_BRIGHTNESS_DOWN KC_CONTROL_PANEL KC_ASSISTANT " +
    "KC_MISSION_CONTROL KC_LAUNCHPAD"
  ).split(" "),
];
const basicNames = new Map(basic.map((name, i) => [0x04 + i, name]));
/** The basic keycodes after the run above, which QMK numbers with gaps. */
const afterTheRun: [number, string][] = [
  [0x00, "KC_NO"],
  [0x01, "KC_TRNS"],
  [0xcd, "KC_MS_U"],
  [0xce, "KC_MS_D"],
  [0xcf, "KC_MS_L"],
  [0xd0, "KC_MS_R"],
  ...Array.from({ length: 8 }, (_, i): [number, string] => [0xd1 + i, `KC_BTN${i + 1}`]),
  [0xd9, "KC_WH_U"],
  [0xda, "KC_WH_D"],
  [0xdb, "KC_WH_L"],
  [0xdc, "KC_WH_R"],
  [0xdd, "KC_ACL0"],
  [0xde, "KC_ACL1"],
  [0xdf, "KC_ACL2"],
  ...["LCTRL", "LSHIFT", "LALT", "LGUI", "RCTRL", "RSHIFT", "RALT", "RGUI"].map(
    (mod, i): [number, string] => [0xe0 + i, `KC_${mod}`],
  ),
];
for (const [number, name] of afterTheRun) basicNames.set(number, name);

/** The modifiers' names in a 5-bit mask, ORed: bit 4 makes all four right-hand. */
function mods(mask: number): string | undefined {
  const hand = mask & 0x10 ? "R" : "L";
  const names = ["CTL", "SFT", "ALT", "GUI"].flatMap((mod, bit) =>
    mask & (1 << bit) ? [`MOD_${hand}${mod}`] : [],
  );
  return names.length === 0 ? undefined : names.join("|");
}

/** Wraps a key in a function per modifier, as `RCTL(RSFT(KC_B))`. */
function modified(mask: number, key: string): string | undefined {
  const hand = mask & 0x10 ? "R" : "L";
  const fns = ["CTL", "SFT", "ALT", "GUI"].flatMap((mod, bit) =>
    mask & (1 << bit) ? [`${hand}${mod}`] : [],
  );
  if (fns.length === 0) return undefined;
  return fns.reduceRight((inner, fn) => `${fn}(${inner})`, key);
}

/** Each Layer key's base and function, 32 Layers apart from the next. */
const layerKeyBases: [number, string][] = [
  [0x5200, "TO"],
  [0x5220, "MO"],
  [0x5240, "DF"],
  [0x5260, "TG"],
  [0x5280, "OSL"],
  [0x52c0, "TT"],
];

/**
 * A keycode Vial saved as hex at vial_protocol 6, spelled as QMK spells it,
 * or undefined when it isn't hex or isn't one of the forms read here.
 */
export function decodeVialHex(code: string): string | undefined {
  if (!/^0x[0-9a-f]{1,4}$/i.test(code)) return undefined;
  const n = Number.parseInt(code, 16);
  const low = n & 0xff;
  if (n <= 0xff) return basicNames.get(n);
  if (n <= 0x1fff) {
    const key = basicNames.get(low);
    return key === undefined ? undefined : modified((n >> 8) & 0x1f, key);
  }
  if (n <= 0x3fff) {
    const key = basicNames.get(low);
    const mask = mods((n >> 8) & 0x1f);
    return key === undefined || mask === undefined ? undefined : `MT(${mask},${key})`;
  }
  if (n <= 0x4fff) {
    const key = basicNames.get(low);
    return key === undefined ? undefined : `LT(${(n >> 8) & 0xf},${key})`;
  }
  if (n <= 0x51ff) {
    const mask = mods(n & 0x1f);
    return mask === undefined ? undefined : `LM(${(n >> 5) & 0xf},${mask})`;
  }
  if (n >= 0x52a0 && n <= 0x52bf) {
    const mask = mods(n & 0x1f);
    return mask === undefined ? undefined : `OSM(${mask})`;
  }
  for (const [base, fn] of layerKeyBases) {
    if (n >= base && n < base + 0x20) return `${fn}(${n - base})`;
  }
  if (n >= 0x5700 && n <= 0x57ff) return `TD(${low})`;
  if (n >= 0x7700 && n <= 0x777f) return `M${n - 0x7700}`;
  if (n >= 0x7e00 && n <= 0x7e3f) return `USER${String(n - 0x7e00).padStart(2, "0")}`;
  return undefined;
}
