import { applyTextEdit } from '@vibld/core';
import type {
  PreviewTextEdit,
  ProjectSnapshot,
  TextEditRefusal,
} from '@vibld/core';
import { editProjectFiles } from '../projects/projects-client.ts';
import type {
  FileEdit,
  ProjectFailure,
  ProjectResult,
} from '../projects/projects-client.ts';

/**
 * The builder's half of Edit text (D209): text typed over an element in the
 * preview, found in the accepted code (`applyTextEdit`), written as an
 * `edit` checkpoint with no model run and no credit, and then held the way
 * a restored checkpoint is, so the preview takes it as it takes any newly
 * accepted code (D74).
 *
 * JSX-free, as `projects-client.ts` is, so its tests can import it.
 */

/** What became of an edit: whether it was written, and what to say. */
export interface TextEditOutcome {
  saved: boolean;
  /** One short sentence for beside the preview's toolbar, or none. */
  message: string | null;
}

export interface TextEditContext {
  projectId: string | null;
  /** The accepted checkpoint: what the edit is found in and made against. */
  snapshot: ProjectSnapshot | null;
  /** A build, a reply or an open in progress, which an edit waits for. */
  busy: boolean;
  write?: (
    projectId: string,
    edit: FileEdit,
  ) => Promise<ProjectResult<ProjectSnapshot>>;
  /** Holds the written code as accepted; false if it could not. */
  adopt?: (
    projectId: string,
    snapshot: ProjectSnapshot,
  ) => boolean | Promise<boolean>;
  /** Holds the composer while the write is on its way; answers its release. */
  hold?: () => () => void;
}

const ASK_IN_CHAT = 'Ask for the change in the chat instead.';

export const TEXT_EDIT_MESSAGES: Record<
  Exclude<TextEditRefusal, 'unchanged'>,
  string
> = {
  'not-found': `That text could not be matched to one place in the code. ${ASK_IN_CHAT}`,
  ambiguous: `That text is written in more than one place in the code. ${ASK_IN_CHAT}`,
  'spans-markup': `That text is put together from several parts of the code. ${ASK_IN_CHAT}`,
  empty: `Text cannot be removed here. ${ASK_IN_CHAT}`,
  'too-long': `That text is too long to edit here. ${ASK_IN_CHAT}`,
  'template-expression': `That text cannot contain \${ where it is written. ${ASK_IN_CHAT}`,
  unreadable: `That file could not be edited safely. ${ASK_IN_CHAT}`,
};

export const TEXT_EDIT_BUSY =
  'Wait for the build and the preview to finish, then edit the text.';

function failureMessage(failure: ProjectFailure): string {
  switch (failure.kind) {
    case 'changed':
      return 'The project changed since the preview loaded. Try again once it updates.';
    case 'not-found':
      return 'This project could not be found. Open it again, then edit.';
    case 'unavailable':
      return 'The edit could not be saved. Try again shortly.';
    default:
      return failure.message;
  }
}

export async function saveTextEdit(
  edit: PreviewTextEdit,
  context: TextEditContext,
): Promise<TextEditOutcome> {
  const { projectId, snapshot } = context;
  if (context.busy) return { saved: false, message: TEXT_EDIT_BUSY };
  if (!projectId || !snapshot) {
    return {
      saved: false,
      message: 'This project has no saved code to edit yet.',
    };
  }
  const change = applyTextEdit(snapshot.files, edit);
  if (!change.ok) {
    return change.reason === 'unchanged'
      ? { saved: true, message: null }
      : { saved: false, message: TEXT_EDIT_MESSAGES[change.reason] };
  }
  const release = context.hold?.();
  try {
    const write = context.write ?? ((id, body) => editProjectFiles(id, body));
    const written = await write(projectId, {
      base: snapshot.revision,
      files: [change.file],
    });
    if (!written.ok) {
      return { saved: false, message: failureMessage(written.failure) };
    }
    const held = context.adopt
      ? await context.adopt(projectId, written.value)
      : true;
    return held
      ? { saved: true, message: null }
      : {
          saved: true,
          message:
            'Saved, but the builder is still showing the code from before. Open the project again to see it.',
        };
  } finally {
    release?.();
  }
}
