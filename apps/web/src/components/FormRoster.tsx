import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FormSlots } from '@vibld/core';
import { fetchRoster } from '../projects/projects-client.ts';
import type { FormSubmissionView } from '../projects/projects-client.ts';

export interface RosterGroup {
  option: string;
  /** Null for an option the sheet no longer has. */
  capacity: number | null;
  people: FormSubmissionView[];
}

/**
 * Who has which place: the sheet's options in its own order, then any that
 * people hold but the sheet no longer lists, so nobody drops off the roster
 * when an option is renamed. A canceled sign-up holds no place.
 */
export function rosterGroups(
  slots: FormSlots,
  rows: readonly FormSubmissionView[],
): RosterGroup[] {
  const held = new Map<string, FormSubmissionView[]>();
  for (const row of rows) {
    if (!row.slot || row.canceledAt) continue;
    held.set(row.slot, [...(held.get(row.slot) ?? []), row]);
  }
  const listed = slots.options.map((option) => ({
    option: option.value,
    capacity: option.capacity,
    people: held.get(option.value) ?? [],
  }));
  const known = new Set(slots.options.map((option) => option.value));
  const others = [...held]
    .filter(([option]) => !known.has(option))
    .map(([option, people]) => ({ option, capacity: null, people }));
  return [...listed, ...others];
}

/** A person's fields, the name first, without the place they chose. */
export function personFields(
  row: FormSubmissionView,
  slotField: string,
): { name: string; details: string[] } {
  const fields = Object.entries(row.data)
    .filter(([field]) => field !== slotField)
    .map(([field, value]) => ({
      field,
      text: (Array.isArray(value) ? value.join(', ') : value).trim(),
    }))
    .filter(({ text }) => text.length > 0);
  const names = fields.filter(({ field }) => /name/i.test(field));
  const first = names.length > 0 ? names : fields.slice(0, 1);
  return {
    name: first.map(({ text }) => text).join(' ') || 'No name given',
    details: fields
      .filter((entry) => !first.includes(entry))
      .map(({ text }) => text),
  };
}

function Groups({
  groups,
  slotField,
}: {
  groups: RosterGroup[];
  slotField: string;
}) {
  return groups.map((group) => (
    <section key={group.option} className="roster__group">
      <h3>
        {group.option}{' '}
        <span>
          {group.capacity === null
            ? `${group.people.length} signed up, no longer on the sheet`
            : `${group.people.length} of ${group.capacity} filled`}
        </span>
      </h3>
      {group.people.length === 0 ? (
        <p className="pane-note">Nobody yet.</p>
      ) : (
        <ol>
          {group.people.map((row) => {
            const person = personFields(row, slotField);
            return (
              <li key={row.id}>
                <strong>{person.name}</strong>
                {person.details.length > 0 ? (
                  <span> {person.details.join(', ')}</span>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  ));
}

/**
 * A sign-up sheet's roster (D328): every place, who has it and how full it
 * is, to read on the day or print. The whole form is read, not a page of
 * the inbox, or a full shift could show as half empty.
 */
export function FormRoster({
  projectId,
  form,
  slots,
}: {
  projectId: string;
  form: string;
  slots: FormSlots;
}) {
  const [rows, setRows] = useState<FormSubmissionView[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setRows(null);
    setError(null);
    fetchRoster(projectId, form).then(
      (result) => {
        if (!live) return;
        if (result.ok) setRows(result.value);
        else setError(result.failure.message);
      },
      () => {
        if (live) {
          setError(
            'vibld could not be reached. Check your connection and try again.',
          );
        }
      },
    );
    return () => {
      live = false;
    };
  }, [projectId, form]);

  if (error) {
    return (
      <p className="pane-note pane-note--error" role="alert">
        {error}
      </p>
    );
  }
  if (rows === null) return <p className="pane-note">Loading the roster…</p>;

  const groups = rosterGroups(slots, rows);
  const list = <Groups groups={groups} slotField={slots.field} />;
  return (
    <div className="roster">
      <button type="button" className="chip" onClick={() => window.print()}>
        Print the roster
      </button>
      {list}
      {/* What the printer gets, in place of the builder around it. */}
      {createPortal(
        <div className="roster-print">
          <h2>Roster: {form}</h2>
          {list}
        </div>,
        document.body,
      )}
    </div>
  );
}
