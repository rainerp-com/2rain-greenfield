/**
 * CHOICE-MEMORY-1, the reading half of `choice-source.ts`: which choices there
 * are says one statement over the stored records; how often, when last, by whom
 * and what is proposed next is worked out for the rows of a page, by the very
 * function that proposes on a form, so a list and a form never disagree.
 */
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';

import {
  CHOICES,
  CHOICES_LIMIT,
  CHOICES_PROVIDER,
  choicePartId,
} from '../../canonical-model/src/choice-source.js';
import type { OwnRecordsPlan } from '../../canonical-model/src/role-reads.js';
import {
  startingValues,
  type CompiledStartingValue,
} from '../../canonical-model/src/starting-value-schema.js';
import type { ChosenTold } from '../../canonical-model/src/starting-value.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type RegisteredRecordOperationDefinition,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  choicesOfRecords,
  choiceRows,
  choiceTold,
  type MemoryAsked,
  type RememberedChoice,
} from './choice-memory.js';
import { SourceListRefusal } from './engine-read-common.js';
import {
  registerEngineSourceReader,
  type EngineRelation,
  type EngineRow,
  type EngineShownAt,
} from './engine-source-reads.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import { withTrustedRequestRead } from './request-context.js';

export interface RememberingField {
  readonly entityId: string;
  readonly rule: CompiledStartingValue;
}
/** Every field of the running design that remembers, by its ID. */
export const rememberingFields = (
  view: RequestRuntimeView,
): ReadonlyMap<string, RememberingField> =>
  new Map(
    parsePinnedOperationCatalog(view.projections.operation.payload)
      .filter(
        (op): op is RegisteredRecordOperationDefinition =>
          op.lifecycle === 'active' && op.effect.kind === 'createRecordEffect',
      )
      .flatMap((op) =>
        startingValues(op.inputContract?.resolvedValues)
          .filter(({ remembers }) => remembers)
          .map(
            (rule) =>
              [
                rule.fieldId,
                { entityId: op.effect.entity.targetId, rule },
              ] as const,
          ),
      ),
  );

/** What a person may read of the records, as whoever asked their rights says. */
export interface MayRead {
  readonly storage: StorageTargetPayloadV1;
  /** By record type. */
  readonly own: ReadonlyMap<string, readonly OwnRecordsPlan[]>;
  /** Of a list: the milliseconds that all its reads together still have. */
  readonly remaining?: () => number;
}
/** The plans of several lists, by the type each is of. */
export const byType = (
  own: ReadonlyMap<string, readonly OwnRecordsPlan[]>,
): MayRead['own'] =>
  Map.groupBy([...new Set([...own.values()].flat())], (one) => one.entityId);

export const memoryOf = (
  client: PoolClient,
  view: RequestRuntimeView,
  { storage, own, remaining }: MayRead,
  asker: string,
  { entityId, rule }: RememberingField,
): MemoryAsked => ({
  client,
  storage,
  scope: trustedContextForRequestRuntimeView(view),
  entityId,
  fieldId: rule.fieldId,
  basisFieldId: rule.basisFieldId,
  remembers: rule.remembers!,
  // A type all companies share has one memory, as on a form.
  company: storage.entities.find((one) => one.entityId === entityId)
    ?.legalEntity
    ? asker
    : null,
  worksIn: asker,
  own,
  ...(remaining && {
    inTime: () => {
      if (remaining() <= 1) throw new SourceListRefusal('SOURCE_LIST_TOO_MANY');
    },
  }),
});

/** A row: the field, by a short key, for the ID of a row is bounded and holds no
 * space; and one record that has the choice. */
const fieldKey = (fieldId: string) =>
  createHash('sha256').update(fieldId).digest('hex').slice(0, 32);
const rowIdOf = (fieldId: string, recordId: string) =>
  `${fieldKey(fieldId)}.${recordId}`;
export const isOfField = (rowId: string, fieldId: string): boolean =>
  rowId.startsWith(`${fieldKey(fieldId)}.`);

/** One row in words, and what a press on it needs to know. */
export type DescribedChoice = InWords & (Counted | TooFarBack);
interface InWords {
  readonly same: readonly { readonly name: string; readonly value: string }[];
  readonly choice: string;
}
/** So many records are the same that this choice was not found among them. */
interface TooFarBack {
  readonly stored: null;
}
interface Counted {
  readonly told: ChosenTold;
  /** What the fields it goes by say, as they are compared. */
  readonly said: readonly (string | null)[];
  readonly stored: RememberedChoice;
  /** The choice that is proposed now, and the one after it if this is forgotten. */
  readonly next: boolean;
  readonly afterwards: string | null;
}

/** Null for a row that is not there any more, or not for this person. */
export async function describeChoices(
  at: Pick<EngineShownAt, 'view' | 'company' | 'pool' | 'queryGateway'>,
  may: MayRead,
  rowIds: readonly string[],
): Promise<ReadonlyMap<string, DescribedChoice>> {
  const { view, company, pool, queryGateway } = at;
  const fields = rememberingFields(view);
  const read = await withTrustedRequestRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    (client) =>
      withModuleRuntimeRole(client, async () => {
        const all: {
          rowId: string;
          field: RememberingField;
          found: Awaited<ReturnType<typeof choicesOfRecords>>[number];
          told: ChosenTold | null;
        }[] = [];
        for (const [fieldId, field] of fields) {
          const rows = rowIds.filter((rowId) => isOfField(rowId, fieldId));
          if (!rows.length) continue;
          const asked = memoryOf(client, view, may, company, field);
          const found = await choicesOfRecords(
            asked,
            rows.map((rowId) => rowId.slice(rowId.indexOf('.') + 1)),
          );
          const told = await choiceTold(
            asked,
            view,
            found.flatMap(({ stored }) => (stored ? [stored] : [])),
          );
          let next = 0;
          all.push(
            ...found.map((one) => ({
              rowId: rowIdOf(fieldId, one.recordId),
              field,
              found: one,
              told: one.stored && told[next++]!,
            })),
          );
        }
        return all;
      }),
  );
  // Links are named by this person's own right, each type once.
  const names = new Map<string, string>();
  const wanted = Map.groupBy(
    read.flatMap(({ field: { rule }, found }) => [
      ...rule.remembers!.same.flatMap(({ linkTo }, n) =>
        linkTo && found.raw[n] ? [{ type: linkTo, id: found.raw[n] }] : [],
      ),
      ...(rule.linkTo
        ? [found, ...found.all].map(({ choice }) => ({
            type: rule.linkTo!,
            id: choice,
          }))
        : []),
    ]),
    ({ type }) => type,
  );
  for (const [type, ids] of wanted)
    for (const [id, label] of await readRecordLabels(
      queryGateway,
      view as never,
      type,
      ids.map(({ id }) => id),
      company,
    ))
      names.set(`${type} ${id}`, label);
  const described = new Map<string, DescribedChoice>();
  for (const { rowId, field, found, told } of read) {
    const { rule } = field;
    const wordsOf = (choice: string) =>
      rule.linkTo
        ? (names.get(`${rule.linkTo} ${choice}`) ?? UNOPENABLE_RECORD)
        : (rule.remembers!.choices?.[choice] ?? choice);
    const possible = found.all.filter(({ choice }) =>
      rule.linkTo
        ? wordsOf(choice) !== UNOPENABLE_RECORD
        : !rule.remembers!.choices ||
          Object.hasOwn(rule.remembers!.choices, choice),
    );
    const after = possible.find(({ choice }) => choice !== found.choice);
    const words = {
      same: rule.remembers!.same.map(({ name, linkTo, options }, n) => {
        const value = found.raw[n]!;
        return {
          name,
          value: linkTo
            ? (names.get(`${linkTo} ${value}`) ?? UNOPENABLE_RECORD)
            : (options?.[value] ?? value),
        };
      }),
      choice: wordsOf(found.choice),
    };
    described.set(
      rowId,
      found.stored && told
        ? {
            ...words,
            told,
            said: found.said,
            stored: found.stored,
            next: possible[0]?.choice === found.choice,
            afterwards: after ? wordsOf(after.choice) : null,
          }
        : { ...words, stored: null },
    );
  }
  return described;
}

/** What the list block asked of this person's rights, for the page it draws. */
const asked = new WeakMap<object, MayRead>();

registerEngineSourceReader({
  provider: CHOICES_PROVIDER,
  source: async (at, _sourceId, partIds, only): Promise<EngineRelation> => {
    const { view, client, storage } = at;
    const company = at.companies[0]!.company;
    const { remaining } = at;
    const may: MayRead = { storage, own: byType(at.own), remaining };
    // A number of the same page has less time than its list has: the longer of
    // the two holds for the rows that are shown.
    const before = asked.get(view)?.remaining;
    asked.set(
      view,
      before && before() > remaining() ? { ...may, remaining: before } : may,
    );
    const rows: { rowId: string; values: EngineRow }[] = [];
    for (const [fieldId, field] of rememberingFields(view)) {
      if (!partIds.includes(choicePartId(fieldId))) continue;
      const { same } = field.rule.remembers!;
      const link = same.findIndex(({ kind }) => kind === 'link');
      const type = link < 0 ? null : same[link]!.linkTo!;
      const narrowed =
        only?.by?.columnId === CHOICES.about
          ? only.by.values.flatMap((one) => {
              const [of, id] = one.split(' ');
              return of === type ? [id!] : [];
            })
          : null;
      if (narrowed && !narrowed.length) continue;
      const found = await choiceRows(
        memoryOf(client, view, may, company, field),
        link < 0 ? null : link,
        narrowed,
        CHOICES_LIMIT,
      );
      if (!found || rows.length + found.length > CHOICES_LIMIT)
        return { kind: 'tooMany' };
      for (const one of found)
        rows.push({
          rowId: rowIdOf(fieldId, one.recordId),
          values: {
            [CHOICES.field]: fieldId,
            [CHOICES.about]:
              type === null || one.about === null
                ? null
                : `${type} ${one.about}`,
          },
        });
    }
    return {
      kind: 'rows',
      rows: only?.rowIds
        ? rows.filter(({ rowId }) => only.rowIds!.includes(rowId))
        : rows,
    };
  },
  shown: async (at, _sourceId, rows) => {
    const may = asked.get(at.view);
    if (!may) return new Map();
    const described = await describeChoices(
      at,
      may,
      rows.map(({ rowId }) => rowId),
    );
    return new Map(
      [...described].map(([rowId, one]) => [
        rowId,
        {
          [CHOICES.same]: one.same
            .map(({ name, value }) => `${name}: ${value}`)
            .join('; '),
          ...(one.stored
            ? {
                [CHOICES.choice]: one.choice,
                [CHOICES.times]: String(one.told.times),
                [CHOICES.last]: one.told.last,
                [CHOICES.by]: one.told.by,
                [CHOICES.next]: String(one.next),
              }
            : {
                [CHOICES.choice]: `${one.choice} (too far back: not counted and not proposed)`,
                [CHOICES.next]: 'false',
              }),
        },
      ]),
    );
  },
});
