/**
 * FILL-FROM-FILE slice 1: the `read` stage and the fill log, in PostgreSQL
 * (migration `form_fill_read_stage`). A file to fill a form from is staged
 * as `read` -- no record, no field -- content-checked by the same sniffing
 * every upload gets, and virus-scanned by the same staged scanner before
 * anything reads it. Only `platform.read_read_stage` hands its bytes back:
 * the caller's own, live, clean stage.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import {
  documentDeadline,
  DocumentRequestError,
} from '../../runtime/src/document-gateway.js';
import {
  FileReadRefusal,
  type FileReadContentType,
  type FileReadStore,
  type FormFillLogRow,
  type FormFillUsage,
} from '../../runtime/src/file-read.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  validateDocumentContent,
  type DocumentScanner,
  type StagedDocumentScanner,
} from './document-content.js';
import { scanStage } from './document-scan-stage.js';
import { withTrustedRequestTransaction } from './request-context.js';

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

export class PostgresFileReadStore implements FileReadStore {
  constructor(
    private readonly pool: Pool,
    private readonly scanner: DocumentScanner | StagedDocumentScanner,
    private readonly scannerPool: Pool | undefined,
  ) {}

  async stage(
    view: RequestRuntimeView,
    input: {
      readonly scope: string;
      readonly entityId: string;
      readonly fileName: string;
      readonly declaredType: string;
      readonly bytes: Buffer;
    },
    signal: AbortSignal,
  ) {
    const fileName = input.fileName.trim().replace(/[\\/\p{Cc}\p{Cf}]/gu, '_');
    if (!fileName || fileName.length > 180)
      throw new FileReadRefusal(
        400,
        'Use a file name with 1 to 180 characters.',
      );
    let contentType: FileReadContentType;
    try {
      contentType = (await validateDocumentContent(
        input.bytes,
        input.declaredType,
        signal,
      )) as FileReadContentType;
    } catch (error) {
      throw refusal(error);
    }
    const stageId = randomUUID();
    await this.#run(view, (client) =>
      client.query('SELECT platform.stage_read_upload($1,$2,$3,$4,$5,$6)', [
        input.scope,
        input.entityId,
        stageId,
        fileName,
        contentType,
        input.bytes,
      ]),
    );
    const digest = createHash('sha256').update(input.bytes).digest('hex');
    const scanner = this.scanner;
    const deadline = documentDeadline(signal, undefined, undefined, 60_000);
    let clean: boolean;
    try {
      clean =
        'scanStaged' in scanner
          ? await scanner.scanStaged(
              {
                tenantId: view.tenantId,
                environmentId: view.environmentId,
                principalId: view.principalId,
                uploadId: stageId,
                digest,
              },
              signal,
            )
          : await scanStage(
              this.scannerPool!,
              scanner,
              view,
              stageId,
              digest,
              input.bytes,
              contentType,
              deadline,
            );
    } catch (error) {
      await this.retire(view, [stageId]);
      throw refusal(error);
    }
    if (!clean) {
      await this.retire(view, [stageId]);
      throw new FileReadRefusal(
        422,
        'This file did not pass the safety check and was not read.',
      );
    }
    return { stageId, digest, contentType };
  }

  async read(view: RequestRuntimeView, stageId: string) {
    if (!uuid.test(stageId)) throw gone();
    const rows = await this.#run(view, (client) =>
      client.query<{
        bytes: Buffer;
        content_type: FileReadContentType;
        digest: string;
        file_name: string;
        entity_id: string;
        owner_scope: string;
      }>('SELECT * FROM platform.read_read_stage($1,$2)', [
        stageId,
        this.scanner.policyVersion,
      ]),
    );
    const row = rows.rows[0];
    if (!row) throw gone();
    return {
      ref: stageId,
      digest: row.digest,
      contentType: row.content_type,
      fileName: row.file_name,
      bytes: new Uint8Array(row.bytes),
      entityId: row.entity_id,
      scope: row.owner_scope,
    };
  }

  async retire(view: RequestRuntimeView, stageIds: readonly string[]) {
    for (const stageId of stageIds) {
      if (!uuid.test(stageId)) continue;
      try {
        await this.#run(view, (client) =>
          client.query('SELECT platform.unstage_document_upload($1)', [
            stageId,
          ]),
        );
      } catch {
        // Already retired, expired or busy: it expires within the hour.
      }
    }
  }

  async logSent(view: RequestRuntimeView, row: FormFillLogRow) {
    await this.#log(view, 'sent', row, null);
  }

  async logUsage(
    view: RequestRuntimeView,
    row: FormFillLogRow,
    usage: FormFillUsage,
  ) {
    await this.#log(view, 'usage', row, usage);
  }

  async spentTodayMicroUsd(view: RequestRuntimeView) {
    const result = await this.#run(view, (client) =>
      client.query<{ spent: string }>(
        'SELECT platform.form_fill_spent_today() AS spent',
      ),
    );
    return Number(result.rows[0]?.spent ?? 0);
  }

  #log(
    view: RequestRuntimeView,
    event: 'sent' | 'usage',
    row: FormFillLogRow,
    usage: FormFillUsage | null,
  ) {
    return this.#run(view, (client) =>
      client.query(
        'SELECT platform.record_form_fill($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',
        [
          row.fillId,
          event,
          row.scope,
          row.surfaceId,
          row.operationId,
          row.formKind,
          [...row.digests],
          row.provider,
          row.modelId,
          usage?.inputTokens ?? 0,
          usage?.outputTokens ?? 0,
          Math.round(usage?.costMicroUsd ?? 0),
          usage?.outcome ?? null,
          usage?.fieldsProposed ?? 0,
        ],
      ),
    );
  }

  async #run<T>(
    view: RequestRuntimeView,
    work: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await withTrustedRequestTransaction(
        this.pool,
        trustedContextForRequestRuntimeView(view),
        work,
        'read committed',
      );
    } catch (error) {
      throw refusal(error);
    }
  }
}

function gone() {
  return new FileReadRefusal(
    404,
    'One of your files is no longer available to read. Add it again.',
  );
}

/** Database and content refusals as one sentence and a status. */
function refusal(error: unknown): Error {
  if (error instanceof FileReadRefusal) return error;
  if (error instanceof DocumentRequestError)
    return new FileReadRefusal(error.status, error.message);
  if (
    error instanceof Error &&
    'code' in error &&
    typeof error.code === 'string' &&
    /^D0(404|409|413|415|422)$/u.test(error.code)
  )
    return new FileReadRefusal(Number(error.code.slice(2)), error.message);
  if (error instanceof Error && /content|size|type/iu.test(error.message))
    return new FileReadRefusal(
      415,
      'Use a PDF, JPEG or PNG file to fill a form from.',
    );
  return error instanceof Error ? error : new Error(String(error));
}
