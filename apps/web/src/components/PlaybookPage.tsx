import type { ReactNode } from 'react';
import {
  SignInToContinue,
  SignUpToContinue,
  useSignedIn,
} from '../auth/clerk.tsx';
import { Mark, WORDMARK } from './Mark.tsx';
import { PLAYBOOK, PLAYBOOK_PATH } from '../playbook/sign-up-sheet-playbook.ts';
import { NEW_PROJECT_PATH } from '../projects/project-route.ts';

/** The page's own address with the sign-in form showing in place of sign-up. */
const SIGN_IN_HERE = `${PLAYBOOK_PATH}?sign-in=1`;

/**
 * A new, empty project, which opens on the organizer front door (D318).
 * Not `/`: that reopens the reader's last project when they have one.
 */
const BUILD_URL = NEW_PROJECT_PATH;

function wantsSignIn(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).has('sign-in');
}

/**
 * The volunteer sign-up sheet playbook (D326), read with a free account.
 *
 * Decided before the builder's gates, as a shared project is: signed out,
 * it shows what the playbook covers and the sign-up form in place, and
 * signing up (or in) comes back here with the whole guide. It mounts no
 * builder session, so reading it starts nothing and costs nothing.
 */
export function PlaybookPage() {
  return (
    <PlaybookView
      signedIn={useSignedIn()}
      signUp={(returnTo, signInUrl) => (
        <SignUpToContinue returnTo={returnTo} signInUrl={signInUrl} />
      )}
      signIn={(returnTo, signUpUrl) => (
        <SignInToContinue returnTo={returnTo} signUpUrl={signUpUrl} />
      )}
    />
  );
}

/** The page itself, with sign-in passed in so tests need no Clerk. */
export function PlaybookView({
  signedIn,
  signUp,
  signIn,
}: {
  signedIn: boolean | null;
  signUp: (returnTo: string, signInUrl: string) => ReactNode;
  signIn: (returnTo: string, signUpUrl: string) => ReactNode;
}) {
  return (
    <div className="shared playbook">
      <header className="shell__header shared__header">
        <a className="shell__brand shared__brand" href="/">
          <span className="shell__logo">
            <Mark size={22} />
          </span>
          <p className="shell__name">{WORDMARK}</p>
        </a>
      </header>
      <main className="shared__body playbook__body">
        <article className="playbook__article">
          <p className="playbook__eyebrow">Free guide</p>
          <h1 className="playbook__title">{PLAYBOOK.title}</h1>
          <p className="playbook__lead">{PLAYBOOK.lead}</p>

          {signedIn === null ? (
            <p className="empty" role="status">
              Loading…
            </p>
          ) : signedIn ? (
            <>
              <nav aria-label="Contents" className="playbook__toc">
                <ol>
                  {PLAYBOOK.sections.map((section) => (
                    <li key={section.id}>
                      <a href={`#${section.id}`}>{section.title}</a>
                    </li>
                  ))}
                  <li>
                    <a href="#checklist">The checklist</a>
                  </li>
                </ol>
              </nav>
              {PLAYBOOK.sections.map((section, index) => (
                <section
                  key={section.id}
                  id={section.id}
                  className="playbook__section"
                >
                  <h2>
                    {index + 1}. {section.title}
                  </h2>
                  {section.paragraphs.map((paragraph) => (
                    <p key={paragraph}>{paragraph}</p>
                  ))}
                  {'list' in section && section.list ? (
                    <ul>
                      {section.list.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  ) : null}
                </section>
              ))}
              <section id="checklist" className="playbook__section">
                <h2>The checklist</h2>
                <ul className="playbook__checklist">
                  {PLAYBOOK.checklist.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </section>
              <section className="playbook__cta">
                <h2>Make the sheet with vibld</h2>
                <p>
                  Describe your event in a sentence and vibld builds the page:
                  shifts that close when full, a bring list, and every sign-up
                  in your inbox.
                </p>
                <a className="button button--primary" href={BUILD_URL}>
                  Build your sign-up sheet
                </a>
              </section>
            </>
          ) : (
            <>
              <section
                aria-label="What it covers"
                className="playbook__section"
              >
                <h2>What it covers</h2>
                <ol className="playbook__preview">
                  {PLAYBOOK.sections.map((section) => (
                    <li key={section.id}>
                      <strong>{section.title}.</strong> {section.summary}
                    </li>
                  ))}
                  <li>
                    <strong>The checklist.</strong> {PLAYBOOK.checklist.length}{' '}
                    things to tick off before the day.
                  </li>
                </ol>
              </section>
              <section
                className="shared__signin playbook__signin"
                aria-label="Create a free account"
              >
                <p className="pane-note">
                  Create a free vibld account to read the whole playbook. You
                  come straight back here.
                </p>
                {wantsSignIn()
                  ? signIn(PLAYBOOK_PATH, PLAYBOOK_PATH)
                  : signUp(PLAYBOOK_PATH, SIGN_IN_HERE)}
              </section>
            </>
          )}
        </article>
      </main>
    </div>
  );
}
