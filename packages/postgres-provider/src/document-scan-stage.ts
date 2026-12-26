import type { Pool } from 'pg';
import {
  DocumentRequestError,
  type DocumentDeadline,
} from '../../runtime/src/document-gateway.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { DocumentScanner } from './document-content.js';
import { setTransactionDeadline } from './request-context.js';
import { isDocumentSqlCancellation } from './document-template-sources.js';

export function documentDatabaseError(
  error: unknown,
  deadline: DocumentDeadline,
): never {
  deadline.remainingMilliseconds();
  if (isDocumentSqlCancellation(error))
    throw new DocumentRequestError(408, 'The file response expired.');
  if (error instanceof Error && 'code' in error) {
    if (
      typeof error.code === 'string' &&
      /^D0(403|404|409|413|422)$/u.test(error.code)
    )
      throw new DocumentRequestError(
        Number(error.code.slice(2)),
        error.message,
      );
  }
  throw error;
}

export async function scanStage(
  pool: Pool,
  scanner: DocumentScanner,
  view: RequestRuntimeView,
  uploadId: string,
  digest: string,
  bytes: Buffer,
  contentType: string,
  deadline: DocumentDeadline,
) {
  const binding = [
    view.tenantId,
    view.environmentId,
    view.principalId,
    uploadId,
    digest,
    scanner.policyVersion,
  ];
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query('BEGIN');
    await setTransactionDeadline(client, deadline.remainingMilliseconds);
    const existing = await client.query<{ clean: boolean | null }>(
      'SELECT platform.lock_document_scan($1,$2,$3,$4,$5,$6) AS clean',
      binding,
    );
    let clean = existing.rows[0]!.clean;
    if (clean === null) {
      deadline.remainingMilliseconds();
      const verdict = await scanner.scan({
        bytes: Uint8Array.from(bytes),
        digest,
        contentType,
        signal: deadline.signal,
      });
      if (verdict.digest !== digest)
        throw new DocumentRequestError(
          422,
          'The scan did not match the staged file.',
        );
      clean = verdict.clean;
      await client.query(
        'SELECT platform.record_document_scan($1,$2,$3,$4,$5,$6,$7)',
        [...binding, clean],
      );
    }
    // Retain a scanner rejection even if the client disconnected during scanning.
    await client.query('COMMIT');
    return clean;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      discard = true;
    }
    return documentDatabaseError(error, deadline);
  } finally {
    client.release(discard);
  }
}
