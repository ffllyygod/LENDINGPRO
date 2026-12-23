# LendingPro · Original product design brief

**Design for the conversation.** A broker should be able to answer three questions in order. How much? Why that amount? What changes if we edit one assumption? Take only the single-entry, multiple-lender workflow from Quickli. Develop the layout from this brief. Do not reproduce its split-screen composition, toolbar, teal palette, green grid, icons, logos, customer details or typography. The reference image stays outside product assets and build contexts.

## Composition

Use a financial report with a clear reading order. One column of content on the page, up to about 1120px wide. Keep the scenario title and status on the left of a quiet header, Saved scenarios and Save on the right. No marketing page or decorative dashboard tiles.

**First visit** — Present one household form in three short labelled groups. On desktop use a horizontal grid of fields within each group. On mobile, stack in reading order. Offer a clearly labelled sample selector, visible units and one Calculate button. Never show fake amounts or empty charts.

**Calculated** — Insert a results section above that same form. Move focus to its heading on intentional calculation, preserve field values and provide an Edit inputs jump. Keep the comparison in view while desktop users adjust inputs where space permits. At limited heights prioritise an unobscured form and a jump back to the last result. The content below illustrates the assignment's second case.

```text
Investment scenario          Calculated · Unsaved              Saved scenarios      Save

Highest estimated borrowing · AUD
$935,000                A and C share the highest estimate. Both reach their DTI cap.
                                                             Ask about this scenario

                          Lender A             Lender B             Lender C
Maximum                   $935,000             $926,000             $935,000
                          Joint highest                             Joint highest
Monthly repayment         $5,660.01            $5,486.52            $5,781.30
Limited by                Debt-to-income       Servicing            Debt-to-income
                          Why A?               Why B?               Why C?

Your inputs                                                                  Edit inputs
Household and income      ·      Expenses and commitments      ·      Loan term
```

Use a single semantic table with metric row headers and lender column headers. The repeated maximum is intentional. The headline answers the immediate question and the table preserves direct comparison. Keep order stable across runs. For a fourth lender allow an extra column if space permits or switch to compact rows. Never assume exactly three results. For all zero show “No borrowing capacity under these assumptions” and no highest badge.

**Why this amount?** — Each Why control opens an accessible explanation below the matrix. Start with a plain sentence comparing the two caps. For B, “The monthly budget supports about $926,297 before rounding. The debt cap allows $1,095,000.” Show the signed surplus calculation, policy floor versus declaration, counted rent, commitments, assessment versus actual rates, both limits and rounding. Mark the limiting amount with text and weight. Use labelled numbers for the evidence. Avoid extra charts or a second source of arithmetic.

**Ask** — Keep the comparison visible, collapse the form to an editable summary and open a right-hand question panel beside results where space allows. Preserve disclosure state and focus. On narrower screens stack chat directly below the comparison with a return link. The first prompt can be “Why are these amounts different?” Keep answers tied to the active calculation.

**What changed?** — In the same matrix add a clearly labelled preview row and signed changes below the baseline, supplied by the server. Keep the headline explicitly labelled as original. Show the proposed field change and overall difference next to each other. Use the following as an acceptance example only.

```text
Preview only · Total credit card limits  $15,000 → $5,000
Highest estimate  $935,000 → $973,000  (+$38,000)        New leader  B

                          A                    B                    C
Original                  $935,000             $926,000             $935,000
Preview                   $935,000             $973,000             $935,000
Change                    $0 · DTI cap         +$47,000             $0 · DTI cap

Show calculation                                            Discard     Use as draft
```

Keep original repayment and constraint rows visible or accessible with clear baseline labels. Evidence for each variant must identify its inputs. Applying a draft triggers server recalculation, never an automatic save. Discard returns to the exact original. If time is short, omit draft application and retain read-only preview plus discard.

## Visual identity and accessibility

> Superseded in part on 23 December 2026. The owner asked for a modern, minimal look, so the build uses a white page and one sans-serif family (Public Sans) instead of ivory paper and a serif headline. Ink and the accessibility rules below still apply. Later the same day the owner asked for better colour, so cobalt became deep green, with gold only for the highest offer and the logo.

- Warm ivory paper (#FAF9F5), midnight ink (#162338), deep cobalt actions (#2346A0), subtle blue washes (#EAF0FF) for focus areas. Use thin rules, whitespace and typography for grouping. Test contrast on the rendered page and keep focus rings obvious.
- Use a restrained serif for the headline estimate and a readable sans for labels. Prefer already available fonts and tabular numerals. Aim for 44–56px headline, 20–24px maxima and 16px body on desktop. Scale down for small screens without clipping. Avoid gradients, pill clusters, animated counters and oversized decorative elements.
- At 360px use compact lender rows with maximum on the first line and monthly payment plus constraint on the next. Put evidence below the group. No page-wide horizontal scroll. For previews show before, after and delta together per lender.
- Edits label previous results stale and disable Save and Ask until recalculation. Keep errors beside fields and link from a summary. Announce calculation status politely. Respect reduced motion. Never use colour alone to convey a leader, failure or change.

## How to judge improvement

These are proposed usability checks. No comparative usability study has been run. Test with synthetic inputs and record actual results.

| Task | Pass condition |
|---|---|
| Case 2 desktop, first glance | Identify both leaders and the $935,000 maximum without opening any controls. |
| Explain B | One disclosure reaches both limits and the $7,380 surplus. Repayment is clearly separate. |
| Preview $5,000 cards | Identify B's +$47,000 and the overall +$38,000 without subtraction. Inspect B's $7,760 preview surplus. Discard keeps the original. |
| Change scenario during chat | No late answer under a different household. |
| 360px, case 3 | Compare all maxima in one group and distinguish negative surplus from $0 repayment. |
| 200% zoom, keyboard, fourth lender | No inaccessible controls, overlapping figures or missing results. Focus returns after closing chat. |

Capture desktop entry, comparison, asking and mobile states when implemented. Check the tasks above and revise failures. Judge success by clarity, effort and accuracy. Do not optimise for screenshot similarity.
