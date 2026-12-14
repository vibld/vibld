import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import worker, { type Env } from '../worker/index.ts';
import { DISCLOSURE_ID } from '../worker/affiliate.ts';
import { BADGE_HREF, injectBadge } from '../worker/badge.ts';
import { RENDER_HEADER } from '../worker/prerender.ts';
import { PublishStore } from '../worker/publish-store.ts';
import { ACCESS_PATH } from '../worker/access.ts';
import { hashSitePassword } from '@vibld/core';
import { InMemoryR2Bucket } from './fakes/memory-r2.ts';
import { SqliteD1Database } from './fakes/sqlite-d1.ts';

/**
 * The real migrations, all of them, not a copy and not a chosen subset.
 *
 * This package binds the same D1 database apps/web migrates (ADR-0010). An
 * inline copy of the table drifts, which is what 0016_unpublish.sql's column
 * would have slipped past; naming the files drifts too, one migration later,
 * which is what 0018_operator_hold.sql's did. Reading the directory is the
 * same answer apps/web's own `schemaSql()` settled on, and for the same
 * reason: the fake gets exactly the schema the deployment gets, and adding a
 * migration needs no edit here.
 *
 * Ordering is the filename's numeric prefix, which is what
 * `wrangler d1 migrations apply` orders by.
 */
const MIGRATIONS = join(import.meta.dirname, '..', '..', 'web', 'migrations');
const SCHEMA = readdirSync(MIGRATIONS)
  .filter((name) => name.endsWith('.sql'))
  .sort()
  .map((name) => readFileSync(join(MIGRATIONS, name), 'utf8'))
  .join('\n');

const SECRET = 'test-secret';

function newEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: new SqliteD1Database(SCHEMA),
    PROJECT_CONTENT: new InMemoryR2Bucket(),
    PUBLISH_INTERNAL_SECRET: SECRET,
    PUBLISH_HOSTNAME: 'vibld-preview.dev',
    ...overrides,
  };
}

function internalRequest(
  path: string,
  body: unknown,
  secret = SECRET,
): Request {
  return new Request(`https://internal.example/${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

function publicRequest(
  hostname: string,
  path = '/',
  headers: Record<string, string> = {},
): Request {
  return new Request(`https://${hostname}${path}`, { headers });
}

describe('apps/publish Worker: internal API', () => {
  it('refuses a publish call with no internal secret configured', async () => {
    const env = newEnv({ PUBLISH_INTERNAL_SECRET: undefined });
    const response = await worker.fetch(
      internalRequest(
        'internal/publish',
        {
          userId: 'u1',
          projectId: 'p1',
          slug: 'acme',
          files: [{ path: 'index.html', content: 'hi' }],
        },
        '',
      ),
      env,
    );
    assert.equal(response.status, 403);
  });

  it('refuses a publish call with the wrong secret', async () => {
    const env = newEnv();
    const response = await worker.fetch(
      internalRequest(
        'internal/publish',
        {
          userId: 'u1',
          projectId: 'p1',
          slug: 'acme',
          files: [{ path: 'index.html', content: 'hi' }],
        },
        'wrong',
      ),
      env,
    );
    assert.equal(response.status, 403);
  });

  it('publishes a new project and returns its URL', async () => {
    const env = newEnv();
    const response = await worker.fetch(
      internalRequest('internal/publish', {
        userId: 'u1',
        projectId: 'p1',
        slug: 'acme',
        files: [{ path: 'index.html', content: '<h1>Acme</h1>' }],
      }),
      env,
    );
    assert.equal(response.status, 200);
    const body = (await response.json()) as { slug: string; url: string };
    assert.equal(body.slug, 'acme');
    assert.equal(body.url, 'https://acme.vibld-preview.dev/');
  });

  it('publishes and serves on this machine under Docker, over plain HTTP (D126)', async () => {
    const env = newEnv({ PUBLISH_HOSTNAME: 'localhost:8789' });
    const published = await worker.fetch(
      internalRequest('internal/publish', {
        userId: 'u1',
        projectId: 'p1',
        slug: 'acme',
        files: [{ path: 'index.html', content: '<h1>Acme</h1>' }],
      }),
      env,
    );
    const body = (await published.json()) as { url: string };
    assert.equal(body.url, 'http://acme.localhost:8789/');
    const served = await worker.fetch(new Request(body.url), env);
    assert.equal(served.status, 200);
    assert.match(await served.text(), /<h1>Acme<\/h1>/);
    // A different port is a different host, not this one.
    const elsewhere = await worker.fetch(
      new Request('http://acme.localhost:9999/'),
      env,
    );
    assert.equal(elsewhere.status, 404);
  });

  it('rejects a first publish with no slug', async () => {
    const env = newEnv();
    const response = await worker.fetch(
      internalRequest('internal/publish', {
        userId: 'u1',
        projectId: 'p1',
        files: [{ path: 'index.html', content: 'hi' }],
      }),
      env,
    );
    assert.equal(response.status, 400);
  });

  it('rejects an invalid slug', async () => {
    const env = newEnv();
    const response = await worker.fetch(
      internalRequest('internal/publish', {
        userId: 'u1',
        projectId: 'p1',
        slug: 'Not Valid!',
        files: [{ path: 'index.html', content: 'hi' }],
      }),
      env,
    );
    assert.equal(response.status, 400);
  });

  it('says why a preview-shaped slug is refused', async () => {
    const env = newEnv();
    const response = await worker.fetch(
      internalRequest('internal/publish', {
        userId: 'u1',
        projectId: 'p1',
        slug: '8080-app',
        files: [{ path: 'index.html', content: 'hi' }],
      }),
      env,
    );
    assert.equal(response.status, 400);
    const body = (await response.json()) as { error: string };
    assert.match(body.error, /shaped like a preview address/);
  });

  it('rejects claiming a slug someone else already has', async () => {
    const env = newEnv();
    await worker.fetch(
      internalRequest('internal/publish', {
        userId: 'u1',
        projectId: 'p1',
        slug: 'acme',
        files: [{ path: 'index.html', content: 'hi' }],
      }),
      env,
    );
    const response = await worker.fetch(
      internalRequest('internal/publish', {
        userId: 'u2',
        projectId: 'p2',
        slug: 'acme',
        files: [{ path: 'index.html', content: 'hi' }],
      }),
      env,
    );
    assert.equal(response.status, 409);
  });

  it('reuses the existing slug on a republish with no slug given', async () => {
    const env = newEnv();
    await worker.fetch(
      internalRequest('internal/publish', {
        userId: 'u1',
        projectId: 'p1',
        slug: 'acme',
        files: [{ path: 'index.html', content: 'v1' }],
      }),
      env,
    );
    const response = await worker.fetch(
      internalRequest('internal/publish', {
        userId: 'u1',
        projectId: 'p1',
        files: [{ path: 'index.html', content: 'v2' }],
      }),
      env,
    );
    assert.equal(response.status, 200);
    const body = (await response.json()) as { slug: string };
    assert.equal(body.slug, 'acme');
  });

  it('refuses a republish that tries to change the slug', async () => {
    const env = newEnv();
    await worker.fetch(
      internalRequest('internal/publish', {
        userId: 'u1',
        projectId: 'p1',
        slug: 'acme',
        files: [{ path: 'index.html', content: 'v1' }],
      }),
      env,
    );
    const response = await worker.fetch(
      internalRequest('internal/publish', {
        userId: 'u1',
        projectId: 'p1',
        slug: 'different',
        files: [{ path: 'index.html', content: 'v2' }],
      }),
      env,
    );
    assert.equal(response.status, 409);
  });

  it('refuses a publish for a project already owned by a different user', async () => {
    const env = newEnv();
    await worker.fetch(
      internalRequest('internal/publish', {
        userId: 'u1',
        projectId: 'p1',
        slug: 'acme',
        files: [{ path: 'index.html', content: 'v1' }],
      }),
      env,
    );
    const response = await worker.fetch(
      internalRequest('internal/publish', {
        userId: 'u2',
        projectId: 'p1',
        files: [{ path: 'index.html', content: 'v2' }],
      }),
      env,
    );
    assert.equal(response.status, 403);
  });
});

describe('apps/publish Worker: the nightly sweep', () => {
  const fire = async (env: Env) =>
    worker.scheduled?.({} as ScheduledController, env);

  it('collects an object no catalogue row names', async () => {
    const env = newEnv();
    await worker.fetch(
      internalRequest('internal/publish', {
        userId: 'u1',
        projectId: 'p1',
        slug: 'acme',
        files: [{ path: 'index.html', content: '<h1>acme</h1>' }],
      }),
      env,
    );
    const bucket = env.PROJECT_CONTENT as InMemoryR2Bucket;
    await bucket.put('published/acme/gen-lost/late.html', 'the late write');

    await fire(env);

    assert.ok(
      !bucket.keys().some((key) => key.includes('gen-lost')),
      'the sweep did not run, or did not collect the orphan',
    );
    // And the live site is untouched, which is the half that matters.
    const site = await worker.fetch(
      publicRequest('acme.vibld-preview.dev'),
      env,
    );
    assert.equal(site.status, 200);
  });

  it('does nothing at all when the bindings are missing', async () => {
    // A scheduled handler that throws is one whose failure is a line in a
    // log nobody reads, and a Worker deployed without its bindings is
    // exactly when this would fire.
    await assert.doesNotReject(() => fire({} as Env));
  });

  it('survives a bucket that throws rather than failing the run', async () => {
    const env = newEnv();
    const bucket = env.PROJECT_CONTENT as InMemoryR2Bucket;
    bucket.list = async () => {
      throw new Error('R2 is having a day');
    };
    await assert.doesNotReject(() => fire(env));
  });
});

describe('apps/publish Worker: public serving', () => {
  async function publishedEnv(): Promise<Env> {
    const env = newEnv();
    await worker.fetch(
      internalRequest('internal/publish', {
        userId: 'u1',
        projectId: 'p1',
        slug: 'acme',
        files: [
          { path: 'index.html', content: '<h1>Home</h1>' },
          { path: 'about.html', content: '<h1>About</h1>' },
          { path: 'assets/app.js', content: 'console.log(1)' },
        ],
      }),
      env,
    );
    return env;
  }

  it("serves a site on its owner's own domain (D189)", async () => {
    const env = await publishedEnv();
    await (env.DB as SqliteD1Database)
      .prepare(
        `INSERT INTO custom_domains
           (hostname, project_id, user_id, cloudflare_id, created_at)
         VALUES ('www.acme.com', 'p1', 'u1', 'ch1', '2026-10-10')`,
      )
      .run();
    const response = await worker.fetch(
      publicRequest('WWW.acme.com', '/about'),
      env,
    );
    assert.equal(response.status, 200);
    assert.equal(await response.text(), '<h1>About</h1>');
    // A domain nobody connected, and one under this Worker's own domain,
    // are not sites.
    assert.equal(
      (await worker.fetch(publicRequest('www.other.com', '/'), env)).status,
      404,
    );
    assert.equal(
      (await worker.fetch(publicRequest('a.b.vibld-preview.dev', '/'), env))
        .status,
      404,
    );
  });

  it("stops serving the owner's domain when the site is taken down", async () => {
    const env = await publishedEnv();
    await (env.DB as SqliteD1Database)
      .prepare(
        `INSERT INTO custom_domains
           (hostname, project_id, user_id, cloudflare_id, created_at)
         VALUES ('www.acme.com', 'p1', 'u1', 'ch1', '2026-10-10')`,
      )
      .run();
    await worker.fetch(
      internalRequest('internal/unpublish', { userId: 'u1', projectId: 'p1' }),
      env,
    );
    assert.equal(
      (await worker.fetch(publicRequest('www.acme.com', '/'), env)).status,
      404,
    );
  });

  it('serves the root of a published slug', async () => {
    const env = await publishedEnv();
    const response = await worker.fetch(
      publicRequest('acme.vibld-preview.dev', '/'),
      env,
    );
    assert.equal(response.status, 200);
    assert.equal(
      response.headers.get('content-type'),
      'text/html; charset=utf-8',
    );
    assert.equal(await response.text(), '<h1>Home</h1>');
  });

  it('serves an extensionless route via the .html fallback', async () => {
    const env = await publishedEnv();
    const response = await worker.fetch(
      publicRequest('acme.vibld-preview.dev', '/about'),
      env,
    );
    assert.equal(response.status, 200);
    assert.equal(await response.text(), '<h1>About</h1>');
  });

  it('serves a nested asset with the right content type', async () => {
    const env = await publishedEnv();
    const response = await worker.fetch(
      publicRequest('acme.vibld-preview.dev', '/assets/app.js'),
      env,
    );
    assert.equal(response.status, 200);
    assert.equal(
      response.headers.get('content-type'),
      'text/javascript; charset=utf-8',
    );
  });

  it("serves a single-page app's shell for a route only its router knows", async () => {
    // Generation writes a React and Vite app: one index.html, and routes
    // that exist once its router runs. A link to /pricing, or reloading it,
    // used to get "Not found." from the host instead of the page.
    const env = await publishedEnv();
    const response = await worker.fetch(
      publicRequest('acme.vibld-preview.dev', '/pricing'),
      env,
    );
    assert.equal(response.status, 200);
    assert.equal(
      response.headers.get('content-type'),
      'text/html; charset=utf-8',
    );
    assert.equal(await response.text(), '<h1>Home</h1>');
  });

  it("serves React Router's client-route shell as a 200, not a 404", async () => {
    // `ssr: false` prerenders some routes and leaves the rest to the shell.
    // Those routes are real pages; a 404 would tell crawlers otherwise.
    const env = newEnv();
    await worker.fetch(
      internalRequest('internal/publish', {
        userId: 'u1',
        projectId: 'p1',
        slug: 'acme',
        files: [
          { path: 'index.html', content: '<h1>Home</h1>' },
          { path: '__spa-fallback.html', content: '<div id="shell"></div>' },
        ],
      }),
      env,
    );
    const response = await worker.fetch(
      publicRequest('acme.vibld-preview.dev', '/account'),
      env,
    );
    assert.equal(response.status, 200);
    assert.equal(await response.text(), '<div id="shell"></div>');
  });

  it("serves a static site's own not-found page, as a 404", async () => {
    const env = newEnv();
    await worker.fetch(
      internalRequest('internal/publish', {
        userId: 'u1',
        projectId: 'p1',
        slug: 'acme',
        files: [
          { path: 'index.html', content: '<h1>Home</h1>' },
          { path: '404.html', content: '<h1>Lost</h1>' },
        ],
      }),
      env,
    );
    const response = await worker.fetch(
      publicRequest('acme.vibld-preview.dev', '/nope'),
      env,
    );
    assert.equal(response.status, 404);
    assert.equal(await response.text(), '<h1>Lost</h1>');
  });

  it('serves the shell for a dotted client route the browser navigates to', async () => {
    const env = await publishedEnv();
    const response = await worker.fetch(
      publicRequest('acme.vibld-preview.dev', '/releases/v1.2', {
        accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
      }),
      env,
    );
    assert.equal(response.status, 200);
    assert.equal(await response.text(), '<h1>Home</h1>');
  });

  it("answers a missing .html page with the site's 404 page", async () => {
    const env = newEnv();
    await worker.fetch(
      internalRequest('internal/publish', {
        userId: 'u1',
        projectId: 'p1',
        slug: 'acme',
        files: [
          { path: 'index.html', content: '<h1>Home</h1>' },
          { path: '404.html', content: '<h1>Lost</h1>' },
        ],
      }),
      env,
    );
    const response = await worker.fetch(
      publicRequest('acme.vibld-preview.dev', '/missing.html'),
      env,
    );
    assert.equal(response.status, 404);
    assert.equal(await response.text(), '<h1>Lost</h1>');
  });

  it('404s a missing asset rather than answering it with HTML', async () => {
    // A script or stylesheet answered with the shell is a MIME error in the
    // browser, which hides the real problem: the file is not there.
    const env = await publishedEnv();
    const response = await worker.fetch(
      publicRequest('acme.vibld-preview.dev', '/assets/gone.js'),
      env,
    );
    assert.equal(response.status, 404);
    assert.equal(await response.text(), 'Not found.');
  });

  it('404s an unknown path when the site has no page to fall back to', async () => {
    const env = newEnv();
    await worker.fetch(
      internalRequest('internal/publish', {
        userId: 'u1',
        projectId: 'p1',
        slug: 'acme',
        files: [{ path: 'about.html', content: '<h1>About</h1>' }],
      }),
      env,
    );
    const response = await worker.fetch(
      publicRequest('acme.vibld-preview.dev', '/nope'),
      env,
    );
    assert.equal(response.status, 404);
  });

  it('404s a slug that was never published', async () => {
    const env = await publishedEnv();
    const response = await worker.fetch(
      publicRequest('ghost.vibld-preview.dev', '/'),
      env,
    );
    assert.equal(response.status, 404);
  });

  it('404s a request to the bare publish hostname (no slug label)', async () => {
    const env = await publishedEnv();
    const response = await worker.fetch(
      publicRequest('vibld-preview.dev', '/'),
      env,
    );
    assert.equal(response.status, 404);
  });

  it('404s a request with an extra subdomain level', async () => {
    const env = await publishedEnv();
    const response = await worker.fetch(
      publicRequest('deep.acme.vibld-preview.dev', '/'),
      env,
    );
    assert.equal(response.status, 404);
  });

  it('404s a request to an unrelated hostname', async () => {
    const env = await publishedEnv();
    const response = await worker.fetch(publicRequest('example.com', '/'), env);
    assert.equal(response.status, 404);
  });

  describe('what search engines and link previews read (D194)', () => {
    const SHELL =
      '<!doctype html><html><head><title>Acme &amp; Co</title>' +
      '<meta name="description" content="Bakery"></head>' +
      '<body><div id="root"></div></body></html>';

    async function spaEnv(
      files = [{ path: 'index.html', content: SHELL }],
    ): Promise<Env> {
      const env = newEnv();
      await worker.fetch(
        internalRequest('internal/publish', {
          userId: 'u1',
          projectId: 'p1',
          slug: 'acme',
          files,
        }),
        env,
      );
      return env;
    }

    async function connect(env: Env): Promise<void> {
      await (env.DB as SqliteD1Database)
        .prepare(
          `INSERT INTO custom_domains
             (hostname, project_id, user_id, cloudflare_id, created_at)
           VALUES ('www.acme.com', 'p1', 'u1', 'ch1', '2026-10-10')`,
        )
        .run();
    }

    async function html(env: Env, host: string, path: string) {
      const response = await worker.fetch(
        publicRequest(host, path, { accept: 'text/html' }),
        env,
      );
      return { status: response.status, body: await response.text() };
    }

    it('adds a canonical link and preview tags to a page', async () => {
      const env = await spaEnv();
      const { status, body } = await html(env, 'acme.vibld-preview.dev', '/');
      assert.equal(status, 200);
      assert.match(
        body,
        /<link rel="canonical" href="https:\/\/acme\.vibld-preview\.dev\/">/,
      );
      assert.match(body, /<meta property="og:title" content="Acme &amp; Co">/);
      assert.match(body, /<meta property="og:description" content="Bakery">/);
      assert.match(body, /<meta name="twitter:card" content="summary">/);
      assert.ok(body.indexOf('og:title') < body.indexOf('</head>'));
    });

    it("names a client-side route by its own address, not the shell's", async () => {
      const env = await spaEnv();
      const { status, body } = await html(
        env,
        'acme.vibld-preview.dev',
        '/menu?ref=x',
      );
      assert.equal(status, 200);
      assert.match(body, /href="https:\/\/acme\.vibld-preview\.dev\/menu"/);
    });

    it("leaves a 404 page's head and non-HTML files as they are", async () => {
      const env = await spaEnv([
        { path: 'index.html', content: SHELL },
        { path: '404.html', content: SHELL },
        { path: 'app.js', content: '<head></head>' },
      ]);
      // The badge is on every page of the site (D237), its 404 page too.
      assert.equal(
        (await html(env, 'acme.vibld-preview.dev', '/gone.html')).body,
        injectBadge(SHELL),
      );
      assert.equal(
        (await html(env, 'acme.vibld-preview.dev', '/app.js')).body,
        '<head></head>',
      );
    });

    it('names each page by the address that serves it', async () => {
      const env = await spaEnv([
        { path: 'index.html', content: SHELL },
        { path: 'about.html', content: SHELL },
        { path: 'about/index.html', content: SHELL },
        { path: 'docs/index.html', content: SHELL },
      ]);
      const canonical = async (path: string) =>
        /rel="canonical" href="([^"]*)"/.exec(
          (await html(env, 'acme.vibld-preview.dev', path)).body,
        )?.[1];
      const site = 'https://acme.vibld-preview.dev';
      assert.equal(await canonical('/about'), `${site}/about`);
      assert.equal(await canonical('/about/'), `${site}/about`);
      assert.equal(await canonical('/about.html'), `${site}/about`);
      // A different page that /about does not reach keeps its own name.
      assert.equal(
        await canonical('/about/index.html'),
        `${site}/about/index.html`,
      );
      assert.equal(await canonical('/docs/'), `${site}/docs`);
      assert.equal(await canonical('/docs/index.html'), `${site}/docs`);
      assert.equal(await canonical('/index.html'), `${site}/`);
    });

    it('serves robots.txt and a sitemap the site did not ship', async () => {
      const env = await spaEnv([
        { path: 'index.html', content: SHELL },
        { path: 'about.html', content: SHELL },
        { path: '404.html', content: SHELL },
        { path: 'assets/app.js', content: '' },
      ]);
      const robots = await worker.fetch(
        publicRequest('acme.vibld-preview.dev', '/robots.txt'),
        env,
      );
      assert.equal(robots.status, 200);
      assert.match(robots.headers.get('content-type') ?? '', /^text\/plain/);
      assert.equal(
        await robots.text(),
        'User-agent: *\nAllow: /\n\nSitemap: https://acme.vibld-preview.dev/sitemap.xml\n',
      );
      const sitemap = await worker.fetch(
        publicRequest('acme.vibld-preview.dev', '/sitemap.xml'),
        env,
      );
      assert.equal(sitemap.status, 200);
      const xml = await sitemap.text();
      assert.match(xml, /<loc>https:\/\/acme\.vibld-preview\.dev\/<\/loc>/);
      assert.match(
        xml,
        /<loc>https:\/\/acme\.vibld-preview\.dev\/about<\/loc>/,
      );
      assert.doesNotMatch(xml, /404|app\.js/);
    });

    async function ownerSeo(
      env: Env,
      fields: Record<string, string | number>,
    ): Promise<void> {
      const db = env.DB as SqliteD1Database;
      await db
        .prepare(
          `INSERT INTO projects
             (id, user_id, name, created_at, updated_at, last_opened_at)
           VALUES ('p1', 'u1', 'Acme', 'now', 'now', 'now')`,
        )
        .run();
      for (const [column, value] of Object.entries(fields)) {
        await db
          .prepare(`UPDATE projects SET ${column} = ?1 WHERE id = 'p1'`)
          .bind(value)
          .run();
      }
    }

    it("puts the owner's title and description on the home page and every route, and the image everywhere", async () => {
      const env = await spaEnv([
        { path: 'index.html', content: SHELL },
        { path: 'about.html', content: SHELL },
      ]);
      await ownerSeo(env, {
        seo_title: 'Acme Bakery',
        seo_description: 'Bread daily',
        seo_image: '/og.png',
      });
      const host = 'acme.vibld-preview.dev';
      for (const path of ['/', '/menu']) {
        const { body } = await html(env, host, path);
        assert.match(body, /<title>Acme Bakery<\/title>/);
        assert.doesNotMatch(body, /Acme &amp; Co|content="Bakery"/);
        assert.match(body, /<meta name="description" content="Bread daily">/);
        assert.match(
          body,
          /<meta property="og:image" content="https:\/\/acme\.vibld-preview\.dev\/og\.png">/,
        );
      }
      const about = (await html(env, host, '/about')).body;
      assert.match(about, /<title>Acme &amp; Co<\/title>/);
      assert.match(
        about,
        /og:image" content="https:\/\/acme\.vibld-preview\.dev\/og\.png"/,
      );
    });

    it('keeps a site its owner opted out of search out of it (D202)', async () => {
      const env = await spaEnv();
      await ownerSeo(env, { seo_noindex: 1 });
      const host = 'acme.vibld-preview.dev';
      const page = await worker.fetch(
        publicRequest(host, '/', { accept: 'text/html' }),
        env,
      );
      assert.equal(page.status, 200);
      assert.equal(page.headers.get('x-robots-tag'), 'noindex');
      const robots = await worker.fetch(
        publicRequest(host, '/robots.txt'),
        env,
      );
      assert.equal(robots.headers.get('x-robots-tag'), 'noindex');
      assert.equal(await robots.text(), 'User-agent: *\nAllow: /\n');
      const sitemap = await worker.fetch(
        publicRequest(host, '/sitemap.xml'),
        env,
      );
      assert.equal(sitemap.status, 404);
    });

    it('says nothing about indexing for a site left indexable', async () => {
      const env = await spaEnv();
      await ownerSeo(env, { seo_noindex: 0 });
      const page = await worker.fetch(
        publicRequest('acme.vibld-preview.dev', '/'),
        env,
      );
      assert.equal(page.headers.get('x-robots-tag'), null);
    });

    it('shows "Built with vibld" on every page unless the owner switched it off (D237)', async () => {
      const env = await spaEnv([
        { path: 'index.html', content: SHELL },
        { path: 'about.html', content: SHELL },
        { path: 'app.js', content: '</body>' },
      ]);
      await ownerSeo(env, {});
      const host = 'acme.vibld-preview.dev';
      const badges = (body: string) => body.split(BADGE_HREF).length - 1;
      for (const path of ['/', '/about', '/menu']) {
        const { body } = await html(env, host, path);
        assert.equal(badges(body), 1, path);
        assert.match(body, /Built with vibld<\/a><\/body>/);
      }
      // Not in a script or a style sheet, and not in the page the renderer
      // asks for, whose render gets the badge as it is served.
      assert.equal((await html(env, host, '/app.js')).body, '</body>');
      const forRenderer = await worker.fetch(
        publicRequest(host, '/', {
          accept: 'text/html',
          [RENDER_HEADER]: '1',
        }),
        env,
      );
      assert.equal(badges(await forRenderer.text()), 0);
      // Switched off, it is gone at once, with no publish.
      const db = env.DB as SqliteD1Database;
      await db
        .prepare(`UPDATE projects SET badge_hidden = 1 WHERE id = 'p1'`)
        .run();
      assert.equal(badges((await html(env, host, '/')).body), 0);
    });

    describe('an invite-only site (D196, D295)', () => {
      const host = 'acme.vibld-preview.dev';
      const cookieOf = (response: Response) =>
        (response.headers.get('set-cookie') ?? '').split(';')[0]!;

      it('lets in a visitor with the private link, and drops the key from the address', async () => {
        const env = await spaEnv();
        await ownerSeo(env, {
          site_access: 'link',
          site_link_key: 'k'.repeat(32),
        });
        const shut = await worker.fetch(
          publicRequest(host, '/', { accept: 'text/html' }),
          env,
        );
        assert.equal(shut.status, 403);
        assert.match(await shut.text(), /This site is private/);
        assert.equal(shut.headers.get('cache-control'), 'no-store');
        assert.equal(shut.headers.get('x-robots-tag'), 'noindex');
        const wrong = await worker.fetch(
          publicRequest(host, '/?key=nope', { accept: 'text/html' }),
          env,
        );
        assert.equal(wrong.status, 403);

        const opened = await worker.fetch(
          publicRequest(host, `/menu?key=${'k'.repeat(32)}&day=2`),
          env,
        );
        assert.equal(opened.status, 303);
        assert.equal(opened.headers.get('location'), '/menu?day=2');
        const doubled = await worker.fetch(
          publicRequest(host, `//evil.example/x?key=${'k'.repeat(32)}`),
          env,
        );
        assert.equal(doubled.headers.get('location'), '/evil.example/x');
        const setCookie = opened.headers.get('set-cookie')!;
        assert.match(setCookie, /HttpOnly/);
        assert.match(setCookie, /SameSite=Lax/);
        assert.match(setCookie, /Secure/);

        const page = await worker.fetch(
          publicRequest(host, '/', {
            accept: 'text/html',
            cookie: `other=1; ${cookieOf(opened)}`,
          }),
          env,
        );
        assert.equal(page.status, 200);
        assert.match(await page.text(), /Acme/);
        assert.equal(page.headers.get('cache-control'), 'private, no-store');
        assert.equal(page.headers.get('x-robots-tag'), 'noindex');

        // A new link turns the old one, and every cookie it gave, off.
        await (env.DB as SqliteD1Database)
          .prepare(
            `UPDATE projects SET site_link_key = 'fresh' WHERE id = 'p1'`,
          )
          .run();
        const stale = await worker.fetch(
          publicRequest(host, '/', {
            accept: 'text/html',
            cookie: cookieOf(opened),
          }),
          env,
        );
        assert.equal(stale.status, 403);
      });

      it('asks for the password, and lets in whoever types it', async () => {
        const env = await spaEnv([
          { path: 'index.html', content: SHELL },
          { path: 'app.js', content: 'run()' },
        ]);
        await ownerSeo(env, {
          site_access: 'password',
          site_password_hash: await hashSitePassword('june wedding'),
        });
        const form = await worker.fetch(
          publicRequest(host, '/rsvp?x=1', { accept: 'text/html' }),
          env,
        );
        assert.equal(form.status, 401);
        const body = await form.text();
        assert.match(body, /type="password"/);
        assert.match(body, /name="next" value="\/rsvp\?x=1"/);
        // Nothing of the site, not even a script, without it.
        const script = await worker.fetch(publicRequest(host, '/app.js'), env);
        assert.equal(script.status, 401);
        assert.equal(await script.text(), 'Password required.');
        const robots = await worker.fetch(
          publicRequest(host, '/robots.txt'),
          env,
        );
        assert.equal(robots.status, 401);

        const tryPassword = (password: string, next = '/rsvp?x=1') =>
          worker.fetch(
            new Request(`https://${host}${ACCESS_PATH}`, {
              method: 'POST',
              body: new URLSearchParams({ password, next }),
            }),
            env,
          );
        const wrong = await tryPassword('june');
        assert.equal(wrong.status, 401);
        assert.match(await wrong.text(), /That password is not right/);
        assert.equal(wrong.headers.get('set-cookie'), null);

        const right = await tryPassword('june wedding');
        assert.equal(right.status, 303);
        assert.equal(right.headers.get('location'), '/rsvp?x=1');
        const after = await worker.fetch(
          publicRequest(host, '/app.js', { cookie: cookieOf(right) }),
          env,
        );
        assert.equal(after.status, 200);
        assert.equal(await after.text(), 'run()');

        // Back to this site only, wherever the form says to go.
        for (const next of ['https://evil.example/', '//evil.example/x', 'x']) {
          const sent = await tryPassword('june wedding', next);
          assert.equal(sent.headers.get('location'), '/', next);
        }
        // A path that normalizes to `//host` stays a path on this site.
        const dotted = await tryPassword('june wedding', '/.//evil.example/x');
        assert.equal(dotted.headers.get('location'), '/evil.example/x');
      });

      it('stops a visitor who keeps guessing', async () => {
        const env = await spaEnv();
        await ownerSeo(env, {
          site_access: 'password',
          site_password_hash: await hashSitePassword('june wedding'),
        });
        const keys: string[] = [];
        const limited: Env = {
          ...env,
          SITE_ACCESS_ATTEMPTS: {
            limit: async ({ key }) => {
              keys.push(key);
              return { success: false };
            },
          },
        };
        const response = await worker.fetch(
          new Request(`https://${host}${ACCESS_PATH}`, {
            method: 'POST',
            headers: { 'cf-connecting-ip': '203.0.113.9' },
            body: new URLSearchParams({ password: 'june wedding' }),
          }),
          limited,
        );
        assert.equal(response.status, 429);
        assert.equal(response.headers.get('set-cookie'), null);
        assert.deepEqual(keys, ['site-access:acme:203.0.113.9']);
      });

      it('lets nobody in when the secret is missing', async () => {
        const env = await spaEnv();
        await ownerSeo(env, { site_access: 'password' });
        const response = await worker.fetch(
          new Request(`https://${host}${ACCESS_PATH}`, {
            method: 'POST',
            body: new URLSearchParams({ password: '' }),
          }),
          env,
        );
        assert.equal(response.status, 401);
        assert.equal(
          (
            await worker.fetch(
              publicRequest(host, '/', { accept: 'text/html' }),
              env,
            )
          ).status,
          403,
        );
      });

      it('serves a public site as before', async () => {
        const env = await spaEnv();
        await ownerSeo(env, { site_link_key: 'k' });
        const page = await worker.fetch(
          publicRequest(host, '/', { accept: 'text/html' }),
          env,
        );
        assert.equal(page.status, 200);
        assert.equal(page.headers.get('cache-control'), null);
        const post = await worker.fetch(
          new Request(`https://${host}${ACCESS_PATH}`, { method: 'POST' }),
          env,
        );
        assert.equal(post.headers.get('set-cookie'), null);
      });
    });

    it('tags registry links only when configured and the owner leaves it on (D292, D263)', async () => {
      const env = await spaEnv([{ path: 'index.html', content: SHELL }]);
      await ownerSeo(env, {});
      const host = 'acme.vibld-preview.dev';
      const tagged = async () =>
        (await html(env, host, '/')).body.includes(`id="${DISCLOSURE_ID}"`);
      // Unset: nothing is added.
      assert.equal(await tagged(), false);
      env.VIBLD_AFFILIATE_LINKS = JSON.stringify({
        amazon: { param: 'tag', value: 'vibld-20' },
      });
      assert.equal(await tagged(), true);
      // Switched off by the owner, it is gone at once, with no publish.
      const db = env.DB as SqliteD1Database;
      await db
        .prepare(`UPDATE projects SET affiliate_off = 1 WHERE id = 'p1'`)
        .run();
      assert.equal(await tagged(), false);
    });

    it("keeps the site's own robots.txt and sitemap.xml", async () => {
      const env = await spaEnv([
        { path: 'index.html', content: SHELL },
        { path: 'robots.txt', content: 'User-agent: *\nDisallow: /\n' },
        { path: 'sitemap.xml', content: '<urlset/>' },
      ]);
      assert.equal(
        await (
          await worker.fetch(
            publicRequest('acme.vibld-preview.dev', '/robots.txt'),
            env,
          )
        ).text(),
        'User-agent: *\nDisallow: /\n',
      );
      assert.equal(
        await (
          await worker.fetch(
            publicRequest('acme.vibld-preview.dev', '/sitemap.xml'),
            env,
          )
        ).text(),
        '<urlset/>',
      );
    });

    it('records serving only for the registration the request was served for', async () => {
      const env = await spaEnv();
      await connect(env);
      const store = new PublishStore(env.DB, env.PROJECT_CONTENT);
      // The hostname was reconnected (a new Cloudflare id) after the read.
      const db = env.DB as SqliteD1Database;
      const realPrepare = db.prepare.bind(db);
      let swapped = false;
      db.prepare = ((query: string) => {
        if (!swapped && query.startsWith('UPDATE custom_domains')) {
          swapped = true;
          return {
            bind: (...values: unknown[]) => ({
              run: async () => {
                await realPrepare(
                  `UPDATE custom_domains SET cloudflare_id = 'ch2'`,
                ).run();
                return realPrepare(query)
                  .bind(...values)
                  .run();
              },
            }),
          } as never;
        }
        return realPrepare(query);
      }) as typeof db.prepare;
      assert.equal(await store.slugForHostname('www.acme.com'), 'acme');
      db.prepare = realPrepare;
      const row = await db
        .prepare(`SELECT served_at FROM custom_domains`)
        .first<{ served_at: string | null }>();
      assert.equal(row?.served_at, null);
    });

    it("names the owner's domain as canonical once a request reaches it (D203)", async () => {
      const env = await spaEnv();
      await connect(env);
      // Connected but not yet serving: the domain may still be pending.
      assert.match(
        (await html(env, 'acme.vibld-preview.dev', '/')).body,
        /href="https:\/\/acme\.vibld-preview\.dev\/"/,
      );
      const onDomain = await html(env, 'www.acme.com', '/');
      assert.equal(onDomain.status, 200);
      assert.match(onDomain.body, /href="https:\/\/www\.acme\.com\/"/);
      // Both addresses keep serving; the preview one points at the domain.
      const onPreview = await html(env, 'acme.vibld-preview.dev', '/menu');
      assert.equal(onPreview.status, 200);
      assert.match(onPreview.body, /href="https:\/\/www\.acme\.com\/menu"/);
      assert.match(
        await (
          await worker.fetch(
            publicRequest('acme.vibld-preview.dev', '/robots.txt'),
            env,
          )
        ).text(),
        /Sitemap: https:\/\/www\.acme\.com\/sitemap\.xml/,
      );
    });
  });
});

/**
 * `/internal/unpublish` (ADR-0013): the route that takes a site down.
 *
 * Same trust model as `/internal/publish` -- the shared secret proves the
 * caller is apps/web, and apps/web has already resolved a Clerk principal
 * -- plus the ownership check this Worker is the only one able to make,
 * since the store is what knows whose slug this is.
 */
describe('apps/publish Worker: taking a site down', () => {
  async function published(env: Env): Promise<void> {
    const response = await worker.fetch(
      internalRequest('internal/publish', {
        userId: 'u1',
        projectId: 'p1',
        slug: 'acme',
        files: [{ path: 'index.html', content: '<h1>acme</h1>' }],
      }),
      env,
    );
    assert.equal(response.status, 200);
  }

  it('refuses a caller without the internal secret', async () => {
    const env = newEnv();
    await published(env);

    const response = await worker.fetch(
      internalRequest(
        'internal/unpublish',
        { userId: 'u1', projectId: 'p1' },
        'the-wrong-secret',
      ),
      env,
    );

    assert.equal(response.status, 403);
    // Still serving: a refused takedown must not half-happen.
    const site = await worker.fetch(
      publicRequest('acme.vibld-preview.dev'),
      env,
    );
    assert.equal(site.status, 200);
  });

  it('refuses to take down a project belonging to somebody else', async () => {
    const env = newEnv();
    await published(env);

    const response = await worker.fetch(
      internalRequest('internal/unpublish', {
        userId: 'u2',
        projectId: 'p1',
      }),
      env,
    );

    assert.equal(response.status, 403);
    const site = await worker.fetch(
      publicRequest('acme.vibld-preview.dev'),
      env,
    );
    assert.equal(site.status, 200);
  });

  it('answers 404 for a project that was never published', async () => {
    const env = newEnv();
    const response = await worker.fetch(
      internalRequest('internal/unpublish', {
        userId: 'u1',
        projectId: 'never',
      }),
      env,
    );
    assert.equal(response.status, 404);
  });

  it('takes the site off the web', async () => {
    const env = newEnv();
    await published(env);

    const before = await worker.fetch(
      publicRequest('acme.vibld-preview.dev'),
      env,
    );
    assert.equal(before.status, 200);

    const response = await worker.fetch(
      internalRequest('internal/unpublish', {
        userId: 'u1',
        projectId: 'p1',
      }),
      env,
    );
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { slug: 'acme' });

    const after = await worker.fetch(
      publicRequest('acme.vibld-preview.dev'),
      env,
    );
    assert.equal(after.status, 404, 'the site was still being served');
  });

  it('puts it back under the same name when it is published again', async () => {
    // ADR-0013 calls rollback a first-class, person-taken action. This is
    // the half of it that exists today: down, then up again, under the name
    // the owner never lost.
    const env = newEnv();
    await published(env);
    await worker.fetch(
      internalRequest('internal/unpublish', { userId: 'u1', projectId: 'p1' }),
      env,
    );

    const again = await worker.fetch(
      internalRequest('internal/publish', {
        userId: 'u1',
        projectId: 'p1',
        files: [{ path: 'index.html', content: '<h1>back</h1>' }],
      }),
      env,
    );
    assert.equal(again.status, 200);
    const body = (await again.json()) as Record<string, unknown>;
    assert.equal(typeof body.generation, 'string');
    assert.deepEqual(
      { slug: body.slug, url: body.url },
      { slug: 'acme', url: 'https://acme.vibld-preview.dev/' },
    );
    // The revision it names is the one now serving (D219).
    assert.equal(
      (
        await env.DB.prepare(
          'SELECT generation FROM published_projects WHERE slug = ?1',
        )
          .bind('acme')
          .first<{ generation: string }>()
      )?.generation,
      body.generation,
    );

    const site = await worker.fetch(
      publicRequest('acme.vibld-preview.dev'),
      env,
    );
    assert.equal(site.status, 200);
    assert.equal(await site.text(), '<h1>back</h1>');
  });

  it('keeps the site down when the replacement files cannot be stored', async () => {
    // Clearing the tombstone is what puts a site back, so it must not happen
    // before the content exists. Otherwise a republish whose R2 write fails
    // reports failure and leaves the slug resolving to an empty prefix: the
    // site reads as live and serves nothing, which is the failure `unpublish`
    // orders itself to avoid, pointed the other way.
    const env = newEnv();
    await published(env);
    await worker.fetch(
      internalRequest('internal/unpublish', { userId: 'u1', projectId: 'p1' }),
      env,
    );

    const bucket = env.PROJECT_CONTENT as InMemoryR2Bucket;
    bucket.put = async () => {
      throw new Error('R2 is having a day');
    };

    await assert.rejects(() =>
      worker.fetch(
        internalRequest('internal/publish', {
          userId: 'u1',
          projectId: 'p1',
          files: [{ path: 'index.html', content: '<h1>back</h1>' }],
        }),
        env,
      ),
    );

    // The public answer is 404 either way, because the content is gone --
    // which is exactly why asserting on it would prove nothing. What differs
    // is the row: clearing the mark before the write lands leaves the slug
    // resolving to a project with an empty prefix, so the site reads as live
    // and serves nothing, and the owner's builder is told it is up.
    const store = new PublishStore(env.DB, env.PROJECT_CONTENT);
    assert.equal(
      await store.resolveSlug('acme'),
      undefined,
      'a failed republish marked the site live with nothing to serve',
    );
    assert.deepEqual(await store.slugForProject('p1'), {
      slug: 'acme',
      userId: 'u1',
      live: false,
      state: 'down',
    });

    const site = await worker.fetch(
      publicRequest('acme.vibld-preview.dev'),
      env,
    );
    assert.equal(site.status, 404, 'a failed republish put the site back up');
  });

  it('refuses GET, so a link cannot take a site down', async () => {
    const env = newEnv();
    await published(env);

    const response = await worker.fetch(
      new Request('https://internal.example/internal/unpublish', {
        headers: { Authorization: `Bearer ${SECRET}` },
      }),
      env,
    );

    assert.equal(response.status, 404);
    const site = await worker.fetch(
      publicRequest('acme.vibld-preview.dev'),
      env,
    );
    assert.equal(site.status, 200);
  });
});

/**
 * `/internal/hold` and `/internal/release` (internal issue 172): an operator taking
 * somebody else's site off the web.
 *
 * No ownership check, which is the point of the route rather than a gap in
 * it: apps/web has already established the caller is a platform admin, and
 * that is a stricter thing than owning the site.
 */
describe('apps/publish Worker: holding somebody else"s site', () => {
  async function published(
    env: Env,
    slug = 'acme',
    userId = 'u1',
    projectId = 'p1',
  ) {
    const response = await worker.fetch(
      internalRequest('internal/publish', {
        userId,
        projectId,
        slug,
        files: [{ path: 'index.html', content: `<h1>${slug}</h1>` }],
      }),
      env,
    );
    assert.equal(response.status, 200);
  }

  const held = (env: Env, body: unknown) =>
    worker.fetch(internalRequest('internal/hold', body), env);

  it('refuses a caller without the internal secret', async () => {
    const env = newEnv();
    await published(env);

    const response = await worker.fetch(
      internalRequest(
        'internal/hold',
        { slug: 'acme', by: 'admin@vibld.com', reason: 'phishing' },
        'the-wrong-secret',
      ),
      env,
    );

    assert.equal(response.status, 403);
    const site = await worker.fetch(
      publicRequest('acme.vibld-preview.dev'),
      env,
    );
    assert.equal(site.status, 200, 'a refused hold half-happened');
  });

  it('requires a reason, so a hold can be reviewed later', async () => {
    const env = newEnv();
    await published(env);

    const blank = await held(env, {
      slug: 'acme',
      by: 'admin@vibld.com',
      reason: '   ',
    });
    assert.equal(blank.status, 400);

    const missing = await held(env, { slug: 'acme', by: 'admin@vibld.com' });
    assert.equal(missing.status, 400);

    const site = await worker.fetch(
      publicRequest('acme.vibld-preview.dev'),
      env,
    );
    assert.equal(site.status, 200);
  });

  it('answers 404 for a slug nothing published', async () => {
    const env = newEnv();
    const response = await held(env, {
      slug: 'never',
      by: 'admin@vibld.com',
      reason: 'phishing',
    });
    assert.equal(response.status, 404);
  });

  it('takes the site off the web', async () => {
    const env = newEnv();
    await published(env);

    const response = await held(env, {
      slug: 'acme',
      by: 'admin@vibld.com',
      reason: 'phishing report 41',
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { slug: 'acme', state: 'held' });

    const site = await worker.fetch(
      publicRequest('acme.vibld-preview.dev'),
      env,
    );
    assert.equal(site.status, 404);
  });

  it('refuses the owner"s republish while it is held', async () => {
    // The whole reason a hold is its own column. Publishing again is what
    // clears an owner"s own takedown; an operator hold it also cleared would
    // be no hold at all.
    const env = newEnv();
    await published(env);
    await held(env, {
      slug: 'acme',
      by: 'admin@vibld.com',
      reason: 'phishing report 41',
    });

    const again = await worker.fetch(
      internalRequest('internal/publish', {
        userId: 'u1',
        projectId: 'p1',
        files: [{ path: 'index.html', content: '<h1>back</h1>' }],
      }),
      env,
    );

    assert.equal(again.status, 409);
    assert.match(
      ((await again.json()) as { error: string }).error,
      /taken down by the operator/,
      'the one refusal that is an operator did not say so',
    );
    const site = await worker.fetch(
      publicRequest('acme.vibld-preview.dev'),
      env,
    );
    assert.equal(site.status, 404, 'a republish lifted an operator hold');
  });

  it('does not blame an operator for a refusal no operator caused', async () => {
    // `promote` refuses for four reasons and only one of them is a hold: the
    // owner's own takedown holds a claim while it removes the bytes, and the
    // revision can be collected or being collected. Reporting all four as an
    // operator takedown told an owner racing their own unpublish that
    // somebody had taken their site down for cause, and told them it could
    // not be republished when publishing again is exactly what works.
    const env = newEnv();
    await published(env);

    // The interleaving, made to happen rather than waited for: the owner's
    // takedown lands while this publish is still writing its files.
    const bucket = env.PROJECT_CONTENT as InMemoryR2Bucket;
    const realPut = bucket.put.bind(bucket);
    let raced = false;
    bucket.put = async (key: string, content: string) => {
      const written = await realPut(key, content);
      if (!raced) {
        raced = true;
        await worker.fetch(
          internalRequest('internal/unpublish', {
            userId: 'u1',
            projectId: 'p1',
          }),
          env,
        );
      }
      return written;
    };

    const again = await worker.fetch(
      internalRequest('internal/publish', {
        userId: 'u1',
        projectId: 'p1',
        files: [{ path: 'index.html', content: '<h1>back</h1>' }],
      }),
      env,
    );

    assert.equal(again.status, 409);
    const { error } = (await again.json()) as { error: string };
    assert.doesNotMatch(
      error,
      /operator/,
      'the owner was told an operator had taken their own site down',
    );
    assert.match(error, /Try publishing again/);
  });

  it('still names the operator when the hold lands mid-publish', async () => {
    // The other side of the same branch. The up-front refusal catches a
    // republish of an already-held site; this one catches the hold that
    // arrives while the files are being written, which is the race the
    // generation prefix exists for. It is a real operator takedown, so it
    // has to say so rather than fall back to the generic conflict.
    const env = newEnv();
    await published(env);

    const bucket = env.PROJECT_CONTENT as InMemoryR2Bucket;
    const realPut = bucket.put.bind(bucket);
    let raced = false;
    bucket.put = async (key: string, content: string) => {
      const written = await realPut(key, content);
      if (!raced) {
        raced = true;
        await held(env, {
          slug: 'acme',
          by: 'admin@vibld.com',
          reason: 'phishing report 42',
        });
      }
      return written;
    };

    const again = await worker.fetch(
      internalRequest('internal/publish', {
        userId: 'u1',
        projectId: 'p1',
        files: [{ path: 'index.html', content: '<h1>back</h1>' }],
      }),
      env,
    );

    assert.equal(again.status, 409);
    assert.match(
      ((await again.json()) as { error: string }).error,
      /taken down by the operator/,
      'a hold that landed mid-publish was reported as an ordinary conflict',
    );
  });

  it("refuses the owner's takedown while it is held", async () => {
    // The owner's takedown deletes the objects, which is right when it is
    // their decision. Under a hold it would erase the bytes the hold exists
    // to keep: an owner who disliked being held could destroy what an
    // operator is holding for review, and a wrong hold could no longer be
    // simply lifted.
    //
    // So the proof is not the 409. It is that the content is still there
    // afterwards, which is what releasing shows.
    const env = newEnv();
    await published(env);
    await held(env, {
      slug: 'acme',
      by: 'admin@vibld.com',
      reason: 'phishing report 41',
    });

    const down = await worker.fetch(
      internalRequest('internal/unpublish', { userId: 'u1', projectId: 'p1' }),
      env,
    );
    assert.equal(down.status, 409);

    await worker.fetch(
      internalRequest('internal/release', {
        slug: 'acme',
        by: 'admin@vibld.com',
      }),
      env,
    );
    const site = await worker.fetch(
      publicRequest('acme.vibld-preview.dev'),
      env,
    );
    assert.equal(site.status, 200, 'the owner emptied a held site');
    assert.equal(await site.text(), '<h1>acme</h1>');
  });

  it('refuses to release a site that is not held', async () => {
    const env = newEnv();
    await published(env);
    const response = await worker.fetch(
      internalRequest('internal/release', {
        slug: 'acme',
        by: 'admin@vibld.com',
      }),
      env,
    );
    assert.equal(response.status, 409);
  });

  it('serves again once the hold is lifted', async () => {
    const env = newEnv();
    await published(env);
    await held(env, {
      slug: 'acme',
      by: 'admin@vibld.com',
      reason: 'wrong report',
    });

    const release = await worker.fetch(
      internalRequest('internal/release', {
        slug: 'acme',
        by: 'admin@vibld.com',
      }),
      env,
    );
    assert.equal(release.status, 200);
    assert.deepEqual(await release.json(), { slug: 'acme', state: 'live' });

    const site = await worker.fetch(
      publicRequest('acme.vibld-preview.dev'),
      env,
    );
    assert.equal(site.status, 200);
    assert.equal(await site.text(), '<h1>acme</h1>');
  });

  it('does not republish a released site its owner had taken down', async () => {
    const env = newEnv();
    await published(env);
    await worker.fetch(
      internalRequest('internal/unpublish', { userId: 'u1', projectId: 'p1' }),
      env,
    );
    await held(env, {
      slug: 'acme',
      by: 'admin@vibld.com',
      reason: 'wrong report',
    });

    const release = await worker.fetch(
      internalRequest('internal/release', {
        slug: 'acme',
        by: 'admin@vibld.com',
      }),
      env,
    );
    assert.deepEqual(await release.json(), { slug: 'acme', state: 'down' });

    const site = await worker.fetch(
      publicRequest('acme.vibld-preview.dev'),
      env,
    );
    assert.equal(site.status, 404);
  });

  it('refuses GET, so a link cannot hold or release a site', async () => {
    const env = newEnv();
    await published(env);
    for (const path of ['internal/hold', 'internal/release']) {
      const response = await worker.fetch(
        new Request(`https://internal.example/${path}`, {
          headers: { Authorization: `Bearer ${SECRET}` },
        }),
        env,
      );
      assert.equal(response.status, 404, path);
    }
    const site = await worker.fetch(
      publicRequest('acme.vibld-preview.dev'),
      env,
    );
    assert.equal(site.status, 200);
  });
});

/**
 * `/internal/move` (D238): an owner gives a site's address to another of
 * their projects. The address goes with its name and nothing else: both
 * sites involved are taken down, and the receiving project's next publish
 * puts it up there.
 */
describe('apps/publish Worker: moving an address', () => {
  async function publish(
    env: Env,
    projectId: string,
    slug: string,
    content: string,
    userId = 'u1',
  ): Promise<void> {
    const response = await worker.fetch(
      internalRequest('internal/publish', {
        userId,
        projectId,
        slug,
        files: [{ path: 'index.html', content }],
      }),
      env,
    );
    assert.equal(response.status, 200, await response.clone().text());
  }

  async function move(
    env: Env,
    body: Record<string, unknown>,
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    const response = await worker.fetch(
      internalRequest('internal/move', body),
      env,
    );
    return {
      status: response.status,
      body: (await response.json()) as Record<string, unknown>,
    };
  }

  async function served(env: Env, slug: string): Promise<number> {
    return (
      await worker.fetch(publicRequest(`${slug}.vibld-preview.dev`, '/'), env)
    ).status;
  }

  it('takes both addresses down in the move itself, before any files are cleared', async () => {
    const env = newEnv();
    await publish(env, 'old', 'northlight', '<h1>Old</h1>');
    await publish(env, 'new', 'northlight-app', '<h1>New</h1>');
    const store = new PublishStore(env.DB, env.PROJECT_CONTENT);
    // The store alone, as if the takedowns after it had failed.
    const moved = await store.moveSlug('northlight', 'u1', 'new');
    assert.equal(moved.moved, true);
    assert.equal(await served(env, 'northlight'), 404);
    assert.equal(await served(env, 'northlight-app'), 404);
  });

  it('keeps a site published after the swap but before the files are cleared (D240)', async () => {
    const env = newEnv();
    await publish(env, 'old', 'northlight', '<h1>Old</h1>');
    await publish(env, 'new', 'northlight-app', '<h1>New</h1>');
    const store = new PublishStore(env.DB, env.PROJECT_CONTENT);
    const before = await store.revisions('northlight');
    const moved = await store.moveSlug('northlight', 'u1', 'new');
    assert.ok(moved.moved);
    // Both projects publish in the gap between the move's batch and its
    // cleanup, each to the address it now has.
    await publish(env, 'new', 'northlight', '<h1>Moved</h1>');
    await publish(env, 'old', 'northlight-app', '<h1>Handed back</h1>');
    await store.clearMoved('northlight', moved.clearUpTo);
    await store.clearMoved('northlight-app', moved.clearUpTo);

    const page = await worker.fetch(
      publicRequest('northlight.vibld-preview.dev', '/'),
      env,
    );
    assert.equal(await page.text(), '<h1>Moved</h1>');
    const back = await worker.fetch(
      publicRequest('northlight-app.vibld-preview.dev', '/'),
      env,
    );
    assert.equal(await back.text(), '<h1>Handed back</h1>');
    // The old project's revisions are gone; only the new publish is left.
    const after = await store.revisions('northlight');
    assert.equal(after.length, 1);
    assert.ok(!before.includes(after[0]!));
    assert.equal((await store.revisions('northlight-app')).length, 1);
  });

  it('leaves the files of an address held after the move for the operator (D240)', async () => {
    const env = newEnv();
    await publish(env, 'old', 'northlight', '<h1>Old</h1>');
    const store = new PublishStore(env.DB, env.PROJECT_CONTENT);
    const moved = await store.moveSlug('northlight', 'u1', 'new');
    assert.ok(moved.moved);
    await store.hold('northlight', 'admin@example.com', 'report');
    await store.clearMoved('northlight', moved.clearUpTo);
    assert.equal((await store.revisions('northlight')).length, 1);
  });

  it('refuses a publish of the old project that was writing while its address moved', async () => {
    const env = newEnv();
    await publish(env, 'old', 'northlight', '<h1>Old</h1>');
    const store = new PublishStore(env.DB, env.PROJECT_CONTENT);
    const stale = randomUUID();
    await store.putFiles('northlight', stale, [
      { path: 'index.html', content: '<h1>Stale</h1>' },
    ]);
    const moved = await move(env, {
      userId: 'u1',
      projectId: 'new',
      slug: 'northlight',
    });
    assert.equal(moved.status, 200);
    assert.equal(
      await store.promote('northlight', stale, new Date(), 'old'),
      false,
    );
    assert.equal(await served(env, 'northlight'), 404);
  });

  it('gives the address to the other project, takes it down, and serves the new project once it publishes', async () => {
    const env = newEnv();
    await publish(env, 'old', 'northlight', '<h1>Old</h1>');
    const moved = await move(env, {
      userId: 'u1',
      projectId: 'new',
      slug: 'northlight',
    });
    assert.equal(moved.status, 200);
    assert.equal(moved.body.fromProjectId, 'old');
    assert.equal(moved.body.displaced, undefined);
    assert.equal(await served(env, 'northlight'), 404);
    const store = new PublishStore(env.DB, env.PROJECT_CONTENT);
    assert.equal((await store.slugForProject('new'))?.slug, 'northlight');
    assert.equal(await store.slugForProject('old'), undefined);
    // The old project's bytes are gone from the address.
    assert.deepEqual(await store.revisions('northlight'), []);

    await publish(env, 'new', 'northlight', '<h1>New</h1>');
    const page = await worker.fetch(
      publicRequest('northlight.vibld-preview.dev', '/'),
      env,
    );
    assert.equal(await page.text(), '<h1>New</h1>');
  });

  it("hands the receiving project's own address to the other project, taken down", async () => {
    const env = newEnv();
    await publish(env, 'old', 'northlight', '<h1>Old</h1>');
    await publish(env, 'new', 'northlight-app', '<h1>New</h1>');
    const moved = await move(env, {
      userId: 'u1',
      projectId: 'new',
      slug: 'northlight',
    });
    assert.equal(moved.status, 200);
    assert.equal(moved.body.displaced, 'northlight-app');
    const store = new PublishStore(env.DB, env.PROJECT_CONTENT);
    assert.equal((await store.slugForProject('new'))?.slug, 'northlight');
    const old = await store.slugForProject('old');
    assert.equal(old?.slug, 'northlight-app');
    assert.equal(old?.state, 'down');
    assert.equal(await served(env, 'northlight'), 404);
    assert.equal(await served(env, 'northlight-app'), 404);
  });

  it("refuses another account's address, a held one, and its own", async () => {
    const env = newEnv();
    await publish(env, 'theirs', 'acme', '<h1>A</h1>', 'u2');
    assert.equal(
      (await move(env, { userId: 'u1', projectId: 'mine', slug: 'acme' }))
        .status,
      403,
    );
    assert.equal(
      (await move(env, { userId: 'u2', projectId: 'theirs', slug: 'acme' }))
        .status,
      409,
    );
    assert.equal(
      (await move(env, { userId: 'u1', projectId: 'mine', slug: 'nobody' }))
        .status,
      404,
    );
    const store = new PublishStore(env.DB, env.PROJECT_CONTENT);
    await store.hold('acme', 'admin@example.com', 'report');
    assert.equal(
      (await move(env, { userId: 'u2', projectId: 'other', slug: 'acme' }))
        .status,
      409,
    );
    assert.equal((await store.slugForProject('theirs'))?.slug, 'acme');
    assert.equal(await served(env, 'acme'), 404);
  });

  it("leaves both projects as they were when the receiving project's address is held", async () => {
    const env = newEnv();
    await publish(env, 'old', 'northlight', '<h1>Old</h1>');
    await publish(env, 'new', 'northlight-app', '<h1>New</h1>');
    const store = new PublishStore(env.DB, env.PROJECT_CONTENT);
    await store.hold('northlight-app', 'admin@example.com', 'report');
    const moved = await move(env, {
      userId: 'u1',
      projectId: 'new',
      slug: 'northlight',
    });
    assert.equal(moved.status, 409);
    assert.equal((await store.slugForProject('old'))?.slug, 'northlight');
    assert.equal((await store.slugForProject('new'))?.slug, 'northlight-app');
    assert.equal(await served(env, 'northlight'), 200);
  });
});
