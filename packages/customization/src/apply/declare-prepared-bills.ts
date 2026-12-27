import type { SingleCustomizationPatch } from '../patch.js';
import { placeEngineButtons, removeEngineButtons } from './engine-buttons.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  refusal,
} from './shared.js';

/**
 * REPEAT-BILL-1: the draft invoices of a record type's price rules may be
 * prepared on the day they are due. The member writes one word on the bindings
 * of the rules its one Generate charges drafts, and takes it off again. It adds
 * no action, permission or price, and it starts nothing: a daily run also needs
 * an owner's own signed permission (SCHED-3A).
 */
const draftsOf = (plan: Json) =>
  (plan.bindings as Json | undefined)?.drafts as Json | undefined;
const target = (value: unknown) =>
  (value as { targetId?: unknown } | undefined)?.targetId;

/** Every record type an owner built whose price rules draft its charges. */
export function preparedBillsHosts(definition: Readonly<Json>) {
  const rows = (key: string) => (definition[key] ?? []) as readonly Json[];
  // The record whose Generate drafts it: a line's is that of its record.
  const billedBy = (plan: Json) => {
    const within = draftsOf(plan)?.within as Json | undefined;
    return within
      ? target(
          rows('relations').find((r) => r.relationId === within.relationId)
            ?.targetEntity,
        )
      : target(
          rows('queries').find(
            (q) => q.queryId === (plan.bindings as Json).quoteQueryId,
          )?.sourceEntity,
        );
  };
  return rows('entities')
    .filter(
      (entity) =>
        entity.lifecycle !== 'retired' && isTenantId(String(entity.entityId)),
    )
    .flatMap((entity) => {
      const plans = rows('billingPlans').filter(
        (plan) => draftsOf(plan) && billedBy(plan) === entity.entityId,
      );
      const document = draftsOf(plans[0] ?? {})?.documentEntityId;
      return plans.length
        ? [
            {
              entityId: String(entity.entityId),
              label: String(entity.label),
              documentEntityId: String(document),
              invoice: String(
                rows('entities').find((e) => e.entityId === document)?.label,
              ),
              plans,
              prepared: plans.some((p) => draftsOf(p)!.prepared !== undefined),
            },
          ]
        : [];
    });
}

export function applyPreparedBills(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declarePreparedBills' }>,
): Outcome | null {
  const fail = (sentence: string) =>
    refusal('CUSTOMIZE_PREPARED_BILLS_INVALID', sentence);
  const host = preparedBillsHosts(authored).find(
    ({ entityId }) => entityId === patch.entity,
  );
  if (!host)
    return fail(
      `Choose a record type you built whose price rule drafts its charges on an invoice (${patch.entity}).`,
    );
  if (host.prepared === (patch.prepare === 'whenDue'))
    return fail(
      host.prepared
        ? `The invoices of ${host.label} are prepared on the day they are due already.`
        : `The invoices of ${host.label} are not prepared by themselves, so there is nothing to take off.`,
    );
  const ours = new Set(host.plans);
  const { documentEntityId } = host;
  authored.billingPlans = list(authored, 'billingPlans').map((plan) => {
    if (!ours.has(plan)) return plan;
    const drafts = { ...draftsOf(plan) };
    delete drafts.prepared;
    return {
      ...plan,
      bindings: {
        ...(plan.bindings as Json),
        drafts: {
          ...drafts,
          ...(patch.prepare === 'whenDue' && { prepared: 'whenDue' }),
        },
      },
    };
  });
  if (patch.prepare === 'whenDue')
    placeEngineButtons(authored, documentEntityId, [{ action: 'prepareDue' }]);
  // Another record type may still be prepared onto the same invoices.
  else if (
    !preparedBillsHosts(authored).some(
      (other) => other.prepared && other.documentEntityId === documentEntityId,
    )
  )
    removeEngineButtons(authored, documentEntityId, ['prepareDue']);
  return null;
}

/** What the approver reads when it is added or taken off. */
export function preparedBillsSentences(from: Json, to: Json): string[] {
  const before = new Map(
    preparedBillsHosts(from).map((host) => [host.entityId, host.prepared]),
  );
  return preparedBillsHosts(to).flatMap(
    ({ entityId, label, invoice, prepared }) =>
      prepared === (before.get(entityId) ?? false)
        ? []
        : prepared
          ? [
              `Prepares the draft “${invoice}” of each “${label}” when a price rule says it is due, one for each period, also for periods that were missed. A person does this with the button “Prepare what is due” above the list of “${invoice}”. A daily run can do it at one hour of the day, in the name of an owner who has given it their own permission, with that owner’s rights and in that company only; until an owner does, nothing is prepared by itself. What is due after that hour is prepared the next day.`,
              `What was invoiced never changes. A new price list reaches a running “${label}” only when a person generates its charges on that record.`,
              `Under “Save a list view” stand the lists “Ready to check”, “Not prepared” and “Daily run”, to be added and changed like any other list. A person checks every draft there, ticks some and issues them. Nothing is issued, sent or posted without that.`,
            ]
          : [
              `No longer prepares the draft “${invoice}” of “${label}” by itself. Drafts that stand already stay. A person generates the charges from now on.`,
            ],
  );
}
