import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FORMS_CONFIG_SOURCE_PATH,
  isOrderForm,
  parseFormsConfig,
  statusesFor,
} from '@vibld/core';
import type { ProjectSnapshot, SubmissionStatus } from '@vibld/core';
import {
  exportFormResponses,
  fetchFormsInbox,
  removeFormResponses,
  saveConfirmations,
  saveFormEmail,
  saveFormStatus,
} from '../projects/projects-client.ts';
import type {
  FormSubmissionView,
  FormSummaryView,
} from '../projects/projects-client.ts';
import { FormRoster } from './FormRoster.tsx';

const UNREACHABLE =
  'vibld could not be reached. Check your connection and try again.';

type Load =
  | { kind: 'loading' }
  | {
      kind: 'ready';
      email: boolean;
      confirmations: boolean;
      limits: string | null;
      forms: FormSummaryView[];
      submissions: FormSubmissionView[];
      next: string | null;
    }
  | { kind: 'failed'; error: string };

/** How each status of a quote request (D304) or an order (D302) reads. */
const STATUS_LABELS: Record<SubmissionStatus, string> = {
  new: 'New',
  quoted: 'Quoted',
  won: 'Won',
  lost: 'Lost',
  ready: 'Ready',
  'picked-up': 'Picked up',
  canceled: 'Canceled',
};

/** When a response came, in the owner's own time and words. */
function when(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString('en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
}

/**
 * The responses to the forms on the project's published site
 * (docs/decisions.md D281): newest first, one form or all, each removable,
 * with the email about new ones and an export of every one as CSV or JSON.
 * A response to a quote form carries a status the owner sets, new, quoted,
 * won or lost (D304), as does a pickup order, new, ready, picked up or
 * canceled (D302), and that form's list can show one status.
 *
 * A site sends a form to `/__vibld/forms/<name>` on its own address, which
 * the build writes when a page has a form; apps/publish keeps what comes
 * in. A preview keeps nothing, so a test there does not land here.
 *
 * A form whose options hold a limited number of places, a sign-up sheet, can
 * also be read as a roster, and its visitors are emailed a confirmation
 * unless the owner switches that off (D328).
 */
export function FormsPanel({
  projectId,
  snapshot = null,
}: {
  projectId: string | null;
  /** The accepted checkpoint, for the places each form has until a site is up. */
  snapshot?: ProjectSnapshot | null;
}) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [form, setForm] = useState<string | null>(null);
  const [status, setStatus] = useState<SubmissionStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [roster, setRoster] = useState(false);
  // The published site's limits, the ones visitors are held to. A checkpoint
  // not published yet can have others.
  const limits = load.kind === 'ready' ? load.limits : null;
  const config = useMemo(
    () =>
      parseFormsConfig(
        limits ??
          snapshot?.files.find((file) => file.path === FORMS_CONFIG_SOURCE_PATH)
            ?.content,
      ),
    [snapshot, limits],
  );
  const sheets = Object.keys(config.forms).filter(
    (name) => config.forms[name]?.slots,
  );
  // The paid order waiting on the owner's yes before canceling refunds it
  // (D317). Asked in the page, beside the order, not with confirm().
  const [refunding, setRefunding] = useState<string | null>(null);
  // The response being asked about before it is deleted.
  const [removing, setRemoving] = useState<string | null>(null);
  // The filter the list on screen is for, so a page of older responses
  // asked for under another filter is dropped rather than appended.
  const filter = `${form ?? ''}|${status ?? ''}`;
  const shown = useRef(filter);

  useEffect(() => {
    if (!projectId) return;
    let live = true;
    shown.current = filter;
    setRefunding(null);
    setLoad({ kind: 'loading' });
    fetchFormsInbox(projectId, { form, status }).then(
      (result) => {
        if (!live) return;
        setLoad(
          result.ok
            ? { kind: 'ready', ...result.value }
            : { kind: 'failed', error: result.failure.message },
        );
      },
      () => {
        if (live) setLoad({ kind: 'failed', error: UNREACHABLE });
      },
    );
    return () => {
      live = false;
    };
  }, [projectId, form, status, filter]);

  if (!projectId) {
    return (
      <div className="forms-inbox">
        <p className="pane-note">Forms need a saved project.</p>
      </div>
    );
  }

  async function more() {
    if (load.kind !== 'ready' || !load.next || !projectId) return;
    const asked = filter;
    setBusy(true);
    const result = await fetchFormsInbox(projectId, {
      form,
      status,
      before: load.next,
    }).catch(() => null);
    setBusy(false);
    if (shown.current !== asked) return;
    if (!result || !result.ok) {
      setNote(result ? result.failure.message : UNREACHABLE);
      return;
    }
    setLoad((current) =>
      current.kind === 'ready'
        ? {
            ...current,
            submissions: [...current.submissions, ...result.value.submissions],
            next: result.value.next,
          }
        : current,
    );
  }

  async function toggleEmail(email: boolean) {
    if (!projectId) return;
    setBusy(true);
    setNote(null);
    const result = await saveFormEmail(projectId, email).catch(() => null);
    setBusy(false);
    if (!result || !result.ok) {
      setNote(result ? result.failure.message : UNREACHABLE);
      return;
    }
    setLoad((current) =>
      current.kind === 'ready' ? { ...current, email: result.value } : current,
    );
  }

  async function toggleConfirmations(confirmations: boolean) {
    if (!projectId) return;
    setBusy(true);
    setNote(null);
    const result = await saveConfirmations(projectId, confirmations).catch(
      () => null,
    );
    setBusy(false);
    if (!result || !result.ok) {
      setNote(result ? result.failure.message : UNREACHABLE);
      return;
    }
    setLoad((current) =>
      current.kind === 'ready'
        ? { ...current, confirmations: result.value }
        : current,
    );
  }

  async function mark(
    submission: FormSubmissionView,
    next: SubmissionStatus,
    confirmed = false,
  ) {
    if (!projectId) return;
    // Every order in the inbox is paid, so canceling one refunds it (D317):
    // asked first, because a refund cannot be taken back.
    if (
      next === 'canceled' &&
      isOrderForm(submission.form) &&
      !submission.refunded &&
      !confirmed
    ) {
      setRefunding(submission.id);
      return;
    }
    setRefunding(null);
    const asked = filter;
    setBusy(true);
    setNote(null);
    const result = await saveFormStatus(projectId, submission.id, next).catch(
      () => null,
    );
    setBusy(false);
    if (!result || !result.ok) {
      setNote(result ? result.failure.message : UNREACHABLE);
      return;
    }
    // A list asked for under another filter meanwhile has replaced the one
    // this response was marked in; leave it as the server sent it.
    if (shown.current !== asked) return;
    setLoad((current) =>
      current.kind === 'ready'
        ? {
            ...current,
            // A response marked out of the status the list shows leaves it.
            submissions: current.submissions
              .map((row) =>
                row.id === submission.id
                  ? {
                      ...row,
                      status: result.value.status,
                      refunded: row.refunded || result.value.refunded,
                      refundFailed: result.value.refunded
                        ? false
                        : row.refundFailed,
                    }
                  : row,
              )
              .filter((row) => status === null || row.status === status),
          }
        : current,
    );
  }

  async function remove(submission: FormSubmissionView) {
    if (!projectId) return;
    setRefunding(null);
    setRemoving(null);
    setBusy(true);
    setNote(null);
    const result = await removeFormResponses(projectId, {
      id: submission.id,
    }).catch(() => null);
    setBusy(false);
    if (!result || !result.ok) {
      setNote(result ? result.failure.message : UNREACHABLE);
      return;
    }
    setLoad((current) =>
      current.kind === 'ready'
        ? {
            ...current,
            submissions: current.submissions.filter(
              (row) => row.id !== submission.id,
            ),
            forms: current.forms
              .map((entry) =>
                entry.name === submission.form
                  ? { ...entry, count: entry.count - 1 }
                  : entry,
              )
              .filter((entry) => entry.count > 0),
          }
        : current,
    );
    // The filtered form's last response is gone, so is its option.
    if (
      form === submission.form &&
      load.kind === 'ready' &&
      load.forms.some((entry) => entry.name === form && entry.count <= 1)
    ) {
      setForm(null);
      setStatus(null);
    }
  }

  async function download(format: 'csv' | 'json') {
    if (!projectId) return;
    setBusy(true);
    setNote(null);
    const result = await exportFormResponses(projectId, format, form).catch(
      () => null,
    );
    setBusy(false);
    if (!result || !result.ok) {
      setNote(result ? result.failure.message : UNREACHABLE);
      return;
    }
    const url = URL.createObjectURL(result.value.blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = result.value.filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }

  const total =
    load.kind === 'ready'
      ? load.forms.reduce((sum, entry) => sum + entry.count, 0)
      : 0;

  // The sheet the roster is of: the one chosen, or the first with answers.
  const sheet =
    load.kind !== 'ready'
      ? null
      : form !== null
        ? (sheets.find((name) => name === form) ?? null)
        : (load.forms.find((entry) => sheets.includes(entry.name))?.name ??
          null);
  const slots = sheet ? config.forms[sheet]?.slots : undefined;

  return (
    <div className="forms-inbox">
      <p className="pane-note">
        What visitors send through the forms on your published site. A preview
        keeps nothing, so test a form on the published site.
      </p>
      {load.kind === 'loading' ? (
        <p className="pane-note">Loading responses…</p>
      ) : null}
      {load.kind === 'failed' ? (
        <p className="pane-note pane-note--error" role="alert">
          {load.error}
        </p>
      ) : null}
      {load.kind === 'ready' ? (
        <>
          <label className="forms-inbox__email">
            <input
              type="checkbox"
              checked={load.email}
              disabled={busy}
              onChange={(event) => void toggleEmail(event.target.checked)}
            />{' '}
            Email me about new responses
          </label>
          {sheets.length > 0 ? (
            <label className="forms-inbox__email">
              <input
                type="checkbox"
                checked={load.confirmations}
                disabled={busy}
                onChange={(event) =>
                  void toggleConfirmations(event.target.checked)
                }
              />{' '}
              Email people a confirmation when they sign up
            </label>
          ) : null}
          {load.forms.length > 0 ? (
            <div className="forms-inbox__bar">
              <label>
                Form{' '}
                <select
                  value={form ?? ''}
                  onChange={(event) => {
                    setForm(event.target.value || null);
                    setStatus(null);
                  }}
                >
                  <option value="">All forms ({total})</option>
                  {load.forms.map((entry) => (
                    <option key={entry.name} value={entry.name}>
                      {entry.name} ({entry.count})
                    </option>
                  ))}
                </select>
              </label>
              {form !== null && statusesFor(form).length > 0 ? (
                <label>
                  Status{' '}
                  <select
                    value={status ?? ''}
                    onChange={(event) =>
                      setStatus(
                        (event.target.value || null) as SubmissionStatus | null,
                      )
                    }
                  >
                    <option value="">Any</option>
                    {statusesFor(form).map((value) => (
                      <option key={value} value={value}>
                        {STATUS_LABELS[value]}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {slots ? (
                <button
                  type="button"
                  className={roster ? 'chip chip--on' : 'chip'}
                  aria-pressed={roster}
                  onClick={() => setRoster(!roster)}
                >
                  Roster
                </button>
              ) : null}
              <button
                type="button"
                className="chip"
                disabled={busy}
                onClick={() => void download('csv')}
              >
                Export CSV
              </button>
              <button
                type="button"
                className="chip"
                disabled={busy}
                onClick={() => void download('json')}
              >
                Export JSON
              </button>
            </div>
          ) : null}
          {roster && sheet && slots ? (
            <FormRoster projectId={projectId} form={sheet} slots={slots} />
          ) : load.submissions.length === 0 ? (
            <p className="pane-note">
              No responses yet. Ask for a form in the chat, such as a contact
              form or a volunteer sign-up, then publish the site.
            </p>
          ) : (
            <ul className="forms-inbox__list">
              {load.submissions.map((submission) => (
                <li key={submission.id} className="forms-inbox__item">
                  <p className="forms-inbox__meta">
                    <strong>{submission.form}</strong>{' '}
                    <span>{when(submission.createdAt)}</span>
                    {submission.canceledAt ? (
                      <span>
                        {' '}
                        Canceled by the visitor {when(submission.canceledAt)}
                      </span>
                    ) : null}
                  </p>
                  <dl className="forms-inbox__fields">
                    {Object.entries(submission.data).map(([name, value]) => (
                      <div key={name}>
                        <dt>{name}</dt>
                        <dd>
                          {Array.isArray(value) ? value.join(', ') : value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  {statusesFor(submission.form).length > 0 ? (
                    <label className="forms-inbox__status">
                      Status{' '}
                      <select
                        value={submission.status}
                        disabled={busy || submission.refunded}
                        onChange={(event) =>
                          void mark(
                            submission,
                            event.target.value as SubmissionStatus,
                          )
                        }
                      >
                        {statusesFor(submission.form).map((value) => (
                          <option key={value} value={value}>
                            {STATUS_LABELS[value]}
                          </option>
                        ))}
                      </select>
                      {submission.refunded ? ' Refunded' : null}
                    </label>
                  ) : null}
                  {submission.refundFailed && !submission.refunded ? (
                    <p className="forms-inbox__note" role="note">
                      The refund for this order failed after Stripe accepted it,
                      so the visitor is still charged. Check your Stripe
                      dashboard, then cancel the order again to retry.
                    </p>
                  ) : null}
                  {refunding === submission.id ? (
                    <div className="forms-inbox__confirm" role="group">
                      <p>
                        Canceling this order refunds the visitor in full through
                        your Stripe account. A refund cannot be taken back.
                      </p>
                      <button
                        type="button"
                        className="chip"
                        disabled={busy}
                        onClick={() => void mark(submission, 'canceled', true)}
                      >
                        Cancel and refund
                      </button>{' '}
                      <button
                        type="button"
                        className="chip"
                        disabled={busy}
                        onClick={() => setRefunding(null)}
                      >
                        Keep the order
                      </button>
                    </div>
                  ) : null}
                  {removing === submission.id ? (
                    <div className="forms-inbox__confirm" role="group">
                      <p>
                        This deletes the response for good. On a sign-up sheet
                        it also opens the place again.
                      </p>
                      <button
                        type="button"
                        className="chip"
                        disabled={busy}
                        onClick={() => void remove(submission)}
                      >
                        Delete response
                      </button>{' '}
                      <button
                        type="button"
                        className="chip"
                        disabled={busy}
                        onClick={() => setRemoving(null)}
                      >
                        Keep it
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="chip"
                      disabled={busy}
                      onClick={() => setRemoving(submission.id)}
                    >
                      Remove
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {load.next && !(roster && slots) ? (
            <button
              type="button"
              className="chip"
              disabled={busy}
              onClick={() => void more()}
            >
              Show older
            </button>
          ) : null}
        </>
      ) : null}
      {note ? (
        <p className="pane-note pane-note--error" role="alert">
          {note}
        </p>
      ) : null}
    </div>
  );
}
