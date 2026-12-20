# Memory — project notes

Series game (Summing / FruitsNINE / SameGame / Lights Out / Rush Hour /
Sokoban / Bejeweled / Vexed / MineHunt): keep the bright series look,
`logic.js` + tests, vanilla JS UI, localStorage keys prefixed `memory-`,
Apps Script leaderboard, PWA, GitHub Pages via Actions.

Rules that must not drift:

- Card-pair matching: Normal = 4x4, 8 pairs; Hard = 6 cols x 5 rows,
  15 pairs. One move = flipping two cards; the counter increments on the
  second flip. Records rank by moves ascending, then seconds ascending,
  per mode. Rules are stated in README and How to Play; keep in sync.
- A mismatched pair flips back after ~700ms (`MISMATCH_MS`); a third tap
  during that window is ignored. State applies immediately; the CSS flip
  animation never blocks input. Tiles persist across renders so the flip
  transition animates. Timer starts on the first flip.
- Symbol glyphs carry inline saturated colors on white card fronts;
  check computed color vs background when touching card styles (the
  MineHunt white-on-white lesson).
- Saved game (`memory-save`, version 1) is restored only when
  `isValidSavedGame` accepts it; e2e seeds that exact format, reloads,
  and wins.
- Unit tests simulate 1,000 deals per mode (each symbol exactly twice,
  shuffle uniformity, perfect-memory move distribution); do not weaken.
- Ship a real PNG `apple-touch-icon.png` (180x180) in the repo root,
  linked with the per-game query `?v=memory3` for both apple-touch-icon
  and rel=icon. Include the PNG in the workflow cp list and the service
  worker shell.
- Bump `CACHE` in `sw.js` in the same commit whenever a shell file
  changes, and update the e2e cache-version expectation with it.
- `config.js` ships with an empty `leaderboardApiUrl`; the real Apps
  Script URL goes in the `LEADERBOARD_API_URL` repository variable,
  never in git.
