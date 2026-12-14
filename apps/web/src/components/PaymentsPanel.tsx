import { useEffect, useId, useState } from 'react';
import {
  PAY_KEY_PREFIX,
  formatCents,
  parseDollars,
  paymentAmountProblem,
  paymentLabelProblem,
  paymentNameProblem,
  requestedPaymentNames,
} from '@vibld/core';
import type { ProjectSnapshot } from '@vibld/core';
import {
  connectPayments,
  fetchProjectPayments,
  removeProjectPayment,
  saveProjectPayment,
} from '../projects/projects-client.ts';
import type {
  PaymentItemView,
  ProjectPaymentsView,
} from '../projects/projects-client.ts';

const UNREACHABLE =
  'vibld could not be reached. Check your connection and try again.';

type Load =
  | { kind: 'loading' }
  | { kind: 'ready'; view: ProjectPaymentsView }
  | { kind: 'failed'; error: string };

/**
 * Visitor payments on the published site (docs/decisions.md D282, D286,
 * D287).
 *
 * The owner connects a Stripe account of their own, then sets up each
 * payment the code reads: each `VITE_PAY_NAME` its `.env.example` lists,
 * each one already set, and any added by name. A payment is a label and a
 * fixed amount or one the visitor chooses; its link reaches the code as
 * that browser key, beside the Keys tab's.
 */
export function PaymentsPanel({
  projectId,
  snapshot,
}: {
  projectId: string | null;
  snapshot: ProjectSnapshot | null;
}) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [extra, setExtra] = useState<string[]>([]);
  const [newName, setNewName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);

  useEffect(() => {
    if (!projectId) return;
    let live = true;
    setLoad({ kind: 'loading' });
    fetchProjectPayments(projectId).then(
      (result) => {
        if (!live) return;
        setLoad(
          result.ok
            ? { kind: 'ready', view: result.value }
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
  }, [projectId]);

  if (!projectId) {
    return (
      <div className="keys">
        <p className="pane-note">Payments need a saved project.</p>
      </div>
    );
  }

  const view = load.kind === 'ready' ? load.view : null;
  const stored = view?.items ?? [];
  const names = [
    ...requestedPaymentNames(snapshot?.files ?? []),
    ...stored.map((item) => item.name),
    ...extra,
  ].filter((name, index, all) => all.indexOf(name) === index);

  function changed(next: PaymentItemView | { removed: string }) {
    setLoad((current) => {
      if (current.kind !== 'ready') return current;
      const name = 'removed' in next ? next.removed : next.name;
      const rest = current.view.items.filter((item) => item.name !== name);
      return {
        kind: 'ready',
        view: {
          ...current.view,
          items:
            'removed' in next
              ? rest
              : [...rest, next].sort((a, b) => a.name.localeCompare(b.name)),
        },
      };
    });
  }

  function add() {
    let name = newName.trim().toUpperCase();
    if (!name.startsWith(PAY_KEY_PREFIX)) name = `${PAY_KEY_PREFIX}${name}`;
    const problem = paymentNameProblem(name);
    if (problem) {
      setNameError(problem);
      return;
    }
    setNameError(null);
    setNewName('');
    setExtra((current) =>
      current.includes(name) ? current : [...current, name],
    );
  }

  async function connect() {
    if (!projectId) return;
    setConnecting(true);
    setConnectError(null);
    const result = await connectPayments(projectId).catch(() => null);
    if (result && result.ok) {
      location.assign(result.value);
      return;
    }
    setConnecting(false);
    setConnectError(result ? result.failure.message : UNREACHABLE);
  }

  return (
    <div className="keys">
      <p className="pane-note">
        Take payments on the published site: donations, tickets, dues, deposits.
        Visitors pay on Stripe&rsquo;s checkout page and the money goes to your
        own Stripe account. vibld never sees card details.
      </p>
      {load.kind === 'loading' ? (
        <p className="pane-note">Loading payments…</p>
      ) : null}
      {load.kind === 'failed' ? (
        <p className="pane-note pane-note--error" role="alert">
          {load.error}
        </p>
      ) : null}
      {view && !view.available ? (
        <p className="pane-note">
          Payments are not set up on this deployment yet.
        </p>
      ) : null}
      {view && view.available ? (
        <>
          <div className="keys__supabase">
            {!view.account.connected ? (
              <p className="pane-note">
                Connect a Stripe account to take payments. Stripe asks for your
                business and bank details; you can sign in with a Stripe account
                you already have.
              </p>
            ) : view.account.chargesEnabled ? (
              <p className="pane-note">
                Stripe is connected and can take payments. See payments and
                payouts in your{' '}
                <a
                  href="https://dashboard.stripe.com/payments"
                  target="_blank"
                  rel="noreferrer"
                >
                  Stripe Dashboard
                </a>
                .
              </p>
            ) : (
              <p className="pane-note">
                {view.account.detailsSubmitted
                  ? 'Stripe is checking your details. The site can take payments once Stripe has finished.'
                  : 'Stripe needs a few more details before the site can take payments.'}
              </p>
            )}
            {!view.account.chargesEnabled ? (
              <button
                type="button"
                className="chip"
                disabled={connecting}
                onClick={() => void connect()}
              >
                {connecting
                  ? 'Opening Stripe…'
                  : view.account.connected
                    ? 'Finish in Stripe'
                    : 'Connect Stripe'}
              </button>
            ) : null}
            {connectError ? (
              <p className="pane-note pane-note--error" role="alert">
                {connectError}
              </p>
            ) : null}
            <p className="pane-note">
              {view.feePercent > 0
                ? `vibld's fee is ${view.feePercent}% of each payment on the Free plan, and nothing on a paid plan.`
                : "No vibld fee on your plan's payments."}{' '}
              Stripe&rsquo;s own processing fees apply.
            </p>
          </div>
          {names.length === 0 ? (
            <p className="pane-note">
              This project takes no payments yet. Ask for a donate, ticket or
              pay button, and its name shows here to set up.
            </p>
          ) : (
            <ul className="keys__list">
              {names.map((name) => (
                <PaymentRow
                  key={name}
                  projectId={projectId}
                  name={name}
                  stored={stored.find((item) => item.name === name) ?? null}
                  onChanged={changed}
                />
              ))}
            </ul>
          )}
          <details className="site-seo">
            <summary>Add a payment by name</summary>
            <p className="keys__add">
              <input
                type="text"
                aria-label="Payment name"
                placeholder="VITE_PAY_DONATE"
                value={newName}
                spellCheck={false}
                autoComplete="off"
                onChange={(event) => setNewName(event.target.value)}
              />
              <button type="button" className="chip" onClick={add}>
                Add
              </button>
            </p>
            {nameError ? (
              <p className="pane-note pane-note--error" role="alert">
                {nameError}
              </p>
            ) : null}
          </details>
          <p className="pane-note">
            A payment&rsquo;s link works on the published site. Publish again
            after adding one to put it on the site; changing a label or amount
            takes effect at once.
          </p>
        </>
      ) : null}
    </div>
  );
}

function PaymentRow({
  projectId,
  name,
  stored,
  onChanged,
}: {
  projectId: string;
  name: string;
  stored: PaymentItemView | null;
  onChanged: (next: PaymentItemView | { removed: string }) => void;
}) {
  const id = useId();
  const [label, setLabel] = useState(stored?.label ?? '');
  const [open, setOpen] = useState(
    stored ? stored.amountCents === null : false,
  );
  const [amount, setAmount] = useState(
    stored && stored.amountCents !== null
      ? (stored.amountCents / 100).toFixed(2)
      : '',
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const cents = open ? null : parseDollars(amount);
    const problem =
      paymentLabelProblem(label) ??
      (!open && cents === null
        ? 'Enter an amount in dollars, such as 25 or 25.50.'
        : paymentAmountProblem(cents));
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await saveProjectPayment(projectId, {
      name,
      label: label.trim(),
      amountCents: cents,
    }).catch(() => null);
    setBusy(false);
    if (!result || !result.ok) {
      setError(result ? result.failure.message : UNREACHABLE);
      return;
    }
    onChanged(result.value);
  }

  async function remove() {
    setBusy(true);
    setError(null);
    const result = await removeProjectPayment(projectId, name).catch(
      () => null,
    );
    setBusy(false);
    if (!result || !result.ok) {
      setError(result ? result.failure.message : UNREACHABLE);
      return;
    }
    onChanged({ removed: name });
  }

  return (
    <li className="keys__row">
      <label htmlFor={`${id}-label`} className="keys__name">
        <code>{name}</code>{' '}
        <span className="keys__state">
          {stored
            ? `${stored.label}, ${stored.amountCents === null ? 'visitor chooses the amount' : formatCents(stored.amountCents)}`
            : 'not set up'}
        </span>
      </label>
      <form
        className="keys__form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <input
          id={`${id}-label`}
          type="text"
          autoComplete="off"
          placeholder="What it is for, such as Donation"
          value={label}
          disabled={busy}
          onChange={(event) => setLabel(event.target.value)}
        />
        <input
          type="text"
          inputMode="decimal"
          aria-label="Amount in US dollars"
          autoComplete="off"
          placeholder="Amount, such as 25.00"
          value={open ? '' : amount}
          disabled={busy || open}
          onChange={(event) => setAmount(event.target.value)}
        />
        <label className="keys__kind">
          <input
            type="checkbox"
            checked={open}
            disabled={busy}
            onChange={(event) => setOpen(event.target.checked)}
          />{' '}
          Visitor chooses
        </label>
        <button type="submit" className="chip" disabled={busy}>
          {busy ? 'Saving…' : stored ? 'Update' : 'Save'}
        </button>
        {stored ? (
          <button
            type="button"
            className="chip"
            disabled={busy}
            onClick={() => void remove()}
          >
            Remove
          </button>
        ) : null}
      </form>
      {error ? (
        <p className="pane-note pane-note--error" role="alert">
          {error}
        </p>
      ) : null}
    </li>
  );
}
