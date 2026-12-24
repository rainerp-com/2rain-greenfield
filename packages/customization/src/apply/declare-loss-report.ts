import {
  lossReportFit,
  lossReportsOf,
} from '../../../canonical-model/src/loss-report.js';
import type { LossReportDefinition } from '../../../canonical-model/src/loss-report-schema.js';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  refusal,
} from './shared.js';

/**
 * LOST-UNIT-1A: "Report lost" on a record type. The member writes the five
 * names and nothing else; it adds no permission, action, account or price.
 */
export function applyLossReport(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareLossReport' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_LOSS_REPORT_INVALID', sentence);
  const entity = list(authored, 'entities').find(
    (one) => one.entityId === patch.entity,
  );
  if (!entity || entity.lifecycle === 'retired' || !isTenantId(patch.entity))
    return refuse(`Choose a record type you built (${patch.entity}).`);
  const type = String(entity.label);
  const others = lossReportsOf(authored).filter(
    (one) => one.entityId !== patch.entity || one.slotId !== patch.slot,
  );
  const had = lossReportsOf(authored).find((one) => !others.includes(one));
  if (patch.who === '-') {
    if (!had) return refuse(`${type} has no “Report lost” to take off.`);
    if (others.length) authored.lossReports = others;
    else delete authored.lossReports;
    return null;
  }
  const report: LossReportDefinition = {
    entityId: patch.entity,
    slotId: patch.slot,
    customerRelationId: patch.customer,
    priceFieldId: patch.price,
    ...(patch.who !== '*' && { roleKey: patch.who }),
  };
  if (
    report.roleKey !== undefined &&
    !list(authored, 'staffRoles').some((r) => r.roleKey === report.roleKey)
  )
    return refuse(`There is no staff role ${patch.who}; make the role first.`);
  if (had && JSON.stringify(sorted(had)) === JSON.stringify(sorted(report)))
    return refuse(`${type} has “Report lost” with these choices already.`);
  const fit = lossReportFit(authored, report);
  if ('missing' in fit)
    return refuse(
      `“Report lost” cannot work on ${type} yet. Missing: ${fit.missing.join(' ')}`,
    );
  authored.lossReports = [...others, report];
  return null;
}
const sorted = (report: LossReportDefinition) =>
  Object.entries(report).sort(([a], [b]) => (a < b ? -1 : 1));

/** What the approver reads when it is added, changed or taken off. */
export function lossReportSentences(from: Json, to: Json): string[] {
  const label = (id: string) =>
    String(
      list(to, 'entities').find((one) => one.entityId === id)?.label ?? id,
    );
  const name = (key: string, idKey: string, id: string) =>
    String(
      list(to, key).find((one) => one[idKey] === id)?.label ??
        id.split('.').at(-1)!.replaceAll('_', ' '),
    );
  const key = (r: LossReportDefinition) => `${r.entityId} ${r.slotId}`;
  const before = new Map(lossReportsOf(from).map((r) => [key(r), r]));
  const after = new Map(lossReportsOf(to).map((r) => [key(r), r]));
  return [
    ...[...after].flatMap(([id, r]) => {
      const was = before.get(id);
      if (was && JSON.stringify(sorted(was)) === JSON.stringify(sorted(r)))
        return [];
      const fit = lossReportFit(to, r);
      const unit = 'binding' in fit ? fit.binding.roleLabel : 'unit';
      const who =
        r.roleKey === undefined
          ? 'Anybody who has every right it needs may press it'
          : `Only people in the role “${name('staffRoles', 'roleKey', r.roleKey)}” may press it, and each needs every right it needs`;
      return [
        `“${label(r.entityId)}” gets “Report lost” for its “${unit}”. ${who}: to return the unit, to take stock out at cost and to issue the invoice. It adds no right.`,
        `One press, after a person read every figure: the booking and its rent end on the loss date; the unit leaves stock at its cost, from inventory to cost of sales; the record gets one line for it, at whatever stage it is; one invoice with the rent still owed and “${name('fields', 'fieldId', r.priceFieldId)}” of the unit is issued to the customer on that day. All of it, or none. The unit then shows as Lost and cannot be booked or handed out; later bookings of it stay and are marked as needing another unit.`,
        '“Undo loss report” voids that invoice, puts the unit back at the cost it left at and opens the booking again. It is refused when a payment or a credit rests on it.',
      ];
    }),
    ...[...before.values()]
      .filter((r) => !after.has(key(r)))
      .map(
        (r) =>
          `“${label(r.entityId)}” no longer has “Report lost”. Units that are lost stay lost, and a report made before can be undone only once this is added again.`,
      ),
  ];
}
