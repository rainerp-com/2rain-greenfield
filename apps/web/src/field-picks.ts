/**
 * BOOKS-EASE-1: a field of a record whose text is a value out of a source of an
 * engine (`EngineSourceDeclaration.fills`), such as the number of an account.
 * Its box offers the rows of that source, read as this person and for the
 * company of the form; what is typed is found by its letters. It knows no
 * field, no record type and no source by name, and what is saved is judged by
 * whoever reads it, as it always was.
 */
import {
  boxWords,
  MENU_MOST,
  pickedByWords,
  pickWords,
  type Pickable,
} from '../../../packages/canonical-model/src/ask-list.js';
import type { SurfaceDocumentEditor } from '../../../packages/canonical-model/src/schemas.js';
import {
  choicesFrom,
  MOST_SENT,
} from '../../../packages/postgres-provider/src/ask-choices.js';
import type { SourceRowsOfRecord } from '../../../packages/postgres-provider/src/engine-source-list.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { escapeHtml as h } from './html.js';

export type FieldPicks = Readonly<Record<string, readonly Pickable[]>>;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;

/** What these fields are picked from; a field without a list for this person,
 * or of no company yet, is typed as before. */
export async function loadFieldPicks(
  view: RequestRuntimeView,
  read: SourceRowsOfRecord | undefined,
  company: string | null | undefined,
  fieldIds: readonly string[],
): Promise<FieldPicks> {
  if (!read || !company || !UUID.test(company)) return {};
  const wanted = (view.engines?.sources ?? []).flatMap(
    ({ sourceId, fills = [] }) =>
      fills.flatMap(({ fieldIds: filled, pick }) => {
        const own = filled.filter((id) => fieldIds.includes(id));
        return own.length ? [{ own, from: { ...pick, sourceId } }] : [];
      }),
  );
  const found = await Promise.all(
    wanted.map(async ({ own, from }) => {
      const offered = await choicesFrom(read, view, company, from);
      return offered.kind === 'offered' && offered.choices.length
        ? own.map((id) => [id, offered.choices] as const)
        : [];
    }),
  );
  return Object.fromEntries(found.flat());
}

/** Kept as long as the request's view: the form that is drawn asks for it. */
const ofForm = new WeakMap<RequestRuntimeView, FieldPicks>();
export async function picksOfForm(
  ...of: Parameters<typeof loadFieldPicks>
): Promise<void> {
  ofForm.set(of[0], await loadFieldPicks(...of));
}
export const formPicks = (
  view: RequestRuntimeView,
  fieldId: string,
): FieldPicks[string] | undefined => ofForm.get(view)?.[fieldId];

/** The box: a menu of a few, else letters with the browser's own list. A stored
 * value that is on no list is shown as it is. */
export function pickControl(
  choices: readonly Pickable[],
  value: unknown,
  control: { readonly name: string; readonly attributes: string },
): string {
  const { name, attributes } = control;
  const current = typeof value === 'string' ? value : '';
  const now = choices.find(({ id }) => id === current);
  if (choices.length <= MENU_MOST && (now || !current))
    return `<select${attributes} name="${name}" autocomplete="off"><option value=""></option>${choices
      .map(
        (one) =>
          `<option value="${h(one.id)}"${one.id === current ? ' selected' : ''}>${h(pickWords(one))}</option>`,
      )
      .join('')}</select>`;
  const list = `picks-${name.replace(/[^\w-]/gu, '-')}`;
  const carried = choices.length <= MOST_SENT;
  return `<input type="text"${attributes} name="${name}"${carried ? ` list="${list}"` : ''} value="${h(now ? boxWords(now, choices) : current)}" autocomplete="off" placeholder="Letters of its number or name">${
    carried
      ? `<datalist id="${list}">${choices.map((one) => `<option value="${h(boxWords(one, choices))}">${h(pickWords(one))}</option>`).join('')}</datalist>`
      : ''
  }`;
}

/** What was typed as the value that is saved, or why it names no one. */
export function pickedValue(
  choices: readonly Pickable[] | undefined,
  typed: string,
): { readonly value: string } | { readonly says: string } {
  const words = typed.trim();
  if (!choices || !words) return { value: typed };
  const having = pickedByWords(choices, words);
  return having.length === 1
    ? { value: having[0]!.id }
    : {
        says: having.length
          ? `${String(having.length)} have “${words}”: ${having
              .slice(0, 5)
              .map(({ label }) => label)
              .join(
                ', ',
              )}${having.length > 5 ? ' and more' : ''}. Choose one of them.`
          : `Nothing on the list has “${words}”. Choose from the list.`,
      };
}

/** The same in a form with lines, whose choices are menus. */
export function withFieldPicks(
  editor: SurfaceDocumentEditor,
  picks: FieldPicks,
): SurfaceDocumentEditor {
  const picked = <T extends SurfaceDocumentEditor['lineFields'][number]>(
    fields: readonly T[],
  ): T[] =>
    fields.map((field) => {
      const choices = picks[field.fieldId];
      return choices && !field.presentation && choices.length <= MOST_SENT
        ? {
            ...field,
            presentation: {
              kind: 'choice' as const,
              options: choices.map((one) => ({
                value: one.id,
                label: pickWords(one),
              })),
            },
          }
        : field;
    });
  return Object.keys(picks).length
    ? {
        ...editor,
        headerFields: picked(editor.headerFields),
        lineFields: picked(editor.lineFields),
      }
    : editor;
}
