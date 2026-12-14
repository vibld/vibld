import { Link } from 'react-router';

import { PageHead } from '../components/SiteChrome';
import { NICHES } from '../niches';
import { metaFor } from '../site';

const GROUPS = [
  { kind: 'organization', title: 'Organizations and people' },
  { kind: 'celebration', title: 'Celebrations' },
  { kind: 'service', title: 'Local services' },
] as const;

export function meta() {
  return metaFor('/for');
}

/** The organizations and people vibld has designs for, each with a page. */
export default function Niches() {
  return (
    <>
      <PageHead
        eyebrow="Who it is for"
        title="Sites for churches, nonprofits, schools, bands and more"
      />
      {GROUPS.map((group, n) => (
        <section
          key={group.kind}
          className={n === 0 ? 'lb-section lb-section--tight' : 'lb-section'}
          aria-labelledby={`for-${group.kind}`}
        >
          <div className="lb-wrap">
            <h2 className="lb-h2" id={`for-${group.kind}`}>
              {group.title}
            </h2>
            <ul className="lb-real">
              {NICHES.filter((niche) => niche.kind === group.kind).map(
                (niche) => (
                  <li key={niche.slug} className="lb-card">
                    <h3>
                      <Link to={`/for/${niche.slug}`}>{niche.title}</Link>
                    </h3>
                    <p className="lb-use__q">{niche.asks[0]}</p>
                    <p>{niche.lead}</p>
                  </li>
                ),
              )}
            </ul>
          </div>
        </section>
      ))}
      <section className="lb-section" aria-label="More">
        <div className="lb-wrap">
          <p className="lb-more-link">
            <Link className="lb-link" to="/use-cases">
              Use cases
            </Link>
            {' · '}
            <Link className="lb-link" to="/templates">
              Every template
            </Link>
          </p>
        </div>
      </section>
    </>
  );
}
