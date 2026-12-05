// lint819: the layout breaks still open on tools/test-layout.mjs's key states. NOT exemptions: a worklist.
// Every ONSCREEN, TAPSIZE, CROWD, EVENGAP, ALIGN and BALANCE break here was fixed (2026-11-27); what is left is
// FONTS (more than 3 type sizes on a page) and WORDS (more words than a glance reads). Fixing those means merging
// text roles or cutting words, which changes what a page says: the owner's call, not a layout fix.
// test-layout fails on any break not here and not in tools/layout-allow.cjs, and names entries here that no longer
// happen (fixed: delete them). Written by `node tools/test-layout.mjs --baseline`; never add a line by hand to get green.
module.exports = [
  "450x1000 L6-intro FONTS page", // 6 font sizes: 13, 15, 20, 22, 27, 31
  "450x1000 fail FONTS page", // 5 font sizes: 15/16, 18/19, 21, 26, 29
  "450x1000 fail WORDS page", // 23 words: Oh no! Too many eggs lost more wins to a free spin A farm ...
  "450x1000 levels FONTS page", // 4 font sizes: 16, 18, 21, 24
  "450x1000 trail-tell FONTS page", // the map's own four sizes (the line above): the puzzle's line and badges add none
  "450x1000 store FONTS page", // 5 font sizes: 16/17, 19/20, 24, 26, 28
  "450x1000 store WORDS page", // 21 words: Speckled Cream shell with brown freckles. Lucky Freckles First crack is free The power ...
  "450x1000 title FONTS page", // 4 font sizes: 13, 18/19, 21, 29
  "450x1000 title WORDS page", // 13 words: Get every egg home to the hen FREE PLAY Level Levels Daily Extras
  "450x1000 win FONTS page", // 8 font sizes: 14, 17/18, 19, 23, 25/26, 31, 41, 68
  "853x384 L12-play FONTS page", // 4 font sizes: 11, 13/14, 16, 18
  "853x384 fail FONTS page", // 5 font sizes: 12/13, 15/16, 17, 21, 24
  "853x384 fail WORDS page", // 20 words: Oh no! more wins to a free spin A farm friend can help RETRY ...
  "853x384 store FONTS page", // 4 font sizes: 12, 14, 18/19, 21
  "853x384 store WORDS page", // 21 words: Speckled Cream shell with brown freckles. Lucky Freckles First crack is free The power ...
  "853x384 title FONTS page", // 5 font sizes: 11, 15, 18/19, 22, 30
  "853x384 title WORDS page", // 13 words: Get every egg home to the hen FREE PLAY Level Levels Daily Extras
  "853x384 win FONTS page", // 8 font sizes: 12, 15/16, 17, 19, 22, 26, 35, 42
];
