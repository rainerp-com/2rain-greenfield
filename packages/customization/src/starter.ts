/**
 * STARTER-INSTALL-1: a starter is data, an ordered list of the choices a
 * person makes on the Builder's own forms. This module turns one step into
 * exactly those choices, and reads a saved change back as the step it is.
 * It drafts nothing and grants nothing: the choices go through the same
 * preview, save, review and approval as any other the Builder makes.
 */
import { slug, lineTableEntityId, recordTypeEntityId } from './apply/shared.js';
import type {
  StaffChargeChoice,
  draftLinkedDocument,
} from './linked-document-draft.js';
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
  );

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
  return step.kind === 'bill'
    ? { name: step.name, prefix: step.prefix }
    : { name: step.name, second: step.second, prefix: step.prefix };
}

/** The steps a step links to; it opens once every one of them is live. */
export function starterLinks(step: StarterStep): readonly string[] {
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
  const items = members.filter((m) => m.kind === 'declareOpenItem');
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
  if (receipt)
    return link(created[1]!.entityId, entity) &&
      link(created[1]!.entityId, receipt.target)
      ? names
      : null;
  if (charge) {
    const posting = members.find((m) => m.kind === 'declareOpenItemPosting');
    const compared = posting?.receiptComparison as
      StaffChargeChoice['comparison'] | undefined;
    return link(entity, charge.account) &&
      link(line, charge.target) &&
      link(line, charge.product!) &&
      compared?.orderAccountRelationId ===
        charge.comparison!.orderAccountRelationId &&
      compared.orderUnitPriceFieldId ===
        charge.comparison!.orderUnitPriceFieldId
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
  const flow = members.find((m) => m.kind === 'declareItemFlow');
  const received = members.find(
    (m) => m.kind === 'declareLifecycle' && m.receiveStock,
  )?.receiveStock as Member | undefined;
  const taken = members.find((m) => m.kind === 'declareLineStock');
  const billed = members.some((m) => m.kind === 'declareDocumentGeneration');
  const stock =
    document.stock === 'supply'
      ? flow?.direction === 'supply' && !received && !taken
      : document.stock === 'demandAndTakeWithCost'
        ? flow?.direction === 'demand' && taken?.costing === 'withCost'
        : flow?.direction === 'supply' &&
          flow.recordType === document.headerReference!.target &&
          received?.unitCost !== undefined;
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
  | 'live';

export interface StarterStepProgress {
  readonly id: string;
  readonly about: string;
  readonly state: StarterState;
  /** The names in use: live, sent, saved, else the starter's own. */
  readonly names: StarterNames;
  /** What the second record type is, where the step creates one. */
  readonly secondLabel?: string;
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
): { readonly steps: readonly StarterStepProgress[]; live: StarterLive } {
  const live = new Map<string, readonly string[]>();
  const label = new Map<string, string>();
  const steps = starter.steps.map((step): StarterStepProgress => {
    const shared = {
      id: step.id,
      about: step.about,
      ...(starterNames(step).second !== undefined && {
        secondLabel:
          step.kind === 'settlement'
            ? 'Payment application record name'
            : 'Invoice record name',
      }),
    };
    label.set(step.id, step.name);
    const missing = starterLinks(step).filter((id) => !live.has(id));
    if (missing.length)
      return {
        ...shared,
        state: 'closed',
        names: starterNames(step),
        reason: `Opens once ${missing.map((id) => label.get(id)!).join(' and ')} ${missing.length === 1 ? 'is' : 'are'} live.`,
      };
    const own: (StarterChange & { names: StarterNames })[] = [];
    for (const saved of changes) {
      const names = savedStarterStep(namespace, step, saved.change, live);
      if (!names) continue;
      const created = createdRecordTypes(namespace, saved.change);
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
      : { ...shared, state: 'open', names: starterNames(step) };
  });
  return { steps, live };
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
  const step = starter.steps.find((one) => one.id === request.step);
  const at = progress.steps.find((one) => one.id === request.step);
  if (!step || !at)
    return { refusal: 'This step is not part of the starter app.' };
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
  return (
    starterChoices(namespace, step, request, progress.live) ?? {
      refusal: 'Not open yet. A step it links to is not live.',
    }
  );
}
