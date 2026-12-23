# 014 · 23 December 2026, IST · Two reviews and their fixes

**Goal** — The owner asked for a hard test of the whole app, a list of what to improve, and the improvements.

**How it was tested** — A testing agent compared 410 made-up clients with a separate Python calculator, 21,930 figures in all, and found no difference. It also asked the assistant 167 questions. A second review, from another tool, listed 17 findings. I reproduced the serious ones in a browser before changing code.

**Main bugs and causes**

| What the user saw | Cause | Fix |
|---|---|---|
| `$12,800.00` left the results "out of date" and blocked saving | The form compared text with the API's `12800` | Compare by value |
| `650,50` became $65,050 | Every comma was removed | Remove commas only where they group thousands |
| A first save could vanish | The first question and first save each made a session cookie | The session starts with the first calculation. The chat never sets a cookie |
| "24 months" became 24 years | Only the number was checked | Units and signs belong to the number |
| Half of a two-part question was dropped, or two amounts were swapped | Each number was checked, but not what it was for | Each amount must belong to the detail beside it, and each part must be used |
| A payment holiday also cleared the debt | One rule covered every "no repayments" question | Change only the part that is named |
| One slow AI reply switched the chat off for 30 seconds | The slow provider rested while the other had no allowance left | Try a slow provider again when nobody else can answer |
| A limit of $11,999.99… was shown as $12,000 at 100% interest | 40 digits were too few | 100 digits |

**Proof** — 334 API unit, 106 integration, 49 web unit and 38 browser tests. Real model: 10/10, 26/26 and 24/24.

**Not explained** — After the previous release, two requests to the live API hung for over 25 seconds and then everything worked. Render was probably switching versions. This is a guess.

**Not checked** — Safari, Firefox, a real phone, a screen reader, and questions that are not in English.

## For you to learn

A check can be correct and still ask the wrong thing. The old check asked "is this number in the question?" The better one asks "is this number in the question, for this detail, in this unit?" The evaluation had the same weakness: it passed an answer about the wrong lender, because it never read the text on screen.

**Quick question to rehearse** — "All your tests passed. Why were there still bugs?" The tests held the cases I had thought of. A tester who did not know the code tried things I had not, such as cents, minus signs and two changes at once. Each find is now a test.

**Left for the owner** — Read the private bug guide and pick two bugs to tell as stories.

**For the next AI** — Reproduce a finding before fixing it. When you relax a tool schema, check the meaning on the server, because the model will use the freedom.
