/**
 * OUTSIDE-1, piece E1: the sealed copy that stands outside the database, a file
 * of its own for each environment in the place the installation named. It holds
 * numbers, IDs and moments of holds, rules and stops, and never a word somebody
 * typed. Each line carries the digest of the one before it, so a line that is
 * missing or was changed is seen. Nothing is ever taken out of it.
 */
import { createHash } from 'node:crypto';
import { mkdir, open, readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';

import type { Pool } from 'pg';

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
const sealOf = (before: string, { no, what, line, saidAt }: CopyLine) =>
  createHash('sha256')
    .update(JSON.stringify([before, no, what, inOrder(line), saidAt]))
    .digest('hex');
export const copyPath = (place: string, tenant: string, environment: string) =>
  join(place, `erasing-${tenant}-${environment}.jsonl`);

/** All lines of a copy, each sealed on the one before; [] where none was made. */
export async function readCopy(path: string): Promise<readonly SealedLine[]> {
  const text = await readFile(path, 'utf8').catch((error: unknown) => {
    if ((error as { code?: unknown }).code === 'ENOENT') return '';
    throw error;
  });
  if (text !== '' && !text.endsWith('\n'))
    throw new CopyRefusal('its last line was cut off');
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
  return lines;
}

/** Adds lines, and says how far the file goes when they are on the disk. A line
 * that stands there already, word for word, is not written twice. */
async function addTo(
  path: string,
  lines: readonly CopyLine[],
): Promise<'differs' | { readonly upTo: number }> {
  const kept = await readCopy(path);
  let before = kept.at(-1)?.seal ?? FIRST;
  let upTo = kept.length;
  let text = '';
  for (const line of lines) {
    if (line.no <= kept.length) {
      const { seal: _seal, ...there } = kept[line.no - 1]!;
      if (
        JSON.stringify(inOrder(there)) !==
        JSON.stringify(
          inOrder({
            no: line.no,
            what: line.what,
            line: line.line,
            saidAt: line.saidAt,
          }),
        )
      )
        return 'differs';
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
  workflowWorker: Pick<Pool, 'query'>,
): Promise<{
  readonly carried: number;
  readonly differs: readonly string[];
  readonly failed: readonly string[];
}> {
  const { rows } = await workflowWorker.query<{
    tenant: string;
    environment: string;
    place: string;
    kept: string;
    lines: readonly CopyLine[];
  }>('SELECT * FROM platform.erasing_outside_due()');
  let carried = 0;
  const differs: string[] = [];
  const failed: string[] = [];
  for (const { tenant, environment, place, kept, lines } of rows)
    try {
      if (!isAbsolute(place)) throw new CopyRefusal('its place is no path');
      await mkdir(place, { recursive: true, mode: 0o700 });
      const path = copyPath(place, tenant, environment);
      const there = (await readCopy(path)).length;
      const last = lines.at(-1)?.no ?? Number(kept);
      const added =
        there < Number(kept) || there > last
          ? ('differs' as const)
          : await addTo(path, lines);
      if (added === 'differs') {
        await workflowWorker.query(
          'SELECT platform.erasing_outside_differs($1, $2)',
          [tenant, environment],
        );
        differs.push(environment);
        continue;
      }
      if (added.upTo > Number(kept))
        await workflowWorker.query(
          'SELECT platform.erasing_outside_kept($1, $2, $3)',
          [tenant, environment, added.upTo],
        );
      carried += lines.length;
    } catch (error) {
      failed.push(
        `${environment}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  return { carried, differs, failed };
}
