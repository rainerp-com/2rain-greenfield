import type { Pool, PoolClient } from 'pg';

import {
  pinnedRecordCodes,
  type BoundRecordCodes,
} from '../../canonical-model/src/record-codes.js';
import { recordsNamed } from '../../runtime/src/named-records.js';
import {
  RECORD_CODES_SHOWN,
  RecordCodeRefusal,
  type CodedRecord,
  type CodeStanding,
  type RecordCodeRefusalReason,
  type RecordCodesGateway,
} from '../../runtime/src/record-codes.js';
import {
  pinnedRecordReadQuery,
  recordReadState,
} from '../../runtime/src/record-read-state.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { SemanticOperationGateway } from '../../runtime/src/semantic-operation-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { companyAccountHorizon } from './open-item-detail.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const REASONS: readonly RecordCodeRefusalReason[] = [
  'notAllowed',
  'tooShort',
  'tooLong',
  'taken',
  'gone',
];

/**
 * SCAN-1: which record a code belongs to (0394). Every answer is asked as the
 * person: a record is read through its type's own registered read, and codes
 * are put on and taken off under the type's own edit, asked of the policy here
 * and again by the database.
 */
export function createRecordCodesGateway(options: {
  readonly pool: Pool;
  readonly queries: SemanticQueryGateway;
  readonly operations: Pick<SemanticOperationGateway, 'previewTaskEligibility'>;
}): RecordCodesGateway {
  const { pool, queries, operations } = options;
  const typeOf = (view: RequestRuntimeView, entityId: string) =>
    pinnedRecordCodes(view.projections.surface.payload).find(
      (type) => type.entityId === entityId,
    );
  /** None for a record every company shares: its read names no company. */
  const companyOf = (
    view: RequestRuntimeView,
    entityId: string,
    company: string | null,
  ) =>
    pinnedRecordReadQuery(view, entityId)?.legalEntityScope ? company : null;
  const mayOpen = async (
    view: RequestRuntimeView,
    company: string | null,
    { entityId, recordId }: CodedRecord,
  ) =>
    UUID.test(recordId) &&
    (await recordReadState(queries, view, {
      recordType: entityId,
      recordId,
      companyId: company,
    })) === 'read';

  /** No code goes on a record that was removed; one that is there may leave. */
  const live = async (
    view: RequestRuntimeView,
    company: string | null,
    { entityId, recordId }: CodedRecord,
  ) => {
    const read = pinnedRecordReadQuery(view, entityId)!;
    const { records } = await queries.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: read.queryId,
      arguments: {
        recordId,
        includeArchived: false,
        ...(read.legalEntityScope && company
          ? { [read.legalEntityScope.operand.parameterId]: company }
          : {}),
      },
    });
    if (records[0]?.recordId !== recordId)
      throw new RecordCodeRefusal('removed');
  };
  const mayEdit = async (
    view: RequestRuntimeView,
    type: BoundRecordCodes,
    company: string | null,
  ) =>
    (await operations.previewTaskEligibility(
      view,
      [type.editOperationId],
      companyOf(view, type.entityId, company),
    )) === 'eligible';
  const zoneOf = async (client: PoolClient, company: string | null) =>
    company === null
      ? 'UTC'
      : (await companyAccountHorizon(client, company)).zone;
  /** One text, one record: a scan of another record's number would ask. */
  const numberOf: RecordCodesGateway['numberOf'] = async (
    view,
    company,
    record,
    code,
  ) =>
    (await recordsNamed({ view, company, queries }, code)).records.find(
      (one) => one.recordId !== record.recordId,
    ) ?? null;

  /** The type and the record's company, once this person may change its codes. */
  async function changeable(
    view: RequestRuntimeView,
    company: string | null,
    record: CodedRecord,
  ): Promise<{ type: BoundRecordCodes; owner: string | null }> {
    const type = typeOf(view, record.entityId);
    if (!type || !(await mayOpen(view, company, record)))
      throw new RecordCodeRefusal('notFound');
    if (!(await mayEdit(view, type, company)))
      throw new RecordCodeRefusal('notAllowed');
    return { type, owner: companyOf(view, record.entityId, company) };
  }
  async function write<T>(
    view: RequestRuntimeView,
    run: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        run,
        'read committed',
      );
    } catch (error) {
      const said = error instanceof Error ? error.message : '';
      const reason = REASONS.find((one) => said === `recordCode.${one}`);
      throw reason ? new RecordCodeRefusal(reason) : error;
    }
  }

  return {
    async find(view, company, code) {
      if (!pinnedRecordCodes(view.projections.surface.payload).length)
        return [];
      const { rows } = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{ e: string; r: string; t: string | null }>(
            'SELECT entity_id AS e, record_id::text AS r, tracking_number AS t FROM platform.record_code_find($1,$2)',
            [code, company],
          ),
      );
      const found = [];
      for (const { e, r, t } of rows) {
        const record = { entityId: e, recordId: r };
        // A type whose codes were taken off again finds nothing.
        if (typeOf(view, e) && (await mayOpen(view, company, record)))
          found.push({ ...record, trackingNumber: t });
      }
      return found;
    },

    async codesOf(view, company, record) {
      const type = typeOf(view, record.entityId);
      if (!type) return null;
      if (!(await mayOpen(view, company, record)))
        throw new RecordCodeRefusal('notFound');
      return withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) => {
          const { rows } = await client.query<{
            code_id: string;
            code: string;
            made: boolean;
            tracking_number: string | null;
            added_at: Date;
            removed_at: Date | null;
          }>(
            'SELECT code_id::text, code, made, tracking_number, added_at, removed_at FROM platform.record_codes_of($1,$2,$3,$4)',
            [
              type.readPermissionId,
              record.entityId,
              companyOf(view, record.entityId, company),
              record.recordId,
            ],
          );
          return {
            codes: rows.slice(0, RECORD_CODES_SHOWN).map((row) => ({
              codeId: row.code_id,
              code: row.code,
              made: row.made,
              trackingNumber: row.tracking_number,
              addedAt: row.added_at.toISOString(),
              removedAt: row.removed_at?.toISOString() ?? null,
            })),
            more: rows.length > RECORD_CODES_SHOWN,
            zone: await zoneOf(client, company),
          };
        },
      );
    },

    async mayChange(view, company, entityId) {
      const types = pinnedRecordCodes(view.projections.surface.payload).filter(
        (type) => !entityId || type.entityId === entityId,
      );
      const may = [];
      for (const type of types)
        if (await mayEdit(view, type, company)) may.push(type);
      return may;
    },

    numberOf,

    async standing(view, company, record, code) {
      const { type, owner } = await changeable(view, company, record);
      const { row, zone } = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) => ({
          row: (
            await client.query<{
              standing: CodeStanding['standing'];
              was_entity: string | null;
              was_record: string | null;
              was_until: Date | null;
            }>(
              'SELECT standing, was_entity, was_record::text, was_until FROM platform.record_code_standing($1,$2,$3,$4,$5)',
              [
                type.editPermissionId,
                record.entityId,
                owner,
                record.recordId,
                code,
              ],
            )
          ).rows[0]!,
          zone: await zoneOf(client, company),
        }),
      );
      const was = row.was_record && {
        entityId: row.was_entity!,
        recordId: row.was_record,
      };
      return {
        standing: row.standing,
        was:
          was && (await mayOpen(view, company, was))
            ? { ...was, until: row.was_until!.toISOString() }
            : null,
        zone,
      };
    },

    async add(view, company, record, code, form) {
      const { type, owner } = await changeable(view, company, record);
      await live(view, company, record);
      if (await numberOf(view, company, record, code))
        throw new RecordCodeRefusal('numberOf');
      await write(view, (client) =>
        client.query(
          'SELECT platform.record_code_add($1,$2,$3,$4,NULL,$5,$6)',
          [
            type.editPermissionId,
            record.entityId,
            owner,
            record.recordId,
            code,
            form ?? null,
          ],
        ),
      );
    },

    async make(view, company, record, form) {
      const { type, owner } = await changeable(view, company, record);
      if (!type.makes) throw new RecordCodeRefusal('notMadeHere');
      await live(view, company, record);
      const { rows } = await write(view, (client) =>
        client.query<{ code: string }>(
          'SELECT platform.record_code_make($1,$2,$3,$4,NULL,$5) AS code',
          [
            type.editPermissionId,
            record.entityId,
            owner,
            record.recordId,
            form ?? null,
          ],
        ),
      );
      return rows[0]!.code;
    },

    async takeOff(view, company, record, codeId, form) {
      const { type, owner } = await changeable(view, company, record);
      if (!UUID.test(codeId)) return false;
      const { rows } = await write(view, (client) =>
        client.query<{ off: boolean }>(
          'SELECT platform.record_code_remove($1,$2,$3,$4,$5,$6) AS off',
          [
            type.editPermissionId,
            record.entityId,
            owner,
            record.recordId,
            codeId,
            form ?? null,
          ],
        ),
      );
      return rows[0]!.off;
    },

    async move(view, company, record, codeId, to, form) {
      const from = await changeable(view, company, record);
      const other = await changeable(view, company, to);
      await live(view, company, to);
      if (!UUID.test(codeId)) throw new RecordCodeRefusal('gone');
      await write(view, (client) =>
        client.query(
          'SELECT platform.record_code_move($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
          [
            from.type.editPermissionId,
            record.entityId,
            from.owner,
            record.recordId,
            codeId,
            other.type.editPermissionId,
            to.entityId,
            other.owner,
            to.recordId,
            form ?? null,
          ],
        ),
      );
    },

    async did(view, form) {
      if (!UUID.test(form)) return [];
      const { rows } = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{ code: string; e: string; r: string; added: boolean }>(
            'SELECT code, entity_id AS e, record_id::text AS r, added FROM platform.record_code_did($1)',
            [form],
          ),
      );
      return rows.map(({ code, e, r, added }) => ({
        code,
        added,
        entityId: e,
        recordId: r,
      }));
    },
  };
}
