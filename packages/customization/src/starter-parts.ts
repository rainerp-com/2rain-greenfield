/**
 * STARTER-2: what a starter's step adds to record types that are there. Such a
 * step is data: the parts it is made of, each one form of Customize already
 * filled in, and names for the records of earlier steps where a form asks for
 * a record, a field, a link or a stage. Every change comes from the function
 * behind that form; this module only looks the names up, leaves out a part the
 * design has already, and puts what is left into one change. It drafts nothing
 * a person could not draft on the page, and records nothing.
 */
import {
  presentationMember,
  presentationTargets,
} from './presentation-revision.js';
import { tickedButtonMember, tickedButtonOffers } from './ticked-button.js';
import type { SurfacePresentationRevision } from '../../canonical-model/src/surface-presentation-schema.js';
import { enginePart } from '../../canonical-model/src/engine-parts.js';
import type { PopupRevision } from '../../canonical-model/src/popup-actions.js';
import { enginePartPlan } from './engine-part-plan.js';
import { createHash } from 'node:crypto';

import { canonicalize } from '@north-star/canonical-model';
import {
  startingValues,
  type StartingValueDeclaration,
} from '../../canonical-model/src/starting-value-schema.js';
import { engineCatalogue } from '../../canonical-model/src/engine-sources.js';
import {
  mergedSteps,
  stepsOfMove,
} from '../../canonical-model/src/merged-steps.js';
import { fileImportDeclarations } from '../../canonical-model/src/file-import.js';
import { isStep, rowStepsOf } from '../../canonical-model/src/row-step.js';
import type { StepKind } from '../../canonical-model/src/step-catalog.js';
import {
  fileImportOffers,
  pageChange,
} from './change-kinds/declare-file-import.js';
import { CREDIT_INVOICE_LINES } from '../../canonical-model/src/record-members.js';
import { applyCustomizationPatches } from './apply.js';
import { buyingOrderHosts } from './apply/declare-buying-orders.js';
import { lineTableEntityId, recordTypeEntityId, slug } from './apply/shared.js';
import { catalogDefinition } from './catalog-definition.js';
import {
  customerCreditRefundTargets,
  draftCustomerCreditRefund,
} from './customer-credit-refund.js';
import {
  DocumentTemplateDraftSchema,
  draftDocumentTemplate,
} from './document-template-draft.js';
import {
  draftLineStockEdit,
  lineStockEditTargets,
} from './line-stock-edit-draft.js';
import {
  draftLinkedDocument,
  draftReceiptPayable,
  draftSettlement,
  staffLineReferenceTargets,
} from './linked-document-draft.js';
import { draftMadeTotal, madeTotalOffers } from './made-totals-draft.js';
import { parseCustomizationPatch, preparePatchForRecording } from './patch.js';
import {
  draftRecordAdditions,
  recordAdditionOffers,
  type RecordAdditions,
} from './record-additions.js';
import { sourceListTargets } from './source-list-targets.js';
import { oncePerRelease } from './release-authored.js';
import type { Condition } from '../../canonical-model/src/condition.js';
import type { StarterLive, StarterNames } from './starter.js';
import { documentOffers } from './targets.js';

/** A record type: one of an earlier step, or one that is installed. */
export interface StarterTypeRef {
  readonly step?: string;
  readonly type?: string;
  /** The second record type its step made (an invoice). */
  readonly second?: true;
  /** BILL-FIRST-1: the record type this very step makes, by the name it was
   * given: the step's own name, or its second one. */
  readonly own?: 'name' | 'second';
  /** Its lines, not the record itself. */
  readonly lines?: true;
}
/** A name of something in the design, put in place when the step is drafted. */
export type StarterRef = StarterTypeRef &
  (
    | { readonly ref: 'type' | 'parent' | 'status' | 'list' }
    | {
        readonly ref: 'field' | 'link' | 'stage' | 'view';
        readonly name: string;
      }
    /** BILL-FIRST-1: what a step of an action does: an action of the record,
     * a change of its fields, or its button that makes a record of `to`. */
    | { readonly ref: 'action'; readonly name: string }
    | { readonly ref: 'edit' }
    | { readonly ref: 'makes'; readonly to: StarterTypeRef }
  );
/** The name a person gave the step, as a form takes it. */
export interface StarterGiven {
  readonly ref: 'given';
  readonly name: 'name' | 'second';
}
/** Two names in one text, as some forms list them. */
export interface StarterPair {
  readonly ref: 'pair';
  readonly of: readonly StarterRef[];
}

type Data = Readonly<Record<string, unknown>>;

/** A part may depend on whether another step was taken. */
interface OnlyWhen {
  readonly with?: string;
  readonly without?: string;
}
export type StarterPart = OnlyWhen & StarterForm;
/** A button of a record's page, by its name or by what it does. */
type StarterButton = string | { readonly does: 'takesLinesFromStock' };

type StarterForm =
  /** One listed form that is one change; its names are looked up. */
  | { readonly form: 'change'; readonly change: Data }
  /** "Add to a record type": its boxes. */
  | {
      readonly form: 'additions';
      readonly on: StarterTypeRef;
      readonly boxes: Data;
    }
  /**
   * "How a record holds stock": what each action does to held stock. The stages
   * the company chose for taking goods stay as they are; where it chose none,
   * they are from then on every stage but the ones in `notTaken`.
   */
  | {
      readonly form: 'holds';
      readonly on: StarterTypeRef;
      readonly holds: readonly string[];
      readonly releases: readonly string[];
      readonly notTaken: readonly string[];
      /** Unless the company says already from where its lines wait. */
      readonly waitsFrom: string;
    }
  /**
   * One more action of the record between two of its stages. Where the record
   * holds stock, the action does this to it. An approval asks for the stages
   * where goods are taken: they are kept or chosen as above.
   */
  | {
      readonly form: 'action';
      readonly on: StarterTypeRef;
      readonly action: string;
      readonly from: string;
      readonly to: string;
      readonly does: 'holds' | 'releases';
      readonly notTaken?: readonly string[];
      /**
       * It needs an approval. Stock is held and taken without this one: it is
       * asked for this action alone.
       */
      readonly approval?: true;
    }
  /** A credit note or payment against bills or invoices; makes two types. */
  | {
      readonly form: 'settlement';
      readonly target: StarterTypeRef;
      readonly creditRole: string;
    }
  /** BILL-FIRST-1: a record type with lines, under the step's own name. */
  | {
      readonly form: 'document';
      readonly on: StarterTypeRef;
      readonly document: Data;
    }
  /** The supplier's bills for goods that came, under the step's second name. */
  | { readonly form: 'receiptBill'; readonly charge: Data }
  /** Money paid back from a credit; makes two types. */
  | { readonly form: 'refund'; readonly credit: StarterTypeRef }
  /** "Total of what its button made", with what is left. */
  | {
      readonly form: 'made';
      readonly on: StarterTypeRef;
      readonly made: StarterTypeRef;
      readonly label: string;
      readonly leftOf: string;
      readonly leftLabel: string;
    }
  /** "Save a list view" of one stage, or of the last days, and its number on
   * Today. */
  | {
      readonly form: 'card';
      readonly on: StarterTypeRef;
      readonly label: string;
      /** The name above the list, where the list is named already. */
      readonly view: string;
      readonly stage?: string;
      /** A day of the record that is today or this many days back, at most. */
      readonly since?: { readonly field: string; readonly days: number };
      /** Headings of the list, in order. */
      readonly columns: readonly string[];
    }
  /** TICK-ACT-1: the first list an engine's source suggests, with its buttons,
   * as “Draft …” under “New list” makes it. */
  | { readonly form: 'readyList'; readonly source: string }
  /** BOOKS-PARTS-1: a part of an engine on the page of a record type, with its
   * ready lists, as “Add a part” makes it. */
  | {
      readonly form: 'enginePart';
      readonly part: string;
      readonly on: StarterTypeRef;
    }
  /** BOOKS-START-1: "Records from a file" on a record type whose rows do this
   * act, with the page the act starts with, as its form offers it. */
  | {
      readonly form: 'filePage';
      readonly on: StarterTypeRef;
      readonly does: StepKind;
    }
  /** NEXT-STEP-1: what the page of a record marks as its next step, by the
   * names of its stages and buttons. The button that takes its lines from stock
   * carries the company's own word for them, so it is named by what it does. A
   * button that is not there is left out; a stage without any says that nothing
   * comes next. */
  | {
      readonly form: 'nextSteps';
      readonly on: StarterTypeRef;
      readonly stages: Readonly<Record<string, readonly StarterButton[]>>;
      /** After these a person stands on the one record they made. */
      readonly goesTo?: readonly StarterButton[];
    }
  /** TICK-ACT-1: a button over the ticked rows of a list: the act of this kind
   * that is done with a record of this type. */
  | {
      readonly form: 'tickedButton';
      readonly on: StarterTypeRef;
      readonly label: string;
      readonly does: StepKind;
      readonly by: StarterTypeRef;
    }
  /** A paper of a record type. */
  | {
      readonly form: 'paper';
      readonly on: StarterTypeRef;
      readonly edit: Data;
    };

type Row = Readonly<Record<string, unknown>>;
type Design = Readonly<Record<string, unknown>>;
const rows = (from: unknown, key: string): readonly Row[] => {
  const found = (from as Row | null | undefined)?.[key];
  return Array.isArray(found) ? (found as Row[]) : [];
};
const target = (value: unknown) =>
  (value as { targetId?: string } | undefined)?.targetId;
const active = (row: Row | undefined): row is Row =>
  !!row && row.lifecycle !== 'retired';
const same = (left: unknown, right: unknown) =>
  slug(String(left)) === slug(String(right));

class NotThere extends Error {}

/** Where the names of a step's parts are looked up. */
export interface StarterPlace {
  readonly namespace: string;
  readonly live: StarterLive;
  readonly names: StarterNames;
}

const givenName = ({ names }: StarterPlace, which: 'name' | 'second') =>
  (names[which] ?? '').trim();

function typeOf(place: StarterPlace, ref: StarterTypeRef): string {
  const found =
    ref.type !== undefined
      ? `${place.namespace}:entity.${ref.type}`
      : ref.own !== undefined
        ? recordTypeEntityId(place.namespace, givenName(place, ref.own))
        : place.live.get(ref.step ?? '')?.[ref.second ? 1 : 0];
  if (!found) throw new NotThere('A step it links to is not live.');
  return ref.lines ? lineTableEntityId(found) : found;
}

const member = (entity: string, kind: string, name: string) =>
  `${entity.replace(':entity.', `:${kind}.`)}_${name}`;

function nameOf(place: StarterPlace, ref: StarterRef): string {
  const entity = typeOf(place, ref);
  const local = entity.split(':entity.')[1]!;
  switch (ref.ref) {
    case 'type':
      return entity;
    case 'parent':
      return member(entity, 'relation', 'parent');
    case 'status':
      return `${place.namespace}:derived_state_field.machine.${local}`;
    case 'list':
      return `${place.namespace}:surface.${local}_list`;
    case 'view':
      return `${place.namespace}:list_view.custom_${local}_list_${slug(ref.name)}`;
    case 'field':
      return member(entity, 'field', slug(ref.name));
    case 'link':
      return member(entity, 'relation', slug(ref.name));
    case 'stage':
      return member(entity, 'state', slug(ref.name));
    case 'action':
      return `${member(entity, 'operation', 'action')}_${slug(ref.name)}`;
    case 'edit':
      return member(entity, 'operation', 'update');
    case 'makes': {
      const made = typeOf(place, ref.to).split(':entity.')[1]!;
      return `${member(entity, 'operation', made.replace(/^custom_/u, ''))}_generate`;
    }
  }
}

/** The data of a part with every name in it looked up. */
function filled(place: StarterPlace, value: unknown): unknown {
  if (Array.isArray(value)) return value.map((one) => filled(place, one));
  if (typeof value !== 'object' || value === null) return value;
  const ref = value as Partial<StarterRef> | StarterPair | StarterGiven;
  if (ref.ref === 'given') return givenName(place, (ref as StarterGiven).name);
  if (ref.ref === 'pair')
    return (ref as StarterPair).of.map((one) => nameOf(place, one)).join(' ');
  if (ref.ref !== undefined) return nameOf(place, ref as StarterRef);
  return Object.fromEntries(
    Object.entries(value).map(([key, one]) => [key, filled(place, one)]),
  );
}

const machineOf = (design: Design, entity: string) =>
  rows(design, 'stateMachines').find(
    (m) => active(m) && target(m.entity) === entity,
  );
const actionOf = (design: Design, entity: string, action: string) =>
  rows(machineOf(design, entity), 'transitions').find((t) =>
    same(t.label, action),
  );

const typeThere = (design: Design, id: string) =>
  rows(design, 'entities').some((one) => active(one) && one.entityId === id);

/** The parts of a step that count, given the steps that are live. */
export const partsNow = (
  live: StarterLive,
  parts: readonly StarterPart[],
): readonly StarterPart[] =>
  parts.filter(
    (part) =>
      (part.with === undefined || live.has(part.with)) &&
      (part.without === undefined || !live.has(part.without)),
  );

/** Whether a single change is in the design already, by what it adds. */
function changeThere(design: Design, namespace: string, change: Row): boolean {
  const entity = String(change.entity);
  switch (change.kind) {
    case 'addField': {
      const label = (change.field as Row).label;
      return rows(design, 'fields').some(
        (f) =>
          active(f) &&
          f.fieldId === member(entity, 'field', slug(String(label))),
      );
    }
    case 'addDerivedValue': {
      const value = change.value as Row;
      return value.kind === 'createOnly'
        ? rows(design, 'createOnlyFields').some(
            (one) => one.fieldId === value.fieldId,
          )
        : [...rows(design, 'rollups'), ...rows(design, 'derivedTotals')].some(
            (one) => one.entityId === entity && same(one.label, value.label),
          );
    }
    case 'declareStartingValue':
      return startingValues(
        rows(design, 'resolvedValues') as unknown as StartingValueDeclaration[],
      ).some((rule) => (rule.fieldId as string) === change.fieldId);
    // BOOKS-START-1: one that was taken off was there too.
    case 'declareReadySet':
      return rows(design, 'readySets').some(
        ({ setId }) => setId === (change.set as Row).setId,
      );
    case 'declareBuyingOrders':
      return buyingOrderHosts(design).some(
        (host) => host.entityId === entity && host.ordering,
      );
    case 'guardMove': {
      const kind = (change.requires as Row).kind;
      return rows(
        actionOf(design, entity, String(change.action)),
        'conditions',
      ).some((one) => one.kind === kind);
    }
    // BILL-FIRST-1: a record type with its lines, links, stages and buttons.
    case 'changeSet':
      return rows(change, 'patches').every((one) =>
        changeThere(design, namespace, one),
      );
    case 'addRecordType':
      return typeThere(
        design,
        recordTypeEntityId(namespace, String(change.label)),
      );
    case 'addLineTable':
      return typeThere(design, lineTableEntityId(entity));
    case 'addLink':
      return rows(design, 'relations').some(
        (one) =>
          active(one) &&
          one.relationId ===
            member(entity, 'relation', slug(String(change.label))),
      );
    case 'declareLifecycle':
      return !!machineOf(design, entity);
    case 'extendLifecycle':
      return rows(change, 'transitions').every(
        ({ label }) => !!actionOf(design, entity, String(label)),
      );
    case 'declareDocumentGeneration':
      return rows(design, 'documentGenerations').some(
        (one) =>
          active(one) &&
          one.sourceEntityId === change.source &&
          same(one.label, change.label),
      );
    case 'addLinkedStep': {
      const fieldOf = (one: Row) => (one.setField as Row | undefined)?.fieldId;
      const move = actionOf(design, entity, String(change.action));
      return (
        move ? (stepsOfMove(mergedSteps(design), move) as readonly Row[]) : []
      ).some(
        (one) =>
          one.operationId === change.operation &&
          fieldOf(one) === fieldOf(change),
      );
    }
    default:
      throw new Error(
        `A starter's step cannot tell whether ${String(change.kind)} is there.`,
      );
  }
}

/** "Is today or within the last … days", as the form of a view says it. */
function lastDays(fieldId: string, days: number): Condition {
  const schemaVersion = 'v6';
  const day = (add: number) =>
    ({ kind: 'today', schemaVersion, of: 'day', add }) as const;
  const compared = (
    operator: 'greaterThanOrEqual' | 'lessThanOrEqual',
    add: number,
  ): Condition => ({
    kind: 'comparison',
    schemaVersion,
    operator,
    left: { kind: 'field', schemaVersion, fieldId, select: 'value' },
    right: day(add),
  });
  return {
    kind: 'all',
    schemaVersion,
    terms: [
      compared('greaterThanOrEqual', -days),
      compared('lessThanOrEqual', 0),
    ],
  };
}

/** What a view shows, whatever order it was written in. */
const recordsOf = (filters: unknown, where: unknown) =>
  canonicalize({
    where: where ?? null,
    filters: ((filters ?? []) as Row[]).map(({ field, value }) => [
      String(field),
      String(value),
    ]),
  } as never);

/** The two changes of a card on Today that are not there yet. */
function cardChanges(
  design: Design,
  place: StarterPlace,
  part: Extract<StarterForm, { form: 'card' }>,
): readonly unknown[] | null {
  const surface = nameOf(place, { ...part.on, ref: 'list' });
  const list = rows(design, 'surfaces').find(
    (one) => active(one) && one.surfaceId === surface,
  )?.list;
  if (!list) return null;
  const status = nameOf(place, { ...part.on, ref: 'status' });
  const columns = part.columns.map((heading) =>
    rows(list, 'columns').find((one) => same(one.label, heading)),
  );
  if (columns.some((one) => !one)) return null;
  const since =
    part.since &&
    lastDays(
      nameOf(place, { ...part.on, ref: 'field', name: part.since.field }),
      part.since.days,
    );
  const filters = part.stage
    ? [
        {
          field: status,
          value: nameOf(place, { ...part.on, ref: 'stage', name: part.stage }),
        },
      ]
    : [];
  // A view that stands: under the longer name every step gave it before
  // LIST-LOOK-1, or under the short one if it shows the same records. A
  // company's own view of that name is left alone, and ours gets the longer.
  const named = (label: string) =>
    rows(list, 'views').find((one) => same(one.label, label));
  const short = named(part.view);
  const ours =
    !short ||
    recordsOf(
      short.filters,
      (short.conditions as { where?: unknown } | undefined)?.where,
    ) === recordsOf(filters, since);
  const viewLabel = named(part.label) || !ours ? part.label : part.view;
  const view = named(viewLabel) !== undefined;
  const shown = rows(design, 'surfaces').some((one) =>
    rows(one.launcher, 'metrics').some((card) => same(card.label, part.label)),
  );
  return [
    ...(view
      ? []
      : [
          {
            kind: 'saveListView',
            surface,
            label: viewLabel,
            columns: columns.map((one) => one!.columnId),
            sort: [],
            filters,
            ...(since && { conditions: since }),
          },
        ]),
    ...(shown
      ? []
      : [
          {
            kind: 'addMetricCard',
            surface,
            label: part.label,
            view: nameOf(place, { ...part.on, ref: 'view', name: viewLabel }),
          },
        ]),
  ];
}

type StockTarget = ReturnType<typeof lineStockEditTargets>[number];

/** Where goods are taken: as the company chose, else all but the named ones. */
function takenAt(
  { states }: StockTarget,
  notTaken: readonly string[] | undefined,
): { readonly now: readonly string[]; readonly chosen: boolean } {
  const chosen = states.filter((one) => one.take).map((one) => one.label);
  return chosen.length
    ? { now: chosen, chosen: true }
    : {
        now: states
          .map((one) => one.label)
          .filter((label) => !notTaken?.some((name) => same(name, label))),
        chosen: false,
      };
}

/**
 * What waits for no approval of the record: every take and every hold that an
 * approval the company has does not stand before. That one keeps its place.
 */
const beforeApproval = (
  { states, moves }: StockTarget,
  taken: readonly string[],
  holding: readonly string[],
) => ({
  take: taken.filter(
    (label) => !states.some((one) => one.approved && one.label === label),
  ),
  hold: holding.filter(
    (label) => !moves.some((one) => one.approved && one.label === label),
  ),
});

function wantedHolds(
  design: Design,
  place: StarterPlace,
  part: Extract<StarterForm, { form: 'holds' }>,
) {
  const entity = typeOf(place, part.on);
  const found = lineStockEditTargets(design).find(
    (one) => one.recordType === entity,
  );
  if (!found) return undefined;
  const does = (one: (typeof found.moves)[number]) =>
    // What ends the record lets its stock go: the platform asks for it.
    one.ends || part.releases.some((name) => same(name, one.label))
      ? ('releases' as const)
      : part.holds.some((name) => same(name, one.label)) ||
          // A second action between the same stages holds as the first does.
          found.moves.some(
            (first) =>
              part.holds.some((name) => same(name, first.label)) &&
              first.from === one.from &&
              first.to === one.to,
          )
        ? ('holds' as const)
        : one.does;
  return {
    found,
    moves: Object.fromEntries(found.moves.map((one) => [one.label, does(one)])),
  };
}

/** Whether a list over this source is there, whatever the company calls it. */
const listedOver = (design: Design, source: string) =>
  rows(design, 'surfaces').some((one) => {
    const from = (one.list as Row | undefined)?.source as Row | undefined;
    return active(one) && from?.sourceId === source;
  });

const paperOffers = (design: Design) =>
  documentOffers(catalogDefinition(design as never) as never)
    .documentTemplateTargets ?? [];

/** The record types a part's names make, or none for a part that makes none. */
export function starterPartMakes(
  place: Pick<StarterPlace, 'namespace' | 'names'>,
  part: StarterPart,
): readonly string[] {
  const { name, second = '' } = place.names;
  const made =
    part.form === 'settlement' || part.form === 'refund'
      ? [name, second]
      : part.form === 'document' || makesItsType(part)
        ? [name]
        : part.form === 'receiptBill'
          ? [second]
          : [];
  return made.map((label) => recordTypeEntityId(place.namespace, label.trim()));
}
const makesItsType = (part: StarterPart) =>
  part.form === 'change' &&
  membersOfChange(part.change)[0]?.kind === 'addRecordType';

/** Whether what this part adds stands in the design already. */
export function starterPartThere(
  design: Design,
  place: StarterPlace,
  part: StarterPart,
): boolean {
  try {
    switch (part.form) {
      case 'change':
        return changeThere(
          design,
          place.namespace,
          filled(place, part.change) as Row,
        );
      case 'additions': {
        const entity = typeOf(place, part.on);
        const offer = oncePerRelease(design, `starter.boxes.${entity}`, () =>
          recordAdditionOffers(design, entity),
        );
        return Object.keys(part.boxes).every(
          (box) =>
            (offer?.[box as keyof RecordAdditions] as { state?: string })
              ?.state === 'present',
        );
      }
      case 'holds': {
        const wanted = wantedHolds(design, place, part);
        return (
          !!wanted &&
          wanted.found.moves.every(
            (one) => one.cancels || wanted.moves[one.label] === one.does,
          ) &&
          wanted.found.moves.some((one) => one.does === 'holds')
        );
      }
      case 'action': {
        const found = actionOf(design, typeOf(place, part.on), part.action);
        return !!found && (!part.approval || !!found.approval);
      }
      case 'settlement':
      case 'refund':
      case 'document':
      case 'receiptBill':
        return starterPartMakes(place, part).every((id) =>
          typeThere(design, id),
        );
      case 'made': {
        const entity = typeOf(place, part.on);
        return rows(design, 'rollups').some(
          (one) => one.entityId === entity && same(one.label, part.label),
        );
      }
      case 'card':
        return cardChanges(design, place, part)?.length === 0;
      case 'readyList':
        return listedOver(design, part.source);
      case 'enginePart': {
        // A button that was taken off was there: it is not offered as missing.
        // One that came along for another part is no sign of this one.
        const page = pageOf(design, typeOf(place, part.on));
        const plan = enginePartPlan(design, partAsked(page, part.part));
        return typeof plan === 'string'
          ? placedActsOf(page, part.part)
          : plan.buttons.length > 0 &&
              plan.buttons.every(({ predecessor }) => predecessor !== null);
      }
      case 'filePage': {
        const entity = typeOf(place, part.on);
        const step = rowStepsOf(design, entity).find(
          ({ kind }) => kind === part.does,
        );
        return fileImportDeclarations(design).some(
          (one) =>
            one.entityId === entity &&
            step !== undefined &&
            isStep(step, String(one.step?.operationId), one.step?.kind),
        );
      }
      case 'nextSteps': {
        const look = pageOf(design, typeOf(place, part.on))?.presentation as
          SurfacePresentationRevision | undefined;
        return look?.nextSteps !== undefined;
      }
      case 'tickedButton': {
        const offer = tickedOffer(design, place, part);
        // One that was taken off was there.
        return (
          !!offer &&
          rows(
            rows(design, 'surfaces').find(
              (one) => one.surfaceId === offer.surface,
            ),
            'popupActions',
          ).some(
            (one) =>
              (one.target as Row).operationId === offer.entry.operationId,
          )
        );
      }
      case 'paper': {
        const entity = typeOf(place, part.on);
        const current = new Set(
          rows(design, 'documentTemplatePointers').map(
            (one) => one.activeRevisionId,
          ),
        );
        return rows(design, 'documentTemplateRevisions').some(
          (one) =>
            one.entityId === entity &&
            current.has(one.revisionId) &&
            same(one.label, part.edit.label),
        );
      }
    }
  } catch (error) {
    if (error instanceof NotThere) return false;
    throw error;
  }
}

/** The page of a record of this type. */
const pageOf = (design: Design, entityId: string): Row | undefined => {
  const queries = new Set(
    rows(design, 'queries').flatMap((one) =>
      target(one.sourceEntity) === entityId ? [one.queryId] : [],
    ),
  );
  return rows(design, 'surfaces').find(
    (one) =>
      active(one) &&
      one.surfaceRole === 'record' &&
      queries.has(target(one.dataSource)),
  );
};
const partAsked = (page: Row | undefined, part: string) => ({
  part,
  ...(page && { page: String(page.surfaceId) }),
  show: true,
});
const placedActsOf = (page: Row | undefined, part: string): boolean =>
  ((page?.popupActions ?? []) as readonly PopupRevision[]).some(
    ({ target: of }) =>
      of.kind === 'engineAction' &&
      enginePart(part)?.acts?.includes(of.action) === true,
  );
/** The first list an engine's source suggests, as the changes that make it. */
function readyPatches(
  design: Design,
  source: string,
): readonly unknown[] | undefined {
  const definition = catalogDefinition(design as never);
  return sourceListTargets(
    definition as never,
    engineCatalogue(definition),
  ).find(({ surfaceId }) => surfaceId === source)?.ofSource?.ready?.[0]
    ?.patches;
}

/** The list a button over ticked rows stands under, and what it does there. */
function tickedOffer(
  design: Design,
  place: StarterPlace,
  part: Extract<StarterForm, { form: 'tickedButton' }>,
) {
  const surface = nameOf(place, { ...part.on, ref: 'list' });
  const by = typeOf(place, part.by);
  const offer = tickedButtonOffers(design).find(
    (one) => one.surface === surface,
  );
  const entry = offer?.type.entries.find(
    (one) => one.kind === part.does && one.same.split(' ').includes(by),
  );
  return offer && entry ? { ...offer, entry } : null;
}

/** A form gives a revision a random number; the same step sent twice must be the
 * same change, so here the number comes from the content. */
const numberOf = (content: unknown): string => {
  const digest = createHash('sha256')
    .update(canonicalize(content as never))
    .digest('hex');
  return `${digest.slice(0, 8)}-${digest.slice(8, 12)}-4${digest.slice(13, 16)}-8${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
};

/** What the form behind a part drafts on this design; null when it offers nothing. */
function drafted(
  design: Design,
  place: StarterPlace,
  part: StarterPart,
): unknown {
  switch (part.form) {
    case 'change':
      return filled(place, part.change);
    case 'additions':
      return draftRecordAdditions(
        design,
        typeOf(place, part.on),
        filled(place, part.boxes) as RecordAdditions,
      );
    case 'holds': {
      const wanted = wantedHolds(design, place, part);
      if (!wanted) return undefined;
      const { found, moves } = wanted;
      const edit = (taken: readonly string[]) =>
        draftLineStockEdit([found], {
          lines: found.lines,
          moves,
          takeIn: taken,
          ...(!found.waits?.from && { waitsFrom: part.waitsFrom }),
          ...(found.approval && {
            beforeApproval: beforeApproval(
              found,
              taken,
              Object.keys(moves).filter((name) => moves[name] === 'holds'),
            ),
          }),
        });
      const { now, chosen } = takenAt(found, part.notTaken);
      const change = edit(now);
      const put = putOnDesign(design, change);
      if (!('refusal' in put)) return change;
      // The platform says what is wrong; where to say it is on this page.
      const where = `under “How ${found.label} holds stock for its ${found.linesLabel}” on the Customize page`;
      const loose = chosen
        ? []
        : now.filter(
            (label) =>
              label !== part.waitsFrom &&
              'refusal' in putOnDesign(design, edit([part.waitsFrom, label])),
          );
      throw new Error(
        loose.length &&
          !('refusal' in putOnDesign(design, edit([part.waitsFrom])))
          ? `First choose the stages where goods are taken, ${where}: at ${loose.join(' and ')} nothing would be held for them yet.`
          : `${put.refusal} Say so ${where}, then take this step.`,
      );
    }
    case 'action': {
      const { does } = part;
      const entity = typeOf(place, part.on);
      const beside = rows(machineOf(design, entity), 'transitions').find(
        (one) =>
          one.approval &&
          target(one.fromState) ===
            nameOf(place, { ...part.on, ref: 'stage', name: part.from }) &&
          target(one.toState) ===
            nameOf(place, { ...part.on, ref: 'stage', name: part.to }),
      );
      // A second way without the approval would go round it, and who approves
      // is not a starter's to say.
      if (beside && !part.approval)
        throw new Error(
          `“${String(beside.label)}” needs an approval here, and “${part.action}” would go round it. Leave this step out, or first add the action “${part.action}” from ${part.from} to ${part.to} yourself and choose who approves it.`,
        );
      const stock = lineStockEditTargets(design).find(
        (one) => one.recordType === entity,
      );
      const holding = (stock?.moves ?? [])
        .filter((one) => one.does === 'holds')
        .map((one) => one.label);
      const taken = stock && takenAt(stock, part.notTaken);
      // The approval stands before it is said what does not wait for it.
      const early = stock &&
        taken && {
          ...(!taken.chosen && { takeIn: taken.now }),
          beforeApproval: beforeApproval(stock, taken.now, [
            ...holding,
            ...(holding.length && does === 'holds' ? [part.action] : []),
          ]),
        };
      const extend = (
        transitions: readonly unknown[],
        change: Readonly<Record<string, unknown>>,
      ) => ({
        kind: 'extendLifecycle',
        entity,
        states: [],
        transitions,
        ...(stock &&
          Object.keys(change).length > 0 && {
            stock: { lines: stock.lines, ...change },
          }),
      });
      const added = [{ label: part.action, from: part.from, to: part.to }];
      const moves = holding.length
        ? { moves: [{ action: part.action, does }] }
        : {};
      if (!part.approval)
        return extend(added, {
          ...moves,
          ...(stock?.approval && holding.length && early),
        });
      return {
        kind: 'changeSet',
        patches: [
          extend(added, stock?.approval ? { ...moves, ...early } : moves),
          { kind: 'requireApproval', entity, action: part.action },
          ...(early && !stock.approval ? [extend([], early)] : []),
        ],
      };
    }
    case 'settlement':
      return draftSettlement(design, place.names.name, {
        target: typeOf(place, part.target),
        applicationLabel: place.names.second ?? '',
        prefix: place.names.prefix ?? '',
        creditRole: part.creditRole,
      });
    case 'document':
      return draftLinkedDocument(
        design,
        typeOf(place, part.on),
        givenName(place, 'name'),
        'exactDecimal',
        filled(place, part.document) as Parameters<
          typeof draftLinkedDocument
        >[4],
      );
    case 'receiptBill':
      return draftReceiptPayable(design, givenName(place, 'second'), {
        ...(filled(place, part.charge) as Parameters<
          typeof draftReceiptPayable
        >[2]),
        prefix: place.names.prefix ?? '',
      });
    case 'refund': {
      const credit = typeOf(place, part.credit);
      if (
        !customerCreditRefundTargets(
          design,
          staffLineReferenceTargets(design),
        ).some((one) => one.credit === credit)
      )
        return null;
      const made = draftCustomerCreditRefund(design, place.names.name, {
        credit,
        applicationLabel: place.names.second ?? '',
        prefix: place.names.prefix ?? '',
        // As the form drafts it: issued from the credit it pays back.
        targetIssue: true,
      });
      return made.status === 'drafted' ? made.change : null;
    }
    case 'made':
      return draftMadeTotal(
        madeTotalOffers(catalogDefinition(design as never)),
        {
          entityId: typeOf(place, part.on),
          madeEntityId: typeOf(place, part.made),
          measure: 'amount',
          label: part.label,
          leftOf: part.leftOf,
          leftLabel: part.leftLabel,
        },
      );
    case 'card': {
      const changes = cardChanges(design, place, part);
      return changes?.length === 1
        ? changes[0]
        : changes && { kind: 'changeSet', patches: changes };
    }
    case 'readyList': {
      const patches = readyPatches(design, part.source);
      return patches && { kind: 'changeSet', patches };
    }
    case 'enginePart': {
      const page = pageOf(design, typeOf(place, part.on));
      const asked = partAsked(page, part.part);
      const plan = enginePartPlan(design, asked);
      if (typeof plan === 'string') throw new Error(plan);
      const change = { kind: 'declareEnginePart', ...asked };
      const lists = plan.make.flatMap(
        (source) => readyPatches(design, source) ?? [],
      );
      return lists.length
        ? { kind: 'changeSet', patches: [change, ...lists] }
        : change;
    }
    case 'filePage': {
      const entity = typeOf(place, part.on);
      const step = rowStepsOf(design, entity).find(
        ({ kind }) => kind === part.does,
      );
      const page = fileImportOffers(design).find(
        (one) =>
          one.entityId === entity &&
          !one.off &&
          one.page === undefined &&
          step !== undefined &&
          isStep(step, String(one.step?.operationId), one.step?.kind),
      )?.starts;
      return page ? pageChange(entity, page) : null;
    }
    case 'nextSteps': {
      const page = pageOf(design, typeOf(place, part.on));
      const target = presentationTargets(
        catalogDefinition(design as never) as never,
      ).find((one) => one.surfaceId === page?.surfaceId);
      if (!target?.page) return null;
      if (target.current)
        throw new Error(
          `${target.label.replace(/ detail$/iu, '')} has a look of its own here. Say under “Looks and rules” what comes next, and leave this step out.`,
        );
      const { stages, buttons, listButtons } = target.page;
      const takes = new Set(
        rows(design, 'operations')
          .filter(
            (one) =>
              active(one) &&
              ((one.lineStock as Row | undefined)?.host as Row | undefined)
                ?.entity === typeOf(place, part.on),
          )
          // As the change that adds the button names it.
          .map((one) =>
            String(one.operationId).replace(':operation.', ':action.'),
          ),
      );
      const named = (asked: readonly StarterButton[]) =>
        asked.flatMap((button) =>
          [...listButtons, ...buttons]
            .filter((one) =>
              typeof button === 'string'
                ? same(one.label, button)
                : takes.has(one.id),
            )
            .slice(0, 1)
            .map(({ id }) => id),
        );
      const made = presentationMember([target], {
        kind: 'addPresentationRevision',
        surface: target.surfaceId,
        nextSteps: Object.entries(part.stages).flatMap(([label, said]) => {
          const stage = stages.find((one) => same(one.label, label));
          return stage ? [{ stage: stage.id, buttons: named(said) }] : [];
        }),
        buttons: named(part.goesTo ?? []).map((button) => ({
          button,
          goesTo: 'made',
        })),
      });
      return {
        ...made,
        revisionId: numberOf({ ...made, revisionId: null }),
      };
    }
    case 'tickedButton': {
      const offer = tickedOffer(design, place, part);
      let at = 0;
      return (
        offer &&
        tickedButtonMember(
          offer,
          {
            label: part.label,
            ticked: {
              action: offer.entry.operationId,
              together: offer.entry.ticked.together[0]!,
            },
          },
          () =>
            numberOf([
              offer.surface,
              offer.entry.operationId,
              part.label,
              at++,
            ]),
        )
      );
    }
    case 'paper': {
      const made = draftDocumentTemplate(
        paperOffers(design),
        DocumentTemplateDraftSchema.parse({
          kind: 'addDocumentTemplateRevision',
          entity: typeOf(place, part.on),
          templateEdit: filled(place, part.edit),
        }),
      );
      // The form gives a revision a random number; the same step sent twice
      // must be the same change, so here the number comes from the content.
      const { revisionId, ...content } = made;
      const digest = createHash('sha256')
        .update(
          canonicalize([
            content as never,
            rows(design, 'documentTemplateRevisions').length,
          ]),
        )
        .digest('hex');
      return {
        ...made,
        revisionId: `${revisionId.slice(0, -36)}${[8, 4, 4, 4, 12]
          .map((size, index, sizes) => {
            const from = sizes
              .slice(0, index)
              .reduce((sum, one) => sum + one, 0);
            return digest.slice(from, from + size);
          })
          .join('-')}`,
      };
    }
  }
}

export const membersOfChange = (change: unknown): readonly Row[] => {
  const set = change as { kind?: unknown; patches?: unknown };
  return set.kind === 'changeSet' && Array.isArray(set.patches)
    ? (set.patches as Row[])
    : [set as Row];
};

export type StarterDraft =
  | { readonly members: readonly Row[]; readonly design: Design }
  | { readonly refusal: string };

/** One change put on a design, or the sentence that says why it cannot be. */
export function putOnDesign(design: Design, change: unknown): StarterDraft {
  const parsed = parseCustomizationPatch(change);
  if (parsed.status !== 'parsed')
    return {
      refusal:
        parsed.status === 'invalid' ? parsed.issues.join(' ') : parsed.message,
    };
  const applied = applyCustomizationPatches(
    design as Record<string, unknown>,
    [parsed.patch],
    undefined,
    true,
  );
  return applied.status === 'applied'
    ? {
        members: membersOfChange(parsed.patch),
        design: applied.authored as Design,
      }
    : { refusal: applied.message };
}

const NOT_OFFERED =
  'The design has changed, so this step no longer fits. What it would add can be drafted on its own form below.';

/** The parts of a step that are not there yet, put on the design in order. */
export function draftStarterParts(
  design: Design,
  place: StarterPlace,
  parts: readonly StarterPart[],
): StarterDraft {
  let at = design;
  const members: Row[] = [];
  for (const part of partsNow(place.live, parts)) {
    if (starterPartThere(at, place, part)) continue;
    let change: unknown;
    try {
      change = drafted(at, place, part);
    } catch (error) {
      return { refusal: (error as Error).message };
    }
    if (!change) return { refusal: NOT_OFFERED };
    const put = putOnDesign(at, change);
    if ('refusal' in put) return put;
    members.push(...put.members);
    at = put.design;
  }
  return { members, design: at };
}

/** A posting's own shape, and what a part of an engine writes, are worked out
 * when it is recorded: not compared. */
const bytes = (change: Row): string =>
  canonicalize(
    Object.fromEntries(
      Object.entries(change).filter(
        ([key]) => key !== 'shape' && key !== 'writes',
      ),
    ) as never,
  );

/**
 * The two record types a part makes, read back from the change that made them
 * (`change` begins with them): the first is settled against the part's target
 * by the second, in the way this part does it. A form drafts such a pair one
 * time only, so it cannot be drafted again to compare.
 */
export function starterPartMadeBy(
  place: StarterPlace,
  part: StarterPart,
  change: unknown,
): boolean {
  if (part.form !== 'settlement' && part.form !== 'refund') return true;
  const members = membersOfChange(change);
  const [entity, uses] = starterPartMakes(place, part);
  const against = typeOf(
    place,
    part.form === 'refund' ? part.credit : part.target,
  );
  const links = (from: string | undefined, to: string | undefined) =>
    members.some(
      (one) =>
        one.kind === 'addLink' && one.entity === from && one.target === to,
    );
  if (!links(uses, entity) || !links(uses, against)) return false;
  const lined = members.some(
    (one) => one.kind === 'addLineTable' && one.entity === entity,
  );
  if (part.form === 'refund') return !lined;
  // A credit names what it takes back on lines; money that is paid has none.
  return (
    lined &&
    (part.creditRole === CREDIT_INVOICE_LINES
      ? links(entity, against)
      : members.some(
          (one) =>
            one.kind === 'declareOpenItemPosting' &&
            one.entity === entity &&
            Array.isArray(one.allowedRoleIds) &&
            one.allowedRoleIds.includes(part.creditRole),
        ))
  );
}

/**
 * What the parts still have to add, to be looked for in saved changes; null
 * when nothing is left or it cannot be drafted. It hangs on the design alone,
 * so it is worked out once for all the changes that wait.
 */
export function starterPartsLeft(
  design: Design,
  place: StarterPlace,
  parts: readonly StarterPart[],
): readonly string[] | null {
  const mine = draftStarterParts(design, place, parts);
  if ('refusal' in mine || !mine.members.length) return null;
  const left: string[] = [];
  for (const member of mine.members) {
    const parsed = parseCustomizationPatch(member);
    if (parsed.status !== 'parsed') return null;
    left.push(bytes(preparePatchForRecording(parsed.patch) as unknown as Row));
  }
  return left;
}

/** The members of a saved change, as `starterPartsLeft` writes them. */
export const savedMembers = (change: unknown): ReadonlySet<string> =>
  new Set(membersOfChange(change).map(bytes));
