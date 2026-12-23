# Calculation contract · PDF pp. 2–6

[Reference CSV](reference.csv) is test data in AUD. The final three columns come from the assignment. The four preceding breakdown columns are independent calculations, displayed to cents where needed. Do not round intermediate values to match display. Copy the fixtures into typed tests or consume them directly as test data. Do not ship a case lookup in production.

## Request dictionary

| Field | Meaning | Input |
|---|---|---|
| applicantType | Household | single or couple |
| dependants | Number supported | whole ≥ 0 |
| netMonthly | Combined after-tax income | AUD/month |
| grossAnnual | Combined gross income | AUD/year |
| rentMonthly | Gross investment rent | AUD/month |
| livingMonthly | Declared living expenses | AUD/month |
| repaymentsMonthly | Existing loan payments incl. car/personal/home | AUD/month |
| loanBalances | Outstanding principal across existing loans | AUD total |
| cardLimits | Sum of approved credit limits | AUD total |
| termYears | Proposed term | whole positive years, default 30 if omitted |

**Pay periods, added 23 December 2026 at the owner's request.** The five income and expense fields with a period may instead arrive in `enteredAs`, as an amount and `week`, `fortnight`, `month` or `year`. The API converts through a full year of 52 weeks, 26 fortnights or 12 months, rounds to the cent, and ignores any monthly or yearly figure sent beside it. The formulas below do not change.

Proposed transport convention for input money is an unsigned plain AUD decimal string with at most two fractional digits. CSV, examples and UI show values in dollars. Keep identifiers and units consistent across tools and REST. Output amounts are decimal strings too. Allow a leading minus sign for signed surplus, raw DTI and deltas. Numeric counts travel as integers. Reject blanks, nulls, exponent strings, negatives, booleans, duplicate/unknown fields where supported, non-finite and unsafe values. No silent coercion of blanks to zero. Allow explicit zero. Proposed technical bounds are 0–100 dependants, 1–100 years and up to 999,999,999.99 per money field. Document these as demo choices. Reject with specific feedback. Never invent a relationship between gross and net or auto-add rent to gross.

## Seed data only

| key | actual bp | buffer bp | counted rent bp | card bp/month | single AUD | couple AUD | per dependant AUD | max DTI multiple |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| A | 609 | 300 | 8000 | 300 | 2500 | 3700 | 900 | 6 |
| B | 589 | 300 | 7500 | 380 | 2700 | 4000 | 1000 | 7 |
| C | 629 | 250 | 8500 | 300 | 2400 | 3500 | 800 | 6 |

100 basis points = 1 percentage point. Thus A assesses at 9.09% and charges 6.09%. Rules are fictional. No external policy replaces them.

## One pure server function per lender

Use consistent decimal arithmetic, e.g. the Decimal implementation available with Prisma, with sufficient working precision for powers and differences. Keep ORM queries outside the pure function. Use one type end to end internally. Never mix basis points with decimal fractions.

1. minimum = selected base + dependants × extra. used = max(livingMonthly, minimum).
2. countedRent = rentMonthly × rentBp / 10000. cardCost = cardLimits × cardBp / 10000. surplus = netMonthly + countedRent − used − repaymentsMonthly − cardCost. Preserve negatives.
3. n = termYears × 12. For annual basis points b, r = b / 120000. Annuity factor F(b) = (1 − (1 + r)^(-n)) / r, or n when r = 0. Servicing = max(0, surplus) × F(actualBp + bufferBp).
4. Raw DTI = grossAnnual × multiple − loanBalances. Preserve raw value in details. Proposed safe floor for usable DTI is zero. No subtraction of card limits or monthly payments here.
5. Compare unrounded servicing and usable DTI. The smaller binds. For exact equality expose both reasons (primary servicing with a tie flag if an enum needs one). Maximum = 1000 × floor(min(servicing, usable DTI) / 1000). Floor once. Across lenders identify all equal highest positive **rounded** maxima.
6. Actual monthly repayment = maximum / F(actualBp). Return nearest cent, proposed half-up. No buffer here. A zero maximum yields zero repayment. Distinguish non-positive surplus, exhausted DTI and a positive amount below one thousand.

### Worked trace · case 2, B

The couple floor is 4,000 + 2 × 1,000 = 6,000. Counted rent is 1,800. Card cost is 570. Surplus is 12,800 + 1,800 − 6,000 − 650 − 570 = 7,380. At 8.89% over 360 months the servicing limit is approximately 926,297.26. DTI allows 1,095,000. Floor to 926,000 and price at 5.89% to obtain 5,486.52 per month. Lowering the card limit to 5,000 reduces card cost to 190, increasing surplus to 7,760. Servicing becomes approximately 973,992.79 and the maximum becomes 973,000. Never confuse a $47,000 change for B with the $38,000 change in the overall highest offer.

## Additional tests and assumptions

- Replace case 1 A net with 2,800 for exactly zero surplus. With 2,801 the surplus is positive and maximum still zero. With declared 2,500 instead of 2,200 the result stays unchanged.
- Case 1 A with gross 100,000 and balances 100,000.01 gives DTI 499,999.99 and maximum 499,000. With balances 100,000 exactly expect 500,000. Above 600,000 expect zero and a DTI explanation.
- Synthetic zero-rate rule with zero buffer, 1 year, surplus 1,000 and available DTI 12,000 gives equal limits, 12,000 maximum and 1,000 monthly. Test zero actual with positive buffer separately.
- Property checks holding other inputs fixed: increasing expenses, balances or limits cannot raise capacity. Higher net cannot reduce it. A higher buffer alone cannot increase it. Repayment is based on the floored principal. Exercise fractional cents from rent shading and large valid inputs.
- Negative DTI handling, tie presentation, supported ranges, precision and rounding conventions beyond the PDF are explicit choices. Describe them in the README. Do not reject case 2 because gross and net look unusual.
