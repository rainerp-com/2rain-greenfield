/**
 * PICK-2: “move lines to another record”, taken apart, as the button
 * (`documentGenerations`, `target.kind: 'moveLines'`) works today. Nothing runs
 * from here yet: tests alone reach it, and it ends at the same press as ever,
 * whose guards stay whole: what was read first is what is moved, all of it or
 * none, under the locks of both records and every line; whoever presses may see
 * and edit each line; the stage in which the button is there; 500 lines of a
 * record at most; no record comes to contain itself.
 *
 * The same lines move: each gets another record and the next number there, and
 * stays what it is, so whatever names it goes on naming it. Lines that name one of
 * them go along. Into a new record: that is made by its type's own action, from
 * what both must have alike, what the button copies and what the type needs.
 *
 * What a button asks of a design stands in `line-move.ts` and
 * `config-blocks-flow.ts` and is not said again. What stands on a line or on its
 * record is told by whoever reads it (`holds`, `stays`, `held`): the engines that
 * keep time, stock, bills or signatures are not known here. Taking the last move
 * back, which the same button does as well, is not described here.
 */
import {
  completeAct,
  type ActContract,
  type BehaviorValues,
} from './act-behavior.js';
import type { DocumentGenerationDeclaration } from './document-generation-schema.js';
import {
  boundLineMoves,
  LINE_MOVE_CAP,
  lineTablesOf,
  type LineMoveDeclaration,
} from './line-move.js';
import { mustBeGiven } from './older-may-lack.js';
import { active, rows, target } from './record-fact.js';

/** What the button says in a sentence of its own, all under one code. */
const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
const BOUND = 'DOCGEN_TARGET_INVALID';
const found = { from: ['ticked'], mayFail: true } as const;
const another = { into: ['another'] } as const;

/** The press: where the lines go, and what has to be so, in the order of asking. */
export const MOVE_LINES: ActContract = {
  act: 'record.moveLines',
  label: 'Move lines to another record',
  values: {
    record: 'the record whose lines they are',
    read: 'both records and their lines, as they were read',
    ticked: 'the lines that are ticked',
    here: 'each ticked line on this record',
    few: 'a hundred lines at most, with those that go along',
    other: 'the record that they go to',
    open: 'a record that is open for lines of this one',
    still: 'records whose lines may leave and come',
    free: 'lines that nothing holds where they are',
    room: 'room among the lines that a total of the other record counts',
    name: 'the name of the new record',
  },
  always: [
    {
      id: 'core',
      label: 'Moving lines',
      needs: [
        { value: 'record', refusal: BOUND },
        { value: 'read', refusal: BOUND },
        { value: 'ticked', refusal: SAID },
        { value: 'here', refusal: SAID },
        { value: 'few', refusal: SAID },
        { value: 'other', refusal: SAID, when: another },
        { value: 'open', refusal: SAID, when: another },
        { value: 'still', refusal: SAID },
        { value: 'free', refusal: SAID },
        { value: 'room', refusal: SAID, when: another },
      ],
      shows: [{ value: 'ticked', must: true }],
      fills: [
        { value: 'record', with: 'thePage', from: [], mayFail: false },
        { value: 'read', with: 'thePage', from: [], mayFail: false },
        { value: 'here', with: 'theirLines', ...found },
        { value: 'few', with: 'howMany', ...found },
        {
          ...{ value: 'open', with: 'howItStands', mayFail: true },
          ...{ from: ['other'], when: another },
        },
        { value: 'still', with: 'whatHoldsThem', from: [], mayFail: true },
        { value: 'free', with: 'whatHoldsALine', ...found },
        {
          ...{ value: 'room', with: 'whatItCounts', mayFail: true },
          ...{ from: ['ticked', 'other'], when: another },
        },
      ],
      runs: ['move'],
    },
  ],
  choices: [
    {
      id: 'into',
      label: 'Where they go',
      width: 'press',
      answers: [
        {
          id: 'another',
          label: 'to another record of the type',
          shows: [{ value: 'other', must: true }],
        },
        {
          id: 'new',
          label: 'into a new one',
          needs: [{ value: 'name', refusal: SAID }],
          shows: [{ value: 'name', must: true }],
          runs: ['make'],
        },
      ],
    },
  ],
  programs: ['move', 'make'],
};

/** A table of lines that move: those that are ticked, or that go along. */
export interface MovingTable {
  readonly relationId: string;
  readonly entityId: string;
  /** Of lines that go along: the link that names the line they belong to. */
  readonly by?: string;
  /** The most of them that a total of the record counts. */
  readonly most?: number;
}
export interface LineMoving {
  readonly label: string;
  readonly entityId: string;
  /** Both records have to stand in one of these; none: wherever they stand. */
  readonly stages?: readonly string[];
  /** The ticked ones first. */
  readonly tables: readonly MovingTable[];
  /** What both must have alike; `filled`: and not empty, because one without is
   * like no other. */
  readonly alike: readonly { readonly id: string; readonly filled: boolean }[];
  /** What a new one takes over, and the box that its name is typed into. */
  readonly copies: readonly string[];
  readonly name: string;
}

const live = (design: unknown, section: string) =>
  rows(design, section).filter(active);

/** What lines work out from their record: with another value there, the same line
 * would come to another amount. */
function readOfTheRecord(
  design: unknown,
  parents: ReadonlySet<string>,
): readonly string[] {
  const read = (term: unknown): readonly string[] => {
    if (!term || typeof term !== 'object') return [];
    const { kind, relationIds, fieldId } = term as Record<string, unknown>;
    return [
      ...(kind === 'path' && parents.has((relationIds as string[])[0]!)
        ? [String(fieldId)]
        : []),
      ...Object.values(term).flatMap(read),
    ];
  };
  return live(design, 'derivedDecimals').flatMap(({ expression }) =>
    read(expression),
  );
}

/** What a button that moves lines chooses, and what both records are asked. */
export function lineMovingOf(design: unknown, button: unknown): LineMoving {
  const one = button as DocumentGenerationDeclaration;
  if (one.target.kind !== 'moveLines')
    throw new TypeError(`“${one.label}” moves no lines: ${one.target.kind}`);
  const { sourceEntityId } = one;
  const [bound] = boundLineMoves(design, [one]) as readonly [
    LineMoveDeclaration,
  ];
  const { linesRelationId, along = [], agreeIds, copyIds = [] } = bound.target;
  const own = (section: 'fields' | 'relations', by: string) =>
    live(design, section).filter((row) => target(row[by]) === sourceEntityId);
  const links = own('relations', 'sourceEntity');
  const parties = new Set(
    links
      .filter(({ targetEntity }) =>
        /:entity\.party$/u.test(target(targetEntity)),
      )
      .map(({ relationId }) => String(relationId)),
  );
  const tables = lineTablesOf(design, sourceEntityId);
  const alike = [
    ...new Set([
      ...agreeIds!,
      ...readOfTheRecord(
        design,
        new Set(tables.map(({ relationId }) => relationId)),
      ),
    ]),
  ];
  const [name] = live(design, 'queries')
    .filter(
      (query) =>
        query.queryType === 'resolve' &&
        target(query.sourceEntity) === sourceEntityId,
    )
    .flatMap((query) => rows(query, 'resolveMatchKeys'))
    .filter(({ authority }) => authority === 'advisory')
    .sort((a, b) => Number(a.orderKey) - Number(b.orderKey));
  const title = target(name?.field);
  const worked = new Set(
    ['derivedDecimals', 'derivedTotals', 'rollups'].flatMap((section) =>
      live(design, section).map(({ fieldId }) => fieldId),
    ),
  );
  return {
    label: one.label,
    entityId: sourceEntityId,
    ...(one.gateStateIds ? { stages: one.gateStateIds } : {}),
    tables: [{ relationId: linesRelationId }, ...along].map((table) => {
      const { relationId } = table;
      const most = live(design, 'rollups')
        .filter((total) => total.relationId === relationId)
        .map(({ maximumLines }) => Number(maximumLines));
      return {
        relationId,
        entityId: tables.find((each) => each.relationId === relationId)!
          .entityId,
        ...('byRelationId' in table ? { by: table.byRelationId } : {}),
        ...(most.length ? { most: Math.min(...most) } : {}),
      };
    }),
    alike: alike.map((id) => ({ id, filled: parties.has(id) })),
    copies: [
      ...new Set([
        ...alike,
        ...copyIds,
        ...own('fields', 'entity')
          .filter(mustBeGiven)
          .map(({ fieldId }) => String(fieldId)),
        ...links
          .filter(mustBeGiven)
          .map(({ relationId }) => String(relationId)),
      ]),
    ].filter((id) => id !== title && !worked.has(id)),
    name: title,
  };
}

// ------------------------------------------------------------- at the press

/** A live line as it was read. */
export interface ReadLine {
  readonly recordId: string;
  readonly relationId: string;
  /** Of one that goes along: the line that it names. */
  readonly by?: string | null;
  /** Something stands on it that holds it where it is, and its press with it. */
  readonly holds: boolean;
  /** It was booked where it is: a ticked one stops the press, and one that would
   * go along is left behind. */
  readonly stays: boolean;
}
export interface ReadBox {
  readonly recordId: string;
  readonly company: string;
  readonly stage: string | null;
  readonly values: BehaviorValues;
  /** The live lines of each table, in their order. */
  readonly lines: readonly ReadLine[];
  /** The highest number that a line of this table ever had, also one that is
   * gone: no number of a record ever means two lines. */
  readonly highest: Readonly<Record<string, string | undefined>>;
  /** Something stands on the record itself that covers all its lines. */
  readonly held: boolean;
}
export interface ReadForMoving {
  readonly record: ReadBox;
  readonly ticked: readonly string[];
  /** To another record, as it was chosen; none of that name: undefined. */
  readonly other?: { readonly chosen: string; readonly read?: ReadBox };
  /** Into a new one: its name as it was typed. */
  readonly name?: unknown;
}
export interface MovedLine {
  readonly recordId: string;
  readonly relationId: string;
  readonly number: string;
}
export interface LinesMoved {
  /** The record that they go to; none: the new one. */
  readonly into?: string;
  /** What a new one says, before anything that its own action puts in. */
  readonly made?: BehaviorValues;
  readonly lines: readonly MovedLine[];
  /** Lines that would go along, and are left where they were booked. */
  readonly left: readonly string[];
}

const isEmpty = (value: unknown) =>
  value === undefined || value === null || value === '';
/** The next whole number after the highest that there was. */
const after = (highest: string | undefined): bigint =>
  BigInt(/^\d+/u.exec(highest ?? '')?.[0] ?? '0') + 1n;

/** Every line that moves and where to, worked out from what was read. Something
 * that is not so is refused by its name, before anything is moved. */
export async function moveLines(
  moving: LineMoving,
  { record, ticked, other, name }: ReadForMoving,
): Promise<LinesMoved> {
  const [main] = moving.tables;
  const picked = new Set(ticked);
  const chosen = record.lines.filter(
    (line) => line.relationId === main!.relationId && picked.has(line.recordId),
  );
  const concerned = [
    ...chosen,
    ...moving.tables
      .slice(1)
      .flatMap(({ relationId }) =>
        record.lines.filter(
          (line) =>
            line.relationId === relationId && picked.has(String(line.by)),
        ),
      ),
  ];
  const goes = concerned.filter((line) => !line.stays);
  const there = other?.read;
  const isOpen = (one: ReadBox) =>
    one.recordId !== record.recordId &&
    one.company === record.company &&
    (!moving.stages || moving.stages.includes(one.stage ?? '')) &&
    moving.alike.every(({ id, filled }) => {
      const [here, its] = [record.values[id], one.values[id]];
      return isEmpty(here) || isEmpty(its)
        ? !filled && isEmpty(here) && isEmpty(its)
        : here === its;
    });
  const isFull = (one: ReadBox) =>
    moving.tables.some(({ relationId, most }) => {
      const of = (all: readonly ReadLine[]) =>
        all.filter((line) => line.relationId === relationId).length;
      return most !== undefined && of(one.lines) + of(goes) > most;
    });
  await completeAct(
    MOVE_LINES,
    { into: other ? 'another' : 'new' },
    { ticked, ...(other ? { other: other.chosen } : { name }) },
    {
      thePage: () => record.recordId,
      theirLines: () => (chosen.length === picked.size ? 'each' : undefined),
      howMany: () => (concerned.length <= LINE_MOVE_CAP ? 'few' : undefined),
      howItStands: () => (there && isOpen(there) ? 'open' : undefined),
      whatHoldsThem: () => (record.held || there?.held ? undefined : 'nothing'),
      whatHoldsALine: () =>
        concerned.some(
          (line) =>
            line.holds || (line.stays && line.relationId === main!.relationId),
        )
          ? undefined
          : 'nothing',
      whatItCounts: () => (there && isFull(there) ? undefined : 'room'),
    },
  );
  const next = new Map(
    moving.tables.map(({ relationId }) => [
      relationId,
      after(there?.highest[relationId]),
    ]),
  );
  return {
    ...(there
      ? { into: there.recordId }
      : {
          made: {
            ...Object.fromEntries(
              moving.copies.flatMap((id) =>
                isEmpty(record.values[id]) ? [] : [[id, record.values[id]]],
              ),
            ),
            [moving.name]: String(name).trim(),
          },
        }),
    lines: goes.map(({ recordId, relationId }) => {
      const number = next.get(relationId)!;
      next.set(relationId, number + 1n);
      return { recordId, relationId, number: String(number) };
    }),
    left: concerned.filter((line) => line.stays).map((one) => one.recordId),
  };
}
