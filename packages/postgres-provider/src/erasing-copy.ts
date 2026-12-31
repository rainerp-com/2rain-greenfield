/**
 * OUTSIDE-1, piece E1: the sealed copy that stands outside the database, a file
 * of its own for each environment in the place the installation named. It holds
 * numbers, IDs and moments of holds, rules and stops, and never a word somebody
 * typed. Each line carries the digest of the one before it, so a line that is
 * missing or was changed is seen. Nothing is ever taken out of it.
 */
import { createHash } from 'node:crypto';
import { mkdir, open, readFile, truncate } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';

import type { Pool, PoolClient } from 'pg';

export interface CopyLine {
  readonly no: number;
  readonly what: 'hold' | 'holdOff' | 'rule' | 'stop';
  readonly line: Readonly<Record<string, unknown>>;
  readonly saidAt: string;
}
interface SealedLine extends CopyLine {
  readonly seal: string;
}
/** Why a copy cannot be used; nothing is written to one like that. */
export class CopyRefusal extends Error {}

const FIRST = 'northstar.erasing-copy/v1';
/** Keys in their order at every depth: PostgreSQL gives them in another one. */
const inOrder = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(inOrder)
    : value !== null && typeof value === 'object'
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([key, one]) => [key, inOrder(one)]),
        )
      : value;
const saidOf = ({ no, what, line, saidAt }: CopyLine) =>
  JSON.stringify(inOrder({ no, what, line, saidAt }));
const sealOf = (before: string, { no, what, line, saidAt }: CopyLine) =>
  createHash('sha256')
    .update(JSON.stringify([before, no, what, inOrder(line), saidAt]))
    .digest('hex');
export const copyPath = (place: string, tenant: string, environment: string) =>
  join(place, `erasing-${tenant}-${environment}.jsonl`);

export const CUT_OFF = 'its last line was cut off';
/** All whole lines of a copy, each sealed on the one before; none where no copy
 * was made. `cut`: how many bytes they take, when a line after them was cut off
 * by a machine that stopped while it wrote. The database learns of a line only
 * when all of it is on the disk, so such a line is said once more. */
export async function readWholeLines(path: string): Promise<{
  readonly lines: readonly SealedLine[];
  readonly cut: number | null;
}> {
  const all = await readFile(path).catch((error: unknown) => {
    if ((error as { code?: unknown }).code === 'ENOENT') return Buffer.alloc(0);
    throw error;
  });
  const whole = all.lastIndexOf('\n') + 1;
  const text = all.subarray(0, whole).toString('utf8');
  const lines = text
    .split('\n')
    .filter(Boolean)
    .map((one, at) => {
      try {
        return JSON.parse(one) as SealedLine;
      } catch {
        throw new CopyRefusal(`line ${String(at + 1)} cannot be read`);
      }
    });
  let before = FIRST;
  for (const [at, line] of lines.entries()) {
    if (line.no !== at + 1 || line.seal !== sealOf(before, line))
      throw new CopyRefusal(`line ${String(at + 1)} is not the one sealed`);
    before = line.seal;
  }
  return { lines, cut: whole === all.length ? null : whole };
}
/** The same, for who needs the copy to its end. */
export async function readCopy(path: string): Promise<readonly SealedLine[]> {
  const { lines, cut } = await readWholeLines(path);
  if (cut !== null) throw new CopyRefusal(CUT_OFF);
  return lines;
}

/** Adds lines, and says how far the file goes when they are on the disk. A line
 * that stands there already, word for word, is not written twice. */
async function addTo(
  path: string,
  lines: readonly CopyLine[],
  { lines: kept, cut }: Awaited<ReturnType<typeof readWholeLines>>,
): Promise<'differs' | { readonly upTo: number }> {
  let before = kept.at(-1)?.seal ?? FIRST;
  let upTo = kept.length;
  let text = '';
  for (const line of lines) {
    if (line.no <= kept.length) {
      if (saidOf(kept[line.no - 1]!) !== saidOf(line)) return 'differs';
      continue;
    }
    if (line.no !== upTo + 1) return 'differs';
    const seal = sealOf(before, line);
    text +=
      JSON.stringify({
        no: line.no,
        what: line.what,
        line: line.line,
        saidAt: line.saidAt,
        seal,
      }) + '\n';
    before = seal;
    upTo = line.no;
  }
  // No line is taken out: what was cut off is none, and stands in the database.
  if (cut !== null) await truncate(path, cut);
  if (text !== '') {
    const file = await open(path, 'a', 0o600);
    try {
      await file.appendFile(text, 'utf8');
      await file.sync();
    } finally {
      await file.close();
    }
  }
  return { upTo };
}

/**
 * Staff worker: carries the lines nobody carried out yet to the copy, and says
 * so in the database only when they are on the disk. A copy that goes further
 * than this database knows, or says something else, means that a backup was put
 * back: every rule stops, and nothing is written over it.
 */
export async function carryErasingLines(
  workflowWorker: Pick<Pool, 'connect'>,
): Promise<Carried> {
  const client = await workflowWorker.connect();
  let broken = false;
  try {
    await client.query('BEGIN');
    // One worker at a time, from what the database says to what stands on the
    // disk: two would each take the other's line for one that nobody wrote here.
    // The lock is tried and never waited for.
    const held = await client.query<{ mine: boolean }>(
      "SELECT pg_try_advisory_xact_lock(hashtextextended('northstar.erasing-copy', 0)) AS mine",
    );
    const done = held.rows[0]!.mine
      ? await carryAll(client)
      : { carried: 0, differs: [], failed: [] };
    await client.query('COMMIT');
    return done;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {
      broken = true;
    });
    throw error;
  } finally {
    client.release(broken);
  }
}
interface Carried {
  readonly carried: number;
  readonly differs: readonly string[];
  readonly failed: readonly string[];
}
async function carryAll(client: Pick<PoolClient, 'query'>): Promise<Carried> {
  const { rows } = await client.query<{
    tenant: string;
    environment: string;
    place: string;
    kept: string;
    lines: readonly CopyLine[];
  }>('SELECT * FROM platform.erasing_outside_due()');
  let carried = 0;
  const differs: string[] = [];
  const failed: string[] = [];
  for (const { tenant, environment, place, kept, lines } of rows) {
    let added: Awaited<ReturnType<typeof addTo>>;
    // Only what the disk refuses is said and passed over; what the database
    // refuses ends this pass, and the next one finds the lines where they are.
    try {
      if (!isAbsolute(place)) throw new CopyRefusal('its place is no path');
      await mkdir(place, { recursive: true, mode: 0o700 });
      const path = copyPath(place, tenant, environment);
      const there = await readWholeLines(path);
      const last = lines.at(-1)?.no ?? Number(kept);
      if (there.cut !== null && there.lines.length < Number(kept))
        throw new CopyRefusal(CUT_OFF);
      added =
        there.lines.length < Number(kept) || there.lines.length > last
          ? 'differs'
          : await addTo(path, lines, there);
    } catch (error) {
      failed.push(
        `${environment}: ${error instanceof Error ? error.message : String(error)}`,
      );
      continue;
    }
    if (added === 'differs') {
      await client.query('SELECT platform.erasing_outside_differs($1, $2)', [
        tenant,
        environment,
      ]);
      differs.push(environment);
      continue;
    }
    if (added.upTo > Number(kept))
      await client.query('SELECT platform.erasing_outside_kept($1, $2, $3)', [
        tenant,
        environment,
        added.upTo,
      ]);
    carried += lines.length;
  }
  return { carried, differs, failed };
}
