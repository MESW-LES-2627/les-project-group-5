# Retrospective - Iteration 4

## What went well

- **Estimates were made together before starting.** The whole group estimated every issue at the planning meeting. The estimates were generally close to the real effort, because we now know the project well and have learned how long our tasks take. *(Add one example here if you have numbers.)*
- **Both goals from Iteration 3 were met.** We added automated integration tests (#137), and we fixed and improved existing features (#142).
- **Reviews caught real problems.** Reviewers found issues in #138 and #141 before they were merged.
- **Head mode lets more players play.** People who cannot or do not want to use their hands can now play with head movement.

## What we should do differently

- **Write down group decisions so we can track them.** Some decisions were made in conversation and never recorded, for example the hand sensitivity value (#147). Later nobody was sure what was decided or why.
- **Check open PRs before starting related work.** Three open PRs used migration `006` and two used `007`, and the same story was built twice (#145 and #146). Before starting a story or a migration, we will check the open PRs and the issue board.

## Are there any puzzles

- **How do we test the camera without a webcam?** Some of us cannot test hand and head tracking on their own computer. We don't yet know the best way to test it: recorded video, mocks, or a shared test machine.
- **What can Semgrep not scan?** We know that Semgrep finds some problems, but we don't know which kinds it misses, so we don't know what else to check by hand.

## What we will try in the next iteration

- **Keep a decisions log.** Every group decision is written down in the issue or a decisions file, with its date and reason.
- **Try recorded video for camera tests.** One person tries a recorded video as input for the tracking tests and reports to the group whether it works.
- **Document what Semgrep covers.** One person writes down what our current rules cover and which problems still need manual review.
- **Prepare the final presentation early.** Plan the demo, practice it end to end, and test it on the machine we will present on.