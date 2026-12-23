# 019 · 24 December 2026, IST · The last misses

**Goal** — Run every question set with the real model on the finished code, and fix what it gets wrong. The owner asked for the misses to be fixed.

**Bugs found and fixed**

| What the user would see | Cause |
|---|---|
| "What if school fees end?" could set all living expenses to $0 | The model proposed it. The server accepts a zero without a number, because "the tenants moved out" needs that. One cost that ends is not the same as no costs |
| "Do not change my card limit to $5,000. Why is Lender B lower?" got a question back | The $5,000 was never used, so it was asked about |
| The same words could have become that change, if the model had proposed it | Nothing looked for "do not" |
| "What if they retire and rent rises by $500?" got a general question | It now asks for the new income |

**Decision** — Living expenses become zero only when the words say so, such as "no living expenses". Everything else is asked about. A needless question is a small cost, and a loan amount without any living expenses is a wrong answer to give a client.

**Also seen** — A real cold start of the live site. The API answered 502, the page said it was starting up and kept trying, and the results appeared after 29 seconds. Entry 017 listed this as not checked.

**The free limit** — At 12 questions a minute, NVIDIA refused after about seven. `EVAL_GAP_SECONDS` now sets a slower pace.

**Proof** — With the real model on the final code: 10/10 main, 26/26 held-out, 24/24 review and 26/30 broker. The four broker failures were refusals by the free service, and all four passed when asked again. Also 442 API unit and 136 integration tests.

**Not checked** — Safari, Firefox, a real phone and a screen reader. If the model leaves out part of a question without saying so, and that part has no number, the server cannot notice. This was not seen in these runs.

**One more, found after the release** — "What must they earn to borrow $1 million?", asked right after the card question, said $208 more a month instead of $588. The model had sent the earlier card change again with the new question. The check from entry 018 then found words that were not in the new question, and gave up. The server now drops a change that only repeats the question before. Three new integration tests failed before this fix. The question sets were not run again after it.

The README was also cut by about a quarter, at the owner's request.

## What this taught

A rule that is right for one detail can be wrong for another. Zero rent is an ordinary answer, and zero living expenses is almost never one. Ask what each value would mean for a real client.

**Question** — Why was this not caught when the question was added? The set scored it as a miss, "answered, expected a question", and an earlier model reply had passed. Read what a miss answered, not only that it missed.

**To try** — Ask "What if gym costs stop?" and "What if they had no living expenses?". Then find the line in `findAmount` that treats them differently.

**For the next AI** — Set `EVAL_GAP_SECONDS=20` for full runs. A refusal counts as a failure, so say which misses are refusals.

**AI use** — Claude Code ran the evaluation, found the causes, and wrote the fixes, tests and this entry. The owner's review of the code is pending.

**Next** — Merge, check the live site, record the video and submit.
