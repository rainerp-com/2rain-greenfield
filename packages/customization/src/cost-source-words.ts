/**
 * COST-HOME-1: in a release without the built-in receipts, bills and purchase
 * orders, what goods cost comes from the owner's own records that bring goods
 * in at a cost, and a costed action asks for the read of every one of them.
 * A new such record therefore takes something from a role that may not read
 * it. The approver reads which roles, and what, before their yes.
 */
import {
  choiceOfRecordMark,
  readsStockCost,
  type RoleChoice,
  sharedRecordPermissionId,
  STOCK_COST_UNSEEN_PERMISSION_ID,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import {
  costReads,
  documentStockDependencies,
  ownCostSources,
} from '../../compiler/src/document-stock-dependencies.js';

type Row = Record<string, unknown>;
type Model = VersionedNormalizedApplicationPackage;
interface Definition {
  readonly entities: readonly Row[];
  readonly operations?: readonly Row[];
  readonly staffRoles?:
    | readonly {
        readonly label: string;
        readonly choices?: readonly RoleChoice[] | undefined;
        readonly applicationPermissions: 'all' | readonly string[];
      }[]
    | undefined;
}
interface Read {
  readonly permissionId: string | null;
  readonly resourceId: string | null;
  readonly costSource?: true;
}
const target = (value: unknown) =>
  (value as { targetId?: string } | undefined)?.targetId;
const listed = (words: readonly string[]) =>
  words.length < 2
    ? words.join('')
    : `${words.slice(0, -1).join(', ')} and ${words.at(-1)!}`;

/**
 * What a rollback that takes out a record type that brought goods in at a cost
 * changes about who sees costs, said before it is pressed. Null: it takes out
 * none, or the built-in records say what goods cost.
 */
export function costSourceRollbackSentence(
  live: Definition,
  target: Definition,
): string | null {
  const now = ownCostSources(live as unknown as Model);
  const back = ownCostSources(target as unknown as Model);
  if (!now || !back) return null;
  const then = new Set(back.map((r) => r.entityId));
  const labels = now
    .filter(({ entityId }) => !then.has(entityId))
    .map(
      ({ entityId }) =>
        `“${String(live.entities.find((e) => e.entityId === entityId)?.label ?? entityId)}”`,
    );
  // The design that comes back must finish goods itself.
  const finishes = target.operations?.some(
    ({ documentPosting }) =>
      (documentPosting as { gathers?: unknown } | undefined)?.gathers !==
      undefined,
  );
  if (!labels.length) return null;
  const [them, was] = labels.length > 1 ? ['them', 'they'] : ['it', 'it'];
  // FINISH-COST-1: the right to read a type stays on the roles people hold, and
  // is asked for as it was the day before.
  const costs = then.size
    ? `If goods came in by ${them}, average costs and stock values are then shown only to who may read ${them} today: a role given while ${was} ${labels.length > 1 ? 'are' : 'is'} out does not bring that right.${finishes ? ' Who sees them can still put finished goods into stock and undo a finish; nobody else can.' : ''} If nothing came in by ${them}, nothing changes in who sees costs${finishes ? ' or finishes goods' : ''}.`
    : 'No record type then brings goods in at a cost: average costs and stock values are shown to nobody until the change is activated again. Only the owner can still type and read the amounts of a stock count and of opening stock.';
  return `This takes out ${listed(labels)}. ${costs} Goods still move, and stock and books stay right to the cent.`;
}

export function costSourceSentences(from: Definition, to: Definition) {
  const after = ownCostSources(to as unknown as Model);
  if (!after?.length) return [];
  const before = new Set(
    (ownCostSources(from as unknown as Model) ?? []).map((r) => r.entityId),
  );
  const added = after.filter(({ entityId }) => !before.has(entityId));
  if (!added.length) return [];
  const label = (id: unknown) =>
    `“${String(to.entities.find((e) => e.entityId === id)?.label ?? id)}”`;
  const names = listed(added.map(({ entityId }) => label(entityId)));
  if (!before.size)
    return [
      `Access: what goods cost is told to who may read ${names}, and who takes goods at cost must be able to read ${added.length > 1 ? 'them' : 'it'} or hold the tick that takes stock without seeing its cost.`,
    ];
  const actions = (definition: Definition) =>
    new Map(
      (
        documentStockDependencies(definition as unknown as Model)?.operations ??
        []
      )
        .filter(({ block }) => block.costing !== 'quantityOnly')
        .map(({ operationId, block, reads }) => [
          operationId,
          { effect: block.effect, reads: reads as readonly Read[] },
        ]),
    );
  const [was, will] = [actions(from), actions(to)];
  const costs = (definition: Definition) =>
    costReads(definition as unknown as Model) as readonly Read[];
  const lost = (to.staffRoles ?? []).flatMap((role) => {
    const { applicationPermissions: may, choices = [] } = role;
    // Every permission the release has, the new ones too.
    if (may === 'all') return [];
    const held = new Set(may);
    const reads = (all: readonly Read[], effect?: string) =>
      all.every((read) => {
        if (!read.permissionId || !read.resourceId) return false;
        if (held.has(read.permissionId)) return true;
        const mark = sharedRecordPermissionId(read.resourceId);
        const tick = mark && choiceOfRecordMark(mark);
        if (tick && choices.includes(tick)) return true;
        return (
          (effect === 'issue' || effect === 'return') &&
          readsStockCost(read) &&
          (choices.includes('takeStock') ||
            held.has(STOCK_COST_UNSEEN_PERMISSION_ID))
        );
      });
    const stops = [...will].flatMap(([id, next]) => {
      const old = was.get(id);
      const operation = to.operations?.find((o) => o.operationId === id);
      return old &&
        operation &&
        held.has(target(operation.permission) ?? '') &&
        reads(old.reads, old.effect) &&
        !reads(next.reads, next.effect)
        ? [`“${String(operation.label ?? id)}”`]
        : [];
    });
    const blind = reads(costs(from)) && !reads(costs(to));
    if (!stops.length && !blind) return [];
    return [
      `The role “${role.label}” can then no longer ${listed([
        ...(stops.length ? [`press ${listed(stops)}`] : []),
        ...(blind ? ['see what goods cost'] : []),
      ])}, until it may read ${names}.`,
    ];
  });
  return [
    `Access change: ${names} will also bring goods in at a cost. From then on only who may read ${added.length > 1 ? 'them' : 'it'} as well sees what goods cost, or receives, takes or sends back goods at cost.`,
    ...(lost.length
      ? lost
      : ['No role with chosen rights loses anything by it today.']),
  ];
}
