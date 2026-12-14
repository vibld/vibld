import { useEffect, useRef, useState } from 'react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import {
  emptyContent,
  listContentFiles,
  markdownRecordFiles,
} from '@vibld/core';
import type {
  ContentField,
  ContentFile,
  ContentProblem,
  ProjectSnapshot,
} from '@vibld/core';
import { saveContentFile } from '../generation/content-edit.ts';
import type { ContentSaveContext } from '../generation/content-edit.ts';

/**
 * The project's content files, each drawn as a form from the schema beside
 * it (D218). A save checks the values against the schema and writes the
 * one file as an edit checkpoint, with no model run and no credit, the way
 * Edit text in the preview does (D209), so the preview follows.
 *
 * What is typed is kept while the file it was typed over stays as it was:
 * a build that rewrites the file puts the form back to what the build
 * wrote, rather than leaving a save that would undo it.
 */
export function ContentPanel({
  projectId,
  snapshot,
  busy,
  onSaved,
  onSaving,
  drafts: heldDrafts,
}: {
  projectId: string | null;
  /** The accepted checkpoint: what the forms read and a save writes over. */
  snapshot: ProjectSnapshot | null;
  /** A build, a reply, an open or a restore, which a save waits for. */
  busy: boolean;
  /** Holds the written code as accepted; answers whether it could. */
  onSaved?: ContentSaveContext['adopt'];
  /** Holds the composer while a save is on its way; answers its release. */
  onSaving?: ContentSaveContext['hold'];
  /**
   * What has been typed, held by whoever outlives this panel (the
   * workspace, across tab switches); kept here when nobody does.
   */
  drafts?: ContentDraftStore;
}) {
  const files = snapshot ? listContentFiles(snapshot.files) : [];
  const [chosen, setChosen] = useState<string | null>(null);
  // Kept by project and path, outside the form, so what was typed in one
  // file survives looking at another, and, held by the workspace, another
  // tab (Codex review of internal PR 436).
  const ownDrafts = useState<Record<string, ContentDraft>>({});
  const [drafts, setDrafts] = heldDrafts ?? ownDrafts;
  const selected = files.find((file) => file.path === chosen) ?? files[0];

  if (!snapshot) {
    return (
      <div className="content">
        <h2 className="pane-title">Content</h2>
        <p className="empty">Build the project first.</p>
      </div>
    );
  }
  if (!selected) {
    return (
      <div className="content">
        <h2 className="pane-title">Content</h2>
        <p className="pane-note">
          This project has no content files yet. Ask in the chat to move its
          text, prices, lists and images into content files, and they show up
          here as forms you can edit and save without a build.
        </p>
      </div>
    );
  }
  return (
    <div className="content">
      <div className="content__files">
        <h2 className="pane-title">Content</h2>
        <ul className="content__list">
          {files.map((file) => (
            <li key={file.path}>
              <button
                type="button"
                className={`content__file${
                  file.path === selected.path ? ' content__file--active' : ''
                }`}
                aria-current={file.path === selected.path ? 'true' : undefined}
                onClick={() => setChosen(file.path)}
              >
                {file.title}
                <span className="content__path">{file.path}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <ContentForm
        key={`${projectId ?? ''}:${selected.path}`}
        file={selected}
        context={{
          projectId,
          snapshot,
          busy,
          ...(onSaved ? { adopt: onSaved } : {}),
          ...(onSaving ? { hold: onSaving } : {}),
        }}
        currentContent={
          selected.records === 'markdown'
            ? // A folder of records (D241): its version is every record file.
              JSON.stringify(
                markdownRecordFiles(selected.path, snapshot.files).map(
                  (file) => [file.path, file.content],
                ),
              )
            : (snapshot.files.find((file) => file.path === selected.path)
                ?.content ?? null)
        }
        draft={drafts[`${projectId ?? ''}:${selected.path}`] ?? null}
        setDraft={(next) =>
          setDrafts((all) => ({
            ...all,
            [`${projectId ?? ''}:${selected.path}`]: next,
          }))
        }
      />
    </div>
  );
}

/** What has been typed, and the file's content it was typed over. */
export interface ContentDraft {
  value: unknown;
  over: string | null;
}

/** Drafts by `<project>:<path>`, as `useState` returns them. */
export type ContentDraftStore = [
  Record<string, ContentDraft>,
  Dispatch<SetStateAction<Record<string, ContentDraft>>>,
];

function ContentForm({
  file,
  context,
  currentContent,
  draft: kept,
  setDraft,
}: {
  file: ContentFile;
  context: ContentSaveContext;
  /** The file as the accepted code has it now. */
  currentContent: string | null;
  /** What was typed in this file before, if anything. */
  draft: ContentDraft | null;
  setDraft: (draft: ContentDraft) => void;
}) {
  const draft = kept ?? { value: file.value, over: currentContent };
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [problems, setProblems] = useState<ContentProblem[]>([]);
  const live = useRef(true);
  useEffect(() => {
    // Set again on setup: StrictMode runs setup, cleanup, setup on mount.
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  // The file changed under the form (a build, a restore, this form's own
  // save): start again from what it holds now.
  const stale = draft.over !== currentContent;
  useEffect(() => {
    if (stale) {
      setDraft({ value: file.value, over: currentContent });
      setProblems([]);
    }
  }, [stale, file.value, currentContent]);

  if (!file.schema) {
    return (
      <div className="content__form">
        <h3 className="content__title">{file.title}</h3>
        <p className="content__problem" role="alert">
          {file.problem} Ask in the chat to fix it, and this form comes back.
        </p>
      </div>
    );
  }
  const schema = file.schema;
  const value = stale ? file.value : draft.value;
  const dirty = JSON.stringify(value) !== JSON.stringify(file.value);
  const problemAt = new Map(problems.map((p) => [p.path, p.message]));

  async function save() {
    setSaving(true);
    setMessage(null);
    const result = await saveContentFile(file.path, value, context);
    if (!live.current) return;
    setSaving(false);
    setProblems(result.problems);
    setMessage(result.message ?? (result.saved ? 'Saved.' : null));
  }

  return (
    <form
      className="content__form"
      aria-label={file.title}
      // The schema is the check (`validateContent`): the browser's own,
      // from min, max, step and the like, can refuse values it allows.
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <h3 className="content__title">{file.title}</h3>
      {/* Held while a save is on its way: what it sends is what was typed
          when Save was pressed, and the adopted file resets the draft. */}
      <fieldset className="content__hold" disabled={saving}>
        <FieldEditor
          field={schema}
          value={value}
          path=""
          label={null}
          problemAt={problemAt}
          fixedOrder={file.records === 'markdown'}
          onChange={(next) => {
            setDraft({ value: next, over: currentContent });
            setMessage(null);
          }}
        />
      </fieldset>
      <div className="content__actions">
        <button
          type="submit"
          className="button button--primary"
          disabled={!dirty || saving || context.busy}
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button
          type="button"
          className="button"
          disabled={!dirty || saving}
          onClick={() => {
            setDraft({ value: file.value, over: currentContent });
            setProblems([]);
            setMessage(null);
          }}
        >
          Discard changes
        </button>
        {context.busy && dirty ? (
          <span className="content__note">
            Saving waits for the build to finish.
          </span>
        ) : null}
      </div>
      {message ? (
        <p className="content__message" role="status">
          {message}
        </p>
      ) : null}
    </form>
  );
}

/** `heroTitle` and `hero_title` read as "Hero title". */
function humanize(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function inputId(path: string): string {
  return `content-${path.replace(/[^a-zA-Z0-9]+/g, '-') || 'root'}`;
}

function Problem({ message }: { message: string | undefined }) {
  return message ? <span className="content__problem">{message}</span> : null;
}

function FieldEditor({
  field,
  value,
  path,
  label,
  problemAt,
  fixedOrder = false,
  onChange,
}: {
  field: ContentField;
  value: unknown;
  path: string;
  /** Null for the root, which the form's own title names. */
  label: string | null;
  problemAt: Map<string, string>;
  /**
   * A list whose order is not stored: a Markdown collection's records
   * (D241), one file each, read in file name order. No Move buttons.
   */
  fixedOrder?: boolean;
  onChange: (value: unknown) => void;
}): ReactNode {
  // The root is named by the form's own title, above it.
  const name = path === '' ? null : (field.title ?? label);
  const hint = field.description ? (
    <span className="content__hint">{field.description}</span>
  ) : null;
  const id = inputId(path);

  switch (field.kind) {
    case 'object': {
      const whole = isRecord(value) ? value : {};
      // A closed object keeps only the keys it lists, so a key the form
      // has no control for cannot hold every save back.
      const record = field.closed
        ? Object.fromEntries(
            field.properties
              .filter(({ key }) => Object.hasOwn(whole, key))
              .map(({ key }) => [key, whole[key]]),
          )
        : whole;
      const inner = field.properties.map(({ key, field: child, required }) => (
        <FieldEditor
          key={key}
          field={child}
          value={Object.hasOwn(record, key) ? record[key] : undefined}
          path={path === '' ? key : `${path}.${key}`}
          label={humanize(key)}
          problemAt={problemAt}
          onChange={(next) => {
            // Emptying an optional text field leaves the key out, so a
            // `minLength` on it does not refuse the cleared field.
            if (!required && child.kind === 'string' && next === '') {
              const { [key]: _gone, ...rest } = record;
              onChange(rest);
              return;
            }
            onChange({ ...record, [key]: next });
          }}
        />
      ));
      return name === null ? (
        <div className="content__fields">
          {hint}
          <Problem message={problemAt.get(path)} />
          {inner}
        </div>
      ) : (
        <fieldset className="content__group">
          <legend>{name}</legend>
          {hint}
          <Problem message={problemAt.get(path)} />
          {inner}
        </fieldset>
      );
    }
    case 'array': {
      const list = Array.isArray(value) ? value : [];
      const full =
        field.maxItems !== undefined && list.length >= field.maxItems;
      const itemName = field.items.title ?? 'item';
      const move = (from: number, to: number) => {
        const next = [...list];
        const [entry] = next.splice(from, 1);
        next.splice(to, 0, entry);
        onChange(next);
      };
      const body = (
        <>
          {hint}
          <Problem message={problemAt.get(path)} />
          <ol className="content__items">
            {list.map((entry, index) => (
              <li key={index} className="content__item">
                <FieldEditor
                  field={{
                    ...field.items,
                    title: `${humanize(itemName)} ${index + 1}`,
                  }}
                  value={entry}
                  path={`${path}[${index}]`}
                  label={`${humanize(itemName)} ${index + 1}`}
                  problemAt={problemAt}
                  onChange={(next) =>
                    onChange(list.map((old, at) => (at === index ? next : old)))
                  }
                />
                <div className="content__itemactions">
                  {fixedOrder ? null : (
                    <>
                      <button
                        type="button"
                        className="button button--small"
                        disabled={index === 0}
                        onClick={() => move(index, index - 1)}
                      >
                        Move up
                      </button>
                      <button
                        type="button"
                        className="button button--small"
                        disabled={index === list.length - 1}
                        onClick={() => move(index, index + 1)}
                      >
                        Move down
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="button button--small"
                    onClick={() =>
                      onChange(list.filter((_, at) => at !== index))
                    }
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ol>
          <button
            type="button"
            className="button button--small"
            disabled={full}
            onClick={() => onChange([...list, emptyContent(field.items)])}
          >
            Add {itemName.toLowerCase()}
          </button>
        </>
      );
      return name === null ? (
        <div className="content__fields">{body}</div>
      ) : (
        <fieldset className="content__group">
          <legend>{name}</legend>
          {body}
        </fieldset>
      );
    }
    case 'boolean':
      return (
        <div className="content__field content__field--check">
          <input
            id={id}
            type="checkbox"
            checked={value === true}
            onChange={(event) => onChange(event.target.checked)}
          />
          <label htmlFor={id}>{name}</label>
          {hint}
          <Problem message={problemAt.get(path)} />
        </div>
      );
    case 'number':
    case 'integer':
      return (
        <div className="content__field">
          <label htmlFor={id}>{name}</label>
          {hint}
          <input
            id={id}
            type="number"
            step={field.kind === 'integer' ? 1 : 'any'}
            {...(field.minimum !== undefined ? { min: field.minimum } : {})}
            {...(field.maximum !== undefined ? { max: field.maximum } : {})}
            value={
              typeof value === 'number' || typeof value === 'string'
                ? String(value)
                : ''
            }
            aria-invalid={problemAt.has(path) || undefined}
            onChange={(event) => {
              const raw = event.target.value;
              const parsed = Number(raw);
              // Kept as typed while it is not a number yet, so the check
              // can say so rather than the field quietly emptying.
              onChange(
                raw.trim() !== '' && Number.isFinite(parsed) ? parsed : raw,
              );
            }}
          />
          <Problem message={problemAt.get(path)} />
        </div>
      );
    case 'string': {
      const text = typeof value === 'string' ? value : '';
      const common = {
        id,
        'aria-invalid': problemAt.has(path) || undefined,
        // No native maxLength: the browser counts UTF-16 units, so it
        // would stop an emoji `validateContent` counts as one character.
      };
      let control: ReactNode;
      if (field.enum) {
        control = (
          <select
            {...common}
            value={text}
            onChange={(event) => onChange(event.target.value)}
          >
            {field.enum.includes(text) ? null : (
              <option value={text}>{text}</option>
            )}
            {field.enum.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        );
      } else if (field.format === 'textarea') {
        control = (
          <textarea
            {...common}
            rows={4}
            value={text}
            onChange={(event) => onChange(event.target.value)}
          />
        );
      } else if (field.format === 'color') {
        control = (
          <span className="content__color">
            <input
              type="color"
              aria-label={`${name ?? 'Color'} picker`}
              value={/^#[0-9a-f]{6}$/i.test(text) ? text : '#000000'}
              onChange={(event) => onChange(event.target.value)}
            />
            <input
              {...common}
              type="text"
              value={text}
              onChange={(event) => onChange(event.target.value)}
            />
          </span>
        );
      } else {
        control = (
          <input
            {...common}
            // Text, not url: a path in the site such as /menu.jpg is a
            // valid value, and the browser's own url check refuses it.
            type="text"
            value={text}
            onChange={(event) => onChange(event.target.value)}
          />
        );
      }
      return (
        <div className="content__field">
          <label htmlFor={id}>{name}</label>
          {hint}
          {control}
          {/* Only an address on the web: a path in the site means the
              site's own origin, which the builder is not. */}
          {field.format === 'image' && /^https:\/\//.test(text) ? (
            <img
              className="content__image"
              src={text}
              alt=""
              referrerPolicy="no-referrer"
            />
          ) : null}
          <Problem message={problemAt.get(path)} />
        </div>
      );
    }
  }
}
