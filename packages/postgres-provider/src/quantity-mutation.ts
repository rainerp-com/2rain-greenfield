import type { PoolClient } from 'pg';
import {
  quantityOutputs,
  type QuantityEntry,
} from '../../canonical-model/src/quantity-entry.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import {
  exactUnitCost,
  exactUnitQuantity,
  positiveFactor,
} from './exact-unit-quantity.js';

type Entity = StorageTargetPayloadV1['entities'][number];
type Values = Readonly<Record<string, ImmutableJsonValue>>;
type Refuse = (code: string, message: string) => Error;
/** Decided on `client`: the write it belongs to holds the person's session. */
export interface QuantityGrant {
  (client: PoolClient, queryId: string, company: string): Promise<boolean>;
  /** LINES-FOLLOW-1: false where every role that gives this person the action
   * is held to its own lines and another person made this one. */
  /** OWN-NAMES-1: whether a record is one the person sees, where their role
   * sees only its own. The right to read its type is asked beside it. */
  readonly isTheirs: (
    client: PoolClient,
    storage: StorageTargetPayloadV1,
    record: { readonly entityId: string; readonly recordId: string },
    company: string,
  ) => Promise<boolean>;
  readonly mayTouchLine: (
    client: PoolClient,
    operation: {
      readonly operationId: string;
      readonly permissionId: string;
      readonly ownRoleKeys: readonly string[];
    },
    line: { readonly entityId: string; readonly recordId: string },
    company: string | null,
  ) => Promise<boolean>;
}
interface Context {
  client: PoolClient;
  storage: StorageTargetPayloadV1;
  entity: Entity;
  recordId: string;
  relations: Readonly<Record<string, string>>;
  company: string | null;
  patch: Values;
  prior: Values | null;
  restore: boolean;
  grant: QuantityGrant;
  refuse: Refuse;
}
function quote(id: string) {
  if (!/^[a-z_][a-z0-9_]{0,62}$/u.test(id))
    throw new Error('Invalid storage identifier');
  return '"' + id + '"';
}
function table(entity: Entity) {
  return 'north_star_module.' + quote(entity.physicalTableName);
}
function field(entity: Entity, id: string) {
  const column = entity.columns.find((c) => c.canonicalFieldId === id);
  if (!column) throw new Error('Missing bound storage field');
  return quote(column.physicalName);
}
function link(ctx: Context, entity: Entity, id: string) {
  const relation = ctx.storage.relations.find(
    (r) => r.sourceEntityId === entity.entityId && r.relationId === id,
  );
  if (!relation) throw new Error('Missing bound relation');
  return quote(relation.relationColumn.physicalName);
}
// A link can arrive as an operation relation or as its declared storage field.
function suppliedLink(
  ctx: Context,
  id: string | undefined,
  values: Values = ctx.patch,
): string | null | undefined {
  if (!id) return undefined;
  if (values === ctx.patch && Object.hasOwn(ctx.relations, id))
    return ctx.relations[id];
  const relation = ctx.storage.relations.find(
    (r) => r.sourceEntityId === ctx.entity.entityId && r.relationId === id,
  );
  if (relation?.relationColumn.origin !== 'field') return undefined;
  const column = ctx.entity.columns.find(
    (c) => c.physicalName === relation.relationColumn.physicalName,
  );
  if (!column || !Object.hasOwn(values, column.canonicalFieldId))
    return undefined;
  const value = values[column.canonicalFieldId];
  if (value !== null && typeof value !== 'string') unavailable(ctx);
  return value;
}
function scoped(entity: Entity) {
  return `tenant_id=north_star_internal.trusted_tenant_id() AND environment_id=north_star_internal.trusted_environment_id()${entity.legalEntity ? ' AND ' + quote(entity.legalEntity.column) + '=$1::uuid' : ''}`;
}
function active(entity: Entity) {
  return (
    scoped(entity) +
    ' AND ' +
    quote(entity.archive.archivedAtColumn) +
    ' IS NULL'
  );
}
function unavailable(ctx: Context): never {
  throw ctx.refuse('UNIT_CONVERSION_UNAVAILABLE', 'Unavailable');
}

async function requireGrants(ctx: Context, b: QuantityEntry, rules: boolean) {
  const queries = [
    b.unit.queryId,
    ...(rules ? [b.conversion.queryId] : []),
    ...(b.owner ? [b.owner.queryId] : []),
  ];
  for (const id of queries)
    if (!ctx.company || !(await ctx.grant(ctx.client, id, ctx.company)))
      unavailable(ctx);
}

function storageEntity(ctx: Context, id: string) {
  const entity = ctx.storage.entities.find((e) => e.entityId === id);
  if (!entity) throw new Error('Missing bound storage entity');
  return entity;
}
function validPlaces(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[0-9]|1[0-8])$/u.test(value);
}

/** Setup and restore serialize competing directions before testing the live unordered pair. */
async function checkRule(ctx: Context, b: QuantityEntry, values: Values) {
  await requireGrants(ctx, b, true);
  if (
    !positiveFactor(values[b.conversion.numeratorId]) ||
    !positiveFactor(values[b.conversion.denominatorId])
  )
    unavailable(ctx);
  const c = b.conversion,
    rule = ctx.entity,
    unit = storageEntity(ctx, b.unit.entityId);
  const from = link(ctx, rule, c.fromRelationId),
    to = link(ctx, rule, c.toRelationId);
  const owner = c.ownerRelationId ? link(ctx, rule, c.ownerRelationId) : null;
  await ctx.client.query(
    'SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
    [JSON.stringify([rule.entityId, ctx.company])],
  );
  const links = [c.fromRelationId, c.toRelationId, c.ownerRelationId].map(
    (id) => suppliedLink(ctx, id),
  );
  const candidate = `SELECT CASE WHEN $3 THEN $4::uuid ELSE ${from} END AS f,
    CASE WHEN $5 THEN $6::uuid ELSE ${to} END AS t,
    CASE WHEN $7 THEN $8::uuid ELSE ${owner ?? 'NULL::uuid'} END AS o
    FROM (VALUES (1)) seed(x) LEFT JOIN ${table(rule)} ON ${scoped(rule)} AND ${quote(rule.recordIdentity.column)}=$2`;
  const ownerEntity = b.owner && storageEntity(ctx, b.owner.entityId);
  const checkOwner = ownerEntity
    ? `AND (o IS NULL OR EXISTS(SELECT 1 FROM ${table(ownerEntity)} WHERE ${active(ownerEntity)} AND ${quote(ownerEntity.recordIdentity.column)}=o FOR SHARE))`
    : '';
  const result = await ctx.client.query<{
    usable: boolean;
    duplicate: boolean;
  }>(
    `WITH candidate AS (${candidate})
    SELECT f<>t AND (SELECT count(*) FROM (SELECT 1 FROM ${table(unit)}
      WHERE ${active(unit)} AND ${quote(unit.recordIdentity.column)} IN (f,t) FOR SHARE) locked)=2 ${checkOwner} AS usable,
      EXISTS(SELECT 1 FROM ${table(rule)} WHERE ${active(rule)} AND ${quote(rule.recordIdentity.column)}<>$2
        AND ((${from}=f AND ${to}=t) OR (${from}=t AND ${to}=f)) AND ${owner ?? 'NULL::uuid'} IS NOT DISTINCT FROM o) AS duplicate FROM candidate`,
    [
      ctx.company,
      ctx.recordId,
      ...links.flatMap((value) => [value !== undefined, value ?? null]),
    ],
  );
  if (!result.rows[0]?.usable) unavailable(ctx);
  if (result.rows[0].duplicate)
    throw ctx.refuse('UNIT_CONVERSION_AMBIGUOUS', 'Conflicting conversion');
}

interface Resolved {
  base: string;
  entered: string;
  base_places: string;
  entered_places: string;
  owner_id: string | null;
  rule_id: string | null;
  revision: string | null;
  n: string | null;
  d: string | null;
  reverse: boolean | null;
  contenders: string;
}
/** Resolve on the mutation connection. Every catalogue row supplying a value is held through commit. */
async function resolve(
  ctx: Context,
  b: QuantityEntry,
  enteredCode: string | null,
) {
  const units = storageEntity(ctx, b.unit.entityId),
    rules = storageEntity(ctx, b.conversion.entityId);
  const o = b.owner && storageEntity(ctx, b.owner.entityId);
  const ownerLink = b.owner && link(ctx, ctx.entity, b.owner.relationId);
  const ownerId = suppliedLink(ctx, b.owner?.relationId);
  if (ownerId === null) unavailable(ctx);
  const owner =
    o && b.owner
      ? `SELECT ${quote(o.recordIdentity.column)} AS owner_id, ${field(o, b.owner.baseCodeId)} AS base FROM ${table(o)}
    WHERE ${active(o)} AND ${quote(o.recordIdentity.column)}=coalesce($4::uuid,(SELECT ${ownerLink} FROM ${table(ctx.entity)} WHERE ${scoped(ctx.entity)} AND ${quote(ctx.entity.recordIdentity.column)}=$5::uuid)) FOR SHARE`
      : 'SELECT NULL::uuid AS owner_id,$3::text AS base';
  const u = b.unit,
    c = b.conversion;
  const from = link(ctx, rules, c.fromRelationId),
    to = link(ctx, rules, c.toRelationId);
  const ownerCol = c.ownerRelationId
    ? link(ctx, rules, c.ownerRelationId)
    : 'NULL::uuid';
  const { rows } = await ctx.client.query<Resolved>(
    `WITH owner_row AS MATERIALIZED (${owner}),
    units AS MATERIALIZED (SELECT ${quote(units.recordIdentity.column)} AS id,${field(units, u.codeId)} AS code,${field(units, u.placesId)}::text AS places FROM ${table(units)}
      WHERE ${active(units)} AND ${field(units, u.codeId)} COLLATE "C" IN ((SELECT base FROM owner_row),$2::text) FOR SHARE),
    pair AS (SELECT a.id AS a,z.id AS z,a.code AS entered,z.code AS base,a.places AS entered_places,z.places AS base_places,o.owner_id
      FROM owner_row o JOIN units z ON z.code COLLATE "C"=o.base AND ($3::text IS NULL OR z.code COLLATE "C"=$3)
      JOIN units a ON a.code COLLATE "C"=coalesce($2::text,o.base)),
    candidates AS MATERIALIZED (SELECT ${quote(rules.recordIdentity.column)} AS rule_id,${quote(rules.optimisticRevision.column)}::text AS revision,
      ${field(rules, c.numeratorId)}::text AS n,${field(rules, c.denominatorId)}::text AS d,${from}=p.z AS reverse,
      (CASE WHEN ${ownerCol} IS NULL THEN 2 ELSE 0 END + CASE WHEN ${from}=p.a THEN 0 ELSE 1 END) AS rank
      FROM ${table(rules)} r CROSS JOIN pair p WHERE ${active(rules)} AND a<>z
      AND (${ownerCol} IS NULL OR ${ownerCol}=p.owner_id)
      AND ((${from}=p.a AND ${to}=p.z) OR (${from}=p.z AND ${to}=p.a)) FOR SHARE OF r),
    winners AS (SELECT *,count(*) OVER () AS contenders FROM candidates WHERE rank=(SELECT min(rank) FROM candidates))
    SELECT p.*,w.rule_id,w.revision,w.n,w.d,w.reverse,coalesce(w.contenders,0)::text AS contenders FROM pair p LEFT JOIN winners w ON true LIMIT 1`,
    [
      ctx.company,
      enteredCode,
      b.fixed?.code ?? null,
      ...(o ? [ownerId ?? null, ctx.recordId] : []),
    ],
  );
  const row = rows[0];
  if (!row || !validPlaces(row.base_places) || !validPlaces(row.entered_places))
    unavailable(ctx);
  if (row.entered !== row.base && !row.rule_id) unavailable(ctx);
  if (Number(row.contenders) > 1)
    throw ctx.refuse('UNIT_CONVERSION_AMBIGUOUS', 'Conflicting conversion');
  return row;
}

export async function prepareQuantities(
  ctx: Context,
  entries: readonly QuantityEntry[],
  bounds: (
    id: string,
  ) => { precision: number | null; scale: number | null } | undefined,
): Promise<Values> {
  const patch = { ...ctx.patch },
    values = { ...ctx.prior, ...ctx.patch };
  const seen = new Set<string>();
  for (const b of entries) {
    if (b.unit.entityId === ctx.entity.entityId) {
      if (!validPlaces(values[b.unit.placesId])) unavailable(ctx);
      if ((!ctx.prior || ctx.restore) && !seen.has(b.unit.codeId)) {
        const code = values[b.unit.codeId];
        if (typeof code !== 'string' || !code.length) unavailable(ctx);
        const folded = ctx.entity.foldedColumns.find(
          (c) => c.canonicalFieldId === b.unit.codeId,
        );
        if (!folded) unavailable(ctx);
        await ctx.client.query(
          'SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
          [JSON.stringify([ctx.entity.entityId, b.unit.codeId])],
        );
        const reserved = await ctx.client.query<{ archived: boolean }>(
          `SELECT ${quote(ctx.entity.archive.archivedAtColumn)} IS NOT NULL AS archived FROM ${table(ctx.entity)} WHERE ${scoped(ctx.entity)}
          AND ${quote(folded.physicalName)}=north_star_module.nsm_unicode_case_fold_v1($1) AND ${quote(ctx.entity.recordIdentity.column)}<>$2 FOR SHARE`,
          [code, ctx.recordId],
        );
        if (reserved.rows.some((row) => row.archived || ctx.restore))
          throw ctx.refuse('UNIT_CODE_RESERVED', 'The code is reserved');
        seen.add(b.unit.codeId);
      }
      continue;
    }
    if (b.conversion.entityId === ctx.entity.entityId) {
      const key = JSON.stringify(b.conversion);
      if (!seen.has(key)) await checkRule(ctx, b, values);
      seen.add(key);
      continue;
    }
    if (b.entityId !== ctx.entity.entityId || ctx.restore) continue;
    const has = (id: string) => Object.hasOwn(ctx.patch, id);
    const amount = has(b.enteredFieldId),
      code = has(b.enteredCodeId),
      base = has(b.fieldId);
    // The stock cost is only ever the server's conversion of the price per
    // entered unit, under the factor the stored quantity used.
    if (b.price && has(b.price.fieldId))
      throw ctx.refuse(
        'UNIT_ENTRY_GROUP_INVALID',
        'Supply the complete measured quantity',
      );
    if (!amount && !code && !base) {
      if (
        ctx.prior?.[b.fieldId] != null &&
        suppliedLink(ctx, b.owner?.relationId) !== undefined
      )
        throw ctx.refuse(
          'UNIT_ENTRY_GROUP_INVALID',
          'Supply the complete measured quantity',
        );
      if (b.price && has(b.price.enteredFieldId)) {
        // A new price alone: the stored quantity and its recorded factor.
        const prior = ctx.prior ?? {};
        const stored = prior[b.fieldId];
        const converted = prior[b.enteredCodeId] != null;
        patch[b.price.fieldId] =
          stored == null
            ? null
            : unitCost(
                ctx,
                b.price,
                bounds,
                patch[b.price.enteredFieldId],
                String(converted ? prior[b.enteredFieldId] : stored),
                String(stored),
                converted ? String(prior[b.evidence.numerator]) : '1',
                converted ? String(prior[b.evidence.denominator]) : '1',
              );
      }
      continue;
    }
    const clear =
      amount &&
      code &&
      patch[b.enteredFieldId] === null &&
      patch[b.enteredCodeId] === null &&
      base;
    if (
      amount !== code ||
      (!clear &&
        amount &&
        (base ||
          typeof patch[b.enteredCodeId] !== 'string' ||
          typeof patch[b.enteredFieldId] !== 'string')) ||
      (base && !clear && ctx.prior?.[b.enteredCodeId] != null)
    )
      throw ctx.refuse(
        'UNIT_ENTRY_GROUP_INVALID',
        'Supply the complete measured quantity',
      );
    // A price per a cleared entered unit goes with it. A line that was
    // already direct keeps its price, which was per stock unit all along.
    const dropPrice = clear && ctx.prior?.[b.enteredCodeId] != null;
    if (clear) {
      for (const id of quantityOutputs(b)) patch[id] = null;
      // A price the caller typed in the same write stays.
      if (b.price && !has(b.price.enteredFieldId) && dropPrice)
        patch[b.price.enteredFieldId] = null;
    }
    const paired = amount && !clear;
    // A price is per its entered unit: a new unit without a new price would
    // silently reread the old price per the new unit.
    const priorUnit =
      ctx.prior?.[b.enteredCodeId] ?? ctx.prior?.[b.baseCodeId] ?? null;
    if (
      paired &&
      b.price &&
      !has(b.price.enteredFieldId) &&
      ctx.prior?.[b.price.enteredFieldId] != null &&
      patch[b.enteredCodeId] !== priorUnit
    )
      throw ctx.refuse(
        'UNIT_ENTRY_GROUP_INVALID',
        'Enter the price per the new unit',
      );
    // A price is for the line's item as well: a new item without a new
    // price would silently reread the old item's price.
    const item = suppliedLink(ctx, b.owner?.relationId);
    if (
      b.price &&
      ctx.prior &&
      item !== undefined &&
      !has(b.price.enteredFieldId) &&
      !dropPrice &&
      ctx.prior[b.price.enteredFieldId] != null &&
      item !== suppliedLink(ctx, b.owner?.relationId, ctx.prior)
    )
      throw ctx.refuse(
        'UNIT_ENTRY_GROUP_INVALID',
        'Enter the price for the new item',
      );
    if (!paired && patch[b.fieldId] === null) {
      patch[b.baseCodeId] = null;
      continue;
    }
    await requireGrants(ctx, b, paired);
    const row = await resolve(
      ctx,
      b,
      paired ? String(patch[b.enteredCodeId]) : null,
    );
    const identity = row.entered === row.base;
    const n = identity ? '1' : row.reverse ? row.d : row.n;
    const d = identity ? '1' : row.reverse ? row.n : row.d;
    const limit = bounds(b.fieldId);
    if (!limit || limit.precision === null || limit.scale === null)
      unavailable(ctx);
    const input = patch[paired ? b.enteredFieldId : b.fieldId];
    const result = exactUnitQuantity(input, n, d, {
      precision: limit.precision,
      scale: limit.scale,
      enteredPlaces: Number(row.entered_places),
      basePlaces: Number(row.base_places),
    });
    if ('refusal' in result)
      throw ctx.refuse(
        result.refusal,
        result.refusal === 'UNIT_CONVERSION_UNAVAILABLE'
          ? 'Unavailable'
          : 'Quantity cannot be stored exactly',
      );
    patch[b.fieldId] = result.base;
    patch[b.baseCodeId] = row.base;
    if (b.price)
      patch[b.price.fieldId] = unitCost(
        ctx,
        b.price,
        bounds,
        // Never the prior price once a converted pair was cleared: it was
        // per the old entered unit, not per the stock unit.
        has(b.price.enteredFieldId)
          ? patch[b.price.enteredFieldId]
          : dropPrice
            ? null
            : (ctx.prior?.[b.price.enteredFieldId] ?? null),
        String(input),
        result.base,
        n!,
        d!,
      );
    if (paired)
      Object.assign(patch, {
        [b.evidence.numerator]: n,
        [b.evidence.denominator]: d,
        [b.evidence.direction]: identity
          ? 'identity'
          : row.reverse
            ? 'reverse'
            : 'direct',
        [b.evidence.sourceId]: row.rule_id,
        [b.evidence.revision]: row.revision,
        [b.evidence.ownerId]: row.owner_id,
        [b.evidence.companyId]: ctx.company,
        [b.evidence.enteredPlaces]: row.entered_places,
        [b.evidence.basePlaces]: row.base_places,
      });
  }
  return patch;
}

/** The cost per stock unit from the price per entered unit, or null while
 * the line has no price. */
function unitCost(
  ctx: Context,
  price: NonNullable<QuantityEntry['price']>,
  bounds: (
    id: string,
  ) => { precision: number | null; scale: number | null } | undefined,
  entered: ImmutableJsonValue | undefined,
  enteredQuantity: string,
  baseQuantity: string,
  n: string,
  d: string,
): string | null {
  if (entered === null || entered === undefined) return null;
  // Only the conversion writes the stored cost, so the operation's input
  // contract never lists it: its own column states its bounds.
  const stored = ctx.entity.columns.find(
      (c) => c.canonicalFieldId === price.fieldId,
    )?.fieldContract.bounds,
    basis = bounds(price.enteredFieldId);
  if (
    !stored ||
    !basis ||
    stored.precision === null ||
    stored.scale === null ||
    basis.scale === null
  )
    unavailable(ctx);
  const cost = exactUnitCost(entered, enteredQuantity, baseQuantity, n, d, {
    enteredScale: basis.scale,
    precision: stored.precision,
    scale: stored.scale,
  });
  if ('refusal' in cost)
    throw ctx.refuse(
      cost.refusal,
      'The cost per stock unit cannot be stored exactly',
    );
  return cost.baseCost;
}
