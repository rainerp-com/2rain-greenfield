/**
 * STAR-1: a form is drawn from what its save really asks. What has to be filled
 * in, with which answers, and what nothing can be given for comes from the
 * contract of the act (`canonical-model/form-musts.ts`), by the box alone: this
 * file knows no record type, field or engine. What is not known is not said, and
 * the form looks as it always did.
 */
import {
  waysHold,
  type AllOf,
  type BoxRule,
  type FormBox,
  type FormContract,
} from '../../../packages/canonical-model/src/form-musts.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { escapeHtml as h } from './html.js';

export type FormAsksGateway = (
  view: RequestRuntimeView,
  operationIds: readonly string[],
  company: string | null,
) => Promise<ReadonlyMap<string, FormContract> | null>;

const asksOf = new WeakMap<object, Map<string, FormContract>>();

/** Once for a request, before its forms are drawn. */
export async function loadFormAsks(
  view: RequestRuntimeView,
  { formAsks }: { readonly formAsks?: FormAsksGateway },
  operations: readonly {
    readonly operationId: string;
    readonly intent?: string;
  }[],
  company: string | null,
): Promise<void> {
  if (!formAsks) return;
  const ids = operations
    .filter(({ intent }) => intent === 'create' || intent === 'update')
    .map(({ operationId }) => operationId);
  const found = ids.length ? await formAsks(view, ids, company) : null;
  if (!found) return;
  const known = asksOf.get(view) ?? new Map<string, FormContract>();
  for (const [id, one] of found) known.set(id, one);
  asksOf.set(view, known);
}
export const formAsksOf = (
  view: object,
  operationId: string,
): FormContract | undefined => asksOf.get(view)?.get(operationId);

/** How the boxes of one form are called, and what stands in them now. */
export interface FormBoxes {
  /** The name of the one control of a value; absent: it has none here. */
  readonly nameOf: (value: string) => string | undefined;
  readonly valueOf: (value: string) => string;
  /** Of a box that shows the words of an answer and not its ID: those words. */
  readonly wordsOf?: (value: string, answer: string) => readonly string[];
  /** A record that stands there already: what nobody touched is as it was. */
  readonly kept: boolean;
  /** An empty box in which nothing is taken stays there all the same. */
  readonly staysShown?: boolean;
}

/** Only ways that read boxes of this very form. */
const here = (
  rules: readonly BoxRule[],
  { nameOf }: FormBoxes,
): readonly BoxRule[] =>
  rules.flatMap(({ when, says }) => {
    const seen = when.filter((all) =>
      all.every(({ value }) => nameOf(value) !== undefined),
    );
    return seen.length ? [{ when: seen, says }] : [];
  });
const named = (
  when: readonly AllOf[],
  { nameOf, wordsOf }: FormBoxes,
): readonly AllOf[] =>
  when.map((all) =>
    all.map((one) => ({
      ...one,
      value: nameOf(one.value)!,
      ...(one.oneOf && {
        oneOf: one.oneOf.flatMap((answer) => [
          answer,
          ...(wordsOf?.(one.value, answer) ?? []),
        ]),
      }),
    })),
  );

/** The mark of a must. What it says to who cannot see it is said by the box
 * itself (`required`, `aria-required`), so that its name stays its name. */
export const mustMark = (shown = true): string =>
  `<span class="form-field__required" aria-hidden="true"${shown ? '' : ' hidden'}></span>`;

export interface BoxMarks {
  /** It may have to be filled in, and has to now. */
  readonly may: boolean;
  readonly now: boolean;
  /** Attributes of what holds the box. */
  readonly holder: string;
  readonly mark: string;
  /** Attributes of the box itself. */
  readonly box: string;
  /** Why it has to be filled in, under the box, while it does; `said`: what
   * stands there already. */
  readonly why: (said?: string) => string;
}
const NONE: BoxMarks = Object.freeze({
  ...{ may: false, now: false },
  ...{ holder: '', mark: '', box: '', why: () => '' },
});

/** The marks of one box that no field of it calls a must. */
export function boxMarks(
  contract: FormContract | undefined,
  value: string,
  boxes: FormBoxes,
): BoxMarks {
  const asked: FormBox | undefined = contract?.boxes.get(value);
  if (!asked) return NONE;
  const must = here(asked.must, boxes);
  const unused = boxes.staysShown ? [] : here(asked.unused, boxes);
  if (!must.length && !unused.length) return NONE;
  const held = (rules: readonly BoxRule[]) =>
    rules.find(({ when }) => waysHold(when, boxes.valueOf));
  const empty = boxes.valueOf(value).trim() === '';
  // A saved record that nobody touched is saved as it stands.
  const by = boxes.kept && empty ? undefined : held(must);
  const now = by !== undefined;
  const rules = {
    ...(must.length && {
      must: must.map(({ when, says }) => ({ when: named(when, boxes), says })),
    }),
    ...(unused.length && {
      unused: unused.map(({ when }) => named(when, boxes)),
    }),
    ...(boxes.kept && { kept: true }),
  };
  return {
    may: must.length > 0,
    now,
    holder: ` data-box-asks="${h(JSON.stringify(rules))}"${empty && !now && held(unused) ? ' data-box-unused' : ''}`,
    mark: must.length ? mustMark(now) : '',
    box: now ? ' aria-required="true"' : '',
    why: (said = '') =>
      must.some(({ says }) => !said.includes(says))
        ? `<p class="form-field__hint" data-box-why${by && !said.includes(by.says) ? '' : ' hidden'}>${h(by?.says ?? '')}</p>`
        : '',
  };
}

/** What has to be there before anything is typed, and is not on this form. */
export interface FormNeed {
  readonly says: string;
  readonly link?: { readonly href: string; readonly label: string };
}
export const formNeeds = (needs: readonly FormNeed[]): string =>
  needs.length
    ? `<div class="notice" role="note" data-form-needs><p>This cannot be saved yet.</p><ul>${needs
        .map(
          ({ says, link }) =>
            `<li>${h(says)}${link ? ` <a href="${h(link.href)}">${h(link.label)}</a>` : ''}</li>`,
        )
        .join('')}</ul></div>`
    : '';
/** Of a must whose box this person is not shown. */
export const askSomebody = (label: string): string =>
  `“${label}” has to be filled in, and it is not shown to you. Ask somebody who sees it to do this, or ask whoever gives out the roles to show it to you.`;

/** The marks of one box of a row that is typed in the line editor. */
export function draftMarks(
  view: object,
  operations: readonly {
    readonly operationId: string;
    readonly intent: string;
    readonly inputFields: readonly unknown[] | null;
  }[],
  row: {
    readonly record: unknown;
    readonly values: Readonly<Record<string, unknown>>;
  },
  fields: readonly { readonly fieldId: string }[],
  field: { readonly fieldId: string; readonly reference?: unknown },
  nameOf: (fieldId: string) => string,
  /** A cell of a table keeps its place. */
  cell = false,
): BoxMarks {
  const intent = row.record ? 'update' : 'create';
  const operation = operations.find((one) => one.intent === intent);
  if (!operation) return NONE;
  const typed = new Set(fields.map(({ fieldId }) => fieldId));
  return boxMarks(formAsksOf(view, operation.operationId), field.fieldId, {
    nameOf: (id) => (typed.has(id) ? nameOf(id) : undefined),
    valueOf: (id) => {
      const value = row.values[id];
      return value === null || value === undefined
        ? ''
        : typeof value === 'object'
          ? 'filled in'
          : String(value as string | number | boolean);
    },
    kept: Boolean(row.record),
    // What a picker chose stands in no box of its own.
    staysShown: cell || field.reference !== undefined,
  });
}
