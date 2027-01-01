import type { z } from 'zod';
import type { SingleCustomizationPatch } from '../patch.js';
import type {
  CustomizationRefusalCode,
  Json,
  Outcome,
} from '../apply/shared.js';
import type { declareCorrectedTimeCredit } from '../apply/document-generation.js';
import type { BoardApplyProblem, BoardCheck } from '../board-revision.js';
import type { CustomizationTargets } from '../targets.js';
import type { TakenOff } from '../taken-off.js';
import type { FormerCosts } from '../../../canonical-model/src/outside-costs.js';
import type { EngineCatalogue } from '../../../canonical-model/src/engine-sources.js';
import type { StepEngineKind } from '../../../canonical-model/src/step-catalog.js';

/**
 * CHANGE-KIND-SCAFFOLD-1: one declarative descriptor per Customize change
 * kind. The per-kind boilerplate that every new kind used to hand-write in
 * eight registries (the drafter registration, the authoring rule, the
 * repairable refusal allowlist, the upgrade admission, the builder target
 * offer, the apply dispatch, the board-revision supersession, the replay
 * refusal and the review label) is DERIVED from the descriptor by the
 * helpers below. A descriptor adds no authority: the persisted member schema
 * in `patch.ts` stays the type authority, and every patch still passes the
 * same parse, apply, compile, review and release path.
 */
export type ChangeKindName = SingleCustomizationPatch['kind'];
export type PatchOf<K extends ChangeKindName> = Extract<
  SingleCustomizationPatch,
  { kind: K }
>;

export interface ChangeKindApplyContext {
  readonly previous: readonly SingleCustomizationPatch[];
  readonly board: {
    check: BoardCheck;
    problem?: BoardApplyProblem | undefined;
  };
  /** Replay a superseded or retired declaration by identity only. */
  readonly identityOnly: boolean;
  /** The members of the same change set applied before this one. */
  readonly changeSetBefore: readonly SingleCustomizationPatch[];
  /** "Add a field", for a kind that brings a field of its own. Handed over by
   * apply.ts: a kind that imported it would load patch.ts, which loads it. */
  readonly addField: (
    authored: Json,
    patch: PatchOf<'addField'>,
    previous: readonly SingleCustomizationPatch[],
  ) => Outcome | null;
  /** PRICE-LIST-ANY-1: whole changes a kind brings with it (a record type it
   * needs), one after the other. Handed over for the same reason. */
  readonly make: (
    authored: Json,
    patches: readonly SingleCustomizationPatch[],
  ) => Outcome | null;
  /** CLOCK-FIX-1: the button writer of `apply/document-generation.ts`. Handed
   * in, because that module needs every kind loaded before it. */
  readonly correctedTimeCredit?: typeof declareCorrectedTimeCredit;
}

/** BUTTON-ACTS-1: acts whose buttons a change brings to a record type. */
export interface BroughtActs {
  readonly entityId: string;
  readonly acts: readonly {
    readonly action: StepEngineKind;
    /** Else the act's own name. */
    readonly label?: string;
    /** It stands on every page: once, wherever a company keeps it. */
    readonly everyPage?: true;
  }[];
}

/** What the drafter hands a kind when it converts a drafted member. */
export interface ChangeKindDraftConversion {
  readonly input: unknown;
  readonly req: Record<string, unknown>;
  /** Targets on the live release. */
  readonly base: CustomizationTargets;
  /** Targets after the change-set members before this one. */
  readonly local: () => CustomizationTargets;
  /** The catalog after the members before this one, when the caller has it. */
  readonly definitionAfter?:
    | ((prior: readonly unknown[]) => Readonly<Record<string, unknown>> | null)
    | undefined;
  readonly prior: readonly unknown[];
}

/** ARRANGE-MENU-1: things that stand in groups with names, in an order a person
 * gives them, or in none. The form hands on `top`, `groups` and `noLink`. */
export interface PlacesOffer {
  readonly things: readonly {
    readonly value: string;
    readonly label: string;
    readonly note?: string;
    /** Why it cannot be left out. */
    readonly stays?: string;
  }[];
  readonly now: PlacesNow;
  readonly suggested?: PlacesNow;
  /** What stands above all of it and is not arranged. */
  readonly head?: string;
  readonly icons: readonly string[];
  readonly mostGroups: number;
  readonly longestName: number;
  /** Whether there is an arrangement to take off (`asItComes`). */
  readonly canGoBack: boolean;
}
export interface PlacesNow {
  readonly top: readonly string[];
  readonly groups: readonly {
    readonly groupId?: string;
    readonly label: string;
    readonly icon?: string;
    readonly entries: readonly string[];
  }[];
  readonly noLink: readonly string[];
}

/** One field of a declarative builder form (see `builder.fields`). */
export interface ChangeKindBuilderField {
  /** The drafter input key the field fills. */
  readonly name: string;
  readonly label: string;
  /** `ordered`: so many choices, one under the other, kept in that order.
   * `texts`: so many text boxes; one that is empty keeps its place.
   * `groups`: so many times the same few boxes (`of`), one thing each;
   * one that is empty keeps its place, as null.
   * `places`: listed things in named groups, in order (`places`, below). */
  readonly control:
    | 'text'
    | 'textarea'
    | 'select'
    | 'checkboxes'
    | 'ordered'
    | 'texts'
    | 'groups'
    | 'places'
    | 'colour';
  /** Asked, and handed on, only while another choice has this value. */
  readonly when?: { readonly field: string; readonly value: string };
  /** For colour: what the box shows first. */
  readonly value?: (offer: unknown) => string;
  readonly required?: boolean;
  readonly maxLength?: number;
  /** For select and checkboxes: the listed choices of one target offer. */
  readonly options?: (
    offer: unknown,
  ) => readonly { readonly value: string; readonly label: string }[];
  /** For ordered, texts and groups: how many places; for `places`: what stands
   * where. */
  readonly places?: number | ((offer: unknown) => PlacesOffer);
  /** For ordered: no more places than there are choices, up to `places`. */
  readonly asMany?: true;
  /** For ordered, texts and checkboxes: what stands in them, or is ticked, now. */
  readonly chosen?: (offer: unknown) => readonly string[];
  /** For groups: the boxes of each. A group counts once its first box says
   * something; `number` is handed on as one. */
  readonly of?: readonly {
    readonly name: string;
    readonly label: string;
    readonly control: 'text' | 'select' | 'number';
    readonly maxLength?: number;
    readonly options?: ChangeKindBuilderField['options'];
    /** What a box holds that nobody filled in yet. */
    readonly starts?: string;
  }[];
  /** For groups: what stands in them now. */
  readonly groups?: (
    offer: unknown,
  ) => readonly Readonly<Record<string, string>>[];
  /** For the others: what stands there now. */
  readonly now?: (offer: unknown) => string;
  /** False: this offer does not ask it. */
  readonly shown?: (offer: unknown) => boolean;
}

/** What the releases a company had live before say of its design: the design
 * alone does not know it. Left out where nobody walked them. */
export interface DesignPast {
  /** OUTSIDE-1: the fields that once held what an item costs, and by what. */
  readonly costs?: FormerCosts;
}

/** A target key and the offers of exactly that key's type. */
export type ChangeKindTargets = {
  readonly [P in keyof CustomizationTargets]-?: {
    readonly key: P;
    readonly offers: (
      definition: Readonly<Record<string, unknown>>,
      past: DesignPast | undefined,
      /** What the engines declare for this design, worked out once for all. */
      catalogue: EngineCatalogue,
    ) => NonNullable<CustomizationTargets[P]>;
  };
}[keyof CustomizationTargets];

export interface ChangeKindDescriptor<
  K extends ChangeKindName = ChangeKindName,
  C extends CustomizationRefusalCode = CustomizationRefusalCode,
> {
  readonly kind: K;
  /** Admitted by upgrade replay (UPGRADE_PATCH_KINDS). */
  readonly upgrade: boolean;
  /** What a design is without it, as far as no design tells (`taken-off.ts`). */
  readonly takenOff: TakenOff<PatchOf<K>>;
  /**
   * A surface revision checked like a Board: by identity when superseded in
   * the chain, structurally on a different base, else in full.
   */
  readonly boardRevision?: boolean;
  /**
   * Upgrade replay: the refusal's plain sentence ends with the blocking ID;
   * `expected` is the revision the replay expected to land.
   */
  readonly replayBlockingId?: {
    readonly expected: (patch: PatchOf<K>) => unknown;
  };
  /**
   * Upgrade replay: the record type a refused member names; a retired one
   * is a RETIRED_TARGET, a live one an INCOMPATIBLE_TYPE.
   */
  readonly replayEntity?: (patch: PatchOf<K>) => string;
  /**
   * BUTTON-ACTS-1: the acts of an engine it turns on, and the record type they
   * stand on, in the design it leads to; several where they stand on several. Their buttons are written into the
   * change while it is drafted (`buttons`), and only copied ever after.
   */
  readonly brings?: (
    patch: PatchOf<K>,
    design: Json,
  ) => BroughtActs | readonly BroughtActs[] | null;
  /** BOOKS-PARTS-1: what it does to the design before it, written into the
   * change while it is drafted and only copied ever after. */
  readonly writes?: (patch: PatchOf<K>, before: Json) => PatchOf<K>;
  readonly refusal: {
    readonly code: C;
    /** May the AI drafter repair a draft refused under this code? */
    readonly repairable: boolean;
    /** The rules stated to the drafter (AUTHORING_RULES). */
    readonly rules: readonly string[];
  };
  /** The builder's listed choices for this kind (customizationTargets). */
  readonly targets?: ChangeKindTargets;
  readonly apply: (
    authored: Json,
    patch: PatchOf<K>,
    context: ChangeKindApplyContext,
  ) => Outcome | null;
  /** ARRANGE-MENU-1: what is asked of the change while it is drafted, on the
   * design it stands on, and never again of a recorded one: neither on the way
   * to a newer version of ours nor beside a later change. */
  readonly askedOnce?: (authored: Json, patch: PatchOf<K>) => Outcome | null;
  /** The AI drafter's registration: the same input the builder submits. */
  readonly drafter: {
    readonly input: z.ZodType;
    readonly guidance: string;
    readonly hidden?: readonly string[];
    /** Drafted as a choice of listed IDs (DRAFTER_SELECTION_SCHEMAS). */
    readonly selection?: boolean;
    /** Example drafter inputs, exercised by the descriptor parity test. */
    readonly examples?: readonly unknown[];
    /** Choice-shaped kinds: the drafted member as its patch member(s). */
    readonly toMembers?: (conversion: ChangeKindDraftConversion) => unknown[];
  };
  readonly builder: {
    /** The review list's line for a drafted or active patch of this kind. */
    readonly reviewLabel: (label: string) => string;
    /**
     * A declarative form a new kind starts with (renderChangeKindForm). A
     * kind with a bespoke form in the Customize screen leaves this out.
     */
    readonly fields?: readonly ChangeKindBuilderField[];
    /** With `fields`: the drafter input naming the offer the form is on. */
    readonly offerInput?: (offer: unknown) => Record<string, unknown>;
    /** With `fields`: the offer's name in the form's heading and choice. */
    readonly offerLabel?: (offer: unknown) => string;
    /** With `fields`: where what stands now can be looked at, if it stands. */
    readonly seeHref?: (offer: unknown) => string | undefined;
    /** With `fields`: what to read before the choices of this offer, or null. */
    readonly offerNote?: (offer: unknown) => string | null;
    /** With `fields`: the Customize page links to the form of each offer. */
    readonly listed?: true;
    /** With `listed`: offers there is something to say of; else all. */
    readonly offered?: (offer: unknown) => boolean;
    /** With `fields`: what is drafted needs more than the offers hold; the form
     * hands the live design on (`definitionAfter`), as the drafter does. */
    readonly fromDesign?: true;
  };
}

/** Identity with a checked type, so a descriptor literal keeps its kind. */
export function defineChangeKind<
  K extends ChangeKindName,
  C extends CustomizationRefusalCode,
>(descriptor: ChangeKindDescriptor<K, C>): ChangeKindDescriptor<K, C> {
  return Object.freeze(descriptor);
}

/**
 * CHANGE-KIND-SCAFFOLD-1 fix: the apply stub `scripts/new-change-kind.mjs`
 * writes accepts a member and changes nothing. The scaffold wraps it here so
 * the descriptor gate (`unfinishedChangeKind`, run over every CHANGE_KINDS
 * entry by change-kind-descriptors.test.ts) stays red until a person writes
 * the real apply and removes the wrapper: an unfinished kind cannot merge.
 */
const UNFINISHED_APPLIES = new WeakSet<object>();
/** The scaffold's placeholder word, spelled so this file does not carry it. */
const TO_DO = /\bTO(?:DO)\b/u;
export function unfinishedApply<F extends (...args: never[]) => unknown>(
  apply: F,
): F {
  UNFINISHED_APPLIES.add(apply);
  return apply;
}

/**
 * Why a descriptor is not finished: an apply still wrapped by
 * `unfinishedApply`, or a to-do marker (the scaffold's placeholder text) in
 * what reaches the AI drafter's prompt
 * (its guidance, its authoring rules, its hidden keys or examples) or the
 * review line. Empty when the kind is finished.
 */
export function unfinishedChangeKind(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  descriptor: ChangeKindDescriptor<any>,
): string[] {
  const reasons: string[] = [];
  if (UNFINISHED_APPLIES.has(descriptor.apply))
    reasons.push('apply is the scaffolded stub that changes nothing');
  const texts: [string, string][] = [
    ['drafter guidance', descriptor.drafter.guidance],
    ...descriptor.refusal.rules.map(
      (rule, at) => [`authoring rule ${at + 1}`, rule] as [string, string],
    ),
    ['drafter hidden keys', JSON.stringify(descriptor.drafter.hidden ?? [])],
    ['drafter examples', JSON.stringify(descriptor.drafter.examples ?? [])],
    ['review label', descriptor.builder.reviewLabel('')],
  ];
  for (const [where, text] of texts)
    if (TO_DO.test(text)) reasons.push(`${where} contains a to-do marker`);
  return reasons;
}

/** Any descriptor, whatever its kind (the helpers read, never apply, it). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyChangeKindDescriptor = ChangeKindDescriptor<any>;
type AnyDescriptor = AnyChangeKindDescriptor;
type Kinds<D extends readonly AnyDescriptor[]> = D[number]['kind'];
type Codes<D extends readonly AnyDescriptor[]> = D[number]['refusal']['code'];

/**
 * `first` in the registry's historical order, then every other descriptor in
 * `all` in registry order: a migrated kind keeps its place in an
 * order-sensitive registry (a drafter prompt, the rules text) and a new kind
 * lands after the migrated ones without editing that registry.
 */
export function inRegistryOrder<D extends AnyDescriptor>(
  all: readonly D[],
  first: readonly D[],
): readonly D[] {
  return [...first, ...all.filter((d) => !first.includes(d))];
}

export function changeKindNames<D extends readonly AnyDescriptor[]>(
  descriptors: D,
): readonly Kinds<D>[] {
  return descriptors.map((d) => d.kind as Kinds<D>);
}

export function upgradeKindNames<D extends readonly AnyDescriptor[]>(
  descriptors: D,
): readonly Kinds<D>[] {
  return descriptors.filter((d) => d.upgrade).map((d) => d.kind as Kinds<D>);
}

/** DRAFTER_KINDS entries: the drafter input, guidance and hidden keys. */
export function drafterKindEntries<D extends readonly AnyDescriptor[]>(
  descriptors: D,
): Record<
  Kinds<D>,
  {
    readonly input: z.ZodType;
    readonly guidance: string;
    readonly hidden?: readonly string[];
  }
> {
  return Object.fromEntries(
    descriptors.map((d) => [
      d.kind,
      {
        input: d.drafter.input,
        guidance: d.drafter.guidance,
        ...(d.drafter.hidden ? { hidden: d.drafter.hidden } : {}),
      },
    ]),
  ) as never;
}

/** DRAFTER_SELECTION_SCHEMAS entries of the choice-shaped kinds. */
export function drafterSelectionEntries<D extends readonly AnyDescriptor[]>(
  descriptors: D,
): Record<Kinds<D>, z.ZodType> {
  return Object.fromEntries(
    descriptors
      .filter((d) => d.drafter.selection)
      .map((d) => [d.kind, d.drafter.input]),
  ) as never;
}

/** AUTHORING_RULES entries, keyed by each kind's refusal code. */
export function authoringRuleEntries<D extends readonly AnyDescriptor[]>(
  descriptors: D,
): Record<Codes<D>, readonly string[]> {
  return Object.fromEntries(
    descriptors.map((d) => [d.refusal.code, d.refusal.rules]),
  ) as Record<Codes<D>, readonly string[]>;
}

/** The refusal codes the AI drafter may repair (REPAIRABLE_REFUSAL_CODES). */
export function repairableRefusalCodes<D extends readonly AnyDescriptor[]>(
  descriptors: D,
): readonly Codes<D>[] {
  return descriptors
    .filter((d) => d.refusal.repairable)
    .map((d) => d.refusal.code as Codes<D>);
}

/** The builder offers of each kind with targets (customizationTargets). */
export function changeKindTargets(
  descriptors: readonly AnyDescriptor[],
  definition: Readonly<Record<string, unknown>>,
  past: DesignPast | undefined,
  catalogue: EngineCatalogue,
): Partial<CustomizationTargets> {
  return Object.fromEntries(
    descriptors.flatMap((d) =>
      d.targets
        ? [[d.targets.key, d.targets.offers(definition, past, catalogue)]]
        : [],
    ),
  ) as Partial<CustomizationTargets>;
}
