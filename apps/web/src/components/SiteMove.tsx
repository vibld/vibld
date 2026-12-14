import { useId, useState } from 'react';
import { listProjects, moveSiteAddress } from '../projects/projects-client.ts';
import type { ProjectSite } from '../projects/projects-client.ts';

type Status =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'moving' }
  | { kind: 'failed'; error: string };

/** One of the caller's other projects' addresses. */
interface Address {
  slug: string;
  project: string;
  /** Where it is, as this deployment serves it. */
  url: string;
}

/**
 * Give this project an address one of the owner's other projects has
 * (docs/decisions.md D238), so a rebuilt site can go out where the old one
 * was.
 *
 * Two presses, as publishing is (ADR-0013): choosing the address raises a
 * sentence naming what comes down, and the button carries it out. The
 * address's old site is taken down; this project's own address, if it has
 * one, goes to that project, taken down too. Nothing is published: the
 * Publish button then puts this project up at the address.
 */
export function SiteMove({
  projectId,
  slug,
  onMoved,
}: {
  projectId: string;
  /** This project's own address, or null for none. */
  slug: string | null;
  onMoved: (site: ProjectSite) => void;
}) {
  const id = useId();
  const [addresses, setAddresses] = useState<Address[] | null>(null);
  const [chosen, setChosen] = useState('');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  async function load() {
    if (addresses !== null || status.kind === 'loading') return;
    setStatus({ kind: 'loading' });
    const result = await listProjects().catch(() => null);
    if (!result || !result.ok) {
      setStatus({
        kind: 'failed',
        error: result
          ? result.failure.message
          : 'vibld could not be reached. Check your connection and try again.',
      });
      return;
    }
    setAddresses(
      result.value.projects.flatMap((project) =>
        project.id !== projectId && project.site
          ? [
              {
                slug: project.site.slug,
                project: project.name,
                url: project.site.url,
              },
            ]
          : [],
      ),
    );
    setStatus({ kind: 'idle' });
  }

  async function move() {
    setStatus({ kind: 'moving' });
    const result = await moveSiteAddress(projectId, chosen).catch(() => null);
    if (!result || !result.ok) {
      setStatus({
        kind: 'failed',
        error: result
          ? result.failure.message
          : 'vibld could not be reached. Check your connection and try again.',
      });
      return;
    }
    setAddresses(null);
    setChosen('');
    setStatus({ kind: 'idle' });
    onMoved(result.value);
  }

  const from = addresses?.find((address) => address.slug === chosen);

  return (
    <details
      className="site-seo"
      onToggle={(event) => {
        if ((event.currentTarget as HTMLDetailsElement).open) void load();
      }}
    >
      <summary>Use an address from another project</summary>
      {status.kind === 'loading' ? (
        <p className="pane-note">Loading your addresses…</p>
      ) : null}
      {addresses !== null && addresses.length === 0 ? (
        <p className="pane-note">
          None of your other projects has an address yet.
        </p>
      ) : null}
      {addresses !== null && addresses.length > 0 ? (
        <>
          <label htmlFor={`${id}-slug`}>Address</label>
          <select
            id={`${id}-slug`}
            value={chosen}
            disabled={status.kind === 'moving'}
            onChange={(event) => setChosen(event.target.value)}
          >
            <option value="">Choose an address</option>
            {addresses.map((address) => (
              <option key={address.slug} value={address.slug}>
                {address.slug} ({address.project})
              </option>
            ))}
          </select>
        </>
      ) : null}
      {from ? (
        <>
          <p className="pane-note" role="status">
            {from.url} moves to this project, and {from.project}&rsquo;s site
            there is taken down.
            {slug
              ? ` This project's current address, ${slug}, goes to ${from.project}, taken down too.`
              : ''}{' '}
            Publish afterwards to put this project up at the address.
          </p>
          <p className="site-seo__actions">
            <button
              type="button"
              className="chip"
              disabled={status.kind === 'moving'}
              onClick={() => void move()}
            >
              {status.kind === 'moving' ? 'Moving…' : 'Move address'}
            </button>
          </p>
        </>
      ) : null}
      {status.kind === 'failed' ? (
        <p className="pane-note pane-note--error" role="alert">
          {status.error}
        </p>
      ) : null}
    </details>
  );
}
