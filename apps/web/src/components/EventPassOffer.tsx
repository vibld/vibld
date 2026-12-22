import { useState } from 'react';
import { startCheckout } from '../billing/billing-client.ts';

/**
 * The Event pass (docs/decisions.md D297, D298), offered where a Free
 * account meets what it unlocks: one payment, no renewal, 12 months for
 * this one site on its own domain, outside the account's three active
 * projects, with $8 of model credit.
 *
 * Bought on Stripe's hosted Checkout, as a top-up is; the pass is recorded
 * when the payment settles, so the page it comes back to shows it.
 */
export function EventPassOffer({
  projectId,
  renew = false,
  checkout = startCheckout,
  go = (url: string) => window.location.assign(url),
}: {
  projectId: string;
  /** The project already has a pass: offer 12 more months from its end. */
  renew?: boolean;
  /** Lent by tests. */
  checkout?: typeof startCheckout;
  go?: (url: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function buy() {
    setBusy(true);
    setError(null);
    try {
      go(await checkout({ kind: 'event-pass', projectId }));
    } catch (problem) {
      setBusy(false);
      setError(
        problem instanceof Error
          ? problem.message
          : 'Checkout could not start. Try again shortly.',
      );
    }
  }

  return (
    <div className="event-pass">
      {renew ? (
        <p className="pane-note">
          Another Event pass, $49 one time, adds 12 months from the day this one
          ends, with $8 more of model credit.
        </p>
      ) : (
        <p className="pane-note">
          <strong>Event pass, $49 one time.</strong> This site for 12 months on
          your own domain, private if you want it, with $8 of model credit and
          no subscription. It does not count toward your 3 projects.
        </p>
      )}
      <button
        type="button"
        className="button"
        disabled={busy}
        onClick={() => void buy()}
      >
        {busy
          ? 'Opening checkout…'
          : renew
            ? 'Add 12 months'
            : 'Buy an Event pass'}
      </button>
      {error ? (
        <p className="pane-note pane-note--error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** When the project's Event pass ends, for the Ship menu. */
export function EventPassStatus({ endsAt }: { endsAt: string }) {
  const date = new Date(endsAt).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
  return <p className="pane-note event-pass">Event pass until {date}.</p>;
}
