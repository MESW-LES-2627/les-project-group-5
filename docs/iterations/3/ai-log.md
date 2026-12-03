# AI Log - Iteration 3

## Tools used
- Copilot integrated in VS Code, for Game User Stories implementation and resolve merge conflicts.

## Where we disagreed with the AI
- First AI was creating a separated page for the Game layout instead of reusing the Instrument page.

## Where the AI was wrong
- **Files in the wrong place.** The AI created files outside the proper feature folder. We moved them into the repository's existing structure.
- **Migration separation.** The AI first proposed separate game migrations numbered `004` and `005`. The second game migration only changed columns introduced by the first. After review, we combined the game schema changes into one `005` migration and removed the unnecessary backfills.
- **Exercise validation duplicated the JSON catalog.** To reject unknown exercise IDs on the server, the AI added a hard-coded list that must be kept in sync with the web exercise JSON. This prevents unknown IDs from being saved, but it duplicates data and can become stale if the exercise catalog changes.