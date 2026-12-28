import type { Pool, PoolClient } from 'pg';

import {
  pinnedRecordCodes,
  type BoundRecordCodes,
} from '../../canonical-model/src/record-codes.js';
import { recordsNamed } from '../../runtime/src/named-records.js';
import {
  RecordCodeRefusal,
  type CodedRecord,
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
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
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
];

/**
 * SCAN-1: which record a code belongs to (0393). Every answer is asked as the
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

  /** The type and the record's company, once this person may change its codes. */
  async function changeable(
    view: RequestRuntimeView,
    company: string | null,
    record: CodedRecord,
  ): Promise<{ type: BoundRecordCodes; owner: string | null }> {
    const type = typeOf(view, record.entityId);
    if (!type || !(await mayOpen(view, company, record)))
      throw new RecordCodeRefusal('notFound');
    const owner = companyOf(view, record.entityId, company);
    if (
      (await operations.previewTaskEligibility(
        view,
        [type.editOperationId],
        owner,
      )) !== 'eligible'
    )
      throw new RecordCodeRefusal('notAllowed');
    return { type, owner };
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
      const { rows } = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{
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
          ),
      );
      return rows.map((row) => ({
        codeId: row.code_id,
        code: row.code,
        made: row.made,
        trackingNumber: row.tracking_number,
        addedAt: row.added_at.toISOString(),
        removedAt: row.removed_at?.toISOString() ?? null,
      }));
    },

    async add(view, company, record, code) {
      const { type, owner } = await changeable(view, company, record);
      // One text, one record: a scan of another record's number would ask.
      const { records } = await recordsNamed({ view, company, queries }, code);
      if (records.some((one) => one.recordId !== record.recordId))
        throw new RecordCodeRefusal('numberOf');
      await write(view, (client) =>
        client.query('SELECT platform.record_code_add($1,$2,$3,$4,NULL,$5)', [
          type.editPermissionId,
          record.entityId,
          owner,
          record.recordId,
          code,
        ]),
      );
    },

    async make(view, company, record) {
      const { type, owner } = await changeable(view, company, record);
      if (!type.makes) throw new RecordCodeRefusal('notMadeHere');
      const { rows } = await write(view, (client) =>
        client.query<{ code: string }>(
          'SELECT platform.record_code_make($1,$2,$3,$4,NULL) AS code',
          [type.editPermissionId, record.entityId, owner, record.recordId],
        ),
      );
      return rows[0]!.code;
    },

    async takeOff(view, company, record, codeId) {
      const { type, owner } = await changeable(view, company, record);
      if (!UUID.test(codeId)) return false;
      const { rows } = await write(view, (client) =>
        client.query<{ off: boolean }>(
          'SELECT platform.record_code_remove($1,$2,$3,$4,$5) AS off',
          [
            type.editPermissionId,
            record.entityId,
            owner,
            record.recordId,
            codeId,
          ],
        ),
      );
      return rows[0]!.off;
    },
  };
}
