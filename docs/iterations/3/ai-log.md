Tools used

Codex helped with the game’s star ratings, exercise overview, and responsive layout. I asked for step-by-step guidance and made the changes myself. Codex also helped me update the tests to expect stars in the completion message.

Where we disagreed with the AI
- Exercise overview placement. Codex first suggested displaying the two level cards directly on the Game page. They took up too much space on phones, so I moved them into a Level info dialog and placed the button above the note progress indicators.

Where the AI was wrong
- Mobile layout. The first CSS suggestions left the heading and action controls positioned over the note pads. I noticed the overlap when checking the layout at phone widths and moved both sections above the pads on mobile.
- Level info button. After moving the button into the game controls, it stopped opening the dialog because it inherited pointer-events: none. I added pointer-events: auto to the button so it could receive clicks again.

Lesson: Codex helped me find the relevant components and reuse the saved best attempt count for star ratings. Checking the page at different screen widths and trying the controls in the browser caught layout and interaction issues that the automated checks didn’t cover.
