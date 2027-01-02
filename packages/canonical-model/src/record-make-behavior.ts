/**
 * PICK-2: “make a record from another one”, taken apart, as the button
 * (`documentGenerations`, `target.kind: 'create'`) works today. Nothing runs from
 * here yet: tests alone reach it, and it ends at the same press as ever, whose
 * guards stay whole: once only, one company, the record as it was read, its
 * stage, the amount that somebody said yes to, and 100 lines at most.
 *
 * Two contracts say it (`act-behavior.ts`). The PRESS has the choices of the
 * button and what has to be there at all. A PIECE is one thing that the press
 * makes, a record or a line of it: which boxes it is made from, which of them it
 * cannot do without, and what is filled in. `makeRecord` puts the pieces together
 * from what was read; a test holds them against the rows that the button wrote.
 *
 * What a button asks of a design stands in `config-blocks-flow.ts` and is not
 * said again: `record-make-behavior.test.ts` holds the two side by side. No
 * record type, field or trade is known here.
 */
import {
  BehaviorRefusal,
  completeAct,
  type ActContract,
  type ActValue,
  type Behavior,
  type BehaviorValues,
  type ChosenBehaviors,
} from './act-behavior.js';
import type { Fill, Needed } from './config-contract.js';
import { dateTimeWriteAt } from './date-time-field.js';
import {
  createdLists,
  type DocumentGenerationCreateLines,
  type DocumentGenerationCreateMapping,
  type DocumentGenerationCreateTarget,
  type DocumentGenerationDeclaration,
} from './document-generation-schema.js';
import { DOCGEN_PER_LINE_CAP } from './document-generation.js';
import { mustBeGiven } from './older-may-lack.js';
import { active, rows, target } from './record-fact.js';

/** What the button says in a sentence of its own, all under one code. */
const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
/** What the save of the new record, or of its line, says. */
const MUST = 'MODULE_REQUIRED_FIELD_MISSING';
const MUST_LINK = 'MODULE_REQUIRED_RELATION_MISSING';
const BOUND = 'DOCGEN_TARGET_INVALID';

const named = { from: [], mayFail: false } as const;

/** The press itself: what its button chooses, and what has to be there. */
export const MAKE_RECORD: ActContract = {
  act: 'record.make',
  label: 'Make a record from another one',
  values: {
    record: 'the record it is pressed on',
    read: 'the record as it was read',
    line: 'a line to make one of',
    linked: 'a record that links here, in a stage that is asked for',
    short: 'a line that needs more than it has',
    // No page asks for it, so the check calls it a hidden must: it is one.
    calendar: 'the business calendar of the company',
  },
  always: [
    {
      id: 'core',
      label: 'Making a record',
      needs: [
        { value: 'record', refusal: BOUND },
        { value: 'read', refusal: BOUND },
      ],
      fills: [
        { value: 'record', with: 'thePage', ...named },
        { value: 'read', with: 'thePage', ...named },
      ],
    },
  ],
  choices: [
    {
      id: 'madeFor',
      label: 'What one is made for',
      width: 'recordType',
      answers: [
        { id: 'record', label: 'the record', runs: ['one'] },
        {
          id: 'line',
          label: 'each of its lines',
          needs: [{ value: 'line', refusal: SAID }],
          shows: [{ value: 'line', must: false }],
          runs: ['oneOfEach'],
        },
        {
          id: 'linked',
          label: 'each record that links here',
          needs: [{ value: 'linked', refusal: SAID }],
          shows: [{ value: 'linked', must: false }],
          runs: ['oneOfEach'],
        },
      ],
    },
    {
      id: 'again',
      label: 'How often',
      width: 'recordType',
      answers: [
        { id: 'once', label: 'once, as long as what it made is there' },
        { id: 'eachPress', label: 'at each press' },
      ],
    },
    {
      id: 'lines',
      label: 'Which lines the new one gets',
      width: 'recordType',
      answers: [
        { id: 'none', label: 'none' },
        { id: 'copied', label: 'a copy of each', runs: ['copies'] },
        {
          id: 'short',
          label: 'what its lines are short of',
          needs: [{ value: 'short', refusal: SAID }],
          shows: [{ value: 'short', must: false }],
          runs: ['copies'],
        },
        {
          id: 'own',
          label: 'one that is made from the record itself',
          runs: ['oneLine'],
        },
        {
          id: 'asItsOwnButton',
          label: 'those that the button of the linked one copies',
          runs: ['copies'],
        },
      ],
    },
    {
      id: 'moment',
      label: 'Whether the moment of the press is written down',
      width: 'recordType',
      answers: [
        { id: 'no', label: 'no' },
        {
          id: 'asTyped',
          label: 'yes, as somebody in the company would type it',
          needs: [{ value: 'calendar', refusal: SAID }],
          fills: [
            { value: 'calendar', with: 'theCalendar', from: [], mayFail: true },
          ],
          runs: ['stamps'],
        },
        { id: 'asItIs', label: 'yes, as it is', runs: ['stamps'] },
      ],
    },
  ],
  programs: ['one', 'oneOfEach', 'copies', 'oneLine', 'stamps'],
  impossible: [
    {
      when: { madeFor: ['line', 'linked'], again: ['eachPress'] },
      because: 'one of each is always made once (`once`, the executor)',
    },
    {
      when: { madeFor: ['linked'], lines: ['copied', 'short', 'own'] },
      because: 'the lines of a linked one are those of its own button',
    },
    {
      when: { madeFor: ['record', 'line'], lines: ['asItsOwnButton'] },
      because: 'there is no linked one',
    },
    {
      when: { madeFor: ['line'], lines: ['copied', 'short', 'own'] },
      because: 'one that is made of a line has no lines of its own',
    },
  ],
};

/** One thing that a press makes: a record, or a line of it. */
export interface Piece {
  /** What it needs, which boxes it is made from, and what is filled in. */
  readonly contract: ActContract;
  readonly entityId: string;
  /** Of a line: the link to its record. */
  readonly parentId?: string;
  /** Of a line: the list its lines are read from, and how. */
  readonly list?: DocumentGenerationCreateLines;
  readonly copies: readonly DocumentGenerationCreateMapping[];
  /** What is put in by itself, and the filler that says it. */
  readonly gives: readonly { readonly to: string; readonly with: string }[];
}
export interface RecordMaking {
  readonly label: string;
  readonly target: DocumentGenerationCreateTarget;
  /** The answers of this button, and no other. */
  readonly chosen: ChosenBehaviors;
  readonly record: Piece;
  readonly lines: readonly Piece[];
}

const live = (design: unknown, section: string) =>
  rows(design, section).filter(active);

/** What a design says of its boxes, as far as a piece asks it. */
function boxesOf(design: unknown) {
  const fields = new Map(
    live(design, 'fields').map((one) => [String(one.fieldId), one]),
  );
  const links = new Map(
    live(design, 'relations').map((one) => [String(one.relationId), one]),
  );
  const types = new Map(
    live(design, 'entities').map((one) => [String(one.entityId), one.label]),
  );
  const of = (id: string) => fields.get(id) ?? links.get(id);
  return {
    isLink: (id: string) => links.has(id),
    /** The type that a link stands on: of a list, its lines. */
    from: (id: string) => target(links.get(id)?.sourceEntity),
    /** A link is called by what it leads to. */
    label: (id: string): string =>
      String(
        fields.get(id)?.label ??
          types.get(target(links.get(id)?.targetEntity)) ??
          id,
      ),
    /** A record cannot be saved without it, so it is never empty. */
    isNeverEmpty: (id: string) =>
      fields.get(id)?.presence === 'required' ||
      links.get(id)?.required === true,
    isAsked: (id: string) => mustBeGiven(of(id)),
    answers: (id: string) =>
      rows(fields.get(id)?.fieldType, 'options')
        .filter(active)
        .map(({ optionId }) => String(optionId)),
  };
}
type Boxes = ReturnType<typeof boxesOf>;

/** What an answer becomes on the new record. */
const becomes = (to: string) => `${to}, as it becomes there`;
/** The unit of what this link leads to. */
const unitOf = (to: string) => `${to}, the unit of its own`;

function pieceOf(
  boxes: Boxes,
  {
    entityId,
    label,
    copies,
    gives = [],
    parentId,
    list,
    /** `ownLine`: none of its boxes may be empty, whatever the new line asks. */
    whole = false,
    unit,
  }: Pick<Piece, 'entityId' | 'copies'> &
    Partial<Pick<Piece, 'gives' | 'parentId' | 'list'>> & {
      readonly label: string;
      readonly whole?: boolean;
      readonly unit?: NonNullable<
        DocumentGenerationCreateTarget['ownLine']
      >['unit'];
    },
): Piece {
  const from = [
    ...new Set([
      ...copies.map((one) => one.from),
      ...(unit ? [unit.itemRelationId] : []),
    ]),
  ];
  const needs: Needed[] = [];
  const fills: Fill[] = gives.map((one) => ({
    value: one.to,
    with: one.with,
    ...named,
  }));
  const values: Record<string, ActValue> = Object.fromEntries(
    [...from, ...gives.map(({ to }) => to)].map((id) => [id, boxes.label(id)]),
  );
  for (const id of from) {
    const into = copies.find((one) => one.from === id && boxes.isAsked(one.to));
    if (whole || into)
      needs.push({
        value: id,
        refusal: whole ? SAID : boxes.isLink(into!.to) ? MUST_LINK : MUST,
      });
  }
  // `becomes`, `NO_PARTNER`: an answer that came after the button has none.
  for (const { from: id, to, options } of copies) {
    if (!options) continue;
    const known = new Set(options.map((one) => one.from));
    values[becomes(to)] =
      `what ${boxes.label(id)} becomes for ${boxes.label(to)}`;
    needs.push({
      value: becomes(to),
      refusal: SAID,
      neededWhen: [{ value: id, filled: true }],
    });
    fills.push({
      value: becomes(to),
      with: becomes(to),
      from: [id],
      mayFail: boxes.answers(id).some((answer) => !known.has(answer)),
    });
  }
  if (unit) {
    const value = unitOf(unit.itemRelationId);
    values[value] =
      `the unit that ${boxes.label(unit.itemRelationId)} is counted in`;
    needs.push({ value, refusal: SAID });
    fills.push({
      value,
      with: 'unitOfIt',
      from: [unit.itemRelationId],
      mayFail: !boxes.isNeverEmpty(unit.baseUnitFieldId),
    });
  }
  const piece: Behavior = {
    id: 'piece',
    label,
    needs,
    shows: from.map((value) => ({
      value,
      must: boxes.isNeverEmpty(value),
      empty: 'nothing is copied',
      usedBy: 'piece',
    })),
    fills,
  };
  return {
    contract: {
      ...{ act: 'record.make/piece', label, values },
      ...{ always: [piece], choices: [] },
    },
    entityId,
    ...(parentId ? { parentId } : {}),
    ...(list ? { list } : {}),
    copies,
    gives: [
      ...gives,
      ...(unit
        ? [{ to: unit.toFieldId, with: unitOf(unit.itemRelationId) }]
        : []),
    ],
  };
}

const isCompanyOwn = (entityId: string) => /:entity\.custom_/u.test(entityId);

/** `ownButton` (`docgen-copied-lines.ts`): the buttons of the linked type that make
 * the same and copy into the first one's table, and what they bring along. */
function buttonsOfTheLinked(
  design: unknown,
  linked: string,
  goal: DocumentGenerationCreateTarget,
) {
  const all = (
    live(
      design,
      'documentGenerations',
    ) as unknown as readonly DocumentGenerationDeclaration[]
  ).flatMap(({ sourceEntityId, target: made }) =>
    sourceEntityId === linked &&
    made.kind === 'create' &&
    made.entityId === goal.entityId &&
    !made.perLine &&
    !made.perLinked &&
    createdLists(made).length
      ? [made]
      : [],
  );
  const table = all[0] && createdLists(all[0])[0]!.toRelationId;
  const own = all.filter((made) =>
    createdLists(made).some(({ toRelationId }) => toRelationId === table),
  );
  const mapped = new Set(goal.header.map(({ to }) => to));
  return {
    header: own
      .flatMap(({ header }) => header)
      .filter(({ to }) => !mapped.has(to) && mapped.add(to)),
    lists: own.flatMap(createdLists),
  };
}

/** What a button that makes a record chooses, and the pieces it makes. */
export function recordMakingOf(design: unknown, button: unknown): RecordMaking {
  const { label, target: goal } = button as DocumentGenerationDeclaration;
  if (goal.kind !== 'create')
    throw new TypeError(`“${label}” makes no record: ${goal.kind}`);
  const boxes = boxesOf(design);
  const each = goal.perLinked ?? goal.perLine;
  const own = goal.perLinked
    ? buttonsOfTheLinked(design, boxes.from(goal.perLinked.relationId), goal)
    : undefined;
  const lists = own?.lists ?? createdLists(goal);
  const typed = goal.stampFieldIds?.length && isCompanyOwn(goal.entityId);
  return {
    label,
    target: goal,
    chosen: {
      madeFor: goal.perLinked ? 'linked' : goal.perLine ? 'line' : 'record',
      again: each ? 'once' : goal.repeat,
      lines: own
        ? lists.length
          ? 'asItsOwnButton'
          : 'none'
        : goal.ownLine
          ? 'own'
          : lists.some(({ shortfall }) => shortfall)
            ? 'short'
            : lists.length
              ? 'copied'
              : 'none',
      moment: typed ? 'asTyped' : goal.stampFieldIds?.length ? 'asItIs' : 'no',
    },
    record: pieceOf(boxes, {
      entityId: goal.entityId,
      label: `“${label}”`,
      copies: [...goal.header, ...(own?.header ?? [])],
      gives: [
        ...(goal.backLinkRelationId
          ? [{ to: goal.backLinkRelationId, with: 'whatItIsMadeFor' }]
          : []),
        ...(goal.stampFieldIds ?? []).map((to) => ({ to, with: 'theMoment' })),
        ...(goal.mark ? [{ to: goal.mark.fieldId, with: 'theMark' }] : []),
      ],
    }),
    lines: [
      ...lists.map((list) =>
        pieceOf(boxes, {
          entityId: boxes.from(list.toRelationId),
          label: `a line of “${label}”`,
          ...{ parentId: list.toRelationId, list, copies: list.map },
          gives: [
            ...(list.shortfall
              ? [{ to: list.shortfall.toFieldId, with: 'whatIsShort' }]
              : []),
            ...(list.backLinkRelationId
              ? [{ to: list.backLinkRelationId, with: 'theLineItIsOf' }]
              : []),
          ],
        }),
      ),
      ...(goal.ownLine
        ? [
            pieceOf(boxes, {
              entityId: boxes.from(goal.ownLine.toRelationId),
              label: `the line of “${label}”`,
              parentId: goal.ownLine.toRelationId,
              ...{ copies: goal.ownLine.map, whole: true },
              unit: goal.ownLine.unit,
            }),
          ]
        : []),
    ],
  };
}

/** The pieces in the order in which they ask: the line that is made from the
 * record itself before the record, and the lines that are copied after it. */
export const inTheirOrder = ({
  record,
  lines,
}: RecordMaking): readonly Piece[] => [
  ...lines.filter(({ list }) => !list),
  record,
  ...lines.filter(({ list }) => list),
];

// ------------------------------------------------------------- at the press

/** A record as it was read: what is in its boxes, by field or link. */
export interface ReadRecord {
  readonly recordId: string;
  readonly values: BehaviorValues;
}
/** What the act has to know; each is read once, as the person who presses. */
export interface ReadForMaking {
  readonly record: ReadRecord;
  /** The live lines of a record, by the link they hang on, in their order. */
  readonly linesOf: (
    relationId: string,
    recordId: string,
  ) => Promise<readonly ReadRecord[]>;
  /** Of `perLine` and `perLinked`: those that have none yet. */
  readonly each: () => Promise<readonly ReadRecord[]>;
  /** One value of the record that this link leads to. */
  readonly ofLinked: (
    relationId: string,
    recordId: string,
    fieldId: string,
  ) => Promise<unknown>;
  readonly zone: () => Promise<string | undefined>;
  readonly now: () => string;
}
export interface MadeLine {
  readonly entityId: string;
  readonly parentId: string;
  readonly values: BehaviorValues;
}
/** What will stand there, without what is new by nature: its ID and number. */
export interface MadeRecord {
  readonly madeFor: string;
  readonly entityId: string;
  readonly values: BehaviorValues;
  readonly lines: readonly MadeLine[];
}

const isEmpty = (value: unknown) =>
  value === undefined || value === null || value === '';
const isBlank = (value: unknown) =>
  typeof value === 'string' && value !== '' && value.trim() === '';
const DECIMAL = /^(-?)(\d+)(?:\.(\d+))?$/u;
/** One written number less another, exactly; an empty one counts as nothing. */
export function lessWritten(one: unknown, other: unknown): string {
  const parts = [one, other].map((value) => {
    const found = DECIMAL.exec(isEmpty(value) ? '0' : String(value));
    if (!found) throw new TypeError(`${String(value)} is no written number`);
    return found;
  });
  const scale = Math.max(...parts.map((found) => found[3]?.length ?? 0));
  const [a, b] = parts.map(
    ([, sign, front, back = '']) =>
      BigInt(front! + back.padEnd(scale, '0')) * (sign ? -1n : 1n),
  ) as [bigint, bigint];
  const left = a - b;
  const digits = String(left < 0n ? -left : left).padStart(scale + 1, '0');
  const back = scale ? digits.slice(-scale).replace(/0+$/u, '') : '';
  const front = scale ? digits.slice(0, -scale) : digits;
  return `${left < 0n ? '-' : ''}${front}${back ? `.${back}` : ''}`;
}
const isAbove = (one: unknown, other: unknown) => {
  const left = lessWritten(one, other);
  return left !== '0' && !left.startsWith('-');
};

/** One piece from what its boxes hold: asked, filled in, and put in its place. */
async function put(
  piece: Piece,
  from: BehaviorValues,
  fillers: Readonly<Record<string, () => unknown>>,
): Promise<BehaviorValues> {
  const boxes = (piece.contract.always[0]!.shows ?? []).map(
    ({ value }) => value,
  );
  const given = Object.fromEntries(boxes.map((id) => [id, from[id]]));
  // A must takes nothing but spaces for empty, as the save does. Where the button
  // itself asks (`ownLine`) they are something, and are copied.
  const asked =
    piece.parentId && !piece.list
      ? Object.fromEntries(
          Object.entries(given).map(([id, is]) => [
            id,
            isBlank(is) ? [is] : is,
          ]),
        )
      : given;
  const values = await completeAct(piece.contract, {}, asked, {
    ...fillers,
    ...Object.fromEntries(
      piece.copies.flatMap(({ from: id, to, options }) =>
        options
          ? [
              [
                becomes(to),
                () => options.find((one) => one.from === given[id])?.to,
              ] as const,
            ]
          : [],
      ),
    ),
  });
  const made: Record<string, unknown> = {};
  for (const { from: id, to, options } of piece.copies) {
    const value = options ? values[becomes(to)] : given[id];
    if (!isEmpty(value)) made[to] = value;
  }
  for (const { to, with: by } of piece.gives) {
    const value = values[to] ?? values[by];
    if (!isEmpty(value)) made[to] = value;
  }
  return made;
}

/** Everything that the press makes, worked out from what was read. Something
 * missing is refused by its name, before anything is made. Of many lines, the
 * first ones are done, and the next press takes more. */
export async function makeRecord(
  making: RecordMaking,
  read: ReadForMaking,
): Promise<readonly MadeRecord[]> {
  const { target: goal, chosen } = making;
  const ofEach = chosen.madeFor !== 'record';
  const open = ofEach ? await read.each() : [read.record];
  const each =
    chosen.madeFor === 'line' ? open.slice(0, DOCGEN_PER_LINE_CAP) : open;
  const zone = chosen.moment === 'asTyped' ? await read.zone() : undefined;
  const from = new Map<string, readonly ReadRecord[]>();
  for (const { recordId } of chosen.lines === 'own' ? [] : each)
    for (const { list } of making.lines) {
      const key = `${list!.fromRelationId} ${recordId}`;
      from.set(key, await read.linesOf(list!.fromRelationId, recordId));
    }
  const taken = (list: DocumentGenerationCreateLines, recordId: string) =>
    from.get(`${list.fromRelationId} ${recordId}`)!.filter(
      ({ values }) =>
        // `only`: what stands in none of the lists is left, and that is said.
        (!list.only ||
          list.only.optionIds.includes(String(values[list.only.fieldId]))) &&
        (!list.shortfall ||
          isAbove(
            values[list.shortfall.neededFieldId],
            values[list.shortfall.haveFieldId],
          )),
    );
  // A linked one without a line to copy is left out, and that is said.
  const some = each.filter(
    ({ recordId }) =>
      chosen.lines !== 'asItsOwnButton' ||
      making.lines.some(({ list }) => taken(list!, recordId).length),
  );
  const first = some[0]?.recordId;
  await completeAct(
    MAKE_RECORD,
    chosen,
    {
      ...(chosen.madeFor === 'line' ? { line: first } : {}),
      ...(chosen.madeFor === 'linked' ? { linked: first } : {}),
      ...(chosen.lines === 'short'
        ? {
            short: each
              .flatMap(({ recordId }) =>
                making.lines.flatMap(({ list }) => taken(list!, recordId)),
              )
              .map(({ recordId }) => recordId)[0],
          }
        : {}),
    },
    { thePage: () => read.record.recordId, theCalendar: () => zone },
  );
  const now = read.now();
  const all: MadeRecord[] = [];
  for (const one of some) {
    const unit = goal.ownLine?.unit;
    const own = making.lines.find(({ list }) => !list);
    const ownLine =
      own &&
      (await put(own, one.values, {
        unitOfIt: () =>
          isEmpty(one.values[unit!.itemRelationId])
            ? undefined
            : read.ofLinked(
                unit!.itemRelationId,
                String(one.values[unit!.itemRelationId]),
                unit!.baseUnitFieldId,
              ),
      }));
    const values = await put(
      making.record,
      // A box of the line, or of the linked one, where it has it, and else one
      // of the record itself: no two types share the name of a box.
      ofEach ? { ...read.record.values, ...one.values } : one.values,
      {
        whatItIsMadeFor: () =>
          chosen.madeFor === 'linked' ? one.recordId : read.record.recordId,
        theMoment: () => (zone ? dateTimeWriteAt(now, zone) : now),
        theMark: () => goal.mark!.optionId,
      },
    );
    const lines: MadeLine[] = [];
    for (const piece of making.lines) {
      const line = {
        entityId: piece.entityId,
        parentId: piece.parentId!,
      };
      const { list } = piece;
      if (!list) {
        lines.push({ ...line, values: ownLine! });
        continue;
      }
      for (const row of taken(list, one.recordId)) {
        // `unitProblem`: the new line counts in the unit of its item, and no
        // other is turned into it.
        if (list.unit) {
          const item = row.values[list.unit.itemFieldId];
          const unit = isEmpty(item)
            ? undefined
            : await read.ofLinked(
                list.unit.itemFieldId,
                String(item),
                list.unit.baseUnitFieldId,
              );
          if (isEmpty(unit) || row.values[list.unit.fromFieldId] !== unit)
            throw new BehaviorRefusal(
              SAID,
              list.unit.fromFieldId,
              'The line is not counted in the unit of its item.',
            );
        }
        lines.push({
          ...line,
          values: await put(piece, row.values, {
            whatIsShort: () =>
              lessWritten(
                row.values[list.shortfall!.neededFieldId],
                row.values[list.shortfall!.haveFieldId],
              ),
            theLineItIsOf: () => row.recordId,
          }),
        });
      }
    }
    all.push({
      madeFor: one.recordId,
      entityId: making.record.entityId,
      values,
      lines,
    });
  }
  return all;
}
