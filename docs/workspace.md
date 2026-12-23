# Screen design

A broker should be able to answer three questions in order. How much? Why that amount? What changes if one detail changes?

This describes the app as built. The first design, with a cream page and a serif headline, is in this file's Git history. The workflow of entering a client once and comparing lenders was inspired by Quickli. The layout, colours and wording are original.

## Calculator

- **First visit.** One form in short groups, three sample clients, and one Calculate button. No made-up amounts or empty charts.
- **Results.** The highest amount leads. Below it is one table with a column per lender, or a row per lender on a phone: maximum, repayment, what limits it, and both limits as bars. The shorter bar is solid, because lenders use the lower limit.
- **Show working.** Every step for one lender, in the order a person would check it.
- **Ask.** Beside the results on a wide screen, below them on a phone. An answer never changes the scenario by itself.
- **Warnings.** Unlikely details, such as take-home pay above gross pay, are pointed out above the results. They never block a calculation.
- **Out of date.** Editing a detail marks the results as old and switches off Save and Ask until the next calculation.

## Saved scenarios

A drawer lists them, newest first. **Compare two** turns the list into checkboxes, then shows each lender's amount, the difference, and only the details that differ.

## Lender rules

Anyone can read the rules and recent changes. The admin password unlocks editing, describing a lender in plain English, and undo. Undo appears only on changes that can still be undone.

## Look and accessibility

- White cards on a very pale green page, deep green for actions, one typeface (Public Sans). Gold marks only the highest amount and the logo.
- Colour never carries meaning alone. "Highest" and "+$47,000" are words too.
- After an action, focus moves to the result or to the first field with a mistake.
- Works from 320px wide without scrolling sideways. Long amounts and names wrap.

## Checks for a new screen

| Check | Pass |
|---|---|
| 320, 360, 768 and 1440px | Nothing overlaps or scrolls sideways |
| Keyboard only | Everything can be reached, and focus is visible and goes somewhere useful |
| Automated accessibility scan | No findings |
| Four or more lenders | Every amount stays readable |
| Slow or failed request | The page says what happened and keeps what was typed |
