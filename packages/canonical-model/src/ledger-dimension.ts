import routes from './stock-accounting-routes.json' with { type: 'json' };
import { personLinks } from './role-reads.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';

/** ME-3a: a release declaring ledger dimension kinds or a v3 journal binding. */
export const LEDGER_DIMENSION_OPERATION_READER = 111;
export const LEDGER_DIMENSION_QUERY_READER = 20;

/**
 * SHOP-RESULT-2: a kind that goods give: what is sold, used, back, counted or
 * scrapped. A runtime below this rung would not know the links that say so.
 */
export const GOODS_MARK_OPERATION_READER = 241;

/**
 * ONE-SHOP-ROLE-1: a kind whose records name their person, or a role that may
 * read the result of its own one. A runtime below this rung knows neither.
 */
export const OWN_RESULT_OPERATION_READER = 261;

type Rows = readonly Readonly<Record<string, unknown>>[];
const rowsOf = (definition: unknown, key: string): Rows => {
  const rows = (definition as Record<string, unknown> | null)?.[key];
  return Array.isArray(rows) ? (rows as Rows) : [];
};
const targetOf = (reference: unknown) =>
  String((reference as { targetId?: unknown } | undefined)?.targetId);

export function declaresGoodsMarks(definition: unknown): boolean {
  return rowsOf(definition, 'ledgerDimensions').some(
    (kind) => kind.goodsLinks !== undefined,
  );
}

export function declaresOwnResults(definition: unknown): boolean {
  return (
    rowsOf(definition, 'ledgerDimensions').some(
      (kind) => kind.personLink !== undefined,
    ) ||
    rowsOf(definition, 'staffRoles').some(
      ({ choices }) => Array.isArray(choices) && choices.includes('ownResult'),
    )
  );
}

/** Where goods can name a kind, in the order the books ask. */
export type GoodsMarkSource = 'line' | 'paper' | 'record' | 'place';

/**
 * Every record type that a movement of goods at cost names: the lines of a
 * document that takes stock, the document, the record the goods are for, and
 * the place they lie at. Read from the stock actions of the design alone.
 */
export function goodsMarkSources(
  definition: unknown,
): ReadonlyMap<string, GoodsMarkSource> {
  const found = new Map<string, GoodsMarkSource>();
  const add = (entityId: string | undefined, as: GoodsMarkSource) => {
    if (entityId !== undefined && !found.has(entityId)) found.set(entityId, as);
  };
  const relations = rowsOf(definition, 'relations');
  const relation = (id: unknown) => relations.find((r) => r.relationId === id);
  const live = rowsOf(definition, 'operations').filter(
    (o) => o.lifecycle !== 'retired',
  );
  type Block = Record<string, Record<string, unknown> | undefined> & {
    effect?: unknown;
    costing?: unknown;
  };
  const takes = live.flatMap(({ documentPosting }) => {
    const block = documentPosting as Block | undefined;
    return block?.effect === 'issue' && block.costing === 'movingAverage'
      ? [block]
      : [];
  });
  // The built-in documents that book goods as a cost, each by its own route.
  const books = live.flatMap(({ operationId }) => {
    const [ns, local] = String(operationId).split(':operation.');
    const route = [routes.shipment, routes.count, routes.adjustment].find(
      ({ operation }) => operation === local,
    );
    return route ? [`${ns!}:entity.${route.family}`] : [];
  });
  for (const block of takes) {
    const lines = relation(block.lines?.relation);
    if (lines) add(targetOf(lines.sourceEntity), 'line');
  }
  for (const block of takes) add(String(block.header?.entity), 'paper');
  for (const family of books) add(family, 'paper');
  for (const block of takes) {
    const record = relation(block.roles?.costObject);
    if (record) add(targetOf(record.targetEntity), 'record');
  }
  if (takes.length > 0 || books.length > 0)
    for (const { entityId } of rowsOf(definition, 'entities'))
      if (String(entityId).endsWith(':entity.location'))
        add(String(entityId), 'place');
  return found;
}

/** Why the links by which goods give a kind cannot be taken, if they cannot. */
export function goodsLinksProblem(
  revision: VersionedNormalizedApplicationPackage,
  classify: (entityId: string) => 'entityOwned' | 'tenantShared' | null,
): string | undefined {
  if (!declaresGoodsMarks(revision) || revision.languageVersion !== 'v6')
    return undefined;
  const sources = goodsMarkSources(revision);
  for (const { entityId, goodsLinks = [] } of revision.ledgerDimensions ?? []) {
    const from = new Set<string>();
    for (const [index, id] of goodsLinks.entries()) {
      const link = revision.relations.find((r) => r.relationId === id);
      const source = link?.sourceEntity.targetId ?? '';
      if (
        (index > 0 && !(goodsLinks[index - 1]! < id)) ||
        link?.lifecycle !== 'active' ||
        link.cardinality !== 'manyToOne' ||
        link.ownership !== 'reference' ||
        link.targetEntity.targetId !== entityId ||
        !sources.has(source) ||
        from.has(source) ||
        // A record every company shares can only name one they all share.
        (classify(source) !== 'entityOwned' &&
          classify(entityId) !== 'tenantShared')
      )
        return id;
      from.add(source);
    }
  }
  return undefined;
}

/**
 * Why a link cannot say whose shop it is, if it cannot: it must be a link of
 * the list itself to the one type a sign-in can be linked to.
 */
export function personLinkProblem(
  revision: VersionedNormalizedApplicationPackage,
): string | undefined {
  for (const { entityId, personLink } of rowsOf(revision, 'ledgerDimensions'))
    if (
      personLink !== undefined &&
      !personLinks(revision, String(entityId)).includes(String(personLink))
    )
      return String(personLink);
  return undefined;
}

/**
 * Every right by which the person a record of the list names could be changed.
 * Who holds one could name themselves on any of them, so nothing is shown to
 * them as their own (`ledger_own_result`).
 */
function personWriters(
  revision: VersionedNormalizedApplicationPackage,
  entityId: string,
  personLink: string,
): readonly string[] {
  const names = JSON.stringify(personLink);
  return [
    ...new Set([
      ...revision.permissions
        .filter((p) => p.resource.targetId === entityId && p.action !== 'read')
        .map((p) => String(p.permissionId)),
      ...revision.operations
        .filter((o) => JSON.stringify(o).includes(names))
        .map((o) => String(o.permission.targetId)),
    ]),
  ].sort();
}

/** The cost-object kind plus the declared kinds: at most four per release. */
export const LEDGER_DIMENSION_KIND_LIMIT = 4;

export function hasLedgerDimensions(revision: unknown): boolean {
  return (
    typeof revision === 'object' &&
    revision !== null &&
    'ledgerDimensions' in revision &&
    Array.isArray(revision.ledgerDimensions) &&
    revision.ledgerDimensions.length > 0
  );
}

/** The SQL writer reads this catalog: each declared kind with its target's
 * released get (company-scoped for a company-owned type, unscoped for a
 * tenant-shared one), and each journal source's link, header and line reads. */
export function ledgerDimensionCatalog(
  revision: VersionedNormalizedApplicationPackage,
  classify: (entityId: string) => 'entityOwned' | 'tenantShared' | null,
) {
  if (revision.languageVersion !== 'v6' || !revision.ledgerDimensions)
    return undefined;
  const shared = (entityId: string | undefined) => {
    const classification = entityId === undefined ? null : classify(entityId);
    return classification === null ? null : classification === 'tenantShared';
  };
  function read(entityId: string | undefined) {
    const isShared = shared(entityId);
    if (isShared === null) return null;
    const q = revision.queries.find(
      (q) =>
        q.lifecycle === 'active' &&
        q.queryType === 'get' &&
        q.tier === 'q0' &&
        !('readModel' in q && q.readModel) &&
        q.sourceEntity.targetId === entityId &&
        q.filter.kind === 'booleanPredicate' &&
        q.filter.value &&
        (isShared
          ? !('legalEntityScope' in q && q.legalEntityScope)
          : 'legalEntityScope' in q &&
            q.legalEntityScope?.cardinality === 'exactlyOne'),
    );
    const p =
      q &&
      revision.permissions.find(
        (p) =>
          p.permissionId === q.permission.targetId &&
          p.lifecycle === 'active' &&
          p.action === 'read' &&
          p.resource.targetId === entityId,
      );
    if (
      !q ||
      !('selections' in q) ||
      !p ||
      !revision.entities.some(
        (e) => e.entityId === entityId && e.lifecycle === 'active',
      )
    )
      return null;
    const label = q.selections.find((s) =>
      revision.fields.some(
        (f) =>
          f.fieldId === s.field.targetId &&
          f.lifecycle === 'active' &&
          f.entity.targetId === entityId &&
          f.fieldType.kind === 'textFieldType',
      ),
    );
    return {
      queryId: q.queryId,
      permissionId: p.permissionId,
      resourceId: p.resource.targetId,
      labelFieldId: label?.field.targetId ?? null,
    };
  }
  return {
    kinds: revision.ledgerDimensions.map(
      ({ dimensionId, entityId, label, goodsLinks, personLink }) => ({
        dimensionId,
        entityId,
        ...(label !== undefined && { label }),
        ...(goodsLinks !== undefined && {
          goods: goodsLinks.map((relationId) => {
            const source = revision.relations.find(
              (r) => r.relationId === relationId,
            )?.sourceEntity.targetId;
            return {
              relationId,
              entityId: source,
              ...(source !== undefined &&
                goodsMarkSources(revision).get(source) === 'place' && {
                  place: true,
                }),
            };
          }),
        }),
        ...(personLink !== undefined && {
          person: {
            relationId: personLink,
            writers: personWriters(revision, entityId, personLink),
          },
        }),
        shared: shared(entityId) === true,
        read: read(entityId),
      }),
    ),
    sources: revision.operations.flatMap((op) => {
      const b = op.documentPosting;
      if (!b || !('dimensions' in b) || op.lifecycle !== 'active') return [];
      return b.dimensions.map((d) => {
        const link = revision.relations.find(
          (r) => r.relationId === d.relationId,
        );
        return {
          operationId: op.operationId,
          dimensionId: d.dimensionId,
          read: read(link?.sourceEntity.targetId),
          headerRead: read(b.header.entity),
          lineRead: read(
            revision.relations.find((r) => r.relationId === b.lines.relation)
              ?.sourceEntity.targetId,
          ),
        };
      });
    }),
  };
}
