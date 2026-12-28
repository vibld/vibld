import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_PROJECT_NAME,
  MAX_SLUG_CHARS,
  slugAsTyped,
  slugFrom,
  slugProblem,
  suggestedSlug,
} from '@vibld/core';
import type { ProjectFile, ProjectSnapshot } from '@vibld/core';
import {
  publishProject,
  unpublishProject,
  waitForPublish,
} from '../generation/publish-client.ts';
import { createStatusGate } from '../github/panel-view.ts';
import { CustomDomain } from './CustomDomain.tsx';
import { PublishHistory } from './PublishHistory.tsx';
import type { SitePublish } from '../generation/publish-client.ts';
import type { ProjectSite } from '../projects/projects-client.ts';

/**
 * A decision that has been raised and not yet taken.
 *
 * Both verbs go through one of these, because both are the same kind of act:
 * they change what a stranger can see, and neither should happen on a single
 * press (ADR-0013). A publish carries the files it named, so that taking the
 * decision does exactly what the sentence said; a takedown needs nothing but
 * the name, because what comes down is whatever is up.
 */
type Decision =
  | {
      act: 'publish';
      slug: string;
      revision: string;
      /**
       * The work the sentence on screen is about.
       *
       * Held here rather than read from the snapshot when the second press
       * arrives. The effect below withdraws a confirmation whose checkpoint
       * has moved on, but it runs after the commit that moved it, and
       * carrying the work closes that window without a second rule to keep
       * in step with the first: there is no reading of "current" left to go
       * stale.
       *
       * Null for a rollback (D219): the server reads the checkpoint back
       * from the project's history, so nothing of the code is sent.
       */
      files: ProjectFile[] | null;
      /** When the checkpoint being put back first went out, for a rollback. */
      rollbackOf?: string;
      /** Whether this name already has something live under it. */
      replacing: boolean;
      publishedSlug?: string;
      /**
       * Raised while the site was taken down. Every way out of the decision
       * short of a publish that lands goes back to taken down, so a cancel
       * or a failure never relabels a site that is off the web as live.
       */
      takenDown?: boolean;
    }
  | { act: 'takedown'; slug: string };

type PublishState =
  /**
   * `publishedSlug` is the name a previous checkpoint went out under, kept
   * across a new one so the button stays "Republish" and stops asking for a
   * slug that is already chosen.
   */
  | { phase: 'idle'; publishedSlug?: string }
  | { phase: 'confirming'; decision: Decision }
  /**
   * `publishedSlug` here is the same fact carried through the wait: what a
   * publish that already landed went out under, so a request abandoned
   * mid-flight can be put back where it started rather than leaving behind a
   * name we never saw go out.
   */
  | { phase: 'publishing'; publishedSlug?: string }
  /**
   * A publish whose answer did not say whether it worked (D239): the reply
   * was lost, or another build held the lock. The history is being read
   * until the site serves this checkpoint. `publishedSlug` as in
   * `publishing`, for the same reason: it may still land.
   */
  | { phase: 'checking'; why: 'lost' | 'busy'; publishedSlug?: string }
  | { phase: 'removing'; slug: string }
  | { phase: 'published'; slug: string; url: string; skipped: string[] }
  /** Off the web, and the name still ours. Publishing again puts it back. */
  | { phase: 'taken-down'; slug: string }
  /**
   * An operator has taken this site down (internal issue 172). Publishing again would be
   * refused, and so would the owner's own takedown, so neither is offered:
   * the site is off the web, and only an operator can change that.
   */
  | { phase: 'held'; slug: string }
  /**
   * Something went wrong, and the site is wherever it already was.
   *
   * `publishedSlug` is carried through on purpose. Dropping it hid the
   * "Take it down" button behind a failure, and a revoked owner cannot get
   * it back: the POST that would re-establish the name is gated and a fresh
   * page load has no slug lookup, so a transient error or a rate limit was
   * enough to leave somebody's site live with no control that reaches it.
   */
  | {
      phase: 'failed';
      error: string;
      publishedSlug?: string;
      /** The name is ours, and nothing is up under it (see `Decision`). */
      takenDown?: boolean;
    };

/**
 * Put the project on the web, and take it off again (ADR-0010,
 * docs/decisions.md L40, ADR-0013).
 *
 * Offered alongside `ExportButton`, for the same reason and under the same
 * condition: an accepted checkpoint only -- staged files have not been
 * validated yet.
 *
 * Two presses for either verb. The first raises a sentence naming what
 * changes; the second is the act. That is the whole of the difference
 * between these buttons and every other one in the builder: these are the
 * only ones whose result a stranger can see. A generic "are you sure" would
 * not earn the extra press -- naming what becomes public, or stops being
 * public, does.
 *
 * A slug is required on first publish (it becomes
 * `<slug>.vibld-preview.dev`) and reused on every later one.
 *
 * **One site per project** (docs/decisions.md, "Resolved 2026-09-28").
 * `projectId` names whose site this is, on every publish and takedown, so
 * publishing one project can never replace another's. `site` is that
 * project's site as the project was opened with it, which is how a fresh
 * page load knows the slug already chosen and whether there is anything up
 * to take down; before projects carried it, a returning visitor had to
 * re-enter the slug and could not take down what they had not published
 * from that page. The caller mounts one of these per project (a `key`), so
 * nothing one project's button learned is shown against another.
 *
 * Without a project (a deployment that builds in the browser and has no
 * server projects) neither is passed, and the Worker reads the request as
 * it always did.
 */
/** What a publish decision carries over into its wait or its failure. */
function nameFields(decision: Extract<Decision, { act: 'publish' }>): {
  publishedSlug?: string;
  takenDown?: boolean;
} {
  if (decision.publishedSlug === undefined) return {};
  return decision.takenDown
    ? { publishedSlug: decision.publishedSlug, takenDown: true }
    : { publishedSlug: decision.publishedSlug };
}

/** Where a decision that was not carried out leaves the button. */
function restingFrom(decision: Decision): PublishState {
  if (decision.act === 'takedown') {
    return { phase: 'idle', publishedSlug: decision.slug };
  }
  if (decision.publishedSlug === undefined) return { phase: 'idle' };
  return decision.takenDown
    ? { phase: 'taken-down', slug: decision.publishedSlug }
    : { phase: 'idle', publishedSlug: decision.publishedSlug };
}

export function PublishButton({
  snapshot,
  projectId = null,
  projectName = null,
  site = null,
  onPublished,
}: {
  snapshot: ProjectSnapshot;
  projectId?: string | null;
  /** What the project is called, to suggest a web address from (D328). */
  projectName?: string | null;
  site?: ProjectSite | null;
  /** The site's address after each publish here, for the menu around it. */
  onPublished?: (url: string) => void;
}) {
  const [state, setState] = useState<PublishState>(() => initialState(site));
  const publishedUrl = state.phase === 'published' ? state.url : null;
  /** Where the site is, kept past the publish that said so. */
  const [siteUrl, setSiteUrl] = useState(site?.url ?? null);
  useEffect(() => {
    if (publishedUrl) {
      setSiteUrl(publishedUrl);
      onPublished?.(publishedUrl);
    }
    // Once per address: a parent that passes a new function each render
    // must not be told again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [publishedUrl]);
  // Null until somebody types: the address suggested from the project's name
  // follows the name until then.
  const [typedSlug, setTypedSlug] = useState<string | null>(null);
  const slugInput =
    typedSlug ??
    (projectName && projectName !== DEFAULT_PROJECT_NAME
      ? suggestedSlug(projectName)
      : '');
  const publishes = useRef(createStatusGate());
  /** Moves on after each publish here, so an open history shows it. */
  const [published, setPublished] = useState(0);

  // Gone from the page, nobody is waiting: a history still being read for a
  // lost publish (D239) stops at its next turn.
  useEffect(() => {
    const gate = publishes.current;
    return () => gate.supersede();
  }, []);

  const knownSlug =
    state.phase === 'published' ||
    state.phase === 'taken-down' ||
    state.phase === 'held'
      ? state.slug
      : state.phase === 'idle' || state.phase === 'failed'
        ? state.publishedSlug
        : undefined;
  /** Whether there is something up that could be taken down. */
  const live =
    knownSlug !== undefined &&
    state.phase !== 'taken-down' &&
    state.phase !== 'held' &&
    !(state.phase === 'failed' && state.takenDown === true);

  // What is live is the checkpoint that was published, and a later one has
  // not been. Leaving "Live at ..." up beside a project that has moved on
  // reads as though the new work is already on the web, which is the same
  // thing the push button was fixed for on internal PR 123: the address is still
  // serving, but it is serving the previous checkpoint.
  //
  // The slug is deliberately not forgotten with it. It is the name of the
  // site rather than a fact about this checkpoint, and asking for it again
  // after every accepted change would be asking somebody to retype what
  // they already told us.
  //
  // Clearing alone is not enough, for the reason the push button found on
  // internal PR 123: a publish still in flight lands afterwards and draws the previous
  // checkpoint's address beside the new one, which is the sentence this is
  // here to stop. The gate is `createStatusGate`, the same latest-wins
  // primitive rather than a second copy of the rule, and the abandoned wait
  // is put back to idle so the button does not stay disabled on a result
  // nobody is going to show.
  useEffect(() => {
    publishes.current.supersede();
    setState((previous) => {
      if (previous.phase === 'published') {
        return { phase: 'idle', publishedSlug: previous.slug };
      }
      // Not back to taken down, even when the publish was raised from there:
      // nothing cancels the request, so it may still land and put the site
      // up. Keeping the name with "Take it down" beside it is the side that
      // never leaves a live site without a control that reaches it.
      if (previous.phase === 'publishing' || previous.phase === 'checking') {
        return { phase: 'idle', publishedSlug: previous.publishedSlug };
      }
      if (previous.phase === 'removing') {
        return { phase: 'idle', publishedSlug: previous.slug };
      }
      // An open confirmation names a checkpoint by revision. Once that is no
      // longer the checkpoint in hand, the sentence on screen is about work
      // that is not the work that would go out, so the decision is withdrawn
      // rather than carried over to something nobody was shown. A takedown
      // goes with it: it was raised beside a sentence that is now gone.
      if (previous.phase === 'confirming') {
        return restingFrom(previous.decision);
      }
      // `taken-down` deliberately survives. A new checkpoint does not put a
      // site back on the web, and saying so is the point of that state.
      return previous;
    });
  }, [snapshot.revision]);

  /** Fields a publish decision passes on when it was raised over a name. */
  function heldName(): { publishedSlug?: string; takenDown?: boolean } {
    if (knownSlug === undefined) return {};
    return state.phase === 'taken-down'
      ? { publishedSlug: knownSlug, takenDown: true }
      : { publishedSlug: knownSlug };
  }

  /** First press: raise the decision. Nothing has left the browser yet. */
  function askToPublish() {
    const slug = knownSlug ?? slugFrom(slugInput);
    // Checked here by the server's own rule, before anything is built.
    const problem = knownSlug === undefined ? slugProblem(slug) : null;
    if (problem) {
      setState({ phase: 'failed', error: problem });
      return;
    }
    setState({
      phase: 'confirming',
      decision: {
        act: 'publish',
        slug,
        revision: snapshot.revision,
        files: snapshot.files,
        replacing: live,
        ...heldName(),
      },
    });
  }

  /** First press of a rollback (D219): an earlier publish, put back. */
  function askToRollBack(entry: SitePublish) {
    const slug = knownSlug ?? entry.slug;
    setState({
      phase: 'confirming',
      decision: {
        act: 'publish',
        slug,
        revision: entry.revision,
        files: null,
        rollbackOf: entry.publishedAt,
        replacing: live,
        ...heldName(),
      },
    });
  }

  function askToTakeDown(slug: string) {
    setState({ phase: 'confirming', decision: { act: 'takedown', slug } });
  }

  /**
   * Second press: the act.
   *
   * It carries out the confirmation it is answering, not whatever the
   * component happens to be holding now. That is the point of the two
   * presses: what changes is what the sentence named, and there is no moment
   * in between where the answer could apply to something else.
   */
  async function take(decision: Decision) {
    const current = publishes.current.begin();
    if (decision.act === 'takedown') {
      setState({ phase: 'removing', slug: decision.slug });
      try {
        const result = await unpublishProject(undefined, undefined, projectId);
        if (!current()) return;
        setState(
          result.ok
            ? { phase: 'taken-down', slug: result.slug }
            : {
                phase: 'failed',
                error: result.error,
                publishedSlug: decision.slug,
              },
        );
      } catch (error) {
        if (!current()) return;
        setState({
          phase: 'failed',
          error:
            error instanceof Error
              ? error.message
              : 'The project could not be taken down.',
          publishedSlug: decision.slug,
        });
      }
      return;
    }

    setState(
      decision.publishedSlug === undefined
        ? { phase: 'publishing' }
        : { phase: 'publishing', publishedSlug: decision.publishedSlug },
    );
    // When the request left, so a publish found in the history afterwards
    // can be told from an earlier one (D239).
    const since = Date.now();
    try {
      const result = await publishProject(
        decision.files,
        decision.slug,
        undefined,
        undefined,
        projectId,
        // Which checkpoint went out, for the history (D219). Only with a
        // project, which is the only place that history is kept.
        projectId ? decision.revision : null,
      );
      if (!current()) return;
      if (!result.ok && result.unsure && projectId) {
        await confirmLanded(
          projectId,
          decision,
          result.unsure,
          result.error,
          since,
          current,
        );
        return;
      }
      if (result.ok) setPublished((count) => count + 1);
      setState(
        result.ok
          ? {
              phase: 'published',
              slug: result.slug,
              url: result.url,
              skipped: result.skipped,
            }
          : { phase: 'failed', error: result.error, ...nameFields(decision) },
      );
    } catch (error) {
      if (!current()) return;
      const message =
        error instanceof Error
          ? error.message
          : 'The project could not be published.';
      // No answer at all: the connection dropped, and the Worker may well
      // have carried on and put the site up (D239).
      if (projectId) {
        await confirmLanded(
          projectId,
          decision,
          'lost',
          message,
          since,
          current,
        );
        return;
      }
      setState({ phase: 'failed', error: message, ...nameFields(decision) });
    }
  }

  /**
   * After an answer that did not say whether the publish worked (D239):
   * read the history until the site serves the checkpoint, and only then
   * call it live; call it failed only once the Worker's own bound on a
   * publish has passed without it.
   */
  async function confirmLanded(
    project: string,
    decision: Extract<Decision, { act: 'publish' }>,
    why: 'lost' | 'busy',
    error: string,
    since: number,
    current: () => boolean,
  ) {
    setState(
      decision.publishedSlug === undefined
        ? { phase: 'checking', why }
        : { phase: 'checking', why, publishedSlug: decision.publishedSlug },
    );
    const landed = await waitForPublish(project, decision.revision, since, {
      current,
    });
    if (!current()) return;
    if (landed) {
      setPublished((count) => count + 1);
      setState({
        phase: 'published',
        slug: landed.slug,
        url: landed.url,
        skipped: [],
      });
      return;
    }
    setState({
      phase: 'failed',
      error:
        why === 'busy'
          ? error
          : 'The connection dropped during the publish, and it has not gone live. Try again.',
      ...nameFields(decision),
    });
  }

  if (state.phase === 'confirming') {
    const { decision } = state;
    const withdraw = () => setState(restingFrom(decision));
    return (
      <div
        className="publish-button publish-confirm"
        role="group"
        aria-label="Confirm publishing"
      >
        <p className="pane-note">
          {decision.act === 'takedown' ? (
            <>
              Take <strong>{decision.slug}</strong> off the web. The address
              stops working. The name stays yours, and publishing again puts it
              back.
            </>
          ) : decision.rollbackOf !== undefined ? (
            <>
              Put checkpoint <code>{decision.revision}</code>, first published{' '}
              {new Date(decision.rollbackOf).toLocaleString()}, back at{' '}
              <strong>{decision.slug}</strong>
              {decision.replacing ? ', replacing what is live now' : ''}. Your
              current work stays as it is. Anyone with the address can read it.
            </>
          ) : (
            <>
              {decision.replacing ? 'Replace what is live at ' : 'Publish '}
              <strong>{decision.slug}</strong> with checkpoint{' '}
              <code>{decision.revision}</code>. Anyone with the address can read
              it.
            </>
          )}
        </p>
        <button
          type="button"
          className="chip chip--on"
          onClick={() => void take(decision)}
        >
          {decision.act === 'takedown'
            ? `Take down ${decision.slug}`
            : decision.rollbackOf !== undefined
              ? `Put back ${decision.revision}`
              : `${decision.replacing ? 'Replace' : 'Publish'} ${decision.slug}`}
        </button>
        <button type="button" className="chip" onClick={withdraw}>
          Cancel
        </button>
      </div>
    );
  }

  const busy =
    state.phase === 'publishing' ||
    state.phase === 'checking' ||
    state.phase === 'removing';

  if (state.phase === 'held') {
    return (
      <div className="publish-button">
        <p className="pane-note pane-note--error" role="status">
          <strong>{state.slug}</strong> has been taken down by the operator and
          cannot be published again until that is lifted. Write to the abuse
          address if you think this is a mistake.
        </p>
      </div>
    );
  }

  return (
    <div className="publish-button">
      {!knownSlug ? (
        <label className="publish-button__address">
          Web address
          <input
            type="text"
            className="publish-button__slug"
            placeholder="creek-cleanup"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={MAX_SLUG_CHARS}
            value={slugInput}
            disabled={busy}
            onChange={(event) => setTypedSlug(slugAsTyped(event.target.value))}
          />
        </label>
      ) : null}
      <button
        type="button"
        className="chip"
        onClick={askToPublish}
        disabled={busy}
      >
        {state.phase === 'publishing' || state.phase === 'checking'
          ? 'Publishing…'
          : state.phase === 'taken-down'
            ? 'Publish again'
            : knownSlug
              ? 'Republish'
              : 'Publish'}
      </button>
      {live && knownSlug ? (
        <button
          type="button"
          className="chip"
          onClick={() => askToTakeDown(knownSlug)}
          disabled={busy}
        >
          {state.phase === 'removing' ? 'Taking down…' : 'Take it down'}
        </button>
      ) : null}
      {state.phase === 'published' ? (
        <p className="pane-note">
          Live at{' '}
          <a href={state.url} target="_blank" rel="noreferrer">
            {state.url}
          </a>
          {state.skipped.length > 0 ? (
            <>
              {' '}
              (skipped {state.skipped.length === 1 ? 'file' : 'files'} not yet
              supported: {state.skipped.join(', ')})
            </>
          ) : null}
        </p>
      ) : null}
      {/* The address after a reload or a new checkpoint. It says which
          version is up, so it never reads as though new work is live. */}
      {state.phase === 'idle' && live && siteUrl ? (
        <p className="pane-note">
          Your site is at{' '}
          <a href={siteUrl} target="_blank" rel="noreferrer">
            {siteUrl}
          </a>
          . It shows the last version you published.
        </p>
      ) : null}
      {state.phase === 'checking' ? (
        <p className="pane-note" role="status">
          {state.why === 'busy'
            ? 'A build for this project is already running, perhaps an earlier publish. Waiting to see whether this checkpoint goes live.'
            : 'The connection dropped, but the publish may still be running. Waiting to see whether it goes live.'}
        </p>
      ) : null}
      {state.phase === 'taken-down' ? (
        <p className="pane-note">
          <strong>{state.slug}</strong> is off the web. The name is still yours.
        </p>
      ) : null}
      {state.phase === 'failed' ? (
        <p className="pane-note pane-note--error" role="alert">
          {state.error}
        </p>
      ) : null}
      {/* Earlier publishes, to put one back (D219). */}
      {projectId && knownSlug ? (
        <PublishHistory
          projectId={projectId}
          live={live}
          version={published}
          disabled={busy}
          onPick={askToRollBack}
        />
      ) : null}
      {/* The site's own domain (D189), while there is a live site. */}
      {live && projectId ? <CustomDomain projectId={projectId} /> : null}
    </div>
  );
}

/**
 * Where the button starts, from the site the project was opened with: the
 * name to republish under when it is live, "publish again" when its owner
 * took it down, and nothing to offer when an operator did.
 */
function initialState(site: ProjectSite | null): PublishState {
  if (!site) return { phase: 'idle' };
  if (site.state === 'held') return { phase: 'held', slug: site.slug };
  if (site.state === 'down') return { phase: 'taken-down', slug: site.slug };
  return { phase: 'idle', publishedSlug: site.slug };
}
