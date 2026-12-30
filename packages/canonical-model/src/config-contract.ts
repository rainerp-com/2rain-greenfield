/**
 * CONFIG-1 (proof, reachable from tests alone): what a block states so that a
 * whole configuration can be checked. The words are those of BEHAVE-1: an act
 * NEEDS, SHOWS, FILLS and may REFUSE. Between blocks four more things have to
 * be said: whose right an act takes, in which stages it can be done, which
 * stage it leads to, and what of the record it settles.
 *
 * Statements are data. The walk (`config-check.ts`) reads nothing else, so it
 * knows no block, record type, trade or field by name.
 */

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
      readonly id: string;
      /** False: it has to have a box, and may well be empty. */
      readonly asked?: false;
    }
  /** The record stands in one of these stages. */
  | { readonly kind: 'stage'; readonly stateIds: readonly string[] }
  /** A field holds one of these answers. */
  | {
      readonly kind: 'answer';
      readonly id: string;
      readonly values: readonly string[];
    }
  /** There is at least one such record. */
  | { readonly kind: 'some' }
  /** Somebody holds this right. */
  | { readonly kind: 'right'; readonly permissionId: string }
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
  /** Somebody else says yes: each step needs one of these. */
  | {
      readonly kind: 'yes';
      readonly permissionId: string;
      readonly steps: readonly Approver[];
      /** Whoever asks may say yes as well. */
      readonly alone: boolean;
    }
  /** It cannot be decided from the design. Never shown as good. */
  | { readonly kind: 'open'; readonly why: string };
export type Approver =
  | { readonly kind: 'anybody' }
  | { readonly kind: 'role'; readonly roleKey: string }
  | { readonly kind: 'owner' };

export interface Need {
  /** The kind of block that asks, and in its own words what for. */
  readonly block: string;
  readonly says: string;
  readonly where: Where;
  readonly want: Want;
  /** `warn`: a person may go on without it, so it never stops anything. */
  readonly otherwise: 'refuse' | 'warn';
  /** What the owner can do about it, a whole sentence. */
  readonly cure: string;
}

/** Whose act it is. */
export type By =
  | {
      readonly kind: 'person';
      /** Every right the press takes; none: nobody has to hold one. */
      readonly permissionIds: readonly string[];
      /** Roles this act is taken from, whatever else they hold. */
      readonly notRoles?: readonly string[];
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
  /** The platform offers it on every record, and nobody asked for it: that it
   * is not possible somewhere is said by `can` alone, and is no finding. */
  readonly unasked?: true;
  /** It takes this act back, so it is there only where that one was done. */
  readonly after?: string;
  /** It ends the record's work without finishing it. */
  readonly cancels?: true;
  /** The boxes the person is shown in this act. */
  readonly shows: readonly { readonly id: string; readonly marked: boolean }[];
  /** What it fills in without a person. */
  readonly fills: readonly string[];
  readonly needs: readonly Need[];
  /** Acts it does as well, on the record over this link or on its own. */
  readonly also?: readonly {
    readonly actId: string;
    readonly where: Where;
    /** The act goes on when this one is refused. */
    readonly mayStay?: true;
    /** A program answers whether it is done: a yes it can never carry out is
     * an answer without a way on. Its name. */
    readonly ifSaid?: string;
  }[];
  /** It makes records of these types too. */
  readonly alsoMakes?: readonly string[];
}

export interface Stages {
  readonly entityId: string;
  readonly initial: string;
  readonly states: readonly {
    readonly stateId: string;
    readonly label: string;
    /** The owner said that the work ends here, well or not. */
    readonly end?: true;
  }[];
}

/** Something that starts by itself, and what it can bring about. */
export interface Runs {
  readonly runId: string;
  readonly block: string;
  readonly label: string;
  readonly startedBy:
    | { readonly makes: string }
    | { readonly entersStage: string; readonly entityId: string }
    | { readonly other: string };
  /** Acts it does without a person in between. */
  readonly does: readonly string[];
  /** Acts it puts before a person. */
  readonly proposes: readonly string[];
  /** Its own code decides whether it does them. */
  readonly decides: boolean;
}

/** What one kind of block says of one design. */
export interface Statement {
  readonly acts?: readonly Act[];
  readonly stages?: readonly Stages[];
  readonly runs?: readonly Runs[];
  /** Needs a block puts on acts of others, by the act's ID. */
  readonly needs?: readonly { readonly actId: string; readonly need: Need }[];
  /** Fields it fills whenever a record of the type is saved. */
  readonly keeps?: readonly {
    readonly entityId: string;
    readonly id: string;
    /** Never typed by a person, whatever box stands there. */
    readonly only?: true;
    /** All it may put there, where whoever fills it states that. */
    readonly answers?: readonly string[];
    /** Whose answers they are, by its name. */
    readonly by?: string;
  }[];
  /** What it cannot say: becomes "not known", with these words. */
  readonly open?: readonly {
    readonly block: string;
    readonly subject: string;
    readonly why: string;
    /** The record type it is about; absent: the whole design. */
    readonly entityId?: string;
  }[];
}

export interface ConfigBlock {
  /** Its own name, for the registry and the findings alone. */
  readonly block: string;
  /** Where in a design it is written: `section` or `section.key`. */
  readonly reads: readonly string[];
  readonly states: (design: unknown) => Statement;
}
const blocks = new Map<string, ConfigBlock>();
/** A kind of block calls it once, beside its definition, when it loads. */
export function registerConfigBlock(one: ConfigBlock): ConfigBlock {
  if (blocks.has(one.block))
    throw new Error(`Block ${one.block} states itself twice`);
  if (!one.reads.length)
    throw new Error(`Block ${one.block} is written nowhere`);
  blocks.set(one.block, one);
  return one;
}
export const configBlocks = (): readonly ConfigBlock[] => [...blocks.values()];
/** For a test that brings a block of its own. */
export const dropConfigBlock = (block: string): boolean => blocks.delete(block);

/** Who works in the company: each person, by the roles they hold. */
export interface Person {
  readonly name: string;
  readonly roleKeys: readonly string[];
  /** The owner's seat holds every right. */
  readonly owner?: true;
}
