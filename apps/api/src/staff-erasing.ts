import { isAbsolute } from 'node:path';

import pg from 'pg';

import {
  copyPath,
  CopyRefusal,
  CUT_OFF,
  readCopy,
  readWholeLines,
} from '../../../packages/postgres-provider/src/erasing-copy.js';
import type { StaffRealm } from './staff-protocol.js';
import { StaffServicesRefusal } from './staff-services.js';

const refuse = (sentence: string): never => {
  throw new StaffServicesRefusal(sentence);
};
type Scope = Pick<StaffRealm, 'environmentId' | 'tenantId'>;

/** What `staff erasing-settings` was given, or why it cannot be. */
export function erasingSettingsOf(args: readonly string[]): {
  readonly backupDays: number;
  readonly place: string;
} {
  const said = new Map<string, string>();
  for (let at = 0; at < args.length; at += 2) {
    const [name, value] = [args[at]!, args[at + 1]];
    if (
      !['--backup-days', '--copy'].includes(name) ||
      value === undefined ||
      said.has(name)
    )
      return refuse(
        'staff erasing-settings needs --backup-days <how many days a backup keeps a copy> and --copy <a folder outside the database, as a whole path>. Nothing was changed.',
      );
    said.set(name, value);
  }
  const days = said.get('--backup-days') ?? '';
  const place = (said.get('--copy') ?? '').trim();
  if (!/^\d{1,4}$/u.test(days) || Number(days) > 3650)
    return refuse(
      '--backup-days is a number of days from 0 to 3650. Nothing was changed.',
    );
  if (!isAbsolute(place))
    return refuse(
      '--copy is the whole path of a folder, on another disk than the database and in no backup of it. Nothing was changed.',
    );
  return { backupDays: Number(days), place };
}

export async function recordErasingSettings(
  pool: pg.Pool,
  { tenantId, environmentId }: Scope,
  { backupDays, place }: ReturnType<typeof erasingSettingsOf>,
): Promise<void> {
  // The copy goes with its place: in an empty folder the worker would find less
  // than it wrote, and every rule would stop.
  const {
    rows: [before],
  } = await pool.query<{ place: string; kept: string }>(
    `SELECT s.copy_place AS place, c.kept_no AS kept FROM platform.erasing_settings s
       JOIN platform.erasing_counters c USING (tenant_id, environment_id) WHERE (s.tenant_id, s.environment_id) = ($1, $2)`,
    [tenantId, environmentId],
  );
  if (before && before.place !== place && Number(before.kept) > 0) {
    const to = copyPath(place, tenantId, environmentId);
    const there = await readCopy(to).catch(() => []);
    if (there.length < Number(before.kept))
      return refuse(
        `The copy that stands at ${copyPath(before.place, tenantId, environmentId)} goes with its place. Stop the worker, move that file to ${to}, and say this again. Nothing was changed.`,
      );
  }
  await pool.query(
    `INSERT INTO platform.erasing_settings (tenant_id, environment_id, backup_days, copy_place) VALUES ($1, $2, $3, $4)
     ON CONFLICT (tenant_id, environment_id) DO UPDATE SET backup_days = excluded.backup_days, copy_place = excluded.copy_place,
       set_at = clock_timestamp(), set_by = session_user`,
    [tenantId, environmentId, backupDays, place],
  );
}

export interface TakenOver {
  readonly held: number;
  readonly off: number;
  readonly stopped: number;
  readonly upTo: number;
  /** The last line of the copy was cut off, so nobody can say what it held. */
  readonly cut: boolean;
}
/** After a backup was put back: holds and stops that are later than the backup
 * come from the copy, and every rule stands still until it is signed anew. */
export async function takeOverErasing(
  pool: pg.Pool,
  { tenantId, environmentId }: Scope,
): Promise<TakenOver> {
  const {
    rows: [at],
  } = await pool.query<{ place: string }>(
    'SELECT copy_place AS place FROM platform.erasing_settings WHERE (tenant_id, environment_id) = ($1, $2)',
    [tenantId, environmentId],
  );
  if (!at)
    return refuse(
      'No copy outside was ever set up here (staff erasing-settings). Nothing was changed.',
    );
  const path = copyPath(at.place, tenantId, environmentId);
  const { lines, cut } = await readWholeLines(path).catch((error: unknown) =>
    refuse(
      `The copy at ${path} cannot be used: ${error instanceof CopyRefusal ? error.message : error instanceof Error ? error.message : String(error)}. Nothing was changed.`,
    ),
  );
  return pool
    .query<{ answer: Omit<TakenOver, 'cut'> }>(
      'SELECT north_star_internal.erasing_take_over($1, $2, $3) AS answer',
      [
        tenantId,
        environmentId,
        JSON.stringify(lines.map(({ no, what, line }) => ({ no, what, line }))),
      ],
    )
    .then(
      ({ rows }) => ({ ...rows[0]!.answer, cut: cut !== null }),
      (error: unknown) => {
        const said = error instanceof Error ? error.message : '';
        if (said === 'erasing.copyOlder' && cut !== null)
          return refuse(
            `The copy at ${path} cannot be used: ${CUT_OFF}, and this database knows more than what is left. Nothing was changed.`,
          );
        if (said === 'erasing.copyOlder')
          return refuse(
            `The copy at ${path} lacks lines this database knows. Look for the newest copy. Until then no rule holds. Nothing was changed.`,
          );
        if (said === 'erasing.copyOther')
          return refuse(
            `The copy at ${path} belongs to another database. Nothing was changed.`,
          );
        throw error;
      },
    );
}

export async function runErasingCommand(
  mode: 'erasing-settings' | 'erasing-take-over',
  realm: Scope,
  args: readonly string[],
  databaseUrl: () => Promise<string>,
  write: (text: string) => unknown = (text) => process.stdout.write(text),
): Promise<void> {
  const settings =
    mode === 'erasing-settings' ? erasingSettingsOf(args) : undefined;
  if (!settings && args.length)
    return refuse('staff erasing-take-over takes no words. Nothing was done.');
  const pool = new pg.Pool({ connectionString: await databaseUrl(), max: 1 });
  try {
    if (settings) {
      await recordErasingSettings(pool, realm, settings);
      write(
        `Kept: a backup holds a copy for ${String(settings.backupDays)} days, and the copy outside stands in ${settings.place}.\n`,
      );
      return;
    }
    const { held, off, stopped, upTo, cut } = await takeOverErasing(
      pool,
      realm,
    );
    write(
      `Taken over up to line ${String(upTo)}: ${String(held)} “Do not erase” put back, ${String(off)} taken off. ${String(stopped)} rules stand still. An owner looks at holds and rules, and each rule is signed anew.\n${cut ? 'The last line of the copy was cut off while it was written. If somebody pressed or took off “Do not erase” just before the machine stopped, it is not among these: ask, and press it again.\n' : ''}`,
    );
  } finally {
    await pool.end();
  }
}
