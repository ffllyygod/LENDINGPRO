'use client';

import type { CalculationResponse, FieldError, PayPeriod, PeriodField } from '@api/contracts';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ApiFailure, api } from '@/lib/api';
import {
  type Draft,
  EMPTY_DRAFT,
  type FieldName,
  SAMPLES,
  quickErrors,
  sameDraft,
  toDraft,
  toRequest,
} from '@/lib/draft';
import { formatSavedAt } from '@/lib/format';
import { type SavedRef, keepWork, keptWork } from '@/lib/kept-work';
import { AskPanel } from './ask-panel';
import { ClientReport } from './client-report';
import { Comparison } from './comparison';
import { InputsForm } from './inputs-form';
import { MadeFor } from './made-for';
import { ScenarioList } from './scenario-list';
import { ServerStatus } from './server-status';
import { SiteHeader } from './site-header';

type Task = 'calculate' | 'save' | 'open';

export function Workspace() {
  // Set when the user comes back from the lender rules.
  const [before] = useState(keptWork);
  const [draft, setDraft] = useState<Draft>(before?.draft ?? EMPTY_DRAFT);
  const [name, setName] = useState(before?.name ?? '');
  const [calculation, setCalculation] = useState<CalculationResponse | null>(before?.calculation ?? null);
  const [saved, setSaved] = useState<SavedRef | null>(before?.saved ?? null);
  const [rulesAreCurrent, setRulesAreCurrent] = useState(before?.rulesAreCurrent ?? true);

  const [errors, setErrors] = useState<FieldError[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [task, setTask] = useState<Task | null>(null);
  const [listIsOpen, setListIsOpen] = useState(false);
  // Goes up when another client is loaded, which starts a new conversation.
  const [clientNumber, setClientNumber] = useState(0);

  // Only the newest calculation or open may update the screen.
  const latestRequest = useRef(0);
  const latestRules = useRef<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const errorSummaryRef = useRef<HTMLDivElement>(null);
  const [focusTarget, setFocusTarget] = useState<{ on: 'results' | 'errors' } | null>(null);

  useEffect(() => {
    latestRules.current = calculation?.rulesVersion ?? null;
  }, [calculation]);

  useEffect(() => {
    keepWork({ draft, name, calculation, saved, rulesAreCurrent });
  }, [draft, name, calculation, saved, rulesAreCurrent]);

  // The rules may have been edited since. If this check fails, saving still finds out.
  useEffect(() => {
    const usedRules = before?.calculation?.rulesVersion;
    if (!usedRules) return;
    api.lenderRules().then(
      ({ rulesVersion }) => {
        if (rulesVersion !== usedRules && latestRules.current === usedRules) setRulesAreCurrent(false);
      },
      () => undefined,
    );
  }, [before]);

  useEffect(() => {
    if (!focusTarget) return;
    const target = focusTarget.on === 'results' ? headingRef.current : errorSummaryRef.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: focusTarget.on === 'results' ? 'center' : 'start' });
  }, [focusTarget]);

  const inputsChanged = calculation !== null && !sameDraft(draft, toDraft(calculation.inputs));
  const outdated = inputsChanged || !rulesAreCurrent;
  const savedIsCurrent =
    saved !== null && !outdated && name.trim() === saved.name && sameDraft(draft, saved.draft);
  const hasUnsavedWork = !sameDraft(draft, EMPTY_DRAFT) && !savedIsCurrent;

  const mayReplaceWork = () =>
    !hasUnsavedWork || window.confirm('Replace the details on screen? Your unsaved changes will be lost.');

  /** Runs one request at a time and drops its answer if a newer one has started. */
  async function run<T>(kind: Task, request: () => Promise<T>, onDone: (result: T) => void): Promise<void> {
    const id = ++latestRequest.current;
    setTask(kind);
    setProblem(null);
    try {
      const result = await request();
      if (id === latestRequest.current) onDone(result);
    } catch (error) {
      if (id !== latestRequest.current) return;
      const failure =
        error instanceof ApiFailure ? error : new ApiFailure('unknown', 'Something went wrong. Try again.');
      if (kind === 'calculate' && failure.fields.length > 0) {
        setErrors(failure.fields);
        setFocusTarget({ on: 'errors' });
      } else {
        setProblem(failure.fields[0]?.message ?? failure.message);
      }
      if (failure.code === 'rules_changed') setRulesAreCurrent(false);
    } finally {
      if (id === latestRequest.current) setTask(null);
    }
  }

  function calculate(values: Draft = draft) {
    const found = quickErrors(values);
    setErrors(found);
    if (found.length > 0) {
      setFocusTarget({ on: 'errors' });
      return;
    }
    void run(
      'calculate',
      () => api.calculate(toRequest(values)),
      (result) => {
        setCalculation(result);
        setRulesAreCurrent(true);
        setFocusTarget({ on: 'results' });
      },
    );
  }

  function changeField(field: FieldName, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrors((current) => current.filter((error) => error.path !== field));
  }

  function changePeriod(field: PeriodField, per: PayPeriod) {
    setDraft((current) => ({ ...current, per: { ...current.per, [field]: per } }));
    setErrors((current) => current.filter((error) => error.path !== field));
  }

  function startWith(values: Draft, title: string) {
    if (!mayReplaceWork()) return;
    latestRequest.current++;
    setTask(null);
    setClientNumber((count) => count + 1);
    setDraft(values);
    setName(title);
    setSaved(null);
    setCalculation(null);
    setErrors([]);
    setProblem(null);
    setRulesAreCurrent(true);
    if (title !== '') calculate(values);
  }

  /** Puts a tested change on screen. It is not saved until the user saves it. */
  function applyVariant(variant: CalculationResponse) {
    latestRequest.current++;
    setTask(null);
    setDraft(toDraft(variant.inputs));
    setCalculation(variant);
    setErrors([]);
    setProblem(null);
    setFocusTarget({ on: 'results' });
  }

  function save(asNew: boolean) {
    if (!calculation) return;
    const { inputs, rulesVersion } = calculation;
    const request = { name, inputs, rulesVersion };
    void run(
      'save',
      () =>
        saved && !asNew
          ? api.updateScenario(saved.id, { ...request, revision: saved.revision })
          : api.createScenario(request),
      ({ calculation: stored, ...scenario }) => {
        setCalculation(stored);
        // A name typed while the save was running is newer, so it stays.
        setName((current) => (current === name ? scenario.name : current));
        setSaved({ ...scenario, draft: toDraft(stored.inputs) });
      },
    );
  }

  function open(id: string) {
    if (!mayReplaceWork()) return;
    void run(
      'open',
      () => api.openScenario(id),
      ({ calculation: stored, ...scenario }) => {
        const values = toDraft(stored.inputs);
        setClientNumber((count) => count + 1);
        setDraft(values);
        setName(scenario.name);
        setCalculation(stored);
        setSaved({ ...scenario, draft: values });
        setRulesAreCurrent(scenario.rulesAreCurrent);
        setErrors([]);
        setFocusTarget({ on: 'results' });
      },
    );
  }

  const title = name.trim() || 'Borrowing estimate';
  /** Browsers suggest the page title as the name of the PDF. */
  function printReport() {
    const original = document.title;
    document.title = title;
    window.addEventListener('afterprint', () => (document.title = original), { once: true });
    window.print();
  }

  const busy = task !== null;
  const saveStatus = () => {
    if (task === 'save') return 'Saving\u2026';
    if (outdated) return 'Calculate again before saving';
    if (savedIsCurrent) return `Saved ${formatSavedAt(saved.updatedAt)}`;
    return saved ? 'Changes not saved' : 'Not saved';
  };

  return (
    <>
      {calculation && <ClientReport title={title} calculation={calculation} outdated={outdated} />}
      <div className={calculation ? 'print:hidden' : ''}>
        <SiteHeader current="/">
          {(calculation !== null || hasUnsavedWork) && (
            <button
              type="button"
              className="btn btn-dark px-1.5 max-sm:text-sm sm:px-3"
              onClick={() => startWith(EMPTY_DRAFT, '')}
            >
              New
            </button>
          )}
          <button
            type="button"
            className="btn btn-dark px-1.5 max-sm:text-sm sm:px-3"
            onClick={() => setListIsOpen(true)}
          >
            Saved<span className="max-sm:sr-only">&nbsp;scenarios</span>
          </button>
        </SiteHeader>

        <main>
          {calculation ? (
            <h1 className="sr-only">How much can your client borrow?</h1>
          ) : (
            <div className="on-dark bg-brand-deep pt-8 pb-24 text-white sm:pt-12">
              <div className="relative mx-auto max-w-[70rem] px-4 sm:px-8">
                <MadeFor className="absolute top-1 right-8 text-white/80 max-lg:hidden" />
                <h1 className="max-w-2xl text-4xl font-bold tracking-tight text-balance sm:text-5xl">
                  How much can your client borrow?
                </h1>
                <p className="mt-4 max-w-prose text-lg text-white/80">
                  Enter one household to see what each lender would offer, and the reason behind every amount.
                </p>
                <p className="mt-7">Start with an example, or fill in the form.</p>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {SAMPLES.map((sample) => (
                    <li key={sample.label}>
                      <button
                        type="button"
                        disabled={busy}
                        className="btn btn-dark border border-white/45 text-left"
                        onClick={() => startWith(sample.draft, sample.label)}
                      >
                        {sample.label}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
          <div
            className={`mx-auto px-4 sm:px-8 ${calculation ? 'max-w-[70rem] pt-6 xl:max-w-[92rem]' : '-mt-14 max-w-[70rem]'}`}
          >
            <ServerStatus />

            <div role="alert">
              {problem && (
                <p className="mb-6 border-l-4 border-danger bg-white px-5 py-4 font-semibold">{problem}</p>
              )}
            </div>
            <p role="status" className="sr-only">
              {task === 'calculate' && 'Calculating'}
              {task === 'open' && 'Opening scenario'}
            </p>

            <div
              className={
                calculation
                  ? 'xl:grid xl:grid-cols-[minmax(0,1fr)_22rem] xl:grid-rows-[auto_1fr] xl:gap-x-6'
                  : ''
              }
            >
              {calculation && (
                <section
                  aria-label="Results"
                  className="card overflow-hidden max-sm:-mx-4 max-sm:rounded-none max-sm:border-x-0"
                >
                  {outdated && (
                    <div
                      role="status"
                      className="flex flex-wrap items-center justify-between gap-3 bg-amber-wash px-4 py-3 text-amber sm:px-8"
                    >
                      <p>
                        {inputsChanged
                          ? 'You changed the details below. These results are for the earlier ones.'
                          : 'Lender rules have changed since this was calculated. These are the earlier results.'}
                      </p>
                      <button
                        type="button"
                        disabled={busy}
                        className="btn btn-outline"
                        onClick={() => calculate()}
                      >
                        Calculate again
                      </button>
                    </div>
                  )}
                  <Comparison key={saved?.id ?? 'draft'} calculation={calculation} headingRef={headingRef} />
                  <form
                    className="mx-4 mt-6 flex flex-wrap items-end gap-3 border-t border-line pt-5 pb-6 sm:mx-8"
                    onSubmit={(event) => {
                      event.preventDefault();
                      save(false);
                    }}
                  >
                    <div className="min-w-0 basis-full sm:max-w-md sm:flex-1 sm:basis-60">
                      <label htmlFor="scenario-name" className="block text-sm text-muted">
                        Scenario name
                      </label>
                      <input
                        id="scenario-name"
                        value={name}
                        maxLength={80}
                        placeholder="Name this scenario"
                        autoComplete="off"
                        onChange={(event) => setName(event.target.value)}
                        aria-describedby="save-status"
                        className="mt-1 min-h-11 w-full rounded-md border border-field bg-white px-3 font-semibold placeholder:font-normal placeholder:text-muted"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy || outdated || savedIsCurrent || name.trim() === ''}
                      className="btn btn-primary"
                    >
                      Save
                    </button>
                    {saved && (
                      <button
                        type="button"
                        disabled={busy || outdated}
                        className="btn btn-quiet px-3"
                        onClick={() => save(true)}
                      >
                        Save as new
                      </button>
                    )}
                    <span id="save-status" role="status" className="self-center text-sm text-muted sm:pt-6">
                      {saveStatus()}
                    </span>
                    <button
                      type="button"
                      disabled={busy || outdated}
                      className="btn btn-quiet px-3"
                      onClick={printReport}
                    >
                      Print or save PDF
                    </button>
                  </form>
                </section>
              )}

              {calculation && (
                <div className="mt-8 xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:mt-0">
                  <AskPanel
                    key={clientNumber}
                    calculation={calculation}
                    outdated={outdated}
                    busy={busy}
                    onUse={applyVariant}
                    onRulesChanged={(askedWith) => {
                      // A late answer must not mark newer results as out of date.
                      if (askedWith === latestRules.current) setRulesAreCurrent(false);
                    }}
                  />
                </div>
              )}

              <section
                aria-labelledby="details-title"
                className={`card px-4 max-sm:-mx-4 max-sm:rounded-none max-sm:border-x-0 sm:px-8 ${calculation ? 'mt-6' : ''}`}
              >
                <h2
                  id="details-title"
                  className={calculation ? 'pt-6 text-2xl font-bold tracking-tight' : 'sr-only'}
                >
                  Client details
                </h2>
                <InputsForm
                  draft={draft}
                  counted={inputsChanged ? null : (calculation?.inputs ?? null)}
                  errors={errors}
                  busy={busy}
                  submitLabel={calculation ? 'Calculate again' : 'Calculate'}
                  errorSummaryRef={errorSummaryRef}
                  onChange={changeField}
                  onPeriodChange={changePeriod}
                  onSubmit={() => calculate()}
                />
              </section>
            </div>
          </div>
        </main>

        <footer
          className={`mx-auto mt-4 flex max-w-[70rem] flex-wrap items-start justify-between gap-6 px-4 py-8 text-sm text-muted sm:px-8 ${calculation ? 'xl:max-w-[92rem]' : ''}`}
        >
          <p className="max-w-prose">
            Estimates only, using{' '}
            <Link href="/lenders" className="link">
              made-up lender rules
            </Link>
            . This is not a loan approval or financial advice. Please don&rsquo;t enter real client details.
          </p>
          <MadeFor className={calculation ? '' : 'lg:hidden'} />
        </footer>

        {listIsOpen && (
          <ScenarioList openId={saved?.id ?? null} onOpen={open} onClose={() => setListIsOpen(false)} />
        )}
      </div>
    </>
  );
}
