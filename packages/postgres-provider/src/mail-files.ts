/**
 * MAIL-2: the files of emails that came, for the block that fills a form from a
 * file. Only a person who reads the mailbox is told of one, asked of the database
 * at the list and again at the file. The block checks and scans it anew.
 */
import type { Pool } from 'pg';

import {
  SENDER_CHECKS,
  type SenderCheck,
} from '../../canonical-model/src/mail-source.js';
import type { FillFileSource } from '../../runtime/src/file-read.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { withTrustedRequestRead } from './request-context.js';

/** The newest ones; an older one is saved from the mailbox and added by hand. */
const MOST = 30;
const REF = /^([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\.(\d{1,2})$/u;

export const mailFiles = (pool: Pool): FillFileSource => ({
  list: (view, company) =>
    withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        withModuleRuntimeRole(client, async () => {
          const { rows } = await client.query<{
            id: string;
            no: number;
            name: string | null;
            from_address: string | null;
            came: string;
            check: SenderCheck;
          }>(
            `SELECT m.message_id::text AS id, (f->>'no')::integer AS no, f->>'name' AS name, m.from_address,
                    to_char(m.came_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS came, m.sender_check AS check
               FROM north_star_internal.mail_in_read($1, current_date - 30, NULL, NULL, 0) m, jsonb_array_elements(m.files) f
              WHERE NOT m.blanked AND f->>'why' IS NULL ORDER BY m.came_at DESC, m.message_id, 2 LIMIT ${String(MOST)}`,
            [company],
          );
          return rows.map(({ id, no, name, from_address, came, check }) => ({
            ref: `${id}.${String(no)}`,
            label: `${name || 'A file without a name'}, ${came}. It says it is from ${from_address ?? 'nobody'}. ${SENDER_CHECKS[check]}.`,
          }));
        }),
    ),
  read: async (view, company, ref) => {
    const named = REF.exec(ref);
    if (!named) return null;
    return withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) => {
        const { rows } = await client.query<{
          file_name: string | null;
          content_type: string;
          bytes: Buffer;
          sender_check: SenderCheck;
        }>('SELECT * FROM platform.mail_in_file($1, $2, $3)', [
          company,
          named[1],
          Number(named[2]),
        ]);
        const [file] = rows;
        return (
          file && {
            fileName: file.file_name || 'file',
            declaredType: file.content_type,
            bytes: file.bytes,
            notice: `“${file.file_name || 'The file'}” came by email. ${SENDER_CHECKS[file.sender_check]}. Compare it with what you expect before you save.`,
          }
        );
      },
    ).then((found) => found ?? null);
  },
});
