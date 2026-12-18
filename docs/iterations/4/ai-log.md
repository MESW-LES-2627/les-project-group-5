# AI Log - Iteration 4
## Tools used

- Codex and Claude were the AI tools used on this project.
- Codex helped implement the selectable sound setting: browser settings storage, sound previews, and migration `006`.
- Claude helped update tests for saved sound values and invalid sound ids.

## Where we disagreed with the AI

- **Explain first, then implement.** We asked Codex to explain the work file by file before making changes.
- **Layout was checked only with screenshots.** In #142 the AI verified the layout only with screenshots, while the reviewer tested it end to end.
- **Hand/head switching went into an oversized file.** The AI put the hand/head switching logic into `main.ts`, which was already too long.

## Where the AI was wrong

- **Some expected values were missed.** After adding sound to settings, three tests still expected settings without a sound value. The test output identified the missing `SoundPreset.SOFT` / `'soft'` expectations, which were then added.
- **Lint caught formatting problems.** The check reported style errors in the new settings changes. These needed correction before the full check could pass.
- **The checks were not rerun after the fixes.** The test and lint output should be checked again before merging.
- **Head angles depended on the camera position.** The head angles were measured from the camera, so a tilted webcam broke the play area.
- **Timing bugs when switching input.** There were two timing bugs when switching between hand and head (commit 0feb1e9).
- **Migration numbers collided.** The AI checked only its own branch, so three open PRs used migration 006 and two used 007.
- **Two formulas for stars.** The stars were calculated with two different formulas (#128).
- **Fast to build, but duplicated.** The AI made it fast to build the same story twice (#145 and #146).