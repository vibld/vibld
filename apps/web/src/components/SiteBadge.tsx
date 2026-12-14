import { useState } from 'react';
import { saveProject } from '../projects/projects-client.ts';

/**
 * The "Built with vibld" badge on the project's published site
 * (docs/decisions.md D237): on every site, and the owner can switch it off.
 *
 * The badge is not in the site's code. The site adds it to each page as it
 * is served, so the switch takes effect on the live site at once, with no
 * publish. Saved as soon as it is changed; a save that fails puts the box
 * back as it was and says why.
 */
export function SiteBadge({
  projectId,
  badge = true,
}: {
  projectId: string;
  /** Absent from an older Worker, which reads as on. */
  badge?: boolean;
}) {
  const [shown, setShown] = useState(badge);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(next: boolean) {
    setShown(next);
    setSaving(true);
    setError(null);
    const result = await saveProject(projectId, { badge: next }).catch(
      () => null,
    );
    setSaving(false);
    if (!result || !result.ok) {
      setShown(!next);
      setError(
        result
          ? result.failure.message
          : 'vibld could not be reached. Check your connection and try again.',
      );
      return;
    }
    setShown(result.value.badge ?? true);
  }

  return (
    <div className="site-badge">
      <label className="site-seo__check">
        <input
          type="checkbox"
          checked={shown}
          disabled={saving}
          onChange={(event) => void change(event.target.checked)}
        />{' '}
        Show &ldquo;Built with vibld&rdquo; on the site
      </label>
      {error ? (
        <p className="pane-note pane-note--error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
