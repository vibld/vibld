import { AccessGate } from './components/AccessGate.tsx';
import { AdminSettings } from './components/AdminSettings.tsx';
import { AdminAccountList } from './components/AdminAccountList.tsx';
import { AdminOverview } from './components/AdminOverview.tsx';
import { AdminUserPage } from './components/AdminUserPage.tsx';
import { MockupChooser } from './components/MockupChooser.tsx';
import {
  ADMIN_PATH,
  adminUserIdFromPath,
  isAdminAccountsPath,
  isAdminOverviewPath,
  isAdminArea,
  isAdminPath,
} from './admin/route.ts';
import { useRef, useState } from 'react';
import { withPicks } from '@vibld/core';
import { MAX_PROMPT_CHARS } from '@vibld/ai/limits';
import type { LocatedPick } from '@vibld/core';
import { navigate, usePathname } from './admin/use-pathname.ts';
import { useFocusOnChange } from './admin/use-focus-on-change.ts';
import { Mark, WORDMARK } from './components/Mark.tsx';
import { Conversation } from './components/Conversation.tsx';
import { SettingsMenu } from './components/SettingsMenu.tsx';
import { AccountDeletion } from './components/AccountDeletion.tsx';
import { BillingStatusWidget } from './components/BillingStatus.tsx';
import { SignupCreditBanner } from './components/SignupCreditOffer.tsx';
import { ReferralClaim, ReferralSection } from './components/ReferralPanel.tsx';
import { GitHubPanel } from './components/GitHubPanel.tsx';
import { ShipMenu } from './components/ShipMenu.tsx';
import { shipNote } from './generation/ship-note.ts';
import { describeMode } from './generation/labels.ts';
import { ThemeToggle } from './components/ThemeToggle.tsx';
import { footerNote } from './generation/pane-gaps.ts';
import { saveStyleDna } from './generation/style-dna-store.ts';
import { saveKnowledge } from './generation/knowledge-store.ts';
import { saveModelChoice } from './generation/model-choice-store.ts';
import { PromptPanel } from './components/PromptPanel.tsx';
import { ProjectBar } from './components/ProjectBar.tsx';
import { ProjectsView } from './components/ProjectsView.tsx';
import { Workspace } from './components/Workspace.tsx';
import { useBuilderSession } from './useBuilderSession.ts';
import { isProjectsPath } from './projects/project-route.ts';
import { useProjects } from './projects/use-projects.ts';
import { AuthGate, AuthStatus } from './auth/clerk.tsx';
import { SharedProjectPage } from './components/SharedProjectPage.tsx';
import { PlaybookPage } from './components/PlaybookPage.tsx';
import { PLAYBOOK_PATH } from './playbook/sign-up-sheet-playbook.ts';
import { shareIntentPath, shareTokenFromPath } from './projects/share-route.ts';
import { peekPendingIntent, shareStorage } from './projects/share-client.ts';
import { useEffect } from 'react';
import type { ReactNode } from 'react';

/**
 * `AuthGate` is the outermost piece deliberately: `Builder` -- and the
 * `useBuilderSession` probe it mounts -- must not exist at all while signed
 * out, not just render behind a gate. Splitting it out of `App` is what
 * makes that mount conditional instead of the gate wrapping an
 * already-running session.
 *
 * `AccessGate` sits inside it for the same reason and answers the next
 * question: signed in, but is this account on the invite list. Two gates
 * rather than one, because "not signed in" is something the reader can fix
 * in ten seconds and "not on the list" is not.
 */
/** Claude's "add a custom connector" dialog with vibld's MCP server filled in (D220). */
const ADD_TO_CLAUDE_URL =
  'https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=vibld&connectorUrl=https%3A%2F%2Fapp.vibld.com%2Fmcp';

export function App() {
  // A shared project (`/s/<token>`) is the one page anybody can open, signed
  // in or not, so it is decided before either gate. It carries none of the
  // builder's state and mounts no session.
  const pathname = usePathname();
  const shareToken = shareTokenFromPath(pathname);
  if (shareToken)
    return <SharedProjectPage key={shareToken} token={shareToken} />;
  // The playbook (D326) is decided here for the same reason: signed out it
  // is a preview and a sign-up form, signed in the whole guide.
  if (pathname.replace(/\/$/, '') === PLAYBOOK_PATH) return <PlaybookPage />;
  return (
    <AuthGate>
      <PendingShareIntent>
        <AccessGate>
          <Builder />
        </AccessGate>
      </PendingShareIntent>
    </AuthGate>
  );
}

/**
 * Back to a shared project whose remix, or live preview, was asked for
 * before signing in, when the sign-in ended here rather than on the link (a
 * sign-up that finished on its own page). Before the builder mounts,
 * because the builder opens or makes a project on arrival, and a new
 * account's first project should be the remix it came for rather than an
 * empty one made on the way.
 */
function PendingShareIntent({ children }: { children: ReactNode }) {
  const pending = peekPendingIntent(shareStorage());
  const target = pending
    ? shareIntentPath(pending.token, pending.intent)
    : null;
  useEffect(() => {
    if (target) navigate(target, { replace: true });
  }, [target]);
  return pending ? null : children;
}

function Builder() {
  const { session, state } = useBuilderSession();
  // What was pointed at in the live preview (D188), waiting to go with the
  // next message. Here because the preview and the composer are siblings.
  // Each pick's file and line were found in the revision it was made on,
  // so a pick goes when the project changes, or when its revision is no
  // longer the checkpoint or the build being checked (a restore from
  // History, a build that failed or was canceled). A pick made on a
  // build's code while it was checked stays when that build is accepted.
  const [pending, setPending] = useState<
    { pick: LocatedPick; revision: string | null }[]
  >([]);
  const [picksProject, setPicksProject] = useState(state.projectId);
  const acceptedRevision = state.acceptedSnapshot?.revision ?? null;
  const earlyRevision = state.early?.revision ?? null;
  const revisionsKey = `${acceptedRevision ?? ''}:${earlyRevision ?? ''}`;
  const isCurrent = (revision: string | null) =>
    revision !== null &&
    (revision === acceptedRevision || revision === earlyRevision);
  const [picksRevisions, setPicksRevisions] = useState(revisionsKey);
  if (picksProject !== state.projectId) {
    setPicksProject(state.projectId);
    setPicksRevisions(revisionsKey);
    setPending([]);
  } else if (picksRevisions !== revisionsKey) {
    setPicksRevisions(revisionsKey);
    setPending((current) =>
      current.filter((entry) => isCurrent(entry.revision)),
    );
  }
  const picks = pending.map((entry) => entry.pick);
  const usage = state.budget.used;
  // Which of the two views this is. The session above it stays mounted
  // across the change, which is the whole reason this is a state and not a
  // link to another document: a run takes minutes, and an admin who
  // stepped into settings during one would otherwise come back to an empty
  // shell (internal issue 184).
  const pathname = usePathname();
  // The tools page, or one account's page under it (D73). Both replace the
  // builder the same way.
  const onAdminPage = isAdminArea(pathname);
  const adminUserId = adminUserIdFromPath(pathname);
  // Projects live on the Worker where the deployment generates with a
  // model, and not at all where it runs the in-browser fake: see
  // `use-projects.ts` for why, and for what each address means.
  const projects = useProjects(session, state, pathname);
  const onProjectsPage = projects.mode === 'server' && isProjectsPath(pathname);
  // Either page replaces the builder's two columns, which stay mounted
  // underneath with everything they hold.
  const onPage = onAdminPage || onProjectsPage;
  // The open server project: whose site Ship publishes, and whose
  // repository the GitHub controls are about (D72). Null where there are
  // no server projects, or while one is opening.
  const openProject = projects.mode === 'server' ? projects.current : null;
  // Where focus goes when the view changes under a reader who never left
  // the document. See `useFocusOnChange`.
  const body = useRef<HTMLElement | null>(null);
  useFocusOnChange(pathname, body);

  return (
    <div className="shell">
      {/*
        Here, inside both gates, because a claim needs the account to exist
        and be signed in. The code it claims was kept by main.tsx when the
        page first loaded, before the sign-up form could move the URL on.
      */}
      <ReferralClaim />
      {/*
        The bar carries what somebody looks at while building, and nothing
        else. It used to carry the brand, a sentence describing the
        deployment, a billing readout with three buttons, the whole GitHub
        connection panel and the account button, all competing for the same
        row. All of that except the brand and the account is configuration:
        read once, changed rarely, and now behind the gear.
      */}
      <header className="shell__header">
        <div className="shell__brand">
          <span className="shell__logo">
            <Mark size={22} />
          </span>
          <div>
            <p className="shell__name">{WORDMARK}</p>
            <p className="shell__tagline">Vibe. Build. Ship.</p>
          </div>
        </div>
        {/*
          What is being worked on, not how the product is configured: the
          open project's name and whether it is saved, and the way back to
          the list. Nothing here is configuration, which stays behind the
          gear.
        */}
        <ProjectBar
          projects={projects}
          ship={
            <ShipMenu
              project={openProject}
              snapshot={state.acceptedSnapshot}
              note={shipNote(state)}
            />
          }
        />
        <div className="shell__controls">
          <ThemeToggle />
          <SettingsMenu>
            {(closeSettings) => (
              <>
                <section className="settings__section">
                  <h2 className="settings__heading">Plan and usage</h2>
                  <BillingStatusWidget />
                </section>
                <ReferralSection />
                <section className="settings__section">
                  <h2 className="settings__heading">GitHub</h2>
                  {/*
                Still mounted on every page load, which is why the panel it
                sits in is hidden rather than unmounted when the menu is
                closed: the OAuth callback puts its code in the fragment and
                redirects here, and whatever claims that has to be running.
              */}
                  <GitHubPanel
                    projectId={openProject?.id ?? null}
                    projectName={openProject?.name ?? ''}
                  />
                </section>
                <section className="settings__section">
                  <h2 className="settings__heading">Assistants</h2>
                  {/* D220: Claude's connector dialog with vibld filled in. */}
                  <a
                    className="settings__link"
                    href={ADD_TO_CLAUDE_URL}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Add vibld to Claude
                  </a>
                  <a
                    className="settings__link"
                    href="https://vibld.com/docs/assistants"
                    target="_blank"
                    rel="noreferrer"
                  >
                    ChatGPT, Claude Code and Cursor
                  </a>
                </section>
                {/*
              The only way into the admin page, and it exists only for an
              admin. `isAdmin` is `null` until `/api/config` answers, so
              this is absent during the probe rather than briefly wrong in
              either direction. It is not a permission: `/api/admin/*`
              checks the caller itself (ADR-0006).
            */}
                {state.isAdmin === true ? (
                  <section className="settings__section">
                    <h2 className="settings__heading">Platform admin</h2>
                    <a
                      className="settings__link"
                      href={ADMIN_PATH}
                      onClick={(event) => {
                        if (
                          event.defaultPrevented ||
                          event.metaKey ||
                          event.ctrlKey ||
                          event.shiftKey ||
                          event.altKey ||
                          event.button !== 0
                        ) {
                          return;
                        }
                        event.preventDefault();
                        // Closed as part of the same action. The popover's
                        // outside-click handler deliberately ignores a
                        // mousedown that happened inside the panel, and an
                        // internal navigation changes nothing it watches, so
                        // without this the admin page opened underneath a menu
                        // still standing over it (internal PR 188 review).
                        closeSettings();
                        navigate(ADMIN_PATH);
                      }}
                    >
                      Credit, invites, payments and takedowns
                    </a>
                  </section>
                ) : null}
                {/*
              Last but one, and a button that only opens an explanation:
              the one control in here that cannot be undone after a month
              should not be the first thing under the gear.
            */}
                <section className="settings__section">
                  <h2 className="settings__heading">Account</h2>
                  <AccountDeletion />
                </section>
                <section className="settings__section">
                  <h2 className="settings__heading">This deployment</h2>
                  {/*
                Reports what actually served the last run, and claims nothing
                before there has been one. It used to say the same thing
                across the header on every screen.
              */}
                  <p className="settings__note">
                    {describeMode(state.providerId)}
                  </p>
                </section>
              </>
            )}
          </SettingsMenu>
          <AuthStatus />
        </div>
      </header>

      <main
        className={onPage ? 'shell__body shell__body--page' : 'shell__body'}
        ref={body}
        tabIndex={-1}
      >
        {isAdminPath(pathname) ? (
          <AdminSettings isAdmin={state.isAdmin} />
        ) : null}
        {isAdminOverviewPath(pathname) ? (
          <AdminOverview isAdmin={state.isAdmin} />
        ) : null}
        {isAdminAccountsPath(pathname) ? (
          <AdminAccountList isAdmin={state.isAdmin} />
        ) : null}
        {adminUserId !== null ? (
          <AdminUserPage isAdmin={state.isAdmin} userId={adminUserId} />
        ) : null}
        {onProjectsPage ? <ProjectsView projects={projects} /> : null}
        <section
          className="column column--left"
          aria-label="Conversation"
          hidden={onPage}
        >
          <Conversation state={state} />
          <div className="composer">
            {/*
              First in the composer, because it is what stands between a
              new account and its first run: the welcome credit waits for a
              card (2026-09-27), and the settings menu is not where somebody
              new looks.
            */}
            <SignupCreditBanner />
            {/*
              Above the composer, because it is what the next click is
              about. Every mockup is model output and renders in a fully
              restricted frame -- see `MockupChooser`.
            */}
            <MockupChooser
              mockups={state.mockups}
              onChoose={(mockup) => session.chooseMockup(mockup)}
              onDiscard={() => session.discardMockups()}
              disabled={state.running || state.opening || state.restoring}
            />
            <PromptPanel
              state={state}
              picks={picks}
              onRemovePick={(index) =>
                setPending((current) => current.filter((_, at) => at !== index))
              }
              onSubmit={(prompt, mode, style, referenceUrl) => {
                // Through the conversation: the agent decides whether this
                // is a question to answer or a change to build.
                void session.send(
                  withPicks(prompt, picks, MAX_PROMPT_CHARS),
                  mode,
                  style,
                  referenceUrl,
                );
                setPending([]);
              }}
              onExplore={(prompt, style, referenceUrl) => {
                void session.explore(prompt, style, referenceUrl);
              }}
              // A saved project is not discarded in place: the same
              // button starts a new project and leaves this one in the
              // list. Without projects it still starts over, as before.
              onReset={() =>
                projects.mode === 'server'
                  ? void projects.create()
                  : session.reset()
              }
              resetLabel={
                projects.mode === 'server' ? 'New project' : 'Start over'
              }
              // Sign-up sheets and event pages first (D318).
              organizer
              style={state.style}
              onStyleChange={(style) => session.setStyle(style)}
              galleryStyle={state.galleryStyle}
              onGalleryStyleChange={(id) => session.setGalleryStyle(id)}
              galleryColors={state.galleryColors}
              onGalleryColorsChange={(edits) => session.setGalleryColors(edits)}
              referenceUrl={state.referenceUrl}
              onReferenceUrlChange={(value) => session.setReferenceUrl(value)}
              referenceImages={state.referenceImages}
              onReferenceImagesChange={(list, from) =>
                session.setReferenceImages(list, from)
              }
              onCancel={() => void session.cancel()}
              onCancelExplore={() => session.cancelExplore()}
              onModelChange={(model) => {
                session.setModel(model);
                saveModelChoice(model);
              }}
              knowledge={state.knowledge}
              onKnowledgeChange={(value) => {
                session.setKnowledge(value);
                saveKnowledge(value);
              }}
              styleDna={state.styleDna}
              onStyleDnaChange={(value) => {
                session.setStyleDna(value);
                saveStyleDna(value);
              }}
            />
          </div>
        </section>

        {/*
          Hidden rather than unmounted, both of these. The preview iframe
          and the workspace carry live state -- a sandbox that has loaded,
          a scroll position, a file selection -- and a trip to settings
          should cost none of it. `hidden` is also what tells assistive
          technology the builder is not on screen; `hidden-attribute.test`
          holds the stylesheet to honouring it.
        */}
        <Workspace
          state={state}
          onPick={(pick, revision) => {
            // A page still showing an older revision (a live update not yet
            // in, a change that failed to bundle) points at code no longer
            // being built on, so its picks are not kept.
            if (!isCurrent(revision)) return;
            setPending((current) => [...current, { pick, revision }].slice(-5));
          }}
          hidden={onPage}
          onCheckpointRestored={(projectId, snapshot, kind) =>
            session.adoptCheckpoint(projectId, snapshot, kind)
          }
          // Held the way opening a project holds it: a build sent while a
          // restore is on its way would start from the code being replaced.
          onCheckpointRestoring={() => session.holdForRestore()}
        />
      </main>

      {/*
        Folded away by default. The run count and the token figures are
        reference, not news: worth having, not worth a permanent band across
        the bottom of every screen competing with the work. `details` rather
        than a button and a state, because the browser already knows how to
        do a disclosure and does it accessibly.
      */}
      <footer className="shell__footer">
        <details className="runstats">
          <summary className="runstats__summary">Build details</summary>
          <span className="runstats__figures">
            Builds: {state.runCount} · Model provider:{' '}
            {state.providerId ?? 'not used yet'} · Tokens:{' '}
            {usage.modelInputTokens} read, {usage.modelOutputTokens} written
          </span>
          {/*
            Inside the fold since 2026-09-28: a paragraph of caveats along
            the bottom of every screen was the first thing Chris named as
            clutter, and it is reference in the same way the figures are.
          */}
          <span className="runstats__note">{footerNote()}</span>
        </details>
        {/*
          This used to say that sandbox execution, real providers, Git export
          and deployment were not implemented. All four shipped, and the line
          stayed, so the app spent weeks denying the features somebody was
          using while reading it. Then it was corrected twice and still left
          claiming Problems was wired. It is now assembled from the same list
          the panes state their own gaps from (generation/pane-gaps.ts), so
          there is nothing here to correct separately.
        */}
      </footer>
    </div>
  );
}
