/**
 * UPGRADE-REPAIR-1: a change of the company, filled in with what was there, for
 * whoever makes it fit a newer version of ours. One form for every kind: the
 * words the company wrote, and another part in the place of each one that is
 * not there any more. Everything else of the change stays as it was, its
 * identities too; what comes back passes the same parser and the same applier
 * as every change. It names no kind.
 */
import { slug } from '../../canonical-model/src/record-field.js';

import { takenOffOf } from './change-kinds/index.js';
import { compatibleFieldType } from './layout-revision.js';
import type { CustomizationPatch } from './patch.js';
import type { UpgradeFinding } from './upgrade-diagnostics.js';

type Json = Record<string, unknown>;

/** The keys under which a change holds words that a person wrote. */
const WORDS: ReadonlySet<string> = new Set([
  'label',
  'name',
  'title',
  'text',
  'message',
  'option',
  'options',
  'description',
  'subject',
  'words',
  'prefix',
  'roleLabel',
  'setLabel',
  'fieldLabel',
]);
const ID = /^[a-z][\w.]*:[\w./-]+$/u;

export interface FitForm {
  readonly words: readonly {
    /** Where it stands in the change: `field.label`. */
    readonly path: string;
    readonly value: string;
  }[];
  readonly instead: readonly {
    /** The part that is not there, or is another one now. */
    readonly id: string;
    readonly label: string;
    /** A record type: a field or a link of this change is saved elsewhere then,
     * and begins empty there. */
    readonly moves?: true;
    readonly options: readonly {
      readonly value: string;
      readonly label: string;
    }[];
  }[];
}

const rows = (design: Json, table: string): Json[] =>
  (design[table] ?? []) as Json[];
const target = (reference: unknown) =>
  (reference as { readonly targetId?: unknown } | undefined)?.targetId;

/** What can stand in the place of a part: of the same sort, on the same thing. */
const SORTS: readonly {
  readonly table: string;
  readonly key: string;
  readonly on: (row: Json) => unknown;
}[] = [
  { table: 'fields', key: 'fieldId', on: (row) => target(row.entity) },
  {
    table: 'relations',
    key: 'relationId',
    on: (row) => target(row.sourceEntity),
  },
  { table: 'operations', key: 'operationId', on: () => '' },
  { table: 'entities', key: 'entityId', on: () => '' },
  { table: 'surfaces', key: 'surfaceId', on: (row) => row.surfaceType },
  { table: 'permissions', key: 'permissionId', on: () => '' },
];
const LIMIT = 200;

export function fitForm(
  change: unknown,
  findings: readonly Pick<UpgradeFinding, 'subject'>[],
  /** The design that is live, and our new version. */
  live: unknown,
  next: unknown,
): FitForm {
  const [then, now] = [live as Json, next as Json];
  const words: { path: string; value: string }[] = [];
  const named = new Set<string>();
  const walk = (value: unknown, key: string, path: string) => {
    if (typeof value === 'string') {
      if (ID.test(value)) named.add(value);
      else if (WORDS.has(key) && value) words.push({ path, value });
    } else if (value && typeof value === 'object')
      for (const [step, one] of Object.entries(value)) {
        // A name that made an ID which stands beside it stays: that ID is saved.
        if (
          step === 'label' &&
          typeof one === 'string' &&
          Object.values(value).some(
            (id) =>
              typeof id === 'string' && ID.test(id) && id.endsWith(slug(one)),
          )
        )
          continue;
        walk(
          one,
          Array.isArray(value) ? key : step,
          path ? `${path}.${step}` : step,
        );
      }
  };
  walk(change, '', '');
  const instead = [...new Set(findings.map(({ subject }) => subject))].flatMap(
    (id) => {
      if (!named.has(id)) return [];
      for (const { table, key, on } of SORTS) {
        const was = rows(then, table).find((row) => row[key] === id);
        if (!was) continue;
        const options = rows(now, table)
          .filter(
            (row) =>
              row.lifecycle !== 'retired' &&
              row[key] !== id &&
              on(row) === on(was) &&
              (table !== 'fields' ||
                compatibleFieldType(was.fieldType, row.fieldType)) &&
              (table !== 'relations' ||
                target(row.targetEntity) === target(was.targetEntity)),
          )
          .map((row) => ({ value: String(row[key]), label: String(row.label) }))
          .filter(({ label }) => label !== 'undefined')
          .sort((left, right) => left.label.localeCompare(right.label, 'en'))
          .slice(0, LIMIT);
        return options.length
          ? [
              {
                id,
                label: String(was.label),
                ...(table === 'entities' && { moves: true as const }),
                options,
              },
            ]
          : [];
      }
      return [];
    },
  );
  return { words, instead };
}

/** Whether another part stands in the place of one that the change is about: it
 * holds for that one then, and no longer for the one of before. */
export const withOtherPart = (form: FitForm | null, made: unknown): boolean =>
  !!form?.instead.some(
    ({ id }) => !JSON.stringify(made).includes(JSON.stringify(id)),
  );

/** The names of its own parts that stand otherwise in the second of two changes
 * of one record type: a later change can speak of them by name. */
export function namedAnew(
  recorded: unknown,
  instead: unknown,
): readonly (readonly [string, string])[] {
  const pairs: (readonly [string, string])[] = [];
  const walk = (was: unknown, now: unknown, key: string): void => {
    if (typeof was === 'string' && typeof now === 'string') {
      if (key === 'label' && was !== now) pairs.push([was, now]);
    } else if (was && now && typeof was === 'object' && typeof now === 'object')
      for (const [step, one] of Object.entries(was))
        walk(one, (now as Json)[step], Array.isArray(was) ? key : step);
  };
  walk(recorded, instead, '');
  return pairs;
}

/** The change with what a person put into the form. What the form did not ask
 * is not taken: the words and the parts are looked up in the form again. */
export function fitted(
  change: unknown,
  form: FitForm,
  filled: {
    readonly words: ReadonlyMap<string, string>;
    readonly instead: ReadonlyMap<string, string>;
  },
): Json {
  let text = JSON.stringify(change);
  for (const { id, options } of form.instead) {
    const other = filled.instead.get(id);
    if (other && options.some(({ value }) => value === other))
      text = text.replaceAll(JSON.stringify(id), JSON.stringify(other));
  }
  const made = JSON.parse(text) as Json;
  for (const { path, value: before } of form.words) {
    // A form sends line ends in its own way. What nobody touched stays to the
    // letter: a letter or a consent in several paragraphs is no other one.
    const sent = oneLineEnd(filled.words.get(path) ?? '');
    const value = sent.trim();
    if (!value || sent === oneLineEnd(before)) continue;
    const steps = path.split('.');
    const last = steps.pop()!;
    const at = steps.reduce<unknown>(
      (one, step) => (one as Json | undefined)?.[step],
      made,
    ) as Json;
    const was = at[last];
    at[last] = value;
    // A change speaks of a part it makes by its name: a step of its stages.
    if (last === 'label' && typeof was === 'string') sayAnew(made, was, value);
  }
  const { seal } = takenOffOf(
    made.kind as Exclude<CustomizationPatch['kind'], 'changeSet'>,
  ) as { readonly seal?: (patch: never) => unknown };
  return seal ? (seal(made as never) as Json) : made;
}

const oneLineEnd = (text: string) => text.replaceAll(/\r\n?/gu, '\n');

export function sayAnew(
  value: unknown,
  was: string,
  now: string,
  of = '',
): void {
  if (!value || typeof value !== 'object') return;
  for (const [step, one] of Object.entries(value)) {
    const key = Array.isArray(value) ? of : step;
    if (one === was && !WORDS.has(key)) (value as Json)[step] = now;
    else sayAnew(one, was, now, key);
  }
}
