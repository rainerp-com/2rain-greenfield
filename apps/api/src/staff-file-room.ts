import pg from 'pg';
import type { StaffRealm } from './staff-protocol.js';
import { StaffServicesRefusal } from './staff-services.js';

/**
 * FILE-ROOM-1: `staff file-room` shows how much room for files the company of
 * this sign-in and the whole server have, and counts anew what is kept.
 *
 *   staff file-room
 *   staff file-room --gib 200 --ruling "<whose yes, and when>"
 *   staff file-room --server-gib 900 --ruling "<whose yes, and when>"
 *
 * Run by the installer on its own login; the only writer of the two numbers.
 */
const GiB = 1024 ** 3;
export interface FileRoomRequest {
  readonly gib?: number;
  readonly serverGib?: number;
  readonly ruling?: string;
}
const refuse = (sentence: string): never => {
  throw new StaffServicesRefusal(sentence);
};

export function fileRoomRequest(args: readonly string[]): FileRoomRequest {
  const said = new Map<string, string>();
  for (let at = 0; at < args.length; at += 2) {
    const [name, value] = [args[at]!, args[at + 1]];
    if (!['--gib', '--server-gib', '--ruling'].includes(name) || !value?.trim())
      refuse(
        'Say it as: staff file-room [--gib N] [--server-gib N] --ruling "<whose yes, and when>". Nothing was changed.',
      );
    said.set(name, value!.trim());
  }
  const number = (name: string) => {
    const value = said.get(name);
    if (value === undefined) return undefined;
    if (!/^[1-9][0-9]{0,5}$/u.test(value))
      refuse(`${name} is a whole number of GiB. Nothing was changed.`);
    return Number(value);
  };
  const [gib, serverGib] = [number('--gib'), number('--server-gib')];
  const ruling = said.get('--ruling');
  if ((gib ?? serverGib) !== undefined && (!ruling || ruling.length > 500))
    refuse(
      'Name whose yes this is and when, with --ruling. Nothing was changed.',
    );
  return {
    ...(gib !== undefined && { gib }),
    ...(serverGib !== undefined && { serverGib }),
    ...(ruling && { ruling }),
  };
}

export interface FileRoom {
  readonly most: number;
  readonly kept: number;
  readonly server: {
    readonly most: number | null;
    readonly promised: number;
    readonly kept: number;
  };
}

export async function fileRoom(
  pool: pg.Pool,
  realm: Pick<StaffRealm, 'tenantId' | 'environmentId'>,
  { gib, serverGib, ruling }: FileRoomRequest,
): Promise<FileRoom> {
  const scope = [realm.tenantId, realm.environmentId];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const installed = await client.query(
      `SELECT FROM platform.staff_relying_parties
        WHERE (tenant_id,environment_id)=($1,$2) FOR UPDATE`,
      scope,
    );
    if (installed.rowCount !== 1)
      refuse('No staff sign-in is installed here. Nothing was changed.');
    // The lock every new file takes, and as it does before the line of the room:
    // the two never wait for each other.
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('documents:'||$1::uuid||':'||$2::uuid, 0))",
      scope,
    );
    if (serverGib !== undefined)
      await client.query(
        `INSERT INTO north_star_internal.file_room_server (most_bytes,most_by) VALUES ($1,$2)
         ON CONFLICT (one) DO UPDATE SET most_bytes=excluded.most_bytes, most_by=excluded.most_by,
           most_since=clock_timestamp()`,
        [serverGib * GiB, ruling],
      );
    if (gib !== undefined)
      await client.query(
        `INSERT INTO platform.file_room (tenant_id,environment_id,most_bytes,most_by,most_since)
         VALUES ($1,$2,$3,$4,clock_timestamp())
         ON CONFLICT (tenant_id,environment_id) DO UPDATE SET most_bytes=excluded.most_bytes,
           most_by=excluded.most_by, most_since=excluded.most_since`,
        [...scope, gib * GiB, ruling],
      );
    // Counted anew: also after a company was put back alone from a copy.
    await client.query(
      `INSERT INTO platform.file_room AS r (tenant_id,environment_id,kept_bytes)
       SELECT $1,$2,(SELECT coalesce(sum(b.byte_length),0) FROM platform.document_versions v
           JOIN platform.document_blobs b USING (tenant_id,environment_id,owner_scope,digest)
           WHERE (v.tenant_id,v.environment_id)=($1,$2))
         +(SELECT coalesce(sum(b.byte_length),0) FROM platform.document_blobs b
           WHERE (b.tenant_id,b.environment_id)=($1,$2) AND b.unversioned_reserve)
       ON CONFLICT (tenant_id,environment_id) DO UPDATE SET kept_bytes=excluded.kept_bytes
         WHERE r.kept_bytes IS DISTINCT FROM excluded.kept_bytes`,
      scope,
    );
    const { rows } = await client.query<Record<string, string | null>>(
      `SELECT coalesce(r.most_bytes,north_star_internal.file_room_usual(r.tenant_id,r.environment_id)) AS most, r.kept_bytes AS kept,
         (SELECT most_bytes FROM north_star_internal.file_room_server) AS server_most,
         a.promised, a.kept AS server_kept
       FROM platform.file_room r CROSS JOIN (SELECT sum(x.kept_bytes) AS kept,
           sum(coalesce(x.most_bytes,north_star_internal.file_room_usual(x.tenant_id,x.environment_id))) AS promised FROM platform.file_room x) a
       WHERE (r.tenant_id,r.environment_id)=($1,$2)`,
      scope,
    );
    await client.query('COMMIT');
    const row = rows[0]!;
    return {
      most: Number(row.most),
      kept: Number(row.kept),
      server: {
        most: row.server_most === null ? null : Number(row.server_most),
        promised: Number(row.promised),
        kept: Number(row.server_kept),
      },
    };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

const inGib = (bytes: number) =>
  `${(bytes / GiB).toFixed(bytes < 10 * GiB ? 2 : 0)} GiB`;

export function fileRoomSaid({ most, kept, server }: FileRoom): string {
  const full = (part: number, whole: number) =>
    `${String(Math.floor((part * 100) / whole))} %`;
  return [
    `This company keeps ${inGib(kept)} of files and may keep ${inGib(most)}: ${full(kept, most)} full.`,
    server.most === null
      ? 'How much all companies of this server may keep together is not said, so each has little room. Say it with --server-gib: less than the disk has free, and room beside it for copies. A company for which more files are not opened yet keeps 100 MiB, also after that.'
      : `All companies of this server keep ${inGib(server.kept)} of the ${inGib(server.most)} they may keep together: ${full(server.kept, server.most)} full. ${inGib(server.promised)} are promised to them.`,
    ...(kept >= most * 0.8
      ? ['WARNING: this company needs more room soon. Raise it with --gib.']
      : []),
    ...(server.most !== null && server.kept >= server.most * 0.8
      ? [
          'WARNING: this server needs a larger disk soon. New files stop for everybody when it is full.',
        ]
      : []),
    ...(server.most !== null && server.promised > server.most
      ? [
          'More is promised than this server may keep: fine while they keep less, but look here often.',
        ]
      : []),
    '',
  ].join('\n');
}

export async function runFileRoomCommand(
  realm: StaffRealm,
  args: readonly string[],
  databaseUrl: () => Promise<string>,
  write: (text: string) => unknown = (text) => process.stdout.write(text),
): Promise<void> {
  const request = fileRoomRequest(args);
  const pool = new pg.Pool({ connectionString: await databaseUrl(), max: 1 });
  try {
    write(fileRoomSaid(await fileRoom(pool, realm, request)));
  } finally {
    await pool.end();
  }
}
