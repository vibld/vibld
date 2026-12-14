import {
  MAX_RENDER_ENTRIES,
  MAX_RENDER_ENTRY_CHARS,
  RENDER_VIEWS,
} from '@vibld/ai';
import type { PlanImage, RenderReport, RenderView } from '@vibld/ai';
import type { ProjectFile } from '@vibld/core';
import { withinDeadline } from '@vibld/core';

import {
  NETWORK_IDLE_TIMEOUT_MS,
  NAVIGATION_TIMEOUT_MS,
} from './screenshot.ts';

/**
 * The rendered check (docs/decisions.md, D266): the page a build produced,
 * loaded in Cloudflare Browser Rendering at a desktop and a phone width,
 * measured, and photographed for the visual review.
 *
 * The build service hands back the built site (`dist/`) as text files, and
 * nothing serves it anywhere a browser can reach, so the browser is given
 * an origin that does not exist and every request to it is answered from
 * those files (request interception). Requests anywhere else, Google Fonts
 * and stock photos among them, go out as they would for a visitor.
 *
 * What is not judged: the build's binary assets, which the build service
 * leaves out (`skipped`), and the person's own media under `/media/`, which
 * is served beside the published site rather than from its build. Requests
 * for either are answered empty and never reported.
 *
 * Bounded as `screenshot.ts` is, because the browser's time is billed: a
 * fixed time to load, a capped wait for the network, a fixed settle for
 * entrance animations, one overall deadline, and the browser closed
 * whatever happens. Any failure of the browser itself is not the project's
 * and comes back as `undefined`, so the build is judged as it was before.
 */

/** The origin the built site is served under, inside the browser only. */
export const RENDER_ORIGIN = 'https://site.vibld-render.invalid';
/** How long entrance animations get to finish before the page is measured. */
export const RENDER_SETTLE_MS = 1_500;
/** The whole render, both widths, launch to close. */
export const RENDER_DEADLINE_MS = 60_000;

/** How long closing the browser may take; it is bounded like everything else. */
export const RENDER_CLOSE_TIMEOUT_MS = 5_000;
/** JPEG quality of the review screenshots: legible, and small to send. */
export const RENDER_JPEG_QUALITY = 70;

export interface InterceptedRequest {
  url(): string;
  respond(response: {
    status: number;
    contentType?: string;
    body?: string;
  }): Promise<void>;
  continue(): Promise<void>;
}

export interface RenderPage {
  setViewport(viewport: { width: number; height: number }): Promise<unknown>;
  setRequestInterception(enabled: boolean): Promise<void>;
  on(event: 'request', handler: (request: InterceptedRequest) => void): void;
  on(
    event: 'console',
    handler: (message: { type(): string; text(): string }) => void,
  ): void;
  on(event: 'pageerror', handler: (error: Error) => void): void;
  goto(
    url: string,
    options: { waitUntil: 'load'; timeout: number },
  ): Promise<unknown>;
  waitForNetworkIdle(options: {
    idleTime: number;
    timeout: number;
  }): Promise<unknown>;
  /** A script rather than a function, so nothing the bundler adds to a function body reaches the page. */
  evaluate<T>(script: string): Promise<T>;
  screenshot(options: {
    type: 'jpeg';
    quality: number;
    encoding?: 'binary';
  }): Promise<Uint8Array>;
  close(): Promise<void>;
}

export interface RenderBrowser {
  newPage(): Promise<RenderPage>;
  close(): Promise<void>;
}

export interface RenderedBuild {
  report: RenderReport;
  shots: PlanImage[];
}

const CONTENT_TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8',
  svg: 'image/svg+xml',
  txt: 'text/plain; charset=utf-8',
  xml: 'application/xml; charset=utf-8',
  webmanifest: 'application/manifest+json',
};

function contentTypeOf(path: string): string {
  const extension = /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase() ?? '';
  return CONTENT_TYPES[extension] ?? 'application/octet-stream';
}

function clip(text: string): string {
  return text.length > MAX_RENDER_ENTRY_CHARS
    ? `${text.slice(0, MAX_RENDER_ENTRY_CHARS - 1)}…`
    : text;
}

function pushCapped(list: string[], entry: string): void {
  if (list.length < MAX_RENDER_ENTRIES && !list.includes(entry)) {
    list.push(clip(entry));
  }
}

/** How a request for the built site is answered, from its files. */
export function answerFor(
  files: ReadonlyMap<string, string>,
  skipped: ReadonlySet<string>,
  pathname: string,
):
  | { kind: 'file'; path: string; body: string }
  | { kind: 'ignored' }
  | { kind: 'missing' } {
  let path: string;
  try {
    path = decodeURIComponent(pathname).replace(/^\/+/, '');
  } catch {
    return { kind: 'missing' };
  }
  if (path === '') path = 'index.html';
  if (path.startsWith('media/')) return { kind: 'ignored' };
  // The browser asks for one whether or not the page names it.
  if (path === 'favicon.ico') return { kind: 'ignored' };
  if (skipped.has(path)) return { kind: 'ignored' };
  const exact = files.get(path) ?? files.get(`${path}/index.html`);
  if (exact !== undefined) {
    return {
      kind: 'file',
      path: files.has(path) ? path : `${path}/index.html`,
      body: exact,
    };
  }
  // A client-side route: the app's own index answers it, as on the
  // published site. A missing file with an extension is missing.
  if (!/\.[a-z0-9]+$/i.test(path)) {
    const index = files.get('index.html');
    if (index !== undefined) {
      return { kind: 'file', path: 'index.html', body: index };
    }
  }
  return { kind: 'missing' };
}

/** What the page is asked once it has settled, as one script. */
const MEASURE_SCRIPT = `(() => {
  const viewport = document.documentElement.clientWidth;
  const overflowing = [];
  for (const element of document.querySelectorAll('body *')) {
    if (overflowing.length >= ${MAX_RENDER_ENTRIES}) break;
    const box = element.getBoundingClientRect();
    if (box.width === 0 || box.right <= viewport + 1) continue;
    const style = getComputedStyle(element);
    if (style.position === 'fixed') continue;
    let clipped = false;
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      const overflow = getComputedStyle(parent).overflowX;
      if (overflow === 'hidden' || overflow === 'clip') { clipped = true; break; }
    }
    if (clipped) continue;
    const name = element.tagName.toLowerCase();
    const id = element.id ? '#' + element.id : '';
    const cls = typeof element.className === 'string' && element.className.trim()
      ? '.' + element.className.trim().split(/\\s+/)[0]
      : '';
    overflowing.push(name + id + cls);
  }
  // Text a visitor can see: innerText already leaves out display: none and
  // visibility: hidden, but not an element faded to opacity 0, which is how
  // an entrance animation that never ran leaves its content.
  const shown = new Map();
  const opaque = (element) => {
    if (!element || element === document.documentElement) return true;
    if (shown.has(element)) return shown.get(element);
    const style = getComputedStyle(element);
    const answer = style.display !== 'none' && Number(style.opacity) > 0.05 &&
      opaque(element.parentElement);
    shown.set(element, answer);
    return answer;
  };
  let visibleText = 0;
  if (document.body) {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(), seen = 0; node && seen < 5000; node = walker.nextNode(), seen++) {
      const text = (node.textContent || '').trim();
      const parent = node.parentElement;
      if (!text || !parent || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(parent.tagName)) continue;
      if (getComputedStyle(parent).visibility !== 'visible') continue;
      // Below the first screen, a fade-in waits for a scroll that never
      // comes here: that text counts, as innerText would count it.
      if (parent.getBoundingClientRect().top < window.innerHeight && !opaque(parent)) continue;
      visibleText += text.length;
    }
  }
  const h1 = document.querySelector('h1');
  return {
    horizontalOverflow: document.documentElement.scrollWidth > viewport + 1,
    overflowing,
    brokenImages: [...document.images]
      .filter((image) => image.complete && image.naturalWidth === 0 && image.currentSrc)
      .map((image) => image.currentSrc),
    brokenVideos: [...document.querySelectorAll('video')]
      .filter((video) => video.error)
      .map((video) => video.currentSrc || video.src),
    fontsLoaded: [...new Set([...document.fonts]
      .filter((font) => font.status === 'loaded')
      .map((font) => font.family.replace(/["']/g, '')))],
    h1Font: h1 ? getComputedStyle(h1).fontFamily : undefined,
    visibleText,
  };
})()`;

interface Measured {
  horizontalOverflow: boolean;
  overflowing: string[];
  brokenImages: string[];
  brokenVideos: string[];
  fontsLoaded: string[];
  h1Font?: string;
  visibleText: number;
}

function ignoredUrl(url: string, skipped: ReadonlySet<string>): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.origin !== RENDER_ORIGIN) return false;
    // Ignored exactly as `answerFor` ignores the request: the media folder,
    // and the binaries the build service left out, which are not broken on
    // the published site and which no repair could fix.
    return answerFor(new Map(), skipped, parsed.pathname).kind === 'ignored';
  } catch {
    return false;
  }
}

async function renderView(
  browser: RenderBrowser,
  files: ReadonlyMap<string, string>,
  skipped: ReadonlySet<string>,
  view: (typeof RENDER_VIEWS)[number],
  wait: (ms: number) => Promise<void>,
): Promise<{ view: RenderView; shot: PlanImage }> {
  const page = await browser.newPage();
  const errors: string[] = [];
  const failedRequests: string[] = [];
  try {
    await page.setViewport({ width: view.width, height: view.height });
    await page.setRequestInterception(true);
    page.on('request', (request) => {
      let url: URL;
      try {
        url = new URL(request.url());
      } catch {
        void request.continue().catch(() => undefined);
        return;
      }
      if (url.origin !== RENDER_ORIGIN) {
        void request.continue().catch(() => undefined);
        return;
      }
      const answer = answerFor(files, skipped, url.pathname);
      if (answer.kind === 'file') {
        void request
          .respond({
            status: 200,
            contentType: contentTypeOf(answer.path),
            body: answer.body,
          })
          .catch(() => undefined);
        return;
      }
      if (answer.kind === 'missing') pushCapped(failedRequests, url.pathname);
      void request.respond({ status: 404, body: '' }).catch(() => undefined);
    });
    page.on('console', (message) => {
      if (message.type() !== 'error') return;
      const text = message.text();
      // A 404 the request handler already reported, or one for media it
      // deliberately leaves out, is not a second finding.
      if (/Failed to load resource/i.test(text)) return;
      pushCapped(errors, text);
    });
    page.on('pageerror', (error) => {
      pushCapped(errors, error.message);
    });

    await page.goto(`${RENDER_ORIGIN}/`, {
      waitUntil: 'load',
      timeout: NAVIGATION_TIMEOUT_MS,
    });
    await page
      .waitForNetworkIdle({ idleTime: 500, timeout: NETWORK_IDLE_TIMEOUT_MS })
      .catch(() => undefined);
    await wait(RENDER_SETTLE_MS);

    const measured = await page.evaluate<Measured>(MEASURE_SCRIPT);
    const image = await page.screenshot({
      type: 'jpeg',
      quality: RENDER_JPEG_QUALITY,
    });
    const keep = (urls: unknown): string[] =>
      Array.isArray(urls)
        ? urls
            .filter((url): url is string => typeof url === 'string')
            .filter((url) => !ignoredUrl(url, skipped))
            .slice(0, MAX_RENDER_ENTRIES)
            .map(clip)
        : [];
    return {
      view: {
        name: view.name,
        errors,
        failedRequests,
        horizontalOverflow: measured.horizontalOverflow === true,
        overflowing: keep(measured.overflowing),
        brokenImages: keep(measured.brokenImages),
        brokenVideos: keep(measured.brokenVideos),
        fontsLoaded: Array.isArray(measured.fontsLoaded)
          ? measured.fontsLoaded
              .filter((family): family is string => typeof family === 'string')
              .slice(0, 12)
          : [],
        ...(typeof measured.h1Font === 'string'
          ? { h1Font: clip(measured.h1Font) }
          : {}),
        visibleText: Number(measured.visibleText) || 0,
      },
      shot: { mediaType: 'image/jpeg', data: toBase64(image) },
    };
  } finally {
    await page.close().catch(() => undefined);
  }
}

/**
 * The built site, rendered at both widths. `undefined` when the browser
 * could not be had or gave up: that says nothing about the project.
 */
export async function renderBuild(
  launch: () => Promise<RenderBrowser>,
  dist: readonly ProjectFile[],
  skipped: readonly string[],
  options: { wait?: (ms: number) => Promise<void> } = {},
): Promise<RenderedBuild | undefined> {
  const files = new Map(dist.map((file) => [file.path, file.content]));
  if (!files.has('index.html')) return undefined;
  const skippedPaths = new Set(skipped);
  const wait =
    options.wait ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  let browser: RenderBrowser | undefined;
  // Set once the deadline has passed, so a launch that answers late closes
  // the browser it got instead of leaving it for Browser Rendering to bill
  // until it idles out.
  let gaveUp = false;
  const close = (opened: RenderBrowser) =>
    withinDeadline(opened.close(), RENDER_CLOSE_TIMEOUT_MS).catch(
      () => undefined,
    );
  try {
    return await withinDeadline(
      (async () => {
        const opened = await launch();
        if (gaveUp) {
          await close(opened);
          throw new Error('the render had already given up');
        }
        browser = opened;
        const views: RenderView[] = [];
        const shots: PlanImage[] = [];
        for (const view of RENDER_VIEWS) {
          const rendered = await renderView(
            opened,
            files,
            skippedPaths,
            view,
            wait,
          );
          views.push(rendered.view);
          shots.push(rendered.shot);
        }
        return { report: { views }, shots };
      })(),
      RENDER_DEADLINE_MS,
    );
  } catch (error) {
    console.error('could not render the build', error);
    return undefined;
  } finally {
    gaveUp = true;
    if (browser) await close(browser);
  }
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}
