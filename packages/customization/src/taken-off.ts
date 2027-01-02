/**
 * UPGRADE-REPAIR-1: what a kind of change states about being without it. One
 * statement for every kind, beside what the kinds state already: in its
 * descriptor, or here for the kinds that have none. The type asks each of them,
 * so a new kind cannot leave it out.
 *
 * It is little on purpose. What goes, what comes back, and who may do more is
 * read off the two designs, with the change and without it (`design-loss.ts`);
 * what holds saved values is found by comparing them (`put-away.ts`). A kind
 * says only what no design tells.
 *
 * It knows nothing of upgrades. A change that ends on a LIVE design (CHANGE-1)
 * says beside it what stays for what happened with it (`ends`, `signed`).
 */
import { slotRevision } from './booking-slot.js';
import type { SingleCustomizationPatch } from './patch.js';
import { timeEntriesRevision } from './time-clock.js';
import { workLogRevision } from './work-log.js';

/** What a change can hold that is lost without it. */
export type Held = 'right' | 'check' | 'money' | 'stock';

/** A plain ending must still leave this exact field or pair of record types.
 * Only the stored declaration can name it, never the incoming request. */
export type KeptAtEnd =
  | {
      readonly table: 'derivedDecimals' | 'resolvedValues';
      readonly entity: string;
      readonly field: string;
    }
  | {
      readonly table: 'documentGenerations';
      readonly entity: string;
      readonly made: string;
      readonly link: string;
      readonly operation: string;
    };

export type TakenOff<P = SingleCustomizationPatch> =
  | {
      /** It is never left out as if it had never been made, and why, in plain
       * words. It says nothing about ending it later on a live design. */
      readonly cannot: string;
    }
  | {
      /** What it holds, worked out from the change where not every form of it
       * holds the same; `nothing` only where nobody may do more, and nothing is
       * checked, billed or booked less. Each option of a kind that says nothing
       * is placed in `taken-off-options.test.ts`. */
      readonly holds:
        | 'nothing'
        | readonly Held[]
        | ((patch: P) => 'nothing' | readonly Held[]);
      /** The fields it fills in by itself, by their IDs. */
      readonly fills?: (patch: P) => readonly string[];
      /** What of it stays, where records can stand at what it made: the same
       * change with less in it, made in its place; null: nothing of it. */
      readonly stays?: (patch: P) => P | null;
      /** CHANGE-1: what ends it from today on a live design, where what happened
       * needs something of it: the change that leaves that behind, read off the
       * live design; null: this form needs nothing. One that holds money or
       * stock and does not say is not ended. */
      readonly ends?: (
        patch: P,
        design: Readonly<Record<string, unknown>>,
      ) => SingleCustomizationPatch | null;
      /** A previously saved value or a draft stands on its own without
       * this rule. No replacement, automatic removal or undo is implied. */
      readonly keepsAtEnd?: (patch: P) => KeptAtEnd | null;
      /** CHANGE-1: this form is a place where somebody signs. */
      readonly signed?: (patch: P) => boolean;
      /** It holds a digest of its own choices: made again after somebody chose
       * others. */
      readonly seal?: (patch: P) => P;
    };

type Kind = SingleCustomizationPatch['kind'];
type Of<K extends Kind> = Extract<SingleCustomizationPatch, { kind: K }>;

const nothing = Object.freeze({ holds: 'nothing' as const });
const holds = (...held: readonly Held[]) => Object.freeze({ holds: held });

/** What this very change holds. */
export function heldBy(
  stated: TakenOff,
  patch: SingleCustomizationPatch,
): readonly Held[] {
  if ('cannot' in stated) return [];
  const held =
    typeof stated.holds === 'function' ? stated.holds(patch) : stated.holds;
  return held === 'nothing' ? [] : held;
}

/** What a rule on an action holds beside the check that it is. */
const GUARDS: Readonly<
  Record<Of<'guardMove'>['requires']['kind'], readonly Held[]>
> = Object.freeze({
  creditLimit: ['money'],
  billsPaid: ['money'],
  // To what books the money, and no second bill that says the same.
  bankMatched: ['money'],
  noOther: ['money'],
  partsBilled: ['money', 'stock'],
  notBooked: ['stock'],
  partsTaken: ['stock'],
  partsBack: ['stock'],
  // The check, and nothing beside it.
  linkedIn: [],
  linkedHereIn: [],
  linkedActive: [],
  linkedHas: [],
  linksAgree: [],
  linesIn: [],
  hasLine: [],
  countedInFull: [],
  clocksStopped: [],
  textGiven: [],
  numberGiven: [],
  filesGiven: [],
  signed: [],
  wordsAgreed: [],
  planHolds: [],
  unchangedFor: [],
  whenThen: [],
});

/** The kinds without a descriptor. */
const STATED = Object.freeze({
  addField: nothing,
  addDateTimeField: nothing,
  addAddressField: nothing,
  addChoice: nothing,
  addLink: nothing,
  addLineTable: nothing,
  addRecordType: nothing,
  // A paper that has to be there.
  addUploadCategory: {
    holds: ({ required }) => (required ? ['check'] : 'nothing'),
  },
  addDocumentField: {
    holds: ['check'],
    signed: ({ type }) => type === 'signature',
  },
  amendSignatureConsent: {
    cannot:
      'Words that people sign never go back to older ones. Change them to fit instead.',
  },
  retireSignatureSlot: {
    cannot:
      'A place to sign that was closed is not opened again by an answer. Change it to fit instead.',
  },
  addDocumentTemplateRevision: holds('check'),
  retireDocumentTemplate: holds('check'),
  declareCustomerLink: { holds: ['right'] },
  arrangeLayout: nothing,
  // The form that asks whether a record of that name is there already.
  addLayoutRevision: {
    holds: ({ edits }) =>
      edits.some((edit) => edit.kind === 'sameName' && edit.asked)
        ? ['check']
        : 'nothing',
  },
  // Each record stands in one file, and only who may post or change makes it.
  saveListView: {
    holds: ({ fileOnce }) =>
      fileOnce ? ['right', 'check', 'money'] : 'nothing',
  },
  addPopupActionRevision: nothing,
  addPresentationRevision: nothing,
  addMapPlacement: nothing,
  addMapViewRevision: nothing,
  // A later one can keep a field from being copied, or from an audience.
  addRecordTemplateBindingRevision: {
    holds: ({ predecessor }) => (predecessor ? ['right', 'check'] : 'nothing'),
  },
  addReportRevision: nothing,
  addMeasureRevision: nothing,
  addMetricCard: nothing,
  addCalculatedDisplayField: nothing,
  // Who may write, correct and withdraw, and what has to be there.
  addWorkLog: {
    holds: ['right', 'check'],
    seal: (patch) => ({
      ...patch,
      revision: workLogRevision(patch.blockId, patch.choices),
    }),
  },
  addDerivedValue: {
    holds: ['money'],
    // ADR-0094. Only the express promise to keep saved values on an
    // existing field works in both directions. Never a price or a total.
    keepsAtEnd: ({ entity, value }) =>
      value.kind === 'derived' &&
      value.savedRecords === 'keep' &&
      !value.pricing
        ? { table: 'derivedDecimals', entity, field: value.fieldId }
        : null,
  },
  addValidation: holds('check'),
  guardMove: {
    holds: ({ requires }) => ['check', ...GUARDS[requires.kind]],
  },
  narrowPermission: holds('right'),
  unNarrowPermission: holds('right'),
  saveStaffRole: holds('right'),
  declareLifecycle: {
    holds: ({ receiveStock, sendStockBack }) =>
      receiveStock || sendStockBack ? ['check', 'stock'] : ['check'],
  },
  extendLifecycle: {
    holds: ({ stock }) => (stock ? ['check', 'stock'] : ['check']),
    // A record that stands at a stage of its own has its way on from there;
    // the steps that lead into it go.
    stays: ({ kind, entity, states, transitions }) =>
      states.length
        ? {
            kind,
            entity,
            states,
            transitions: transitions.filter(({ from }) =>
              states.some(({ label }) => label === from),
            ),
          }
        : null,
  },
  requireApproval: { holds: ['right', 'check'] },
  addLinkedStep: holds('check', 'stock', 'money'),
  saveWorkflow: { holds: ['check'] },
  // A value that it fills in stays as it was last worked out, and can be booked.
  saveLogicBlock: {
    holds: ({ block }) =>
      (block.uses ?? []).some(({ sets }) => sets.length)
        ? ['check', 'money']
        : ['check'],
    fills: ({ block }) =>
      (block.uses ?? []).flatMap(({ sets }) =>
        sets.map(({ fieldId }) => fieldId),
      ),
  } satisfies TakenOff<Of<'saveLogicBlock'>>,
  removeCompanyRule: holds('check'),
  addTimeEntries: {
    holds: ['right', 'money'],
    seal: (patch) => ({
      ...patch,
      revision: timeEntriesRevision(patch.blockId, patch.choices),
    }),
  },
  setTimeClockRules: holds('check', 'money'),
  addRatePlanVersion: holds('money'),
  bindRatePlan: holds('money'),
  declareDocumentGeneration: {
    holds: ['money', 'stock'],
    // An ordinary button copying a header to another company-owned
    // record. Taking, billing, collections and shared lines remain closed.
    keepsAtEnd: ({ source, target, ids }) =>
      target.kind === 'create' &&
      ids?.operationId &&
      target.backLink &&
      /:entity[.]custom_/u.test(target.entity) &&
      !target.lines &&
      !target.moreLines &&
      !target.ownLine &&
      !target.perLine &&
      !target.perLinked &&
      !target.mark &&
      !target.stamp
        ? {
            table: 'documentGenerations',
            entity: source,
            made: target.entity,
            link: target.backLink,
            operation: ids.operationId,
          }
        : null,
  },
  declareDocumentTax: holds('money', 'check'),
  declareDocumentMatch: holds('money', 'check'),
  declareJournalCostObject: holds('money', 'check'),
  declareOpenItem: holds('money'),
  declareOpenItemApplication: holds('money'),
  declareOpenItemPosting: holds('money'),
  addPostingRule: {
    holds: ['money'],
    // What it posted keeps its record as it was, until its reverse step.
    ends: ({ entity }) => ({
      kind: 'endPostingRule',
      schemaVersion: 'v6',
      entity,
    }),
  },
  endPostingRule: holds('money'),
  declareLineStock: {
    cannot:
      'Stock may have moved by it, and what moved is put right with the same lines. Change it to fit instead.',
  },
  declareLineFill: holds('stock'),
  declareStructure: holds('stock'),
  declareItemFlow: holds('stock'),
  declareBookableResource: holds('check'),
  declareResourceBlock: holds('check'),
  declareResourceEligibility: holds('check'),
  declareBookingClass: { holds: ['check', 'stock'] },
  declareBookingSlot: {
    holds: ['check', 'stock'],
    seal: (patch) => ({
      ...patch,
      slotRevision: slotRevision(patch.slotId, patch.choices),
    }),
  },
  addBookingSlotTasks: { holds: ['check', 'stock'] },
  limitBookingStates: holds('check'),
} satisfies Partial<{ readonly [K in Kind]: TakenOff<Of<K>> }>);
export type StatedKind = keyof typeof STATED;

export const statedTakenOff = (kind: string): TakenOff | undefined =>
  Object.hasOwn(STATED, kind)
    ? (STATED as unknown as Record<string, TakenOff>)[kind]
    : undefined;
