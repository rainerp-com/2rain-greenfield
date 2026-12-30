import { comparisonKey } from '../../canonical-model/src/receipt-comparison.js';
/**
 * STARTER-INSTALL-1: a starter is data, an ordered list of the choices a
 * person makes on the Builder's own forms. This module turns one step into
 * exactly those choices, and reads a saved change back as the step it is.
 * It drafts nothing and grants nothing: the choices go through the same
 * preview, save, review and approval as any other the Builder makes.
 */
import { LINE_STOCK_SENTENCES } from './apply/line-stock.js';
import { slug, lineTableEntityId, recordTypeEntityId } from './apply/shared.js';
import { takesAtCost } from './line-stock.js';
import {
  draftLinkedDocument,
  draftReceiptPayable,
  draftSettlement,
  type StaffChargeChoice,
} from './linked-document-draft.js';
import {
  draftStarterParts,
  membersOfChange,
  partsNow,
  putOnDesign,
  savedMembers,
  starterPartMadeBy,
  starterPartMakes,
  starterPartsLeft,
  starterPartThere,
  type StarterDraft,
  type StarterPart,
  type StarterPlace,
} from './starter-parts.js';
import type { StaffLineColumn } from '../../canonical-model/src/record-members.js';

/** An installed record type, or one an earlier step of the starter creates. */
export type StarterTarget =
  | { readonly type: string }
  | { readonly step: string; readonly part?: 'invoice' };

interface StarterStepBase {
  readonly id: string;
  /** One plain sentence on what the step adds. */
  readonly about: string;
  /** The record type's name; a person may change it. */
  readonly name: string;
}

export type StarterStep = StarterStepBase &
  (
    | {
        readonly kind: 'record';
        readonly header: StarterTarget & { readonly label: string };
        readonly lines: string;
        readonly quantity: string;
        readonly columns?: readonly StaffLineColumn[];
        /** The name of each line's link to an item. */
        readonly item: string;
        readonly stock:
          'supply' | 'receiveAgainstSupplyWithCost' | 'demandAndTakeWithCost';
        readonly invoice?: {
          readonly name: string;
          readonly amount: string;
          readonly prefix: string;
        };
      }
    | {
        readonly kind: 'bill';
        readonly prefix: string;
        /** The step whose lines are billed. */
        readonly receipt: string;
        /** Installed record types: who bills, and what each line names. */
        readonly account: string;
        readonly item: string;
        /** Where the agreed price and its supplier are read. */
        readonly compare: {
          readonly step: string;
          readonly account: string;
          readonly price: string;
        };
      }
    | {
        readonly kind: 'settlement';
        /** The record that applies a payment to a document. */
        readonly second: string;
        readonly prefix: string;
        readonly settles: StarterTarget;
      }
    /**
     * STARTER-2: what the step adds to records that are there, part by part.
     * Only a step that makes record types (`second`, `prefix`) can be renamed.
     */
    | {
        readonly kind: 'parts';
        readonly second?: string;
        readonly prefix?: string;
        /** BILL-FIRST-1: its name is that of a record type it makes, so a
         * person may give it another one. */
        readonly named?: true;
        /** What the second name is of. */
        readonly secondLabel?: string;
        /** Another way of working: a company takes it on purpose, so it is
         * never ticked for it. */
        readonly choice?: true;
        /** The steps whose records its parts name. */
        readonly needs: readonly string[];
        /** It has to come before this step; once that is live it is left out. */
        readonly before?: string;
        /** Its change is reviewed by itself, never together with others. */
        readonly alone?: true;
        readonly parts: readonly StarterPart[];
      }
  );
type PartsStep = Extract<StarterStep, { kind: 'parts' }>;
const makesTypes = (step: PartsStep) =>
  step.named === true || step.second !== undefined;

export interface StarterDefinition {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  /** The installed record type whose Builder installs it. */
  readonly on: string;
  readonly steps: readonly StarterStep[];
}

/** What a person may change in a step: its names and its number prefix. */
export interface StarterNames {
  readonly name: string;
  /** The second record type a step creates (an invoice, a payment's use). */
  readonly second?: string;
  readonly prefix?: string;
}

/** The record types each live step created, in the order it created them. */
export type StarterLive = ReadonlyMap<string, readonly string[]>;

/**
 * The steps the signed-in Builder can take: each is one of its own forms. The
 * others are closed there, as the parts they are made of are.
 */
export const builderStarter = (
  starter: StarterDefinition,
): StarterDefinition => ({
  ...starter,
  steps: starter.steps.filter((step) => step.kind !== 'parts'),
});

/** The Builder's own choices for one step (its form, already filled in). */
export interface StarterChoices {
  readonly label: string;
  readonly fieldType: 'text' | 'exactDecimal';
  readonly document?: Parameters<typeof draftLinkedDocument>[4];
  readonly charge?: StaffChargeChoice;
  readonly receipt?: {
    readonly target: string;
    readonly prefix: string;
    readonly applicationLabel: string;
  };
}

export function starterNames(step: StarterStep): StarterNames {
  if (step.kind === 'record')
    return step.invoice
      ? {
          name: step.name,
          second: step.invoice.name,
          prefix: step.invoice.prefix,
        }
      : { name: step.name };
  if (step.kind === 'parts')
    return {
      name: step.name,
      ...(step.second !== undefined && { second: step.second }),
      ...(step.prefix !== undefined && { prefix: step.prefix }),
    };
  return step.kind === 'bill'
    ? { name: step.name, prefix: step.prefix }
    : { name: step.name, second: step.second, prefix: step.prefix };
}

/** The steps a step links to; it opens once every one of them is live. */
export function starterLinks(step: StarterStep): readonly string[] {
  if (step.kind === 'parts') return step.needs;
  const targets =
    step.kind === 'record'
      ? [step.header]
      : step.kind === 'settlement'
        ? [step.settles]
        : [{ step: step.receipt }, { step: step.compare.step }];
  return [
    ...new Set(targets.flatMap((one) => ('step' in one ? [one.step] : []))),
  ];
}

const memberId = (entity: string, kind: 'field' | 'relation', label: string) =>
  entity.replace(':entity.', `:${kind}.`) + '_' + slug(label);

/**
 * The Builder choices of a step under the names a person gave it, or null
 * while a step it links to is not live. Nothing else can be varied here.
 */
export function starterChoices(
  namespace: string,
  step: StarterStep,
  names: StarterNames,
  live: StarterLive,
): StarterChoices | null {
  const installed = (type: string) => `${namespace}:entity.${type}`;
  const resolve = (target: StarterTarget) =>
    'type' in target
      ? installed(target.type)
      : live.get(target.step)?.[target.part === 'invoice' ? 1 : 0];
  if (step.kind === 'parts') return null;
  const label = names.name.trim();
  const second = names.second?.trim() ?? '';
  const prefix = names.prefix?.trim() ?? '';
  if (step.kind === 'settlement') {
    const target = resolve(step.settles);
    return target
      ? {
          label,
          fieldType: 'text',
          receipt: { target, prefix, applicationLabel: second },
        }
      : null;
  }
  if (step.kind === 'bill') {
    const receipt = resolve({ step: step.receipt });
    const order = resolve({ step: step.compare.step });
    if (!receipt || !order) return null;
    return {
      label,
      fieldType: 'text',
      charge: {
        target: lineTableEntityId(receipt),
        account: installed(step.account),
        product: installed(step.item),
        prefix,
        comparison: {
          orderAccountRelationId: memberId(
            order,
            'relation',
            step.compare.account,
          ),
          orderUnitPriceFieldId: memberId(
            lineTableEntityId(order),
            'field',
            step.compare.price,
          ),
        },
      },
    };
  }
  const header = resolve(step.header);
  if (!header) return null;
  return {
    label,
    fieldType: 'exactDecimal',
    document: {
      linesLabel: step.lines,
      valueLabel: step.quantity,
      ...(step.columns && { columns: step.columns }),
      headerReference: { target: header, label: step.header.label },
      reference: { target: installed('item'), label: step.item },
      stock: step.stock,
      ...(step.invoice && {
        invoice: {
          label: second,
          amountLabel: step.invoice.amount,
          prefix,
        },
      }),
    },
  };
}

type Member = Readonly<Record<string, unknown>>;

/** The record types a saved change creates, by the IDs it gives them. */
export function createdRecordTypes(
  namespace: string,
  change: unknown,
): readonly { readonly entityId: string; readonly label: string }[] {
  return membersOf(change).flatMap((member) =>
    member.kind === 'addRecordType' && typeof member.label === 'string'
      ? [
          {
            label: member.label,
            // A recorded change may carry the identity chosen when it was
            // drafted (FIELD-ID-CHOICE-1); it is the one that goes live.
            entityId: recordTypeEntityId(
              namespace,
              member.label,
              typeof member.key === 'string' ? member.key : undefined,
            ),
          },
        ]
      : [],
  );
}

function membersOf(change: unknown): readonly Member[] {
  const set = change as { kind?: unknown; patches?: unknown } | null;
  return set?.kind === 'changeSet' && Array.isArray(set.patches)
    ? set.patches.filter((m): m is Member => typeof m === 'object' && !!m)
    : [];
}

/**
 * The names a saved change gives `step`, or null when it is not that step
 * under any names: the links, line fields, stock action, billing and
 * settlement targets the step fixes must be read back from the saved change.
 * It does not compare number formats, extra columns, the stock limit,
 * progress, entered units or the invoice's amount label, so a person's own
 * design with the same links and labels can read as the step.
 */
export function savedStarterStep(
  namespace: string,
  step: StarterStep,
  change: unknown,
  live: StarterLive,
): StarterNames | null {
  const members = membersOf(change);
  const created = createdRecordTypes(namespace, change);
  const expected = starterNames(step);
  if (created.length !== (expected.second === undefined ? 1 : 2)) return null;
  // STARTER-2: another step in the same change may add to records of its own;
  // only what is said of the record types made here says which step it is.
  const mine = new Set(
    created.flatMap(({ entityId }) => [entityId, lineTableEntityId(entityId)]),
  );
  const own = members.filter((m) => mine.has(String(m.entity)));
  const items = own.filter((m) => m.kind === 'declareOpenItem');
  const prefix = (items[0]?.numbering as { prefix?: unknown } | undefined)
    ?.prefix;
  if (
    items.length !== (expected.prefix === undefined ? 0 : 1) ||
    (expected.prefix !== undefined && typeof prefix !== 'string')
  )
    return null;
  const names: StarterNames = {
    name: created[0]!.label,
    ...(expected.second !== undefined && { second: created[1]!.label }),
    ...(typeof prefix === 'string' && { prefix }),
  };
  const choices = starterChoices(namespace, step, names, live);
  if (!choices) return null;
  const entity = created[0]!.entityId;
  const line = lineTableEntityId(entity);
  const link = (from: string, target: string, label?: string) =>
    members.some(
      (m) =>
        m.kind === 'addLink' &&
        m.entity === from &&
        m.target === target &&
        (label === undefined || m.label === label),
    );
  const { document, charge, receipt } = choices;
  // STARTER-2: a credit of the same documents has lines; a payment has none.
  if (receipt)
    return link(created[1]!.entityId, entity) &&
      link(created[1]!.entityId, receipt.target) &&
      !own.some((m) => m.kind === 'addLineTable')
      ? names
      : null;
  if (charge) {
    const posting = own.find((m) => m.kind === 'declareOpenItemPosting');
    const compared = posting?.receiptComparison as
      StaffChargeChoice['comparison'] | undefined;
    return link(entity, charge.account) &&
      link(line, charge.target) &&
      link(line, charge.product!) &&
      compared !== undefined &&
      comparisonKey(compared) === comparisonKey(charge.comparison!)
      ? names
      : null;
  }
  if (!document) return null;
  const table = members.find(
    (m) => m.kind === 'addLineTable' && m.entity === entity,
  );
  const fields = Array.isArray(table?.fields)
    ? (table.fields as Member[]).map((f) => f.label)
    : [];
  // An arrival says it of the orders it is received against.
  const counted =
    document.stock === 'receiveAgainstSupplyWithCost'
      ? document.headerReference!.target
      : entity;
  const flow = members.find(
    (m) => m.kind === 'declareItemFlow' && m.recordType === counted,
  );
  const received = own.find(
    (m) => m.kind === 'declareLifecycle' && m.receiveStock,
  )?.receiveStock as Member | undefined;
  const taken = members.find(
    (m) => m.kind === 'declareLineStock' && m.recordType === entity,
  );
  const billed = members.some(
    (m) =>
      m.kind === 'declareDocumentGeneration' &&
      mine.has(String((m.target as Member | undefined)?.document)),
  );
  const stock =
    document.stock === 'supply'
      ? flow?.direction === 'supply' && !received && !taken
      : document.stock === 'demandAndTakeWithCost'
        ? flow?.direction === 'demand' && taken?.costing === 'withCost'
        : flow?.direction === 'supply' && received?.unitCost !== undefined;
  return stock &&
    billed === !!document.invoice &&
    table?.label === document.linesLabel &&
    [
      document.valueLabel,
      ...(document.columns ?? []).map((column) => column.label),
    ].every((label, index) => fields[index + 1] === label) &&
    link(
      entity,
      document.headerReference!.target,
      document.headerReference!.label,
    ) &&
    link(line, document.reference!.target, document.reference!.label)
    ? names
    : null;
}

/**
 * STARTER-2: one change may carry several steps, each beginning with the
 * record types it makes. The whole change first, then every such stretch.
 */
function stretches(change: unknown, types: number): readonly unknown[] {
  const members = membersOf(change);
  const starts = members.flatMap((member, index) =>
    member.kind === 'addRecordType' ? [index] : [],
  );
  if (starts.length <= types) return [change];
  return [
    change,
    ...starts.flatMap((start, index) =>
      index + types > starts.length
        ? []
        : [
            {
              kind: 'changeSet',
              patches: members.slice(start, starts[index + types]),
            },
          ],
    ),
  ];
}

/** A saved change this progress may read, with what became of it. */
export interface StarterChange {
  readonly patchId: string;
  readonly change: unknown;
  /** Its approval was switched on and the switch verified. */
  readonly live: boolean;
  /** The signed-in person's own latest review request for it, if any. */
  readonly request?: { readonly status: string; readonly sentence: string };
}

export type StarterState =
  /** A step it links to is not live yet. */
  | 'closed'
  /** Ready to preview. */
  | 'open'
  /** Saved by this person, not sent for review. */
  | 'saved'
  /** Sent; the staff worker or an approver acts next. */
  | 'waiting'
  /** Prepared: an approval on Decisions comes next. */
  | 'decision'
  /** Its last request ended without going live; it may be sent again. */
  | 'refused'
  /** It had to come before a step that is live now. */
  | 'passed'
  | 'live';

export interface StarterStepProgress {
  readonly id: string;
  readonly about: string;
  readonly state: StarterState;
  /** The names in use: live, sent, saved, else the starter's own. */
  readonly names: StarterNames;
  /** What the second record type is, where the step creates one. */
  readonly secondLabel?: string;
  /** Its names can be changed; without it only the step can be taken. */
  readonly renames: boolean;
  /** It is reviewed by itself. */
  readonly alone?: true;
  /** Another way of working: ticked by nobody but a person. */
  readonly choice?: true;
  /** What the step waits for, or why it stopped. */
  readonly reason?: string;
  readonly patchId?: string;
}

const REQUEST_STATES: Readonly<Record<string, StarterState>> = {
  REQUESTED: 'waiting',
  PREPARING: 'waiting',
  PREPARED: 'decision',
  APPROVED: 'waiting',
  // A verified switch whose record types are gone from the application.
  LIVE: 'refused',
};

/**
 * Where each step is, worked out from the application's record types and the
 * saved changes alone. A step is live only when a change that is exactly
 * that step was switched on, verified, and every record type it created is
 * still active. `changes` are newest first.
 */
export function starterProgress(
  namespace: string,
  starter: StarterDefinition,
  active: ReadonlyMap<string, string>,
  changes: readonly StarterChange[],
  /** The live design; without it no step made of parts is judged. */
  design?: Readonly<Record<string, unknown>>,
): { readonly steps: readonly StarterStepProgress[]; live: StarterLive } {
  const live = new Map<string, readonly string[]>();
  const label = new Map<string, string>();
  const read = new Map<unknown, ReadonlySet<string>>();
  const membersIn = (change: unknown) => {
    const members = read.get(change) ?? savedMembers(change);
    read.set(change, members);
    return members;
  };
  const chosen = new Set(
    starter.steps.flatMap((one) =>
      one.kind === 'parts' && one.choice ? [one.id] : [],
    ),
  );
  const steps = starter.steps.map((step): StarterStepProgress => {
    const shared = {
      id: step.id,
      about: step.about,
      renames: step.kind !== 'parts' || makesTypes(step),
      ...(step.kind === 'parts' && step.alone && { alone: true as const }),
      // What goes with such a step is one too, until that step is taken.
      ...((chosen.has(step.id) ||
        starterLinks(step).some((id) => chosen.has(id) && !live.has(id))) && {
        choice: true as const,
      }),
      ...(starterNames(step).second !== undefined && {
        secondLabel:
          (step.kind === 'parts' && step.secondLabel) ||
          (step.kind === 'settlement' || step.kind === 'parts'
            ? 'Payment application record name'
            : 'Invoice record name'),
      }),
    };
    label.set(step.id, step.name);
    const missing = starterLinks(step).filter((id) => !live.has(id));
    if (missing.length)
      return {
        ...shared,
        state: 'closed',
        names: starterNames(step),
        reason: opensOnce(missing.map((id) => label.get(id)!)),
      };
    if (step.kind === 'parts') {
      const at = design
        ? partsProgress(
            namespace,
            starter,
            step,
            design,
            live,
            changes,
            membersIn,
          )
        : {
            shown: { state: 'closed' as const, reason: 'Not worked out here.' },
          };
      if (at.shown.state === 'live') live.set(step.id, at.made ?? []);
      return { ...shared, names: starterNames(step), ...at.shown };
    }
    const own: (StarterChange & { names: StarterNames })[] = [];
    for (const saved of changes) {
      const types = starterNames(step).second === undefined ? 1 : 2;
      const found = stretches(saved.change, types)
        .map((change) => ({
          change,
          names: savedStarterStep(namespace, step, change, live),
        }))
        .find((one) => one.names !== null);
      if (!found) continue;
      const names = found.names!;
      const created = createdRecordTypes(namespace, found.change);
      if (saved.live && created.every((one) => active.has(one.entityId))) {
        live.set(
          step.id,
          created.map((one) => one.entityId),
        );
        // A record type renamed since keeps its identity; show its name now.
        const [first, second] = created.map((one) => active.get(one.entityId)!);
        label.set(step.id, first!);
        return {
          ...shared,
          state: 'live',
          names: {
            ...names,
            name: first!,
            ...(second !== undefined && { second }),
          },
          patchId: saved.patchId,
        };
      }
      if (!saved.live) own.push({ ...saved, names });
    }
    const waits = costWaits(starter, step, design, label);
    // An open request outranks a newer draft: it is what is being decided.
    const state = (one: StarterChange): StarterState =>
      one.request ? (REQUEST_STATES[one.request.status] ?? 'refused') : 'saved';
    const shown =
      own.find((one) => ['waiting', 'decision'].includes(state(one))) ?? own[0];
    return shown
      ? {
          ...shared,
          state: state(shown),
          names: shown.names,
          patchId: shown.patchId,
          ...(shown.request && { reason: shown.request.sentence }),
        }
      : waits !== undefined
        ? {
            ...shared,
            state: 'closed',
            names: starterNames(step),
            reason: waits,
          }
        : { ...shared, state: 'open', names: starterNames(step) };
  });
  return { steps, live };
}

/**
 * Why a step that takes stock at its cost cannot be taken yet: nothing in the
 * design brings goods in at one (COST-HOME-1). It names the starter's own step
 * that does, or says in words what to add first.
 */
function costWaits(
  starter: StarterDefinition,
  step: StarterStep,
  design: Readonly<Record<string, unknown>> | undefined,
  label: ReadonlyMap<string, string>,
): string | undefined {
  if (
    step.kind !== 'record' ||
    step.stock !== 'demandAndTakeWithCost' ||
    !design ||
    takesAtCost(design)
  )
    return undefined;
  const brings = starter.steps.find(
    (one) =>
      one.kind === 'record' && one.stock === 'receiveAgainstSupplyWithCost',
  );
  return brings
    ? opensOnce([label.get(brings.id) ?? brings.name])
    : LINE_STOCK_SENTENCES.costSource;
}

const opensOnce = (names: readonly string[]): string =>
  `Opens once ${names.join(' and ')} ${names.length === 1 ? 'is' : 'are'} live.`;

/** Where a step made of parts is: in the live design, or in a saved change. */
function partsProgress(
  namespace: string,
  starter: StarterDefinition,
  step: PartsStep,
  design: Readonly<Record<string, unknown>>,
  live: StarterLive,
  changes: readonly StarterChange[],
  membersIn: (change: unknown) => ReadonlySet<string>,
): {
  readonly shown: Pick<StarterStepProgress, 'state'> &
    Partial<StarterStepProgress>;
  /** The record types it made. */
  readonly made?: readonly string[];
} {
  const place = (names: StarterNames): StarterPlace => ({
    namespace,
    live,
    names,
  });
  const usual = starterNames(step);
  const parts = partsNow(live, step.parts);
  const types = step.second === undefined ? 1 : 2;
  /** The names a saved change gives the types this step makes. */
  const given = (change: unknown): readonly StarterNames[] =>
    !makesTypes(step)
      ? [usual]
      : stretches(change, types).flatMap((one) => {
          const created = createdRecordTypes(namespace, one);
          const prefix = membersOf(one).find(
            (m) => m.kind === 'declareOpenItem',
          )?.numbering as { prefix?: string } | undefined;
          return created.length === types &&
            (step.prefix === undefined || prefix?.prefix)
            ? [
                {
                  name: created[0]!.label,
                  ...(step.second !== undefined && {
                    second: created[1]!.label,
                  }),
                  ...(step.prefix !== undefined && { prefix: prefix!.prefix! }),
                },
              ]
            : [];
        });
  let left: readonly string[] | null | undefined;
  /** A step that makes record types is read back from what it made. */
  const holds = ({ change }: StarterChange, names: StarterNames) => {
    if (step.named) {
      // Nothing of it is there yet, so it can be drafted again and compared.
      const mine = starterPartsLeft(design, place(names), parts);
      const saved = mine && membersIn(change);
      return !!saved && mine!.every((member) => saved.has(member));
    }
    if (step.second === undefined) {
      // Null is an answer too: it cannot be drafted, whatever waits.
      if (left === undefined)
        left = starterPartsLeft(design, place(names), parts);
      const saved = left && membersIn(change);
      return !!saved && left!.every((member) => saved.has(member));
    }
    return parts.every((part) => starterPartMadeBy(place(names), part, change));
  };
  if (!makesTypes(step)) {
    if (parts.every((part) => starterPartThere(design, place(usual), part)))
      return { shown: { state: 'live' } };
  } else
    for (const { change } of changes.filter((one) => one.live)) {
      const names = given(change).find((one) =>
        parts.every(
          (part) =>
            starterPartThere(design, place(one), part) &&
            starterPartMadeBy(place(one), part, change),
        ),
      );
      if (names)
        return {
          shown: { state: 'live', names },
          made: parts.flatMap((part) => starterPartMakes(place(names), part)),
        };
    }
  const later = starter.steps.find((one) => one.id === step.before);
  if (
    later?.kind === 'parts' &&
    partsNow(live, later.parts).every((part) =>
      starterPartThere(design, place(usual), part),
    )
  )
    return {
      shown: {
        state: 'passed',
        reason: `It has to come before ${later.name}, which is live.`,
      },
    };
  for (const saved of changes.filter((one) => !one.live)) {
    const names = given(saved.change).find((one) => holds(saved, one));
    if (names)
      return { shown: { state: 'saved', names, patchId: saved.patchId } };
  }
  return { shown: { state: 'open' } };
}

/**
 * How many steps are live for Today's link, from what went live alone; null
 * when there is nothing to offer: every step is live, or none is and people
 * have already made record types of their own.
 */
export function starterInvites(
  namespace: string,
  starter: StarterDefinition,
  changes: readonly StarterChange[],
): number | null {
  const active = new Map(
    changes
      .filter((one) => one.live)
      .flatMap((one) =>
        createdRecordTypes(namespace, one.change).map(
          (type) => [type.entityId, type.label] as const,
        ),
      ),
  );
  const { live } = starterProgress(namespace, starter, active, changes);
  return live.size === starter.steps.length || (!live.size && active.size)
    ? null
    : live.size;
}

/** Whether a saved change is any step of the starter, under any names. */
export function isStarterChange(
  namespace: string,
  starter: StarterDefinition,
  live: StarterLive,
  change: unknown,
): boolean {
  return starter.steps.some(
    (step) => savedStarterStep(namespace, step, change, live) !== null,
  );
}

const sameNames = (left: StarterNames, right: StarterNames) =>
  left.name.trim() === right.name.trim() &&
  (left.second ?? '').trim() === (right.second ?? '').trim() &&
  (left.prefix ?? '') === (right.prefix ?? '');

/**
 * One step under the names a person gave it, as the Builder's own choices,
 * or the one plain sentence that says why it cannot be previewed, saved or
 * sent now. `taken` is every record type ID the application holds.
 */
export function requestedStarterStep(
  namespace: string,
  starter: StarterDefinition,
  progress: ReturnType<typeof starterProgress>,
  taken: ReadonlySet<string>,
  request: { readonly step: string } & StarterNames,
): StarterChoices | { readonly refusal: string } {
  const asked = askedStep(namespace, starter, progress, taken, request);
  if ('refusal' in asked) return asked;
  return (
    starterChoices(namespace, asked.step, request, progress.live) ?? {
      refusal: 'Not open yet. A step it links to is not live.',
    }
  );
}

/** The step a request asks for, or why it cannot be taken now. */
function askedStep(
  namespace: string,
  starter: StarterDefinition,
  progress: ReturnType<typeof starterProgress>,
  taken: ReadonlySet<string>,
  request: { readonly step: string } & StarterNames,
): { readonly step: StarterStep } | { readonly refusal: string } {
  const step = starter.steps.find((one) => one.id === request.step);
  const at = progress.steps.find((one) => one.id === request.step);
  if (!step || !at)
    return { refusal: 'This step is not part of the starter app.' };
  if (at.state === 'passed') return { refusal: at.reason! };
  if (at.state === 'closed') return { refusal: 'Not open yet. ' + at.reason! };
  if (at.state === 'live')
    return { refusal: `This step is already live as ${at.names.name}.` };
  if (
    (at.state === 'waiting' || at.state === 'decision') &&
    !sameNames(at.names, request)
  )
    return {
      refusal: `This step was already sent for review as ${at.names.name}. Withdraw that request first to send it under another name.`,
    };
  const expected = starterNames(step);
  if (
    (expected.second === undefined) !== (request.second === undefined) ||
    (expected.prefix === undefined) !== (request.prefix === undefined)
  )
    return { refusal: 'Only the names and the number prefix can change.' };
  if (!at.renames)
    return sameNames(expected, request)
      ? { step }
      : { refusal: 'This step has no names to change.' };
  const given = [request.name, request.second].filter(
    (name): name is string => name !== undefined,
  );
  if (given.some((name) => !name.trim() || name.length > 80))
    return { refusal: 'Give each name between 1 and 80 characters.' };
  if (
    request.prefix !== undefined &&
    !/^[A-Z][A-Z0-9]{0,7}$/u.test(request.prefix)
  )
    return {
      refusal:
        'A number prefix starts with a capital letter and has up to 8 capital letters or digits.',
    };
  const ids = given.map((name) => recordTypeEntityId(namespace, name.trim()));
  if (new Set(ids).size !== ids.length)
    return { refusal: 'Give the two record types different names.' };
  for (const [index, id] of ids.entries())
    if (taken.has(id) || taken.has(lineTableEntityId(id)))
      return {
        refusal: `The name “${given[index]!.trim()}” is already used in this app. Choose another name.`,
      };
  return { step };
}

/** The change the Builder's own form drafts for a step's choices. */
export function draftStarterChoices(
  design: Readonly<Record<string, unknown>>,
  on: string,
  { label, fieldType, document, charge, receipt }: StarterChoices,
): unknown {
  return receipt
    ? draftSettlement(design, label, receipt)
    : charge
      ? draftReceiptPayable(design, label, {
          ...charge,
          prefix: charge.prefix ?? '',
          product: charge.product ?? '',
        })
      : document
        ? draftLinkedDocument(design, on, label, fieldType, document)
        : null;
}

/** Several steps as one change, or the sentence that says why not. */
export type StarterSet =
  | {
      readonly change: unknown;
      /** What each step in it does, for whoever reads and approves it. */
      readonly steps: readonly {
        readonly name: string;
        readonly about: string;
      }[];
    }
  | { readonly refusal: string };

/** Whether an invoice, bill, payment or credit counts under a prefix already. */
function numbersUnder(
  design: Readonly<Record<string, unknown>>,
  prefix: string,
): boolean {
  const numbers = new Set(
    ((design.openItems ?? []) as { numberFieldId?: unknown }[]).map(
      (item) => item.numberFieldId,
    ),
  );
  return (
    design.fields as { fieldId: unknown; numbering?: { prefix?: unknown } }[]
  ).some(
    (field) => field.numbering?.prefix === prefix && numbers.has(field.fieldId),
  );
}

/**
 * STARTER-2: the steps a person ticked, drafted one after another on the live
 * design by the functions behind the forms, as one change. Each must be open
 * by itself: a step that waits for another one here is refused.
 */
export function draftStarterSteps(
  namespace: string,
  starter: StarterDefinition,
  design: Readonly<Record<string, unknown>>,
  progress: ReturnType<typeof starterProgress>,
  taken: ReadonlySet<string>,
  requests: readonly ({ readonly step: string } & StarterNames)[],
): StarterSet {
  if (!requests.length) return { refusal: 'Tick at least one step.' };
  if (new Set(requests.map((one) => one.step)).size !== requests.length)
    return { refusal: 'A step is asked for twice.' };
  const order = (id: string) =>
    starter.steps.findIndex((step) => step.id === id);
  const names = new Set(taken);
  const steps: { name: string; about: string }[] = [];
  const members: Readonly<Record<string, unknown>>[] = [];
  let at = design;
  for (const request of [...requests].sort(
    (left, right) => order(left.step) - order(right.step),
  )) {
    const asked = askedStep(namespace, starter, progress, names, request);
    if ('refusal' in asked)
      return { refusal: `${request.name.trim()}: ${asked.refusal}` };
    const { step } = asked;
    if (step.kind === 'parts' && step.alone && requests.length > 1)
      return {
        refusal: `${step.name} is reviewed by itself. Take the other steps first, or this one alone.`,
      };
    if (request.prefix !== undefined && numbersUnder(at, request.prefix))
      return {
        refusal: `${request.name.trim()}: The number prefix ${request.prefix} is already used in this app. Choose another one.`,
      };
    let put: StarterDraft;
    if (step.kind === 'parts')
      put = draftStarterParts(
        at,
        { namespace, live: progress.live, names: request },
        step.parts,
      );
    else {
      const choices = starterChoices(namespace, step, request, progress.live);
      const change =
        choices &&
        draftStarterChoices(at, `${namespace}:entity.${starter.on}`, choices);
      put = change
        ? putOnDesign(at, change)
        : { refusal: 'The design has changed, so this step no longer fits.' };
    }
    if ('refusal' in put)
      return { refusal: `${request.name.trim()}: ${put.refusal}` };
    for (const made of createdRecordTypes(namespace, {
      kind: 'changeSet',
      patches: put.members,
    }))
      names.add(made.entityId);
    members.push(...put.members);
    steps.push({ name: request.name.trim(), about: step.about });
    at = put.design;
  }
  const change =
    members.length === 1 ? members[0] : { kind: 'changeSet', patches: members };
  return membersOfChange(change).length
    ? { change, steps }
    : { refusal: 'Everything these steps add is there already.' };
}
