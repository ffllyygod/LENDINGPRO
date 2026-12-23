interface Props {
  name: string;
  status: string;
  isSaved: boolean;
  canSave: boolean;
  /** Saving a copy and printing need results that match the form. */
  canCopy: boolean;
  onName: (name: string) => void;
  onSave: (asNew: boolean) => void;
  onPrint: () => void;
}

export function SaveForm({ name, status, isSaved, canSave, canCopy, onName, onSave, onPrint }: Props) {
  return (
    <form
      className="mx-4 mt-6 flex flex-wrap items-end gap-3 border-t border-line pt-5 pb-6 sm:mx-8"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(false);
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
          onChange={(event) => onName(event.target.value)}
          aria-describedby="save-status"
          className="mt-1 min-h-11 w-full rounded-md border border-field bg-white px-3 font-semibold placeholder:font-normal placeholder:text-muted"
        />
      </div>
      <button type="submit" disabled={!canSave} className="btn btn-primary">
        Save
      </button>
      {isSaved && (
        <button type="button" disabled={!canCopy} className="btn btn-quiet px-3" onClick={() => onSave(true)}>
          Save as new
        </button>
      )}
      <span id="save-status" role="status" className="self-center text-sm text-muted sm:pt-6">
        {status}
      </span>
      <button type="button" disabled={!canCopy} className="btn btn-quiet px-3" onClick={onPrint}>
        Print or save PDF
      </button>
    </form>
  );
}
