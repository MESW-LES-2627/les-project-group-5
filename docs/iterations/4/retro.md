# Retrospective - Iteration 3

## What went well

- **Estimates were made at the planning meeting.** Last iteration many estimates were filled in after the work was done. This time every issue got its estimate at the start, and only the *Real Estimate* was filled in at the end, so we can now compare the two.
- **Every PR was reviewed on GitHub.** Reviewers were requested and approvals were given on GitHub, each one with comments saying what was done doing the review, so anyone reading the repository can see that each PR was reviewed. 
- **The work was spread over the iteration.** Features were merged throughout the iteration instead of in the last days, which left time to test the increment as a whole.

## What we should do different

- **Assign dependent user stories to the same person.** When one story needs another, different people had to wait for each other or guess how the other part would work. Giving related stories to one person avoids that. 
- **Acceptance tests are still manual.** Each PR is checked by following the "How to test" steps by hand, which takes time and can miss regressions when other features change. 

## Are there any puzzles

- **The music part is still unclear to most of the group.** Scales, keys and how notes map to the layouts are understood by only a few people, so changes to that part depend on them. We don't yet know the best way to spread that knowledge: a short walkthrough, written notes, or pairing on the next music story.

## What we will try in Iteration 4

- **Improve and automate our tests.** Start by turning the manual acceptance steps of the most important stories into automated tests that run in CI.
- **Focus on improving the existing features.** Spend the iteration on quality and polish instead of adding many new ones.