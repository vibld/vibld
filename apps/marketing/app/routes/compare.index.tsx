import { Link } from 'react-router';

import { PageHead } from '../components/SiteChrome';
import { COMPETITORS } from '../competitors';
import { metaFor } from '../site';

export function meta() {
  return metaFor('/compare');
}

/** The comparison pages (D214), one card per builder. */
export default function CompareIndex() {
  return (
    <>
      <PageHead
        eyebrow="Compare"
        title="vibld and other AI builders"
        lead="The same questions put to each builder: what is free, what the cheapest plan costs, what it builds with, and whether you can take the code and run it somewhere else. Every answer links to the public page it comes from."
      />
      <section
        className="lb-section lb-section--tight"
        aria-label="Comparisons"
      >
        <div className="lb-wrap">
          <ul className="lb-real">
            {COMPETITORS.map((competitor) => (
              <li key={competitor.slug} className="lb-card">
                <h2 className="lb-compare__card-h">
                  vibld and {competitor.name}
                </h2>
                <p>{competitor.summary}</p>
                <p className="lb-real__meta">Checked {competitor.checked}</p>
                <p>
                  <Link className="lb-link" to={`/compare/${competitor.slug}`}>
                    See the comparison
                  </Link>
                </p>
              </li>
            ))}
          </ul>
          <p className="lb-note">
            Facts only: no scores and no verdicts. A fact a builder does not
            state publicly is marked “Not stated” rather than guessed.
          </p>
        </div>
      </section>
    </>
  );
}
