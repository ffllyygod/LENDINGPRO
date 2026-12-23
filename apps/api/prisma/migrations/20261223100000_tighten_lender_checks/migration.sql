-- PostgreSQL sorts NaN above every number, so ">= 0" alone accepts it.
-- An upper bound rejects NaN. Blank keys and names are rejected as well.
ALTER TABLE "lender"
    DROP CONSTRAINT "lender_minimums_check",
    ADD CONSTRAINT "lender_minimums_check" CHECK (
        "minExpenseSingle" BETWEEN 0 AND 999999999.99
        AND "minExpenseCouple" BETWEEN 0 AND 999999999.99
        AND "minPerDependant" BETWEEN 0 AND 999999999.99
    ),
    DROP CONSTRAINT "lender_dti_check",
    ADD CONSTRAINT "lender_dti_check" CHECK ("maxDtiMultiple" > 0 AND "maxDtiMultiple" <= 999.99),
    ADD CONSTRAINT "lender_names_check" CHECK (btrim("key") <> '' AND btrim("name") <> '');
