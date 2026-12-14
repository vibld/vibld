import {
  MAX_REFERENCE_IMAGE_BYTES,
  MAX_REFERENCE_IMAGES,
} from '@vibld/ai/reference-images';
import type { ReferenceTakeFrom } from '@vibld/ai/reference-images';

import { getClerkToken } from '../auth/clerk-token.ts';

/**
 * The builder's half of reference screenshots (D251): checking a file,
 * uploading it to `/api/reference-images`, and what the composer holds
 * until the build that uses them starts. Nothing here is saved with the
 * project: the Worker deletes the screenshots once the build has read them.
 *
 * JSX-free, like every client module here, so the tests can import it.
 * `components/ReferenceScreenshots.tsx` is the React half.
 */

export { MAX_REFERENCE_IMAGES };

export const REFERENCE_IMAGE_ACCEPT = ['image/png', 'image/jpeg', 'image/webp'];

/** What a build's estimate counts for each screenshot, as the Worker does. */
export const REFERENCE_IMAGE_TOKENS = 1600;

/** A screenshot attached to the next build. */
export interface AttachedScreenshot {
  /** The upload's id, which the build request names. */
  id: string;
  name: string;
  /** What to take from it; '' is the overall layout. */
  takeFrom: ReferenceTakeFrom;
  /** An object URL for the thumbnail, revoked when it is let go. */
  previewUrl: string;
}

/** Why a file cannot be attached, or null when it can. */
export function screenshotProblem(file: {
  type: string;
  size: number;
}): string | null {
  if (!REFERENCE_IMAGE_ACCEPT.includes(file.type)) {
    return 'Use PNG, JPEG or WebP screenshots.';
  }
  if (file.size > MAX_REFERENCE_IMAGE_BYTES) {
    return 'Each screenshot must be under 4 MB.';
  }
  return null;
}

type Fetch = typeof fetch;
type GetToken = () => Promise<string | null>;

export type UploadScreenshotResult =
  { ok: true; id: string } | { ok: false; error: string };

/** Upload one screenshot as the raw request body. */
export async function uploadScreenshot(
  file: Blob,
  fetchImpl: Fetch = globalThis.fetch.bind(globalThis),
  getToken: GetToken = getClerkToken,
): Promise<UploadScreenshotResult> {
  let response: Response;
  try {
    const token = await getToken();
    response = await fetchImpl('/api/reference-images', {
      method: 'POST',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        'content-type': file.type || 'application/octet-stream',
      },
      body: file,
    });
  } catch {
    return { ok: false, error: 'The upload did not reach Vibld. Try again.' };
  }
  let body: { id?: unknown; error?: unknown } = {};
  try {
    body = (await response.json()) as typeof body;
  } catch {
    // Reported below from the status alone.
  }
  if (!response.ok || typeof body.id !== 'string') {
    return {
      ok: false,
      error:
        typeof body.error === 'string'
          ? body.error
          : `The upload failed (${response.status}).`,
    };
  }
  return { ok: true, id: body.id };
}

/** What a build request names: each upload's id and what to take from it. */
export function referenceImagesBody(
  attached: readonly AttachedScreenshot[],
): { id: string; takeFrom?: ReferenceTakeFrom }[] {
  return attached.map(({ id, takeFrom }) =>
    takeFrom ? { id, takeFrom } : { id },
  );
}

/** Lets go of a screenshot's thumbnail. */
export function revokePreview(shot: AttachedScreenshot): void {
  if (shot.previewUrl.startsWith('blob:')) URL.revokeObjectURL(shot.previewUrl);
}
