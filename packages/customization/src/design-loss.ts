/**
 * UPGRADE-REPAIR-1: two designs of one company, one with a part and one without
 * it: what is not there any more, what is there again, and whether somebody may
 * do more or something is checked, billed or booked less. It takes the designs
 * and nothing else: it knows no change, no upgrade and no answer.
 *
 * What only shows or stores is named here; everything else decides. So a part
 * of the language that is added later counts as one that decides until somebody
 * says here that it does not.
 */
import type { VersionedNormalizedApplicationPackage } from '@north-star/canonical-model';

import { saysMore } from './apply.js';
import type { Json } from './apply/shared.js';
import {
  actsThatEnd,
  type CountedSort,
  type PartThatRuns as PartThatIsCounted,
} from './parts-that-run.js';
import { differenceInWords } from './change-set-preview.js';

/** What can be under way in a design, so that somebody would be stuck without
 * the act that ends it. The list is closed: the first ones are counted in the
 * database (`under_way`, 0480); a workflow that waits and somebody outside who
 * was asked to sign or answer end as before. */
type Running = CountedSort | 'workflow' | 'outside';

/** They show, store or name. Nobody may do more without one of them. */
const SHOWS: ReadonlySet<string> = new Set([
  'package',
  'modules',
  'entities',
  'relations',
  'storageMappings',
  'logicalFields',
  'dateTimeFields',
  'connectorBindings',
  'queries',
  'surfaces',
  'calculatedDisplayFields',
  'documentCategories',
  'mapPlacements',
  'assertions',
  'capabilityRequirements',
  'impactAnalyses',
  'companyLook',
  'firstPages',
  'ownPages',
  'menuCounts',
  'ownMenu',
  'changeHistory',
  'companyBudget',
  'dueRules',
  'newBeside',
  'orderedCosts',
  'partnerCodes',
  'recordCodes',
  'stepDeadlines',
  'otherNames',
  'readySets',
]);
/** They let people do something: without one of them people can do less. One
 * that stands in both designs and differs is looked at like any other. */
const GIVES: ReadonlySet<string> = new Set([
  'operations',
  'permissions',
  'staffRoles',
  'customerLinks',
  'documentFields',
  'documentGenerations',
  'outsideViews',
  'outsidePages',
  'recordCopies',
  'fileImports',
]);
/** Of a field, what asks something of whoever saves a record. */
const ASKS = ['presence', 'businessKey', 'constraints', 'numbering'] as const;

export type Outcome = 'goes' | 'comesBack' | 'earlier' | 'nothing';
export interface DesignLoss {
  readonly outcome: Outcome;
  /** In words, from the renderer of every other change. */
  readonly lines: readonly string[];
  /** Somebody may do more, or something is checked, billed or booked less. */
  readonly decides: boolean;
  /** Which parts of the design are the reason, for a comparison of two. */
  readonly deciding: ReadonlySet<string>;
}

const list = (value: unknown): Json[] =>
  Array.isArray(value)
    ? (value as unknown[]).filter(
        (one): one is Json => typeof one === 'object' && one !== null,
      )
    : [];

/** Every ID a design declares: the first ID each row of its tables carries. */
function declared(design: Json): ReadonlyMap<string, string> {
  const ids = new Map<string, string>();
  for (const [table, rows] of Object.entries(design))
    for (const row of list(rows)) {
      const id = rowId(row);
      if (id) ids.set(id, table);
    }
  return ids;
}
const rowId = (row: Json): string | undefined => {
  const key = Object.keys(row).find(
    (one) => /^(?:id|\w+Id)$/u.test(one) && typeof row[one] === 'string',
  );
  return key && String(row[key]);
};
/** Two rows of one table are the same thing where they carry the same IDs. */
const rowKey = (row: Json): string =>
  JSON.stringify(
    Object.entries(row)
      .filter(
        ([key, value]) =>
          typeof value === 'string' && /^(?:id|\w+Id|roleKey)$/u.test(key),
      )
      .sort(([left], [right]) => (left < right ? -1 : 1)),
  );

/** The roles that a page or a list names as those it is for. */
const forWhom = (row: unknown): string =>
  JSON.stringify(
    Object.entries(row as Json).filter(([key]) =>
      /^roles?(?:Keys?)?$/u.test(key),
    ),
  );

const mentions = (value: unknown, ids: ReadonlySet<string>): boolean =>
  typeof value === 'string'
    ? ids.has(value)
    : typeof value === 'object' && value !== null
      ? Object.values(value).some((one) => mentions(one, ids))
      : false;
/** The value without what only speaks of things that are not in both designs. */
function without(value: unknown, ids: ReadonlySet<string>): unknown {
  if (Array.isArray(value))
    return (value as unknown[])
      .filter((one) => !mentions(one, ids))
      .map((one) => without(one, ids));
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, one]) =>
      typeof one === 'string' && ids.has(one) ? [] : [[key, without(one, ids)]],
    ),
  );
}

export function designLoss(
  withIt: VersionedNormalizedApplicationPackage,
  withoutIt: VersionedNormalizedApplicationPackage,
): DesignLoss {
  const [then, now] = [withIt, withoutIt] as unknown as readonly [Json, Json];
  const [stood, stands] = [declared(then), declared(now)];
  const gone = new Set([...stood.keys()].filter((id) => !stands.has(id)));
  const back = new Set([...stands.keys()].filter((id) => !stood.has(id)));
  const types = new Set([...gone].filter((id) => stood.get(id) === 'entities'));
  const either = new Set([...gone, ...back]);
  let [less, more] = [gone.size > 0, back.size > 0];
  const deciding = new Set<string>();
  for (const table of new Set([...Object.keys(then), ...Object.keys(now)])) {
    if (table === 'package') continue;
    const [before, after] = [then[table], now[table]];
    if (JSON.stringify(before) === JSON.stringify(after)) continue;
    if (!Array.isArray(before ?? []) || !Array.isArray(after ?? [])) {
      less ||= saysMore(before, after);
      more ||= saysMore(after, before);
      if (!SHOWS.has(table)) deciding.add(table);
      continue;
    }
    const later = new Map(list(after).map((row) => [rowKey(row), row]));
    const earlier = new Map(list(before).map((row) => [rowKey(row), row]));
    for (const [key, row] of earlier) {
      const same = later.get(key);
      if (!same) {
        less = true;
        // What is only about a record type that goes as a whole goes with it.
        if (
          !SHOWS.has(table) &&
          !GIVES.has(table) &&
          table !== 'fields' &&
          !mentions(row, types)
        )
          deciding.add(table + key);
        continue;
      }
      const [was, is] = [without(row, either), without(same, either)];
      if (JSON.stringify(was) === JSON.stringify(is)) continue;
      const [lost, regained] = [saysMore(was, is), saysMore(is, was)];
      // Only a text or a name in it is another one, as who approves a step: it
      // is again what it was.
      less ||= lost || !regained;
      more ||= regained || !lost;
      if (
        table === 'fields'
          ? ASKS.some((ask) => saysMore((was as Json)[ask], (is as Json)[ask]))
          : !SHOWS.has(table) || forWhom(was) !== forWhom(is)
      )
        deciding.add(table + key);
    }
    for (const key of later.keys())
      if (!earlier.has(key)) {
        more = true;
        // Something is there again that this change had taken away: an act, or
        // an entry in the books, a check, a step that asks for a yes.
        if (!SHOWS.has(table) && table !== 'fields') deciding.add(table + key);
      }
  }
  const words = [
    ...rightsAgain(then, now),
    ...inPlainWords(differenceInWords(withIt, withoutIt).lines, [then, now]),
  ];
  return {
    outcome: less
      ? more
        ? 'earlier'
        : 'goes'
      : more
        ? 'comesBack'
        : 'nothing',
    lines: words,
    decides: deciding.size > 0,
    deciding,
  };
}

/**
 * The live design beside the RESULT of a newer version under all answers
 * together. Two answers that are harmless one by one can take a check off
 * together, and what stands in the place of a change can allow more. What the
 * version changes by itself is no answer's doing: the same comparison of the
 * two shipped designs takes it out.
 */
export function wholeLoss(
  live: VersionedNormalizedApplicationPackage,
  result: VersionedNormalizedApplicationPackage,
  shipped: {
    readonly before: VersionedNormalizedApplicationPackage;
    readonly after: VersionedNormalizedApplicationPackage;
  },
): { readonly lines: readonly string[]; readonly decides: boolean } {
  const all = designLoss(live, result);
  const ours = designLoss(shipped.before, shipped.after);
  const said = new Set(ours.lines);
  return {
    lines: all.lines.filter((line) => !said.has(line)),
    decides: [...all.deciding].some((part) => !ours.deciding.has(part)),
  };
}

/** Who gets an act back that this change had closed to them. */
function rightsAgain(then: Json, now: Json): string[] {
  const still = new Set(list(now.operationRoleNarrowings).map(rowKey));
  return list(then.operationRoleNarrowings)
    .filter((one) => !still.has(rowKey(one)))
    .flatMap((one) => {
      const act = list(now.operations).find(
        ({ operationId }) => operationId === one.operationId,
      );
      if (!act) return [];
      const role = list(now.staffRoles).find(
        ({ roleKey }) => roleKey === one.roleKey,
      );
      return [
        `Without this, everybody with the role “${String(role?.label ?? one.roleKey)}” can use “${String(act.label ?? wordsOfId(String(one.operationId)))}” again, as far as their other rights go.`,
      ];
    });
}

const wordsOfId = (id: string) =>
  id
    .slice(id.indexOf(':') + 1)
    .replace(/^[a-z_]+\./u, '')
    .replace(/^custom_/u, '')
    .replaceAll(/[_.-]+/gu, ' ');

/** The renderer names a part that has no sentence of its own by its ID. A
 * person reads its name, once; one without a name says nothing to them. */
function inPlainWords(
  lines: readonly string[],
  designs: readonly Json[],
): string[] {
  const names = new Map<string, string>();
  for (const design of designs)
    for (const rows of Object.values(design))
      for (const row of list(rows)) {
        const id = rowId(row);
        if (id && typeof row.label === 'string') names.set(id, row.label);
      }
  return [
    ...new Set(
      lines.flatMap((line) => {
        const bare =
          /^(?:Removes|Adds) (?:the )?([a-z ]+?) ([\w.-]+:[\w./-]+?)\.?$/u.exec(
            line,
          );
        if (!bare) return line.trim() ? [line] : [];
        const label = names.get(bare[2]!);
        return label && /^(?:field|relation|entity|operation)$/u.test(bare[1]!)
          ? [
              line.startsWith('Removes')
                ? `“${label}” is not there any more.`
                : `“${label}” is there again.`,
            ]
          : [];
      }),
    ),
  ];
}

/** In plain words what becomes of a change that is not made. */
export const OUTCOME_WORDS: Readonly<Record<Outcome, string>> = Object.freeze({
  goes: 'What it brought is not there any more.',
  comesBack: 'What it had taken off is there again.',
  earlier: 'It is again as it was before this change.',
  nothing: 'Nothing that you see changes.',
});

/** Something that can be under way and is not in the second design. */
export interface PartThatRuns extends Omit<PartThatIsCounted, 'sort'> {
  /** Those that are counted, a workflow and a link. */
  readonly sort: Running;
}

const active = (row: Json) => row.lifecycle !== 'retired';
/** What of a design can be under way, by the act that ends it (`release_ends`,
 * 0480, asks the same of a release). A new
 * sort is asked for by the type. */
const RUNS: Readonly<
  Record<Exclude<Running, CountedSort>, (design: Json) => Runs[]>
> = {
  workflow: (design) =>
    list(design.workflows).map((act) => ({
      id: act.workflowId,
      label: String(act.workflowId).replaceAll('-', ' '),
      act,
    })),
  outside: (design) => [
    ...list(design.customerLinks).map((act) => ({
      id: act.definitionId,
      label: act.label,
      act,
    })),
    ...list(design.documentFields)
      .filter((one) => one.type === 'signature' && active(one))
      .map((act) => ({ id: act.fieldId, label: act.label, act })),
  ],
};
interface Runs {
  readonly id: unknown;
  readonly label: unknown;
  /** The act that ends it, or what it is, to be held against another design. */
  readonly act: unknown;
}

const running = (
  design: VersionedNormalizedApplicationPackage,
): (PartThatRuns & { readonly act: string })[] => [
  ...actsThatEnd(design),
  ...Object.entries(RUNS).flatMap(([sort, of]) =>
    of(design as unknown as Json).map(({ id, label, act }) => ({
      sort: sort as Running,
      id: String(id),
      label: String(label),
      act: JSON.stringify(act),
    })),
  ),
];
const plain = ({ act: _act, ...part }: PartThatRuns & { act: string }) => {
  void _act;
  return part;
};
/** Whether a step that asks for a yes asks for none in the result, or another
 * one, and not because the shipped designs differ there. */
export function approvalsChanged(
  live: VersionedNormalizedApplicationPackage,
  result: VersionedNormalizedApplicationPackage,
  shipped: {
    readonly before: VersionedNormalizedApplicationPackage;
    readonly after: VersionedNormalizedApplicationPackage;
  },
): boolean {
  const changed = (
    then: VersionedNormalizedApplicationPackage,
    now: VersionedNormalizedApplicationPackage,
  ) => {
    const acts = new Map(
      running(now).map(({ sort, id, act }) => [sort + id, act]),
    );
    return running(then).flatMap(({ sort, id, act }) =>
      sort === 'approval' && acts.get(sort + id) !== act ? [id] : [],
    );
  };
  const ours = new Set(changed(shipped.before, shipped.after));
  return changed(live, result).some((id) => !ours.has(id));
}

/** What can be ended in the first design and not in the second any more. */
export function partsThatStop(
  withIt: VersionedNormalizedApplicationPackage,
  withoutIt: VersionedNormalizedApplicationPackage,
): PartThatRuns[] {
  const still = new Set(running(withoutIt).map(({ sort, id }) => sort + id));
  return running(withIt)
    .filter(({ sort, id }) => !still.has(sort + id))
    .map(plain);
}

/** What can be ended in both, by an act that is another one than before. */
export function partsThatGoOn(
  withIt: VersionedNormalizedApplicationPackage,
  withoutIt: VersionedNormalizedApplicationPackage,
): PartThatRuns[] {
  const now = new Map(
    running(withoutIt).map(({ sort, id, act }) => [sort + id, act]),
  );
  return running(withIt)
    .filter(({ sort, id, act }) => {
      const still = now.get(sort + id);
      return still !== undefined && still !== act;
    })
    .map(plain);
}

/** The choices and stages, by name, that a change made and that stand in the
 * design without it: records can stand there, so they are never taken away. */
export function choicesThatStay(
  change: unknown,
  withoutIt: VersionedNormalizedApplicationPackage,
): string[] {
  const made = new Set<string>();
  const walk = (value: unknown, key: string): void => {
    if (typeof value === 'string') {
      if (/^(?:options?|states)$/u.test(key)) made.add(value.trim());
    } else if (Array.isArray(value)) value.forEach((one) => walk(one, key));
    else if (value && typeof value === 'object')
      for (const [name, one] of Object.entries(value))
        walk(one, key === 'states' && name === 'label' ? 'states' : name);
  };
  walk(change, '');
  if (!made.size) return [];
  const design = withoutIt as unknown as Json;
  const standing = new Set(
    [
      ...list(design.fields)
        .filter(active)
        .map(({ fieldType }) => list((fieldType as Json).options)),
      ...list(design.stateMachines).map(({ states }) => list(states)),
    ].flatMap((rows) => rows.map(({ label }) => String(label))),
  );
  return [...made].filter((label) => standing.has(label));
}

/** What holds saved values in the first design and is not in the second. */
export function storedThatGoes(
  withIt: VersionedNormalizedApplicationPackage,
  withoutIt: VersionedNormalizedApplicationPackage,
): {
  readonly fieldId: string;
  readonly entityId: string;
  readonly label: string;
}[] {
  const still = new Set<string>(
    withoutIt.fields
      .filter(({ lifecycle }) => lifecycle !== 'retired')
      .map(({ fieldId }) => String(fieldId)),
  );
  return withIt.fields
    .filter(
      ({ fieldId, lifecycle }) =>
        lifecycle !== 'retired' && !still.has(String(fieldId)),
    )
    .map(({ fieldId, entity, label }) => ({
      fieldId: String(fieldId),
      entityId: String(entity.targetId),
      label: String(label),
    }));
}
