import { sniffMedia } from '@vibld/core';
import {
  MAX_REFERENCE_IMAGES,
  MAX_REFERENCE_IMAGE_BYTES,
  isReferenceTakeFrom,
} from '@vibld/ai/reference-images';
import type {
  ReferenceImage,
  ReferenceTakeFrom,
} from '@vibld/ai/reference-images';
import { PLAN_IMAGE_TYPES } from '@vibld/ai';
import type { PlanImageType } from '@vibld/ai';

import { readBounded } from './media-handlers.ts';
import type { PrincipalDenied, PrincipalGranted } from './principal.ts';

/**
 * `/api/reference-images`: the screenshots a person attaches to one build
 * (docs/decisions.md, D251).
 *
 * POST takes one PNG, JPEG or WebP of at most 4 MB as the raw body, the
 * way `/api/media` does and for the same reasons, and answers with an id.
 * The build request names the ids (`parseReferenceImages`), the Workflow
 * reads the bytes in the step that sends them, and deletes them once its
 * model steps are over. A screenshot is never kept past its build: one
 * that no build used is swept a day after it was uploaded
 * (`sweepReferenceImages`).
 *
 * Stored per account under `reference-images/<userId>/<id>`, so a build
 * can only name its own caller's uploads.
 */

export interface ReferenceImagesEnv {
  PROJECT_CONTENT?: R2Bucket;
  MEDIA_BURST?: RateLimit;
}

/** A screenshot as a build request names it. */
export interface ReferenceImageRef {
  id: string;
  takeFrom?: ReferenceTakeFrom;
}

const PREFIX = 'reference-images/';

/** How long an upload no build used is kept. */
export const REFERENCE_IMAGE_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * How many uploads an account may hold that no build has used yet: ten
 * builds' worth, about 120 MB, so uploads that never reach a build cannot
 * pile up for a day whatever the rate limiter does.
 */
export const MAX_OUTSTANDING_REFERENCE_IMAGES = 10 * MAX_REFERENCE_IMAGES;

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function referenceImageKey(userId: string, id: string): string {
  return `${PREFIX}${userId}/${id}`;
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });

type Resolve = (
  request: Request,
) => Promise<PrincipalDenied | PrincipalGranted>;

export async function handleReferenceImages(
  request: Request,
  env: ReferenceImagesEnv,
  resolve: Resolve,
  options: { newId?: () => string } = {},
): Promise<Response> {
  if (!env.PROJECT_CONTENT) {
    return json(
      { error: 'Screenshots are not configured for this deployment.' },
      503,
    );
  }
  if (request.method !== 'POST') {
    return json({ error: 'Use POST.' }, 405);
  }
  // Shape and size before identity, as `/api/media` does.
  const contentType = (request.headers.get('content-type') ?? '').toLowerCase();
  if (!/^(?:image\/|application\/octet-stream\b)/.test(contentType)) {
    return json({ error: 'Use PNG, JPEG or WebP screenshots.' }, 415);
  }
  const origin = request.headers.get('origin');
  if (origin !== null && origin !== new URL(request.url).origin) {
    return json({ error: 'Cross-site requests are not allowed.' }, 403);
  }
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_REFERENCE_IMAGE_BYTES) {
    return json({ error: 'Each screenshot must be under 4 MB.' }, 413);
  }

  const resolved = await resolve(request);
  if (resolved.denied) return resolved.denied;
  const { userId } = resolved.principal;

  if (env.MEDIA_BURST) {
    try {
      const limited = await env.MEDIA_BURST.limit({
        key: `reference:${userId}`,
      });
      if (!limited.success) {
        return json({ error: 'Too many uploads. Try again shortly.' }, 429);
      }
    } catch (error) {
      console.error('reference image rate limiter unavailable', error);
    }
  }

  const held = await env.PROJECT_CONTENT.list({
    prefix: `${PREFIX}${userId}/`,
    limit: MAX_OUTSTANDING_REFERENCE_IMAGES,
  });
  if (held.objects.length >= MAX_OUTSTANDING_REFERENCE_IMAGES) {
    return json(
      {
        error:
          'Too many screenshots are waiting for a build. Start a build with the ones attached, or try again tomorrow.',
      },
      429,
    );
  }

  const body = await readBounded(request, MAX_REFERENCE_IMAGE_BYTES);
  if (body === 'empty') return json({ error: 'The file is empty.' }, 400);
  if (body === 'too-large') {
    return json({ error: 'Each screenshot must be under 4 MB.' }, 413);
  }
  // What it is comes from its bytes, never from the name or the header.
  const type = sniffMedia(
    new Uint8Array(body, 0, Math.min(32, body.byteLength)),
  );
  if (
    !type ||
    !(PLAN_IMAGE_TYPES as readonly string[]).includes(type.contentType)
  ) {
    return json({ error: 'Use PNG, JPEG or WebP screenshots.' }, 415);
  }

  const id = options.newId?.() ?? crypto.randomUUID();
  await env.PROJECT_CONTENT.put(referenceImageKey(userId, id), body, {
    httpMetadata: { contentType: type.contentType },
  });
  return json({ id, mediaType: type.contentType }, 201);
}

type Parsed<T> =
  { ok: true; value: T } | { ok: false; error: string; status: number };

/**
 * `referenceImages` on a build request: at most three `{ id, takeFrom }`,
 * each id a UUID and each `takeFrom` one of the offered choices. Absent is
 * none. Whether the ids exist is `checkReferenceImages`'s question.
 */
export function parseReferenceImages(
  body: unknown,
): Parsed<ReferenceImageRef[]> {
  const raw =
    body && typeof body === 'object'
      ? (body as { referenceImages?: unknown }).referenceImages
      : undefined;
  if (raw === undefined || raw === null) return { ok: true, value: [] };
  if (!Array.isArray(raw)) {
    return {
      ok: false,
      error: '"referenceImages" must be an array.',
      status: 400,
    };
  }
  if (raw.length > MAX_REFERENCE_IMAGES) {
    return {
      ok: false,
      error: `Attach at most ${MAX_REFERENCE_IMAGES} screenshots.`,
      status: 400,
    };
  }
  const refs: ReferenceImageRef[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const id = (item as { id?: unknown })?.id;
    const takeFrom = (item as { takeFrom?: unknown })?.takeFrom ?? '';
    if (typeof id !== 'string' || !ID.test(id) || seen.has(id)) {
      return {
        ok: false,
        error: 'Each screenshot needs its own upload id.',
        status: 400,
      };
    }
    if (!isReferenceTakeFrom(takeFrom)) {
      return {
        ok: false,
        error: 'Unknown choice of what to take from a screenshot.',
        status: 400,
      };
    }
    seen.add(id);
    refs.push(takeFrom ? { id, takeFrom } : { id });
  }
  return { ok: true, value: refs };
}

/** Whether every named screenshot is still stored for this caller. */
export async function checkReferenceImages(
  bucket: R2Bucket,
  userId: string,
  refs: readonly ReferenceImageRef[],
): Promise<boolean> {
  const found = await Promise.all(
    refs.map((ref) => bucket.head(referenceImageKey(userId, ref.id))),
  );
  return found.every((object) => object !== null);
}

function base64Of(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes);
  let binary = '';
  // In slices, so a 4 MB image does not become one call's argument list.
  for (let i = 0; i < view.length; i += 0x8000) {
    binary += String.fromCharCode(...view.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/**
 * The screenshots, read for the call that sends them. One that has gone
 * (a build replayed after the sweep) is an error: the build was promised
 * it, and building without it would ignore what was asked for.
 */
export async function loadReferenceImages(
  bucket: R2Bucket,
  userId: string,
  refs: readonly ReferenceImageRef[],
): Promise<ReferenceImage[]> {
  return Promise.all(
    refs.map(async (ref) => {
      const object = await bucket.get(referenceImageKey(userId, ref.id));
      if (!object) {
        throw new Error(
          'A reference screenshot is no longer stored. Attach it again.',
        );
      }
      const mediaType = object.httpMetadata?.contentType as PlanImageType;
      return {
        mediaType,
        data: base64Of(await object.arrayBuffer()),
        ...(ref.takeFrom ? { takeFrom: ref.takeFrom } : {}),
      };
    }),
  );
}

/** Deletes a build's screenshots once it no longer needs them. */
export async function deleteReferenceImages(
  bucket: R2Bucket,
  userId: string,
  refs: readonly ReferenceImageRef[],
): Promise<void> {
  if (refs.length === 0) return;
  await bucket.delete(refs.map((ref) => referenceImageKey(userId, ref.id)));
}

/**
 * Deletes every screenshot uploaded more than a day ago, which no build
 * used or whose build stopped before it could delete it. Returns how many.
 */
export async function sweepReferenceImages(
  bucket: R2Bucket,
  now = Date.now(),
): Promise<number> {
  let cursor: string | undefined;
  let deleted = 0;
  do {
    const page = await bucket.list({
      prefix: PREFIX,
      ...(cursor ? { cursor } : {}),
    });
    const stale = page.objects
      .filter(
        (object) => now - object.uploaded.getTime() > REFERENCE_IMAGE_TTL_MS,
      )
      .map((object) => object.key);
    if (stale.length > 0) {
      await bucket.delete(stale);
      deleted += stale.length;
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return deleted;
}
