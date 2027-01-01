import { Link, data, useLoaderData } from 'react-router';

import { PageHead } from '../components/SiteChrome';
import { builderUrlFor } from '../builder-link';
import { NICHES, nicheFor } from '../niches';
import { SITE, metaFor } from '../site';
import { TemplateCardView, type TemplateCard } from './templates';

/**
 * The slug is the last segment: routes.ts declares one path per niche. The
 * loader is also asked for `/for/<slug>.data`, whose suffix is not part of
 * the slug.
 */
function slugOf(pathname: string): string {
  return (
    pathname
      .replace(/\/+$/, '')
      .replace(/\.data$/, '')
      .split('/')
      .pop() ?? ''
  );
}

export function meta({ location }: { location: { pathname: string } }) {
  return metaFor(`/for/${slugOf(location.pathname)}`);
}

export function links() {
  return [{ rel: 'stylesheet', href: '/fonts/templates/faces.css' }];
}

/** The niche's designs as the gallery draws them, read at build time. */
export async function loader({ request }: { request: Request }) {
  const niche = nicheFor(slugOf(new URL(request.url).pathname));
  if (!niche) throw data('Not found', { status: 404 });
  const { templateCatalog } = await import('../template-cards.server');
  const { cards } = await templateCatalog();
  const byId = new Map(cards.map((card) => [card.id, card]));
  // The page's own start button (D318): the builder opens with the design's
  // brief in the composer, as "Start from this template" does (D106).
  let startUrl: string | null = null;
  if (niche.start) {
    const { designBrief } = await import('@vibld/ai/design-templates');
    const brief = designBrief(niche.start);
    if (!brief) throw new Error(`${niche.slug} starts from ${niche.start}`);
    startUrl = `${SITE.appUrl}/#${new URLSearchParams({
      template: niche.start,
      brief,
    }).toString()}`;
  }
  return {
    slug: niche.slug,
    startUrl,
    cards: niche.templates
      .map((id) => byId.get(id))
      .filter((card): card is TemplateCard => !!card),
  };
}

/**
 * One kind of organization or person (D285): what to ask for, the designs
 * the catalog has for it, what comes back and what to know first.
 */
export default function Niche() {
  const { slug, cards, startUrl } = useLoaderData<typeof loader>();
  const niche = nicheFor(slug);
  if (!niche) throw data('Not found', { status: 404 });
  const others = NICHES.filter(
    (other) => other.slug !== niche.slug && other.kind === niche.kind,
  );

  return (
    <>
      <PageHead eyebrow={niche.label} title={niche.title} lead={niche.lead}>
        {startUrl ? (
          <p className="lb-after__cta">
            <a className="button" href={startUrl}>
              Start yours
            </a>
            <span className="lb-note">
              Opens the builder with this design, ready to describe your event.
            </span>
          </p>
        ) : null}
      </PageHead>
      <section
        className="lb-section lb-section--tight"
        aria-labelledby="designs-title"
      >
        <div className="lb-wrap">
          <h2 className="lb-h2" id="designs-title">
            {cards.length === 1
              ? 'A design to start from'
              : 'Designs to start from'}
          </h2>
          <p className="lb-lede">
            Written for this kind of site, each with its own palette, typefaces
            and a build prompt. Open one to start a project from it, or describe
            yours and vibld picks.
          </p>
          <ul className="lb-tpls lb-tpls--rich">
            {cards.map((card) => (
              <TemplateCardView key={card.id} card={card} />
            ))}
          </ul>
          <p className="lb-more-link">
            <Link className="lb-link" to={niche.gallery}>
              More in the template gallery
            </Link>
            {niche.also?.map((also) => (
              <span key={also.href}>
                {' · '}
                <Link className="lb-link" to={also.href}>
                  {also.label}
                </Link>
              </span>
            ))}
          </p>
        </div>
      </section>

      <section className="lb-section" aria-label={niche.label}>
        <div className="lb-wrap lb-uc">
          <div className="lb-uc__main">
            <h2>What you might ask for</h2>
            <p>Pick one to open it in the builder, then change the details.</p>
            <ul className="lb-asks">
              {niche.asks.map((ask) => (
                <li key={ask}>
                  <a href={builderUrlFor(ask)}>{ask}</a>
                </li>
              ))}
            </ul>

            <h2>What vibld produces</h2>
            <ul className="lb-ticks">
              {niche.produces.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>

            <h2>Worth knowing first</h2>
            <ul className="lb-ticks lb-ticks--note">
              {niche.limits.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>

            {niche.guide ? (
              <>
                <h2>Free guide: {niche.guide.title}</h2>
                <p>
                  {niche.guide.summary}{' '}
                  <a
                    className="lb-link"
                    href={`${SITE.appUrl}${niche.guide.path}`}
                  >
                    Read the playbook
                  </a>
                </p>
              </>
            ) : null}

            <p className="lb-uc__next">
              Then the same flow: a staged checkpoint to read, a private
              preview, and export, a pull request or a publish.{' '}
              <Link className="lb-link" to="/how-it-works">
                How it works
              </Link>
            </p>
          </div>
        </div>
      </section>

      <section className="lb-section" aria-labelledby="more-title">
        <div className="lb-wrap">
          <h2 className="lb-h2" id="more-title">
            Also built for
          </h2>
          <ul className="lb-chiplinks">
            {others.map((other) => (
              <li key={other.slug}>
                <Link to={`/for/${other.slug}`}>{other.label}</Link>
              </li>
            ))}
          </ul>
          <p className="lb-after__cta">
            <a className="button" href={SITE.signUpUrl}>
              Sign up
            </a>
            <a className="lb-link" href={SITE.appUrl}>
              Sign in
            </a>
          </p>
        </div>
      </section>
    </>
  );
}
