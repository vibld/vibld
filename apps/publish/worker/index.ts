import type { ProjectFile } from '@vibld/core';
import {
  PUBLISHED_SITE_HEADERS,
  withDefaultHeaders,
} from '@vibld/security-headers';
import { gate } from './access.ts';
import type { AccessLimiter } from './access.ts';
import { contentTypeFor } from './content-type.ts';
import { isAuthorizedInternalCaller } from './internal-auth.ts';
import { PublishStore } from './publish-store.ts';
import { candidatePaths, fallbackPaths, isNavigation } from './resolve-path.ts';
import { formRoute, isMediaPath, subdomainOrigin } from '@vibld/core';
import {
  MEDIA_MANIFEST_PATH,
  readMediaManifest,
  serveMedia,
  withMediaManifest,
} from './media-serve.ts';
import type { MediaBucket } from './media-serve.ts';
import {
  canonicalUrl,
  injectHead,
  pagePath,
  robotsTxt,
  imageUrl,
  shadowsOf,
  sitemapXml,
} from './seo.ts';
import type { HeadOverrides } from './seo.ts';
import {
  RENDER_HEADER,
  RENDER_PREFIX,
  drawnByScripts,
  isRenderBot,
  launchBrowser,
  keepRender,
  keptRender,
  renderPage,
  renderSlot,
} from './prerender.ts';
import type { BrowserBinding } from './prerender.ts';
import { RENDER_BUDGET_NAME } from './render-budget.ts';
import { injectAffiliate, readAffiliateLinks } from './affiliate.ts';
import { injectBadge } from './badge.ts';
import {
  handleCancel,
  handleForm,
  injectFormsLoader,
  turnstileApplies,
} from './forms.ts';
import type { FormsEnv } from './forms.ts';
import { isPreviewShaped, isValidSlug } from './slug.ts';
import type { PublishD1Database, PublishR2Bucket } from './types.ts';

export interface Env {
  DB: PublishD1Database;
  /** Shared with apps/web -- see generation-store.ts's own PROJECT_CONTENT binding. Same bucket, a `published/` prefix. */
  PROJECT_CONTENT: PublishR2Bucket;
  /** Shared secret between this Worker and apps/web -- see internal-auth.ts. */
  PUBLISH_INTERNAL_SECRET?: string;
  /**
   * The public domain published projects are exposed on: apps/preview's
   * own `vibld-preview.dev`, one label deep (`<slug>.vibld-preview.dev`,
   * ADR-0010's addendum), so the zone's free certificate covers it and a
   * published site never shares cookie scope with `app.vibld.com`.
   * apps/preview forwards these hosts here over a service binding.
   */
  PUBLISH_HOSTNAME?: string;
  /**
   * Cloudflare Browser Rendering, for pages rendered for bots (D204,
   * prerender.ts). Left out under Docker, where bots get the site as built.
   */
  BROWSER?: BrowserBinding;
  /** Renders started for one site, keyed on its slug. */
  PRERENDER_SITE_BURST?: RateLimit;
  /**
   * Renders started for every site together, counted in one place
   * (render-budget.ts) because a rate limit counts per location.
   */
  RENDER_BUDGET?: RenderBudgetNamespace;
  /** Password tries on an invite-only site, per visitor and site (D295). */
  SITE_ACCESS_ATTEMPTS?: AccessLimiter;
  /** Forms on published sites (D281, forms.ts): Turnstile's two keys. */
  FORMS_TURNSTILE_SITE_KEY?: string;
  FORMS_TURNSTILE_SECRET_KEY?: string;
  /** Form responses from one address to one site (forms.ts). */
  FORM_SUBMIT_BURST?: RateLimit;
  /**
   * vibld's affiliate tags for registry links (D292, affiliate.ts), as JSON.
   * Unset means registry links go to the store untagged.
   */
  VIBLD_AFFILIATE_LINKS?: string;
}

interface RenderBudgetNamespace {
  idFromName(name: string): DurableObjectId;
  get(id: DurableObjectId): { fetch(url: string): Promise<Response> };
}

interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

/** Draws the page at a URL for a bot (`renderPage`), or none to render. */
export type Render = (url: string) => Promise<string | undefined>;

export { RenderBudget } from './render-budget.ts';

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function isProjectFileArray(value: unknown): value is ProjectFile[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (entry): entry is ProjectFile =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as ProjectFile).path === 'string' &&
        typeof (entry as ProjectFile).content === 'string',
    )
  );
}

/**
 * Publish a project's already-built static output (internal API, called by
 * apps/web over a service binding once it has actually run the build --
 * this Worker only stores and serves the result, it does not build).
 *
 * First publish must include `slug`; a later publish of the same project
 * may omit it (the existing slug is reused) or repeat the same one -- a
 * different slug on a later publish is refused, since ADR-0010 fixes a
 * project's slug for its lifetime.
 */
async function handlePublish(request: Request, env: Env): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Body must be valid JSON.' }, 400);
  }
  const { userId, projectId, slug, files } = (body ?? {}) as {
    userId?: unknown;
    projectId?: unknown;
    slug?: unknown;
    files?: unknown;
  };
  if (typeof userId !== 'string' || userId.length === 0) {
    return json({ error: '"userId" is required.' }, 400);
  }
  if (typeof projectId !== 'string' || projectId.length === 0) {
    return json({ error: '"projectId" is required.' }, 400);
  }
  if (!isProjectFileArray(files)) {
    return json(
      { error: '"files" must be a non-empty list of {path, content}.' },
      400,
    );
  }

  const store = new PublishStore(env.DB, env.PROJECT_CONTENT);
  const existing = await store.slugForProject(projectId);

  let resolvedSlug: string;
  if (existing) {
    if (existing.userId !== userId) {
      return json({ error: 'This project is published by another user.' }, 403);
    }
    // internal issue 172. Publishing again is what clears an owner's own takedown, so an
    // operator hold the owner could lift by pressing Publish would be no
    // hold at all. This is the refusal that makes it one.
    if (existing.state === 'held') {
      return json(
        {
          error:
            'This site has been taken down by the operator and cannot be republished.',
        },
        409,
      );
    }
    if (typeof slug === 'string' && slug !== existing.slug) {
      return json(
        { error: `This project is already published at "${existing.slug}".` },
        409,
      );
    }
    resolvedSlug = existing.slug;
  } else {
    if (typeof slug !== 'string' || !isValidSlug(slug)) {
      return json(
        {
          error:
            typeof slug === 'string' && isPreviewShaped(slug)
              ? `"${slug}" is shaped like a preview address. Choose a name that does not start with "sh-" or with four or five digits and a hyphen.`
              : 'A web address ("slug") is needed on first publish: 3 to 63 lowercase letters, numbers and hyphens, such as "creek-cleanup".',
        },
        400,
      );
    }
    const claim = await store.claimSlug(slug, projectId, userId);
    if (!claim.claimed) {
      return json({ error: 'That slug is already taken.' }, 409);
    }
    resolvedSlug = slug;
  }

  // The files first, then the pointer. A revision nothing points at is
  // invisible, so a failure in between leaves the previous one serving; the
  // other order would make the slug resolve to a prefix that is still being
  // written. That is the same ordering `unpublish` uses, pointed the other
  // way, and it is now also what makes the hold unraceable: the request has
  // written nothing that anybody can see by the time it asks.
  const generation = crypto.randomUUID();
  // Renders are kept in the revision's reserved corner (prerender.ts), so a
  // site's own file there is dropped rather than overwritten later.
  const own = files.filter((file) => !file.path.startsWith(RENDER_PREFIX));
  await store.putFiles(resolvedSlug, generation, withMediaManifest(own));
  if (!(await store.promote(resolvedSlug, generation, new Date(), projectId))) {
    // Something else got there first. The bytes are this request's own,
    // under a prefix nothing points at, so clearing them cannot touch what
    // the winner is keeping.
    await store.discard(resolvedSlug, generation);

    // Which refusal it was decides what to say, and only one of the four is
    // an operator. `promote` also refuses while the owner's own takedown is
    // removing this slug's bytes, and when the revision has been collected
    // or is being collected, and those are all states a later publish gets
    // past. Telling the owner an operator had taken their site down was
    // alarming and wrong in three cases out of four, and "cannot be
    // republished" was wrong in the same three.
    //
    // Reading the state to choose a message is not the read-before-write
    // this file spent the review removing. The write has already happened
    // and already decided; a state that changes under this read costs a
    // slightly stale sentence, not a wrong outcome.
    const site = await store.siteBySlug(resolvedSlug);
    return json(
      site?.state === 'held'
        ? {
            error:
              'This site has been taken down by the operator and cannot be republished.',
          }
        : {
            error:
              'This site changed while it was being published. Try publishing again.',
          },
      409,
    );
  }

  const hostname = env.PUBLISH_HOSTNAME ?? 'vibld-preview.dev';
  return json({
    slug: resolvedSlug,
    url: `${subdomainOrigin(resolvedSlug, hostname)}/`,
    // Which revision this request put up, so apps/web can tell later
    // whether it is still the one being served (D219).
    generation,
  });
}

/**
 * Take a published project off the web (internal API, ADR-0013).
 *
 * Ownership is checked here even though apps/web has already resolved a
 * principal, for the reason ADR-0006 gives at every boundary: the caller
 * says who is asking, and the store is what knows whose slug this is. A
 * project that was never published answers 404 rather than pretending to
 * have removed something.
 */
async function handleUnpublish(request: Request, env: Env): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Body must be valid JSON.' }, 400);
  }
  const { userId, projectId } = (body ?? {}) as {
    userId?: unknown;
    projectId?: unknown;
  };
  if (typeof userId !== 'string' || userId.length === 0) {
    return json({ error: '"userId" is required.' }, 400);
  }
  if (typeof projectId !== 'string' || projectId.length === 0) {
    return json({ error: '"projectId" is required.' }, 400);
  }

  const store = new PublishStore(env.DB, env.PROJECT_CONTENT);
  const existing = await store.slugForProject(projectId);
  if (!existing) {
    return json({ error: 'This project is not published.' }, 404);
  }
  if (existing.userId !== userId) {
    return json({ error: 'This project is published by another user.' }, 403);
  }
  // internal issue 172, and the sharper half of the refusal `handlePublish` makes. An
  // owner's takedown deletes the objects, which is right when it is their
  // decision and the site is theirs to empty. Under a hold it would erase
  // the bytes the hold exists to keep: an owner who disliked being held
  // could destroy what an operator is holding for review, and a hold placed
  // on a wrong report could no longer be simply lifted. The site is already
  // off the web, so refusing costs the owner nothing they do not already
  // have; what it costs is the ability to act on a site while somebody else
  // is deciding about it, which is the whole of what a hold is.
  //
  // Asked of the write rather than of `existing`, which was read a round
  // trip ago. A hold placed in between would have found this already past
  // the check, so the refusal would have been one an owner could beat by
  // timing. `unpublish` decides it in the UPDATE and says which happened.
  if (!(await store.unpublish(existing.slug))) {
    return json(
      {
        error:
          'This site has been taken down by the operator and cannot be changed until that is lifted.',
      },
      409,
    );
  }
  return json({ slug: existing.slug });
}

/**
 * Move a site's address to another of its owner's projects (internal API,
 * D238).
 *
 * The receiving project takes the slug, and its own address, if it had
 * one, goes to the project the slug came from (`PublishStore.moveSlug`).
 * Both are then taken down, which deletes what they served: the slug was
 * serving the other project's site, and the address handed back was
 * serving this one's, and neither should go on doing so under a project it
 * no longer belongs to. The receiving project's next publish puts it up at
 * the slug, as publishing again after a takedown always has.
 *
 * Ownership is checked here, as on every route (ADR-0006): apps/web says
 * who is asking and that the receiving project is theirs; the store knows
 * whose slug this is.
 */
async function handleMove(request: Request, env: Env): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Body must be valid JSON.' }, 400);
  }
  const { userId, projectId, slug } = (body ?? {}) as {
    userId?: unknown;
    projectId?: unknown;
    slug?: unknown;
  };
  if (typeof userId !== 'string' || userId.length === 0) {
    return json({ error: '"userId" is required.' }, 400);
  }
  if (typeof projectId !== 'string' || projectId.length === 0) {
    return json({ error: '"projectId" is required.' }, 400);
  }
  if (typeof slug !== 'string' || !isValidSlug(slug)) {
    return json({ error: '"slug" must be a valid address.' }, 400);
  }

  const store = new PublishStore(env.DB, env.PROJECT_CONTENT);
  const result = await store.moveSlug(slug, userId, projectId);
  if (!result.moved) {
    const refusals = {
      missing: [404, 'No site has that address.'],
      'not-yours': [403, 'That address belongs to another account.'],
      held: [
        409,
        'A site involved has been taken down by the operator and cannot be moved.',
      ],
      same: [409, 'This project already has that address.'],
      changed: [
        409,
        'That address changed while it was being moved. Try again.',
      ],
    } as const;
    const [status, error] = refusals[result.reason];
    return json({ error }, status);
  }
  // Both are off the web already (the move's own batch). What is left is
  // their files, each cleared on its own so one failure does not keep the
  // other's: a failure leaves storage, which the next takedown clears.
  // Only the revisions from before the move, so a publish that lands
  // between the batch and this keeps its site (D240).
  for (const down of [slug, result.displaced]) {
    if (!down) continue;
    try {
      await store.clearMoved(down, result.clearUpTo);
    } catch (error) {
      console.error('publish: files not cleared after a move', down, error);
    }
  }

  const hostname = env.PUBLISH_HOSTNAME ?? 'vibld-preview.dev';
  return json({
    slug,
    url: `${subdomainOrigin(slug, hostname)}/`,
    fromProjectId: result.fromProjectId,
    ...(result.displaced ? { displaced: result.displaced } : {}),
  });
}

/**
 * Take somebody else's published site off the web, and put it back (internal issue 172).
 *
 * Named by slug rather than by project, because that is what an operator has:
 * a report names an address. There is no ownership check here and that is the
 * point of the route -- apps/web has already established that the caller is a
 * platform admin, which is a stricter check than owning the thing.
 *
 * The bytes stay. See `PublishStore.hold`.
 */
async function handleHold(request: Request, env: Env): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Body must be valid JSON.' }, 400);
  }
  const { slug, by, reason } = (body ?? {}) as {
    slug?: unknown;
    by?: unknown;
    reason?: unknown;
  };
  if (typeof slug !== 'string' || slug.length === 0) {
    return json({ error: '"slug" is required.' }, 400);
  }
  if (typeof by !== 'string' || by.length === 0) {
    return json({ error: '"by" is required.' }, 400);
  }
  // A hold with no reason is a hold nobody can review later, which is the
  // half of "auditable" that costs nothing to require and everything to add
  // afterwards.
  if (typeof reason !== 'string' || reason.trim().length === 0) {
    return json({ error: '"reason" is required.' }, 400);
  }

  const store = new PublishStore(env.DB, env.PROJECT_CONTENT);
  const site = await store.siteBySlug(slug);
  if (!site) return json({ error: 'No such published site.' }, 404);

  await store.hold(slug, by, reason.trim());
  return json({ slug, state: 'held' });
}

/** Lift a hold. Does not put the site back: see `PublishStore.release`. */
async function handleRelease(request: Request, env: Env): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Body must be valid JSON.' }, 400);
  }
  const { slug, by } = (body ?? {}) as { slug?: unknown; by?: unknown };
  if (typeof slug !== 'string' || slug.length === 0) {
    return json({ error: '"slug" is required.' }, 400);
  }
  // Required, because lifting a hold is as much an action somebody took as
  // placing it, and the history keeps both.
  if (typeof by !== 'string' || by.length === 0) {
    return json({ error: '"by" is required.' }, 400);
  }

  const store = new PublishStore(env.DB, env.PROJECT_CONTENT);
  const site = await store.siteBySlug(slug);
  if (!site) return json({ error: 'No such published site.' }, 404);
  if (site.state !== 'held' || site.holdToken === undefined) {
    return json({ error: 'This site is not held.' }, 409);
  }

  // Named, so a second admin re-holding the site between that read and this
  // write keeps their hold rather than having it lifted by a release that
  // was about the earlier one.
  if (!(await store.release(slug, by, site.holdToken))) {
    return json(
      { error: 'This site was held again while you were releasing it.' },
      409,
    );
  }
  const after = await store.siteBySlug(slug);
  return json({ slug, state: after?.state ?? 'down' });
}

async function handleInternal(
  request: Request,
  env: Env,
  pathname: string,
): Promise<Response> {
  if (
    !isAuthorizedInternalCaller(request.headers, env.PUBLISH_INTERNAL_SECRET)
  ) {
    return json({ error: 'Not authorized.' }, 403);
  }
  if (pathname === '/internal/publish' && request.method === 'POST') {
    return handlePublish(request, env);
  }
  if (pathname === '/internal/unpublish' && request.method === 'POST') {
    return handleUnpublish(request, env);
  }
  if (pathname === '/internal/move' && request.method === 'POST') {
    return handleMove(request, env);
  }
  if (pathname === '/internal/hold' && request.method === 'POST') {
    return handleHold(request, env);
  }
  if (pathname === '/internal/release' && request.method === 'POST') {
    return handleRelease(request, env);
  }
  return json({ error: 'Not found.' }, 404);
}

/**
 * Public traffic for `<slug>.{PUBLISH_HOSTNAME}`: resolve the slug, then
 * serve the first candidate path R2 actually has, per resolve-path.ts's
 * static-hosting fallback order.
 */
async function handlePublished(
  env: Env,
  slug: string,
  pathname: string,
  request: Request,
  render: Render | undefined,
): Promise<Response> {
  const store = new PublishStore(env.DB, env.PROJECT_CONTENT);
  const resolved = await store.resolveSlug(slug);
  if (!resolved) {
    return new Response('Not found.', { status: 404 });
  }
  const form = formRoute(pathname);
  // A sign-up's cancel link (D328) carries its own secret and shows nothing
  // of the site, so it works from an email in a browser the site has not
  // let in.
  if (form?.kind === 'cancel') {
    return handleCancel(request, env as FormsEnv, form.form);
  }
  // An invite-only site (D196, D295) lets in only a visitor with its link
  // or its password, before anything of the site is read: its pages, its
  // media, its robots.txt and a kept render alike.
  const kept = await gate(
    request,
    slug,
    resolved.access,
    env.SITE_ACCESS_ATTEMPTS,
  );
  if (kept) return kept;
  // A form on the site (D281) is answered before any of its files, so no
  // file a site ships can take its forms' address.
  if (form) {
    return handleForm(
      request,
      env as FormsEnv,
      {
        slug,
        projectId: resolved.projectId,
        readFile: async (path) =>
          (await store.getFile(slug, resolved.generation, path))?.content,
      },
      form,
    );
  }
  const response = await serveResolved(
    env,
    store,
    slug,
    resolved,
    pathname,
    request,
    render,
  );
  const invited = resolved.access.mode !== 'public';
  // The owner turned indexing off (D202), or the site is invite-only:
  // every response says so, pages, files and fallbacks alike, which is
  // what search engines act on.
  if (resolved.seo.indexing && !invited) return response;
  const marked = new Response(response.body, response);
  marked.headers.set('x-robots-tag', 'noindex');
  // What one guest was let in to see is not for a shared cache to hand
  // the next visitor.
  if (invited) marked.headers.set('cache-control', 'private, no-store');
  return marked;
}

async function serveResolved(
  env: Env,
  store: PublishStore,
  slug: string,
  resolved: NonNullable<Awaited<ReturnType<PublishStore['resolveSlug']>>>,
  pathname: string,
  request: Request,
  render: Render | undefined,
): Promise<Response> {
  const navigation = isNavigation(request.headers);
  // Where search engines should index the site (D194): the owner's own
  // domain once it serves, else the site's address here. Both keep serving;
  // the pages say which one is canonical rather than redirecting (D203).
  const origin = resolved.customHostname
    ? `https://${resolved.customHostname}`
    : subdomainOrigin(slug, env.PUBLISH_HOSTNAME ?? 'vibld-preview.dev');
  // The owner's own words (D194). The preview image is the site's, on every
  // page. The title and description describe the site, so they replace the
  // page's own only on its home page, which is also the shell every route
  // of a single-page app is served by; a site's other HTML pages keep
  // theirs.
  const { seo } = resolved;
  const image: HeadOverrides = seo.image
    ? { image: imageUrl(origin, seo.image) }
    : {};
  const home: HeadOverrides = {
    ...image,
    ...(seo.title ? { title: seo.title } : {}),
    ...(seo.description ? { description: seo.description } : {}),
  };
  // Turnstile for the site's forms (D281), on a host its widget runs on.
  const siteKey = env.FORMS_TURNSTILE_SITE_KEY;
  const withForms = (html: string): string =>
    siteKey && turnstileApplies(env as FormsEnv, new URL(request.url).host)
      ? injectFormsLoader(html, siteKey)
      : html;
  const overridesFor = (path: string): HeadOverrides =>
    path === 'index.html' || path === '__spa-fallback.html' ? home : image;
  // A known bot asking for a page its scripts draw gets it drawn (D204).
  const bot =
    render !== undefined &&
    request.method === 'GET' &&
    isRenderBot(request.headers.get('user-agent'));
  // The render kept for this page, or a new one, or none: whatever goes
  // wrong, the bot gets the page as built.
  const rendered = async (canonical: string): Promise<string | undefined> => {
    try {
      // Rendered on the origin and with the query the bot asked for: a
      // single-page app can draw `/product?id=42` differently from
      // `/product`, and the owner's domain differently from this one. The
      // path is the page's canonical one, so `/menu` and `/menu/` share.
      const { origin, search } = new URL(request.url);
      const asked = `${origin}${new URL(canonical).pathname}${search}`;
      const { path, name } = await renderSlot([asked, canonical, seo]);
      const kept = await store.getFile(slug, resolved.generation, path);
      const hit = kept && keptRender(name, kept.content);
      if (hit) return hit;
      if (!(await renderAllowed(env, slug))) return undefined;
      const html = await render!(asked);
      if (html !== undefined) {
        await store.putRender(
          slug,
          resolved.generation,
          path,
          keepRender(name, html),
        );
      }
      return html;
    } catch (error) {
      console.error('publish: could not render for a bot', slug, error);
      return undefined;
    }
  };
  // Off where the owner switched vibld's tags off (D263), as if unset.
  const affiliate = resolved.affiliate
    ? readAffiliateLinks(env.VIBLD_AFFILIATE_LINKS)
    : null;
  const page = async (
    content: string,
    path: string,
    canonical: string | undefined,
    status: number = 200,
  ): Promise<Response> => {
    const type = contentTypeFor(path);
    const html = type.startsWith('text/html');
    // The renderer asking for the page itself gets it as built: the pass
    // over its render adds the head from what the page's scripts drew, and
    // the badge, so a kept render never carries one of its own.
    if (!canonical || !html || request.headers.has(RENDER_HEADER)) {
      const served = html && !request.headers.has(RENDER_HEADER);
      const tagged = served ? injectAffiliate(content, affiliate) : content;
      const plain = served
        ? withForms(resolved.badge ? injectBadge(tagged) : tagged)
        : tagged;
      return new Response(plain, {
        status,
        headers: { 'content-type': type },
      });
    }
    // The page differs by User-Agent only where a render could be served.
    const renderable =
      render !== undefined && status === 200 && drawnByScripts(content);
    const drawn = renderable && bot ? await rendered(canonical) : undefined;
    // The render was drawn from the page as built (`RENDER_HEADER`), so
    // its preview tags come from the title and description its scripts
    // wrote, and the owner's words go over those as on any page.
    const headed = injectHead(drawn ?? content, canonical, overridesFor(path));
    // "Built with vibld" (D237), unless the owner switched it off.
    // vibld's registry tags (D292), when any are configured.
    const tagged = injectAffiliate(headed, affiliate);
    const body = withForms(resolved.badge ? injectBadge(tagged) : tagged);
    return new Response(body, {
      status,
      headers: {
        'content-type': type,
        ...(renderable ? { vary: 'user-agent' } : {}),
        ...(drawn !== undefined ? { 'x-vibld-prerendered': '1' } : {}),
      },
    });
  };

  const candidates = candidatePaths(pathname);
  for (const [index, candidate] of candidates.entries()) {
    if (candidate.startsWith(RENDER_PREFIX)) continue;
    const file = await store.getFile(slug, resolved.generation, candidate);
    if (!file) continue;
    // A page is canonical at its own shortest address (`pagePath`). The
    // candidates tried before this one are known not to exist; any other
    // file that would take that address is asked for, which only happens
    // when a page is requested by its full file name.
    const missing = new Set(candidates.slice(0, index));
    const present = new Set<string>();
    if (contentTypeFor(candidate).startsWith('text/html')) {
      for (const shadow of shadowsOf(candidate)) {
        if (missing.has(shadow)) continue;
        if (await store.getFile(slug, resolved.generation, shadow)) {
          present.add(shadow);
        }
      }
    }
    return page(
      file.content,
      candidate,
      `${origin}${pagePath(candidate, (path) => present.has(path))}`,
    );
  }
  // A site that ships its own robots.txt or sitemap.xml was answered above.
  if (pathname === '/robots.txt') {
    return new Response(robotsTxt(origin, seo.indexing), {
      headers: { 'content-type': contentTypeFor('robots.txt') },
    });
  }
  if (pathname === '/sitemap.xml') {
    // No sitemap for a site its owner asked search engines not to index.
    if (!seo.indexing) return new Response('Not found.', { status: 404 });
    const paths = await store.listPaths(slug, resolved.generation);
    return new Response(sitemapXml(origin, paths), {
      headers: { 'content-type': contentTypeFor('sitemap.xml') },
    });
  }
  // The owner's uploaded media, after the site's own files (a project that
  // shipped its own file at that path wins) and before any fallback, so a
  // missing image is a 404 rather than an HTML page. Only what this
  // revision's own files reference: the library is the whole account's.
  // A library that cannot be read is a file that is not here, so a 404
  // rather than a 500 for the whole site.
  if (isMediaPath(pathname.replace(/^\/+/, ''))) {
    const media = await (async () => {
      const manifest = await store.getFile(
        slug,
        resolved.generation,
        MEDIA_MANIFEST_PATH,
      );
      return serveMedia(
        env.DB,
        env.PROJECT_CONTENT as unknown as MediaBucket,
        resolved.userId,
        pathname,
        request,
        readMediaManifest(manifest?.content),
      );
    })().catch((error: unknown) => {
      console.error('media library unavailable', error);
      return undefined;
    });
    // A media path is a file whatever the request's Accept says, so a
    // missing one is a 404 and never the site's shell.
    return media ?? new Response('Not found.', { status: 404 });
  }

  for (const fallback of fallbackPaths(pathname, navigation)) {
    const file = await store.getFile(slug, resolved.generation, fallback.path);
    if (file) {
      // The shell stands in for a client-side route, named by the route.
      return page(
        file.content,
        fallback.path,
        fallback.status === 200 ? canonicalUrl(origin, pathname) : undefined,
        fallback.status,
      );
    }
  }
  return new Response('Not found.', { status: 404 });
}

/** `<slug>.{PUBLISH_HOSTNAME}` -> slug, or undefined for anything else (including a bare `{PUBLISH_HOSTNAME}` request). */
function slugFromHost(
  hostname: string,
  publishHostname: string,
): string | undefined {
  const suffix = `.${publishHostname}`;
  if (!hostname.endsWith(suffix)) return undefined;
  const slug = hostname.slice(0, -suffix.length);
  return slug.includes('.') ? undefined : slug;
}

export default {
  /**
   * Nightly, and the only thing this Worker does without a request (internal issue 177).
   *
   * Everything else here keeps D1 ahead of R2 so no byte is ever
   * unreachable, and that holds against every race whose two sides are D1
   * writes. The one it cannot hold against has a side in R2: an upload
   * still in the air when its revision is collected lands one more object
   * under a prefix nothing names any more. Closing that at the moment it
   * happens needs the writer and the collector to hand off across two
   * stores with no write between them. Coming back afterwards and asking
   * whether a row exists needs nothing.
   *
   * Bounded, and it throws nothing back: a sweep is housekeeping, and a
   * scheduled handler that throws is one whose failure is a line in a log
   * nobody reads. What it does report, it reports there deliberately.
   */
  async scheduled(_event: ScheduledController, env: Env): Promise<void> {
    if (!env.DB || !env.PROJECT_CONTENT) return;
    try {
      const { examined, collected } = await new PublishStore(
        env.DB,
        env.PROJECT_CONTENT,
      ).sweepOrphans();
      if (collected.length > 0) {
        // Worth saying out loud rather than counting silently: every one of
        // these is a publish and a takedown that overlapped, and a rate that
        // stops being near zero is the interesting signal.
        console.log(
          `publish: swept ${collected.length} orphaned revision(s) of ${examined} examined:`,
          collected.join(', '),
        );
      }
    } catch (error) {
      console.error('publish: the orphan sweep failed', error);
    }
  },

  /**
   * Every response carries `PUBLISHED_SITE_HEADERS` unless it already sets
   * the header itself (D64). Applied here, once, rather than at each
   * `return`: a site's pages, its fallbacks, its 404s and its media all
   * leave through this line, and so do the examples, which are published
   * sites like any other. `/internal/` is included because apps/preview
   * forwards a published host's paths here whole, so a stranger's request
   * for `acme.vibld-preview.dev/internal/publish` is answered on the site's
   * own origin.
   *
   * Nothing a site ships can set a header today (there is no `_headers`
   * convention here), so what is kept is what this Worker's own code set,
   * such as media's `nosniff`. Set-if-absent is what lets a per-site
   * header win once there is one.
   */
  async fetch(request: Request, env: Env): Promise<Response> {
    const browser = env.BROWSER;
    return serve(
      request,
      env,
      browser
        ? (url) => renderPage(() => launchBrowser(browser), url)
        : undefined,
    );
  },
};

/** `fetch`, with the renderer named, so tests can lend one. */
export async function serve(
  request: Request,
  env: Env,
  render: Render | undefined,
): Promise<Response> {
  return withDefaultHeaders(
    await route(request, env, render),
    PUBLISHED_SITE_HEADERS,
  );
}

async function route(
  request: Request,
  env: Env,
  render: Render | undefined,
): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname.startsWith('/internal/')) {
    return handleInternal(request, env, url.pathname);
  }

  const hostname = env.PUBLISH_HOSTNAME ?? 'vibld-preview.dev';
  // `host`, not `hostname`: under Docker the published host carries a
  // port (`localhost:8789`), and on Cloudflare the two are the same.
  const slug =
    slugFromHost(url.host, hostname) ??
    (await customDomainSlug(env, url.host, hostname));
  if (!slug) {
    return json({ error: 'Not found.' }, 404);
  }
  return handlePublished(env, slug, url.pathname, request, render);
}

/**
 * Whether another render may start: per site, so one site's crawl cannot
 * use every browser, and in all, because browser time is billed. The
 * site's limit counts per Cloudflare location and gives way when it cannot
 * be asked; the budget for all of them is counted in one object
 * (render-budget.ts) and refuses when it cannot be asked, since it is what
 * bounds the bill. A refusal only costs the bot the plain page.
 */
async function renderAllowed(env: Env, slug: string): Promise<boolean> {
  if (env.PRERENDER_SITE_BURST) {
    try {
      const { success } = await env.PRERENDER_SITE_BURST.limit({
        key: `prerender:${slug}`,
      });
      if (!success) return false;
    } catch (error) {
      console.error('publish: render limiter unavailable', error);
    }
  }
  if (!env.RENDER_BUDGET) return true;
  try {
    const budget = env.RENDER_BUDGET.get(
      env.RENDER_BUDGET.idFromName(RENDER_BUDGET_NAME),
    );
    const answer = await budget.fetch('https://render-budget/take');
    return (await answer.text()) === 'yes';
  } catch (error) {
    console.error('publish: render budget unavailable', error);
    return false;
  }
}

/**
 * An owner's own domain (D189): the site it is connected to. apps/preview
 * forwards such a host only once Cloudflare has activated it on the zone,
 * and a host under `{PUBLISH_HOSTNAME}` is never one, so a slug can never
 * be reached through somebody else's domain row.
 */
async function customDomainSlug(
  env: Env,
  host: string,
  publishHostname: string,
): Promise<string | undefined> {
  const name = host.toLowerCase();
  if (name === publishHostname || name.endsWith(`.${publishHostname}`)) {
    return undefined;
  }
  return new PublishStore(env.DB, env.PROJECT_CONTENT).slugForHostname(name);
}
