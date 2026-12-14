import { useState } from 'react';
import { EventPassOffer } from './EventPassOffer.tsx';
import { saveProject } from '../projects/projects-client.ts';
import type {
  ProjectAccess,
  ProjectPatch,
} from '../projects/projects-client.ts';

const PUBLIC: ProjectAccess = {
  mode: 'public',
  passwordSet: false,
  linkKey: null,
  link: null,
};

/** The fewest characters a site password takes (`SITE_PASSWORD_MIN`). */
const PASSWORD_MIN = 6;

/**
 * Who may open the project's published site (docs/decisions.md D196,
 * D295): anyone, anyone with its private link, or anyone with its
 * password.
 *
 * Read by the site with every request, so a change takes effect on the
 * live site at once, with no publish. A new password or a new link turns
 * the old one off for everyone who had it.
 *
 * Turning a private mode on takes a paid plan or an Event pass (D299). A
 * site already private keeps its mode, so it never opens to anyone because
 * a plan lapsed.
 */
export function SiteAccess({
  projectId,
  access = PUBLIC,
  siteUrl,
}: {
  projectId: string;
  /** Absent from an older Worker, which reads as anyone. */
  access?: ProjectAccess;
  /** The site's address once published, which the private link is built on. */
  siteUrl: string | null;
}) {
  const [saved, setSaved] = useState(access);
  // The mode picked; "password" with none set waits for one before saving.
  const [picked, setPicked] = useState(access.mode);
  const [password, setPassword] = useState('');
  const [changing, setChanging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function save(change: NonNullable<ProjectPatch['access']>) {
    setSaving(true);
    setError(null);
    const result = await saveProject(projectId, { access: change }).catch(
      () => null,
    );
    setSaving(false);
    if (!result || !result.ok) {
      setPicked(saved.mode);
      setError(
        result
          ? result.failure.message
          : 'vibld could not be reached. Check your connection and try again.',
      );
      return false;
    }
    const next = result.value.access ?? PUBLIC;
    setSaved(next);
    setPicked(next.mode);
    setCopied(false);
    return true;
  }

  function pick(mode: ProjectAccess['mode']) {
    setPicked(mode);
    setError(null);
    if (mode === 'password' && !saved.passwordSet) {
      setChanging(true);
      return;
    }
    setChanging(false);
    if (mode !== saved.mode) void save({ mode });
  }

  async function savePassword() {
    if (password.length < PASSWORD_MIN) {
      setError(`The password must be at least ${PASSWORD_MIN} characters.`);
      return;
    }
    if (await save({ mode: 'password', password })) {
      setPassword('');
      setChanging(false);
    }
  }

  // Built on the address on screen first: a site moved to another address
  // (D238) leaves the saved link pointing at the old one.
  const link =
    siteUrl && saved.linkKey
      ? `${siteUrl.replace(/\/?$/, '/')}?key=${saved.linkKey}`
      : saved.link;

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setError('Copying did not work. Select the link and copy it instead.');
    }
  }

  const options: { mode: ProjectAccess['mode']; label: string }[] = [
    { mode: 'public', label: 'Anyone' },
    { mode: 'link', label: 'Anyone with the private link' },
    { mode: 'password', label: 'Anyone with the password' },
  ];

  // Only the paid modes are locked, and never the one the site has now.
  const locked = (mode: ProjectAccess['mode']) =>
    saved.privateAllowed === false && mode !== 'public' && mode !== saved.mode;

  return (
    <fieldset className="site-access" disabled={saving}>
      <legend>Who can open the site</legend>
      {options.map((option) => (
        <label key={option.mode} className="site-seo__check">
          <input
            type="radio"
            name={`site-access-${projectId}`}
            value={option.mode}
            checked={picked === option.mode}
            disabled={locked(option.mode)}
            onChange={() => pick(option.mode)}
          />{' '}
          {option.label}
        </label>
      ))}
      {picked === 'link' && saved.mode === 'link' ? (
        link ? (
          <div className="site-access__link">
            <input
              type="text"
              readOnly
              value={link}
              aria-label="Private link"
              onFocus={(event) => event.target.select()}
            />
            <div className="site-seo__actions">
              <button type="button" onClick={() => void copy()}>
                {copied ? 'Copied' : 'Copy link'}
              </button>
              <button
                type="button"
                onClick={() => void save({ newLink: true })}
              >
                Make a new link
              </button>
            </div>
            <p className="pane-note">
              A new link stops the old one working for everyone.
            </p>
          </div>
        ) : (
          <p className="pane-note">
            The private link appears here once the site is published.
          </p>
        )
      ) : null}
      {picked === 'password' ? (
        changing ? (
          <form
            className="site-access__password"
            onSubmit={(event) => {
              event.preventDefault();
              void savePassword();
            }}
          >
            <input
              type="password"
              autoComplete="new-password"
              aria-label="Site password"
              placeholder="Password for the site"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <div className="site-seo__actions">
              <button type="submit">Save password</button>
              {saved.passwordSet ? (
                <button
                  type="button"
                  onClick={() => {
                    setChanging(false);
                    setPassword('');
                  }}
                >
                  Cancel
                </button>
              ) : null}
            </div>
          </form>
        ) : saved.mode === 'password' ? (
          <div className="site-seo__actions">
            <p className="pane-note">Visitors are asked for the password.</p>
            <button type="button" onClick={() => setChanging(true)}>
              Change password
            </button>
          </div>
        ) : null
      ) : null}
      {saved.privateAllowed === false ? (
        siteUrl ? (
          // A live site is offered the pass with its own domain, just above.
          <p className="pane-note">
            Make the site private with the Build or Ship plan, or with the Event
            pass above.
          </p>
        ) : (
          <>
            <p className="pane-note">
              Make the site private with the Build or Ship plan, or with an
              Event pass for this site.
            </p>
            <EventPassOffer projectId={projectId} />
          </>
        )
      ) : null}
      {error ? (
        <p className="pane-note pane-note--error" role="alert">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
