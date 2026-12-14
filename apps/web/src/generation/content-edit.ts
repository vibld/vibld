import {
  formatContent,
  listContentFiles,
  markdownCollectionEdit,
  settleCollection,
  validateContent,
} from '@vibld/core';
import type { ContentProblem, ProjectSnapshot } from '@vibld/core';
import { editProjectFiles } from '../projects/projects-client.ts';
import type {
  FileEdit,
  ProjectFailure,
  ProjectResult,
} from '../projects/projects-client.ts';

/**
 * The builder's half of content files (D218): a form's values, checked
 * against the schema beside the file, written as that one file in an
 * `edit` checkpoint (D209's write path, no model run, no credit), and then
 * held the way a restored checkpoint is, so the preview follows.
 *
 * A content collection (D211) is settled first: see `settleCollection`.
 *
 * JSX-free, as `text-edit.ts` is, so its tests can import it.
 */

export interface ContentSaveOutcome {
  saved: boolean;
  /** One short sentence for under the form, or none. */
  message: string | null;
  /** The values that do not fit, for the form to mark. */
  problems: ContentProblem[];
}

export interface ContentSaveContext {
  projectId: string | null;
  /** The accepted checkpoint: what the save is made against. */
  snapshot: ProjectSnapshot | null;
  /** A build, a reply, an open or a restore in progress. */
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

export const CONTENT_BUSY =
  'Wait for the build to finish, then save the content.';

function failureMessage(failure: ProjectFailure): string {
  switch (failure.kind) {
    case 'changed':
      return 'The project was changed elsewhere since this form opened. Open the project again to load that version, then make your changes.';
    case 'not-found':
      return 'This project could not be found. Open it again, then save.';
    case 'unavailable':
      return 'The content could not be saved. Try again shortly.';
    default:
      return failure.message;
  }
}

function outcome(
  saved: boolean,
  message: string | null,
  problems: ContentProblem[] = [],
): ContentSaveOutcome {
  return { saved, message, problems };
}

export async function saveContentFile(
  path: string,
  value: unknown,
  context: ContentSaveContext,
): Promise<ContentSaveOutcome> {
  const { projectId, snapshot } = context;
  if (context.busy) return outcome(false, CONTENT_BUSY);
  if (!projectId || !snapshot) {
    return outcome(false, 'This project has no saved code to edit yet.');
  }
  // Checked against the schema as it is in the accepted code now, not as
  // it was when the form was drawn: a build may have changed it since.
  const entry = listContentFiles(snapshot.files).find(
    (file) => file.path === path,
  );
  if (!entry) {
    return outcome(
      false,
      `${path} is no longer in the project. Open the Content tab again.`,
    );
  }
  if (!entry.schema) {
    return outcome(false, entry.problem ?? `${path} cannot be edited here.`);
  }
  // A collection (D211): an empty slug is made from the title, and a
  // renamed record keeps its old slug, so its old address still works.
  value = settleCollection(entry.schema, entry.value, value);
  const problems = validateContent(entry.schema, value);
  if (problems.length > 0) {
    return outcome(
      false,
      problems.length === 1
        ? problems[0]!.message
        : `${problems.length} values need fixing before this can be saved.`,
      problems,
    );
  }
  let edit: Omit<FileEdit, 'base'>;
  if (entry.records === 'markdown') {
    // One file per record (D241); a record removed or renamed leaves its
    // old file, which is deleted.
    const changes = markdownCollectionEdit(
      path,
      snapshot.files,
      value as unknown[],
    );
    if (changes.files.length === 0 && changes.delete.length === 0) {
      return outcome(true, null);
    }
    edit = {
      files: changes.files,
      ...(changes.delete.length ? { delete: changes.delete } : {}),
    };
  } else {
    const content = formatContent(value);
    const current = snapshot.files.find((file) => file.path === path);
    if (current && current.content === content) return outcome(true, null);
    edit = { files: [{ path, content }] };
  }

  const release = context.hold?.();
  try {
    const write = context.write ?? ((id, body) => editProjectFiles(id, body));
    const written = await write(projectId, {
      base: snapshot.revision,
      ...edit,
    });
    if (!written.ok) return outcome(false, failureMessage(written.failure));
    const held = context.adopt
      ? await context.adopt(projectId, written.value)
      : true;
    return held
      ? outcome(true, null)
      : outcome(
          true,
          'Saved, but the builder is still showing the code from before. Open the project again to see it.',
        );
  } finally {
    release?.();
  }
}
