/** OUTSIDE-1-A6: files on the records of a house of made-up types. */
import { randomUUID } from 'node:crypto';

import { documentDeadline } from '../../packages/runtime/src/document-gateway.js';
import type { DemoActor } from '../agent/agent-world.js';
import { PLACE, type PlaceName } from './button-files-design.js';
import { entity, N } from './button-lists-design.js';
import { COMPANY, type TeaWorld } from './record-copy-world.js';

export const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

/** What a press says beside that it was made. */
export const notes = (result: { readonly capabilityResult?: unknown }) =>
  (
    (result.capabilityResult as { notes?: string[] } | undefined)?.notes ?? []
  ).join(' ');

export function filesOf({ app, as, pool }: TeaWorld) {
  const documents = app.runtime.documents!;
  const at = (of: string, recordId: string, companyId: string = COMPANY) => ({
    surfaceId: `${N}surface.${of}_detail`,
    recordId,
    companyId,
  });
  const add = (
    of: string,
    recordId: string,
    where: PlaceName,
    fileName: string,
    { actor = 'manager' as DemoActor, company = COMPANY as string } = {},
  ) =>
    as(actor, (view) => {
      const limit = documentDeadline();
      const { field, kind } = PLACE[where] as { field: string; kind?: string };
      return documents.upload(
        view,
        at(of, recordId, company),
        {
          retryKey: randomUUID(),
          fieldId: field,
          categoryId: kind ?? null,
          fileName,
          contentType: 'image/png',
        },
        () => Promise.resolve(PIXEL),
        limit.signal,
        limit,
      );
    });
  const files = (
    of: string,
    recordId: string,
    company: string = COMPANY,
    actor: DemoActor = 'manager',
  ) => as(actor, (view) => documents.list(view, at(of, recordId, company)));
  /** The names of the files a person finds there, in order. */
  const names = async (...of: Parameters<typeof files>) =>
    (await files(...of)).map(({ fileName }) => fileName).sort();
  const open = async (of: string, recordId: string, fileName: string) => {
    const file = (await files(of, recordId)).find(
      (one) => one.fileName === fileName,
    )!;
    let bytes = 0;
    await as('manager', (view) =>
      documents.read(
        view,
        at(of, recordId),
        file.linkId,
        file.versionId,
        (_, body) => {
          bytes = body.length;
        },
      ),
    );
    return bytes;
  };
  const turn = async (
    of: string,
    recordId: string,
    linkId: string,
    off: boolean,
    seen: number,
  ) =>
    as('manager', (view) =>
      documents.turnFile!(view, at(of, recordId), {
        linkId,
        off,
        reason: off ? 'wrong one' : '',
        seen,
      }),
    );
  /** A file that was sent and is not on the record: not checked, refused, or
   * passed and never put there. Bytes of its own, unless they are said. */
  const waiting = async (
    of: string,
    recordId: string,
    where: PlaceName,
    clean: boolean | null,
    bytes = Buffer.concat([PIXEL, Buffer.from(randomUUID())]),
  ) => {
    const { field, kind } = PLACE[where] as { field: string; kind?: string };
    const view = await as('manager', (one) => Promise.resolve(one));
    const upload = randomUUID();
    await pool.query(
      `INSERT INTO platform.document_upload_staging (tenant_id,environment_id,upload_id,principal_id,owner_scope,
         entity_id,record_id,field_id,category_id,file_name,content_type,digest,bytes,scan_clean,scan_digest,scan_policy)
       SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,'secret-name.png','image/png',d,$10,$11,
         CASE WHEN $11::boolean IS NOT NULL THEN d END, CASE WHEN $11::boolean IS NOT NULL THEN 'scanner/v1' END
         FROM (SELECT encode(sha256($10::bytea),'hex') AS d) x`,
      [
        view.tenantId,
        view.environmentId,
        upload,
        view.principalId,
        COMPANY,
        entity(of),
        recordId,
        field,
        kind ?? null,
        bytes,
        clean,
      ],
    );
    return () =>
      pool.query(
        'UPDATE platform.document_upload_staging SET bytes=NULL, retired_at=clock_timestamp() WHERE upload_id=$1',
        [upload],
      );
  };
  const count = async (sql: string) =>
    (await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${sql}`))
      .rows[0]!.n;
  return {
    add,
    files,
    names,
    open,
    turn,
    waiting,
    links: () => count('platform.document_versions'),
    blobs: () => count('platform.document_blobs'),
  };
}
