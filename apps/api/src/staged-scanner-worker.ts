import { createServer } from 'node:http';
import { chmod } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import pg from 'pg';
import { z } from 'zod';
import { transferMilliseconds } from '../../../packages/canonical-model/src/documents.js';
import { saysWhatItLeftOut } from './scanner-limits.js';
import { pilotDocumentScanner } from './contact-document-scanner.js';

const binding = z.strictObject({
  tenantId: z.uuid(),
  environmentId: z.uuid(),
  principalId: z.uuid(),
  uploadId: z.uuid(),
  digest: z.string().regex(/^[0-9a-f]{64}$/u),
  revision: z.string(),
});
export async function startDocumentScanner(
  databaseUrl: string,
  socketPath: string,
  clamSocket: string,
  revision: string,
) {
  if (!isAbsolute(socketPath))
    throw new Error('Configure an absolute worker socket path.');
  const scanner = pilotDocumentScanner(clamSocket, revision);
  const trusted = saysWhatItLeftOut(scanner);
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max: 2,
    connectionTimeoutMillis: 3000,
  });
  try {
    const { rows } =
      await pool.query(`SELECT current_user='north_star_document_scanner' AND session_user=current_user
      AND NOT (rolsuper OR rolinherit OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)
      AND NOT EXISTS(SELECT FROM pg_auth_members WHERE member=r.oid) AS safe FROM pg_roles r WHERE rolname=current_user`);
    if (!rows[0]?.safe)
      throw new Error('A dedicated scanner login is required.');
    const server = createServer(async (req, res) => {
      let client: pg.PoolClient | undefined;
      try {
        if (req.method !== 'POST' || req.url !== '/scan')
          throw new Error('Invalid request.');
        let body = '';
        for await (const part of req) {
          body += String(part);
          if (body.length > 1024) throw new Error('Invalid binding.');
        }
        const b = binding.parse(JSON.parse(body));
        if (b.revision !== revision) throw new Error('Unknown scanner policy.');
        const keys = [
          b.tenantId,
          b.environmentId,
          b.principalId,
          b.uploadId,
          b.digest,
        ];
        await trusted();
        const verdictNow = async () =>
          (
            await client!.query<{ clean: boolean | null }>(
              'SELECT platform.lock_document_scan($1,$2,$3,$4,$5,$6) AS clean',
              [...keys, scanner.policyVersion],
            )
          ).rows[0]!.clean;
        client = await pool.connect();
        await client.query('BEGIN');
        await client.query("SET LOCAL statement_timeout='25s'");
        let clean = await verdictNow();
        if (clean === null) {
          const stage = (
            await client.query<{ bytes: Buffer; content_type: string }>(
              'SELECT * FROM platform.document_scan_content($1,$2,$3,$4,$5)',
              keys,
            )
          ).rows[0]!;
          // FILE-ROOM-1: a large file is looked at for a minute and more, and
          // nobody who changes a design or a right waits for that. All is
          // asked again afterwards.
          await client.query('COMMIT');
          const verdict = await scanner.scan({
            bytes: stage.bytes,
            contentType: stage.content_type,
            digest: b.digest,
            signal: AbortSignal.timeout(
              25000 + transferMilliseconds(stage.bytes.length),
            ),
          });
          if (verdict.digest !== b.digest)
            throw new Error('Staged content changed.');
          await client.query('BEGIN');
          await client.query("SET LOCAL statement_timeout='25s'");
          clean = await verdictNow();
          // Of two tries at once the bad answer counts, whichever came first.
          if (clean === null || (clean && !verdict.clean)) {
            clean = verdict.clean;
            await client.query(
              'SELECT platform.record_document_scan($1,$2,$3,$4,$5,$6,$7)',
              [...keys, scanner.policyVersion, clean],
            );
          }
        }
        await client.query('COMMIT');
        res.statusCode = clean ? 204 : 422;
      } catch (error) {
        if (client) {
          try {
            await client.query('ROLLBACK');
          } catch {
            client.release(true);
            client = undefined;
          }
        }
        // The file was replaced, taken back or its design changed: the scanner
        // itself is well.
        res.statusCode =
          (error as { code?: string }).code === 'D0409' ? 409 : 503;
      } finally {
        client?.release();
        res.end();
      }
    });
    server.requestTimeout = 30000;
    server.maxConnections = 4;
    // The containing directory is restricted to the scanner and ERP service accounts.
    await new Promise<void>((resolve, reject) =>
      server.once('error', reject).listen(socketPath, resolve),
    );
    await chmod(socketPath, 0o660);
    // Told at the start; asked again with the first file if it was not there yet.
    void trusted().catch(() => undefined);
    return {
      close: async () => {
        await new Promise<void>((resolve) => server.close(() => resolve()));
        await pool.end();
      },
    };
  } catch (error) {
    await pool.end();
    throw error;
  }
}
