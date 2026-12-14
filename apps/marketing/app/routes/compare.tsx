import { Link, data, useLocation } from 'react-router';

import type { Route } from './+types/compare';
import { PageHead } from '../components/SiteChrome';
import { VIBLD } from '../comparisons';
import { COMPETITORS, ROWS, type Cell, competitorFor } from '../competitors';
import { SITE, metaFor } from '../site';

/** The slug is the last segment: routes.ts declares one path per builder. */
function slugOf(pathname: string): string {
  return pathname.replace(/\/+$/, '').split('/').pop() ?? '';
}

export function meta({ location }: Route.MetaArgs) {
  return metaFor(`/compare/${slugOf(location.pathname)}`);
}

function Source({ cell }: { cell: Cell }) {
  const external = /^https?:\/\//.test(cell.source);
  return (
    <a
      className="lb-compare__src"
      href={cell.source}
      {...(external ? { rel: 'noopener noreferrer' } : {})}
    >
      Source
    </a>
  );
}

/**
 * vibld against one other builder, row by row, every cell with the page it
 * comes from (D214). Facts only: no verdict, no score.
 */
export default function Compare() {
  const competitor = competitorFor(slugOf(useLocation().pathname));
  if (!competitor) throw data('Not found', { status: 404 });
  const others = COMPETITORS.filter((other) => other.slug !== competitor.slug);

  return (
    <>
      <PageHead
        eyebrow="Compare"
        title={`vibld and ${competitor.name}`}
        lead={`What each one offers today, row by row, with the public page every fact comes from. ${competitor.summary}`}
      />
      <section
        className="lb-section lb-section--tight"
        aria-label={`vibld and ${competitor.name}, compared`}
      >
        <div className="lb-wrap">
          <div className="lb-compare">
            <table>
              <thead>
                <tr>
                  <th scope="col">
                    <span className="sr-only">Feature</span>
                  </th>
                  <th scope="col">vibld</th>
                  <th scope="col">{competitor.name}</th>
                </tr>
              </thead>
              <tbody>
                {ROWS.map((row) => (
                  <tr key={row.key}>
                    <th scope="row">{row.label}</th>
                    <td data-col="vibld">
                      {VIBLD[row.key].text} <Source cell={VIBLD[row.key]} />
                    </td>
                    <td data-col={competitor.name}>
                      {competitor.cells[row.key].text}{' '}
                      <Source cell={competitor.cells[row.key]} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="lb-note">
            {competitor.name}’s column was read from {competitor.name}’s own
            public pages on {competitor.checked}; each Source link is the page
            for that row. “Not stated” means we did not find it on a public
            page. Prices change: the vendor’s page is the authority. Spotted
            something out of date? Write to{' '}
            <a className="lb-link" href={`mailto:${SITE.emails.hello}`}>
              {SITE.emails.hello}
            </a>
            .
          </p>
        </div>
      </section>

      <section className="lb-section" aria-labelledby="more-title">
        <div className="lb-wrap">
          <h2 className="lb-h2" id="more-title">
            Other comparisons
          </h2>
          <ul className="lb-chiplinks">
            {others.map((other) => (
              <li key={other.slug}>
                <Link to={`/compare/${other.slug}`}>
                  vibld and {other.name}
                </Link>
              </li>
            ))}
          </ul>
          <p className="lb-after__cta">
            <a className="button" href={SITE.signUpUrl}>
              Sign up
            </a>
            <Link className="lb-link" to="/compare">
              All comparisons
            </Link>
          </p>
        </div>
      </section>
    </>
  );
}
