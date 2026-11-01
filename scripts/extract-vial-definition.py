#!/usr/bin/env python3
"""Recover a Vial board's vial.json from its firmware.

Vial builds the board's definition into the firmware, compressed with xz,
so that its app can draw the board. When the definition was never
published, as with some boards sold with Vial already on them, this gets it
back from the firmware file you would flash: a .uf2, an Intel .hex, or a
raw .bin. Then import it with your saved layout:

    python3 scripts/extract-vial-definition.py firmware.uf2 vial.json
    chavi import vial vial.json saved.vil

With no output file, the definition goes to stdout. A short summary of what
was found goes to stderr. The script needs Python 3.9 or later and nothing
beyond its standard library.

The definition belongs to whoever wrote it, usually the board's maker. Check
its licence before sharing it or committing it anywhere.

This script is a one-off tool for chavi-viz users and isn't part of the
chavi-viz package.
"""

import argparse
import json
import lzma
import struct
import sys

XZ_MAGIC = b"\xfd7zXZ\x00"
UF2_MAGIC_START = (0x0A324655, 0x9E5D5157)
UF2_MAGIC_END = 0x0AB16F30
UF2_NOT_MAIN_FLASH = 0x00000001


class FirmwareError(Exception):
    """A firmware file that can't be read, or that holds no definition."""


def uf2_image(raw):
    """The flash image a UF2 file writes: its 512-byte blocks' payloads by address."""
    chunks = {}
    for offset in range(0, len(raw) - 511, 512):
        block = raw[offset : offset + 512]
        start0, start1, flags, address, size = struct.unpack("<IIIII", block[:20])
        (end,) = struct.unpack("<I", block[508:512])
        if (start0, start1) != UF2_MAGIC_START or end != UF2_MAGIC_END:
            continue
        if flags & UF2_NOT_MAIN_FLASH or size > 476:
            continue
        chunks[address] = block[32 : 32 + size]
    if not chunks:
        raise FirmwareError("the UF2 file holds no blocks for the board's flash")
    return joined(chunks)


def intel_hex_image(text):
    """The flash image an Intel HEX file writes, its data records by address."""
    chunks = {}
    base = 0
    for number, line in enumerate(text.splitlines(), start=1):
        line = line.strip()
        if not line:
            continue
        if not line.startswith(":"):
            raise FirmwareError(f"line {number} of the HEX file isn't a record")
        try:
            record = bytes.fromhex(line[1:])
        except ValueError:
            raise FirmwareError(f"line {number} of the HEX file isn't hexadecimal") from None
        if len(record) < 5 or len(record) != record[0] + 5 or sum(record) & 0xFF:
            raise FirmwareError(f"line {number} of the HEX file is damaged")
        length, address, kind = record[0], (record[1] << 8) | record[2], record[3]
        data = record[4 : 4 + length]
        if kind == 0x00:
            chunks[base + address] = data
        elif kind == 0x01:
            break
        elif kind == 0x02:
            base = int.from_bytes(data, "big") << 4
        elif kind == 0x04:
            base = int.from_bytes(data, "big") << 16
    if not chunks:
        raise FirmwareError("the HEX file holds no data")
    return joined(chunks)


def joined(chunks):
    """One buffer from chunks by address, any gap between them left erased (0xFF)."""
    start = min(chunks)
    end = max(address + len(data) for address, data in chunks.items())
    image = bytearray(b"\xff" * (end - start))
    for address, data in chunks.items():
        image[address - start : address - start + len(data)] = data
    return bytes(image)


def image_of(raw):
    """The flash image of a firmware file, by what its first bytes say it is."""
    if len(raw) >= 8 and struct.unpack("<II", raw[:8]) == UF2_MAGIC_START:
        return uf2_image(raw)
    if raw.lstrip()[:1] == b":":
        try:
            return intel_hex_image(raw.decode("ascii"))
        except UnicodeDecodeError:
            raise FirmwareError("the file starts like Intel HEX but isn't text") from None
    return raw


def definition_in(image):
    """The first xz stream in the image that holds a Vial definition, as bytes."""
    found = image.find(XZ_MAGIC)
    while found != -1:
        try:
            data = lzma.LZMADecompressor(format=lzma.FORMAT_XZ).decompress(image[found:])
            definition = json.loads(data)
        except (lzma.LZMAError, ValueError):
            definition = None
        if isinstance(definition, dict) and "layouts" in definition and "matrix" in definition:
            return data
        found = image.find(XZ_MAGIC, found + 1)
    raise FirmwareError("no Vial definition found; is this Vial firmware?")


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Recover a Vial board's vial.json from its firmware (.uf2, .hex or .bin).",
    )
    parser.add_argument("firmware", help="the firmware file you would flash")
    parser.add_argument("output", nargs="?", help="where to write vial.json; stdout if left out")
    args = parser.parse_args(argv)

    try:
        with open(args.firmware, "rb") as file:
            raw = file.read()
        data = definition_in(image_of(raw))
    except OSError as error:
        print(f"can't read {args.firmware}: {error.strerror}", file=sys.stderr)
        return 1
    except FirmwareError as error:
        print(f"{args.firmware}: {error}", file=sys.stderr)
        return 1

    definition = json.loads(data)
    if args.output is None:
        sys.stdout.buffer.write(data)
    else:
        with open(args.output, "wb") as file:
            file.write(data)
    labels = definition["layouts"].get("labels") or []
    print(
        f"found {definition.get('name', 'an unnamed board')}: "
        f"a {definition['matrix'].get('rows')} × {definition['matrix'].get('cols')} matrix, "
        f"{len(labels)} layout option{'' if len(labels) == 1 else 's'}",
        file=sys.stderr,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
