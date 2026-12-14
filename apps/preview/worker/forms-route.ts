/**
 * Forms in a preview (docs/decisions.md D281): a site's form posts to
 * `/__vibld/forms/<name>` on its own origin, which only a published site
 * answers for real (apps/publish/worker/forms.ts). A preview answers here
 * instead, before the sandbox, so trying a form shows what a visitor sees
 * after sending and keeps nothing: the owner's inbox holds what visitors
 * sent, never a test.
 *
 * A sign-up sheet's counts are a 404, which a site renders without.
 */

import { afterSubmitPath, formRoute } from '@vibld/core';

export function previewFormResponse(request: Request): Response | null {
  const url = new URL(request.url);
  const route = formRoute(url.pathname);
  if (!route) return null;
  const headers = {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  };
  if (route.kind === 'slots') {
    return new Response(
      JSON.stringify({ error: 'A preview keeps no responses.' }),
      { status: 404, headers },
    );
  }
  if (request.method.toUpperCase() !== 'POST') {
    return new Response(JSON.stringify({ error: 'Use POST.' }), {
      status: 405,
      headers,
    });
  }
  const mode = request.headers.get('sec-fetch-mode');
  const accept = request.headers.get('accept') ?? '';
  const plain = mode
    ? mode === 'navigate'
    : accept.includes('text/html') && !accept.includes('application/json');
  if (plain) {
    return new Response(null, {
      status: 303,
      headers: {
        location: afterSubmitPath(
          undefined,
          request.headers.get('referer'),
          url.origin,
          route.form,
        ),
        'cache-control': 'no-store',
      },
    });
  }
  return new Response(JSON.stringify({ ok: true, preview: true }), {
    headers,
  });
}
