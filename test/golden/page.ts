// A golden page is a standalone document a reviewer can open from disk, so
// every change to the output shows as a diff and in a browser.
//
// render returns one line. The page breaks it before each block-level tag so
// a diff shows which element changed. Those breaks only add whitespace
// between elements in block, flex and grid boxes, where it lays out as
// nothing, so the page draws exactly what the string does.
const blockTag = /<(?=section|div|h[1-6]|input|label class="chavi-tab"|ul|li)/g;

export function goldenPage(title: string, board: string): string {
  board = board.replace(blockTag, "\n<").trimStart();
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} - chavi-viz golden page</title>
<link rel="stylesheet" href="../../src/base.css">
<link rel="stylesheet" href="../../src/theme.css">
</head>
<body>
${board}
</body>
</html>
`;
}
