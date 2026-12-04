# AI Log - Iteration 3

## Tools used
- Claude (Claude Code), in the account and security stories (resend the confirmation email, don't reveal who has an account, only I can reach my data), saving the settings to the account, and PR reviews.
- Copilot integrated in VS Code, for Game User Stories implementation and resolve merge conflicts.
- Codex helped with the game’s star ratings, exercise overview, responsive layout and also helped updating the tests to expect stars in the completion message.

## Where we disagreed with the AI
- First AI was creating a separated page for the Game layout instead of reusing the Instrument page.
- Codex first suggested showing the two level cards directly on the Game page. They took up too much space on phones, so we moved them into a Level info dialog and put its button above the note progress indicators.

## Where the AI was wrong
- **Files in the wrong place.** The AI created files outside the proper feature folder. We moved them into the repository's existing structure.
- **Migration separation.** The AI first proposed separate game migrations numbered `004` and `005`. The second game migration only changed columns introduced by the first. After review, we combined the game schema changes into one `005` migration and removed the unnecessary backfills.
- **Exercise validation duplicated the JSON catalog.** To reject unknown exercise IDs on the server, the AI added a hard-coded list that must be kept in sync with the web exercise JSON. This prevents unknown IDs from being saved, but it duplicates data and can become stale if the exercise catalog changes.
- **Mobile layout.** The first CSS suggestions left the heading and the action controls on top of the note pads. We noticed the overlap when checking the layout at phone widths, and moved both sections above the pads on mobile.
- **Level info button.** After the button was moved into the game controls, it stopped opening the dialog because it inherited `pointer-events: none`. We added `pointer-events: auto` to the button so it receives clicks again.
- **"Saving failed" message out of sight.** When saving the settings to the account fails, the first version showed the message below the settings panel, outside the screen. We found it by testing in the browser and moved it under the page heading.
- **A false alarm in the timing check.** For "don't reveal who has an account", we measured if login takes longer for an existing email. With few measurements, a 16 ms difference looked like a leak. With more measurements the difference was 0.2 ms, which is noise. We now repeat timing checks enough times before trusting them.
- **Too much logic in one place.** The first version of the settings sync put the login flow in one long function, which failed the lint complexity rule. We split it into a small helper.
