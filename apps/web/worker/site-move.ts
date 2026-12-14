import {
  PROJECT_SITE_MOVE_ROUTE,
  projectIdInPath,
  routeKeyFor,
} from './access-gate.ts';
import type { PrincipalDenied, PrincipalGranted } from './principal.ts';
import { ProjectStore } from './project-store.ts';
import { autoPublishConfigured, moveSiteAddress } from './publish-client.ts';
import type { PublishServiceEnv } from './publish-client.ts';
import { checkRequestOrigin, isProjectId } from './request-guard.ts';

/**
 * Move one of the caller's site addresses onto a project (docs/decisions.md
 * D238): `POST /api/projects/:id/site/move` with `{ "slug": "..." }`.
 *
 * The project named in the path takes the address. The project it came
 * from has its site taken down, and if this project had an address of its
 * own, that one goes to the other project, taken down too
 * (`PublishStore.moveSlug` in apps/publish). Nothing is published here:
 * the answer is this project's site at its new address, down, and the
 * builder's next publish puts it up there.
 *
 * Whether the slug is the caller's is the publish service's to say; whether
 * the project is, this Worker's, and a project that is not answers 404, as
 * every project route does.
 */

export interface SiteMoveEnv extends PublishServiceEnv {
  DB?: D1Database;
  PROJECT_CONTENT?: R2Bucket;
  PUBLISH_BURST?: {
    limit(options: { key: string }): Promise<{ success: boolean }>;
  };
}

export interface SiteMoveDeps {
  resolvePrincipal: (
    request: Request,
  ) => Promise<PrincipalDenied | PrincipalGranted>;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

export async function handleSiteMove(
  request: Request,
  env: SiteMoveEnv,
  deps: SiteMoveDeps,
): Promise<Response> {
  const url = new URL(request.url);
  if (routeKeyFor(url.pathname) !== PROJECT_SITE_MOVE_ROUTE) {
    return json({ error: 'Not found.' }, 404);
  }
  if (request.method.toUpperCase() !== 'POST') {
    return json({ error: 'Use POST.' }, 405);
  }
  const projectId = projectIdInPath(url.pathname);
  if (!isProjectId(projectId)) return json({ error: 'Not found.' }, 404);
  const origin = checkRequestOrigin(request.headers, url.origin);
  if (!origin.ok) return json({ error: origin.error }, origin.status);

  if (!env.DB || !env.PROJECT_CONTENT || !autoPublishConfigured(env)) {
    return json(
      { error: 'Publishing is not configured for this deployment.' },
      503,
    );
  }
  const body: unknown = await request.json().catch(() => null);
  const { slug } = (body ?? {}) as { slug?: unknown };
  if (typeof slug !== 'string' || slug.length === 0 || slug.length > 63) {
    return json({ error: '"slug" is required.' }, 400);
  }

  const resolved = await deps.resolvePrincipal(request);
  if (resolved.denied) return resolved.denied;
  const { userId } = resolved.principal;

  if (env.PUBLISH_BURST) {
    try {
      const limited = await env.PUBLISH_BURST.limit({
        key: `publish:${userId}`,
      });
      if (!limited.success) {
        return json(
          { error: 'Too many publish requests. Try again shortly.' },
          429,
        );
      }
    } catch (error) {
      console.error('publish rate limiter unavailable', error);
    }
  }

  const project = await new ProjectStore(env.DB, env.PROJECT_CONTENT).find(
    userId,
    projectId,
  );
  if (!project) return json({ error: 'Not found.' }, 404);
  if (project.archivedAt !== null) {
    return json(
      { error: 'Unarchive this project before giving it an address.' },
      409,
    );
  }

  const moved = await moveSiteAddress(env, userId, project.id, slug);
  if (!moved.ok) return json({ error: moved.error }, moved.status);
  return json({
    site: { slug: moved.slug, state: 'down', url: moved.url },
    fromProjectId: moved.fromProjectId,
    displaced: moved.displaced,
  });
}
