# 017 · 24 December 2026, IST · A hard test, and answers to the right question

**Goal** — The owner asked for a hard test from an interviewer's point of view, and then for every flaw it found to be fixed.

**How it was tested** — Two separate Claude agents who were not told of earlier findings. One tried to break the app. One graded it with the brief's scoring table. The calculator matched a new Python version in 2,209 cases, with no difference. The faults were in the assistant and in how the live site starts.

**Bugs found and fixed**

| What the user would see | Cause |
|---|---|
| The live chat answered one of the brief's four questions, then said "unavailable" three times | NVIDIA was busy for about ten seconds and gave no time to come back. Our router then rested it for a minute |
| The first visitor after a quiet spell read "The calculator isn't answering", and it stayed that way | The sleeping host can answer 502 at once. The page was only ready for a slow reply |
| "What should their income be to borrow $1 million?" was declined as advice | The second check for advice looked for "should" and "borrow" near each other |
| "How would the repayment change?" was answered with loan amounts | The answer to a what-if never looked at which figure was asked for |
| "Net and gross both rose 10%" was not understood | The sentence was split at "and", which left the 10% with gross only |
| A new question was refused because of a number in the one before it | The model called it a follow-up, and the older question was still waiting for a detail |
| The first fix for "net and gross" passed its tests and still failed with the real model | It quotes words that are apart as "net ... rose 10%". The scripted test had quoted them whole |
| Gross income showed as $160,00 at 1280px | The pay-period menu left too little room |

**Decisions**
- **Wait, do not switch keys.** A busy provider rests for 3 seconds, then 6, then 12, up to a minute. A question may wait for that twice, inside its 15 seconds. The spare key is still only for a rejected key.
- **Only requests that change nothing are repeated.** A save is never sent twice, because a 502 does not prove that the first one failed.
- **One amount for net and gross must be a percentage or have a period.** "$1,000 more" would be a month for one and a year for the other.
- **The resolver was split into named steps.** It was one function of about 150 lines. The old and new versions gave the same result for 120,000 random proposals.

**A real check** — I asked the real model eight questions, five seconds apart. All four questions from the brief were answered, two of them after a retry. Of the other four, two were answered and two met a busy service, which led to the second retry. A later run of the broker set gave eight right answers and then only refusals, so it was stopped and not saved.

**Not checked** — The question sets with the real model after these changes, a real cold start of this version, Safari, Firefox, a real phone and a screen reader.

## What this taught

A limit that protects a service can hurt more than the fault it guards against. The provider was away for ten seconds and our rule made it sixty. Measure how long a failure lasts before choosing how long to wait.

**Question** — Why did the tests for the router not catch this? They proved that it rests for a minute after a 429, as designed. Nobody had asked whether a minute was right.

**To try** — Set `FIRST_BUSY_WAIT_MS` to 60,000 in `provider-router.ts` and run its tests. Read which ones fail, and why.

**For the next AI** — The prompt did not change, so it is still `ask-6`. Run all four question sets once the free allowance is back, then update the README table. Do not save a run that met refusals.

**AI use** — Claude agents did the testing. Claude Code checked their findings, wrote the fixes, tests and this entry. The owner asked for the test and the fixes. The owner's review of the code is pending.

**Next** — Rerun the question sets, then merge.
