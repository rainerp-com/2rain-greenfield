/**
 * SETUP-CHECK-1: the ONE contract. What a block, an engine or a company's own
 * code states, so that a whole set-up can be checked before anybody works with
 * it: what an act needs, shows, fills in and refuses, whose right it takes, in
 * which stages it can be done, what it leads to, and what stands inside it.
 *
 * The same four lines (`Needed`, `Box`, `Fill`, `Refused`) are used between
 * blocks and inside an act (`act-behavior.ts`), so nothing is said twice in two
 * ways. Statements are data. The walk (`config-check.ts`) reads nothing else:
 * it knows no block, record type, trade or field by name.
 */
import type { ActContract } from './act-behavior.js';
import type { StatedAnswer } from './code-ring.js';
import { keyTree, type KeyNode, type Keys } from './config-keys.js';

// ------------------------------------------------------------------ values

/** A thing an act can need. Fields and links of the design need no entry of
 * their own; what stands elsewhere is named by the block that brings it. */
export type Value = {
  readonly id: string;
  readonly label: string;
} & (
  | {
      /** `file`: a files box or a signature. `inAct`: known only while the act
       * runs, and kept in no box of the record. */
      readonly is: 'field' | 'link' | 'file' | 'inAct';
      /** The record type it stands on. */
      readonly entityId?: string;
    }
  /** It is filled in once, on another page: a calendar, a first day of the
   * books. Page and right are part of it, so nobody can call it a guard; where
   * no page sets it yet, both are left out, and no cure names one. */
  | {
      readonly is: 'setUp';
      readonly page?: string;
      readonly permissionId?: string;
      /** No right of the design brings it: the owner's seat alone does. */
      readonly ownerOnly?: true;
    }
);
/** The company's business calendar: the day it is, and the zone of a moment. */
export const CALENDAR = Object.freeze({
  id: 'businessCalendar',
  label: 'the business calendar',
  is: 'setUp',
}) satisfies Value;

// ----------------------------------------------------------------- reasons

/**
 * SETUP-CHECK-3: why something counts as given, met or possible. A closed list:
 * what has none of these is “not known”. So nothing is good only because nobody
 * proved it wrong, and a plain “yes” cannot be written: `Met` asks for one.
 */
export const REASONS = Object.freeze({
  box: 'somebody can fill it in there, and may',
  must: 'the record cannot be made without it',
  fixed: 'a fixed value goes in, and it fits',
  made: 'whoever makes the record puts it in, and has it',
  number: 'the system gives a number when the record is made',
  stated: 'whoever gives it states all that it may be, and each fits',
  act: 'somebody can do what brings it',
  right: 'somebody holds every right it takes',
  yes: 'somebody who may gives the yes',
  values: 'there are values with which it holds, and people can give them',
  limit: 'whoever does it can keep to it',
  setUp: 'the company has said that it is filled in',
  wayOut: 'on every way there something can still be done',
  notAsked: 'nothing asks for it there',
});
export type Reason = keyof typeof REASONS;
export interface Met {
  readonly can: 'yes';
  readonly because: Reason;
}
/** It could not be decided, and what that was, in plain words. */
export interface NotKnown {
  readonly can: 'open';
  readonly why: string;
}
/** Every reason but the last can be given anywhere. */
export type Because = Exclude<Reason, 'notAsked'>;
export const met = (because: Because): Met => ({ can: 'yes', because });
export type Some<T> = readonly [T, ...T[]];
/**
 * The ONE place that says “nothing asks for it there”. It is handed everything
 * that was looked at, and sees for itself whether one of them asks. Those that do
 * are answered by the caller, who never gets an empty list.
 */
export const whereAsked = <T, A>(
  looked: readonly T[],
  asks: (one: T) => boolean,
  answer: (some: Some<T>) => A,
): A | Met => {
  const [first, ...rest] = looked.filter(asks);
  return first === undefined
    ? { can: 'yes', because: 'notAsked' }
    : answer([first, ...rest]);
};
export const notKnown = (why: string): NotKnown => ({ can: 'open', why });

/** What whoever fills in a value by itself says of it. Only the first two are
 * followed; the third says in words where it comes from. */
export type Gives =
  | { readonly kind: 'stated'; readonly answers: StatedAnswer }
  /** A text that nobody can foretell, never empty. */
  | { readonly kind: 'number' }
  /** “is worked out from “Height””: never a reason for anything. */
  | { readonly kind: 'notFollowed'; readonly how: string };

/** Holds where every named choice has one of the named answers. */
export type AnswersWhen = Readonly<Record<string, readonly string[]>>;

/** What another value of the same act is, for a must that hangs on it. Numbers
 * are whole or with decimals, written out; a text is one of `oneOf`. */
export interface ValueCase {
  readonly value: string;
  readonly above?: string;
  readonly atLeast?: string;
  readonly atMost?: string;
  readonly below?: string;
  readonly oneOf?: readonly string[];
  readonly filled?: boolean;
}

// ------------------------------------- the four lines, inside and between

interface About {
  readonly value: string;
  /** Only with these answers to the act's own choices. */
  readonly when?: AnswersWhen;
}
/** The act cannot be done without it. */
export interface Needed extends About {
  /** The code of the refusal, as the engine gives it. */
  readonly refusal: string;
  /** Only while all of these hold: a reason is needed above 100. */
  readonly neededWhen?: readonly ValueCase[];
  /** What is given has to be within these; outside them the same refusal. */
  readonly atLeast?: string;
  readonly atMost?: string;
}
/** A box a person is shown in the act. */
export interface Box extends About {
  readonly must: boolean;
  /** It says that it has to be filled in while all of these hold. */
  readonly mustWhen?: readonly ValueCase[];
  /** What an empty one means, where it may stay empty. */
  readonly empty?: string;
  /** Who uses what is put in it, where nothing needs it: a behavior by its ID.
   * Words alone are no use: “none” is not what a box is for. */
  readonly usedBy?: string;
  /** The right that whoever sees or fills in the box has to hold. */
  readonly right?: string;
}
/** Worked out, not asked. */
export interface Fill extends About {
  readonly with: string;
  /** The values it is worked out from. */
  readonly from: readonly string[];
  /** It may find nothing (“the one place”, in a company with two). Always said:
   * a must that rests on such a filler alone is a hidden must. */
  readonly mayFail: boolean;
  /** There is a box too, and this is what an empty one means. */
  readonly whenEmpty?: true;
}
/** Taken from nobody: given all the same, it is refused by this code. */
export interface Refused extends About {
  readonly refusal: string;
}

/** A right the act takes: of whoever presses it, of whoever has to read its
 * record, or inside, of the engine behind it. One person holds them all. */
export interface ActRight {
  readonly permissionId: string;
  readonly to: 'press' | 'read' | 'inside';
  /** Any of these stands in for it: the mark that a tick of a role brings. A
   * person may hold the one by this role and the other by that. */
  readonly or?: readonly string[];
}
/** Rights that are asked together, each once. Asked twice, a tick stands in only
 * where it does both times, and who presses counts before who reads. */
export const together = (all: readonly ActRight[]): ActRight[] => {
  const found = new Map<string, ActRight>();
  for (const one of all) {
    if (!one.permissionId) continue;
    const known = found.get(one.permissionId);
    const or =
      known === undefined
        ? one.or
        : known.or?.filter((mark) => one.or?.includes(mark));
    found.set(one.permissionId, {
      permissionId: one.permissionId,
      to: known === undefined || one.to === 'press' ? one.to : known.to,
      ...(or?.length ? { or } : {}),
    });
  }
  return [...found.values()];
};

// ---------------------------------------------------------- between blocks

/** Where a value or a stage is looked for, seen from the act's own record. */
export type Where =
  | { readonly at: 'own' }
  /** The record this link of the own record leads to. */
  | { readonly at: 'linked'; readonly relationId: string }
  /** Every record whose link leads here; also lines, over their parent link. */
  | {
      readonly at: 'here';
      readonly relationId: string;
      /** Nothing links here: the need is met. Absent: it is not. */
      readonly none?: 'meets';
    };
export const OWN: Where = Object.freeze({ at: 'own' });

/** What can be asked for. A closed list: a new kind of block chooses from it. */
export type Want =
  /** A field or a link of the record is filled in. */
  | {
      readonly kind: 'filled';
      readonly value: string;
      /** False: it has to have a box, and may well be empty. */
      readonly asked?: false;
    }
  /** The record stands in one of these stages. */
  | {
      readonly kind: 'stage';
      readonly stateIds: readonly string[];
      /** Not of the record's own stages but of this row beside them. */
      readonly row?: string;
      /** One such record is enough; the others may stand where they like. */
      readonly one?: true;
      /** And one of these acts made it: one that somebody made by hand, or that
       * another press made, does not count. */
      readonly madeBy?: readonly string[];
    }
  /** A field holds one of these answers. */
  | {
      readonly kind: 'answer';
      readonly value: string;
      readonly values: readonly string[];
    }
  /** A row beside its stages reads so, by the names that whoever states the row
   * gives (`reads`): one of these sets, and all of it. A row that nobody states
   * is “not known”. */
  | {
      readonly kind: 'reads';
      readonly row: string;
      readonly any: readonly (readonly {
        readonly name: string;
        readonly is: boolean;
        readonly value: string | null;
      }[])[];
    }
  /** There is at least one such record. */
  | { readonly kind: 'some' }
  /** One of its lines, over this link of theirs, has all of these answers. */
  | {
      readonly kind: 'line';
      readonly relationId: string;
      /** At `here`: one of those records is enough. */
      readonly one?: true;
      /** None: any line will do. */
      readonly answers: readonly {
        readonly fieldId: string;
        readonly value: string;
      }[];
    }
  /** One of these values of the record can still be changed where it stands:
   * nothing else helps when two records, or two links, do not go together. */
  | {
      readonly kind: 'changed';
      readonly values: readonly string[];
      /** Or another one that says the same leaves these stages: it counts only
       * while it stands in one of them. */
      readonly others?: readonly string[];
    }
  /** What is given for this value is taken from nobody here. */
  | { readonly kind: 'refused'; readonly value: string }
  /** Whoever does it can keep to it, and is refused past it: a percent, a
   * number of lines. These are the values it is about. */
  | {
      readonly kind: 'limit';
      readonly values: readonly string[];
      /** They stay as they are there: whoever changes one is refused, and may
       * well change the others. */
      readonly stays?: true;
      /** What it takes, as a condition on the record it is asked of: it is held
       * against the checks at the save of that record, and where the two leave
       * nothing it is a fault. */
      readonly passes?: unknown;
      /** Only some values reach the step that needs these rights. If no
       * eligible person has them, whether the act can pass stays unknown.
       * One company setting may rule out that step altogether. */
      readonly mayNeed?: {
        readonly rights: readonly ActRight[];
        readonly unless: { readonly setting: string; readonly is: string };
        readonly why: string;
      };
    }
  /** Met already where the act itself is stated, and why. */
  | { readonly kind: 'met'; readonly because: Because }
  /** It is wrong in itself, whatever anybody does. */
  | { readonly kind: 'never'; readonly why: string }
  /** There is no such record that still counts. */
  | { readonly kind: 'none' }
  /** A condition on the record's own values holds (`config-condition.ts`). */
  | {
      readonly kind: 'holds';
      readonly predicate: unknown;
      readonly strict: boolean;
      /** The act is there only while it holds: it asks nobody for anything. */
      readonly there?: true;
    }
  /** One of these acts was done, whatever record it is pressed on: something
   * that stands open is settled. How much is left hangs on stored values. */
  | { readonly kind: 'settled'; readonly by: readonly string[] }
  /** The record itself was made by one of these buttons, and not by hand. */
  | { readonly kind: 'made'; readonly by: readonly string[] }
  /** Somebody else says yes: each step needs one of these. */
  | {
      readonly kind: 'yes';
      readonly permissionId: string;
      readonly steps: readonly Approver[];
      /** Whoever asks may say yes as well. */
      readonly alone: boolean;
      /** One person may give more than one of them. */
      readonly severalByOne?: true;
    }
  /** It cannot be decided from the design. Never shown as good. */
  | { readonly kind: 'open'; readonly why: string };
export type Approver = (
  | { readonly kind: 'anybody' }
  | { readonly kind: 'role'; readonly roleKey: string }
  | { readonly kind: 'owner' }
) & {
  /** Asked unless this plainly does not hold; absent: always. */
  readonly when?: unknown;
};

export interface Need {
  /** The kind of block that asks, and in its own words what for. */
  readonly block: string;
  readonly says: string;
  readonly where: Where;
  readonly want: Want;
  /** `warn`: a person may go on without it, so it never stops anything. */
  readonly otherwise: 'refuse' | 'warn';
  /** Asked only while the act's own record stands in one of these. */
  readonly whileIn?: readonly string[];
  /** Asked only when a program says so: it may, and it may not. */
  readonly sometimes?: true;
  /** A default reads its inputs only if at least one destination was left blank. */
  readonly whenAnyBlank?: readonly string[];
  /** Asked only with some answers of these settings of the company, which nobody
   * has told: what it lacks is “not known” then, and no fault. */
  readonly untold?: string;
  /** The code of the refusal, where it comes from inside an engine. */
  readonly refusal?: string;
  /** It holds that the own link names the very record that `theirs` of the one
   * over `over` names. */
  readonly same?: {
    readonly own: string;
    readonly over: string;
    readonly theirs: string;
  };
  /** What the owner can do about it, a whole sentence. */
  readonly cure: string;
}

/** Whose act it is. */
export type By =
  | {
      readonly kind: 'person';
      /** Every right it takes; none: nobody has to hold one. */
      readonly rights: readonly ActRight[];
      /** Roles this act is taken from, whatever else they hold. */
      readonly notRoles?: readonly string[];
      /** Roles that do it only on what they made themselves: they count where
       * they hold what making one takes. */
      readonly ownOnly?: {
        readonly roles: readonly string[];
        readonly makes: readonly string[];
      };
      /** It changes what every company shares. A role is held in one company, so
       * it gives nobody this act; the owner's seat does. */
      readonly shared?: true;
    }
  /** A step of the platform or of an engine; nobody presses it. Nobody asked
   * for it either: where it cannot happen that is no fault of its own, only of
   * what waits for it. */
  | { readonly kind: 'step'; readonly says: string };

export interface Act {
  readonly actId: string;
  readonly block: string;
  readonly label: string;
  /** The record type it is done on. */
  readonly entityId: string;
  readonly by: By;
  /** It makes the record it is about. */
  readonly makes?: true;
  /** The stages it can be done in; absent: in all of them. */
  readonly from?: readonly string[];
  readonly to?: string;
  /** Where it begins and leads to in rows that stand beside the stages: what is
   * booked or clocked in one role. `from` and `to` above stay those of the
   * record itself. */
  readonly beside?: readonly {
    readonly row: string;
    /** Absent: wherever that row stands. */
    readonly from?: readonly string[];
    /** Absent: it stays where it is. */
    readonly to?: string;
  }[];
  /** The platform offers it on every record, and nobody asked for it: that it
   * is not possible somewhere is said by `can` alone, and is no finding. */
  readonly unasked?: true;
  /** It takes this act back, so it is there only where that one was done. */
  readonly after?: string;
  /** Nobody presses it: something that runs by itself asks for this of the record
   * that started it (`Runs.needs`). */
  readonly runs?: true;
  /** What it does, or leaves out, without refusing anything: a hint, and no
   * need. Each a whole sentence. */
  readonly tells?: readonly { readonly says: string; readonly cure?: string }[];
  /** It ends the record's work without finishing it. */
  readonly cancels?: true;
  /** Something that runs by itself may do it, with nobody there. Absent: it
   * waits for a person who reads it and says yes. */
  readonly unattended?: true;
  readonly shows: readonly Box[];
  readonly fills: readonly Fill[];
  readonly refuses?: readonly Refused[];
  readonly needs: readonly Need[];
  /** Acts it does as well, on the record over this link or on its own. */
  readonly also?: readonly {
    readonly actId: string;
    readonly where: Where;
    /** The act goes on when that record's own rules refuse this one; a right that
     * is missing refuses it all the same. */
    readonly mayStay?: true;
    /** A program answers whether it is done: a yes it can never carry out is
     * an answer without a way on. Its name. */
    readonly ifSaid?: string;
    /** It takes a record that can be booked, or lets it go: it is not refused
     * for where that one stands. */
    readonly holds?: true;
    /** It only writes this value there, and which one where that is known. */
    readonly sets?: string;
    readonly to?: string | boolean;
    /** Or it is copied from this value of the own record, or is the day. */
    readonly copies?: string;
    readonly today?: true;
    /** It acts on what this act, done by an earlier step, has just made. */
    readonly madeBy?: string;
  }[];
  /** It makes records of these types too. */
  readonly alsoMakes?: readonly Makes[];
  readonly inside?: Inside;
}

/** A record an act makes without its form: whatever that form's save asks is
 * asked of what is put in here. */
export interface Makes {
  readonly entityId: string;
  /** It begins in this stage of its own, and not in its first one. */
  readonly stage?: string;
  /** Its value, and the value of the own record it is copied from. Absent: what
   * is put in stands in no declaration. */
  readonly copies?: readonly { readonly to: string; readonly from: string }[];
  /** What it puts in by itself, and the answer where that is known. */
  readonly gives?: readonly { readonly to: string; readonly answer?: string }[];
  /** One is made for each record that links here over this: a copy may come from
   * there too. */
  readonly each?: string;
  /** Only for those that stand in one of these, and its own link to that one. */
  readonly eachIn?: readonly string[];
  readonly eachBack?: string;
  /** Its own link to the record that was pressed. */
  readonly back?: string;
  /** Not again as long as the one it made is there. */
  readonly once?: true;
}

/** What an engine asks inside the act, tied to the record in front of it. The
 * whole contract stands here and not its choices alone: it is stated once, by
 * the engine, and used by every action behind which it runs. */
export interface Inside {
  readonly contract: ActContract;
  readonly answers: readonly {
    /** Absent: the same in every company. */
    readonly company?: string;
    readonly chosen: Readonly<Record<string, string>>;
  }[];
  /** Value of the act -> value of the record. Absent: the act asks itself. */
  readonly binds?: Readonly<Record<string, string>>;
}

export interface Stages {
  readonly entityId: string;
  /** A row of its own beside the stages of the record, by its name: one for each
   * role that books or clocks (CHECK-JOIN-1). Absent: those of the record. Its
   * stages have names (`stateId`) that no other row has. */
  readonly row?: string;
  /** What it is of, for people: “Lamp”. */
  readonly label?: string;
  readonly initial: string;
  readonly states: readonly {
    readonly stateId: string;
    readonly label: string;
    /** A generated record here frees the press that made it (raised_over). */
    readonly calledOff?: true;
    /** The owner said that the work ends here, well or not. */
    readonly end?: true;
    /** Of a row beside: what a condition of a button finds there, by the name it
     * asks for (`state`); null: nothing. */
    readonly reads?: Readonly<Record<string, string | null>>;
  }[];
}

/** The row that a clock on a record states beside its stages, for whoever looks
 * at the page: what a condition reads of “my” clock it finds there. */
export const CLOCK_ROW = 'timeClock';
/** What a condition of a button can ask of such a row: of a booking, by the names
 * that a page gives it, and of “my” clock. Whoever states a row says all of these
 * for each of its stages. */
export const STANDS_BY = [
  ...(['state', 'recorded', 'pauseState', 'lastPauseId'] as const),
  ...(['stopState', 'collectedState', 'momentId'] as const),
  ...(['stopEntry', 'collectedEntry'] as const),
] as const;
export const MINE_BY = [
  'myOpenEntryId',
  'myOpenRevision',
  'myOpenSince',
] as const;
/** It brings its record on, in its stages or in a row beside them: no edit. */
export const isMove = ({ to, beside }: Pick<Act, 'to' | 'beside'>): boolean =>
  to !== undefined || beside !== undefined;

/** Something that starts by itself, and what it can bring about. */
export interface Runs {
  readonly runId: string;
  readonly block: string;
  readonly label: string;
  readonly startedBy:
    | { readonly makes: string }
    | { readonly entersStage: string; readonly entityId: string }
    /** A day, a clock, a value; and the type of the record it is about then. */
    | { readonly other: string; readonly entityId?: string };
  /** Acts it does without a person in between. */
  readonly does: readonly string[];
  /** Acts it puts before a person. */
  readonly proposes: readonly string[];
  /** Its own code decides whether it does them. */
  readonly decides: boolean;
  /** What it states that it fills in, by the act: every time, or perhaps
   * (`workflow-ring.ts`). Absent: that stands in its own code alone. */
  readonly fills?: readonly {
    readonly act: string;
    readonly always: readonly string[];
    readonly perhaps: readonly string[];
  }[];
  /** What it needs of the record that starts it, wherever that stands then:
   * without it, it stops there. Asked like the needs of an act. */
  readonly needs?: readonly Need[];
}

/** What one kind of block says of one design. */
export interface Statement {
  readonly acts?: readonly Act[];
  readonly stages?: readonly Stages[];
  readonly runs?: readonly Runs[];
  /** Values that are no field and no link of the design. */
  readonly values?: readonly Value[];
  /** Rights of the platform that stand in no design; whoever holds `with` holds
   * them too. */
  readonly rights?: readonly {
    readonly permissionId: string;
    readonly with: string;
  }[];
  /** Needs a block puts on acts of others, by the act's ID. */
  readonly needs?: readonly { readonly actId: string; readonly need: Need }[];
  /** Fields it fills whenever a record of the type is saved. */
  readonly keeps?: readonly {
    readonly value: string;
    /** Never typed by a person, whatever box stands there. */
    readonly only?: true;
    /** What it may put there, as far as whoever fills it can say. */
    readonly gives: Gives;
    /** A company's own program fills it: its name. Taken off, the box is a
     * person's again. */
    readonly by?: string;
  }[];
  /** What it cannot say: becomes "not known", with these words. */
  readonly open?: readonly {
    readonly block: string;
    readonly subject: string;
    readonly why: string;
    /** The record type it is about. */
    readonly entityId?: string;
    /** Or these. With neither, every type its place in the design names is
     * “not known”, and when it names none, all of them are. */
    readonly entityIds?: readonly string[];
  }[];
}

/** How a kind of block is changed, or taken off a live design: by which changes
 * of Customize (and what those leave out), or why there is none. */
export type Way =
  | { readonly by: readonly string[]; readonly but?: string }
  | { readonly none: string };
/** What the kind itself says of itself, beside what it asks. */
export interface Nature {
  readonly money: boolean;
  readonly stock: boolean;
  /** It lets somebody do or see what they could not before. */
  readonly givesRight: boolean;
  readonly changed: Way;
  readonly takenOff: Way;
}
/** A kind that does not say counts as money, as stock and as a right. */
export const UNSAID: Nature = Object.freeze({
  money: true,
  stock: true,
  givesRight: true,
  changed: { none: 'It does not say.' },
  takenOff: { none: 'It does not say.' },
});

export interface ConfigBlock {
  /** Its own name, for the registry and the findings alone. */
  readonly block: string;
  /** Every key of a design it reads, all the way down (`config-keys.ts`). A
   * test holds this against what `states` really reads. */
  readonly reads: Keys;
  /** By the reason, the keys beside those that ask nobody for anything. It is a
   * claim: where nobody is sure, the key is left out, or stands in `open`. */
  readonly quiet?: Readonly<Record<string, Keys>>;
  /** What it cannot state yet, by its place, and why: every type that such a
   * part names is “not known”. */
  readonly open?: Keys;
  /** The types its open places are about, where those name none themselves. */
  readonly touches?: (design: unknown) => readonly string[];
  readonly nature?: Nature;
  readonly states: (design: unknown) => Statement;
}
const blocks = new Map<string, ConfigBlock>();
let tree: KeyNode | undefined;
/** A kind of block calls it once, beside its definition, when it loads. */
export function registerConfigBlock(one: ConfigBlock): ConfigBlock {
  if (blocks.has(one.block))
    throw new Error(`Block ${one.block} states itself twice`);
  if (![one.reads, one.quiet, one.open].some((all) => all && placed(all)))
    throw new Error(`Block ${one.block} is written nowhere`);
  blocks.set(one.block, one);
  tree = undefined;
  return one;
}
const placed = (all: object) => Object.keys(all).length > 0;
export const configBlocks = (): readonly ConfigBlock[] => [...blocks.values()];
/** Every key that is named, by whichever block. */
export const namedKeys = (): KeyNode => (tree ??= keyTree(configBlocks()));
export const natureOf = (one: ConfigBlock): Nature => one.nature ?? UNSAID;
/** A kind that shows, names or arranges, and asks nobody for anything: said by
 * somebody's decision, with the reason and every key it has. */
export const asksNothing = (
  place: string,
  because: string,
  keys: string,
  nature: Nature,
): ConfigBlock =>
  registerConfigBlock({
    block: place,
    reads: {},
    quiet: { [because]: { [place]: keys } },
    nature,
    states: () => ({}),
  });
/** A new kind that nobody stated yet passes with this one line beside it. */
export const notKnownYet = (
  place: string,
  because: string,
  more: Pick<ConfigBlock, 'nature' | 'touches'> = {},
): ConfigBlock =>
  registerConfigBlock({
    ...more,
    block: place,
    reads: {},
    open: { [place]: because },
    states: () => ({}),
  });
/** For a test that brings a block of its own. */
export const dropConfigBlock = (block: string): boolean => {
  tree = undefined;
  return blocks.delete(block);
};

/** Who works here: each person, by the roles they hold and in which companies. */
export interface Person {
  readonly name: string;
  /** The owner's seat holds every right, in every company. */
  readonly seat?: 'owner';
  readonly roles: readonly {
    readonly roleKey: string;
    readonly companies: readonly string[] | 'all';
    /** PEOPLE-1: what this version actually holds. Omit only when reasoning
     * about a role as designed. An empty list gives no right. */
    readonly permissionIds?: readonly string[];
  }[];
}
/** One company of the owner, as far as the check has to know it. */
export interface Company {
  readonly name: string;
  /** Its settings, by the name a choice gives (`BehaviorChoice.setting`). */
  readonly settings?: Readonly<Record<string, string>>;
  /** The set-up values that are filled in. Absent: nobody has said. */
  readonly setUp?: readonly string[];
}
