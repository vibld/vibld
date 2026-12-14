import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { INSPECT_MESSAGE, readPick, readTextEdit } from '@vibld/core';
import type { InspectMode, PreviewPick, PreviewTextEdit } from '@vibld/core';
import type { TextEditOutcome } from './text-edit.ts';

/**
 * The builder's side of Select and Annotate (D188): talks to the inspector
 * script inside the preview frame (`INSPECTOR_SCRIPT` in @vibld/core).
 *
 * `ready` stays false until the page says the script is running, so a
 * preview that does not carry it (a sandbox started before this shipped, a
 * page that failed to load) never shows buttons that would do nothing.
 *
 * Messages are taken only from this frame's own window. What the page
 * sends is the project's code talking, so `readPick` and `readTextEdit`
 * check every field.
 *
 * Edit text (D209) is offered only with `onTextEdit`, which saves an edit
 * and says what became of it. The page is told, so an edit that was not
 * saved goes back to the text it replaced, and what was said is `note`.
 */
export interface PreviewInspector {
  ready: boolean;
  mode: InspectMode | null;
  setMode: (mode: InspectMode | null) => void;
  /** Edit text is offered: there is somewhere to save an edit. */
  canEdit: boolean;
  /** An edit is on its way to being saved. */
  saving: boolean;
  /** What the last edit came to, when there is something to say. */
  note: string | null;
}

export const TEXT_EDIT_SAVING =
  'Still saving the last edit. Try again in a moment.';

/**
 * Where a message to the frame may go: the origin of its `src` for a
 * sandbox, and anywhere for a page with no origin of its own (`srcdoc`),
 * which is the only way to address one.
 */
export function frameTarget(frame: HTMLIFrameElement): string {
  const src = frame.getAttribute('src');
  if (!src) return '*';
  try {
    return new URL(src, window.location.href).origin;
  } catch {
    return '*';
  }
}

export function usePreviewInspector(
  frame: RefObject<HTMLIFrameElement | null>,
  /** Changes whenever a different page is loaded into the frame. */
  pageKey: string | null,
  onPick: ((pick: PreviewPick) => void) | undefined,
  onTextEdit?: (edit: PreviewTextEdit) => Promise<TextEditOutcome>,
): PreviewInspector {
  const [ready, setReady] = useState(false);
  const [mode, setModeState] = useState<InspectMode | null>(null);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // Read through a ref, so a new callback each render does not tear the
  // listener down and forget that the page is ready.
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const editRef = useRef(onTextEdit);
  editRef.current = onTextEdit;
  const savingRef = useRef(false);
  // Edit text stays on across the reload a saved edit brings (D74): the
  // page that comes back is asked into it again once it is ready.
  const keepEditing = useRef(false);
  const enabled = onPick !== undefined || onTextEdit !== undefined;

  const send = useCallback(
    (message: Record<string, unknown>) => {
      const target = frame.current;
      if (!target?.contentWindow) return;
      target.contentWindow.postMessage(
        { source: INSPECT_MESSAGE.toPage, ...message },
        frameTarget(target),
      );
    },
    [frame],
  );

  useEffect(() => {
    setReady(false);
    setModeState(null);
    if (!pageKey || !enabled) return;
    function onMessage(event: MessageEvent) {
      const target = frame.current;
      if (!target || event.source !== target.contentWindow) return;
      const data = event.data as {
        source?: unknown;
        kind?: unknown;
        mode?: unknown;
      } | null;
      if (data?.source !== INSPECT_MESSAGE.fromPage) return;
      if (data.kind === 'ready') {
        setReady(true);
        if (keepEditing.current && editRef.current) {
          setModeState('edit');
          send({ kind: 'mode', mode: 'edit' });
        }
        return;
      }
      if (data.kind === 'mode') {
        if (data.mode !== 'edit') keepEditing.current = false;
        setModeState(
          data.mode === 'select' ||
            data.mode === 'annotate' ||
            data.mode === 'edit'
            ? data.mode
            : null,
        );
        return;
      }
      const edit = readTextEdit(data);
      if (edit) {
        void saveEdit(edit);
        return;
      }
      const pick = readPick(data);
      if (pick) pickRef.current?.(pick);
    }
    // One at a time: a second edit made against the same checkpoint as one
    // still being saved would be refused as made against an old one.
    async function saveEdit(edit: PreviewTextEdit) {
      const save = editRef.current;
      if (!save || savingRef.current) {
        answer(edit.id, false);
        if (save) setNote(TEXT_EDIT_SAVING);
        return;
      }
      savingRef.current = true;
      setSaving(true);
      setNote(null);
      let outcome: TextEditOutcome;
      try {
        outcome = await save(edit);
      } catch {
        outcome = {
          saved: false,
          message: 'The edit could not be saved. Try again shortly.',
        };
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
      answer(edit.id, outcome.saved);
      setNote(outcome.message);
    }
    function answer(id: number, ok: boolean) {
      send({ kind: 'edit-result', id, ok });
    }
    window.addEventListener('message', onMessage);
    // The page may have announced itself before this was listening, and
    // reloads (a live update, an HMR full reload) announce again; asking
    // covers the first case.
    const target = frame.current;
    const hello = () => send({ kind: 'hello' });
    // A new page starts with neither mode on, whatever the old one had,
    // and is not ready until it says so: it may not carry the inspector.
    const loaded = () => {
      setReady(false);
      setModeState(null);
      hello();
    };
    target?.addEventListener('load', loaded);
    hello();
    return () => {
      window.removeEventListener('message', onMessage);
      target?.removeEventListener('load', loaded);
    };
  }, [frame, pageKey, enabled, send]);

  const setMode = useCallback(
    (next: InspectMode | null) => {
      keepEditing.current = next === 'edit';
      setModeState(next);
      setNote(null);
      send({ kind: 'mode', mode: next });
    },
    [send],
  );

  return {
    ready,
    mode,
    setMode,
    canEdit: onTextEdit !== undefined,
    saving,
    note,
  };
}
