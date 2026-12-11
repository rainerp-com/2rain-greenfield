import { CanonicalIdSchema } from '@north-star/canonical-model';
import { z } from 'zod';
import { declaredListSurface } from './report-revision.js';

/**
 * ACCT-AP-AGING-1: one Customize member that turns on the balances page for
 * a counterparty in either direction: what each customer owes the business
 * (receivable) or what the business owes each supplier (payable), with the
 * aging bands, the overdue view and the drill-through to each open item.
 *
 * The member names only the counterparty record type, the direction and the
 * page label. Applying it derives the rest from the package: the
 * counterparty's operational List and its title column, and EVERY declared
 * open item of that direction whose counterparty link targets that record
 * type, each read through its own generated List. A population that would
 * leave one declared source out is never written, so a page can never
 * silently under-state a balance; one of the other direction never enters
 * (the compiler's binder checks both again).
 *
 * The page is a contextual List beside the counterparty's List, so the
 * business keeps its plain supplier or customer List. Its aggregate read is
 * its own permission (the release's policy binding), granted like a report.
 */
export const DeclareAccountBalancesSchema = z.strictObject({
  kind: z.literal('declareAccountBalances'),
  /** The counterparty record type: a customer, a supplier, or both. */
  counterparty: CanonicalIdSchema,
  direction: z.enum(['receivable', 'payable']),
  label: z.string().trim().min(1).max(120),
});
export type DeclareAccountBalances = z.infer<
  typeof DeclareAccountBalancesSchema
>;

type Json = Record<string, unknown>;
const rows = (authored: Json, key: string): Json[] =>
  Array.isArray(authored[key]) ? (authored[key] as Json[]) : [];
const targetOf = (value: unknown) =>
  value && typeof value === 'object'
    ? ((value as Json).targetId as string | undefined)
    : undefined;
const live = (row: Json) => (row.lifecycle ?? 'active') === 'active';

/** The refusal of a second page (upgrade replay reads it as a collision). */
export const ACCOUNT_BALANCES_DECLARED =
  'This counterparty already has its balances page in this direction.';

/** The page's ID: one per counterparty and direction. */
export function accountBalancesSurfaceId(
  counterparty: string,
  direction: DeclareAccountBalances['direction'],
) {
  const [namespace = '', local = ''] = counterparty.split(':');
  const name = local
    .split('.')
    .slice(1)
    .join('_')
    .replace(/^custom_/u, '');
  return `${namespace}:surface.custom_${name}_${direction}_balances`;
}

/** An unfiltered, active, record-grain List over one record type. */
function generatedList(authored: Json, entityId: string) {
  return rows(authored, 'queries').find(
    (q) =>
      live(q) &&
      q.queryType === 'list' &&
      q.tier === 'q0' &&
      !q.readModel &&
      !q.filter &&
      targetOf(q.sourceEntity) === entityId &&
      (!Array.isArray(q.parameters) ||
        (q.parameters as Json[]).every(
          (p) =>
            p.parameterId ===
            ((q.legalEntityScope as Json | undefined)?.operand as Json)
              ?.parameterId,
        )),
  );
}

/** Apply the member, or name the problem (CUSTOMIZE_OPEN_ITEM_CONFLICT). */
export function applyDeclareAccountBalances(
  authored: Json,
  patch: DeclareAccountBalances,
): string | null {
  const counterparty = rows(authored, 'entities').find(
    (e) => e.entityId === patch.counterparty && live(e),
  );
  if (!counterparty) return 'Choose a record type for the counterparty.';
  const surfaceId = accountBalancesSurfaceId(
    patch.counterparty,
    patch.direction,
  );
  const surfaces = rows(authored, 'surfaces');
  if (surfaces.some((s) => s.surfaceId === surfaceId))
    return ACCOUNT_BALANCES_DECLARED;
  const partyQuery = generatedList(authored, patch.counterparty);
  const owner = surfaces.find(
    (s) =>
      live(s) &&
      s.archetype === 'list' &&
      !s.report &&
      !s.measure &&
      !s.openItemAccount &&
      (s.workspace as Json | undefined)?.membership === 'operational' &&
      targetOf(s.dataSource) === partyQuery?.queryId,
  );
  const title = (
    (owner?.list as Json | undefined)?.columns as Json[] | undefined
  )?.find((c) => c.role === 'title')?.field as string | undefined;
  if (!partyQuery || !owner || !title)
    return 'The counterparty needs its List with a name column.';
  const relations = rows(authored, 'relations');
  const items = rows(authored, 'openItems').filter(
    (item) =>
      item.direction === patch.direction &&
      relations.some(
        (r) =>
          live(r) &&
          r.relationId === item.counterpartyRelationId &&
          targetOf(r.targetEntity) === patch.counterparty,
      ),
  );
  if (!items.length)
    return patch.direction === 'payable'
      ? 'No supplier bill, credit or payment links to this record type yet.'
      : 'No customer charge, credit or payment links to this record type yet.';
  const sourceQueryIds: string[] = [];
  for (const item of items) {
    const list = generatedList(authored, String(item.entityId));
    if (!list) return 'Every open item of this direction needs its List.';
    sourceQueryIds.push(String(list.queryId));
  }
  const surface = declaredListSurface(
    authored as unknown as Parameters<typeof declaredListSurface>[0],
    owner,
    surfaceId,
    patch.label,
    'active',
    String(owner.surfaceId),
    {
      openItemAccount: {
        version: 'open-item-account/v1',
        direction: patch.direction,
        counterpartyEntityId: patch.counterparty,
        titleFieldId: title,
        partyQueryId: String(partyQuery.queryId),
        sourceQueryIds,
      },
    },
  );
  if (!surface) return 'The counterparty List has no content to show.';
  surfaces.push(surface);
  return null;
}
