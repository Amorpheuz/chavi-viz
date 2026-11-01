# chavi-viz

The language of a framework-neutral package that renders a keyboard's physical layout and the keymap on it.

## Language

**Layout**:
The physical geometry of one build of a keyboard: its Keys in a fixed order. It describes the options actually fitted (ISO Enter or ANSI, one space-bar split), never the alternatives a PCB supports. It carries no Labels.
_Avoid_: Board, physical layout, KLE, variant

**Key**:
One physical key on a Layout: a rectangle, or two overlapping rectangles for an ISO Enter, placed and rotated in key units. A Key is known by its position in the Layout's order, and may also be given an id unique within its Layout.
_Avoid_: Switch, keycap, position

**Half**:
The side of a split keyboard a Key sits on, left or right. A Layout whose Keys name no Half is one piece; once one Key names a Half, every Key does.
_Avoid_: Side, hand, part

**Line**:
Which of a Half's left-to-right runs of Keys a reader hears a Key in, named by the Layout. Once one Key of a Half names a Line, every Key of that Half does, and the Half is read Line by Line instead of by where its Keys sit. It is not a matrix row, and it never changes the Layout's Key order.
_Avoid_: Row (the firmware's matrix row), reading row

**Keymap**:
An ordered set of named Layers placed on one Layout. One Layout can carry several Keymaps.
_Avoid_: Config, firmware, mapping

**Layer**:
One named, complete assignment of a Binding to every key of a Layout, active by default or while some key holds or toggles it.
_Avoid_: Page, mode, level

**Binding**:
What one Key does on one Layer, described for display rather than in any firmware's spelling: a Label for a tap or a change of Layer, optionally what a hold does (a modifier's Label or a Layer), and at most one Role. Two Bindings are special: transparent falls through to the Layer below, and none does nothing. A Binding an Importer wrote remembers the firmware code it came from, which nothing renders.
_Avoid_: Keycode, action, legend

**Layer action**:
The part of a Binding that changes Layer: a tap that toggles a Layer, switches to it or turns it on for one key (one-shot), or a hold that keeps it on while the Key is held. It shows as the target Layer's name, and on the board it is a shortcut to that Layer. The one place "action" is used; a Binding as a whole is never an action.
_Avoid_: Layer switch, layer keycode

**Label**:
The plain text shown on a Key for a Binding, often a symbol, with an optional spoken name for when the symbol reads badly aloud.
_Avoid_: Legend, keycap text, glyph

**Role**:
An owner-defined category name attached to a Binding — modifier, accent, navigation — that styling and the legend select on. A Binding has at most one Role, given to it directly or reached through a rule that matches its Label. The package fixes no list of Roles.
_Avoid_: Key type, category, class

**Legend**:
A Keymap's declared Roles in order, each with its Label, shown beside the board as a guide to its styling.
_Avoid_: Key, caption, colour key

**Importer**:
A translation from a firmware or editor file into a Layout, a Keymap, or both. Imported files are secondary sources; the package's own format is the one it renders. An Importer can run again over its own earlier output, keeping the owner's edits wherever the firmware has not changed underneath them.
_Avoid_: Parser, converter, loader
