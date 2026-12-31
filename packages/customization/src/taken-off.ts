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
 * It knows nothing of upgrades. Left open for a change taken off a LIVE design,
 * and filled in by nobody yet: by which later change that is done; what happens
 * to old records when a change asks more; what comes back when it is added again.
 */
import { slotRevision } from './booking-slot.js';
import type { SingleCustomizationPatch } from './patch.js';
import { timeEntriesRevision } from './time-clock.js';
import { workLogRevision } from './work-log.js';

/** What a change can hold that is lost without it. */
export type Held = 'right' | 'check' | 'money' | 'stock';

/** What can be under way in it, so that somebody would be stuck without it. The
 * list is closed: each is counted in the database (`under_way`, 0447). */
export const RUNNING = Object.freeze([
  /** Somebody is on the clock. */
  'clock',
  /** A run that waits. */
  'workflow',
  /** Somebody asked for a yes. */
  'approval',
  /** A thing is handed over. */
  'out',
  /** A thing is booked for later. */
  'held',
  /** Somebody outside was asked to sign or answer. */
  'outside',
] as const);
export type Running = (typeof RUNNING)[number];

export type TakenOff<P = SingleCustomizationPatch> =
  | {
      /** It cannot be left out of a design at all, and why, in plain words. */
      readonly cannot: string;
    }
  | {
      /** The strictest it can hold in any of its forms; `nothing` only where
       * nobody may do more, and nothing is checked, billed or booked less. */
      readonly holds: 'nothing' | readonly Held[];
      readonly running?: readonly Running[];
      /** The fields it fills in by itself, by their IDs. */
      readonly fills?: (patch: P) => readonly string[];
      /** What of it stays, where records can stand at what it made: the same
       * change with less in it, made in its place; null: nothing of it. */
      readonly stays?: (patch: P) => P | null;
      /** It holds a digest of its own choices: made again after somebody chose
       * others. */
      readonly seal?: (patch: P) => P;
    };

type Kind = SingleCustomizationPatch['kind'];
type Of<K extends Kind> = Extract<SingleCustomizationPatch, { kind: K }>;

const nothing = Object.freeze({ holds: 'nothing' as const });
const holds = (...held: readonly Held[]) => Object.freeze({ holds: held });

/** The kinds without a descriptor. */
const STATED = Object.freeze({
  addField: nothing,
  addDateTimeField: nothing,
  addAddressField: nothing,
  addChoice: nothing,
  addLink: nothing,
  addLineTable: nothing,
  addRecordType: nothing,
  addUploadCategory: nothing,
  addDocumentField: { holds: ['check'], running: ['outside'] },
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
  declareCustomerLink: { holds: ['right'], running: ['outside'] },
  arrangeLayout: nothing,
  addLayoutRevision: nothing,
  saveListView: nothing,
  addPopupActionRevision: nothing,
  addPresentationRevision: nothing,
  addMapPlacement: nothing,
  addMapViewRevision: nothing,
  addRecordTemplateBindingRevision: nothing,
  addReportRevision: nothing,
  addMeasureRevision: nothing,
  addMetricCard: nothing,
  addCalculatedDisplayField: nothing,
  addWorkLog: {
    holds: 'nothing',
    seal: (patch) => ({
      ...patch,
      revision: workLogRevision(patch.blockId, patch.choices),
    }),
  },
  addDerivedValue: holds('money'),
  addValidation: holds('check'),
  guardMove: holds('check'),
  narrowPermission: holds('right'),
  unNarrowPermission: holds('right'),
  saveStaffRole: holds('right'),
  declareLifecycle: { holds: ['check'], running: ['approval'] },
  extendLifecycle: {
    holds: ['check'],
    running: ['approval'],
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
  requireApproval: { holds: ['right', 'check'], running: ['approval'] },
  addLinkedStep: holds('check', 'stock', 'money'),
  saveWorkflow: { holds: ['check'], running: ['workflow'] },
  saveLogicBlock: {
    holds: ['check'],
    fills: ({ block }) =>
      (block.uses ?? []).flatMap(({ sets }) =>
        sets.map(({ fieldId }) => fieldId),
      ),
  } satisfies TakenOff<Of<'saveLogicBlock'>>,
  removeCompanyRule: holds('check'),
  addTimeEntries: {
    holds: ['right', 'money'],
    running: ['clock'],
    seal: (patch) => ({
      ...patch,
      revision: timeEntriesRevision(patch.blockId, patch.choices),
    }),
  },
  setTimeClockRules: holds('check', 'money'),
  addRatePlanVersion: holds('money'),
  bindRatePlan: holds('money'),
  declareDocumentGeneration: holds('money', 'stock'),
  declareDocumentTax: holds('money', 'check'),
  declareDocumentMatch: holds('money', 'check'),
  declareJournalCostObject: holds('money', 'check'),
  declareOpenItem: holds('money'),
  declareOpenItemApplication: holds('money'),
  declareOpenItemPosting: holds('money'),
  addPostingRule: holds('money'),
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
  declareBookingClass: { holds: ['check', 'stock'], running: ['out', 'held'] },
  declareBookingSlot: {
    holds: ['check', 'stock'],
    running: ['out', 'held'],
    seal: (patch) => ({
      ...patch,
      slotRevision: slotRevision(patch.slotId, patch.choices),
    }),
  },
  addBookingSlotTasks: { holds: ['check', 'stock'], running: ['out', 'held'] },
  limitBookingStates: holds('check'),
} satisfies Partial<{ readonly [K in Kind]: TakenOff<Of<K>> }>);
export type StatedKind = keyof typeof STATED;

export const statedTakenOff = (kind: string): TakenOff | undefined =>
  Object.hasOwn(STATED, kind)
    ? (STATED as unknown as Record<string, TakenOff>)[kind]
    : undefined;
