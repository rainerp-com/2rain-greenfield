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
import type { ConditionAnswer } from './config-condition.js';
import { operandKeyOf } from './config-condition.js';
import type { Act, Makes, Need, Want, Where } from './config-contract.js';
import type { ResolvedOperand } from './formula-validation.js';

type Json = Readonly<Record<string, unknown>>;
export type Rule = Need & { readonly want: Extract<Want, { kind: 'holds' }> };
type Step = NonNullable<Act['also']>[number];

/** The most records in one small world, and the most states of it. */
export const MAX_WALK_RECORDS = 7;
export const MAX_WALK_STATES = 1_500;
/** And how many links away one of them may stand. */
export const MAX_WALK_FAR = 3;
/** Ways in which one act can be done in one state: values, links, answers. */
const MAX_PICKS = 400;

/** What the walk has to know of a design; it is read once, before. */
export interface Ground {
  readonly acts: ReadonlyMap<string, Act>;
  readonly of: ReadonlyMap<string, readonly Act[]>;
  link(id: string):
    | {
        readonly from: string;
        readonly to: string;
        readonly must: boolean;
        /** Whatever links over it keeps the other record from its archive. */
        readonly keeps: boolean;
        /** The lines stand on that record. */
        readonly parent: boolean;
      }
    | undefined;
  /** The links that lead to a record type. */
  here(entityId: string): readonly string[];
  stages(entityId: string): readonly string[];
  first(entityId: string): string;
  ends(entityId: string, stage: string): boolean;
  stageOf(entityId: string): string | undefined;
  /** Who fills in a value: people, or the system, and then what is known. */
  value(
    id: string,
  ):
    | { readonly is: 'typed'; readonly must: boolean; readonly soft: boolean }
    | { readonly is: 'link'; readonly must: boolean }
    | { readonly is: 'worked'; says(values?: readonly string[]): Answer }
    | { readonly is: 'other' };
  /** The cases of a value that something asked tells apart; the first: empty. */
  cases(id: string): readonly ResolvedOperand[];
  caseOf(id: string, value: ResolvedOperand): number;
  /** Nobody can ever do it there, whatever stands where. */
  shut(act: Act, stage: string | null): boolean;
  rules(act: Act): readonly Rule[];
  saved(entityId: string): readonly Rule[];
  operands(rule: Rule): readonly Json[];
  ask(
    act: Act,
    stage: string | null,
    rules: readonly Rule[],
    given: ReadonlyMap<string, ResolvedOperand>,
  ): ConditionAnswer;
  /** Whether anybody holds the rights for it. */
  may(act: Act): boolean;
  /** The links over which something may stand there that keeps such a record
   * from its archive in this stage. */
  kept(entityId: string, stage: string): readonly string[];
  name(id: string): string;
  /** Who may do it; none, where nobody holds the rights. */
  who(act: Act): readonly string[];
  spend(units?: number): void;
}

/** Yes, no, or that it is not known, and why. */
export type Answer =
  | { readonly is: 'yes' }
  | { readonly is: 'no'; readonly why?: string }
  | { readonly is: 'perhaps'; readonly why: string };
const YES: Answer = { is: 'yes' };
const NO: Answer = { is: 'no' };
const perhaps = (why: string): Answer => ({ is: 'perhaps', why });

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

interface Val {
  readonly id: string;
  readonly at: number;
  readonly cases: readonly ResolvedOperand[];
  readonly must: boolean;
  /** Left empty, something else may still fill it in. */
  readonly soft: boolean;
  /** Not one value but whether these agree, or are said by no other. */
  readonly agree?: readonly string[];
}
interface Link {
  readonly id: string;
  readonly at: number;
  readonly must: boolean;
  /** Records it can lead to; -1: one that is not followed. */
  readonly to: number[];
}
interface Slot {
  readonly n: number;
  readonly entityId: string;
  readonly at: number;
  readonly stages: readonly string[];
  readonly links: Map<string, Link>;
  readonly vals: Map<string, Val>;
  /** Its stage matters to somebody. */
  staged: boolean;
  /** A second one of the same, over this link. */
  readonly twin?: number;
  /** It is here because it links to that one. */
  readonly over?: { readonly link: string; readonly slot: number };
  /** How many links it is away from the record the world is about. */
  readonly far: number;
  acts: Act[];
}

type Fresh = { slot: Slot; by: Act; made?: Makes; on?: number } | undefined;
type State = readonly number[];
/** Values and links that were chosen for one step, by their place. */
export type Picks = ReadonlyMap<number, number>;
interface Edge {
  readonly act: Act;
  readonly slot: number;
  readonly picks: Picks;
  readonly swaps: readonly (readonly [number, number])[];
  /** Another record takes the place of this one. */
  readonly anew?: number;
}
interface Reached {
  readonly state: State;
  readonly sure: boolean;
  readonly from: number;
  readonly by?: Edge;
}
interface Next {
  readonly state: number[];
  readonly picks: Picks;
  readonly sure: boolean;
  readonly why?: string;
  readonly anew?: number;
}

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
  /** Somebody else says yes first. */
  readonly yes?: true;
  /** What it makes as well, by type. */
  readonly makes?: Readonly<Record<string, string>>;
}
interface Draft {
  act: Act;
  record: string;
  entityId: string;
  values: Record<string, string | true>;
  links: Record<string, string>;
  makes?: Record<string, string>;
  yes?: true;
}

const OPEN = 0;
const EMPTY = 1;

export class World {
  readonly slots: Slot[] = [];
  #width = 0;
  readonly reached: Reached[] = [];
  readonly #known = new Map<string, number>();
  readonly #back: { from: number; sure: boolean }[][] = [];
  /** For each act of the focus, by stage, the first time it was done. */
  readonly done = new Map<
    string,
    Map<string | null, { at: number; edge: Edge; sure: boolean; why?: string }>
  >();
  /** Why something was a “perhaps”: the first reason, by act. */
  readonly unsure = new Map<string, string>();
  /** Acts that a step of an act does and that needed a yes there. */
  readonly yesOf = new Map<Act, Set<Act>>();
  cut = false;
  /** Something hung on a record that stands farther away than was looked. */
  hangs = false;
  /** Links over which not as many records are there as were asked for. */
  readonly #few = new Set<string>();
  constructor(
    readonly ground: Ground,
    readonly entityId: string,
    /** How far away records are followed. */
    readonly far: number,
  ) {
    this.#slot(entityId, 0, {}, true);
    this.#look();
  }

  // -------------------------------------------------------------- the world

  #slot(
    entityId: string,
    far: number,
    more: Pick<Slot, 'twin' | 'over'> = {},
    staged = false,
  ): Slot | undefined {
    if (far > this.far || this.slots.length >= MAX_WALK_RECORDS)
      return undefined;
    const made: Slot = {
      ...{ n: this.slots.length, entityId, at: this.#width++, far },
      stages: this.ground.stages(entityId),
      ...{ links: new Map(), vals: new Map(), staged, acts: [], ...more },
    };
    this.slots.push(made);
    return made;
  }
  /** The record this link leads to; made where it is followed. */
  #over(slot: Slot, id: string, follow: boolean): Slot | undefined {
    const link = this.ground.link(id);
    if (!link || link.from !== slot.entityId) return undefined;
    let known = slot.links.get(id);
    if (!known) {
      known = { id, at: this.#width++, must: link.must, to: [] };
      slot.links.set(id, known);
    }
    if (slot.over?.link === id) {
      if (!known.to.length) known.to.push(slot.over.slot);
      return this.slots[known.to[0]!];
    }
    if (!known.to.length || (follow && known.to[0] === -1)) {
      if (!follow) known.to.push(-1);
      else {
        // A second one of the same looks at the very same records.
        const first =
          slot.twin === undefined ? undefined : this.slots[slot.twin];
        const theirs = first && this.#over(first, id, true);
        known.to.length = 0;
        if (theirs) known.to.push(theirs.n);
        else {
          for (const one of this.slots)
            if (
              one.entityId === link.to &&
              one !== slot &&
              one.twin === undefined
            )
              known.to.push(one.n);
          // Or another one than those there. In a chain of one type the first
          // that does something has none before it that did, so two are enough.
          if (!known.to.length || link.to !== link.from) {
            const own = this.#slot(link.to, slot.far + 1);
            if (own) known.to.push(own.n);
            else known.to.push(-1);
          }
        }
      }
    }
    const [n] = known.to;
    return n === undefined || n < 0 ? undefined : this.slots[n];
  }
  /** Those that link here over this. */
  #here(slot: Slot, id: string, many: number): readonly Slot[] {
    const link = this.ground.link(id);
    if (!link || link.to !== slot.entityId) return [];
    const there = this.slots.filter(
      (one) =>
        one.entityId === link.from &&
        (one.over?.link === id
          ? one.over.slot === slot.n
          : one.links.get(id)?.to.includes(slot.n)),
    );
    for (const one of there) this.#over(one, id, true);
    const found = [...there];
    while (found.length < many) {
      const [first] = found;
      const made = this.#slot(link.from, first?.n === 0 ? 1 : slot.far + 1, {
        over: { link: id, slot: slot.n },
        ...(first ? { twin: first.n } : {}),
      });
      if (!made) {
        this.#few.add(`${String(slot.n)} ${id}`);
        break;
      }
      this.#over(made, id, true);
      found.push(made);
    }
    return found;
  }
  #val(slot: Slot | undefined, id: string, agree?: readonly string[]): void {
    if (!slot || slot.vals.has(id)) return;
    const { ground } = this;
    if (agree) {
      slot.vals.set(id, {
        ...{ id, at: this.#width++, must: false, soft: false, agree },
        cases: [
          { status: 'absent' },
          { status: 'present', scalar: { kind: 'text', value: 'yes' } },
        ],
      });
      return;
    }
    const known = ground.value(id);
    if (known.is === 'link') {
      if (ground.link(id)?.from === slot.entityId) this.#over(slot, id, false);
      return;
    }
    if (known.is !== 'typed') return;
    slot.vals.set(id, {
      ...{ id, at: this.#width++, must: known.must, soft: known.soft },
      cases: ground.cases(id),
    });
    slot.staged = true;
    // What a check at the save ties to it is followed too.
    for (const rule of ground.saved(slot.entityId)) {
      const reads = ground.operands(rule);
      if (reads.some((one) => one.kind !== 'path' && operandKeyOf(one) === id))
        this.#operands(slot, reads);
    }
  }
  #operands(slot: Slot, reads: readonly Json[]) {
    for (const one of reads) {
      if (one.kind !== 'path') {
        this.#val(slot, operandKeyOf(one));
        continue;
      }
      let at: Slot | undefined = slot;
      for (const id of one.relationIds as string[])
        at = at && this.#over(at, id, true);
      if (!at) continue;
      const field = String(one.fieldId);
      if (this.ground.stageOf(at.entityId) === field) at.staged = true;
      else this.#val(at, field);
    }
  }
  /** Everything an act looks at or changes stands in the world. */
  #reads(slot: Slot, act: Act): void {
    const { ground } = this;
    for (const need of act.needs) {
      if (need.otherwise === 'warn' || need.sometimes) continue;
      const { want, where, same } = need;
      if (same) {
        const through = this.#over(slot, same.over, true);
        this.#over(slot, same.own, true);
        if (through) this.#over(through, same.theirs, true);
        continue;
      }
      if (want.kind === 'changed')
        this.#val(slot, `~${want.values.join(' ')}`, want.values);
      if (want.kind === 'holds')
        this.#operands(slot, ground.operands(need as Rule));
      if (where.at === 'own') {
        if (want.kind === 'filled' || want.kind === 'answer')
          this.#val(slot, want.value);
        continue;
      }
      if (where.relationId.includes(' ')) continue;
      if (where.at === 'linked') {
        if (want.kind === 'some') {
          const link = ground.link(where.relationId);
          // A plain record can simply be made; only one that waits is followed.
          if (link && !this.#plain(link.to))
            this.#over(slot, where.relationId, true);
          continue;
        }
        const to = this.#over(slot, where.relationId, true);
        if (!to) continue;
        if (want.kind === 'stage') to.staged = true;
        if (want.kind === 'filled' || want.kind === 'answer')
          this.#ask(to, want.value);
        if (want.kind === 'line')
          for (const one of this.#here(to, want.relationId, 2))
            for (const { fieldId } of want.answers) this.#ask(one, fieldId);
        continue;
      }
      // What keeps a record from its archive is asked only where it is there.
      if (want.kind === 'none') continue;
      const every =
        (want.kind === 'stage' && !want.one) ||
        want.kind === 'answer' ||
        want.kind === 'filled';
      for (const one of this.#here(slot, where.relationId, every ? 2 : 1)) {
        if (want.kind === 'stage') one.staged = true;
        if (want.kind === 'filled' || want.kind === 'answer')
          this.#ask(one, want.value);
      }
    }
    for (const step of act.also ?? []) {
      const other = ground.acts.get(step.actId);
      if (!other || step.madeBy || step.where.at !== 'linked') continue;
      // What may stay undone matters only where that record is there anyhow.
      if (step.mayStay && !(slot.links.get(step.where.relationId)?.to[0]! >= 0))
        continue;
      const to = this.#over(slot, step.where.relationId, true);
      if (!to) continue;
      if (other.from) to.staged = true;
      if (other.to) this.#reads(to, other);
    }
  }
  #ask(slot: Slot, id: string) {
    if (this.ground.stageOf(slot.entityId) === id) slot.staged = true;
    else this.#val(slot, id);
  }
  /** Whether a record of a type can be made with nothing else in mind. */
  #plain(entityId: string, seen: readonly string[] = [this.entityId]): boolean {
    if (seen.includes(entityId)) return false;
    const maker = this.#maker(entityId);
    return (
      maker !== undefined &&
      maker.needs.every(
        ({ want, where }) =>
          (where.at === 'own' &&
            (want.kind !== 'holds' ||
              this.ground
                .operands({ want } as Rule)
                .every(({ kind }) => kind !== 'path'))) ||
          (where.at === 'linked' &&
            want.kind === 'some' &&
            this.#plain(this.ground.link(where.relationId)?.to ?? '', [
              ...seen,
              entityId,
            ])),
      )
    );
  }
  #maker(entityId: string): Act | undefined {
    return this.ground.of.get(entityId)?.find(({ makes }) => makes);
  }
  /** Nobody makes one by hand: an engine or an import does. */
  readonly #given = new Map<string, Act>();
  #comes(entityId: string): Act {
    const known = this.#given.get(entityId) ?? {
      ...{ actId: `comes ${entityId}`, block: 'the check', entityId },
      label: `New ${this.ground.name(entityId)}`,
      by: { kind: 'step', says: 'an engine' },
      makes: true,
      ...{ shows: [], fills: [], needs: [] },
    };
    this.#given.set(entityId, known);
    return known;
  }
  /** The acts that matter, and what they look at, until nothing is new. */
  #look() {
    const { ground } = this;
    for (let size = -1; size !== this.#width * 100 + this.#acts();) {
      size = this.#width * 100 + this.#acts();
      for (const slot of [...this.slots]) {
        const own = ground.of.get(slot.entityId) ?? [];
        slot.acts = own.filter((act) =>
          act.after
            ? false
            : slot.n === 0
              ? true
              : act.makes ||
                (act.unasked && slot.over !== undefined) ||
                (act.to !== undefined && slot.staged) ||
                act.shows.some(
                  ({ value }) =>
                    act.to === undefined && slot.links.has(value) && !act.makes,
                ),
        );
        if (
          !slot.acts.some(({ makes }) => makes) &&
          !this.#buttons.get(slot.n)?.length
        )
          slot.acts.push(this.#comes(slot.entityId));
        for (const act of slot.acts) this.#reads(slot, act);
        // Whatever closes a box closes it because of a stage.
        for (const val of slot.vals.values())
          for (const act of this.#editors(slot, val))
            for (const need of act.needs)
              if (need.want.kind === 'stage' && need.where.at === 'linked') {
                const to = this.#over(slot, need.where.relationId, true);
                if (to) to.staged = true;
              }
        this.#byButton(slot);
      }
    }
  }
  #acts = () => this.slots.reduce((all, one) => all + one.acts.length, 0);
  /** A button that makes such a record and leaves out, or fixes, what matters
   * is another beginning of it. */
  readonly #buttons = new Map<
    number,
    { act: Act; made: Makes; on: number }[]
  >();
  #byButton(slot: Slot) {
    if (slot.twin !== undefined) return;
    const { ground } = this;
    const hand = this.#maker(slot.entityId);
    const by = hand && !ground.shut(hand, null);
    for (const act of ground.acts.values())
      for (const made of act.alsoMakes ?? []) {
        if (made.entityId !== slot.entityId || !made.copies || made.each)
          continue;
        if (this.#buttons.get(slot.n)?.some((one) => one.act === act)) continue;
        const puts = new Set([
          ...made.copies.map(({ to }) => to),
          ...(made.gives ?? []).map(({ to }) => to),
        ]);
        const other =
          !by ||
          [...slot.links.keys()].some((id) => !puts.has(id)) ||
          [...slot.vals.values()].some(
            ({ id, agree }) =>
              !agree &&
              (!puts.has(id) || made.gives?.some((one) => one.to === id)),
          );
        if (!other || made.back === undefined) continue;
        const on = this.#over(slot, made.back, true);
        if (!on || on.entityId !== act.entityId) continue;
        this.#buttons.set(slot.n, [
          ...(this.#buttons.get(slot.n) ?? []),
          { act, made, on: on.n },
        ]);
        this.#reads(on, act);
        if (act.from) on.staged = true;
        for (const { from, to } of made.copies)
          if (slot.vals.has(to) || slot.links.has(to)) this.#val(on, from);
      }
  }
  #editors(slot: Slot, { id, agree }: Val): readonly Act[] {
    const ids = agree ?? [id];
    return (this.ground.of.get(slot.entityId) ?? []).filter(
      (act) =>
        !act.makes &&
        act.to === undefined &&
        act.shows.some(({ value }) => ids.includes(value)),
    );
  }

  // ------------------------------------------------------- reading one state

  /** The state that is looked at, what was chosen for it so far, and the first
   * place that has still to be chosen. */
  #now: number[] = [];
  #picks = new Map<number, number>();
  #missing = -1;
  #why: string | undefined;
  /** What the act itself asks for, and has to be given. */
  #musts = new Set<number>();
  /** The record that is being made, and what it may begin with. */
  #new: Fresh;

  #there(slot: Slot): boolean {
    return this.#now[slot.at]! > 0;
  }
  #stage(slot: Slot, state: State = this.#now): string {
    return slot.stages[state[slot.at]! - 1] ?? '';
  }
  #read(at: number): number {
    const now = this.#now[at]!;
    if (now !== OPEN) return now;
    const picked = this.#picks.get(at);
    if (picked !== undefined) return picked;
    if (this.#missing < 0) this.#missing = at;
    return EMPTY;
  }
  /** The record a link leads to: none, one that is not followed, or this. */
  #to(slot: Slot, id: string): Slot | 'none' | 'beyond' {
    const link = slot.links.get(id);
    if (!link) return 'beyond';
    const code = this.#read(link.at);
    if (code === EMPTY) return 'none';
    const n = link.to[code - 2]!;
    return n < 0 ? 'beyond' : this.slots[n]!;
  }
  #linking(slot: Slot, id: string): readonly Slot[] {
    return this.slots.filter((one) => {
      if (!this.#there(one)) return false;
      const link = one.links.get(id);
      return link !== undefined && link.to[this.#read(link.at) - 2] === slot.n;
    });
  }
  #is(slot: Slot, id: string, values?: readonly string[]): Answer {
    if (this.ground.stageOf(slot.entityId) === id)
      return !values || values.includes(this.#stage(slot)) ? YES : NO;
    const link = slot.links.get(id);
    if (link) return this.#read(link.at) === EMPTY ? NO : YES;
    const val = slot.vals.get(id);
    if (!val) {
      const known = this.ground.value(id);
      return known.is === 'worked' ? known.says(values) : YES;
    }
    const one = val.cases[this.#read(val.at) - 1]!;
    if (one.status !== 'present')
      return val.soft
        ? perhaps(
            `“${this.ground.name(id)}” may be filled in by itself; what it is then is not followed.`,
          )
        : NO;
    return !values || values.includes(String(one.scalar.value)) ? YES : NO;
  }
  /** Whether one need holds as things stand. */
  #holds(slot: Slot, act: Act, need: Need, stage: string | null): Answer {
    const { want, where, same } = need;
    if (same) return this.#agrees(slot, same);
    switch (want.kind) {
      case 'open':
        return perhaps(want.why);
      case 'never':
        return NO;
      case 'settled':
        // To make the first one, something would have to be done on one before.
        return want.by.some((id) => {
          const act = this.ground.acts.get(id);
          return (
            act &&
            this.ground.may(act) &&
            !(this.#new?.slot === slot && act.entityId === slot.entityId)
          );
        })
          ? YES
          : NO;
      case 'changed': {
        const val = slot.vals.get(`~${want.values.join(' ')}`)!;
        return this.#read(val.at) === EMPTY ? NO : YES;
      }
      case 'limit': {
        for (const id of want.values) {
          const known = this.ground.value(id);
          if (known.is === 'worked') return known.says();
        }
        return YES;
      }
      case 'met':
      case 'yes':
      case 'refused':
      case 'holds':
        return YES;
    }
    if (where.at === 'own') {
      if (want.kind === 'filled') {
        if (want.asked === false) return YES;
        if (
          act.shows.some(({ value }) => value === want.value) &&
          (act.to || act.makes)
        )
          return YES;
        if (act.fills.some((one) => one.value === want.value && !one.mayFail))
          return YES;
        return this.#is(slot, want.value);
      }
      if (want.kind === 'answer')
        return this.#is(slot, want.value, want.values);
      if (want.kind === 'stage')
        return stage !== null && want.stateIds.includes(stage) ? YES : NO;
      return YES;
    }
    if (where.relationId.includes(' '))
      return perhaps(
        'It looks at that through another record, and that is not followed.',
      );
    if (where.at === 'linked') {
      const to = this.#to(slot, where.relationId);
      // A link that is empty has nothing to look at.
      if (to === 'none') return YES;
      if (
        want.kind === 'some' &&
        (to !== 'beyond' ||
          this.#plain(this.ground.link(where.relationId)?.to ?? ''))
      )
        return YES;
      if (to === 'beyond')
        return this.#beyond(
          `The linked ${this.ground.name(this.ground.link(where.relationId)?.to ?? '')} is not followed here.`,
        );
      return this.#asks(to, want);
    }
    const there = this.#linking(slot, where.relationId);
    const few = this.#few.has(`${String(slot.n)} ${where.relationId}`);
    const some = (said: Answer) =>
      few && said.is === 'yes' && want.kind !== 'some' && want.kind !== 'none'
        ? this.#beyond('Not every record that links to it is followed.')
        : said;
    if (!this.slots.some((one) => one.links.has(where.relationId)))
      return want.kind === 'none'
        ? YES
        : this.#beyond('Not every record that links to it is followed.');
    if (want.kind === 'none') return there.length ? NO : YES;
    if (!there.length)
      return where.none && !(want.kind === 'stage' && want.one)
        ? some(YES)
        : NO;
    if (want.kind === 'some') return YES;
    const all = there.map((one) => this.#asks(one, want));
    if (want.kind === 'stage' && want.one)
      return all.find(({ is }) => is === 'yes') ?? all[0]!;
    return (
      all.find(({ is }) => is === 'no') ??
      all.find(({ is }) => is === 'perhaps') ??
      some(YES)
    );
  }
  #beyond(why: string): Answer {
    this.hangs = true;
    return perhaps(why);
  }
  #asks(to: Slot, want: Want): Answer {
    if (want.kind === 'stage')
      return want.stateIds.includes(this.#stage(to)) ? YES : NO;
    if (want.kind === 'filled') return this.#is(to, want.value);
    if (want.kind === 'answer') return this.#is(to, want.value, want.values);
    if (want.kind === 'line') {
      const few = this.#few.has(`${String(to.n)} ${want.relationId}`);
      const each = this.#linking(to, want.relationId).map((line) =>
        want.answers
          .map(({ fieldId, value }) => this.#is(line, fieldId, [value]))
          .reduce(
            (one, other) =>
              one.is === 'yes' || other.is === 'no' ? other : one,
            YES,
          ),
      );
      return (
        each.find(({ is }) => is === 'yes') ??
        each.find(({ is }) => is === 'perhaps') ??
        (few ? this.#beyond('Not every line of it is followed.') : NO)
      );
    }
    return YES;
  }
  #agrees(
    slot: Slot,
    { own, over, theirs }: NonNullable<Need['same']>,
  ): Answer {
    const [mine, through] = [this.#to(slot, own), this.#to(slot, over)];
    if (mine === 'none' || through === 'none') return YES;
    if (mine === 'beyond' || through === 'beyond')
      return this.#beyond(
        'Whether the two links name the same one is not followed.',
      );
    const other = this.#to(through, theirs);
    return other === mine ? YES : NO;
  }
  /** What stands for each value a condition reads. */
  #values(slot: Slot, rules: readonly Rule[]) {
    const given = new Map<string, ResolvedOperand>();
    const text = (value: string): ResolvedOperand => ({
      ...{ status: 'present', scalar: { kind: 'text', value } },
    });
    for (const one of rules.flatMap((rule) => this.ground.operands(rule))) {
      const key = operandKeyOf(one);
      if (given.has(key)) continue;
      let at: Slot | 'none' | 'beyond' = slot;
      if (one.kind === 'path')
        for (const id of one.relationIds as string[])
          if (typeof at !== 'string') at = this.#to(at, id);
      if (at === 'none') given.set(key, { status: 'absent' });
      if (typeof at === 'string') continue;
      const id = String(one.fieldId ?? one.relationId ?? '');
      const link = one.kind === 'path' ? undefined : at.links.get(id);
      const val = at.vals.get(id);
      if (this.ground.stageOf(at.entityId) === id)
        given.set(key, text(this.#stage(at)));
      else if (link)
        given.set(
          key,
          this.#read(link.at) === EMPTY
            ? { status: 'absent' }
            : text('filled in'),
        );
      else if (val) {
        // What is still open can be anything that fits: nobody has to choose.
        if (this.#now[val.at] === OPEN && !this.#picks.has(val.at)) continue;
        given.set(key, val.cases[this.#read(val.at) - 1]!);
      }
    }
    return given;
  }
  /** While a way is written down: values with which the checks on it pass. */
  #heard:
    { slot: Slot; example: Readonly<Record<string, string>> }[] | undefined;
  readonly #asked = new Map<string, Answer>();
  /** With the checks at the save of the record that read the same values. */
  readonly #ties = new Map<Act, readonly Rule[]>();
  #tied(slot: Slot, act: Act, rules: readonly Rule[]): readonly Rule[] {
    if (act.makes || !rules.length) return rules;
    const known = this.#ties.get(act);
    if (known) return known;
    const keys = (rule: Rule) =>
      this.ground
        .operands(rule)
        .filter(({ kind }) => kind !== 'path')
        .map(operandKeyOf);
    const all = [...rules];
    const seen = new Set(rules.flatMap(keys));
    const left = this.ground
      .saved(slot.entityId)
      .filter((one) => !all.includes(one));
    for (let grew = true; grew;) {
      grew = false;
      for (const rule of left)
        if (!all.includes(rule) && keys(rule).some((one) => seen.has(one))) {
          all.push(rule);
          keys(rule).forEach((one) => seen.add(one));
          grew = true;
        }
    }
    this.#ties.set(act, all);
    return all;
  }
  readonly #ids = new Map<Rule, number>();
  #idOf(rule: Rule): number {
    const known = this.#ids.get(rule) ?? this.#ids.size;
    this.#ids.set(rule, known);
    return known;
  }
  #conditions(slot: Slot, act: Act, rules: readonly Rule[]): Answer {
    if (!rules.length) return YES;
    const given = this.#values(slot, rules);
    if (this.#missing >= 0) return YES;
    const stage = act.makes ? null : this.#stage(slot);
    if (this.#heard) {
      const can = this.ground.ask(act, stage, rules, given);
      if (can.can !== 'tooMany' && can.example)
        this.#heard.push({ slot, example: can.example });
    }
    const key = `${act.actId} ${rules.map((one) => this.#idOf(one)).join()} ${stage ?? ''} ${[...given].map(([id, one]) => `${id}=${one.status === 'present' ? String(one.scalar.value) : ''}`).join(' ')}`;
    let said = this.#asked.get(key);
    if (!said) {
      const can = this.ground.ask(act, stage, rules, given);
      said =
        can.can === 'surely'
          ? YES
          : can.can === 'never'
            ? NO
            : perhaps(
                can.can === 'tooMany'
                  ? 'Its conditions have more cases together than are followed.'
                  : (can.why ?? ''),
              );
      this.#asked.set(key, said);
    }
    return said;
  }

  // ------------------------------------------------------------- one step

  /** Of each value, by the stage of its record: the needs that still decide
   * whether somebody can change it there; none, where nobody can. */
  readonly #boxes = new Map<
    Val,
    Map<string, readonly (readonly [Act, readonly Need[]])[]>
  >();
  #boxOf(slot: Slot, val: Val, stage: string) {
    const by = this.#boxes.get(val) ?? new Map<string, never>();
    this.#boxes.set(val, by);
    let known = by.get(stage) as
      (readonly [Act, readonly Need[]])[] | undefined;
    if (!known) {
      known = this.#editors(slot, val).flatMap((act) =>
        (act.from && !act.from.includes(stage)) || this.ground.shut(act, stage)
          ? []
          : [
              [
                act,
                act.needs.filter(
                  (need) =>
                    need.want.kind === 'stage' &&
                    need.otherwise === 'refuse' &&
                    (!need.whileIn || need.whileIn.includes(stage)),
                ),
              ] as const,
            ],
      );
      // It agrees, or not, with what stands on another record.
      const [first] = this.ground.acts.values();
      if (
        val.agree?.some((id) =>
          [...this.ground.acts.values()].some(
            (act) =>
              act.entityId !== slot.entityId &&
              !act.makes &&
              act.shows.some(({ value }) => value === id),
          ),
        )
      )
        known.push([first!, []]);
      by.set(stage, known as never);
    }
    return known;
  }
  /** Whether a value of a record can be changed as things stand. */
  #open(slot: Slot, val: Val): boolean {
    const stage = this.#stage(slot);
    return this.#boxOf(slot, val, stage).some(([act, needs]) =>
      needs.every((need) => this.#holds(slot, act, need, stage).is !== 'no'),
    );
  }
  /** What a place may be filled with where somebody has to choose. */
  #options(at: number): readonly number[] {
    for (const slot of this.slots) {
      const fresh = this.#new?.slot === slot ? this.#new : undefined;
      for (const link of slot.links.values())
        if (link.at === at) return this.#linkOptions(slot, link, fresh);
      for (const val of slot.vals.values())
        if (val.at === at) {
          const any = this.#valOptions(val, fresh);
          return this.#musts.has(at) ? any.filter((one) => one !== EMPTY) : any;
        }
    }
    return [EMPTY];
  }
  #linkOptions(slot: Slot, link: Link, fresh: Fresh): readonly number[] {
    if (slot.over?.link === link.id)
      return this.#there(this.slots[slot.over.slot]!) ? [2] : [];
    // One that is not followed was made as those are that stand here: where
    // none of them can ever be made, there is no such one either.
    const { to } = this.ground.link(link.id)!;
    const like = this.slots.filter(({ entityId }) => entityId === to);
    const there = link.to.flatMap((n, at) =>
      (
        n < 0
          ? !like.length || like.some((one) => this.#there(one))
          : this.#there(this.slots[n]!)
      )
        ? [at + 2]
        : [],
    );
    if (fresh?.made) {
      if (fresh.made.back === link.id) return [link.to.indexOf(fresh.on!) + 2];
      const from = fresh.made.copies?.find(({ to }) => to === link.id)?.from;
      const theirs = from && this.slots[fresh.on!]!.links.get(from);
      if (theirs) {
        const code = this.#now[theirs.at]!;
        return code === EMPTY
          ? [EMPTY]
          : [link.to.indexOf(theirs.to[code - 2]!) + 2];
      }
      return from ? there : [EMPTY];
    }
    const shown = (fresh?.by ?? this.#maker(slot.entityId))?.shows.some(
      ({ value }) => value === link.id,
    );
    return link.must ? there : shown ? [EMPTY, ...there] : [EMPTY];
  }
  #valOptions(val: Val, fresh: Fresh): readonly number[] {
    const filled = val.cases.flatMap((_, at) => (at ? [at + 1] : []));
    const any = val.must ? filled : [EMPTY, ...filled];
    if (val.agree || !fresh) return any;
    if (fresh.made) {
      const from = fresh.made.copies?.find(({ to }) => to === val.id)?.from;
      const theirs = from && this.slots[fresh.on!]!.vals.get(from);
      if (theirs) {
        const code = this.#now[theirs.at]! || this.#picks.get(theirs.at);
        if (code)
          return [this.ground.caseOf(val.id, theirs.cases[code - 1]!) + 1];
        return any;
      }
      if (from) return any;
      const gives = fresh.made.gives?.find(({ to }) => to === val.id);
      if (!gives) return [EMPTY];
      return gives.answer === undefined
        ? filled
        : [
            this.ground.caseOf(val.id, {
              ...{
                status: 'present',
                scalar: { kind: 'text', value: gives.answer },
              },
            }) + 1,
          ];
    }
    if (fresh.by.shows.some(({ value }) => value === val.id)) return any;
    return fresh.by.fills.some(({ value }) => value === val.id)
      ? filled
      : [EMPTY];
  }

  /** Every way in which this act can be done now, or what stops it. */
  tries(
    state: State,
    n: number,
    act: Act,
    each: (next: Next) => void,
  ): Block | undefined {
    const slot = this.slots[n]!;
    const stage = act.makes ? null : this.#stage(slot, state);
    if (act.makes ? state[slot.at] !== 0 : state[slot.at] === 0)
      return undefined;
    if (act.from && !act.from.includes(stage!)) return undefined;
    if (this.ground.shut(act, stage)) return { act, why: '', waitsFor: [] };
    // Something not followed may keep it there: then that is no way out.
    if (
      act.unasked &&
      this.ground
        .kept(slot.entityId, stage!)
        .some((id) => !this.slots.some(({ links }) => links.has(id)))
    )
      return { act, why: '', waitsFor: [] };
    let blocked: Block | undefined;
    let left = MAX_PICKS;
    const seen = new Set<string>();
    /** It changes nothing here: one way to do it is enough. */
    const still =
      act.to === undefined &&
      !act.makes &&
      !act.unasked &&
      !act.alsoMakes &&
      !act.shows.some(({ value }) => slot.links.has(value));
    let sure = false;
    const go = (picks: Map<number, number>) => {
      if (still && sure) return;
      if (--left < 0) {
        this.cut = true;
        return;
      }
      this.ground.spend(3);
      this.#picks = picks;
      this.#missing = -1;
      this.#why = undefined;
      const made = this.#does(state, slot, act, stage);
      if (this.#missing >= 0) {
        const at = this.#missing;
        const options = this.#options(at);
        for (const one of options) go(new Map(picks).set(at, one));
        if (!options.length) blocked ??= this.#nothingFor(at, act);
        return;
      }
      if ('act' in made) {
        blocked ??= made;
        return;
      }
      const key = `${String.fromCharCode(...made.state)}${this.#why === undefined ? '' : '?'}`;
      if (seen.has(key)) return;
      seen.add(key);
      sure ||= this.#why === undefined;
      each({
        ...{ state: made.state, picks, sure: this.#why === undefined },
        ...(this.#why === undefined ? {} : { why: this.#why }),
        ...(made.anew === undefined ? {} : { anew: made.anew }),
      });
    };
    go(new Map());
    this.#new = undefined;
    return seen.size ? undefined : blocked;
  }
  /** There is no such record to choose. */
  #nothingFor(at: number, act: Act): Block {
    const id = this.slots
      .flatMap(({ links }) => [...links.values()])
      .find((link) => link.at === at)?.id;
    const need = act.needs.find(
      ({ where }) => where.at === 'linked' && where.relationId === id,
    );
    return { act, ...(need ? { need } : {}), why: '', waitsFor: [], near: 0 };
  }
  /** One try, with what was chosen so far. */
  #does(
    state: State,
    slot: Slot,
    act: Act,
    stage: string | null,
  ): Block | { state: number[]; anew?: number } {
    const next = [...state];
    this.#now = next;
    this.#new = undefined;
    this.#musts.clear();
    const closed = this.#blocked(slot, act, stage, () => {
      if (act.makes) {
        next[slot.at] =
          slot.stages.indexOf(this.ground.first(slot.entityId)) + 1;
        this.#new = { slot, by: act };
      }
    });
    if (closed) return closed;
    let anew: number | undefined;
    // What the act asks for is filled in now, not as it stood.
    if (act.to !== undefined) {
      for (const { value, must } of act.shows) {
        const val = slot.vals.get(value);
        if (!val) continue;
        if (next[val.at] !== OPEN) next[val.at] = OPEN;
        if (must) this.#musts.add(val.at);
      }
      next[slot.at] = slot.stages.indexOf(act.to) + 1;
    } else if (act.unasked) {
      this.#clear(next, slot);
      return { state: next };
    } else if (!act.makes) {
      const link = act.shows
        .map(({ value }) => slot.links.get(value))
        .find(Boolean);
      if (link) {
        const again = this.#links(next, slot, link);
        if ('act' in again) return { ...again, act };
        ({ anew } = again);
      }
    }
    const start = state;
    const moved = new Set<Slot>();
    for (const step of act.also ?? []) {
      const stopped = this.#step(start, next, slot, act, step, moved);
      if (stopped) return stopped;
    }
    for (const made of act.alsoMakes ?? []) {
      const at = this.slots.find(
        (one) =>
          one.entityId === made.entityId &&
          next[one.at] === 0 &&
          this.#buttons
            .get(one.n)
            ?.some((b) => b.act === act && b.on === slot.n),
      );
      if (!at) continue;
      this.#new = { slot: at, by: act, made, on: slot.n };
      next[at.at] = at.stages.indexOf(this.ground.first(at.entityId)) + 1;
      for (const { from, to } of made.copies ?? []) {
        const theirs = at.vals.has(to) ? slot.vals.get(from) : undefined;
        if (theirs) this.#read(theirs.at);
      }
      if (this.#missing >= 0) return { state: next };
      const maker = this.#maker(at.entityId);
      if (maker) {
        const no = this.#blocked(
          at,
          { ...maker, shows: [], fills: [] },
          null,
          undefined,
          true,
        );
        if (no) return { ...no, act };
      }
    }
    return (
      this.#settle(next, state) ?? {
        state: next,
        ...(anew === undefined ? {} : { anew }),
      }
    );
  }
  #blocked(
    slot: Slot,
    act: Act,
    stage: string | null,
    begin?: () => void,
    made = false,
  ): Block | undefined {
    begin?.();
    const note = (said: Answer) => {
      if (said.is === 'perhaps') this.#why ??= said.why;
      return said.is === 'no' && this.#missing < 0;
    };
    if (act.by.kind === 'step')
      this.#why ??= `“${act.label}” is done by an engine, and by nobody here.`;
    for (const [near, need] of act.needs.entries()) {
      if (need.otherwise === 'warn' || need.sometimes) continue;
      if (need.whileIn && (stage === null || !need.whileIn.includes(stage)))
        continue;
      if (made && need.want.kind !== 'stage') continue;
      if (note(this.#holds(slot, act, need, stage)))
        return {
          ...{ act, need, near, why: '' },
          waitsFor: this.#wrong(slot, need),
        };
      if (this.#missing >= 0) return undefined;
    }
    const rules = this.ground.rules(act);
    if (note(this.#conditions(slot, act, this.#tied(slot, act, rules)))) {
      const need =
        rules.find((rule) => this.#conditions(slot, act, [rule]).is === 'no') ??
        rules[0]!;
      return { ...{ act, need, why: '' }, waitsFor: this.#wrong(slot, need) };
    }
    return undefined;
  }
  /** The other records a need looks at. */
  #wrong(slot: Slot, need: Need): readonly number[] {
    const { where } = need;
    if (need.want.kind === 'holds')
      return this.ground.operands(need as Rule).flatMap((one) => {
        if (one.kind !== 'path') return [];
        const to = this.#to(slot, (one.relationIds as string[])[0]!);
        return typeof to === 'string' ? [] : [to.n];
      });
    if (where.at === 'own') return [];
    if (where.at === 'linked') {
      const to = this.#to(slot, where.relationId);
      return typeof to === 'string' ? [] : [to.n];
    }
    return this.#linking(slot, where.relationId)
      .filter((one) => this.#asks(one, need.want).is === 'no')
      .map(({ n }) => n);
  }
  #clear(next: number[], slot: Slot) {
    next[slot.at] = 0;
    for (const { at } of [...slot.links.values(), ...slot.vals.values()])
      next[at] = 0;
  }
  /** Tied to another one: to one that is there, or a new one takes its place. */
  #links(next: number[], slot: Slot, link: Link): Block | { anew?: number } {
    const was = next[link.at]!;
    const other = link.to.findIndex(
      (n, at) => n >= 0 && at + 2 !== was && next[this.slots[n]!.at]! > 0,
    );
    if (was === EMPTY || other >= 0) {
      const to = other >= 0 ? other : link.to.indexOf(-1);
      if (to < 0)
        return { act: this.#maker(slot.entityId)!, why: '', waitsFor: [] };
      next[link.at] = to + 2;
      return {};
    }
    const n = link.to[was - 2]!;
    if (n < 0) return {};
    const old = this.slots[n]!;
    // Seen from the record it is tied to, it is gone from there.
    if (n === 0) {
      this.#clear(next, slot);
      return { anew: slot.n };
    }
    for (const one of this.slots)
      if (
        one !== slot &&
        [...one.links.values()].some((l) => l.to[next[l.at]! - 2] === n)
      ) {
        if (one.n === 0)
          return { act: this.#maker(slot.entityId)!, why: '', waitsFor: [] };
        this.#clear(next, one);
      }
    this.#clear(next, old);
    const maker = this.#maker(old.entityId);
    if (!maker || this.ground.shut(maker, null))
      return {
        act: maker ?? this.#maker(slot.entityId)!,
        why: '',
        waitsFor: [],
      };
    const no = this.#blocked(old, maker, null, () => {
      next[old.at] = old.stages.indexOf(this.ground.first(old.entityId)) + 1;
      this.#new = { slot: old, by: maker };
    });
    return no ?? { anew: n };
  }
  #step(
    start: State,
    next: number[],
    slot: Slot,
    act: Act,
    step: Step,
    moved: Set<Slot>,
  ): Block | undefined {
    const other = this.ground.acts.get(step.actId);
    if (!other || step.madeBy) return undefined;
    const label = `“${act.label}” also does “${other.label}”`;
    const no = (
      why: string,
      need?: Need,
      waitsFor: readonly number[] = [],
    ): Block => ({
      ...{ act, step, why, waitsFor },
      ...(need ? { need } : {}),
    });
    const own = step.where.at === 'own';
    const to = own
      ? slot
      : step.where.at === 'linked'
        ? this.#to(slot, step.where.relationId)
        : 'beyond';
    if (to === 'none') return undefined;
    if (own && other.entityId !== slot.entityId) {
      if (!step.mayStay)
        this.#why ??= `${label} on a record that an engine finds.`;
      return undefined;
    }
    if (to === 'beyond') {
      if (step.mayStay) return undefined;
      this.hangs = true;
      this.#why ??= `${label} on a record that is not followed here.`;
      return undefined;
    }
    if (step.ifSaid !== undefined) {
      // A program says whether; both are gone on with.
      if (other.to && to.staged)
        this.#why ??= `Whether ${label} is said by a program.`;
      return undefined;
    }
    const stood = own ? this.#stage(slot) : this.#stage(to, start);
    const stands = [stood, ...(own ? [this.#stage(slot, start)] : [])];
    const begins =
      !other.from || stands.some((one) => other.from!.includes(one));
    if (
      begins &&
      other.needs.some(
        ({ want, whileIn }) =>
          want.kind === 'yes' && (!whileIn || whileIn.includes(stood)),
      )
    )
      this.yesOf.set(act, (this.yesOf.get(act) ?? new Set()).add(other));
    if (step.sets !== undefined) {
      if (!begins)
        return step.mayStay
          ? undefined
          : no(
              `${label}, and nothing can be written on it while it is ${this.ground.name(stood)}.`,
              undefined,
              [to.n],
            );
      const val = to.vals.get(step.sets);
      if (!val) return undefined;
      if (step.to === undefined) {
        next[val.at] = OPEN;
        this.#why ??= `${label}, and what it writes there is not followed.`;
        return undefined;
      }
      const code = this.ground.caseOf(step.sets, {
        status: 'present',
        scalar:
          typeof step.to === 'boolean'
            ? { kind: 'boolean', value: step.to }
            : { kind: 'text', value: step.to },
      });
      next[val.at] = code + 1;
      return undefined;
    }
    if (other.to !== undefined && !own && stood === other.to) return undefined;
    if (!begins || (other.to !== undefined && moved.has(to)))
      return step.mayStay
        ? undefined
        : no(
            moved.has(to)
              ? `${label} on a record that an earlier step has moved already.`
              : `${label}, which begins at ${other.from!.map((one) => this.ground.name(one)).join(' or ')}, and ${this.ground.name(to.entityId)} is ${this.ground.name(stood)} then.`,
            undefined,
            [to.n],
          );
    const stopped = this.#blocked(to, other, this.#stage(to));
    if (stopped)
      return step.mayStay
        ? undefined
        : no(`${label}.`, stopped.need, [to.n, ...stopped.waitsFor]);
    if (other.to !== undefined) {
      next[to.at] = to.stages.indexOf(other.to) + 1;
      moved.add(to);
    }
    return undefined;
  }
  /** Which boxes are open now, and what stands in those that are not. */
  #settle(next: number[], before: State): Block | undefined {
    for (const slot of this.slots) {
      if (!next[slot.at]) continue;
      const fresh = !before[slot.at] || this.#new?.slot === slot;
      if (fresh)
        for (const link of slot.links.values())
          if (next[link.at] === OPEN) {
            const code = this.#read(link.at);
            if (this.#missing >= 0) return undefined;
            next[link.at] = code;
          }
      let tied = false;
      for (const val of slot.vals.values()) {
        const was = next[val.at]!;
        if (this.#open(slot, val)) {
          if (this.#picks.has(val.at) || was !== OPEN) tied = true;
          // It is looked at as it was chosen, and is open again after that.
          continue;
        }
        if (was === OPEN) {
          const code = this.#read(val.at);
          if (this.#missing >= 0) return undefined;
          next[val.at] = code;
          tied = true;
        }
      }
      // The values together have to pass the save of the record itself.
      const saved = this.ground.saved(slot.entityId);
      if (tied && saved.length) {
        const maker = this.#maker(slot.entityId) ?? {
          ...this.slots[0]!.acts[0]!,
        };
        const said = this.#conditions(slot, maker, saved);
        if (said.is === 'no')
          return { act: maker, need: saved[0]!, why: '', waitsFor: [] };
      }
      // Both links of a record that is made have to name the same one.
      if (fresh)
        for (const act of this.ground.of.get(slot.entityId) ?? [])
          for (const need of act.needs)
            if (need.same && need.want.kind === 'filled') {
              const said = this.#agrees(slot, need.same);
              if (this.#missing >= 0) return undefined;
              if (said.is === 'no') return { act, need, why: '', waitsFor: [] };
            }
    }
    for (const slot of this.slots)
      if (next[slot.at])
        for (const val of slot.vals.values())
          if (next[val.at] !== OPEN && this.#open(slot, val))
            next[val.at] = OPEN;
    return undefined;
  }

  // --------------------------------------------------------------- the walk

  /** Of two records of the same kind that nobody links to, their places. */
  twinsOf(): readonly (readonly [
    Slot,
    Slot,
    readonly (readonly [number, number])[],
  ])[] {
    return this.slots.flatMap((slot) => {
      const first = this.slots[slot.twin ?? 0]!;
      const like =
        first.n !== 0 &&
        [...first.links].every(
          ([id, { to }]) => String(to) === String(slot.links.get(id)?.to),
        ) &&
        [...first.vals.keys()].every((id) => slot.vals.has(id)) &&
        !this.slots.some((one) =>
          [...one.links.values()].some(
            ({ to }) => to.includes(slot.n) || to.includes(first.n),
          ),
        );
      return like
        ? [
            [
              ...([first, slot] as const),
              [
                [first.at, slot.at] as const,
                ...[...first.links].map(
                  ([id, { at }]) => [at, slot.links.get(id)!.at] as const,
                ),
                ...[...first.vals].map(
                  ([id, { at }]) => [at, slot.vals.get(id)!.at] as const,
                ),
              ],
            ] as const,
          ]
        : [];
    });
  }
  /** Two of the same stand in one order, so that no state is walked twice. */
  #sorted(state: number[], twins: ReturnType<World['twinsOf']>) {
    const swaps: (readonly [number, number])[] = [];
    for (const [first, slot, places] of twins) {
      const [a, b] = places.find(([a, b]) => state[a] !== state[b]) ?? [0, 0];
      if (state[b]! <= state[a]!) continue;
      for (const [a, b] of places)
        [state[a], state[b]] = [state[b]!, state[a]!];
      swaps.push([first.n, slot.n]);
    }
    return swaps;
  }
  run(): this {
    const start = new Array<number>(this.#width).fill(0);
    this.reached.push({ state: start, sure: true, from: -1 });
    this.#known.set(String.fromCharCode(...start), 0);
    this.#back.push([]);
    const sure = [0];
    const twins = this.twinsOf();
    const later: number[] = [];
    const add = (
      from: number,
      isSure: boolean,
      next: Next,
      edge: Omit<Edge, 'swaps' | 'picks'>,
    ) => {
      const swaps = this.#sorted(next.state, twins);
      const key = String.fromCharCode(...next.state);
      let to = this.#known.get(key);
      const good = isSure && next.sure;
      const by: Edge = {
        ...edge,
        picks: next.picks,
        swaps,
        ...(next.anew === undefined ? {} : { anew: next.anew }),
      };
      if (to === undefined) {
        to = this.reached.length;
        if (to >= MAX_WALK_STATES) {
          this.cut = true;
          return;
        }
        this.#known.set(key, to);
        this.reached.push({ state: next.state, sure: good, from, by });
        this.#back.push([]);
        (good ? sure : later).push(to);
      } else if (good && !this.reached[to]!.sure) {
        this.reached[to] = { state: next.state, sure: true, from, by };
        sure.push(to);
      }
      this.#back[to]!.push({ from, sure: good });
    };
    const walked = new Set<number>();
    const walk = (at: number) => {
      if (walked.has(at) && !this.reached[at]!.sure) return;
      walked.add(at);
      const { state, sure: good } = this.reached[at]!;
      for (const slot of this.slots)
        for (const act of slot.acts) {
          if (act.unasked && slot.n === 0) continue;
          this.tries(state, slot.n, act, (next) => {
            if (slot.n === 0) {
              const stage = act.makes ? null : this.#stage(slot, state);
              const known = this.done.get(act.actId) ?? new Map();
              this.done.set(act.actId, known);
              const was = known.get(stage);
              if (!was || (!was.sure && good && next.sure))
                known.set(stage, {
                  ...{ at, sure: good && next.sure },
                  edge: {
                    act,
                    slot: 0,
                    picks: next.picks,
                    swaps: [],
                    ...(next.anew === undefined ? {} : { anew: next.anew }),
                  },
                  ...(next.why === undefined ? {} : { why: next.why }),
                });
            }
            if (next.why !== undefined && !this.unsure.has(act.actId))
              this.unsure.set(act.actId, next.why);
            add(at, good, next, { act, slot: slot.n });
          });
        }
      for (const slot of this.slots)
        for (const { act, on } of this.#buttons.get(slot.n) ?? [])
          if (on !== 0 && !this.slots[on]!.acts.includes(act))
            this.tries(state, on, act, (next) =>
              add(at, good, next, { act, slot: on }),
            );
    };
    for (const at of sure) walk(at);
    for (const at of later) if (!this.reached[at]!.sure) walk(at);
    return this;
  }

  /** The states of the record from which nothing leads on to an end. */
  stuck(): {
    readonly never: readonly number[];
    readonly unsure: readonly number[];
  } {
    const slot = this.slots[0]!;
    const { ground } = this;
    const own = slot.acts.filter((act) => act.to !== undefined && act.from);
    if (!own.length) return { never: [], unsure: [] };
    /** The stages from which the design leads to an end at all. */
    const ends = new Set(
      slot.stages.filter(
        (one) =>
          ground.ends(slot.entityId, one) ||
          !own.some(({ from }) => from!.includes(one)),
      ),
    );
    for (const one of ends)
      for (const { from, to } of own)
        if (to === one) from!.forEach((at) => ends.add(at));
    const real = (stage: string) =>
      ground.ends(slot.entityId, stage) ||
      !own.some(({ from }) => from!.includes(stage));
    const good = (sureOnly: boolean) => {
      const live = new Set<number>();
      const queue: number[] = [];
      const put = (at: number) => {
        if (!live.has(at)) queue.push(at);
        live.add(at);
      };
      this.reached.forEach(({ state }, at) => {
        if (!state[slot.at]) put(at);
        else if (real(this.#stage(slot, state))) put(at);
      });
      // Where the design goes round for ever, one more move is a way on.
      this.reached.forEach(({ by, state }, to) => {
        void by;
        for (const { from, sure } of this.#back[to]!) {
          const was = this.reached[from]!.state;
          if (
            was[slot.at] &&
            was[slot.at] !== state[slot.at] &&
            !ends.has(this.#stage(slot, was)) &&
            (sure || !sureOnly)
          )
            put(from);
        }
      });
      for (const at of queue)
        for (const { from, sure } of this.#back[at]!)
          if (sure || !sureOnly) put(from);
      return live;
    };
    const [sure, any] = [good(true), good(false)];
    const never: number[] = [];
    const unsure: number[] = [];
    this.reached.forEach((one, at) => {
      if (!one.state[slot.at]) return;
      if (!any.has(at)) (one.sure ? never : unsure).push(at);
      else if (!sure.has(at) && one.sure) unsure.push(at);
    });
    return { never, unsure };
  }
  /** Every act was done for sure or never at all, and so with every way on. */
  settled(): boolean {
    return (
      [...this.done.values()].every((by) =>
        [...by.values()].some(({ sure }) => sure),
      ) && !this.stuck().unsure.length
    );
  }
  stagesReached(): readonly string[] {
    const slot = this.slots[0]!;
    return slot.stages.filter((_, at) =>
      this.reached.some(({ state }) => state[slot.at] === at + 1),
    );
  }
  /** Answers of an open box with which an act never passes, in no state that is
   * reached, though its checks by themselves would take them. */
  hopeless(
    act: Act,
  ): readonly { readonly id: string; readonly value: string }[] {
    const slot = this.slots[0]!;
    const rules = this.ground.rules(act);
    const reads = rules.flatMap((rule) => this.ground.operands(rule));
    if (!act.to || !reads.some(({ kind }) => kind === 'path')) return [];
    const all = this.#tied(slot, act, rules);
    return [...slot.vals.values()].flatMap(({ id, at: place, cases }) => {
      if (
        cases.length < 3 ||
        !reads.some((one) => one.kind === 'field' && one.fieldId === id)
      )
        return [];
      return cases.flatMap((one, code) => {
        if (one.status !== 'present') return [];
        const tried = this.reached.flatMap(({ state }) => {
          if (
            !act.from?.includes(this.#stage(slot, state)) ||
            state[place] !== OPEN
          )
            return [];
          this.#now = [...state];
          this.#picks = new Map([[place, code + 1]]);
          this.#missing = -1;
          return [this.#conditions(slot, act, all).is];
        });
        const alone = this.ground.ask(
          act,
          act.from?.[0] ?? null,
          all,
          new Map([[id, one]]),
        );
        return tried.length &&
          tried.every((is) => is === 'no') &&
          alone.can !== 'never'
          ? [{ id, value: String(one.scalar.value) }]
          : [];
      });
    });
  }
  /** Where an act that is done on no way comes nearest to it, and what stops
   * it there. */
  stopped(
    act: Act,
  ): { readonly at: number; readonly block: Block } | undefined {
    let best: { at: number; block: Block; near: number } | undefined;
    for (const at of this.reached.keys()) {
      const block = this.stops(at, act);
      if (!block || (!block.need && !block.why)) continue;
      // A step comes after every need, and one thing that is there and stands
      // wrong says more than one that is not there.
      const near =
        (block.step ? 1_000 : (block.near ?? act.needs.length)) * 2 +
        Number(block.waitsFor.length > 0);
      if (!best || near > best.near) best = { at, block, near };
    }
    return best;
  }
  /** What was not followed on the way to a state. */
  whyNot(at: number): string {
    for (let now = at; now > 0;) {
      const { from, by } = this.reached[now]!;
      const why = by && this.unsure.get(by.act.actId);
      if (why) return why;
      now = from;
    }
    return '';
  }
  /** What stops an act of a record in this state. */
  stops(at: number, act: Act, n = 0): Block | undefined {
    let can = false;
    const said = this.tries(this.reached[at]!.state, n, act, () => {
      can = true;
    });
    return can ? undefined : said;
  }
  /** The states from here on. */
  stageAt(at: number, n = 0): string | null {
    const { state } = this.reached[at]!;
    return state[this.slots[n]!.at] ? this.#stage(this.slots[n]!, state) : null;
  }
  /**
   * The way to a state, and one act more where it is given: who does what, and
   * what is filled in. A value that was open is written down where it is first
   * wanted: at the making, or by an edit before the act.
   */
  way(at: number, more?: Edge): readonly WayStep[] {
    const edges: { from: number; edge: Edge }[] = more
      ? [{ from: at, edge: more }]
      : [];
    for (let now = at; now > 0;) {
      const { from, by } = this.reached[now]!;
      edges.unshift({ from, edge: by! });
      now = from;
    }
    const { ground } = this;
    const steps: Draft[] = [];
    const count = new Map<string, number>();
    const name = (entityId: string) => {
      const many = (count.get(entityId) ?? 0) + 1;
      count.set(entityId, many);
      return `${ground.name(entityId)}${many > 1 ? ` ${String(many)}` : ''}`;
    };
    /** The record each place of the world holds now. */
    const who: string[] = [];
    const is = new Map<string, Map<string, string | true>>();
    const madeBy = new Map<string, Draft>();
    const push = (act: Act, record: string, entityId: string): Draft => {
      const one: Draft = { act, record, entityId, values: {}, links: {} };
      if (act.needs.some(({ want }) => want.kind === 'yes')) one.yes = true;
      steps.push(one);
      return one;
    };
    /** Records that nothing on the way looks at: they only have to be there. */
    const plain = new Map<string, string>();
    const make = (entityId: string): string => {
      const known = plain.get(entityId);
      if (known) return known;
      const act = this.#maker(entityId) ?? this.#comes(entityId);
      const links = this.#musts_(act);
      const to = Object.fromEntries(links.map(([id, of]) => [id, make(of)]));
      const record = name(entityId);
      const one = push(act, record, entityId);
      one.links = to;
      const can = ground.ask(act, null, ground.rules(act), new Map());
      if (can.can !== 'tooMany' && can.example)
        for (const [id, value] of Object.entries(can.example))
          if (!id.includes('>') && value !== 'empty') one.values[id] = value;
      plain.set(entityId, record);
      return record;
    };
    for (const { from, edge } of edges) {
      const { act, slot: n, picks, swaps, anew } = edge;
      const slot = this.slots[n]!;
      const before = this.reached[from]!.state;
      this.#picks = new Map(picks);
      this.#missing = -1;
      this.#heard = [];
      this.#does(
        before,
        slot,
        act,
        act.makes ? null : this.#stage(slot, before),
      );
      const heard = this.#heard;
      this.#heard = undefined;
      this.#new = undefined;
      const place = (index: number) => {
        for (const one of this.slots) {
          for (const link of one.links.values())
            if (link.at === index) return { slot: one, link };
          for (const val of one.vals.values())
            if (val.at === index) return { slot: one, val };
        }
        return undefined;
      };
      /** What has to stand where, before the act or in it. */
      const wanted = new Map<Slot, Map<string, string | true>>();
      const want = (of: Slot, id: string, value: string | true) => {
        const all = wanted.get(of) ?? new Map<string, string | true>();
        if (!all.has(id)) all.set(id, value);
        wanted.set(of, all);
      };
      for (const { slot: of, example } of heard)
        for (const [key, value] of Object.entries(example)) {
          const ids = key.split('>');
          const id = ids.pop()!;
          let at: Slot | 'none' | 'beyond' = of;
          for (const over of ids)
            if (typeof at !== 'string') at = this.#to(at, over);
          if (typeof at !== 'string' && ground.value(id).is === 'typed')
            want(at, id, value);
        }
      const ties: { slot: Slot; link: Link; code: number }[] = [];
      for (const [index, code] of picks) {
        const found = place(index);
        if (found?.link)
          ties.push({ slot: found.slot, link: found.link, code });
        if (!found?.val || found.val.agree) continue;
        const one = found.val.cases[code - 1]!;
        wanted.get(found.slot)?.delete(found.val.id);
        want(
          found.slot,
          found.val.id,
          one.status !== 'present'
            ? 'empty'
            : found.val.cases.length === 2 && one.scalar.kind === 'text'
              ? true
              : String(one.scalar.value),
        );
      }
      const news = this.slots.filter(
        (one) => (!before[one.at] && this.#now[one.at]) || one.n === anew,
      );
      const shown = (one: Act, id: string) =>
        one.shows.some(({ value }) => value === id);
      // First whatever has to stand on records that are there already.
      for (const [of, values] of wanted) {
        if (news.includes(of)) continue;
        const record = who[of.n]!;
        const now = is.get(record)!;
        const differs = [...values].filter(([id, value]) => {
          if (of === slot && shown(act, id)) return false;
          const was = now.get(id);
          return value === true
            ? was === 'empty' || was === undefined
            : was !== value;
        });
        const maker = madeBy.get(record);
        const later: (readonly [string, string | true])[] = [];
        for (const [id, value] of differs) {
          if (
            !now.has(id) &&
            maker &&
            shown(maker.act, id) &&
            value !== 'empty'
          )
            maker.values[id] = value;
          else if (!(value === 'empty' && !now.has(id)))
            later.push([id, value]);
          now.set(id, value);
        }
        if (!later.length) continue;
        const val = (id: string) => of.vals.get(id) ?? ({ id } as Val);
        const edit = this.#editors(of, val(later[0]![0]))[0];
        if (edit)
          push(edit, record, of.entityId).values = Object.fromEntries(later);
      }
      const begin = (of: Slot, by: Act): string => {
        const links = Object.fromEntries(
          ties.flatMap(({ slot: one, link, code }) =>
            one !== of || code === EMPTY
              ? []
              : [
                  [
                    link.id,
                    link.to[code - 2]! < 0
                      ? make(ground.link(link.id)!.to)
                      : who[link.to[code - 2]!]!,
                  ],
                ],
          ),
        );
        for (const [id, to] of this.#musts_(by)) links[id] ??= make(to);
        const record = name(of.entityId);
        const values = wanted.get(of) ?? new Map<string, string | true>();
        is.set(record, new Map(values));
        who[of.n] = record;
        if (!by.makes || by.entityId !== of.entityId) return record;
        const one = push(by, record, of.entityId);
        one.links = links;
        madeBy.set(record, one);
        for (const [id, value] of values)
          if (value !== 'empty' && shown(by, id)) one.values[id] = value;
        return record;
      };
      if (act.makes) begin(slot, act);
      else {
        const own = who[slot.n]!;
        const other = news.find((one) => one.n === anew);
        if (other && other !== slot) begin(other, this.#maker(other.entityId)!);
        const one = push(act, own, act.entityId);
        if (act.to === undefined)
          for (const [id, value] of wanted.get(slot) ?? []) {
            if (shown(act, id) && value !== 'empty') one.values[id] = value;
            if (shown(act, id)) is.get(own)?.set(id, value);
          }
        else
          for (const { value, must } of act.shows) {
            const given = wanted.get(slot)?.get(value);
            if (given !== undefined || must)
              one.values[value] = given === 'empty' ? true : (given ?? true);
            is.get(own)?.set(value, given ?? true);
          }
        for (const link of slot.links.values())
          if (act.to === undefined && !act.unasked && shown(act, link.id)) {
            const code = this.#now[link.at]!;
            const to = link.to[code - 2] ?? -1;
            one.links[link.id] =
              to < 0 ? make(ground.link(link.id)!.to) : who[to]!;
          }
        for (const made of news)
          if (made.n !== anew)
            one.makes = { ...one.makes, [made.entityId]: begin(made, act) };
      }
      for (const [a, b] of swaps) [who[a], who[b]] = [who[b]!, who[a]!];
    }
    return steps.map((one) => ({ ...one, by: ground.who(one.act)[0] ?? '' }));
  }
  /** The links that a record of this kind cannot be made without. */
  #musts_(act: Act): readonly (readonly [string, string])[] {
    return act.makes
      ? act.shows.flatMap(({ value, must }) => {
          const link = must ? this.ground.link(value) : undefined;
          return link ? [[value, link.to] as const] : [];
        })
      : [];
  }
  /** Ways on which every act of the record is done that can be done for sure. */
  ways(): readonly (readonly WayStep[])[] {
    const left = new Map(
      [...this.done].flatMap(([actId, by]) => {
        const [first] = [...by.values()]
          .filter(({ sure }) => sure)
          .sort((a, b) => a.at - b.at);
        return first ? [[actId, first] as const] : [];
      }),
    );
    const found: (readonly WayStep[])[] = [];
    // The farthest first: most of the others are done on the way there.
    for (const [actId, { at, edge }] of [...left].sort(
      (a, b) => b[1].at - a[1].at,
    )) {
      if (!left.has(actId)) continue;
      const way = this.way(at, edge);
      for (const { act, entityId } of way)
        if (entityId === this.entityId) left.delete(act.actId);
      left.delete(actId);
      found.push(way);
    }
    return found;
  }
  /** Of states with no way on, those in which the record can still be put away,
   * now or after something that others do. */
  archived(
    some: readonly number[],
    archive: Act | undefined,
  ): ReadonlySet<number> {
    const live = new Set<number>();
    if (!archive) return live;
    for (const at of some)
      this.tries(this.reached[at]!.state, 0, archive, () => live.add(at));
    for (const at of live)
      for (const { from } of this.#back[at]!)
        if (some.includes(from)) live.add(from);
    return live;
  }
  /** What stands in the other records, and in the closed boxes, in words. */
  words(at: number, slots: readonly number[]): string {
    const { state } = this.reached[at]!;
    return [...new Set(slots)]
      .flatMap((n) => {
        const slot = this.slots[n]!;
        if (!state[slot.at]) return [];
        const said = [...slot.vals.values()].flatMap(
          ({ id, at: place, cases, agree }) => {
            const one =
              agree || (cases.length < 3 && state[place] !== EMPTY)
                ? undefined
                : cases[state[place]! - 1];
            return one
              ? [
                  `“${this.ground.name(id)}” is ${one.status === 'present' ? this.ground.name(String(one.scalar.value)) : 'empty'}`,
                ]
              : [];
          },
        );
        const stands =
          n && slot.stages.length > 1
            ? [
                `${this.ground.name(slot.entityId)} is ${this.ground.name(this.#stage(slot, state))}`,
              ]
            : [];
        return [...stands, ...said];
      })
      .join(' and ');
  }
}
/** The world of a record type, as large as its answer needs, and no larger. */
export function worldOf(ground: Ground, entityId: string): World {
  let found: World | undefined;
  for (let far = 1; far <= MAX_WALK_FAR; far += 1) {
    const world = new World(ground, entityId, far).run();
    if (world.cut && found) return found;
    found = world;
    if (!world.hangs || world.cut || world.settled()) break;
  }
  return found!;
}
export type { Edge, Slot, Where };
