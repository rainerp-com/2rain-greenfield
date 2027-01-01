/**
 * SETUP-CHECK-4: a small world that is walked. For one record type it holds one
 * record of it and one of each type its acts look at (two where “every”, a line
 * or a count asks for it), and starts with nothing there. A step is one act of
 * one person who may do it, with all it does to the other records, as the
 * statements say. So nothing “helps” that nobody does, and what one record did
 * before is there when it does the next thing.
 *
 * Values are followed by the cases that the checks tell apart. While somebody
 * can still change one it is OPEN: whatever is asked of it can be filled in. It
 * is fixed, in every case that is possible, by the step that closes its box.
 *
 * What cannot be followed (an engine's inside, a formula, more records or states
 * than `MAX_WALK_RECORDS` and `MAX_WALK_STATES`) makes a step a “perhaps”: what
 * is found only over such a step is “not known”, never good and never a fault.
 */
import { operandKeyOf } from './config-condition.js';
import type { Walk } from './config-check.js';
import {
  isMove,
  type Act,
  type Makes,
  type Need,
  type Stages,
  type Want,
} from './config-contract.js';
import type { ResolvedOperand } from './formula-validation.js';

type Json = Readonly<Record<string, unknown>>;
export type Rule = Need & { readonly want: Extract<Want, { kind: 'holds' }> };
type Step = NonNullable<Act['also']>[number];
/** What the walk has to know of a design; it is read once, before. */
export type Ground = ReturnType<Walk['ground']>;

/** The most records in one small world, and the most states of it. */
const MAX_WALK_RECORDS = 7;
export const MAX_WALK_STATES = 1_500;
/** And how many links away one of them may stand. */
const MAX_WALK_FAR = 3;
/** Ways in which one act can be done in one state: values, links, answers. */
const MAX_PICKS = 400;

/** Yes, no, or that it is not known, and why. */
export type Answer =
  | { readonly is: 'yes' | 'no' }
  | { readonly is: 'perhaps'; readonly why: string };
const YES: Answer = { is: 'yes' };
const NO: Answer = { is: 'no' };
const perhaps = (why: string): Answer => ({ is: 'perhaps', why });
const yesIf = (is: boolean) => (is ? YES : NO);
/** Of answers that all have to be yes; `none`: there are none. */
const allOf = (all: readonly Answer[], none = YES): Answer =>
  all.find(({ is }) => is === 'no') ??
  all.find(({ is }) => is === 'perhaps') ??
  none;
/** Of answers of which one has to be yes. */
const oneOf = (all: readonly Answer[], none = NO): Answer =>
  all.find(({ is }) => is === 'yes') ??
  all.find(({ is }) => is === 'perhaps') ??
  none;

/** What stops an act where it was tried. */
export interface Block {
  readonly act: Act;
  readonly need?: Need;
  readonly step?: Step;
  readonly why: string;
  /** The records that stand wrong for it. */
  readonly waitsFor: readonly number[];
  /** How many of its needs were met before that one: how near it came. */
  readonly near?: number;
}
const stop = (act: Act, need?: Need, more: Partial<Block> = {}): Block => ({
  ...{ act, why: '', waitsFor: [], ...more },
  ...(need ? { need } : {}),
});

/** A value or a link of a record, and its place in a state. */
interface Place {
  readonly id: string;
  readonly at: number;
  readonly slot: Slot;
  readonly must: boolean;
  /** Of a link, the records it can lead to; -1: one that is not followed. */
  readonly to?: number[];
  /** Of a value, its cases; the first: empty. */
  readonly cases: readonly ResolvedOperand[];
  /** Left empty, something else may still fill it in. */
  readonly soft?: boolean;
  /** Not one value but whether these agree, or are said by no other. */
  readonly agree?: readonly string[];
  /** Neither: whether a button that works once was pressed here (its act), or
   * has made this record. */
  readonly pressed?: Act;
  /** Nor that, but where a row beside its stages stands. */
  readonly row?: Stages;
}
interface Slot {
  readonly n: number;
  readonly entityId: string;
  readonly at: number;
  readonly stages: readonly string[];
  readonly links: Map<string, Place>;
  readonly vals: Map<string, Place>;
  /** Its stage matters to somebody. */
  staged: boolean;
  /** A second one of the same, over this link. */
  readonly twin?: number;
  /** It is here because it links to that one. */
  readonly over?: { readonly link: string; readonly slot: number };
  /** How many links it is away from the record the world is about. */
  readonly far: number;
  acts: readonly Act[];
}
type Found = Slot | 'none' | 'beyond';
type State = readonly number[];
/** One act, done in one way: what was chosen for it, and what comes of it. */
interface Edge {
  readonly act: Act;
  readonly slot: number;
  readonly state: number[];
  /** Values and links by their place. */
  readonly picks: ReadonlyMap<number, number>;
  /** Not for sure, and why. */
  readonly why?: string;
  /** Another record takes the place of this one. */
  readonly anew?: number;
}
interface Reached {
  readonly state: State;
  readonly sure: boolean;
  readonly from: number;
  readonly by?: Edge;
  /** Two of the same that changed places then, so that they stand in order. */
  readonly swaps: readonly (readonly [Slot, Slot])[];
}
/** A button on another record that makes this one; `of`: one is made for each
 * of these that links to that record. */
interface Button {
  readonly act: Act;
  readonly made: Makes;
  readonly on: Slot;
  readonly of?: Slot | undefined;
}
/** The record that is being made, by hand or by a button on another one. */
type Fresh = Partial<Button> & { readonly slot: Slot; readonly by: Act };

/** One press on a way: it can be done just so. */
export interface WayStep {
  readonly act: Act;
  /** The record by its type and number, as people would call it. */
  readonly record: string;
  readonly entityId: string;
  readonly by: string;
  /** What is filled in; `true`: anything of its kind. */
  readonly values: Readonly<Record<string, string | true>>;
  readonly links: Readonly<Record<string, string>>;
  /** These say yes first, one after another, as far as each is asked. */
  readonly yes?: readonly string[];
  /** What it makes as well, by type. */
  readonly makes?: Readonly<Record<string, string>>;
}
type Draft = { -readonly [K in keyof WayStep]: WayStep[K] } & {
  values: Record<string, string | true>;
};

const OPEN = 0;
const EMPTY = 1;
const NONE: ResolvedOperand = { status: 'absent' };
const text = (value: string): ResolvedOperand => ({
  ...{ status: 'present', scalar: { kind: 'text', value } },
});
const shows = (act: Act | undefined, id: string) =>
  act?.shows.some(({ value }) => value === id) === true;
const fills = (act: Act, id: string) =>
  act.fills.some(({ value, mayFail }) => value === id && !mayFail);
const rowPlace = (row: string) => `~row ${row}`;
const pressedBy = (actId: string) => `~pressed ${actId}`;
// A return visit can itself request another visit. Its own button and the
// button that made it are independent, even when both have the same ID.
const occupiedBy = (act: Act) => `~occupied ${act.actId}`;
/** The same by the act: it is asked at each try. */
const MARKS = new WeakMap<Act, string>();
const markOf = (act: Act): string => {
  const mark = MARKS.get(act) ?? pressedBy(act.actId);
  MARKS.set(act, mark);
  return mark;
};
/** Who made a record, where that decides who may change it: a value of it. */
const MAKER = '~maker';
const isSlot = (one: Found | undefined): one is Slot => typeof one === 'object';

export class World {
  readonly slots: Slot[] = [];
  /** Of each place of a state, whose value or link it is; none: a stage. */
  readonly #places: (Place | undefined)[] = [];
  readonly reached: Reached[] = [];
  /** From where each state was reached; `away`: by an Archive. */
  readonly #back: { from: number; sure: boolean; away: boolean }[][] = [];
  /** For each act of the record it is about, by stage, the first time it was
   * done, for sure if it ever was. */
  readonly done = new Map<
    string,
    Map<string | null, { at: number; edge: Edge; sure: boolean }>
  >();
  /** Why something was a “perhaps”: the first reason, by act. */
  readonly #unsure = new Map<string, string>();
  /** Acts that a step of an act does and that needed a yes there. */
  readonly yesOf = new Map<Act, Set<Act>>();
  /** It has more states than are followed. */
  cut = false;
  /** Something hung on a record that stands farther away than was looked. */
  hangs = false;
  /** A button that makes such a record stands farther away than was looked. */
  short = false;
  /** Links over which not as many records are there as were asked for. */
  readonly #few = new Set<string>();
  constructor(
    readonly ground: Ground,
    readonly entityId: string,
    /** How far away records are followed. */
    readonly far: number,
  ) {
    this.#slot(entityId, 0)!.staged = true;
    this.#look();
  }

  // -------------------------------------------------------------- the world

  #slot(
    entityId: string,
    far: number,
    more: Pick<Slot, 'twin' | 'over'> = {},
  ): Slot | undefined {
    if (far > this.far || this.slots.length >= MAX_WALK_RECORDS)
      return undefined;
    const made: Slot = {
      ...{ n: this.slots.length, entityId, at: this.#places.length, far },
      stages: this.ground.stages(entityId),
      ...{ links: new Map(), vals: new Map(), staged: false, acts: [] },
      ...more,
    };
    this.#places.push(undefined);
    this.slots.push(made);
    return made;
  }
  #place(slot: Slot, id: string, more: Partial<Place>): Place {
    const one: Place = {
      ...{ id, slot, at: this.#places.length, must: false, cases: [], ...more },
    };
    this.#places.push(one);
    (one.to ? slot.links : slot.vals).set(id, one);
    return one;
  }
  /** A row beside its stages is followed too. */
  #row(slot: Slot, row: string): void {
    const stages = this.ground
      .rows(slot.entityId)
      .find((one) => one.row === row);
    if (!stages || slot.vals.has(rowPlace(row))) return;
    slot.staged = true;
    this.#place(slot, rowPlace(row), {
      ...{ agree: [], must: true, row: stages },
      cases: stages.states.map(({ stateId }) => text(stateId)),
    });
  }
  /** Where such a row stands in a state; nothing: nobody states that row. */
  #standsIn(slot: Slot, row: string, state: State): string | undefined {
    const place = slot.vals.get(rowPlace(row));
    return place?.row!.states[state[place.at]! - 1]?.stateId;
  }
  /** Whether the rows beside its stages let an act begin. */
  #fits(slot: Slot, { beside = [] }: Act, state: State): boolean {
    return beside.every(({ row, from }) => {
      const stands = this.#standsIn(slot, row, state);
      return !from || stands === undefined || from.includes(stands);
    });
  }
  /** What an act does in those rows. */
  #moves(slot: Slot, { label, beside = [] }: Act): void {
    for (const { row, to } of beside) {
      const place = slot.vals.get(rowPlace(row));
      if (!place)
        this.#why ??= `Where “${label}” begins and leads to is stated by nobody.`;
      else if (to !== undefined)
        this.#now[place.at] =
          place.row!.states.findIndex(({ stateId }) => stateId === to) + 1;
    }
  }
  /** The record this link leads to; made where it is followed. */
  #over(slot: Slot | undefined, id: string, follow = true): Slot | undefined {
    const link = this.ground.link(id);
    if (!slot || link?.from !== slot.entityId) return undefined;
    const to = (
      slot.links.get(id) ?? this.#place(slot, id, { must: link.must, to: [] })
    ).to!;
    if (slot.over?.link === id) to[0] = slot.over.slot;
    else if (!follow && !to.length) to.push(-1);
    else if (follow && (to[0] ?? -1) < 0) {
      // A second one of the same looks at the very same records.
      const theirs =
        slot.twin === undefined
          ? undefined
          : this.#over(this.slots[slot.twin], id);
      to.length = 0;
      for (const one of theirs ? [theirs] : this.slots)
        if (one.entityId === link.to && one !== slot && one.twin === undefined)
          to.push(one.n);
      // Or another one than those there. In a chain of one type the first that
      // does something has none before it that did, so two are enough.
      if (!to.length || (!theirs && link.to !== link.from))
        to.push(this.#slot(link.to, slot.far + 1)?.n ?? -1);
    }
    return this.slots[to[0]!];
  }
  /** Those that link here over this; two, where every one of them is asked. */
  #here(slot: Slot, id: string, two: boolean): readonly Slot[] {
    const link = this.ground.link(id);
    if (link?.to !== slot.entityId) return [];
    const found = this.slots.filter(
      (one) =>
        one.entityId === link.from &&
        (one.over?.link === id
          ? one.over.slot === slot.n
          : one.links.get(id)?.to!.includes(slot.n)),
    );
    while (found.length < (two ? 2 : 1)) {
      const [first] = found;
      const made = this.#slot(link.from, first?.n === 0 ? 1 : slot.far + 1, {
        over: { link: id, slot: slot.n },
        ...(first ? { twin: first.n } : {}),
      });
      if (!made) {
        this.#few.add(`${String(slot.n)} ${id}`);
        break;
      }
      found.push(made);
    }
    for (const one of found) this.#over(one, id);
    return found;
  }
  /** A value of a record is followed, or its stage is. */
  #ask(slot: Slot | undefined, id: string): void {
    const { ground } = this;
    if (!slot || slot.vals.has(id)) return;
    if (ground.stageOf(slot.entityId) === id) slot.staged = true;
    const known = ground.value(id);
    if (known.is === 'link') this.#over(slot, id, false);
    if (known.is !== 'typed') return;
    const { must, soft } = known;
    this.#place(slot, id, { must, soft, cases: ground.cases(id) });
    slot.staged = true;
    // What a check at the save ties to it is followed too.
    for (const rule of ground.saved(slot.entityId)) {
      const reads = ground.operands(rule);
      if (reads.some((one) => one.kind !== 'path' && operandKeyOf(one) === id))
        this.#operands(slot, reads);
    }
  }
  #operands(slot: Slot, reads: readonly Json[]) {
    for (const one of reads)
      if (one.kind !== 'path') this.#ask(slot, operandKeyOf(one));
      else
        this.#ask(
          (one.relationIds as string[]).reduce<Slot | undefined>(
            (at, id) => this.#over(at, id),
            slot,
          ),
          String(one.fieldId),
        );
  }
  /** Everything an act looks at or changes stands in the world. */
  #reads(slot: Slot, act: Act): void {
    const { ground } = this;
    for (const { row } of act.beside ?? []) this.#row(slot, row);
    for (const need of act.needs) {
      if (need.otherwise === 'warn' || need.sometimes) continue;
      const { want, where, same } = need;
      if (same) {
        this.#over(this.#over(slot, same.over), same.theirs);
        this.#over(slot, same.own);
        continue;
      }
      if (
        want.kind === 'changed' &&
        want.others &&
        ground.leaves(slot.entityId, want.others)
      ) {
        // Those that are followed are looked at; any other one goes some day.
        const all = this.slots.filter((one) => this.#like(one, slot));
        for (const one of all.length > 1 ? all : []) {
          one.staged = true;
          for (const id of want.values) this.#over(one, id);
        }
      } else if (want.kind === 'changed') {
        const id = `~${want.values.join(' ')}`;
        if (!slot.vals.has(id))
          this.#place(slot, id, {
            agree: want.values,
            cases: [NONE, text('yes')],
          });
      }
      if (want.kind === 'holds')
        this.#operands(slot, ground.operands(need as Rule));
      if (want.kind === 'made')
        for (const one of want.by) {
          const by = ground.acts.get(one);
          if (by) this.#marked(slot, by);
        }
      const row = want.kind === 'stage' ? want.row : undefined;
      if (row !== undefined && where.at === 'own') this.#row(slot, row);
      const id =
        want.kind === 'filled' || want.kind === 'answer' ? want.value : '';
      if (where.at === 'own') this.#ask(slot, id);
      else if (where.relationId.includes(' ')) continue;
      else if (where.at === 'linked') {
        // A plain record can simply be made; only one that waits is followed.
        const link = ground.link(where.relationId);
        if (want.kind === 'some' && (!link || this.#plain(link.to))) continue;
        const to = this.#over(slot, where.relationId);
        if (!to) continue;
        if (row !== undefined) this.#row(to, row);
        if (want.kind === 'stage') to.staged = true;
        this.#ask(to, id);
        if (want.kind === 'line')
          for (const one of this.#here(to, want.relationId, true))
            for (const { fieldId } of want.answers) this.#ask(one, fieldId);
      }
      // What keeps a record from its archive is asked only where it is there.
      else if (want.kind !== 'none')
        for (const one of this.#here(
          slot,
          where.relationId,
          want.kind !== 'some' && !('one' in want && want.one),
        )) {
          if (row !== undefined) this.#row(one, row);
          if (want.kind === 'stage') {
            one.staged = true;
            for (const actId of want.madeBy ?? []) {
              const by = ground.acts.get(actId);
              if (by) this.#marked(one, by);
            }
          }
          this.#ask(one, id);
          if (want.kind === 'line')
            for (const line of this.#here(one, want.relationId, true))
              for (const { fieldId } of want.answers) this.#ask(line, fieldId);
        }
    }
    for (const { actId, madeBy, where, mayStay, sets } of act.also ?? []) {
      const other = ground.acts.get(actId);
      // What an earlier step made is looked at as well.
      if (other && madeBy)
        for (const [made, by] of this.#buttons)
          if (by.some((one) => one.act.actId === madeBy && one.on === slot))
            this.#reads(made, other);
      if (!other || madeBy || where.at !== 'linked') continue;
      // What may stay undone matters only where that record is there anyhow.
      const there = slot.links.get(where.relationId)?.to![0] ?? -1;
      const to =
        mayStay && there < 0 ? undefined : this.#over(slot, where.relationId);
      if (to && other.from) to.staged = true;
      if (to && (isMove(other) || sets !== undefined)) this.#reads(to, other);
    }
  }
  /** Another record of the same type. */
  readonly #like = (one: Slot, { entityId }: Slot) => one.entityId === entityId;
  /** Whether a record of a type can be made with nothing else in mind. */
  #plain(entityId: string, seen: readonly string[] = [this.entityId]): boolean {
    const maker = this.ground.maker(entityId);
    return (
      !seen.includes(entityId) &&
      maker !== undefined &&
      this.ground.may(maker) &&
      maker.needs.every((need) =>
        need.where.at === 'own'
          ? need.want.kind !== 'holds' ||
            this.ground
              .operands(need as Rule)
              .every(({ kind }) => kind !== 'path')
          : need.where.at === 'linked' &&
            need.want.kind === 'some' &&
            this.#plain(this.ground.link(need.where.relationId)?.to ?? '', [
              ...seen,
              entityId,
            ]),
      )
    );
  }
  /** Nobody makes one by hand: an engine or an import does. */
  readonly #given = new Map<string, Act>();
  #comes(entityId: string): Act {
    const known = this.#given.get(entityId) ?? {
      ...{ actId: `comes ${entityId}`, block: 'the check', entityId },
      label: `New ${this.ground.name(entityId)}`,
      by: { kind: 'step', says: 'an engine' },
      ...{ makes: true, shows: [], fills: [], needs: [] },
    };
    this.#given.set(entityId, known);
    return known;
  }
  /** Beginnings in a later stage of which nobody says from which record. */
  readonly #beginsAt = new Map<Act, string>();
  #begun(slot: Slot, stage: string): void {
    const actId = `comes ${slot.entityId} ${stage}`;
    if (this.#given.has(actId)) return;
    const act = { ...this.#comes(slot.entityId), actId };
    this.#given.set(actId, act);
    this.#beginsAt.set(act, stage);
  }
  /** The acts that matter, and what they look at, until nothing is new. */
  #look() {
    const { ground } = this;
    for (const { row } of ground.rows(this.entityId))
      this.#row(this.slots[0]!, row!);
    const size = () =>
      this.#places.length +
      this.slots.reduce((all, { acts }) => all + acts.length, 0);
    for (let was = -1; was !== size();) {
      was = size();
      for (const slot of [...this.slots]) {
        const own = (ground.of.get(slot.entityId) ?? []).filter(
          (act) =>
            !act.after &&
            (slot.n === 0 ||
              act.makes ||
              (act.unasked && slot.over !== undefined) ||
              (act.to !== undefined && slot.staged) ||
              act.beside?.some(({ row }) => slot.vals.has(rowPlace(row))) ||
              (!isMove(act) &&
                act.shows.some(({ value }) => slot.links.has(value)))),
        );
        slot.acts =
          own.some(({ makes }) => makes) || this.#buttons.get(slot)
            ? own
            : [...own, this.#comes(slot.entityId)];
        slot.acts = [
          ...slot.acts,
          ...[...this.#beginsAt.keys()].filter(
            ({ entityId }) => entityId === slot.entityId,
          ),
        ];
        for (const act of slot.acts) this.#reads(slot, act);
        for (const act of slot.n === 0 ? slot.acts : [])
          for (const made of act.alsoMakes ?? [])
            if (
              made.back !== undefined &&
              (this.#once(act) || this.#checked(made) || this.#movedOn(act))
            )
              this.#here(slot, made.back, false);
        // And whatever closes a box: a stage, a check at its save, or who made it.
        for (const val of slot.vals.values())
          for (const act of this.#editors(val)) {
            for (const { want, where } of act.needs)
              if (want.kind === 'stage' && where.at === 'linked') {
                const to = this.#over(slot, where.relationId);
                if (to) to.staged = true;
              }
            for (const rule of this.#standing(slot, act))
              this.#operands(slot, ground.operands(rule));
          }
        const { makers } = ground.madeBy(slot.entityId);
        if (makers.length && !slot.vals.has(MAKER))
          this.#place(slot, MAKER, {
            ...{ agree: [], must: true },
            cases: [NONE, ...makers.map(text)],
          });
        this.#byButton(slot);
      }
    }
  }
  /** What a button copies is asked by a check of the record it makes. */
  #checked({ entityId, copies = [] }: Makes): boolean {
    const maker = this.ground.maker(entityId);
    return (
      maker !== undefined &&
      this.ground
        .rules(maker)
        .some((rule) =>
          this.ground
            .operands(rule)
            .some((one) =>
              copies.some(
                ({ to }) => one.kind !== 'path' && operandKeyOf(one) === to,
              ),
            ),
        )
    );
  }
  /** Whether another act presses a button too that works only once. */
  #once(act: Act): boolean {
    return (
      act.alsoMakes?.some(({ once }) => once) === true &&
      (this.ground.of.get(act.entityId) ?? []).some(({ also }) =>
        also?.some(
          ({ actId, where, mayStay }) =>
            actId === act.actId && where.at === 'own' && !mayStay,
        ),
      )
    );
  }
  /** Whether an action presses it, and then does something with what it made. */
  #movedOn(act: Act): boolean {
    return (this.ground.of.get(act.entityId) ?? []).some(({ also }) =>
      also?.some(({ madeBy }) => madeBy === act.actId),
    );
  }
  #marked(slot: Slot, act: Act, id = markOf(act)): Place {
    const cases = [NONE, text('yes')];
    return (
      slot.vals.get(id) ??
      this.#place(slot, id, { agree: [], pressed: act, cases })
    );
  }
  /** Of what is asked at a save, what hangs on where records stand: whatever is
   * filled in, it is refused there. */
  #standing({ entityId }: Slot, act: Act): readonly Rule[] {
    return this.ground
      .rules(act)
      .filter((rule) =>
        this.ground
          .operands(rule)
          .some(
            (one) =>
              one.kind === 'path' ||
              operandKeyOf(one) === this.ground.stageOf(entityId),
          ),
      );
  }
  /** A button that makes such a record and leaves out, or fixes, what matters
   * is another beginning of it. */
  readonly #buttons = new Map<Slot, Button[]>();
  #byButton(slot: Slot) {
    const { ground } = this;
    const hand = ground.maker(slot.entityId);
    if (slot.twin !== undefined) return;
    for (const one of this.#buttons.get(slot) ?? [])
      this.#asksCopies(slot, one);
    for (const act of ground.acts.values())
      for (const made of act.alsoMakes ?? []) {
        const known = this.#buttons.get(slot) ?? [];
        const { copies, each, back = made.eachBack } = made;
        // It begins there, and from what is not said.
        if (
          made.entityId === slot.entityId &&
          made.stage !== undefined &&
          (!copies || back === undefined)
        )
          this.#begun(slot, made.stage);
        if (
          made.entityId !== slot.entityId ||
          !copies ||
          back === undefined ||
          known.some((one) => one.act === act)
        )
          continue;
        const puts = (id: string) => copies.some(({ to }) => to === id);
        const once = this.#once(act);
        if (
          !once &&
          made.stage === undefined &&
          !this.#movedOn(act) &&
          !slot.vals.has(markOf(act)) &&
          !(act.entityId === this.entityId && this.#checked(made)) &&
          hand &&
          !ground.shut(hand, null) &&
          [...slot.links.keys()].every((id) => id === back || puts(id)) &&
          [...slot.vals.values()].every(({ id, agree }) => agree || puts(id))
        )
          continue;
        // One for each line names the record of those lines, and not the line.
        const through =
          each !== undefined && ground.link(back)?.to !== act.entityId;
        const of = through ? this.#over(slot, back) : undefined;
        const on = through ? this.#over(of, each) : this.#over(slot, back);
        this.short ||= on === undefined;
        if (on?.entityId !== act.entityId) continue;
        if (of) of.staged = true;
        if (once || slot.vals.has(markOf(act))) {
          // Undo asks who made this one. A line button may still make the next one.
          this.#marked(slot, act);
          if (made.once && !each) this.#marked(on, act, occupiedBy(act));
        }
        this.#buttons.set(slot, [...known, { act, made, on, of }]);
        this.#reads(on, act);
        if (act.from || this.#movedOn(act)) on.staged = true;
        this.#asksCopies(slot, { act, made, on, of });
      }
  }
  /** What stands in a value that a button copies is asked where it is copied
   * from, whenever something looks at it here. */
  #asksCopies(slot: Slot, { made, on, of }: Button) {
    for (const { from, to } of made.copies ?? [])
      if (slot.vals.has(to) || slot.links.has(to))
        for (const one of of ? [on, of] : [on])
          if (this.ground.stands(from) === one.entityId) this.#ask(one, from);
  }
  readonly #edits = new Map<Place, readonly Act[]>();
  #editors(val: Place): readonly Act[] {
    const known =
      this.#edits.get(val) ??
      (this.ground.of.get(val.slot.entityId) ?? []).filter(
        (act) =>
          !act.makes &&
          !isMove(act) &&
          (val.agree ?? [val.id]).some((id) => shows(act, id)),
      );
    this.#edits.set(val, known);
    return known;
  }

  // ------------------------------------------------------- reading one state

  /** The state that is looked at, what was chosen for it so far, and the first
   * place that has still to be chosen. */
  #now: number[] = [];
  #picks: ReadonlyMap<number, number> = new Map();
  #missing = -1;
  #why: string | undefined;
  /** What the act itself asks for, and has to be given. */
  readonly #musts = new Set<number>();
  #new: Fresh | undefined;
  /** What a button of this very press made, by its act. */
  readonly #justMade = new Map<string, Slot>();
  /** A record that is not followed any more: the button made another one. */
  #again: number | undefined;

  #begin(state: State, picks: ReadonlyMap<number, number>): number[] {
    this.#now = [...state];
    this.#picks = picks;
    this.#missing = -1;
    this.#why = undefined;
    this.#new = undefined;
    this.#again = undefined;
    this.#musts.clear();
    this.#justMade.clear();
    return this.#now;
  }
  #there(slot: Slot): boolean {
    return this.#now[slot.at]! > 0;
  }
  #stage(slot: Slot, state: State = this.#now): string {
    return slot.stages[state[slot.at]! - 1] ?? '';
  }
  /** Something was read that is chosen for this one try. */
  #chosen = false;
  #read({ at }: Place): number {
    const stands = this.#now[at]!;
    if (stands) return stands;
    this.#chosen = true;
    const known = this.#picks.get(at);
    if (known === undefined && this.#missing < 0) this.#missing = at;
    return known ?? EMPTY;
  }
  /** The record a link leads to: none, one that is not followed, or this. */
  #to(slot: Slot, id: string): Found {
    const link = slot.links.get(id);
    const code = link ? this.#read(link) : -1;
    return code === EMPTY
      ? 'none'
      : (this.slots[link?.to![code - 2] ?? -1] ?? 'beyond');
  }
  #linking(slot: Slot, id: string): readonly Slot[] {
    return this.slots.filter(
      (one) =>
        one.links.has(id) && this.#there(one) && this.#to(one, id) === slot,
    );
  }
  #is(slot: Slot, id: string, values?: readonly string[]): Answer {
    const { ground } = this;
    if (ground.stageOf(slot.entityId) === id)
      return yesIf(!values || values.includes(this.#stage(slot)));
    const link = slot.links.get(id);
    if (link) return yesIf(this.#read(link) !== EMPTY);
    const val = slot.vals.get(id);
    if (!val) {
      const known = ground.value(id);
      return known.is === 'worked' ? known.says(values) : YES;
    }
    const one = val.cases[this.#read(val) - 1]!;
    if (one.status !== 'present' && val.soft)
      return perhaps(
        `“${ground.name(id)}” may be filled in by itself; what it is then is not followed.`,
      );
    return yesIf(
      one.status === 'present' &&
        (!values || values.includes(String(one.scalar.value))),
    );
  }
  /** Whether one of these acts made this record. */
  #madeBy(slot: Slot, by: readonly string[]): Answer {
    const made = by.some((actId) => {
      const mark = slot.vals.get(pressedBy(actId));
      return mark !== undefined && this.#now[mark.at]! > EMPTY;
    });
    if (made) return YES;
    // One that makes them in a way that the walk does not go may have done it.
    const loose = by.find(
      (actId) =>
        this.ground.acts
          .get(actId)
          ?.alsoMakes?.some(({ entityId }) => entityId === slot.entityId) &&
        !this.#buttons.get(slot)?.some(({ act }) => act.actId === actId),
    );
    return loose === undefined
      ? yesIf(false)
      : perhaps(
          `What “${this.ground.name(loose)}” makes is not followed here.`,
        );
  }
  /** Whether one need holds as things stand. */
  #holds(slot: Slot, act: Act, need: Need): Answer {
    const said = this.#met(slot, act, need);
    return said.is === 'no' && need.untold !== undefined
      ? perhaps(`${need.says}, with some answers to ${need.untold}.`)
      : said;
  }
  #met(slot: Slot, act: Act, need: Need): Answer {
    const { ground } = this;
    const { want, where, same } = need;
    if (same) return this.#agrees(slot, same);
    switch (want.kind) {
      case 'open':
        return perhaps(want.why);
      case 'reads':
        return perhaps('Nobody has stated what stands there.');
      case 'never':
        return NO;
      case 'settled':
        // To make the first one, something would have to be done on one before.
        return yesIf(
          want.by.some((id) => {
            const by = ground.acts.get(id);
            return (
              by &&
              ground.may(by) &&
              !(this.#new?.slot === slot && by.entityId === slot.entityId)
            );
          }),
        );
      case 'changed':
        return this.#rivals(slot, want).length
          ? NO
          : this.#is(slot, `~${want.values.join(' ')}`);
      case 'limit':
        if (want.stays) return YES;
        return allOf(
          want.values.flatMap((id) => {
            const known = ground.value(id);
            return known.is === 'worked' ? [known.says()] : [];
          }),
        );
      case 'made':
        return this.#madeBy(slot, want.by);
      case 'met':
      case 'yes':
      case 'refused':
      case 'holds':
        return YES;
    }
    if (where.at === 'own')
      return (want.kind === 'filled' &&
        (want.asked === false ||
          (shows(act, want.value) && (isMove(act) || act.makes)) ||
          fills(act, want.value))) ||
        want.kind === 'some'
        ? YES
        : this.#asks(slot, want);
    const id = where.relationId;
    if (id.includes(' '))
      return perhaps(
        'It looks at that through another record, and that is not followed.',
      );
    if (where.at === 'linked') {
      const to = this.#to(slot, id);
      const type = ground.link(id)?.to ?? '';
      // A link that is empty has nothing to look at.
      if (to === 'none') return YES;
      if (want.kind === 'some' && (to !== 'beyond' || this.#plain(type)))
        return YES;
      return to === 'beyond'
        ? this.#beyond(`The linked ${ground.name(type)} is not followed here.`)
        : this.#asks(to, want);
    }
    const there = this.#linking(slot, id);
    if (want.kind === 'none') return yesIf(!there.length);
    if (want.kind === 'some' && there.length) return YES;
    const all = there.map((one) => this.#asks(one, want));
    const one = want.kind === 'some' || ('one' in want && want.one);
    const said = one
      ? oneOf(all)
      : allOf(all, yesIf(there.length > 0 || where.none === 'meets'));
    // More of them could be there than are followed.
    return (said.is === (one ? 'no' : 'yes') || !there.length) &&
      ((this.#few.size > 0 && this.#few.has(`${String(slot.n)} ${id}`)) ||
        !this.slots.some(({ links }) => links.has(id)))
      ? this.#beyond('Not every record that links to it is followed.')
      : said;
  }
  #beyond(why: string): Answer {
    this.hangs = true;
    return perhaps(why);
  }
  /** Those that are followed, count, and say the same: over the same links. */
  #rivals(slot: Slot, { values, others }: Extract<Want, { kind: 'changed' }>) {
    return this.slots.filter(
      (one) =>
        one !== slot &&
        this.#like(one, slot) &&
        this.#there(one) &&
        others?.includes(this.#stage(one)) &&
        values.every((id) => {
          const to = this.#to(slot, id);
          return isSlot(to) && this.#to(one, id) === to;
        }),
    );
  }
  /** What is asked of a record that is there. */
  #asks(to: Slot, want: Want): Answer {
    switch (want.kind) {
      case 'stage': {
        const { row, stateIds, madeBy } = want;
        const made = madeBy ? this.#madeBy(to, madeBy) : YES;
        if (made.is !== 'yes') return made;
        if (row === undefined) return yesIf(stateIds.includes(this.#stage(to)));
        const stands = this.#standsIn(to, row, this.#now);
        return stands === undefined
          ? perhaps('Where that stands is stated by nobody.')
          : yesIf(stateIds.includes(stands));
      }
      case 'filled':
        return this.#is(to, want.value);
      case 'answer':
        return this.#is(to, want.value, want.values);
      case 'line': {
        const said = oneOf(
          this.#linking(to, want.relationId).map((line) =>
            allOf(
              want.answers.map(({ fieldId, value }) =>
                this.#is(line, fieldId, [value]),
              ),
            ),
          ),
        );
        return said.is === 'no' &&
          this.#few.has(`${String(to.n)} ${want.relationId}`)
          ? this.#beyond('Not every line of it is followed.')
          : said;
      }
      default:
        return YES;
    }
  }
  #agrees(slot: Slot, { own, over, theirs }: NonNullable<Need['same']>) {
    const [mine, through] = [this.#to(slot, own), this.#to(slot, over)];
    if (mine === 'none' || through === 'none') return YES;
    return mine === 'beyond' || through === 'beyond'
      ? this.#beyond('Whether the two links name the same one is not followed.')
      : yesIf(this.#to(through, theirs) === mine);
  }
  /** What some checks read, by its name in them. */
  readonly #reading = new WeakMap<
    readonly Rule[],
    readonly (readonly [string, Json])[]
  >();
  /** What stands for each value a condition reads. What is still open can be
   * anything that fits: nobody has to choose. */
  #values(slot: Slot, rules: readonly Rule[]) {
    const given = new Map<string, ResolvedOperand>();
    const all =
      this.#reading.get(rules) ??
      rules.flatMap((rule) =>
        this.ground
          .operands(rule)
          .map((one) => [operandKeyOf(one), one] as const),
      );
    this.#reading.set(rules, all);
    for (const [key, one] of all) {
      const at = this.#along(slot, one);
      if (at === 'none') given.set(key, NONE);
      if (!isSlot(at) || given.has(key)) continue;
      const id = String(one.fieldId ?? one.relationId ?? '');
      const link = one.kind === 'path' ? undefined : at.links.get(id);
      const val = at.vals.get(id);
      if (this.ground.stageOf(at.entityId) === id)
        given.set(key, text(this.#stage(at)));
      else if (link)
        given.set(key, this.#read(link) === EMPTY ? NONE : text('filled in'));
      else if (val && (this.#now[val.at] || this.#picks.has(val.at)))
        given.set(key, val.cases[this.#read(val) - 1]!);
    }
    return given;
  }
  /** The record a value is read from. */
  #along(slot: Slot, { kind, relationIds }: Json): Found {
    return (kind === 'path' ? (relationIds as string[]) : []).reduce<Found>(
      (at, id) => (isSlot(at) ? this.#to(at, id) : at),
      slot,
    );
  }
  /** While a way is written down: values with which the checks on it pass. */
  #heard: Map<Slot, Map<string, string | true>> | undefined;
  readonly #asked = new Map<string, Answer>();
  /** A short name for what such a key holds, from 1. */
  readonly #shorts = new Map<unknown, number>();
  #short(one: unknown): number {
    const known = this.#shorts.get(one) ?? this.#shorts.size + 1;
    if (known > this.#shorts.size) this.#shorts.set(one, known);
    return known;
  }
  #conditions(
    slot: Slot,
    act: Act,
    rules: readonly Rule[],
    /** These could be filled in anew. */
    free?: (id: string) => boolean,
  ): Answer {
    if (!rules.length) return YES;
    const given = this.#values(slot, rules);
    if (this.#missing >= 0) return YES;
    if (free) for (const id of slot.vals.keys()) if (free(id)) given.delete(id);
    const said = this.#allows(slot, act, rules, given, free !== undefined);
    // What it reads farther away was taken as if it were as it should be.
    return said.is === 'yes' &&
      rules.some((rule) =>
        this.ground
          .operands(rule)
          .some((one) => this.#along(slot, one) === 'beyond'),
      )
      ? this.#beyond('It looks at a record that stands farther away.')
      : said;
  }
  #allows(
    slot: Slot,
    act: Act,
    rules: readonly Rule[],
    given: ReadonlyMap<string, ResolvedOperand>,
    /** Only whether it could be: nothing is filled in for it. */
    asks = false,
  ): Answer {
    const stage = act.makes ? null : this.#stage(slot);
    // Those of one act: all of them, or one alone.
    const heard = asks ? undefined : this.#heard;
    const parts = [this.#short(act), asks ? 1 : 0, rules.length];
    parts.push(this.#short(rules.at(-1)), this.#short(stage));
    for (const [id, one] of given)
      parts.push(
        this.#short(id),
        one.status === 'present' ? this.#short(String(one.scalar.value)) : 0,
      );
    const key = String.fromCharCode(...parts);
    const known = this.#asked.get(key);
    if (known && !heard) return known;
    const can = this.ground.ask(act, stage, rules, given);
    if (heard && can.can !== 'tooMany')
      for (const [key, value] of Object.entries(can.example ?? {})) {
        const relationIds = key.split('>');
        const id = relationIds.pop()!;
        const at = this.#along(slot, { kind: 'path', relationIds });
        if (isSlot(at) && this.ground.value(id).is === 'typed')
          this.#want(at, id, value);
      }
    const said =
      can.can === 'surely' || can.can === 'never'
        ? yesIf(can.can === 'surely')
        : perhaps(
            can.can === 'tooMany'
              ? 'Its conditions have more cases together than are followed.'
              : (can.why ?? ''),
          );
    this.#asked.set(key, said);
    return said;
  }
  #want(slot: Slot, id: string, value: string | true) {
    const all = this.#heard!.get(slot) ?? new Map<string, string | true>();
    // Nothing asks what it is, only that it is there.
    if (!all.has(id)) all.set(id, value === 'filled in' || value);
    this.#heard!.set(slot, all);
  }

  // ------------------------------------------------------------- one step

  /** Of acts that change values, by the stage of the record: the needs and the
   * checks that still decide whether. */
  readonly #boxes = new Map<
    readonly Act[],
    (
      readonly (readonly [Act, readonly Need[], readonly Rule[]])[] | undefined
    )[]
  >();
  /** Of what agrees, or not, with what stands on other records: who changes it
   * there. */
  readonly #elsewhere = new Map<Place, readonly (readonly [Act])[]>();
  /**
   * Every way in which a box can be closed is asked here: the stage, who may,
   * what a yes went by, what another record keeps as it is, a check that never
   * passes there, and that only whoever made it may. What is fixed once or
   * worked out has no box at all: then nobody is an editor of it.
   */
  #open(val: Place): Answer {
    const { ground } = this;
    const { slot, agree } = val;
    const own = this.#changes(slot, val, this.#editors(val));
    if (own.is === 'yes' || !agree?.length) return own;
    const there =
      this.#elsewhere.get(val) ??
      [...ground.acts.values()].flatMap((act) =>
        act.entityId !== slot.entityId &&
        !act.makes &&
        agree.some((id) => shows(act, id))
          ? [[act] as const]
          : [],
      );
    this.#elsewhere.set(val, there);
    if (!agree.every((id) => ground.link(id))) return there.length ? YES : own;
    return oneOf([
      own,
      ...there.map((one) => {
        const at = [...slot.links.keys()]
          .map((id) => this.#to(slot, id))
          .find((to) => isSlot(to) && to.entityId === one[0].entityId);
        return isSlot(at) ? this.#changes(at, val, one) : YES;
      }),
    ]);
  }
  /** Whether one of these acts can change this value, or one of those that agree
   * or not, on a record. */
  #changes(slot: Slot, { id, agree }: Place, acts: readonly Act[]): Answer {
    if (!acts.length) return NO;
    const all: Answer[] = [];
    for (const [act, needs, rules] of this.#boxesNow(
      slot,
      agree ?? [id],
      acts,
    )) {
      const said = allOf([
        this.#mine(slot, act),
        ...needs.map((need) => this.#holds(slot, act, need)),
        ...(rules.length ? [this.#passes(slot, act, rules)] : []),
      ]);
      if (said.is === 'yes') return said;
      all.push(said);
    }
    return oneOf(all);
  }
  #passes(slot: Slot, act: Act, rules: readonly Rule[]): Answer {
    const stage = this.#stage(slot);
    return this.#conditions(
      slot,
      act,
      rules,
      (id) => shows(act, id) && !this.#stays(act.needs, id, stage),
    );
  }
  #boxesNow(slot: Slot, ids: readonly string[], acts: readonly Act[]) {
    const at = this.#now[slot.at]!;
    const known = this.#boxes.get(acts) ?? [];
    this.#boxes.set(acts, known);
    return (known[at] ??= this.#boxesAt(slot, ids, acts));
  }
  /** Whether a box is open where the stage alone says it; otherwise the first
   * value of the record that hangs on the same acts there: one answer for all. */
  readonly #plainly = new Map<Place, (Answer | Place)[]>();
  readonly #alike = new Map<string, Place>();
  #openPlainly(val: Place): Answer | Place {
    const at = this.#now[val.slot.at]!;
    const known = this.#plainly.get(val) ?? [];
    this.#plainly.set(val, known);
    return (known[at] ??= this.#stageSays(val));
  }
  #stageSays(val: Place): Answer | Place {
    const { slot, id, agree } = val;
    if (agree?.length) return val;
    const acts = this.#editors(val);
    if (!acts.length) return NO;
    const all = this.#boxesNow(slot, agree ?? [id], acts);
    if (!all.length) return NO;
    const [act, needs, rules] = all[0]!;
    const does = this.ground.madeBy(slot.entityId).does.get(act.actId);
    if (!needs.length && !rules.length && !does) return YES;
    const key = `${String(slot.n)} ${this.#stage(slot)} ${all.map(([one]) => one.actId).join(' ')}`;
    const first = this.#alike.get(key) ?? val;
    this.#alike.set(key, first);
    return first;
  }
  #boxesAt(slot: Slot, ids: readonly string[], acts: readonly Act[]) {
    const stage = this.#stage(slot);
    return acts.flatMap((act) => {
      const needs = act.needs.filter(
        ({ otherwise, sometimes, whileIn }) =>
          otherwise === 'refuse' &&
          !sometimes &&
          whileIn?.includes(stage) !== false,
      );
      return act.from?.includes(stage) === false ||
        this.ground.shut(act, stage) ||
        ids.every((id) => !shows(act, id) || this.#stays(needs, id))
        ? []
        : [
            [
              act,
              needs.filter(
                ({ want, where }) =>
                  (want.kind === 'stage' && want.row !== undefined) ||
                  (where.at !== 'own' && !['none', 'some'].includes(want.kind)),
              ),
              this.#standing(slot, act),
            ] as const,
          ];
    });
  }
  /** Whether a value stays as it is there, whoever changes the others. */
  #stays(needs: readonly Need[], id: string, stage?: string): boolean {
    return needs.some(
      ({ want, whileIn }) =>
        want.kind === 'limit' &&
        want.stays === true &&
        want.values.includes(id) &&
        (stage === undefined || whileIn?.includes(stage) !== false),
    );
  }
  /** Whether whoever does this may do it on a record that this one made. */
  #mine(slot: Slot, act: Act): Answer {
    const does = this.ground.madeBy(slot.entityId).does.get(act.actId);
    return yesIf(!does || does.includes(this.#maker(slot)));
  }
  #maker(slot: Slot): string {
    const place = slot.vals.get(MAKER);
    const one = place?.cases[this.#read(place) - 1];
    return one?.status === 'present' ? String(one.scalar.value) : '';
  }
  /** What a place may be filled with where somebody has to choose. */
  #options(at: number): readonly number[] {
    this.#missing = -1;
    const place = this.#places[at]!;
    const fresh = this.#new?.slot === place.slot ? this.#new : undefined;
    const any = place.to
      ? this.#records(place, fresh)
      : this.#answers(place, fresh);
    return this.#musts.has(at) ? any.filter((one) => one !== EMPTY) : any;
  }
  /** Where the button that makes a record takes this value or link from. */
  #copied({ id }: Place, { made, on, of }: Fresh): Place | true | undefined {
    const from = made?.copies?.find(({ to }) => to === id)?.from;
    if (from === undefined) return undefined;
    for (const one of [on, of]) {
      const place = one?.links.get(from) ?? one?.vals.get(from);
      if (place) return place;
    }
    return true;
  }
  #records(link: Place, fresh: Fresh | undefined): readonly number[] {
    const { slot, id, must } = link;
    const to = link.to!;
    if (slot.over?.link === id)
      return this.#there(this.slots[slot.over.slot]!) ? [2] : [];
    // One that is not followed was made as those are that stand here: where
    // none of them can ever be made, there is no such one either.
    const type = this.ground.link(id)!.to;
    const like = this.slots.filter(({ entityId }) => entityId === type);
    const there = to.flatMap((n, at) =>
      (n < 0 ? !like.length : false) ||
      (n < 0 ? like : [this.slots[n]!]).some((one) => this.#there(one))
        ? [at + 2]
        : [],
    );
    if (fresh?.made) {
      if ((fresh.made.back ?? fresh.made.eachBack) === id)
        return [to.indexOf((fresh.of ?? fresh.on!).n) + 2];
      const theirs = this.#copied(link, fresh);
      if (theirs === undefined) return [EMPTY];
      if (theirs === true) return there;
      const code = this.#now[theirs.at]!;
      return [code === EMPTY ? EMPTY : to.indexOf(theirs.to![code - 2]!) + 2];
    }
    return must
      ? there
      : shows(fresh?.by ?? this.ground.maker(slot.entityId), id)
        ? [EMPTY, ...there]
        : [EMPTY];
  }
  #answers(val: Place, fresh: Fresh | undefined): readonly number[] {
    const { id, cases, must } = val;
    const filled = cases.flatMap((_, at) => (at ? [at + 1] : []));
    const any = must ? filled : [EMPTY, ...filled];
    if (val.agree || !fresh) return any;
    const { made, by } = fresh;
    if (!made) return shows(by, id) ? any : fills(by, id) ? filled : [EMPTY];
    const theirs = this.#copied(val, fresh);
    const code = theirs && theirs !== true ? this.#read(theirs) : 0;
    if (theirs)
      return code && theirs !== true
        ? [this.ground.caseOf(id, theirs.cases[code - 1]!) + 1]
        : any;
    const gives = made.gives?.find(({ to }) => to === id);
    return gives?.answer !== undefined
      ? [this.ground.caseOf(id, text(gives.answer)) + 1]
      : gives
        ? filled
        : [EMPTY];
  }

  /** Every way in which this act can be done now, or what stops it. */
  tries(
    state: State,
    n: number,
    act: Act,
    each: (edge: Edge) => void,
  ): Block | undefined {
    const slot = this.slots[n]!;
    const stage = act.makes ? null : this.#stage(slot, state);
    if (
      state[slot.at] === 0
        ? !act.makes
        : act.makes ||
          act.from?.includes(stage!) === false ||
          !this.#fits(slot, act, state)
    )
      return undefined;
    // Something not followed may keep it there: then that is no way out.
    if (
      this.ground.shut(act, stage) ||
      (act.unasked && this.#keeping(slot, stage!).length > 0)
    )
      return stop(act);
    let blocked: Block | undefined;
    let left = MAX_PICKS;
    const seen = new Set<string>();
    /** It changes nothing here: one way to do it is enough. */
    const still = !(
      act.to ??
      act.beside ??
      act.makes ??
      act.unasked ??
      act.alsoMakes ??
      act.shows.some(({ value }) => slot.links.has(value))
    );
    /** What is chosen on the way to one try; the next one takes it back. */
    const picks = new Map<number, number>();
    const go = () => {
      if (still && seen.size && !blocked) return;
      if (--left < 0) {
        this.cut = true;
        return;
      }
      this.ground.spend(3);
      const made = this.#does(state, slot, act, picks);
      if (this.#missing >= 0) {
        let at = this.#missing;
        let options = this.#options(at);
        // What it is copied from has to be chosen first.
        while (this.#missing >= 0) {
          at = this.#missing;
          options = this.#options(at);
        }
        const { id } = this.#places[at]!;
        for (const one of options) {
          picks.set(at, one);
          go();
        }
        picks.delete(at);
        // There is no such record to choose.
        if (!options.length)
          blocked ??= stop(
            act,
            act.needs.find(
              ({ where }) => where.at === 'linked' && where.relationId === id,
            ),
            { near: 0 },
          );
      } else if ('waitsFor' in made) blocked ??= made;
      else {
        const why = this.#why;
        const key = String.fromCharCode(
          ...made.state,
          why === undefined ? 0 : 1,
        );
        if (seen.has(key)) return;
        seen.add(key);
        each({
          ...made,
          picks: new Map(picks),
          act,
          slot: n,
          ...(why === undefined ? {} : { why }),
        });
      }
    };
    go();
    return seen.size ? undefined : blocked;
  }
  /** One try, with what was chosen so far. */
  #does(
    state: State,
    slot: Slot,
    act: Act,
    picks: ReadonlyMap<number, number>,
  ): Block | Pick<Edge, 'state' | 'anew'> {
    const next = this.#begin(state, picks);
    if (act.makes) this.#makes(slot, act);
    const link =
      act.makes || act.unasked || isMove(act)
        ? undefined
        : act.shows.map(({ value }) => slot.links.get(value)).find(Boolean);
    const closed =
      (this.#mine(slot, act).is === 'no' && this.#missing < 0
        ? stop(act, undefined, {
            why: `“${act.label}” is done there only by whoever made it, and ${this.#maker(slot)} may not`,
          })
        : undefined) ??
      this.#blocked(slot, act) ??
      (link ? undefined : this.#ruled(slot, act));
    if (closed) return closed;
    let anew: number | undefined;
    // What the act asks for is filled in now, not as it stood.
    if (isMove(act)) {
      for (const { value, must } of act.shows) {
        const val = slot.vals.get(value);
        if (val) next[val.at] = OPEN;
        if (val && must) this.#musts.add(val.at);
      }
      if (act.to !== undefined) this.#changeStage(slot, act.to);
      this.#moves(slot, act);
    } else if (act.unasked) {
      this.#clear(slot);
      return { state: next };
    } else if (link) {
      const again = this.#ties(slot, act, link);
      if ('waitsFor' in again) return again;
      ({ anew } = again);
      // The save is checked with the new link in it.
      const no = this.#ruled(slot, act);
      if (no) return no;
    }
    const moved = new Set<Slot>();
    for (const step of act.also ?? []) {
      const stopped = this.#step(state, slot, act, step, moved);
      if (stopped) return stopped;
    }
    const no = this.#presses(slot, act);
    if (no) return no;
    anew ??= this.#again;
    return (
      this.#settle(state) ?? {
        state: next,
        ...(anew === undefined ? {} : { anew }),
      }
    );
  }
  /** What a button makes, where that is followed. */
  #presses(slot: Slot, act: Act): Block | undefined {
    const next = this.#now;
    const mark = slot.vals.get(occupiedBy(act));
    if (mark) {
      if (next[mark.at] !== EMPTY)
        return stop(
          act,
          act.needs.find(({ want }) => want.kind === 'limit'),
        );
    }
    let made = false;
    let perLine = false;
    for (const [at, all] of this.#buttons)
      for (const one of all.filter((one) => one.act === act))
        if (one.on === slot && this.#forOne(one)) {
          perLine ||= one.made.each !== undefined;
          if (!this.#room(at, one)) continue;
          if (next[at.at]) {
            this.#again = at.n;
            this.#clear(at);
          }
          this.#makes(at, act, one);
          made = true;
          this.#justMade.set(act.actId, at);
          const by = at.vals.get(markOf(act));
          if (by) next[by.at] = EMPTY + 1;
          // What it copies stands in it before its checks are asked.
          for (const place of [...at.links.values(), ...at.vals.values()])
            if (!place.agree) next[place.at] = this.#read(place);
          if (this.#missing >= 0) return undefined;
          // Its form would be refused there: so is this.
          const maker = this.ground.maker(at.entityId);
          const bare = maker && { ...maker, shows: [], fills: [] };
          const no =
            bare &&
            (this.#blocked(at, bare, ({ want }) => want.kind === 'stage') ??
              this.#ruled(at, bare));
          if (no) return { ...no, act };
        }
    // Replacing a cancelled record cleared its old claim. Only a button limited
    // to one per source can now occupy that source. No room for another line
    // is a limit of this walk, not evidence that the source is exhausted.
    if (mark) next[mark.at] = EMPTY + 1;
    const sameType = act.alsoMakes?.some(
      (one) => one.once && one.entityId === slot.entityId,
    );
    if ((mark || perLine || sameType) && !made) {
      this.hangs = true;
      this.#why ??= `The one that “${act.label}” makes is not followed here.`;
    }
    return undefined;
  }
  /** Its place is free, or one that somebody made by hand, or that was called off,
   * stands there and nothing asks for it: then the new one is followed. */
  #room(slot: Slot, { act, made }: Button): boolean {
    const mark = slot.vals.get(markOf(act));
    return (
      !this.#now[slot.at] ||
      (slot.n !== 0 &&
        (mark
          ? this.#now[mark.at] === EMPTY ||
            this.ground.calledOff(slot.entityId, this.#stage(slot))
          : this.#movedOn(act)) &&
        // What asks for one that stands so is not asking for one that does not.
        this.#askedHere(made.back).every(
          (want) =>
            'one' in want && want.one && this.#asks(slot, want).is === 'no',
        ))
    );
  }
  readonly #wantsHere = new Map<string | undefined, readonly Want[]>();
  /** What is asked of those that link here over this. */
  #askedHere(back: string | undefined): readonly Want[] {
    const known =
      this.#wantsHere.get(back) ??
      this.slots.flatMap(({ acts }) =>
        acts.flatMap(({ needs }) =>
          needs.flatMap(({ want, where }) =>
            want.kind !== 'none' &&
            where.at === 'here' &&
            where.relationId === back
              ? [want]
              : [],
          ),
        ),
      );
    this.#wantsHere.set(back, known);
    return known;
  }
  /** Where one is made for each that links there: whether this one counts. */
  #forOne({ made: { each, eachIn }, on, of }: Button): boolean {
    return (
      !of ||
      (this.#there(of) &&
        this.#to(of, each!) === on &&
        eachIn?.includes(this.#stage(of)) !== false)
    );
  }
  #makes(slot: Slot, by: Act, button?: Button) {
    this.#now[slot.at] =
      slot.stages.indexOf(
        button?.made.stage ??
          this.#beginsAt.get(by) ??
          this.ground.first(slot.entityId),
      ) + 1;
    for (const { at, pressed, row } of slot.vals.values())
      if (pressed) this.#now[at] = EMPTY;
      else if (row)
        this.#now[at] =
          row.states.findIndex(({ stateId }) => stateId === row.initial) + 1;
    this.#new = { slot, by, ...button };
    if (button && slot.vals.has(MAKER))
      this.#why ??= `Who may change what “${by.label}” makes is not followed.`;
  }
  /** A plain no, with nothing left to choose; why it is a “perhaps” is kept. */
  #isNo(said: Answer): boolean {
    if (said.is === 'perhaps') this.#why ??= said.why;
    return said.is === 'no' && this.#missing < 0;
  }
  #blocked(
    slot: Slot,
    act: Act,
    counts: (need: Need) => boolean = () => true,
  ): Block | undefined {
    const stage = act.makes ? undefined : this.#stage(slot);
    if (act.by.kind === 'step')
      this.#why ??= `“${act.label}” is done by an engine, and by nobody here.`;
    for (const [near, need] of act.needs.entries()) {
      const { otherwise, sometimes, whileIn } = need;
      if (
        otherwise === 'warn' ||
        sometimes ||
        !counts(need) ||
        (whileIn && !whileIn.includes(stage ?? ''))
      )
        continue;
      if (this.#isNo(this.#holds(slot, act, need)))
        return stop(act, need, { near, waitsFor: this.#wrong(slot, need) });
      if (this.#missing >= 0) return undefined;
    }
    return undefined;
  }
  /** Which of its checks does not pass. */
  #ruled(slot: Slot, act: Act): Block | undefined {
    const rules = this.ground.rules(act);
    if (!this.#isNo(this.#conditions(slot, act, this.ground.tied(act))))
      return undefined;
    const need =
      rules.find((one) => this.#isNo(this.#conditions(slot, act, [one]))) ??
      rules[0]!;
    return stop(act, need, { waitsFor: this.#wrong(slot, need) });
  }
  /** The other records a need looks at. */
  #wrong(slot: Slot, need: Need): readonly number[] {
    const { where, want } = need;
    const at =
      want.kind === 'holds'
        ? this.ground
            .operands(need as Rule)
            .filter(({ kind }) => kind === 'path')
            .map(({ relationIds }) =>
              this.#to(slot, (relationIds as string[])[0]!),
            )
        : want.kind === 'changed'
          ? this.#rivals(slot, want)
          : where.at === 'linked'
            ? [this.#to(slot, where.relationId)]
            : where.at === 'here'
              ? this.#linking(slot, where.relationId).filter(
                  (one) => this.#asks(one, want).is === 'no',
                )
              : [];
    return at.filter(isSlot).map(({ n }) => n);
  }
  /** Links over which a record that is not followed may keep this one there. */
  #keeping(slot: Slot, stage: string): readonly string[] {
    return this.ground
      .kept(slot.entityId, stage)
      .filter((id) => !this.slots.some(({ links }) => links.has(id)));
  }
  /** Which records, once they are there, keep another one from its Archive. */
  kept(at: number): string {
    const { state } = this.reached[at]!;
    const { ground } = this;
    const all = this.slots.flatMap((slot) =>
      state[slot.at]
        ? this.#keeping(slot, this.#stage(slot, state)).map(
            (id) =>
              `a ${ground.name(ground.link(id)!.from)} links to ${ground.name(slot.entityId)}`,
          )
        : [],
    );
    return all.length
      ? ` Archive does not help once ${[...new Set(all)].join(' or ')}.`
      : '';
  }
  /** Entering a cancelled stage frees a press. Leaving it occupies the source
   * again. Neither change erases who made the record. */
  #changeStage(slot: Slot, stage: string) {
    this.#now[slot.at] = slot.stages.indexOf(stage) + 1;
    this.#holdSource(slot, !this.ground.calledOff(slot.entityId, stage));
  }
  #holdSource(slot: Slot, held: boolean) {
    for (const { at, pressed, id } of slot.vals.values())
      if (pressed && id === markOf(pressed) && this.#now[at]! > EMPTY) {
        for (const { back } of pressed.alsoMakes!) {
          const on = back === undefined ? 'none' : this.#to(slot, back);
          const theirs = isSlot(on) && on.vals.get(occupiedBy(pressed));
          if (theirs) this.#now[theirs.at] = held ? EMPTY + 1 : EMPTY;
        }
      }
  }
  #clear(slot: Slot) {
    this.#holdSource(slot, false);
    this.#now[slot.at] = 0;
    for (const { at } of [...slot.links.values(), ...slot.vals.values()])
      this.#now[at] = 0;
  }
  /** Tied to another one: to one that is there, or a new one takes its place. */
  #ties(slot: Slot, act: Act, link: Place): Block | Pick<Edge, 'anew'> {
    const next = this.#now;
    const was = next[link.at]!;
    const to = link.to!;
    const other = to.findIndex(
      (n, at) => at + 2 !== was && (n < 0 || this.#there(this.slots[n]!)),
    );
    if (was === EMPTY || other >= 0) {
      if (other < 0) return stop(act);
      next[link.at] = other + 2;
      return {};
    }
    const old = this.slots[to[was - 2]!];
    if (!old) return {};
    // Seen from the record it is tied to, it is gone from there.
    if (old.n === 0) {
      this.#clear(slot);
      return { anew: slot.n };
    }
    for (const one of this.slots)
      if (
        one !== slot &&
        [...one.links.values()].some(
          ({ at, to }) => to![next[at]! - 2] === old.n,
        )
      ) {
        if (one.n === 0) return stop(act);
        this.#clear(one);
      }
    this.#clear(old);
    const maker = this.ground.maker(old.entityId);
    if (!maker || this.ground.shut(maker, null)) return stop(act);
    this.#makes(old, maker);
    const no = this.#blocked(old, maker) ?? this.#ruled(old, maker);
    return no ? { ...no, act } : { anew: old.n };
  }
  /** What an act does as well. Where another one is found, it is looked at as it
   * stood before the press; what it asks, as it stands when its turn comes. */
  #step(
    start: State,
    slot: Slot,
    act: Act,
    step: Step,
    moved: Set<Slot>,
  ): Block | undefined {
    const { ground } = this;
    const other = ground.acts.get(step.actId);
    if (!other) return undefined;
    const label = `“${act.label}” also does “${other.label}”`;
    const { where, mayStay } = step;
    // What it writes there is held against the checks before (`#fitsMade`).
    if (step.madeBy && step.sets !== undefined) return undefined;
    const fresh = step.madeBy ? this.#justMade.get(step.madeBy) : undefined;
    if (step.madeBy && !fresh) {
      const need = other.needs.find(({ otherwise }) => otherwise === 'refuse');
      if (need && !mayStay)
        this.#why ??= `${label} on what it has just made, and that is not followed here.`;
      return undefined;
    }
    // What was just made stands as it stands now, and not as before the press.
    const own = where.at === 'own' || fresh !== undefined;
    const to: Found = fresh
      ? fresh
      : own
        ? other.entityId === slot.entityId
          ? slot
          : 'beyond'
        : where.at === 'linked'
          ? this.#to(slot, where.relationId)
          : 'beyond';
    if (!isSlot(to)) {
      if (to === 'none' || mayStay) return undefined;
      if (!own) this.hangs = true;
      this.#why ??= `${label} on a record that ${own ? 'an engine finds' : 'is not followed here'}.`;
      return undefined;
    }
    // A program says whether; both are gone on with.
    if (step.ifSaid !== undefined) {
      if (isMove(other) && to.staged)
        this.#why ??= `Whether ${label} is said by a program.`;
      return undefined;
    }
    const no = (why: string, block?: Block) =>
      mayStay
        ? undefined
        : stop(act, block?.need, {
            ...{ step, why: `${label}${why}` },
            waitsFor: [to.n, ...(block?.waitsFor ?? [])],
          });
    const stood = this.#stage(to, own ? this.#now : start);
    const fits =
      this.#fits(to, other, own ? this.#now : start) ||
      (own && !fresh && this.#fits(to, other, start));
    const begins =
      fits &&
      (!other.from ||
        other.from.includes(stood) ||
        (own && !fresh && other.from.includes(this.#stage(slot, start))));
    if (!fresh && this.ground.madeBy(to.entityId).does.has(other.actId))
      this.#why ??= `${label}, and only whoever made that one may.`;
    if (begins && this.#needsYes(other, stood)) {
      this.yesOf.set(act, (this.yesOf.get(act) ?? new Set()).add(other));
      this.#why ??= `${label}, and that needs a yes which has to be there first.`;
    }
    if (step.sets !== undefined) {
      if (!begins)
        return no(
          `, and nothing can be written on it while it is ${ground.name(stood)}.`,
        );
      // It is saved there like an edit, and refused for what refuses that.
      if (this.#stays(other.needs, step.sets, stood))
        return no(`, and “${ground.name(step.sets)}” stays as it is there.`);
      const kept = this.#blocked(to, other);
      if (kept) return no('.', kept);
      const val = to.vals.get(step.sets);
      if (val && step.to === undefined)
        this.#why ??= `${label}, and what it writes there is not followed.`;
      const was = val && this.#now[val.at]!;
      if (val)
        this.#now[val.at] =
          step.to === undefined
            ? OPEN
            : ground.caseOf(
                step.sets,
                typeof step.to === 'string'
                  ? text(step.to)
                  : {
                      status: 'present',
                      scalar: { kind: 'boolean', value: step.to },
                    },
              ) + 1;
      const ruled = this.#ruled(to, other);
      if (!ruled) return undefined;
      if (val) this.#now[val.at] = was!;
      return no('.', ruled);
    }
    const moves = isMove(other);
    if (!other.beside && moves && !own && stood === other.to) return undefined;
    // What was just made is moved step by step, each from where it is by then.
    if (moves && !fresh && moved.has(to))
      return no(' on a record that an earlier step has moved already.');
    // Whoever has it lets it go, or goes on with it, wherever it stands.
    if (!begins && step.holds) {
      this.#why ??= `${label}, and what comes of one that is held is not followed.`;
      return undefined;
    }
    if (!fits)
      return no(
        `, which begins at ${this.#begins(other)}, and ${this.#rowWords(to, start)} then.`,
      );
    if (!begins)
      return no(
        `, which begins at ${other.from!.map((one) => ground.name(one)).join(' or ')}, and ${ground.name(to.entityId)} is ${ground.name(stood)} then.`,
      );
    const stopped =
      this.#blocked(
        to,
        other,
        ({ block }) => !step.holds || block !== 'held',
      ) ?? this.#ruled(to, other);
    if (stopped) return no('.', stopped);
    const twice = moves ? undefined : this.#presses(to, other);
    if (twice) return no('.', twice);
    if (moves) {
      if (other.to !== undefined) this.#changeStage(to, other.to);
      this.#moves(to, other);
      moved.add(to);
    }
    return undefined;
  }
  /** Whether a box is open hangs on how all stands, and many tries lead there:
   * it is worked out once, where nothing of one try alone decides it. */
  readonly #opens = new Map<string, Map<Place, Answer>>();
  #opensAt(state: string): Map<Place, Answer> {
    const all = this.#opens.get(state) ?? new Map<Place, Answer>();
    this.#opens.set(state, all);
    return all;
  }
  #openAt(val: Place, all: Map<Place, Answer>): Answer {
    const known = all.get(val);
    if (known) return known;
    const chosen = this.#chosen;
    this.#chosen = false;
    const said = this.#open(val);
    if (!this.#chosen) all.set(val, said);
    this.#chosen ||= chosen;
    return said;
  }
  readonly #settling = new Map<
    Slot,
    {
      readonly stood: readonly Place[];
      readonly fresh: readonly Place[];
      readonly same: readonly (readonly [Act, Need])[];
    }
  >();
  #settles(slot: Slot) {
    const known = this.#settling.get(slot) ?? this.#toSettle(slot);
    this.#settling.set(slot, known);
    return known;
  }
  /** What is settled on a record, just made or not, and which of its links have
   * to name the same one. */
  #toSettle({ entityId, links, vals }: Slot) {
    const stood = [...vals.values()].filter((one) => !one.pressed && !one.row);
    return {
      ...{ stood, fresh: [...links.values(), ...stood] },
      same: (this.ground.of.get(entityId) ?? []).flatMap((act) =>
        act.needs
          .filter(({ same, want }) => same && want.kind === 'filled')
          .map((need) => [act, need] as const),
      ),
    };
  }
  /** Which boxes are open now, and what stands in those that are not. */
  #settle(before: State): Block | undefined {
    const next = this.#now;
    const again: number[] = [];
    let stands: Map<Place, Answer> | undefined;
    for (const slot of this.slots) {
      if (!next[slot.at]) continue;
      const fresh = !before[slot.at] || this.#new?.slot === slot;
      let tied = false;
      const settles = this.#settles(slot);
      for (const place of fresh ? settles.fresh : settles.stood) {
        const was = next[place.at];
        const plain = place.to ? NO : this.#openPlainly(place);
        const open =
          'is' in plain
            ? plain
            : this.#openAt(
                plain,
                (stands ??= this.#opensAt(String.fromCharCode(...next))),
              );
        // It is looked at as it was chosen, and is open again after that.
        if (open.is !== 'no') again.push(place.at);
        else if (was === OPEN) {
          next[place.at] = this.#read(place);
          stands = undefined;
        }
        if (this.#missing >= 0) return undefined;
        // What stood there before the press was saved long ago.
        const chosen =
          this.#picks.has(place.at) ||
          (was !== OPEN && was !== before[place.at]);
        if (open.is === 'perhaps' && chosen) this.#why ??= open.why;
        tied ||=
          !place.to &&
          place.id !== MAKER &&
          (open.is === 'no' ? was === OPEN : chosen);
      }
      // The values together have to pass the save of the record itself.
      const saved = this.ground.saved(slot.entityId);
      const maker = this.ground.maker(slot.entityId);
      if (tied && maker) {
        // One that was there was saved before the press, as all stood then.
        const now = this.slots.map(({ at }) => [at, next[at]!] as const);
        if (!fresh)
          for (const [at] of now) if (before[at]) next[at] = before[at];
        const said = this.#conditions(slot, maker, saved);
        for (const [at, one] of now) next[at] = one;
        if (said.is === 'no') return stop(maker, saved[0]);
      }
      // Both links of a record that is made have to name the same one.
      for (const [act, need] of fresh ? settles.same : [])
        if (this.#agrees(slot, need.same!).is === 'no' && this.#missing < 0)
          return stop(act, need);
      if (this.#missing >= 0) return undefined;
    }
    for (const at of again) next[at] = OPEN;
    return undefined;
  }

  // --------------------------------------------------------------- the walk

  /** Of two records of the same kind that nobody links to, their places. */
  #twins() {
    return this.slots.flatMap((slot) => {
      const first = this.slots[slot.twin ?? 0]!;
      const links = [...first.links.values()];
      const vals = [...first.vals.values()];
      return first.n === 0 ||
        links.some(
          ({ id, to }) => String(to) !== String(slot.links.get(id)?.to),
        ) ||
        vals.some(({ id }) => !slot.vals.has(id)) ||
        this.#places.some((one) =>
          one?.to?.some((n) => n === slot.n || n === first.n),
        )
        ? []
        : [
            {
              pair: [first, slot] as const,
              places: [
                [first.at, slot.at] as const,
                ...links.map(
                  ({ id, at }) => [at, slot.links.get(id)!.at] as const,
                ),
                ...vals.map(
                  ({ id, at }) => [at, slot.vals.get(id)!.at] as const,
                ),
              ],
            },
          ];
    });
  }
  /** All that a walk of it goes by, in words: the records, what is followed of
   * each, and what is done there. */
  get look(): string {
    return JSON.stringify([
      this.slots.map(({ entityId, twin, over, staged, acts, links, vals }) => [
        ...[entityId, twin, over, staged, acts.map(({ actId }) => actId)],
        [...links.values()].map(({ id, to }) => [id, to]),
        [...vals.keys()],
      ]),
      [...this.#buttons].map(([slot, all]) => [
        slot.n,
        all.map(({ act, on, of }) => [act.actId, on.n, of?.n]),
      ]),
      [...this.#few],
      this.short,
    ]);
  }
  /** `whole`: otherwise it ends once it has more states than are followed. */
  run(whole = true): this {
    const known = new Map<string, number>();
    const queues = { sure: [] as number[], later: [] as number[] };
    const twins = this.#twins();
    const add = (from: number, sure: boolean, state: number[], by?: Edge) => {
      // Two of the same stand in one order: no state is walked twice.
      const swaps = twins.flatMap(({ pair, places }) => {
        const [a, b] = places.find(([a, b]) => state[a] !== state[b]) ?? [0, 0];
        if (state[b]! <= state[a]!) return [];
        for (const [a, b] of places)
          [state[a], state[b]] = [state[b]!, state[a]!];
        return [pair];
      });
      const key = String.fromCharCode(...state);
      const to = known.get(key) ?? this.reached.length;
      if (to >= MAX_WALK_STATES) {
        this.cut = true;
        return;
      }
      if (!known.has(key) || (sure && !this.reached[to]!.sure)) {
        known.set(key, to);
        this.reached[to] = { state, sure, from, swaps, ...(by ? { by } : {}) };
        this.#back[to] ??= [];
        (sure ? queues.sure : queues.later).push(to);
      }
      if (by)
        this.#back[to]!.push({ from, sure, away: by.act.unasked === true });
    };
    const walk = (at: number) => {
      const { state, sure: good } = this.reached[at]!;
      const doing = (slot: Slot, act: Act, own: boolean) =>
        void this.tries(state, slot.n, act, (edge) => {
          const sure = good && edge.why === undefined;
          if (edge.why !== undefined && !this.#unsure.has(act.actId))
            this.#unsure.set(act.actId, edge.why);
          if (own) {
            const stage = act.makes ? null : this.#stage(slot, state);
            const by = this.done.get(act.actId) ?? new Map();
            this.done.set(act.actId, by);
            const was = by.get(stage) as { sure: boolean } | undefined;
            if (!was || (!was.sure && sure))
              by.set(stage, { at, sure, edge: { ...edge, state: [] } });
          }
          add(at, sure, edge.state, edge);
        });
      for (const slot of this.slots)
        for (const act of slot.acts)
          if (!(act.unasked && slot.n === 0)) doing(slot, act, slot.n === 0);
      for (const { act, on } of [...this.#buttons.values()].flat())
        if (!on.acts.includes(act)) doing(on, act, false);
    };
    add(-1, true, new Array<number>(this.#places.length).fill(0));
    const on = () => whole || !this.cut;
    for (const at of queues.sure) if (on()) walk(at);
    for (const at of queues.later)
      if (on() && !this.reached[at]!.sure) walk(at);
    return this;
  }

  /** The states of the record from which nothing leads on to an end, and those
   * of which that is not known; `put`: something does once another record that
   * is there is archived, and only then. */
  stuck(): Readonly<Record<'never' | 'unsure' | 'put', readonly number[]>> {
    const slot = this.slots[0]!;
    const moves = slot.acts.flatMap(({ from = [], to }) =>
      to === undefined ? [] : from.map((one) => [one, to] as const),
    );
    const ends = slot.stages.filter(
      (one) =>
        this.ground.ends(slot.entityId, one) ||
        !moves.some(([from]) => from === one),
    );
    /** The stages from which the design leads to an end at all. */
    const toEnd = new Set(ends);
    for (const one of toEnd)
      for (const [from, to] of moves) if (to === one) toEnd.add(from);
    const stages = this.reached.map(({ state }) =>
      state[slot.at] ? this.#stage(slot, state) : null,
    );
    const rows = this.#rowsOf(slot);
    /** What stands open beside its stages has come to an end as well. */
    const rests = (at: number) =>
      rows.every(({ place, ends }) =>
        ends.has(this.#standsAt(place, this.reached[at]!.state)),
      );
    /** One more move of a row that goes round for ever is a way on, too. */
    const round = (from: number, at: number) =>
      rows.some(({ place, toEnd }) => {
        const [was, is] = [from, at].map((one) =>
          this.#standsAt(place, this.reached[one]!.state),
        );
        return was !== is && !toEnd.has(was!);
      });
    const live = (
      counts: (one: { sure: boolean; away: boolean }) => boolean,
    ) => {
      const good = new Set<number>();
      stages.forEach((stage, at) => {
        if (stage === null || (ends.includes(stage) && rests(at))) good.add(at);
        // Where the design goes round for ever, one more move is a way on.
        for (const { from, ...one } of this.#back[at]!) {
          const was = stages[from] ?? null;
          if (was === null || !counts(one)) continue;
          if (was !== stage && !toEnd.has(was) && rests(from)) good.add(from);
          if (round(from, at)) good.add(from);
        }
      });
      for (const at of good)
        for (const { from, ...one } of this.#back[at]!)
          if (counts(one)) good.add(from);
      return good;
    };
    const [sure, any, open] = [
      live((one) => one.sure),
      live(() => true),
      live(({ away }) => !away),
    ];
    const all = moves.length || rows.length ? [...stages.keys()] : [];
    const never = all.filter((at) => !any.has(at) && this.reached[at]!.sure);
    return {
      never,
      put: all.filter(
        (at) => sure.has(at) && !open.has(at) && this.reached[at]!.sure,
      ),
      unsure: all.filter(
        (at) =>
          !never.includes(at) &&
          !(any.has(at) && !this.reached[at]!.sure) &&
          !sure.has(at),
      ),
    };
  }
  #standsAt = ({ row, at }: Place, state: State): string =>
    row!.states[state[at]! - 1]?.stateId ?? '';
  /** Of each row beside the stages where it may end, and from where it can. */
  #rowsOf(slot: Slot) {
    return [...slot.vals.values()].flatMap((place) => {
      if (!place.row) return [];
      const { row } = place;
      const moves = slot.acts.flatMap(({ beside = [] }) =>
        beside.flatMap((one) =>
          one.row !== row.row || one.to === undefined
            ? []
            : (one.from ?? row.states.map(({ stateId }) => stateId)).map(
                (from) => [from, one.to!] as const,
              ),
        ),
      );
      const ends = new Set(
        row.states
          .filter(
            ({ stateId, end }) =>
              end || !moves.some(([from]) => from === stateId),
          )
          .map(({ stateId }) => stateId),
      );
      const toEnd = new Set(ends);
      for (const one of toEnd)
        for (const [from, to] of moves) if (to === one) toEnd.add(from);
      return [{ place, ends, toEnd }];
    });
  }
  /** Acts that would lead on from where the rows beside its stages stand, and
   * that the stage of the record itself shuts out. */
  shutOut(at: number): readonly Act[] {
    const slot = this.slots[0]!;
    const { state } = this.reached[at]!;
    const open = this.#rowsOf(slot).filter(
      ({ place, ends }) => !ends.has(this.#standsAt(place, state)),
    );
    return slot.acts.filter(
      (act) =>
        act.from?.includes(this.#stage(slot, state)) === false &&
        this.#fits(slot, act, state) &&
        act.beside?.some(
          ({ row, to }) =>
            to !== undefined &&
            open.some(({ place }) => place.row!.row === row),
        ),
    );
  }
  /** Of states with no way on those that can come to no other stage any more:
   * there it stops, and not before. All, where it goes round among them. */
  lastOf(some: readonly number[]): readonly number[] {
    const on = new Set<number>();
    for (const to of some)
      for (const { from } of this.#back[to]!)
        if (some.includes(from) && this.stageAt(from) !== this.stageAt(to))
          on.add(from);
    for (const to of on)
      for (const { from } of this.#back[to]!)
        if (some.includes(from)) on.add(from);
    const last = some.filter((at) => !on.has(at));
    return last.length ? last : some;
  }
  /** Every act was done for sure or never at all, and so with every way on. */
  settled(): boolean {
    return (
      [...this.done.values()].every((by) =>
        [...by.values()].some(({ sure }) => sure),
      ) && !this.stuck().unsure.length
    );
  }
  stageAt(at: number): string | null {
    return this.#stage(this.slots[0]!, this.reached[at]!.state) || null;
  }
  statesAt(stage: string): readonly number[] {
    return [...this.reached.keys()].filter((at) => this.stageAt(at) === stage);
  }
  stagesReached(): readonly string[] {
    const there = new Set(
      [...this.reached.keys()].map((at) => this.stageAt(at)),
    );
    return this.slots[0]!.stages.filter((one) => there.has(one));
  }
  /** Whether a record comes to a stage without this value, or may lose it. */
  lacks(stage: string, id: string): boolean {
    const slot = this.slots[0]!;
    const place = slot.links.get(id) ?? slot.vals.get(id);
    return (
      !place ||
      this.cut ||
      this.reached.some(
        ({ state }) =>
          this.#stage(slot, state) === stage && state[place.at]! <= EMPTY,
      )
    );
  }
  /** Whether a record can stand in a stage without this value, where nobody can
   * fill it in any more. */
  closedEmpty(stage: string, id: string): boolean {
    const slot = this.slots[0]!;
    const place = slot.links.get(id) ?? slot.vals.get(id);
    return (
      place !== undefined &&
      !place.to &&
      this.reached.some(
        ({ state }) =>
          this.#stage(slot, state) === stage && state[place.at] === EMPTY,
      )
    );
  }
  /** Answers of an open box with which an act never passes, in no state that is
   * reached, though its checks by themselves would take them. */
  hopeless(act: Act): readonly { id: string; value: string }[] {
    const slot = this.slots[0]!;
    const rules = this.ground.tied(act);
    const reads = this.ground.rules(act).flatMap(this.ground.operands);
    if (!act.to || !reads.some(({ kind }) => kind === 'path')) return [];
    return [...slot.vals.values()]
      .filter(
        ({ id, cases }) =>
          cases.length > 2 && reads.some(({ fieldId }) => fieldId === id),
      )
      .flatMap(({ id, at, cases }) =>
        cases.flatMap((one, code) => {
          if (one.status !== 'present') return [];
          const tried = this.reached.flatMap(({ state }) => {
            if (
              state[at] !== OPEN ||
              !act.from?.includes(this.#stage(slot, state))
            )
              return [];
            this.#begin(state, new Map([[at, code + 1]]));
            return [this.#conditions(slot, act, rules).is];
          });
          const alone = new Map([[id, one]]);
          return tried.length &&
            tried.every((is) => is === 'no') &&
            this.ground.ask(act, act.from![0]!, rules, alone).can !== 'never'
            ? [{ id, value: String(one.scalar.value) }]
            : [];
        }),
      );
  }
  /** What stops an act of the record in this state. */
  stops(at: number, act: Act): Block | undefined {
    return this.tries(this.reached[at]!.state, 0, act, () => undefined);
  }
  /** Where an act that is done on no way comes nearest to it, or on none in
   * this stage, and what stops it there. */
  stopped(act: Act, stage?: string): { at: number; block: Block } | undefined {
    let best: { at: number; block: Block; near: number } | undefined;
    for (const at of this.reached.keys()) {
      if (stage !== undefined && this.stageAt(at) !== stage) continue;
      const block = this.stops(at, act);
      if (!block?.need && !block?.why) continue;
      // A step comes after every need, and one thing that is there and stands
      // wrong says more than one that is not there.
      const near =
        (block.step ? 1_000 : (block.near ?? act.needs.length)) * 2 +
        Number(block.waitsFor.length > 0);
      if (!best || near > best.near) best = { at, block, near };
    }
    return best;
  }
  /** The states on the shortest way to one, after nothing. */
  #path(at: number): readonly Reached[] {
    const one = this.reached[at]!;
    return one.from < 0 ? [] : [...this.#path(one.from), one];
  }
  /** What was not followed on the way to a state. */
  whyNot(at: number): string {
    const all = this.#path(at).map(
      ({ by }) => by!.why ?? this.#unsure.get(by!.act.actId) ?? '',
    );
    return (
      all.findLast((one) => one !== '') ?? [...this.#unsure.values()][0] ?? ''
    );
  }

  // --------------------------------------------------------------- the way

  /**
   * The way to a state, and one act more where it is given: who does what, and
   * what is filled in. A value that was open is written down where it is first
   * wanted: at the making, or by an edit before the act.
   */
  way(at: number, more?: Edge): readonly WayStep[] {
    const { ground } = this;
    const steps: Draft[] = [];
    const count = new Map<string, number>();
    /** The record each place of the world holds now, and what stands in it. */
    const who: string[] = [];
    const is = new Map<
      string,
      { by?: Draft; now: Map<string, string | true> }
    >();
    /** Who made a record, where that decides who changes it. */
    const made = new Map<string, string>();
    const name = (entityId: string) => {
      const many = (count.get(entityId) ?? 0) + 1;
      count.set(entityId, many);
      return `${ground.name(entityId)}${many > 1 ? ` ${String(many)}` : ''}`;
    };
    const push = (
      act: Act,
      record: string,
      values: readonly (readonly [string, string | true])[],
      links: Draft['links'] = {},
      stage = '',
    ): Draft => {
      const maker = made.get(record);
      const one: Draft = {
        ...{ act, record, entityId: act.entityId, links },
        values: Object.fromEntries(
          values
            .filter(([id, value]) => value !== 'empty' && shows(act, id))
            .map(([id, value]) => [id, value === 'filled in' || value]),
        ),
        ...ground.who(act, this.#needsYes(act, stage)),
      };
      if (
        maker !== undefined &&
        (act.makes ?? ground.madeBy(act.entityId).does.has(act.actId))
      )
        one.by = maker;
      steps.push(one);
      return one;
    };
    /** Records that nothing on the way looks at: they only have to be there. */
    const plain = new Map<string, string>();
    const make = (entityId: string): string => {
      const known = plain.get(entityId);
      if (known !== undefined) return known;
      const act = ground.maker(entityId) ?? this.#comes(entityId);
      const links = needed(act, {});
      const record = name(entityId);
      const can = ground.ask(act, null, ground.rules(act), new Map());
      const example = can.can === 'tooMany' ? {} : (can.example ?? {});
      push(act, record, Object.entries(example), links);
      plain.set(entityId, record);
      return record;
    };
    /** With the links that such a record cannot be made without. */
    const needed = (act: Act, links: Record<string, string>) => {
      for (const { value, must } of act.makes ? act.shows : []) {
        const link = must ? ground.link(value) : undefined;
        if (link) links[value] ??= make(link.to);
      }
      return links;
    };
    const target = ({ id, to }: Place, code: number): string =>
      who[to![code - 2] ?? -1] ?? make(ground.link(id)!.to);
    const press = ({ act, slot: n, picks, anew }: Edge, before: State) => {
      const slot = this.slots[n]!;
      this.#heard = new Map();
      this.#does(before, slot, act, picks);
      const wanted = this.#heard;
      // What the new record has to say is said where the button copies it from.
      for (const [slot, all] of this.#buttons)
        for (const { act: by, made, on, of } of all)
          for (const { from, to } of by === act ? made.copies! : []) {
            const value = wanted.get(slot)?.get(to);
            const at = ground.stands(from) === of?.entityId ? of : on;
            if (value !== undefined && value !== 'empty')
              this.#want(at, from, value);
          }
      for (const [at, code] of picks) {
        const { slot, id, to, agree, cases } = this.#places[at]!;
        const one = cases[code - 1];
        if (to || agree || !one) continue;
        wanted.get(slot)?.delete(id);
        const plain = cases.length === 2 && one.status === 'present';
        const any = plain && one.scalar.kind === 'text';
        this.#want(
          slot,
          id,
          one.status === 'present' ? any || String(one.scalar.value) : 'empty',
        );
      }
      this.#heard = undefined;
      const news = this.slots.filter(
        (one) => one.n === anew || (!before[one.at] && this.#there(one)),
      );
      // First whatever has to stand on records that are there already.
      for (const [of, values] of wanted) {
        const { by, now } = is.get(who[of.n]!) ?? {};
        if (!now || news.includes(of)) continue;
        const later = [...values].filter(([id, value]) => {
          const was = now.get(id);
          if (of === slot && shows(act, id)) return false;
          now.set(id, value);
          if (was === undefined && by && value !== 'empty' && shows(by.act, id))
            by.values[id] = value;
          else
            return value === true
              ? was === 'empty' || was === undefined
              : was !== value && !(was === undefined && value === 'empty');
          return false;
        });
        const box = later[0] && of.vals.get(later[0][0]);
        const edit = box && this.#editors(box)[0];
        if (edit) push(edit, who[of.n]!, later, {}, this.#stage(of, before));
      }
      const begin = (of: Slot, by: Act): string => {
        const links = [...of.links.values()].flatMap((link) => {
          const code = picks.get(link.at) ?? this.#now[link.at]!;
          return code > EMPTY ? [[link.id, target(link, code)] as const] : [];
        });
        const all = needed(by, Object.fromEntries(links));
        const record = name(of.entityId);
        if (of.vals.has(MAKER)) made.set(record, this.#maker(of));
        const values = [...(wanted.get(of) ?? [])];
        who[of.n] = record;
        is.set(record, {
          now: new Map(values),
          ...(by.makes && by.entityId === of.entityId
            ? { by: push(by, record, values, all) }
            : {}),
        });
        return record;
      };
      if (act.makes) begin(slot, act);
      else {
        const own = who[slot.n]!;
        const other = news.find((one) => one.n === anew && one !== slot);
        // By hand, unless a button of this very act makes it.
        const pressed = this.#again !== undefined;
        const maker = other && !pressed && ground.maker(other.entityId);
        if (maker) begin(other, maker);
        const values = [...(wanted.get(slot) ?? [])];
        const asked = isMove(act) ? act.shows : [];
        const given = asked.flatMap(({ value: id, must }) =>
          must && !values.some(([of, is]) => of === id && is !== 'empty')
            ? [[id, true] as const]
            : [],
        );
        // Tied to another one, and not to the one it names already.
        const link = [...slot.links.values()].find(
          ({ id }) => !isMove(act) && !act.unasked && shows(act, id),
        );
        // A link that nothing looks at is changed all the same.
        const [only] = !isMove(act) && !link ? act.shows : [];
        const loose = only && act.shows.length === 1 && ground.link(only.value);
        const to = loose || (link && ground.link(link.id));
        if (to) plain.delete(to.to);
        const links = link
          ? { [link.id]: target(link, this.#now[link.at]!) }
          : loose
            ? { [only.value]: make(loose.to) }
            : {};
        const stage = this.#stage(slot, before);
        const one = push(act, own, [...values, ...given], links, stage);
        for (const [id, value] of Object.entries(one.values))
          is.get(own)?.now.set(id, value);
        for (const of of news)
          if (of.n !== anew || pressed)
            one.makes = { ...one.makes, [of.entityId]: begin(of, act) };
      }
    };
    for (const { from, by, swaps } of this.#path(at)) {
      press(by!, this.reached[from]!.state);
      for (const [{ n: a }, { n: b }] of swaps)
        [who[a], who[b]] = [who[b]!, who[a]!];
    }
    if (more) press(more, this.reached[at]!.state);
    return steps;
  }
  /** The stages of the rows beside in which an act begins, in words. */
  #begins({ beside = [] }: Act): string {
    return beside
      .flatMap(({ from = [] }) => from)
      .map((one) => this.ground.name(one))
      .join(' or ');
  }
  /** Where the rows beside the stages of a record stand, in words. */
  #rowWords(slot: Slot, state: State): string {
    return [...slot.vals.values()]
      .flatMap(({ row, at }) => {
        const stands = row?.states[state[at]! - 1];
        return stands
          ? [
              `${row!.label ?? this.ground.name(slot.entityId)} is ${stands.label}`,
            ]
          : [];
      })
      .join(' and ');
  }
  /** Whether an act needs a yes in this stage. */
  #needsYes({ needs }: Act, stage: string | null): boolean {
    return needs.some(
      ({ want, whileIn }) =>
        want.kind === 'yes' && whileIn?.includes(stage ?? '') !== false,
    );
  }
  /** Ways on which every act of the record is done that can be done for sure;
   * where it needs a yes in some stages, with one and without. */
  ways(): readonly (readonly WayStep[])[] {
    const first = new Map<string, { at: number; edge: Edge }>();
    for (const by of this.done.values())
      for (const [stage, { at, edge, sure }] of by) {
        const key = `${edge.act.actId} ${String(this.#needsYes(edge.act, stage))}`;
        if (sure && !edge.act.runs && !((first.get(key)?.at ?? Infinity) <= at))
          first.set(key, { at, edge });
      }
    const on = new Set<string>();
    // The farthest first: most of the others are done on the way there.
    return [...first]
      .sort(([, a], [, b]) => b.at - a.at)
      .flatMap(([key, { at, edge }]) => {
        if (on.has(key)) return [];
        const way = this.way(at, edge);
        for (const { act, yes, entityId } of way)
          if (entityId === this.entityId)
            on.add(`${act.actId} ${String(yes !== undefined)}`);
        return [way];
      });
  }
  /** Of states with no way on, those in which the record can still be put away,
   * now or after something that others do. */
  archived(some: readonly number[], archive: Act | undefined) {
    const live = new Set<number>();
    for (const at of archive ? some : [])
      this.tries(this.reached[at]!.state, 0, archive!, () => live.add(at));
    for (const at of live)
      for (const { from } of this.#back[at]!)
        if (some.includes(from)) live.add(from);
    return live;
  }
  /** What stands in the other records, and in the closed boxes, in words. */
  words(at: number, slots: readonly number[]): string {
    const { state } = this.reached[at]!;
    const { ground } = this;
    return [...new Set(slots)]
      .flatMap((n) => {
        const slot = this.slots[n]!;
        const stands = `${ground.name(slot.entityId)} is ${ground.name(this.#stage(slot, state))}`;
        return [
          ...(n && state[slot.at] && slot.stages.length > 1 ? [stands] : []),
          ...[this.#rowWords(slot, state)].filter(Boolean),
          ...[...slot.vals.values()].flatMap(({ id, at, cases, agree }) => {
            const one = agree ? undefined : cases[state[at]! - 1];
            return !one || (one.status === 'present' && cases.length < 3)
              ? []
              : [
                  `“${ground.name(id)}” is ${one.status === 'present' ? ground.name(String(one.scalar.value)) : 'empty'}`,
                ];
          }),
        ];
      })
      .join(' and ');
  }
}
/** The world of a record type, as large as its answer needs, and no larger. */
export function worldOf(ground: Ground, entityId: string): World {
  let world = new World(ground, entityId, 1).run();
  for (let far = 2; far <= MAX_WALK_FAR; far += 1) {
    if (world.cut || (!world.short && (!world.hangs || world.settled()))) break;
    const larger = new World(ground, entityId, far);
    // Nothing stands farther away: it would be the very same walk.
    if (larger.look === world.look) continue;
    // One that is too large is no answer, and what is known already stays.
    larger.run(false);
    if (larger.cut) break;
    world = larger;
  }
  return world;
}
