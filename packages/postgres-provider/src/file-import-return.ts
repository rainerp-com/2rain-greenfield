import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import {
  fileImportOf,
  fileImportsFor,
} from '../../canonical-model/src/file-import.js';
import { hasSource } from '../../canonical-model/src/source-list.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  FileImportUnavailable,
  type FileImportReturn,
  type FileImportTarget,
  type RecordFileImportGateway,
} from '../../runtime/src/record-file-import.js';
import { RecordImportRefusal } from '../../runtime/src/record-import.js';
import {
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
  type LegalEntityReadScope,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import {
  ModuleRuntimeInterpreterError,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { servedFileImport } from './file-import-part.js';
import { companyAccountHorizon } from './open-item-detail.js';
import { currentPolicyVersionOf } from './current-policy.js';
import {
  boundedImportAttempt,
  publicImportFailure,
} from './record-import-jobs.js';
import { importRecordReader } from './record-import-rehearsal.js';
import { readRecordLabels, UNTITLED_RECORD } from './record-labels.js';
import { lockForMerge } from './record-merge-lock.js';
import { namingColumns, parentOf } from './record-merge-references.js';
import {
  commitConfirmedSteps,
  commitRecordWrites,
  recordWriterRequestKey,
  withConfirmedStepRequest,
  withRecordWrite,
  withRecordWriterChildRequest,
  rowPastOthers,
} from './record-writer-transaction.js';
import { withTrustedRequestRead } from './request-context.js';
import { holdBusinessWriteFence } from './write-fence.js';

/** So many records are archived in one transaction: each keeps within the
 * writer's time, and a press that is stopped has done whole parts only. */
const AT_ONCE = 20;
const quoted = (name: string) => '"' + name.replaceAll('"', '""') + '"';

/** What `press_touched` answers, as the reason a record stays. */
export const HAPPENED: Readonly<Record<string, string>> = {
  approval: 'An approval was asked for it.',
  billed: 'It was billed.',
  booking: 'It was booked.',
  changed: 'It was changed after the import.',
  clock: 'Time was clocked on it.',
  custody: 'It was handed over.',
  made: 'Another record was made from it.',
  message: 'Somebody wrote about it.',
  moved: 'It was moved to another step.',
  paper: 'A file or a paper was added to it.',
  posted: 'It is in the books.',
  sent: 'Something was sent out for it.',
  signature: 'A signature was asked for it.',
  stock: 'Stock was moved or costed for it.',
  worked: 'Work was written down on it.',
};

/** One value that stood on a record before a row changed it, by its field. */
export interface StoodBefore {
  readonly f: string;
  readonly l: string;
  readonly v: string;
}
export interface Made {
  readonly entityId: string;
  readonly recordId: string;
  readonly row: number;
  /** It was there, and the import changed it: what stood on it before. */
  readonly before: readonly StoodBefore[] | null;
}
export interface Use {
  readonly entityId: string;
  readonly recordId: string;
}

/**
 * IMPORT-FILE-1: which file a record came from, and "Take this import back":
 * the ordinary archive of each record the import made and nothing uses, in the
 * person's own right to archive it. What is used is found by the same walk a
 * merge of two records makes: every link and every stored ID, on any live
 * record of any company. So does what somebody changed or worked on since: a
 * credit hold is not archived in silence. Both are asked inside each part, and
 * again after its archives, on the locks those took; the revisions are read
 * before the question, so that a change in between is refused by the archive.
 */
export function fileImportReturns(options: {
  readonly pool: Pool;
  readonly operations: SemanticOperationGateway;
  readonly queries: SemanticQueryGateway;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly policy: CurrentPolicyGateway;
  readonly storage: (
    releaseId: string,
  ) => Promise<StorageTargetPayloadV1 | null>;
  readonly target: (
    view: RequestRuntimeView,
    input: FileImportTarget,
  ) => Promise<{
    readonly scope: LegalEntityReadScope;
    readonly owned: boolean;
    readonly readBackQueryId: string;
  }>;
}): Pick<RecordFileImportGateway, 'imports' | 'takeBack' | 'origin'> {
  const { pool, operations, queries, mediation, target } = options;
  const read = <T>(
    view: RequestRuntimeView,
    run: (client: PoolClient) => Promise<T>,
  ) =>
    withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      run,
    );
  const partOf = (view: RequestRuntimeView, entityId: string) =>
    fileImportOf(view.projections.surface.payload, entityId);
  const partsOf = (view: RequestRuntimeView, entityId: string) =>
    fileImportsFor(view.projections.surface.payload, entityId);
  /** The names this reader may see, by change document (0298). */
  async function namesOf(
    client: PoolClient,
    permissionId: string,
    entityId: string,
    company: string | null,
    documents: readonly string[],
  ) {
    const { rows } = await client.query<{ id: string; name: string | null }>(
      'SELECT document_id::text AS id, name FROM platform.record_change_people($1,$2,$3,$4)',
      [permissionId, entityId, company, documents],
    );
    return new Map(rows.map(({ id, name }) => [id, name]));
  }

  /** Every operation this press needs; archived one by one below. */
  async function mayReturn(
    view: RequestRuntimeView,
    input: FileImportTarget,
    owned: boolean,
  ) {
    const part = partOf(view, input.entityId);
    const types = [
      input.entityId,
      ...(part?.companion ? [part.companion.entityId] : []),
    ].map((entityId) => archiveOf(view, entityId)?.operationId);
    return (
      types.every((id) => id !== undefined) &&
      (await operations.previewTaskEligibility(
        view,
        types as string[],
        owned ? input.company : null,
      )) === 'eligible'
    );
  }

  /** Whether this person may undo the step an import ran on each record. */
  const mayUndo = async (
    view: RequestRuntimeView,
    input: FileImportTarget,
    owned: boolean,
    undo: string | null,
  ) =>
    undo !== null &&
    parsePinnedOperationCatalog(view.projections.operation.payload).some(
      (o) => o.operationId === undo && o.lifecycle === 'active',
    ) &&
    (await operations.previewTaskEligibility(
      view,
      [undo],
      owned ? input.company : null,
    )) === 'eligible';

  /**
   * IMPORT-BOOKS-1: records whose step was run are not archived: each is undone
   * by the step's own button, in a transaction of its own. The import keeps
   * which step ran and what undoes it, so a page that was changed since says
   * nothing here. What the engine refuses stays, in its words.
   */
  async function undoEach(
    view: RequestRuntimeView,
    input: FileImportTarget,
    owned: boolean,
    importId: string,
    undo: string,
    open: readonly { readonly one: Made; readonly revision: number }[],
    why: Map<string, string | Use>,
  ): Promise<number> {
    const context = trustedContextForRequestRuntimeView(view);
    let undone = 0;
    for (const { one, revision } of open) {
      const request = {
        recordId: one.recordId,
        expectedRevision: revision,
        arguments: {},
      };
      try {
        await commitConfirmedSteps(pool, context, randomUUID(), async () => {
          await withConfirmedStepRequest(view, randomUUID(), async (child) => {
            const done = await operations.invoke(
              child,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: undo,
                input: request,
                confirmationGrant: mediation.issueOrdinaryGrant(
                  child,
                  undo,
                  request,
                ),
                idempotencyKey: randomUUID(),
              },
              mediation.issueInvocation(
                child,
                'UI',
                owned ? input.company : null,
              ),
            );
            if (done.outcome !== 'succeeded')
              throw new Error('It could not be undone.');
          });
          await withRecordWrite(pool, context, (client) =>
            client.query('SELECT platform.return_file_import($1,$2)', [
              importId,
              JSON.stringify([{ e: one.entityId, r: one.recordId }]),
            ]),
          );
        });
        undone++;
      } catch (error) {
        const { sentence } = error as { sentence?: unknown };
        why.set(
          one.recordId,
          typeof sentence === 'string'
            ? sentence
            : 'It is no longer as the import left it: something stands on it, or its books are closed.',
        );
      }
    }
    return undone;
  }

  /** What happened with each record of the import since, if anything. */
  async function happened(
    client: PoolClient,
    asked: readonly unknown[],
    working: string,
  ): Promise<ReadonlyMap<string, ReadonlySet<string>>> {
    const { rows } = await client.query<{ id: string; what: string }>(
      'SELECT record_id::text AS id, what FROM platform.file_import_worked_on($1,$2,$3,$4,$5)',
      [...asked, working],
    );
    const found = new Map<string, Set<string>>();
    for (const { id, what } of rows)
      found.set(id, (found.get(id) ?? new Set()).add(what));
    return found;
  }

  return {
    async imports(view, input) {
      const { owned } = await target(view, input);
      const { permissionId } = partOf(view, input.entityId)!;
      const company = owned ? input.company : null;
      const { imports, zone } = await read(view, async (client) => {
        const { rows } = await client.query<{
          import_id: string;
          file_name: string;
          imported_at: Date;
          document_id: string;
          records: number;
          returned: number;
          changed: number;
          step_id: string | null;
          undo_id: string | null;
        }>(
          'SELECT import_id::text, file_name, imported_at, document_id::text, records, returned, changed, step_id, undo_id FROM platform.file_import_list($1,$2,$3)',
          [permissionId, input.entityId, company],
        );
        const names = await namesOf(
          client,
          permissionId,
          input.entityId,
          company,
          rows.map((row) => row.document_id),
        );
        return {
          zone: (await companyAccountHorizon(client, input.company)).zone,
          imports: rows.map((row) => ({
            importId: row.import_id,
            fileName: row.file_name,
            at: row.imported_at.toISOString(),
            by: names.get(row.document_id) ?? null,
            records: row.records,
            returned: row.returned,
            changed: row.changed,
            step: row.step_id,
            undo: row.undo_id,
          })),
        };
      });
      const archives = await mayReturn(view, input, owned);
      const undoes = new Map<string | null, boolean>();
      for (const { undo } of imports)
        if (!undoes.has(undo))
          undoes.set(undo, await mayUndo(view, input, owned, undo));
      return {
        imports: imports.map(({ step, undo, ...one }) => ({
          ...one,
          mayReturn: step ? undoes.get(undo)! : archives,
          ...(step && !undo && { stays: true as const }),
        })),
        zone,
        mayReturn: archives,
      };
    },

    async takeBack(view, input, importId) {
      const t = await target(view, input);
      if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(importId))
        throw new FileImportUnavailable();
      const { permissionId } = partOf(view, input.entityId)!;
      const company = t.owned ? input.company : null;
      const storage = await options.storage(view.release.releaseId);
      const asked = [permissionId, input.entityId, company, importId];
      const { made, fileName, step, undo } = await read(
        view,
        async (client) => ({
          made: (
            await client.query<{
              e: string;
              r: string;
              n: number;
              w: readonly StoodBefore[] | null;
            }>(
              'SELECT entity_id AS e, record_id::text AS r, file_row AS n, before_values AS w FROM platform.file_import_rows($1,$2,$3,$4)',
              asked,
            )
          ).rows.map(({ e, r, n, w }): Made => ({
            entityId: e,
            recordId: r,
            row: n,
            before: w,
          })),
          ...((
            await client.query<{
              fileName: string;
              step: string | null;
              undo: string | null;
            }>(
              'SELECT file_name AS "fileName", step_id AS step, undo_id AS undo FROM platform.file_import_list($1,$2,$3) WHERE import_id=$4',
              asked,
            )
          ).rows[0] ?? { fileName: undefined, step: null, undo: null }),
        }),
      );
      if (
        !(step
          ? await mayUndo(view, input, t.owned, undo)
          : await mayReturn(view, input, t.owned))
      )
        throw new FileImportUnavailable();
      const mains = made.filter((one) => one.entityId === input.entityId);
      if (!storage || !mains.length || fileName === undefined)
        throw new FileImportUnavailable();
      const reader = importRecordReader(
        queries,
        view,
        t.scope,
        t.readBackQueryId,
        t.owned,
        true,
      );

      const why = new Map<string, string | Use>();
      let archived = 0;
      let before = 0;
      let unfinished = false;
      let open: Made[] = [];
      const undoing: { one: Made; revision: number }[] = [];
      const undoneOf = partsOf(view, input.entityId)
        .map((one) => servedFileImport(view, one)?.step)
        .find((one) => one !== undefined && one.undo === undo)?.gone;
      const isGone = (values: Readonly<Record<string, unknown>>) =>
        step !== null &&
        undoneOf !== undefined &&
        undoneOf.values.includes(String(values[undoneOf.fieldId]));
      for (const one of mains) {
        const { outcome, records } = await reader(one.recordId);
        if (one.before !== null)
          // It is not of this import: only one of its values was.
          why.set(
            one.recordId,
            outcome === 'exact'
              ? `It was there before this import, which changed it. Before that stood on it: ${stoodWords(one.before, records[0]!)}. It is not put back; change it by hand if it was wrong.`
              : 'You may not open it.',
          );
        else if (outcome !== 'exact')
          why.set(one.recordId, 'You may not open it.');
        else if (records[0]!.archived || isGone(records[0]!.values)) before++;
        else if (step) undoing.push({ one, revision: records[0]!.revision });
        else open.push(one);
      }

      if (step)
        archived = await undoEach(
          view,
          input,
          t.owned,
          importId,
          undo!,
          undoing,
          why,
        );

      const revisions = async (client: PoolClient, some: readonly Made[]) => {
        const standing = new Map<
          string,
          { revision: string; archived: boolean }
        >();
        for (const entityId of new Set(some.map((one) => one.entityId))) {
          const entity = storage.entities.find((e) => e.entityId === entityId)!;
          const { rows } = await withModuleRuntimeRole(client, () =>
            client.query<{ id: string; revision: string; archived: boolean }>(
              `SELECT ${quoted(entity.recordIdentity.column)}::text AS id,
                      ${quoted(entity.optimisticRevision.column)}::text AS revision,
                      ${quoted(entity.archive.archivedAtColumn)} IS NOT NULL AS archived
                 FROM north_star_module.${quoted(entity.physicalTableName)}
                WHERE ${quoted(entity.recordIdentity.column)} = ANY($1::uuid[])`,
              [some.map((one) => one.recordId)],
            ),
          );
          for (const { id, ...row } of rows) standing.set(id, row);
        }
        return standing;
      };

      /** One part, whole or not at all; what stays is noted with its reason. */
      const part = (some: readonly Made[]) => {
        const attempt = randomUUID();
        return boundedImportAttempt((evaluated) =>
          commitRecordWrites(
            pool,
            trustedContextForRequestRuntimeView(view),
            attempt,
            async (client) => {
              const stays = new Map<string, string | Use>();
              if (
                !(await holdBusinessWriteFence(client, {
                  ...view.pointer,
                  releaseId: view.release.releaseId,
                }))
              )
                throw new RecordImportRefusal('import.reviewChanged');
              const epoch = await client.query<{ version: string }>(
                'SELECT platform.lock_current_policy_epoch($1,$2) AS version',
                [view.tenantId, view.environmentId],
              );
              if (
                currentPolicyVersionOf(epoch.rows[0]?.version) !==
                view.entryPolicyVersion
              )
                throw new RecordImportRefusal('import.reviewChanged');
              await client.query(
                'SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
                [
                  [
                    'file-import',
                    view.tenantId,
                    view.environmentId,
                    input.entityId,
                  ].join(':'),
                ],
              );
              // Whoever stores one of these IDs as text waits, or was first.
              const ids = some.map((one) => one.recordId).sort();
              const uses = await withModuleRuntimeRole(client, async () => {
                for (const id of ids) await lockForMerge(client, id);
                return usesOf(client, storage, input.entityId, ids);
              });
              const besideOf = (one: Made) =>
                made.filter(
                  (other) =>
                    other.row === one.row &&
                    other.before === null &&
                    other.entityId !== one.entityId,
                );
              // First as they stand, then whether anything happened: a change
              // that comes after the question meets another revision.
              const standing = await revisions(
                client,
                some.flatMap((one) => [one, ...besideOf(one)]),
              );
              const since = await happened(client, asked, input.company);
              const done: Made[] = [];
              for (const [index, one] of some.entries()) {
                const beside = besideOf(one);
                const use =
                  uses.get(one.recordId) ?? sinceWords([one, ...beside], since);
                if (use) {
                  stays.set(one.recordId, use);
                  continue;
                }
                await client.query('SAVEPOINT import_return_row');
                const refused = await (async () => {
                  // A role stands on its customer: it goes first.
                  for (const [step, row] of [...beside, one].entries()) {
                    const answer = await archiveMade(
                      options,
                      view,
                      t.owned ? input.company : null,
                      row,
                      standing.get(row.recordId),
                      recordWriterRequestKey(
                        'commit',
                        attempt,
                        1,
                        index + 1,
                        step + 1,
                      ),
                    );
                    if (answer) return answer;
                  }
                  return null;
                })();
                if (refused) {
                  await client.query('ROLLBACK TO SAVEPOINT import_return_row');
                  stays.set(one.recordId, refused);
                } else done.push(...beside, one);
                await client.query('RELEASE SAVEPOINT import_return_row');
                evaluated(one.row);
              }
              const late = await withModuleRuntimeRole(client, () =>
                usesOf(
                  client,
                  storage,
                  input.entityId,
                  done.map((one) => one.recordId),
                ),
              );
              // Our own archives are changes; anything else came in between.
              const after = await happened(client, asked, input.company);
              if (
                late.size ||
                done.some((one) =>
                  [...(after.get(one.recordId) ?? [])].some(
                    (what) => what !== 'changed',
                  ),
                )
              )
                throw new NamedMeanwhile();
              if (done.length)
                await client.query(
                  'SELECT platform.return_file_import($1,$2)',
                  [
                    importId,
                    JSON.stringify(
                      done.map((one) => ({ e: one.entityId, r: one.recordId })),
                    ),
                  ],
                );
              return {
                stays,
                archived: done.filter((one) => one.entityId === input.entityId)
                  .length,
              };
            },
          ),
        );
      };

      // What one record of this import used may be free once that one is
      // archived, so what stays is asked again until nothing more goes.
      try {
        for (let went = true; went && open.length;) {
          went = false;
          const again: Made[] = [];
          for (let at = 0; at < open.length; at += AT_ONCE) {
            const some = open.slice(at, at + AT_ONCE);
            const result = await part(some).catch((error: unknown) => {
              // Named or worked on meanwhile: asked again from the start.
              if (error instanceof NamedMeanwhile) return part(some);
              throw error;
            });
            archived += result.archived;
            went ||= result.archived > 0;
            for (const one of some) {
              const reason = result.stays.get(one.recordId);
              if (reason === undefined) why.delete(one.recordId);
              else {
                why.set(one.recordId, reason);
                again.push(one);
              }
            }
          }
          open = again;
        }
      } catch (error) {
        // Time ran out, or the application changed meanwhile: whole parts are
        // done, and the page says so. Anything else is a fault and reads as one.
        if (
          !archived &&
          !['import.timeout', 'import.reviewChanged'].includes(
            publicImportFailure(error).code,
          )
        )
          throw error;
        unfinished = true;
        for (const one of open)
          if (!why.has(one.recordId)) {
            const now = await reader(one.recordId);
            if (now.outcome === 'exact' && !now.records[0]!.archived)
              why.set(one.recordId, 'Not reached yet.');
          }
      }

      const label = async (use: Use) =>
        (
          await readRecordLabels(
            queries,
            view,
            use.entityId,
            [use.recordId],
            input.company,
          )
        ).get(use.recordId) ?? UNTITLED_RECORD;
      const typeOf = (entityId: string) =>
        typeLabel(view, entityId) ?? 'Another record';
      const stay: FileImportReturn['stay'][number][] = [];
      for (const one of mains) {
        const reason = why.get(one.recordId);
        if (reason === undefined) continue;
        stay.push({
          row: one.row,
          name: await label({
            entityId: one.entityId,
            recordId: one.recordId,
          }),
          why:
            typeof reason === 'string'
              ? reason
              : `Used by ${typeOf(reason.entityId)}: ${await label(reason)}.`,
        });
      }
      return {
        fileName,
        archived,
        ...(step ? { undone: true as const } : {}),
        before,
        stay,
        ...(unfinished ? { unfinished: true as const } : {}),
      };
    },

    async origin(view, entityId, recordId, company) {
      const part = partOf(view, entityId);
      if (!part) return null;
      return read(view, async (client) => {
        const { rows } = await client.query<{
          file_name: string;
          file_row: number;
          imported_at: Date;
          document_id: string;
          returned_at: Date | null;
          returned_document: string | null;
        }>(
          'SELECT file_name, file_row, imported_at, document_id::text, returned_at, returned_document::text FROM platform.file_import_of($1,$2,$3,$4)',
          [part.permissionId, entityId, company, recordId],
        );
        const [row] = rows;
        if (!row) return null;
        const names = await namesOf(
          client,
          part.permissionId,
          entityId,
          company,
          [
            row.document_id,
            ...(row.returned_document ? [row.returned_document] : []),
          ],
        );
        return {
          fileName: row.file_name,
          row: row.file_row,
          at: row.imported_at.toISOString(),
          by: names.get(row.document_id) ?? null,
          zone: company
            ? (await companyAccountHorizon(client, company)).zone
            : 'UTC',
          ...(row.returned_at && {
            returned: {
              at: row.returned_at.toISOString(),
              by: names.get(row.returned_document!) ?? null,
            },
          }),
        };
      });
    },
  };
}

type ReturnParts = Pick<
  Parameters<typeof fileImportReturns>[0],
  'operations' | 'mediation'
>;
export const archiveOf = (view: RequestRuntimeView, entityId: string) =>
  parsePinnedOperationCatalog(view.projections.operation.payload).find(
    (o) =>
      o.effect.kind === 'archiveRecordEffect' &&
      o.lifecycle === 'active' &&
      o.effect.entity.targetId === entityId,
  );

/** The live records that name any of these, the ones that open. */
export async function usesOf(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  entityId: string,
  ids: readonly string[],
  /** Lines that go with these records: none of them is a use. */
  own: readonly string[] = [],
): Promise<ReadonlyMap<string, Use>> {
  const found = new Map<string, Use>();
  const family = new Set([entityId]);
  for (const source of storage.entities) {
    if (source.lifecycle !== 'active') continue;
    const columns = namingColumns(storage, source, family);
    if (!columns.length) continue;
    const up = parentOf(storage, source);
    const its = 'r.' + quoted(source.recordIdentity.column);
    const { rows } = await client.query<{ used: string; by: string }>(
      `SELECT DISTINCT ON (named.id) named.id AS used, ${
        up ? 'r.' + quoted(up.link.relationColumn.physicalName) : its
      }::text AS by
         FROM north_star_module.${quoted(source.physicalTableName)} r
         CROSS JOIN LATERAL (VALUES ${columns
           .map((c) => `(r.${quoted(c.name)}::text)`)
           .join(',')}) named(id)
        WHERE r.${quoted(source.archive.archivedAtColumn)} IS NULL
          AND (${columns
            .map(
              (c) =>
                `r.${quoted(c.name)} = ANY($1::${c.uuid ? 'uuid' : 'text'}[])`,
            )
            .join(' OR ')})
          AND named.id = ANY($1::text[]) AND ${its}::text <> named.id
          AND ${its}::text <> ALL ($2::text[])
        ORDER BY named.id, by`,
      [ids, own],
    );
    for (const { used, by } of rows)
      if (!found.has(used))
        found.set(used, {
          entityId: up?.parent.entityId ?? source.entityId,
          recordId: by,
        });
  }
  return found;
}

/** Null: archived. Otherwise why the ordinary archive refuses it. */
export async function archiveMade(
  { operations, mediation }: ReturnParts,
  view: RequestRuntimeView,
  company: string | null,
  one: Pick<Made, 'entityId' | 'recordId'>,
  standing: { revision: string; archived: boolean } | undefined,
  idempotencyKey: string,
): Promise<string | null> {
  const definition = archiveOf(view, one.entityId);
  if (!definition) return 'Records of its type are not archived.';
  if (!standing) return 'It is no longer there.';
  if (standing.archived) return 'Somebody archived a part of it by hand.';
  const request = {
    recordId: one.recordId,
    expectedRevision: Number(standing.revision),
  };
  try {
    const result = await rowPastOthers(() =>
      withRecordWriterChildRequest(view, (child) =>
        operations.invoke(
          child,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: definition.operationId,
            input: request,
            confirmationGrant:
              definition.confirmation === 'humanRequired'
                ? mediation.issueOrdinaryGrant(
                    child,
                    definition.operationId,
                    request,
                  )
                : null,
            idempotencyKey,
          },
          mediation.issueInvocation(child, 'UI', company),
        ),
      ),
    );
    return result.outcome === 'succeeded' ? null : 'It could not be archived.';
  } catch (error) {
    if (
      !(error instanceof ModuleRuntimeInterpreterError) ||
      error.providerMetadata
    )
      throw error;
    if (error.code === 'MODULE_ARCHIVE_RESTRICTED')
      return error.details.dependentKind === 'line'
        ? 'Lines or addresses were added to it.'
        : 'Another record uses it.';
    if (error.code === 'MODULE_REVISION_CONFLICT') return HAPPENED.changed!;
    return error.code === 'MODULE_ARCHIVE_BOOKED'
      ? error.message.replace(/ Nothing was changed\.$/u, '')
      : 'It is no longer as the import left it, and its own rules keep it.';
  }
}

/** What stood on it, as far as this person may see it now: it was written down
 * with what the one who brought the list in could see. */
function stoodWords(
  before: readonly StoodBefore[],
  record: {
    readonly values: Readonly<Record<string, unknown>>;
    readonly withheldFieldIds?: readonly string[];
  },
): string {
  const shown = before.filter(
    ({ f }) => !record.withheldFieldIds?.includes(f) && f in record.values,
  );
  return [
    ...shown.map(({ l, v }) => `${l}: ${v || 'empty'}`),
    ...(shown.length < before.length ? ['something you may not see'] : []),
  ].join('; ');
}

/** The reason of a record, or of what was made with it; the plainest last. */
export function sinceWords(
  records: readonly Pick<Made, 'recordId'>[],
  since: ReadonlyMap<string, ReadonlySet<string>>,
): string | undefined {
  const what = records.flatMap((one) => [...(since.get(one.recordId) ?? [])]);
  const [first] = [
    ...what.filter((one) => one !== 'changed').sort(),
    ...what.filter((one) => one === 'changed'),
  ];
  return first === undefined
    ? undefined
    : (HAPPENED[first] ?? 'Something has happened with it since.');
}

/** Somebody named one of these, or worked on it, while they were archived. */
export class NamedMeanwhile extends Error {
  readonly sentence =
    'Somebody used it, or worked on it, just when it was its turn, so it stays. Take it back again.';
}

export function typeLabel(view: RequestRuntimeView, entityId: string) {
  const { surfaces = [] } = view.projections.surface.payload as {
    readonly surfaces?: readonly {
      readonly label?: string;
      readonly surfaceRole?: string;
      readonly dataSourceQueryId?: string;
      readonly lifecycle?: string;
      readonly list?: unknown;
    }[];
  };
  const { queries = [] } = view.projections.query.payload as {
    readonly queries?: readonly {
      readonly queryId: string;
      readonly sourceEntityId?: string;
    }[];
  };
  const own = new Set(
    queries
      .filter((query) => query.sourceEntityId === entityId)
      .map((query) => query.queryId),
  );
  return surfaces.find(
    (surface) =>
      surface.surfaceRole === 'list' &&
      surface.lifecycle === 'active' &&
      !hasSource(surface.list) &&
      own.has(surface.dataSourceQueryId ?? ''),
  )?.label;
}
