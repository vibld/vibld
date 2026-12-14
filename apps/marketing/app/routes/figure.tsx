import { Link, data, useLoaderData } from 'react-router';

import type { Route } from './+types/figure';
import { PageHead } from '../components/SiteChrome';
import { FIGURE_TEMPLATES } from '../figures';
import { SITE, metaFor } from '../site';

/** routes.ts declares one path per figure, as it does for each design. */
function slugOf(pathname: string): string {
  return (
    pathname
      .replace(/\/+$/, '')
      .replace(/\.data$/, '')
      .split('/')
      .pop() ?? ''
  );
}

export function meta({ location }: Route.MetaArgs) {
  return metaFor(`/templates/${slugOf(location.pathname)}`);
}

export async function loader({ request }: Route.LoaderArgs) {
  const { figurePageHtml } = await import('../figure-pages.server');
  const slug = slugOf(new URL(request.url).pathname);
  const figure = FIGURE_TEMPLATES.find((candidate) => candidate.slug === slug);
  if (!figure) throw data('Not found', { status: 404 });
  return { figure, html: figurePageHtml(slug) };
}

/**
 * A figure template (D246, D247): the figure itself, live, and the brief
 * that asks a build for one like it.
 */
export default function Figure() {
  const { figure, html } = useLoaderData<typeof loader>();
  // "Use this template" fills the builder's composer, as a design's does
  // (D106; apps/web/src/templates/template-brief.ts).
  const startUrl = `${SITE.appUrl}/#${new URLSearchParams({
    template: figure.slug,
    brief: figure.brief,
  }).toString()}`;
  return (
    <>
      <PageHead
        eyebrow="Templates · Interactive figure"
        title={figure.name}
        lead={figure.summary}
      >
        <p className="lb-after__cta">
          <a className="button" href={startUrl}>
            Use this template
          </a>
          <a className="lb-link" href={figure.livePath}>
            Open the figure on its own
          </a>
        </p>
      </PageHead>
      <section className="lb-section lb-section--tight">
        <div className="lb-wrap lb-tpl-detail">
          {/* srcdoc, since this site may not be framed, even by itself
              (packages/security-headers); sandboxed, so the figure runs
              with no access to this page. */}
          <iframe
            className="lb-figure"
            title={`${figure.name}, an interactive figure`}
            srcDoc={html}
            sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
          />
          <p className="lb-tpl__facts">
            Website · Local services. Drawn with{' '}
            <a href="https://april-zhu.com/colorfigures">Colorfigures</a> by
            April Zhu (MIT License).
          </p>

          <h2 id="how">How a build draws one</h2>
          <p>
            Ask for an interactive or isometric illustration, and vibld writes
            the Colorfigures engine into the project. The AI then designs the
            figure for that site, with its real parts and its real steps: a
            press for a print shop, a kettle for a tea room. This kiosk is the
            example it learns from, not a figure it copies.
          </p>

          <h2 id="brief">The brief</h2>
          <p>What "Use this template" puts in the builder, to edit or send.</p>
          <pre className="lb-tpl-prompt">{figure.brief}</pre>

          <p className="lb-after__cta">
            <a className="button" href={startUrl}>
              Use this template
            </a>
            <Link className="lb-link" to="/templates/websites/services">
              More local services designs
            </Link>
          </p>
        </div>
      </section>
    </>
  );
}
