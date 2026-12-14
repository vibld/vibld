import { useState } from 'react';
import { saveProject } from '../projects/projects-client.ts';

/**
 * vibld's affiliate tags on the registry links of the project's published
 * site (docs/decisions.md D292, D263): on, and the owner can switch them
 * off, as with the badge (SiteBadge.tsx).
 *
 * The tags are not in the site's code. The site adds them, and the line
 * that discloses them, as each page is served, so the switch takes effect
 * on the live site at once, with no publish. Saved as soon as it is
 * changed; a save that fails puts the box back as it was and says why.
 */
export function SiteAffiliate({
  projectId,
  affiliate = true,
}: {
  projectId: string;
  /** Absent from an older Worker, which reads as on. */
  affiliate?: boolean;
}) {
  const [shown, setShown] = useState(affiliate);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(next: boolean) {
    setShown(next);
    setSaving(true);
    setError(null);
    const result = await saveProject(projectId, { affiliate: next }).catch(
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
    setShown(result.value.affiliate ?? true);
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
        Let vibld earn on registry links
      </label>
      <p className="pane-note">
        Registry links to stores in vibld&rsquo;s affiliate programs carry
        vibld&rsquo;s tag, and the registry says so. Guests pay the same.
      </p>
      {error ? (
        <p className="pane-note pane-note--error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
