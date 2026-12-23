# Release checklist

How a release runs is in [engineering.md](engineering.md). The first delivery plan is in this file's Git history.

**Before merging**
- [ ] CI is green on the last commit.
- [ ] New screens were looked at in a browser on a phone and a desktop size, not only tested.
- [ ] If the prompt or tools changed: `PROMPT_VERSION` was raised, every evaluation was run again, and the README has the new counts.
- [ ] README claims match something that was run. Gaps are listed.
- [ ] No keys, real client details or private files are staged.

**After merging**
- [ ] `/api/health` reports the merged commit.
- [ ] The nine reference amounts are right on the live site.
- [ ] Lender rules on the live site are the brief's. The release check fails otherwise.

**From time to time**
- [ ] A fresh clone still works by following the README.
- [ ] The free AI models still exist and still support tool calls.
