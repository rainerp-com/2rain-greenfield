/**
 * PARTNER-CODES-1: one code of one partner stands for one thing. Asked after
 * the row is written and inside the write's own transaction, by every writer of
 * a record: added, changed, linked to another record or brought back. The row
 * is read as it stands now, so no writer has to say what it changed.
 *
 * One transaction advisory key per tenant, environment and type of codes comes
 * first: of two people at once the second waits, then sees the first's row
 * under READ COMMITTED. One key and no more, so two files never wait for each
 * other. The refusal names the code the person wrote and no record: whom it
 * stands for may be kept from them.
 */
import type { PoolClient } from 'pg';

import {
  PARTNER_CODE_IGNORED,
  pinnedPartnerCodes,
} from '../../canonical-model/src/partner-codes.js';
import {
  escapeLikePattern,
  parseSearchText,
} from '../../canonical-model/src/search-key.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { keyReads } from './search-key-predicate.js';

export const PARTNER_CODE_TAKEN = 'MODULE_PARTNER_CODE_TAKEN';
export const partnerCodeTakenSentence = (code: string, name?: string) =>
  `“${code}” is in use at this partner already${name ? `: it stands for ${name}` : ', for something else'}. One code of one partner stands for one thing. Use another code, or change the one that is there.`;
/** What the row says, for who may be told more (`partner-code-refusal.ts`). */
export interface PartnerCodeTaken {
  readonly sentence: string;
  readonly code: string;
  readonly partner: string;
  readonly thing: string;
  readonly company: string;
}

type StorageEntity = StorageTargetPayloadV1['entities'][number];
const q = (identifier: string) => {
  if (!/^[a-z_][a-z0-9_]*$/u.test(identifier))
    throw new Error(`partner code storage is invalid: ${identifier}`);
  return `"${identifier}"`;
};
/** `partnerCodeKey`, in the database: both sides of the comparison use it. */
const keyOf = (text: string) =>
  `lower(regexp_replace(normalize(${text}, NFKC), '[${PARTNER_CODE_IGNORED}]+', '', 'g'))`;

const OWN = `tenant_id = north_star_internal.trusted_tenant_id()
      AND environment_id = north_star_internal.trusted_environment_id()`;

/** The refusal, or null. */
export async function partnerCodeTaken(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  surfacePayload: unknown,
  entity: StorageEntity,
  recordId: string,
): Promise<PartnerCodeTaken | null> {
  const type = pinnedPartnerCodes(surfacePayload).find(
    ({ entityId }) => entityId === entity.entityId,
  );
  if (!type) return null;
  const link = (relationId: string) => {
    const found = storage.relations.find(
      (one) =>
        one.relationId === relationId && one.sourceEntityId === entity.entityId,
    );
    if (!found) throw new Error(`partner code storage lacks ${relationId}`);
    return q(found.relationColumn.physicalName);
  };
  const field = entity.columns.find(
    (one) => one.canonicalFieldId === type.codeFieldId,
  );
  if (!field) throw new Error(`partner code storage lacks ${type.codeFieldId}`);
  const code = q(field.physicalName);
  const partner = link(type.partnerRelationId);
  const thing = link(type.thingRelationId);
  const table = `north_star_module.${q(entity.physicalTableName)}`;
  const id = q(entity.recordIdentity.column);
  const live = `${q(entity.archive.archivedAtColumn)} IS NULL`;
  const company = entity.legalEntity
    ? `${q(entity.legalEntity.column)}::text`
    : 'NULL::text';
  await client.query(
    `SELECT pg_advisory_xact_lock(hashtextextended(
       'northstar.partner-codes:' || north_star_internal.trusted_tenant_id()::text
       || '|' || north_star_internal.trusted_environment_id()::text
       || '|' || $1::text, 0))`,
    [entity.entityId],
  );
  const { rows } = await client.query<{
    code: string | null;
    partner: string | null;
    thing: string | null;
    company: string | null;
  }>(
    `SELECT ${code}::text AS code, ${partner}::text AS partner,
            ${thing}::text AS thing, ${company} AS company
       FROM ${table} WHERE ${OWN} AND ${id} = $1::uuid AND ${live}`,
    [recordId],
  );
  const row = rows[0];
  if (!row?.code || !row.partner || !row.thing) return null;
  const values: unknown[] = [recordId, row.partner, row.thing, row.code];
  const next = (value: unknown) => `$${String(values.push(value))}`;
  // The stored search text first, which every plain writing of one code shares:
  // the exact comparison then runs on a few rows and not on all of a partner. It
  // keeps full-width letters and the like apart, so those are always compared.
  const { compact } = parseSearchText(row.code.normalize('NFKC'));
  const near =
    compact &&
    entity.searchKey &&
    keyReads(entity.searchKey, field.physicalName)
      ? `AND (${q(entity.searchKey.physicalName)} LIKE '%' || ${next(escapeLikePattern(compact))}::text || '%' ESCAPE '!' OR octet_length(${code}) > char_length(${code}))`
      : '';
  const sameCompany = entity.legalEntity
    ? `AND ${q(entity.legalEntity.column)} = ${next(row.company)}::uuid`
    : '';
  const other = await client.query(
    `SELECT 1 FROM ${table}
      WHERE ${OWN} AND ${live} ${sameCompany}
        AND ${partner} = $2::uuid AND ${thing} <> $3::uuid AND ${id} <> $1::uuid
        ${near}
        AND ${keyOf(`${code}::text`)} = ${keyOf('$4::text')}
      LIMIT 1`,
    values,
  );
  return other.rows.length
    ? {
        sentence: partnerCodeTakenSentence(row.code),
        code: row.code,
        partner: row.partner,
        thing: row.thing,
        company: row.company ?? '',
      }
    : null;
}
