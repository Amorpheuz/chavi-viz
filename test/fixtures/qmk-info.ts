// QMK's info files in the shape `qmk info` prints, made from the published copies under qmk/.
/**
 * The board `qmk info -kb <keyboard> -f json` prints, made from QMK's
 * published file as `_strip_api_content` makes it (`lib/python/qmk/cli/info.py`,
 * lines 21–44 at qmk_firmware 261e936): the board unwrapped, without the
 * fields only the API serves, and without `matrix_size` when the board lists
 * its matrix pins. QMK made that `matrix_size` from the pins, doubling their
 * rows on a split board (`_matrix_size` in `lib/python/qmk/info.py`, lines
 * 856–872), so the Importer has to count them again.
 */
export function qmkInfo(published: {
  keyboards: Record<string, unknown>;
}): Record<string, unknown> {
  const [board] = Object.values(published.keyboards) as Record<string, unknown>[];
  const {
    platform: _platform,
    platform_key: _platformKey,
    processor_type: _processorType,
    protocol: _protocol,
    keymaps: _keymaps,
    keyboard_folder: _keyboardFolder,
    parse_errors: _parseErrors,
    parse_warnings: _parseWarnings,
    ...info
  } = structuredClone(board!);
  const layouts = Object.entries(info.layouts as Record<string, Record<string, unknown>>).map(
    ([name, { filename: _filename, c_macro: _cMacro, json_layout: _jsonLayout, ...layout }]) => [
      name,
      layout,
    ],
  );
  info.layouts = Object.fromEntries(layouts);
  if ("matrix_pins" in info) delete info.matrix_size;
  for (const feature of ["rgb_matrix", "led_matrix"]) {
    const lit = info[feature] as Record<string, unknown> | undefined;
    if (lit !== undefined && pythonTruthy(lit.layout)) delete lit.led_count;
  }
  return info;
}

/** Whether Python takes a JSON value as true: empty lists, objects and text are false, as are 0 and null. */
const pythonTruthy = (value: unknown): boolean =>
  Array.isArray(value)
    ? value.length > 0
    : typeof value === "object" && value !== null
      ? Object.keys(value).length > 0
      : Boolean(value);
