# 015 · 23 December 2026, IST · Describe a lender in plain English

**Goal** — The owner asked to add a lender by writing about it in normal English, and to show the OutPro Global logo.

**Result** — The lender page has a text box. "Same as Lender A, but call it Coral Mutual and make the rate 5.49%" fills in the ordinary form. Each field says where its value came from. The person checks it and presses **Save lender**, which writes the database row as before. The logo appears with the words "Built as a technical assessment for".

**How it works**
1. The AI gets the text and the lender names. It never gets the password or the current rules.
2. It must call one tool. For each rule it sends a value and the words it copied that value from.
3. The server keeps a value only if it is in the text, in the right unit, and in the quoted words.
4. For "same as Lender A", the server copies the other rules from the database, not the AI.
5. Numbers that were not used are listed, so nothing is dropped quietly.

**Decision** — The owner's words were that the AI "adds the row". One step was added: a person confirms. One misread rate would change every later calculation.

**Bugs the real AI found** — The scripted tests passed, but two real replies failed. "Drop the buffer by 0.5%" came back as -0.5, and "a low buffer" came back with no value. The schema refused both and lost the whole form. Now one unclear rule becomes a note.

**Bug found by CI** — Everything passed locally, but CI ran the test files in another order. The last lender test left an extra lender in the shared test database, so 13 assistant tests failed. The lender tests now restore the brief's lenders when they finish. Running the files in that order and in two random orders passes.

**Proof** — 359 API unit, 111 integration, 52 web unit and 40 browser tests. 14 of 14 descriptions with the real model. All main screens were measured at 320, 360, 390, 430, 768 and 1024px, and none scrolls sideways.

**Not checked** — Descriptions in other languages, a real phone, Safari and Firefox.

## For you to learn

The AI turns loose text into a structure. It is good at that and bad at being trusted. So the server treats its reply like any other user input: check it, and show where it came from.

**Quick question to rehearse** — "Could someone trick the AI into changing a lender?" No. The route needs the password, returns a form and cannot write to the database.

**Left for the owner** — Add and remove a test lender on your own machine, not on the live site, because the release check expects the original rules.

**For the next AI** — `lender-draft.ts` has no database or AI code, so test new rules there first. The chat and this route share one `ProviderRouter`, and so one rate limit.
