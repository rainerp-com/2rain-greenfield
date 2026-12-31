/**
 * CHECK-MACHINE-1, the making: a small world from a number, out of the blocks
 * that the check of a set-up knows (`config-check.ts`), as ordinary changes of
 * Customize. The same number gives the same world. A world is a list of parts
 * that name each other by plain words; `changesOf` writes them as the changes an
 * owner sends, under names of their own, so that many worlds stand in one
 * application and never touch. `smallerOnes` takes parts away.
 *
 * Nothing here knows what is right or wrong, and no design of a reader is in it.
 */
import type { CheckInput } from '../../packages/canonical-model/src/config-check.js';
import type { Row } from './company-rule-fixture.js';
import {
  button,
  check,
  compare,
  entity,
  field,
  fixed,
  id,
  lines,
  link,
  operation,
  own,
  relation,
  role,
  stages,
  type,
  V,
  waits,
  whole,
} from './config-made-up.js';

export type BoxKind =
  'text' | 'number' | 'decimal' | 'choice' | 'yesNo' | 'date';
export interface Box {
  readonly name: string;
  readonly kind: BoxKind;
  readonly must?: true;
}
export const ANSWERS = ['Left', 'Right', 'Off'] as const;
export const STAGES = ['One', 'Two', 'Three', 'Four'] as const;
export type Stage = (typeof STAGES)[number];
export type Move = readonly [from: Stage, to: Stage];

/** What an action waits for. `link` is always a link of the own record, but in
 * `linkedHereIn`, where it is that of `from`. */
export type Ask =
  | { ask: 'linkedIn'; link: string; stages: Stage[]; emptyGoes?: true }
  | { ask: 'hasLine' }
  | { ask: 'linesIn'; box: string; answers: string[]; noneGoes?: true }
  | {
      ask: 'linkedHereIn';
      from: string;
      link: string;
      stages: Stage[];
      noneGoes?: true;
    }
  | { ask: 'textGiven' | 'numberGiven'; box: string }
  | { ask: 'noOther'; box: string; stages: Stage[] }
  | { ask: 'linkedActive'; link: string; box?: string; answer?: string }
  | {
      ask: 'linksAgree';
      link: string;
      theirs: string;
      own: string;
      saves?: true;
    }
  | {
      ask: 'whenThen';
      box: string;
      answer: string;
      then:
        | { is: 'box'; box: string }
        | { is: 'link'; link: string }
        | { is: 'stage'; link: string; stages: Stage[] };
    };
/** A condition on values, at a save or at an action. */
export type Test =
  | {
      test: 'number';
      box: string;
      than: 'greaterThan' | 'lessThan' | 'equal';
      by: number;
    }
  /** `not`: any other answer, or none. */
  | { test: 'answer'; box: string; answer: string; not?: true }
  | { test: 'answerOr'; box: string; answer: string; or: string }
  | { test: 'ifThen'; box: string; then: string }
  | { test: 'order'; box: string; below: string }
  | {
      test: 'linkedNumber';
      link: string;
      box: string;
      than: 'greaterThan' | 'lessThan';
      by: number;
    }
  | { test: 'linkedStage'; link: string; stage: Stage };
export type Put =
  { put: 'fixed'; value: string } | { put: 'yes' } | { put: 'today' };
export type Does =
  { does: 'move'; move: Move } | { does: 'set'; box: string; value: Put };
export type Part =
  | { part: 'type'; type: string; boxes: Box[] }
  | { part: 'link'; type: string; to: string; must?: true }
  | { part: 'lines'; type: string; boxes: Box[] }
  | { part: 'stages'; type: string; moves: Move[]; locked: Stage[] }
  | { part: 'editable'; type: string; stages: Stage[] }
  | { part: 'once'; type: string; box: string }
  | {
      part: 'worked';
      type: string;
      box: string;
      from: string;
      how: 'capitals' | 'answer';
    }
  | {
      part: 'count';
      type: string;
      over: string;
      link: string;
      stages?: Stage[];
      most?: number;
      than: 'greaterThan' | 'lessThan';
      by: number;
      move: Move;
    }
  | { part: 'waits'; type: string; move: Move; asks: Ask; warns?: true }
  | { part: 'check'; type: string; at: 'save' | Move; test: Test }
  | {
      part: 'step';
      type: string;
      move: Move;
      link: string;
      does: Does;
      goesOn?: true;
    }
  | {
      part: 'button';
      from: string;
      to: string;
      copies: (readonly [from: string, to: string])[];
      at?: Stage[];
      marks?: readonly [box: string, answer: string];
      lines?: true;
      /** An action of the record presses it by itself; and then a day of the
       * record is written on the new one. */
      by?: Move;
      day?: readonly [from: string, to: string];
    }
  | {
      part: 'later';
      type: string;
      link: string;
      stages?: Stage[];
    }
  | {
      part: 'kept';
      type: string;
      link: string;
      whileIn: Stage[];
      stages: Stage[];
    }
  | { part: 'role'; role: string; takes: string[] }
  | { part: 'ownLines'; role: string; type: string }
  | { part: 'hidden'; role: string; type: string; box: string }
  | {
      part: 'yes';
      type: string;
      on: Move | { changesIn: Stage[] };
      role: string;
      steps?: number;
      aboveOnly?: readonly [box: string, by: number];
    };
export interface World {
  readonly parts: readonly Part[];
  /** Who works there: roles. Absent: an owner, and somebody for each role. */
  readonly staff?: readonly string[];
}

// ------------------------------------------------------------------- names

const WORDS = { a: 'Falo', b: 'Rime', c: 'Tuka' } as const;
/** 0, 1, 2 … as letters: a name takes no digit where a check looks at it. */
export const tagOf = (number: number): string => {
  let tag = '';
  for (let left = number; ; left = Math.floor(left / 26) - 1) {
    tag = String.fromCharCode(97 + (left % 26)) + tag;
    if (left < 26) return tag;
  }
};
const slug = (label: string) => label.toLowerCase().replaceAll(' ', '_');
export const linesOf = (one: string) => `${one}_lines`;
const ownerOf = (one: string) => one.replace(/_lines$/u, '');
export const isLines = (one: string) => one.endsWith('_lines');
export const moveName = ([from, to]: Move) => `${from} to ${to.toLowerCase()}`;
/** The IDs of a world under one tag. */
export const namesOf = (tag: string) => {
  const word = (one: string) =>
    `${WORDS[ownerOf(one) as keyof typeof WORDS]}${tag}`;
  const local = (one: string) =>
    `${slug(word(one))}${isLines(one) ? '_lines' : ''}`;
  const linkName = (to: string) =>
    to === 'parent' ? to : WORDS[to as keyof typeof WORDS].toLowerCase();
  return {
    word,
    local,
    entity: (one: string) => entity(local(one)),
    box: (one: string, box: string) => field(`${local(one)}_${slug(box)}`),
    link: (one: string, to: string) =>
      relation(`${local(one)}_${linkName(to)}`),
    answer: (one: string, box: string, answer: string) =>
      id(`option.custom_${local(one)}_${slug(box)}_${slug(answer)}`),
    stage: (one: string, stage: string) =>
      id(`state.custom_${local(one)}_${slug(stage)}`),
    move: (one: string, move: Move) =>
      `${local(one)}_action_${slug(moveName(move))}`,
    transition: (one: string, move: Move) =>
      id(`transition.custom_${local(one)}_${slug(moveName(move))}`),
    sets: (one: string, to: string) => `${local(one)}_set_${linkName(to)}`,
    makes: (from: string, to: string) => `${local(from)}_${local(to)}_generate`,
    role: (one: string) => `${slug(one)}-${tag}`,
    roleLabel: (one: string) => `${one} ${tag}`,
  };
};
export type Names = ReturnType<typeof namesOf>;

// ----------------------------------------------------- what stands on what

const isMove = (value: unknown): value is Move => Array.isArray(value);
const m = (one: string, [from, to]: Move) => `move ${one} ${from}>${to}`;
const s = (one: string, stage: string) => `stage ${one} ${stage}`;
const b = (one: string, box: string) => `box ${one} ${box}`;
const l = (one: string, to: string) => `link ${one} ${to}`;
/** What a part brings, in words others name it by. */
function brings(part: Part): string[] {
  switch (part.part) {
    case 'type':
    case 'lines': {
      const one = part.part === 'lines' ? linesOf(part.type) : part.type;
      return [
        `type ${one}`,
        ...part.boxes.map((box) => b(one, box.name)),
        ...(part.part === 'lines' ? [l(one, 'parent')] : [b(one, 'Name')]),
      ];
    }
    case 'link':
      return [l(part.type, part.to)];
    case 'stages':
      return [
        ...part.moves.map((move) => m(part.type, move)),
        ...new Set(part.moves.flat().map((one) => s(part.type, one))),
      ];
    case 'role':
      return [`role ${part.role}`];
    case 'button':
      return [`button ${part.from} ${part.to}`];
    default:
      return [];
  }
}
/** What it names. Links lead to the type of their name; `parent` to the owner. */
const over = (one: string, link: string) =>
  link === 'parent' ? ownerOf(one) : link;
function names(part: Part): string[] {
  switch (part.part) {
    case 'type':
      return [];
    case 'link':
      return [`type ${part.type}`, `type ${part.to}`];
    case 'lines':
    case 'stages':
      return [`type ${part.type}`];
    case 'editable':
      return part.stages.map((one) => s(part.type, one));
    case 'once':
      return [b(part.type, part.box)];
    case 'worked':
      return [b(part.type, part.box), b(part.type, part.from)];
    case 'count':
      return [
        m(part.type, part.move),
        l(part.over, part.link),
        ...(part.stages ?? []).map((one) => s(part.over, one)),
      ];
    case 'waits':
      return [m(part.type, part.move), ...askNames(part.type, part.asks)];
    case 'check':
      return [
        `type ${part.type}`,
        ...(isMove(part.at) ? [m(part.type, part.at)] : []),
        ...testNames(part.type, part.test),
      ];
    case 'step':
      return [
        m(part.type, part.move),
        l(part.type, part.link),
        part.does.does === 'move'
          ? m(over(part.type, part.link), part.does.move)
          : b(over(part.type, part.link), part.does.box),
      ];
    case 'button':
      return [
        `type ${part.from}`,
        l(part.to, part.from),
        ...part.copies.flatMap(([from, to]) => [
          b(part.from, from),
          b(part.to, to),
        ]),
        ...(part.at ?? []).map((one) => s(part.from, one)),
        ...(part.marks ? [b(part.to, part.marks[0])] : []),
        ...(part.lines
          ? [`type ${linesOf(part.from)}`, `type ${linesOf(part.to)}`]
          : []),
        ...(part.by ? [m(part.from, part.by)] : []),
        ...(part.day
          ? [b(part.from, part.day[0]), b(part.to, part.day[1])]
          : []),
      ];
    case 'later':
      return [
        l(part.type, part.link),
        ...(part.stages ?? []).map((one) => s(part.type, one)),
      ];
    case 'kept':
      return [
        l(part.type, part.link),
        ...part.whileIn.map((one) => s(over(part.type, part.link), one)),
        ...part.stages.map((one) => s(part.type, one)),
      ];
    case 'role':
      return [];
    case 'ownLines':
      return [`role ${part.role}`, `type ${part.type}`];
    case 'hidden':
      return [`role ${part.role}`, b(part.type, part.box)];
    case 'yes':
      return [
        `role ${part.role}`,
        ...(isMove(part.on)
          ? [m(part.type, part.on)]
          : part.on.changesIn.map((one) => s(part.type, one))),
        ...(part.aboveOnly ? [b(part.type, part.aboveOnly[0])] : []),
      ];
  }
}
function askNames(one: string, asks: Ask): string[] {
  switch (asks.ask) {
    case 'linkedIn':
      return [
        l(one, asks.link),
        ...asks.stages.map((to) => s(over(one, asks.link), to)),
      ];
    case 'hasLine':
      return [`type ${linesOf(one)}`];
    case 'linesIn':
      return [b(linesOf(one), asks.box)];
    case 'linkedHereIn':
      return [
        l(asks.from, asks.link),
        ...asks.stages.map((to) => s(asks.from, to)),
      ];
    case 'textGiven':
    case 'numberGiven':
      return [b(one, asks.box)];
    case 'noOther':
      return [b(one, asks.box), ...asks.stages.map((to) => s(one, to))];
    case 'linkedActive':
      return [
        l(one, asks.link),
        ...(asks.box ? [b(linesOf(over(one, asks.link)), asks.box)] : []),
      ];
    case 'linksAgree':
      return [
        l(one, asks.link),
        l(one, asks.own),
        l(over(one, asks.link), asks.theirs),
      ];
    case 'whenThen':
      return [
        b(one, asks.box),
        ...(asks.then.is === 'box'
          ? [b(one, asks.then.box)]
          : [l(one, asks.then.link)]),
        ...(asks.then.is === 'stage'
          ? asks.then.stages.map((to) =>
              s(over(one, (asks.then as { link: string }).link), to),
            )
          : []),
      ];
  }
}
function testNames(one: string, test: Test): string[] {
  switch (test.test) {
    case 'number':
    case 'answer':
      return [b(one, test.box)];
    case 'answerOr':
      return [b(one, test.box), b(one, test.or)];
    case 'ifThen':
      return [b(one, test.box), b(one, test.then)];
    case 'order':
      return [b(one, test.box), b(one, test.below)];
    case 'linkedNumber':
      return [l(one, test.link), b(over(one, test.link), test.box)];
    case 'linkedStage':
      return [l(one, test.link), s(over(one, test.link), test.stage)];
  }
}
/** The world without what names something that is not there any more. */
export function standing(world: World): World {
  for (let { parts } = world; ;) {
    const there = new Set(parts.flatMap(brings));
    const left = parts.filter((part) =>
      names(part).every((one) => there.has(one)),
    );
    if (left.length === parts.length) {
      const staff = world.staff?.filter((one) => there.has(`role ${one}`));
      return { parts, ...(staff ? { staff } : {}) };
    }
    parts = left;
  }
}

// ------------------------------------------------------------- the changes

const text = (value: string) => fixed({ kind: 'text', value });
const given = (fieldId: string) => ({
  ...V,
  kind: 'required',
  operand: { ...V, kind: 'field', fieldId, select: 'value' },
});
const all = (...terms: unknown[]) => ({ ...V, kind: 'all', terms });
const any = (...terms: unknown[]) => ({ ...V, kind: 'any', terms });
const overLink = (relationId: string, fieldId: string) => ({
  ...V,
  kind: 'path',
  relationIds: [relationId],
  fieldId,
});
const stageField = (local: string) =>
  id(`derived_state_field.machine.custom_${local}`);
const BOX_TYPES = {
  text: 'text',
  number: 'number',
  decimal: 'exactDecimal',
  choice: 'choice',
  yesNo: 'yesNo',
  date: 'date',
} as const;
const boxRow = (box: Box): Row => ({
  label: box.name,
  type: BOX_TYPES[box.kind],
  ...(box.must ? { required: true } : {}),
  ...(box.kind === 'choice' ? { options: [...ANSWERS] } : {}),
  ...(box.kind === 'decimal' ? { precision: 18, scale: 2 } : {}),
});

function askChange(n: Names, one: string, asks: Ask): Row {
  const labels = (some: readonly Stage[]) => [...some];
  switch (asks.ask) {
    case 'linkedIn':
      return {
        kind: 'linkedIn',
        link: n.link(one, asks.link),
        states: labels(asks.stages),
        ...(asks.emptyGoes ? { whenEmpty: 'allow' } : {}),
      };
    case 'hasLine':
      return { kind: 'hasLine', lines: n.link(linesOf(one), 'parent') };
    case 'linesIn':
      return {
        kind: 'linesIn',
        lines: n.link(linesOf(one), 'parent'),
        field: n.box(linesOf(one), asks.box),
        answers: asks.answers,
        ...(asks.noneGoes ? { whenNone: 'allow' } : {}),
      };
    case 'linkedHereIn':
      return {
        kind: 'linkedHereIn',
        link: n.link(asks.from, asks.link),
        states: labels(asks.stages),
        ...(asks.noneGoes ? { whenNone: 'allow' } : {}),
      };
    case 'textGiven':
    case 'numberGiven':
      return { kind: asks.ask, field: n.box(one, asks.box) };
    case 'noOther':
      return {
        kind: 'noOther',
        same: [n.box(one, asks.box)],
        states: labels(asks.stages),
      };
    case 'linkedActive': {
      const to = linesOf(over(one, asks.link));
      return {
        kind: 'linkedActive',
        link: n.link(one, asks.link),
        ...(asks.box
          ? {
              line: {
                lines: n.link(to, 'parent'),
                answers: [{ field: n.box(to, asks.box), answer: asks.answer }],
              },
            }
          : {}),
      };
    }
    case 'linksAgree':
      return {
        kind: 'linksAgree',
        link: n.link(one, asks.link),
        theirs: n.link(over(one, asks.link), asks.theirs),
        own: n.link(one, asks.own),
        ...(asks.saves ? { saves: true } : {}),
      };
    case 'whenThen': {
      const { then } = asks;
      return {
        kind: 'whenThen',
        when: {
          kind: 'choice',
          field: n.box(one, asks.box),
          options: [n.answer(one, asks.box, asks.answer)],
        },
        then:
          then.is === 'box'
            ? { kind: 'field', field: n.box(one, then.box), is: 'filled' }
            : then.is === 'link'
              ? { kind: 'link', link: n.link(one, then.link), is: 'filled' }
              : {
                  kind: 'linkedStage',
                  link: n.link(one, then.link),
                  stages: then.stages.map((to) =>
                    n.stage(over(one, then.link), to),
                  ),
                },
      };
    }
  }
}
function testChange(n: Names, one: string, test: Test): [unknown, boolean] {
  const mine = (box: string) => own(`${n.local(one)}_${slug(box)}`);
  // A condition that reads another record names one of its own boxes too.
  const withName = (term: unknown) =>
    isLines(one) ? term : all(given(n.box(one, 'Name')), term);
  switch (test.test) {
    case 'number':
      return [compare(mine(test.box), test.than, whole(test.by)), false];
    case 'answer':
      return [
        withName(
          compare(
            mine(test.box),
            test.not ? 'notEqual' : 'equal',
            text(n.answer(one, test.box, test.answer)),
          ),
        ),
        true,
      ];
    case 'answerOr':
      return [
        any(
          compare(
            mine(test.box),
            'equal',
            text(n.answer(one, test.box, test.answer)),
          ),
          given(n.box(one, test.or)),
        ),
        true,
      ];
    case 'ifThen':
      return [
        any(
          { ...V, kind: 'not', term: given(n.box(one, test.box)) },
          given(n.box(one, test.then)),
        ),
        true,
      ];
    case 'order':
      return [compare(mine(test.box), 'lessThan', mine(test.below)), false];
    case 'linkedNumber':
      return [
        withName(
          compare(
            overLink(
              n.link(one, test.link),
              n.box(over(one, test.link), test.box),
            ),
            test.than,
            whole(test.by),
          ),
        ),
        true,
      ];
    case 'linkedStage':
      return [
        withName(
          compare(
            overLink(
              n.link(one, test.link),
              stageField(n.local(over(one, test.link))),
            ),
            'equal',
            text(n.stage(over(one, test.link), test.stage)),
          ),
        ),
        true,
      ];
  }
}

const ORDER = [
  'type',
  'link',
  'lines',
  'stages',
  'editable',
  'worked',
  'count',
  'once',
  'button',
  'step',
  'waits',
  'check',
  'later',
  'kept',
  'role',
  'yes',
  'ownLines',
  'hidden',
] as const satisfies readonly Part['part'][];
/** A check at an action stands at each one that leads to the same stage: the
 * compiler takes it no other way. */
const into = (world: World, one: string, move: Move): string[] =>
  movesIn(world.parts, one)
    .filter(([, to]) => to === move[1])
    .map((other) => `action_${slug(moveName(other))}`);
/** The changes of one part. `asked`: the rights its role gets for what it says
 * yes to, once those are there. */
function changesOfPart(world: World, part: Part, at: number, n: Names): Row[] {
  const L = n.local;
  switch (part.part) {
    case 'type':
      return [type(n.word(part.type), part.boxes.map(boxRow))];
    case 'link':
      return [
        link(
          L(part.type),
          WORDS[part.to as keyof typeof WORDS],
          L(part.to),
          part.must,
        ),
      ];
    case 'lines':
      return [lines(L(part.type), 'Rows', part.boxes.map(boxRow))];
    case 'stages': {
      const made = stages(
        L(part.type),
        ...part.moves.map(
          (move) => [move[0], move[1], moveName(move)] as const,
        ),
      );
      return [
        {
          ...made,
          states: made.states.map((one) =>
            part.locked.includes(one.label as Stage)
              ? {
                  ...one,
                  locked: true,
                  // Customize wants to hear that the work ends there.
                  ...(part.moves.some(([from]) => from === one.label)
                    ? {}
                    : { role: 'success' }),
                }
              : one,
          ),
        },
      ];
    }
    case 'editable':
      return [
        {
          kind: 'extendLifecycle',
          entity: n.entity(part.type),
          states: [],
          transitions: [],
          editableIn: part.stages,
        },
      ];
    case 'once':
      return [
        {
          kind: 'addDerivedValue',
          schemaVersion: 'v6',
          entity: n.entity(part.type),
          value: { kind: 'createOnly', fieldId: n.box(part.type, part.box) },
        },
      ];
    case 'worked': {
      const cell = { kind: 'field', fieldId: n.box(part.type, part.from) };
      const says = (answer: string) => ({
        kind: 'textLiteral',
        value: n.answer(part.type, part.box, answer),
      });
      return [
        {
          kind: 'addDerivedValue',
          schemaVersion: 'v6',
          entity: n.entity(part.type),
          value: {
            kind: 'derived',
            fieldId: n.box(part.type, part.box),
            expression:
              part.how === 'capitals'
                ? { kind: 'call', name: 'upper', args: [cell] }
                : {
                    kind: 'conditional',
                    when: {
                      kind: 'compare',
                      operator: 'greaterThan',
                      left: cell,
                      right: { kind: 'decimalLiteral', value: '5' },
                    },
                    then: says('Left'),
                    else: says('Right'),
                  },
          },
        },
      ];
    }
    case 'count': {
      const label = `Count ${String.fromCharCode(97 + (at % 26))}`;
      return [
        {
          kind: 'addDerivedValue',
          schemaVersion: 'v6',
          entity: n.entity(part.type),
          value: {
            kind: 'total',
            label,
            relationId: n.link(part.over, part.link),
            operator: 'count',
            ...(part.stages ? { stages: part.stages } : {}),
            ...(part.most ? { maximumLines: part.most } : {}),
          },
        },
        check(
          L(part.type),
          `n${String.fromCharCode(97 + (at % 26))}`,
          compare(
            own(`${L(part.type)}_${slug(label)}`),
            part.than,
            whole(part.by),
          ),
          into(world, part.type, part.move),
        ),
      ];
    }
    case 'waits':
      return [
        waits(
          L(part.type),
          moveName(part.move),
          askChange(n, part.type, part.asks),
          part.warns ? { otherwise: 'warn' } : {},
        ),
      ];
    case 'check': {
      const [predicate, asked] = testChange(n, part.type, part.test);
      const made = check(
        L(part.type),
        `c${String.fromCharCode(97 + (at % 26))}`,
        predicate,
        part.at === 'save'
          ? ['create', 'update']
          : into(world, part.type, part.at),
      );
      return [asked ? { ...made, whenThen: true } : made];
    }
    case 'step': {
      const to = over(part.type, part.link);
      return [
        {
          kind: 'addLinkedStep',
          entity: n.entity(part.type),
          action: moveName(part.move),
          link: n.link(part.type, part.link),
          operation:
            part.does.does === 'move'
              ? operation(n.move(to, part.does.move))
              : operation(`${L(to)}_update`),
          ...(part.does.does === 'set'
            ? {
                setField: {
                  fieldId: n.box(to, part.does.box),
                  value:
                    part.does.value.put === 'today'
                      ? { kind: 'today' }
                      : part.does.value.put === 'yes'
                        ? { kind: 'fixed', value: true }
                        : {
                            kind: 'fixed',
                            value: (ANSWERS as readonly string[]).includes(
                              part.does.value.value,
                            )
                              ? n.answer(
                                  to,
                                  part.does.box,
                                  part.does.value.value,
                                )
                              : part.does.value.value,
                          },
                },
              }
            : {}),
          ...(part.goesOn ? { whenRefused: 'goOn' } : {}),
        },
      ];
    }
    case 'button': {
      const made = button(
        L(part.from),
        `Make ${WORDS[part.to as keyof typeof WORDS]}`,
        L(part.to),
        slug(WORDS[part.from as keyof typeof WORDS]),
        [
          ['name', 'name'],
          ...part.copies.map(([from, to]) => [slug(from), slug(to)] as const),
        ],
      );
      const boxesOf = (one: string) =>
        world.parts.flatMap((other) =>
          other.part === 'lines' && other.type === one ? other.boxes : [],
        );
      const shared = boxesOf(part.from).filter((box) =>
        boxesOf(part.to).some(
          (other) => other.name === box.name && other.kind === box.kind,
        ),
      );
      return [
        {
          ...made,
          target: {
            ...made.target,
            ...(part.marks
              ? {
                  mark: {
                    field: n.box(part.to, part.marks[0]),
                    option: n.answer(part.to, ...part.marks),
                  },
                }
              : {}),
            ...(part.lines
              ? {
                  lines: {
                    from: n.link(linesOf(part.from), 'parent'),
                    to: n.link(linesOf(part.to), 'parent'),
                    map: shared.map((box) => ({
                      from: n.box(linesOf(part.from), box.name),
                      to: n.box(linesOf(part.to), box.name),
                    })),
                  },
                }
              : {}),
          },
          ...(part.at
            ? {
                gate: { states: part.at.map((one) => n.stage(part.from, one)) },
              }
            : {}),
        },
        ...(part.by
          ? [
              {
                kind: 'addLinkedStep',
                entity: n.entity(part.from),
                action: moveName(part.by),
                operation: operation(n.makes(part.from, part.to)),
              },
            ]
          : []),
        ...(part.by && part.day
          ? [
              {
                kind: 'addLinkedStep',
                entity: n.entity(part.from),
                action: moveName(part.by),
                operation: operation(`${L(part.to)}_update`),
                madeBy: operation(n.makes(part.from, part.to)),
                setField: {
                  fieldId: n.box(part.to, part.day[1]),
                  value: {
                    kind: 'field',
                    fieldId: n.box(part.from, part.day[0]),
                  },
                },
              },
            ]
          : []),
      ];
    }
    case 'later':
      return [
        {
          kind: 'declareLinkLater',
          entity: n.entity(part.type),
          links: [n.link(part.type, part.link)],
          change: 'yes',
          ...(part.stages
            ? { stages: part.stages.map((one) => n.stage(part.type, one)) }
            : {}),
        },
      ];
    case 'kept':
      return [
        {
          kind: 'declareKeptWhile',
          entity: n.entity(part.type),
          link: n.link(part.type, part.link),
          linkedStates: part.whileIn.map((one) =>
            n.stage(over(part.type, part.link), one),
          ),
          states: part.stages.map((one) => n.stage(part.type, one)),
          actions: [],
        },
      ];
    case 'role':
      return [roleChange(world, part, n, false)];
    case 'ownLines':
      return [
        {
          kind: 'narrowPermission',
          target: {
            kind: 'operation',
            id: operation(`${L(part.type)}_update`),
          },
          roleKey: n.role(part.role),
          own: true,
        },
      ];
    case 'hidden':
      return [
        {
          kind: 'declareRoleReads',
          roleKey: n.role(part.role),
          entity: n.entity(part.type),
          hiddenFields: [n.box(part.type, part.box)],
        },
      ];
    case 'yes': {
      const says = world.parts.find(
        (one) => one.part === 'role' && one.role === part.role,
      ) as Extract<Part, { part: 'role' }>;
      const by = { approver: { kind: 'role', roleKey: n.role(part.role) } };
      const when = part.aboveOnly && {
        when: compare(
          own(`${L(part.type)}_${slug(part.aboveOnly[0])}`),
          'greaterThan',
          fixed({
            kind: 'decimal',
            value: String(part.aboveOnly[1]),
            precision: 38,
            scale: 18,
            currency: null,
            unit: null,
          }),
        ),
      };
      return [
        {
          kind: 'requireApproval',
          entity: n.entity(part.type),
          ...(isMove(part.on)
            ? { action: moveName(part.on) }
            : { changes: true, whileIn: part.on.changesIn }),
          ...(part.steps
            ? {
                inOrder: {
                  steps: Array.from({ length: part.steps }, (_, step) => ({
                    ...by,
                    ...(when ?? (step ? { when: always(n, part) } : {})),
                  })),
                },
              }
            : by),
        },
        roleChange(world, says, n, true),
      ];
    }
  }
}
/** A second step needs a condition; this one always holds. */
const always = (n: Names, part: Extract<Part, { part: 'yes' }>) =>
  given(n.box(part.type, 'Name'));
/** `takes`: “a read”, “b create”, “a One>Two”, “a makes b”. */
function roleChange(
  world: World,
  part: Extract<Part, { part: 'role' }>,
  n: Names,
  saysYes: boolean,
): Row {
  const there = new Set(world.parts.flatMap(brings));
  const rights = part.takes.flatMap((one) => {
    const [of = '', does = '', to = ''] = one.split(' ');
    if (!there.has(`type ${of}`)) return [];
    if (does === 'makes')
      return there.has(`button ${of} ${to}`) ? [n.makes(of, to)] : [];
    if (!does.includes('>')) return [`${n.local(of)}_${does}`];
    return there.has(`move ${of} ${does}`)
      ? [n.move(of, does.split('>') as unknown as Move)]
      : [];
  });
  const yes = saysYes
    ? world.parts.flatMap((one) =>
        one.part === 'yes' && one.role === part.role
          ? [
              isMove(one.on)
                ? `${n.local(one.type)}_approve_${slug(moveName(one.on))}`
                : `${n.local(one.type)}_approve_changes`,
            ]
          : [],
      )
    : [];
  return role(n.role(part.role), n.roleLabel(part.role), [...rights, ...yes]);
}

/** The changes of a world, a list for each of its parts, in the order that
 * Customize takes them. */
export function changesOf(
  world: World,
  tag: string,
): readonly { readonly part: Part; readonly changes: readonly Row[] }[] {
  const n = namesOf(tag);
  return ORDER.flatMap((kind) =>
    world.parts.flatMap((part, at) =>
      part.part === kind
        ? [{ part, changes: changesOfPart(world, part, at, n) }]
        : [],
    ),
  );
}
/** Who works there, as the check is told. */
export const whoOf = (world: World, tag: string): CheckInput => {
  const n = namesOf(tag);
  return world.staff
    ? {
        people: world.staff.map((one) => ({
          name: n.roleLabel(one),
          roles: [{ roleKey: n.role(one), companies: 'all' as const }],
        })),
      }
    : {};
};

// -------------------------------------------------------------- the making

/** Numbers that seem to come by chance, the same for the same seed. */
export function chanceOf(seed: number) {
  let state = (Math.imul(seed, 0x9e3779b1) ^ 0x5bf03635) >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(some: readonly T[]): T =>
    some[Math.floor(next() * some.length)]!;
  return {
    next,
    pick,
    is: (share: number) => next() < share,
    weighed: <T>(some: readonly (readonly [number, T])[]): T => {
      let left = next() * some.reduce((sum, [weight]) => sum + weight, 0);
      for (const [weight, one] of some) if ((left -= weight) < 0) return one;
      return some.at(-1)![1];
    },
    some: <T>(from: readonly T[], most: number): T[] => {
      const left = [...from];
      const taken: T[] = [];
      for (let count = 1 + Math.floor(next() * most); count > 0; count -= 1) {
        if (!left.length) break;
        taken.push(...left.splice(Math.floor(next() * left.length), 1));
      }
      return from.filter((one) => taken.includes(one));
    },
  };
}
type Chance = ReturnType<typeof chanceOf>;

const SHAPES: readonly (readonly [number, readonly Move[]])[] = [
  [3, [['One', 'Two']]],
  [
    6,
    [
      ['One', 'Two'],
      ['Two', 'Three'],
    ],
  ],
  [
    3,
    [
      ['One', 'Two'],
      ['Two', 'One'],
    ],
  ],
  [
    3,
    [
      ['One', 'Two'],
      ['One', 'Three'],
    ],
  ],
  [
    3,
    [
      ['One', 'Two'],
      ['Two', 'One'],
      ['Two', 'Three'],
    ],
  ],
  [
    3,
    [
      ['One', 'Two'],
      ['Two', 'Three'],
      ['Three', 'One'],
    ],
  ],
  [
    2,
    [
      ['One', 'Two'],
      ['Two', 'Three'],
      ['Three', 'Two'],
      ['Two', 'Four'],
    ],
  ],
  [
    2,
    [
      ['One', 'Two'],
      ['Two', 'Three'],
      ['Three', 'Four'],
    ],
  ],
];
const BOXES: readonly (readonly [number, Omit<Box, 'must'>])[] = [
  [3, { name: 'Word', kind: 'text' }],
  [3, { name: 'Size', kind: 'number' }],
  [3, { name: 'Pick', kind: 'choice' }],
  [1, { name: 'Flag', kind: 'yesNo' }],
  [1, { name: 'Day', kind: 'date' }],
  [1, { name: 'Note', kind: 'text' }],
  [1, { name: 'Load', kind: 'number' }],
  [0.5, { name: 'Height', kind: 'decimal' }],
];

/** A world from a number. */
export function worldOf(seed: number): World {
  const chance = chanceOf(seed);
  const parts: Part[] = [];
  const types = chance.weighed([
    [2, ['a']],
    [6, ['a', 'b']],
    [3, ['a', 'b', 'c']],
  ] as const) as readonly string[];
  const makeBoxes = (least: number, most: number): Box[] => {
    const boxes: Box[] = [];
    const count = least + Math.floor(chance.next() * (most - least + 1));
    while (boxes.length < count) {
      const box = chance.weighed(BOXES);
      if (boxes.some(({ name }) => name === box.name)) continue;
      boxes.push(
        chance.is(box.kind === 'yesNo' ? 0 : 0.5)
          ? { ...box, must: true }
          : box,
      );
    }
    return boxes;
  };
  for (const one of types) {
    parts.push({ part: 'type', type: one, boxes: makeBoxes(0, 2) });
    if (chance.is(0.9)) {
      const moves = [...chance.weighed(SHAPES)];
      const there = [...new Set(moves.flat())].slice(1);
      parts.push({
        part: 'stages',
        type: one,
        moves,
        locked: chance.is(0.3) ? chance.some(there, 2) : [],
      });
    }
  }
  const linkTo = (one: string, to: string) =>
    parts.push({
      part: 'link',
      type: one,
      to,
      ...(chance.is(0.75) ? { must: true } : {}),
    });
  if (types.includes('b')) linkTo('b', 'a');
  if (types.includes('c')) {
    const to = chance.weighed([
      [3, ['a']],
      [3, ['b']],
      [3, ['a', 'b']],
    ] as const);
    for (const one of to) linkTo('c', one);
  }
  const withLines = chance.is(0.35) ? chance.some(types, 1) : [];
  if (withLines.length && types.length > 1 && chance.is(0.35))
    withLines.push(types.find((one) => one !== withLines[0])!);
  for (const one of withLines)
    parts.push({
      part: 'lines',
      type: one,
      boxes: [{ name: 'Item', kind: 'text', must: true }, ...makeBoxes(0, 1)],
    });
  const wanted = 1 + Math.floor(chance.next() * 5);
  for (let tried = 0, added = 0; added < wanted && tried < 40; tried += 1) {
    const more = behaviour(chance, parts);
    if (!more) continue;
    parts.push(...more);
    added += 1;
  }
  const world = standing({ parts });
  return chance.is(0.25) ? withPeople(chance, world) : world;
}

const linksOf = (parts: readonly Part[]) =>
  parts.flatMap((one) => (one.part === 'link' ? [one] : []));
const boxesIn = (parts: readonly Part[], one: string): readonly Box[] =>
  parts.flatMap((part) =>
    (part.part === 'type' && part.type === one) ||
    (part.part === 'lines' && linesOf(part.type) === one)
      ? part.boxes
      : [],
  );
const movesIn = (parts: readonly Part[], one: string): readonly Move[] =>
  parts.flatMap((part) =>
    part.part === 'stages' && part.type === one ? part.moves : [],
  );
const stagesIn = (parts: readonly Part[], one: string): readonly Stage[] => [
  ...new Set(movesIn(parts, one).flat()),
];
/** A box of this kind, or a new one on the type. */
function boxOf(
  chance: Chance,
  parts: Part[],
  one: string,
  kinds: readonly BoxKind[],
  not: readonly string[] = [],
): Box {
  const there = boxesIn(parts, one).filter(
    (box) => kinds.includes(box.kind) && !not.includes(box.name),
  );
  // Rather one that something else asks about or writes: there they meet.
  const spoken = new Set(parts.flatMap((part) => names(part)));
  const met = there.filter((box) => spoken.has(b(one, box.name)));
  if (met.length && chance.is(0.6)) return chance.pick(met);
  if (there.length && chance.is(0.8)) return chance.pick(there);
  const free = BOXES.filter(
    ([, box]) =>
      kinds.includes(box.kind) &&
      !boxesIn(parts, one).some(({ name }) => name === box.name),
  );
  if (!free.length)
    return there.length ? chance.pick(there) : { name: '', kind: 'text' };
  const box: Box = {
    ...chance.weighed(free),
    ...(chance.is(0.35) ? { must: true } : {}),
  };
  const at = parts.findIndex(
    (part) =>
      (part.part === 'type' && part.type === one) ||
      (part.part === 'lines' && linesOf(part.type) === one),
  );
  const host = parts[at] as Extract<Part, { part: 'type' }>;
  parts[at] = {
    ...host,
    boxes: [
      ...host.boxes,
      box.kind === 'yesNo' ? ({ ...box, must: undefined } as never) : box,
    ],
  };
  return box;
}

/** One more thing that the parts there do or ask. Most of them stand on a link
 * and on an action, so that they meet. */
function behaviour(chance: Chance, parts: Part[]): readonly Part[] | null {
  const links = linksOf(parts);
  const link_ = links.length ? chance.pick(links) : null;
  const types = parts.flatMap((one) => (one.part === 'type' ? [one.type] : []));
  const one = link_ && chance.is(0.8) ? link_.type : chance.pick(types);
  const moves = movesIn(parts, one);
  const hosts = parts.flatMap((part) =>
    part.part === 'lines' ? [part.type] : [],
  );
  const lateMoves = (of: string) => {
    const from = movesIn(parts, of);
    // Rather a later one: the first is seldom where a design goes wrong.
    const late = from.filter(([at]) => at !== 'One');
    return late.length && chance.is(0.6) ? late : from;
  };
  const link_s = links.filter(({ type: of }) => of === one);
  const byLink = link_s.length ? chance.pick(link_s) : null;
  const to = byLink?.to;
  const some = (of: string) => chance.some(stagesIn(parts, of), 2);
  const kind = chance.weighed([
    [byLink ? 7 : 0, 'step move'],
    [byLink ? 3 : 0, 'step set'],
    [byLink ? 5 : 0, 'linkedIn'],
    [link_ ? 4 : 0, 'linkedHereIn'],
    [hosts.length ? 5 : 0, 'lines'],
    [2, 'given'],
    [1, 'noOther'],
    [2, 'whenThen'],
    [byLink ? 1 : 0, 'linkedActive'],
    [2, 'save check'],
    [3, 'action check'],
    [link_ ? 3 : 0, 'button'],
    [2, 'once'],
    [byLink ? 2 : 0, 'later'],
    [1, 'editable'],
    [byLink ? 1 : 0, 'kept'],
    [1.5, 'worked'],
    [link_ ? 1 : 0, 'count'],
    [links.length > 2 ? 2 : 0, 'linksAgree'],
  ] as const);
  switch (kind) {
    case 'step move': {
      const theirs = movesIn(parts, to!);
      if (!moves.length || !theirs.length) return null;
      // Often two actions of the one record, each with its step.
      return [
        {
          part: 'step',
          type: one,
          move: chance.pick(moves),
          link: to!,
          does: { does: 'move', move: chance.pick(theirs) },
          ...(chance.is(0.15) ? { goesOn: true } : {}),
        },
      ];
    }
    case 'step set': {
      if (!moves.length) return null;
      const box = boxOf(chance, parts, to!, ['text', 'choice', 'date']);
      if (!box.name) return null;
      return [
        {
          part: 'step',
          type: one,
          move: chance.pick(moves),
          link: to!,
          does: {
            does: 'set',
            box: box.name,
            value:
              box.kind === 'date'
                ? { put: 'today' }
                : box.kind === 'choice'
                  ? { put: 'fixed', value: chance.pick(ANSWERS) }
                  : { put: 'fixed', value: 'Written' },
          },
        },
      ];
    }
    case 'linkedIn': {
      if (!moves.length || !stagesIn(parts, to!).length) return null;
      return [
        {
          part: 'waits',
          type: one,
          move: chance.pick(lateMoves(one)),
          asks: {
            ask: 'linkedIn',
            link: to!,
            stages: some(to!),
            ...(!byLink!.must && chance.is(0.5) ? { emptyGoes: true } : {}),
          },
        },
      ];
    }
    case 'linkedHereIn': {
      const host = link_!.to;
      if (!movesIn(parts, host).length || !stagesIn(parts, link_!.type).length)
        return null;
      return [
        {
          part: 'waits',
          type: host,
          move: chance.pick(lateMoves(host)),
          asks: {
            ask: 'linkedHereIn',
            from: link_!.type,
            link: host,
            stages: some(link_!.type),
            ...(chance.is(0.4) ? { noneGoes: true } : {}),
          },
        },
      ];
    }
    case 'lines': {
      const host = chance.pick(hosts);
      if (!movesIn(parts, host).length) return null;
      const move = chance.pick(lateMoves(host));
      if (chance.is(0.5))
        return [{ part: 'waits', type: host, move, asks: { ask: 'hasLine' } }];
      const box = boxOf(chance, parts, linesOf(host), ['choice']);
      if (box.kind !== 'choice' || !box.name) return null;
      return [
        {
          part: 'waits',
          type: host,
          move,
          asks: {
            ask: 'linesIn',
            box: box.name,
            answers: chance.some(ANSWERS, 2),
            ...(chance.is(0.4) ? { noneGoes: true } : {}),
          },
        },
      ];
    }
    case 'given': {
      if (!moves.length) return null;
      const box = boxOf(chance, parts, one, ['text', 'number']);
      if (!box.name || box.must) return null;
      return [
        {
          part: 'waits',
          type: one,
          move: chance.pick(lateMoves(one)),
          asks: {
            ask: box.kind === 'text' ? 'textGiven' : 'numberGiven',
            box: box.name,
          },
        },
      ];
    }
    case 'noOther': {
      if (!moves.length) return null;
      const box = boxOf(chance, parts, one, ['text']);
      if (!box.name) return null;
      const move = chance.pick(moves);
      return [
        {
          part: 'waits',
          type: one,
          move,
          asks: { ask: 'noOther', box: box.name, stages: [move[1]] },
        },
      ];
    }
    case 'whenThen': {
      if (!moves.length) return null;
      const box = boxOf(chance, parts, one, ['choice']);
      if (!box.name) return null;
      const move = chance.pick(lateMoves(one));
      const asks = {
        ask: 'whenThen',
        box: box.name,
        answer: chance.pick(ANSWERS),
      } as const;
      if (to && stagesIn(parts, to).length && chance.is(0.5))
        return [
          {
            part: 'waits',
            type: one,
            move,
            asks: {
              ...asks,
              then: { is: 'stage', link: to, stages: some(to) },
            },
          },
        ];
      const other = boxOf(chance, parts, one, ['text', 'number'], [box.name]);
      if (!other.name || other.must) return null;
      return [
        {
          part: 'waits',
          type: one,
          move,
          asks: { ...asks, then: { is: 'box', box: other.name } },
        },
      ];
    }
    case 'linkedActive': {
      if (!moves.length) return null;
      const their = hosts.includes(to!)
        ? boxOf(chance, parts, linesOf(to!), ['choice'])
        : null;
      return [
        {
          part: 'waits',
          type: one,
          move: chance.pick(moves),
          asks: {
            ask: 'linkedActive',
            link: to!,
            ...(their?.name
              ? { box: their.name, answer: chance.pick(ANSWERS) }
              : {}),
          },
        },
      ];
    }
    case 'linksAgree': {
      if (!movesIn(parts, 'c').length) return null;
      return [
        {
          part: 'waits',
          type: 'c',
          move: chance.pick(movesIn(parts, 'c')),
          asks: {
            ask: 'linksAgree',
            link: 'b',
            theirs: 'a',
            own: 'a',
            ...(chance.is(0.4) ? { saves: true } : {}),
          },
        },
      ];
    }
    case 'save check':
    case 'action check': {
      if (kind === 'action check' && !moves.length) return null;
      const test = testBy(chance, parts, one, to, kind === 'save check');
      return test
        ? [
            {
              part: 'check',
              type: one,
              at: kind === 'save check' ? 'save' : chance.pick(lateMoves(one)),
              test,
            },
          ]
        : null;
    }
    case 'button': {
      const { type: made, to: from } = link_!;
      const by =
        movesIn(parts, from).length && chance.is(0.35)
          ? chance.pick(movesIn(parts, from))
          : undefined;
      const days =
        by && chance.is(0.5)
          ? [from, made].map((of) => boxOf(chance, parts, of, ['date']).name)
          : [];
      // What the new record has to have comes from somewhere, or Customize
      // refuses the button.
      const copies = boxesIn(parts, made).flatMap((box) => {
        if (box.kind === 'choice' || !(box.must || chance.is(0.5))) return [];
        const from_ = boxOf(chance, parts, from, [box.kind]);
        return from_.name ? [[from_.name, box.name] as const] : [];
      });
      const pick = boxesIn(parts, made).find(({ kind: of }) => of === 'choice');
      const at = stagesIn(parts, from);
      return parts.some(
        (part) =>
          part.part === 'button' && part.from === from && part.to === made,
      )
        ? null
        : [
            {
              part: 'button',
              from,
              to: made,
              copies,
              ...(by
                ? {
                    by,
                    ...(days[0] && days[1]
                      ? { day: [days[0], days[1]] as const }
                      : {}),
                  }
                : at.length && chance.is(0.6)
                  ? { at: chance.some(at, 2) }
                  : {}),
              ...(pick ? { marks: [pick.name, chance.pick(ANSWERS)] } : {}),
              ...(hosts.includes(from) && hosts.includes(made)
                ? { lines: true }
                : {}),
            },
          ];
    }
    case 'once': {
      // A choice that is fixed once passes Customize and cannot go live.
      const of = to && chance.is(0.5) ? to : one;
      const box = boxOf(chance, parts, of, ['text']);
      return box.name ? [{ part: 'once', type: of, box: box.name }] : null;
    }
    case 'later': {
      const at = stagesIn(parts, one);
      return [
        {
          part: 'later',
          type: one,
          link: to!,
          ...(at.length && chance.is(0.5) ? { stages: some(one) } : {}),
        },
      ];
    }
    case 'editable': {
      const at = stagesIn(parts, one).slice(1);
      // Without lines a record is edited in every stage that is not locked.
      return at.length && hosts.includes(one)
        ? [{ part: 'editable', type: one, stages: chance.some(at, 2) }]
        : null;
    }
    case 'kept': {
      const mine = stagesIn(parts, one).slice(1);
      const theirs = stagesIn(parts, to!).slice(1);
      return mine.length && theirs.length
        ? [
            {
              part: 'kept',
              type: one,
              link: to!,
              whileIn: chance.some(theirs, 1),
              stages: chance.some(mine, 1),
            },
          ]
        : null;
    }
    case 'worked': {
      const answer = chance.is(0.5);
      const of =
        hosts.length && chance.is(0.4) ? linesOf(chance.pick(hosts)) : one;
      const into = boxOf(chance, parts, of, [answer ? 'choice' : 'text']);
      const from = boxOf(
        chance,
        parts,
        of,
        [answer ? 'decimal' : 'text'],
        [into.name],
      );
      return into.name &&
        from.name &&
        from.name !== into.name &&
        into.name !== 'Item'
        ? [
            {
              part: 'worked',
              type: of,
              box: into.name,
              from: from.name,
              how: answer ? 'answer' : 'capitals',
            },
          ]
        : null;
    }
    case 'count': {
      const withLines = hosts.length > 0 && chance.is(0.5);
      const host = withLines ? chance.pick(hosts) : link_!.to;
      const of = withLines ? linesOf(host) : link_!.type;
      if (!movesIn(parts, host).length) return null;
      const at = stagesIn(parts, of);
      return [
        {
          part: 'count',
          type: host,
          over: of,
          link: withLines ? 'parent' : host,
          ...(at.length && chance.is(0.6)
            ? { stages: chance.some(at, 1) }
            : {}),
          than: chance.is(0.7) ? 'greaterThan' : 'lessThan',
          by: chance.pick([0, 1]),
          move: chance.pick(lateMoves(host)),
        },
      ];
    }
  }
}
function testBy(
  chance: Chance,
  parts: Part[],
  one: string,
  to: string | undefined,
  atSave: boolean,
): Test | null {
  const by = () => chance.pick([2, 5, 8]);
  switch (
    chance.weighed([
      [4, 'number'],
      [3, 'answer'],
      [2, 'answerOr'],
      [1, 'ifThen'],
      [1, 'order'],
      [to ? 2 : 0, 'linkedNumber'],
      [to && stagesIn(parts, to).length ? 3 : 0, 'linkedStage'],
    ] as const)
  ) {
    case 'number': {
      const box = boxOf(chance, parts, one, ['number']);
      return box.name
        ? {
            test: 'number',
            box: box.name,
            // The compiler takes no check at a save that leaves one value.
            than: chance.pick(
              atSave
                ? (['greaterThan', 'lessThan'] as const)
                : (['greaterThan', 'lessThan', 'equal'] as const),
            ),
            by: by(),
          }
        : null;
    }
    case 'answer': {
      const box = boxOf(chance, parts, one, ['choice']);
      return box.name
        ? {
            test: 'answer',
            box: box.name,
            answer: chance.pick(ANSWERS),
            ...(atSave ? { not: true } : {}),
          }
        : null;
    }
    case 'answerOr': {
      const box = boxOf(chance, parts, one, ['choice']);
      const or = boxOf(chance, parts, one, ['text']);
      return box.name && or.name && !or.must
        ? {
            test: 'answerOr',
            box: box.name,
            answer: chance.pick(ANSWERS),
            or: or.name,
          }
        : null;
    }
    case 'ifThen': {
      const box = boxOf(chance, parts, one, ['date']);
      const then = boxOf(chance, parts, one, ['text']);
      return box.name && then.name && !then.must
        ? { test: 'ifThen', box: box.name, then: then.name }
        : null;
    }
    case 'order': {
      const box = boxOf(chance, parts, one, ['number']);
      const below = boxOf(chance, parts, one, ['number'], [box.name]);
      return box.name && below.name && box.name !== below.name
        ? { test: 'order', box: box.name, below: below.name }
        : null;
    }
    case 'linkedNumber': {
      const box = boxOf(chance, parts, to!, ['number']);
      return box.name
        ? {
            test: 'linkedNumber',
            link: to!,
            box: box.name,
            than: chance.pick(['greaterThan', 'lessThan'] as const),
            by: by(),
          }
        : null;
    }
    case 'linkedStage':
      return {
        test: 'linkedStage',
        link: to!,
        stage: chance.pick(stagesIn(parts, to!)),
      };
  }
}

/** Roles, a yes that one of them gives, lines somebody made themselves, a box
 * that a role does not see; and often a company in which only they work. */
function withPeople(chance: Chance, world: World): World {
  const parts = [...world.parts];
  const types = parts.flatMap((one) => (one.part === 'type' ? [one.type] : []));
  const hosts = parts.flatMap((one) =>
    one.part === 'lines' ? [linesOf(one.type)] : [],
  );
  const rights = (one: string) => [
    `${one} read`,
    `${one} create`,
    `${one} update`,
    ...(chance.is(0.8) ? [`${one} archive`] : []),
    ...movesIn(parts, one).map((move) => `${one} ${move.join('>')}`),
  ];
  const everything = [
    ...[...types, ...hosts].flatMap(rights),
    ...parts.flatMap((one) =>
      one.part === 'button' ? [`${one.from} makes ${one.to}`] : [],
    ),
  ];
  // Two share the work, or one does it all but for what is left out by chance.
  const second = [...types, ...hosts].flatMap((one) => [`${one} read`]);
  const clerk = everything.filter((one) => {
    if (!/ (?:create|update)$|>/u.test(one) || !chance.is(0.12)) return true;
    second.push(one);
    return false;
  });
  parts.push({ part: 'role', role: 'Clerk', takes: clerk });
  parts.push({ part: 'role', role: 'Keeper', takes: second });
  const withMoves = types.filter((one) => movesIn(parts, one).length);
  if (withMoves.length && chance.is(0.6)) {
    const one = chance.pick(withMoves);
    const size = boxesIn(parts, one).find(({ kind }) => kind === 'number');
    const steps = chance.weighed([
      [3, 0],
      [2, 1],
      [2, 2],
    ] as const);
    parts.push({
      part: 'yes',
      type: one,
      on:
        !steps && chance.is(0.3)
          ? { changesIn: chance.some(stagesIn(parts, one), 1) }
          : chance.pick(movesIn(parts, one)),
      role: chance.pick(['Keeper', 'Keeper', 'Clerk']),
      ...(steps ? { steps } : {}),
      ...(steps && size && chance.is(0.4)
        ? { aboveOnly: [size.name, 5] as const }
        : {}),
    });
  }
  if (hosts.length && chance.is(0.5)) {
    const one = chance.pick(hosts);
    const takes = [`${one} read`, `${one} update`, `${ownerOf(one)} read`];
    parts.push({ part: 'role', role: 'Looker', takes });
    parts.push({ part: 'ownLines', role: 'Looker', type: one });
    // The clerk writes them, and only the looker may correct them.
    const at = parts.findIndex(
      (part) => part.part === 'role' && part.role === 'Clerk',
    );
    if (chance.is(0.7))
      parts[at] = {
        part: 'role',
        role: 'Clerk',
        takes: clerk.filter((right) => right !== `${one} update`),
      };
  }
  if (chance.is(0.25)) {
    const seen = types.flatMap((one) =>
      boxesIn(parts, one).map((box) => [one, box.name] as const),
    );
    if (seen.length) {
      const [one, box] = chance.pick(seen);
      parts.push({ part: 'hidden', role: 'Clerk', type: one, box });
    }
  }
  const roles = parts.flatMap((one) => (one.part === 'role' ? [one.role] : []));
  return standing({
    parts,
    ...(chance.is(0.7)
      ? { staff: roles.filter((one) => one !== 'Keeper' || chance.is(0.75)) }
      : {}),
  });
}

// ---------------------------------------------------------- taking away

/** How much there is in a world: what is taken away makes it less. */
export const sizeOf = (world: World) => JSON.stringify(world).length;
/** Each world with one thing less, the largest things first. What stood on what
 * went goes with it. */
export function smallerOnes(world: World): readonly World[] {
  const { parts } = world;
  const without = (at: number, instead?: Part): World =>
    standing({
      ...world,
      parts: parts.flatMap((one, other) =>
        other === at ? (instead ? [instead] : []) : [one],
      ),
    });
  const made: World[] = [];
  if (world.staff) made.push({ parts });
  if (parts.some((one) => one.part === 'role') && !world.staff)
    made.push(standing({ parts: parts.filter((one) => one.part !== 'role') }));
  parts.forEach((part, at) => made.push(without(at)));
  parts.forEach((part, at) => {
    if (part.part === 'type' || part.part === 'lines') {
      part.boxes.forEach((box) => {
        if (part.part === 'lines' && box.name === 'Item') return;
        made.push(
          without(at, {
            ...part,
            boxes: part.boxes.filter((one) => one !== box),
          }),
        );
        if (box.must)
          made.push(
            without(at, {
              ...part,
              boxes: part.boxes.map((one) =>
                one === box ? { name: box.name, kind: box.kind } : one,
              ),
            }),
          );
      });
    }
    if (part.part === 'stages') {
      if (part.moves.length > 1)
        for (const move of part.moves.slice(0).reverse()) {
          const moves = part.moves.filter((one) => one !== move);
          if (moves[0]![0] !== 'One' || !reached(moves)) continue;
          const there = new Set(moves.flat());
          made.push(
            without(at, {
              ...part,
              moves,
              locked: part.locked.filter((one) => there.has(one)),
            }),
          );
        }
      for (const one of part.locked)
        made.push(
          without(at, {
            ...part,
            locked: part.locked.filter((other) => other !== one),
          }),
        );
    }
    const fewer = <K extends string>(key: K, some: readonly Stage[]) =>
      some.length > 1
        ? some.map((one) => ({
            ...part,
            [key]: some.filter((other) => other !== one),
          }))
        : [];
    if (part.part === 'editable')
      for (const one of fewer('stages', part.stages))
        made.push(without(at, one as Part));
    if (part.part === 'button') {
      for (const key of ['at', 'marks', 'lines', 'day'] as const)
        if (part[key])
          made.push(
            without(
              at,
              Object.fromEntries(
                Object.entries(part).filter(([other]) => other !== key),
              ) as unknown as Part,
            ),
          );
      for (const copy of part.copies)
        made.push(
          without(at, {
            ...part,
            copies: part.copies.filter((one) => one !== copy),
          }),
        );
    }
    if (part.part === 'step' && part.goesOn) {
      const { goesOn: _, ...rest } = part;
      made.push(without(at, rest));
    }
    if (part.part === 'waits') {
      const { asks } = part;
      if ('stages' in asks && asks.stages.length > 1)
        for (const one of asks.stages)
          made.push(
            without(at, {
              ...part,
              asks: {
                ...asks,
                stages: asks.stages.filter((other) => other !== one),
              } as Ask,
            }),
          );
      if ('noneGoes' in asks || 'emptyGoes' in asks) {
        const {
          noneGoes: _n,
          emptyGoes: _e,
          ...rest
        } = asks as {
          noneGoes?: true;
          emptyGoes?: true;
        } & Ask;
        made.push(without(at, { ...part, asks: rest as Ask }));
      }
    }
    if (part.part === 'yes' && part.aboveOnly) {
      const { aboveOnly: _, ...rest } = part;
      made.push(without(at, rest));
    }
    if (part.part === 'yes' && (part.steps ?? 0) > 1)
      made.push(without(at, { ...part, steps: 1 }));
  });
  const size = sizeOf(world);
  const seen = new Set<string>();
  return made.filter((one) => {
    const key = JSON.stringify(one);
    // To take away “nobody but the staff” or a must is less too.
    if (seen.has(key) || sizeOf(one) >= size) return false;
    seen.add(key);
    return one.parts.some(({ part }) => part === 'type');
  });
}
const FRAME = new Set<Part['part']>([
  'type',
  'link',
  'lines',
  'stages',
  'role',
  'hidden',
  'ownLines',
]);
/** Without boxes, lines and record types that nothing speaks of. */
export function trimmed(world: World): World {
  const spoken = new Set(
    world.parts.flatMap((part) =>
      // A role takes what is there, and a link names both its types.
      part.part === 'link' || part.part === 'stages' || part.part === 'lines'
        ? []
        : names(part),
    ),
  );
  const types = new Set(
    [...spoken].map((one) => one.split(' ')[1]!.replace(/_lines$/u, '')),
  );
  const used = (one: string) => !types.size || types.has(one);
  const linked = (one: string) =>
    [...spoken].some((other) => other.startsWith(`type ${linesOf(one)}`)) ||
    [...spoken].some((other) => other.split(' ')[1] === linesOf(one));
  return standing({
    ...world,
    parts: world.parts.flatMap((part): Part[] => {
      if (part.part === 'type')
        return used(part.type)
          ? [
              {
                ...part,
                boxes: part.boxes.filter((box) =>
                  spoken.has(b(part.type, box.name)),
                ),
              },
            ]
          : [];
      if (part.part === 'lines')
        return linked(part.type)
          ? [
              {
                ...part,
                boxes: part.boxes.filter(
                  (box) =>
                    box.name === 'Item' ||
                    spoken.has(b(linesOf(part.type), box.name)),
                ),
              },
            ]
          : [];
      return [part];
    }),
  });
}
/** Worlds with one or two or three of the things that something does or asks,
 * and no more than those stand on; the least first. */
export function coresOf(
  world: World,
  { type, of }: { readonly type: string; readonly of: string },
): readonly World[] {
  const frame = world.parts.filter(({ part }) => FRAME.has(part));
  const does = world.parts.filter(({ part }) => !FRAME.has(part));
  const sets: Part[][] = does.map((one) => [one]);
  does.forEach((one, at) => {
    does.slice(at + 1).forEach((two, next) => {
      sets.push([one, two]);
      for (const three of does.slice(at + next + 2))
        sets.push([one, two, three]);
    });
  });
  const withRoles = world.parts.some(({ part }) => part === 'role');
  // One of them stands on the act, or on the stage, that the find is about.
  const [, stage] = of.split(' at ');
  const about = (part: Part) => {
    if (part.part === 'button') return of === `${part.from} makes ${part.to}`;
    if (!('type' in part) || part.type !== type) return false;
    const move = 'move' in part ? part.move : 'at' in part ? part.at : null;
    return (
      !isMove(move) ||
      (stage ? move[0] === stage : of === `${type} ${move.join('>')}`)
    );
  };
  const near = sets.filter((some) => some.some(about));
  const made = (near.length ? near : sets).flatMap((some) => {
    const parts = world.parts.filter(
      (part) => frame.includes(part) || some.includes(part),
    );
    return [
      ...(withRoles
        ? [{ parts: parts.filter(({ part }) => part !== 'role') }]
        : []),
      { ...world, parts },
    ].map((one) => trimmed(standing(one)));
  });
  const seen = new Set<string>();
  return made
    .filter((one) => {
      const key = JSON.stringify(one);
      return sizeOf(one) < sizeOf(world) && !seen.has(key) && seen.add(key);
    })
    .sort((left, right) => sizeOf(left) - sizeOf(right));
}
/** Every stage is still reached from the first one. */
function reached(moves: readonly Move[]): boolean {
  const there = new Set<Stage>(['One']);
  for (let before = 0; before !== there.size;) {
    before = there.size;
    for (const [from, to] of moves) if (there.has(from)) there.add(to);
  }
  return moves.every(([from]) => there.has(from));
}
