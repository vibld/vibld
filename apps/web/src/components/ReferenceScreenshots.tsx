import { useId, useState } from 'react';

import { REFERENCE_TAKE_FROM } from '@vibld/ai/reference-images';
import type { ReferenceTakeFrom } from '@vibld/ai/reference-images';

import {
  MAX_REFERENCE_IMAGES,
  REFERENCE_IMAGE_ACCEPT,
  revokePreview,
  screenshotProblem,
  uploadScreenshot,
} from '../generation/reference-images-client.ts';
import type { AttachedScreenshot } from '../generation/reference-images-client.ts';

/**
 * Up to three screenshots for the next build (D251), each with what to take
 * from it. They go with that one build and are not saved with the project.
 *
 * `canRead` is false when the chosen model cannot read images: no more can
 * be added, the note says why, and any already attached can still be
 * removed, since the build would be refused with them.
 */
export function ReferenceScreenshots({
  value,
  onChange,
  canRead,
  disabled,
  onBusyChange,
  upload = uploadScreenshot,
}: {
  value: AttachedScreenshot[];
  /**
   * `from` is the list the change was made from, so a change made from a
   * list that has since been replaced (another project opened while an
   * upload ran) can be dropped.
   */
  onChange: (list: AttachedScreenshot[], from: AttachedScreenshot[]) => void;
  canRead: boolean;
  disabled: boolean;
  /** Told while an upload runs, so the composer can hold Send until it ends. */
  onBusyChange?: (busy: boolean) => void;
  /** For tests. */
  upload?: (file: File) => ReturnType<typeof uploadScreenshot>;
}) {
  const inputId = useId();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const room = MAX_REFERENCE_IMAGES - value.length;

  async function add(files: FileList | null) {
    if (!files || files.length === 0) return;
    setProblem(null);
    const picked = [...files].slice(0, room);
    for (const file of picked) {
      const why = screenshotProblem(file);
      if (why) {
        setProblem(why);
        return;
      }
    }
    const added: AttachedScreenshot[] = [];
    setBusy(true);
    onBusyChange?.(true);
    try {
      for (const file of picked) {
        const result = await upload(file);
        if (!result.ok) {
          setProblem(result.error);
          break;
        }
        added.push({
          id: result.id,
          name: file.name,
          takeFrom: '',
          previewUrl: URL.createObjectURL(file),
        });
      }
    } finally {
      // Always let Send go again, however the upload ended.
      setBusy(false);
      onBusyChange?.(false);
    }
    if (added.length > 0) onChange([...value, ...added], value);
    if (files.length > picked.length) {
      setProblem(`Attach at most ${MAX_REFERENCE_IMAGES} screenshots.`);
    }
  }

  function remove(shot: AttachedScreenshot) {
    revokePreview(shot);
    onChange(
      value.filter((s) => s !== shot),
      value,
    );
  }

  function setTakeFrom(shot: AttachedScreenshot, takeFrom: ReferenceTakeFrom) {
    onChange(
      value.map((s) => (s === shot ? { ...s, takeFrom } : s)),
      value,
    );
  }

  return (
    <div className="screenshots">
      <label className="option-panel__label" htmlFor={inputId}>
        Screenshots
      </label>
      <p className="pane-note">
        Up to {MAX_REFERENCE_IMAGES} PNG, JPEG or WebP images, sent with the
        next build only and then deleted. vibld takes the structure, not the
        words or brand. Land-book, Supahero, pricingpages.design,
        socialproofexamples.com and navbar.gallery are good places to find them.
      </p>
      {value.length > 0 ? (
        <ul className="screenshots__list">
          {value.map((shot, index) => (
            <li key={shot.id} className="screenshots__item">
              <img
                className="screenshots__thumb"
                src={shot.previewUrl}
                alt={`Screenshot ${index + 1}: ${shot.name}`}
              />
              <select
                className="prompt__input"
                aria-label={`What to take from screenshot ${index + 1}`}
                value={shot.takeFrom}
                // Held during an upload, which adds to the list as it was.
                disabled={disabled || busy}
                onChange={(event) =>
                  setTakeFrom(shot, event.target.value as ReferenceTakeFrom)
                }
              >
                {REFERENCE_TAKE_FROM.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="linkbutton"
                // Held during an upload, which adds to the list as it was.
                disabled={disabled || busy}
                onClick={() => remove(shot)}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {!canRead ? (
        <p className="pane-note">
          This model cannot read screenshots. Choose a Claude or GPT model to
          attach them{value.length > 0 ? ', or remove these' : ''}.
        </p>
      ) : null}
      {canRead && room > 0 ? (
        <input
          id={inputId}
          type="file"
          className="prompt__input"
          accept={REFERENCE_IMAGE_ACCEPT.join(',')}
          multiple
          disabled={disabled || busy}
          onChange={(event) => {
            const input = event.currentTarget;
            void add(input.files).finally(() => {
              input.value = '';
            });
          }}
        />
      ) : null}
      {busy ? (
        <p className="pane-note" role="status">
          Uploading…
        </p>
      ) : null}
      {problem ? (
        <p className="pane-note pane-note--error" role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
