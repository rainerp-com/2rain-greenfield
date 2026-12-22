// The isolated receipt sealer: its own process, its own DB login
// (north_star_receipt_signer) and the only holder of the Ed25519 private keys.
// It reads the database clock only through db_now.
import {
  createPrivateKey,
  generateKeyPairSync,
  type KeyObject,
} from 'node:crypto';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { userInfo } from 'node:os';
import { isAbsolute, join } from 'node:path';
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

import { canonicalize } from '../../../packages/canonical-model/src/canonicalize.js';
import { survivePoolClientErrors } from '../../../packages/postgres-provider/src/pool-client-errors.js';
import {
  kidOf,
  rotationStatement,
  sealReceipt,
  sha256Hex,
  spkiOf,
} from '../../../packages/postgres-provider/src/signature-receipt.js';
import {
  refuseStaleNodeZoneData,
  refuseStaleZoneDataAt,
} from '../../../packages/postgres-provider/src/zone-data-guard.js';

export interface SealWorkSeal {
  sealId: string;
  kid: string;
  sealedAt: string;
  flagged: boolean;
}
export interface SealWorkRow {
  outcome_id: string | null;
  receipt: Buffer | null;
  receipt_sha256: string | null;
  occurred_at: string | null;
  document_sha256: string | null;
  document_sha256_recomputed: string | null;
  seals: SealWorkSeal[] | null;
  db_now: string;
  active_kid: string | null;
}
export interface KeyRegistration {
  kid: string;
  spki: Buffer;
  activatedAt: string;
  predecessorKid: string | null;
  rotationStatement: Buffer | null;
  retirePredecessorAt: string | null;
  eventKind: 'root' | 'rotate' | 'break-glass-root';
  operator: string;
  reason: string | null;
}
/** The five SQL functions the sealer login may execute, and nothing else. */
export interface SealerDb {
  sealWork(maxRows: number, revokedKid: string | null): Promise<SealWorkRow[]>;
  seal(
    outcomeId: string,
    kid: string,
    sealedAt: string,
    signature: Buffer,
    supersedes: string | null,
  ): Promise<string>;
  keyRegister(r: KeyRegistration): Promise<boolean>;
  keyRetire(kid: string, retiredAt: string, operator: string): Promise<boolean>;
  keyRevoke(
    kid: string,
    revokedAt: string,
    reason: string,
    operator: string,
  ): Promise<boolean>;
}

export function pgSealerDb(pool: pg.Pool): SealerDb {
  return {
    async sealWork(maxRows, revokedKid) {
      const { rows } = await pool.query<SealWorkRow>(
        'SELECT * FROM platform.signature_seal_work($1,$2)',
        [maxRows, revokedKid],
      );
      return rows;
    },
    async seal(outcomeId, kid, sealedAt, signature, supersedes) {
      const { rows } = await pool.query<{ id: string }>(
        'SELECT platform.signature_seal($1,$2,$3,$4,$5) AS id',
        [outcomeId, kid, sealedAt, signature, supersedes],
      );
      return rows[0]!.id;
    },
    async keyRegister(r) {
      const { rows } = await pool.query<{ ok: boolean }>(
        'SELECT platform.receipt_key_register($1,$2,$3,$4,$5,$6,$7,$8,$9) AS ok',
        [
          r.kid,
          r.spki,
          r.activatedAt,
          r.predecessorKid,
          r.rotationStatement,
          r.retirePredecessorAt,
          r.eventKind,
          r.operator,
          r.reason,
        ],
      );
      return rows[0]!.ok;
    },
    async keyRetire(kid, retiredAt, operator) {
      const { rows } = await pool.query<{ ok: boolean }>(
        'SELECT platform.receipt_key_retire($1,$2,$3) AS ok',
        [kid, retiredAt, operator],
      );
      return rows[0]!.ok;
    },
    async keyRevoke(kid, revokedAt, reason, operator) {
      const { rows } = await pool.query<{ ok: boolean }>(
        'SELECT platform.receipt_key_revoke($1,$2,$3,$4) AS ok',
        [kid, revokedAt, reason, operator],
      );
      return rows[0]!.ok;
    },
  };
}

export type HistoryEntry =
  | {
      kind: 'register';
      kid: string;
      spki: string;
      activatedAt: string;
      predecessorKid: string | null;
      rotationStatement: string | null;
      reason: string | null;
      operator: string;
    }
  | { kind: 'retire'; kid: string; retiredAt: string; operator: string }
  | {
      kind: 'revoke';
      kid: string;
      revokedAt: string;
      reason: string;
      operator: string;
    }
  | {
      kind: 'break-glass-root';
      kid: string;
      spki: string;
      activatedAt: string;
      reason: string;
      operator: string;
    };
type Line = HistoryEntry & { prev: string | null };

export interface Alarm {
  alarm: string;
  outcomeId?: string | null;
  detail?: string;
}
export interface SealerOptions {
  db: SealerDb;
  /** Holds keys/<kid>.pem (0600) and history.jsonl. */
  dir: string;
  operator: string;
  alarm?: (a: Alarm) => void;
  batch?: number;
}
const stderrAlarm = (a: Alarm) => {
  process.stderr.write(
    JSON.stringify({ level: 'error', service: 'receipt-sealer', ...a }) + '\n',
  );
};

const historyPath = (dir: string) => join(dir, 'history.jsonl');
const keyPath = (dir: string, kid: string) => join(dir, 'keys', `${kid}.pem`);

/** Reads the history file and checks its hash chain; refuses on a break. */
export async function readHistory(dir: string): Promise<HistoryEntry[]> {
  let text: string;
  try {
    text = await readFile(historyPath(dir), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  const lines = text.split('\n');
  if (lines.pop() !== '') throw new Error('Key history: unterminated line.');
  let prev: string | null = null;
  return lines.map((line, index) => {
    const parsed = JSON.parse(line) as Line;
    if (canonicalize(parsed) !== line || parsed.prev !== prev)
      throw new Error(`Key history: chain broken at line ${index + 1}.`);
    prev = sha256Hex(Buffer.from(line, 'utf8'));
    const { prev: _prev, ...entry } = parsed;
    void _prev;
    return entry as HistoryEntry;
  });
}

async function appendHistory(dir: string, entry: HistoryEntry): Promise<void> {
  const text = await readFile(historyPath(dir), 'utf8').catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return '';
      throw error;
    },
  );
  await readHistory(dir);
  const last = text.split('\n').filter(Boolean).pop();
  const line = canonicalize({
    ...entry,
    prev: last === undefined ? null : sha256Hex(Buffer.from(last, 'utf8')),
  });
  await appendFile(historyPath(dir), line + '\n', { mode: 0o600 });
}

interface KeyState {
  kid: string;
  spki: string;
  retired: boolean;
  revoked: boolean;
}
function historyState(entries: readonly HistoryEntry[]) {
  const keys = new Map<string, KeyState>();
  let latest: string | undefined;
  for (const e of entries) {
    if (e.kind === 'register' || e.kind === 'break-glass-root') {
      if (kidOf(Buffer.from(e.spki, 'base64url')) !== e.kid)
        throw new Error('Key history: kid is not SHA-256(spki).');
      keys.set(e.kid, {
        kid: e.kid,
        spki: e.spki,
        retired: false,
        revoked: false,
      });
      if (e.kind === 'register' && e.predecessorKid) {
        const pred = keys.get(e.predecessorKid);
        if (pred) pred.retired = true;
      }
      latest = e.kid;
    } else {
      const key = keys.get(e.kid);
      if (!key) throw new Error('Key history names an unknown kid.');
      if (e.kind === 'retire') key.retired = true;
      else key.revoked = true;
    }
  }
  const active = [...keys.values()].filter((k) => !k.retired && !k.revoked);
  return { keys, latest, active: active.length === 1 ? active[0] : undefined };
}

/** Replays every history entry, in file order, through the key functions. */
async function replay(opts: SealerOptions, entries: readonly HistoryEntry[]) {
  for (const e of entries) {
    if (e.kind === 'register')
      await opts.db.keyRegister({
        kid: e.kid,
        spki: Buffer.from(e.spki, 'base64url'),
        activatedAt: e.activatedAt,
        predecessorKid: e.predecessorKid,
        rotationStatement:
          e.rotationStatement === null
            ? null
            : Buffer.from(e.rotationStatement, 'base64url'),
        retirePredecessorAt: e.predecessorKid === null ? null : e.activatedAt,
        eventKind: e.predecessorKid === null ? 'root' : 'rotate',
        operator: e.operator,
        reason: e.reason,
      });
    else if (e.kind === 'break-glass-root')
      await opts.db.keyRegister({
        kid: e.kid,
        spki: Buffer.from(e.spki, 'base64url'),
        activatedAt: e.activatedAt,
        predecessorKid: null,
        rotationStatement: null,
        retirePredecessorAt: null,
        eventKind: 'break-glass-root',
        operator: e.operator,
        reason: e.reason,
      });
    else if (e.kind === 'retire')
      await opts.db.keyRetire(e.kid, e.retiredAt, e.operator);
    else await opts.db.keyRevoke(e.kid, e.revokedAt, e.reason, e.operator);
  }
}

/** Load the file, refuse a broken chain, replay it. Every command starts here. */
export async function loadAndReplay(opts: SealerOptions) {
  const entries = await readHistory(opts.dir);
  const state = historyState(entries);
  await replay(opts, entries);
  return { entries, state };
}

async function loadKey(dir: string, kid: string): Promise<KeyObject> {
  const key = createPrivateKey(await readFile(keyPath(dir, kid), 'utf8'));
  if (key.asymmetricKeyType !== 'ed25519' || kidOf(spkiOf(key)) !== kid)
    throw new Error(`Key file for ${kid} does not hold that key.`);
  return key;
}
async function newKey(dir: string) {
  const { privateKey } = generateKeyPairSync('ed25519');
  const spki = spkiOf(privateKey);
  const kid = kidOf(spki);
  await mkdir(join(dir, 'keys'), { recursive: true, mode: 0o700 });
  await writeFile(
    keyPath(dir, kid),
    privateKey.export({ type: 'pkcs8', format: 'pem' }),
    { mode: 0o600, flag: 'wx' },
  );
  return { privateKey, kid, spki: spki.toString('base64url') };
}
async function dbNow(db: SealerDb): Promise<string> {
  const row = (await db.sealWork(0, null))[0];
  if (!row) throw new Error('signature_seal_work(0) returned no row.');
  return row.db_now;
}

export async function initRoot(opts: SealerOptions): Promise<string> {
  const { entries } = await loadAndReplay(opts);
  if (entries.length) throw new Error('A root already exists; use rotate.');
  const activatedAt = await dbNow(opts.db);
  const key = await newKey(opts.dir);
  const entry: HistoryEntry = {
    kind: 'register',
    kid: key.kid,
    spki: key.spki,
    activatedAt,
    predecessorKid: null,
    rotationStatement: null,
    reason: 'initial root',
    operator: opts.operator,
  };
  await appendHistory(opts.dir, entry);
  await replay(opts, [entry]);
  return key.kid;
}

export async function rotate(opts: SealerOptions): Promise<string> {
  const { state } = await loadAndReplay(opts);
  const pred = state.latest ? state.keys.get(state.latest) : undefined;
  if (!pred) throw new Error('No key to rotate from; run init-root.');
  if (pred.revoked)
    throw new Error('The predecessor is revoked; use break-glass.');
  if (pred.retired) throw new Error('The predecessor is retired.');
  const predKey = await loadKey(opts.dir, pred.kid);
  const activatedAt = await dbNow(opts.db);
  const key = await newKey(opts.dir);
  const statement = rotationStatement(predKey, {
    activatedAt,
    kid: key.kid,
    predecessorKid: pred.kid,
    spki: key.spki,
  });
  const entry: HistoryEntry = {
    kind: 'register',
    kid: key.kid,
    spki: key.spki,
    activatedAt,
    predecessorKid: pred.kid,
    rotationStatement: statement,
    reason: 'rotation',
    operator: opts.operator,
  };
  await appendHistory(opts.dir, entry);
  await replay(opts, [entry]);
  return key.kid;
}

export async function revoke(
  opts: SealerOptions,
  kid: string,
  reason: string,
): Promise<void> {
  const { state } = await loadAndReplay(opts);
  const key = state.keys.get(kid);
  if (!key) throw new Error('Unknown kid.');
  if (!reason.trim()) throw new Error('A reason is required.');
  if (key.revoked) return;
  const entry: HistoryEntry = {
    kind: 'revoke',
    kid,
    revokedAt: await dbNow(opts.db),
    reason,
    operator: opts.operator,
  };
  await appendHistory(opts.dir, entry);
  await replay(opts, [entry]);
}

/** New root with no predecessor. A still-active key is retired first (lost key). */
export async function breakGlass(
  opts: SealerOptions,
  reason: string,
): Promise<string> {
  const { state } = await loadAndReplay(opts);
  if (!reason.trim()) throw new Error('A reason is required.');
  const at = await dbNow(opts.db);
  const added: HistoryEntry[] = [];
  if (state.active)
    added.push({
      kind: 'retire',
      kid: state.active.kid,
      retiredAt: at,
      operator: opts.operator,
    });
  const key = await newKey(opts.dir);
  added.push({
    kind: 'break-glass-root',
    kid: key.kid,
    spki: key.spki,
    activatedAt: at,
    reason,
    operator: opts.operator,
  });
  for (const entry of added) await appendHistory(opts.dir, entry);
  await replay(opts, added);
  return key.kid;
}

function checkRow(row: SealWorkRow): string | undefined {
  const bytes = row.receipt;
  if (!bytes || !row.outcome_id) return 'work-row-incomplete';
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    // Seal only the canonical bytes; never re-serialize them.
    if (canonicalize(JSON.parse(text)) !== text) return 'receipt-not-canonical';
  } catch {
    return 'receipt-not-canonical';
  }
  if (sha256Hex(bytes) !== row.receipt_sha256) return 'receipt-digest-mismatch';
  if (
    !row.document_sha256 ||
    row.document_sha256_recomputed !== row.document_sha256
  )
    return 'document-digest-mismatch';
  return undefined;
}

/**
 * One batch. Normal mode replaces flagged seals (without re-verifying them);
 * reseal mode replaces seals by the revoked kid. Returns seals written.
 */
export async function sealBatch(
  opts: SealerOptions,
  activeKid: string,
  key: KeyObject,
  revokedKid: string | null = null,
  skipped: Set<string> = new Set(),
): Promise<number> {
  const alarm = opts.alarm ?? stderrAlarm;
  // Note 11c: a row that fails the sealer's own checks is skipped for the
  // life of this process (alarmed once), and the batch asks for that many
  // more rows, so bad rows at the head never starve the rows behind them.
  const batch = opts.batch ?? 50;
  const rows = (await opts.db.sealWork(batch + skipped.size, revokedKid))
    .filter((r) => r.outcome_id === null || !skipped.has(r.outcome_id))
    .slice(0, batch);
  let written = 0;
  for (const row of rows) {
    if (row.outcome_id === null) continue;
    if (row.active_kid !== activeKid) {
      alarm({ alarm: 'active-kid-mismatch', outcomeId: row.outcome_id });
      continue;
    }
    const failure = checkRow(row);
    if (failure) {
      alarm({ alarm: failure, outcomeId: row.outcome_id });
      skipped.add(row.outcome_id);
      continue;
    }
    const live = row.seals ?? [];
    const replaceable = live.filter((s) =>
      revokedKid === null ? s.flagged : s.kid === revokedKid,
    );
    const target =
      replaceable.find((s) => s.kid === activeKid) ?? replaceable[0];
    if (live.some((s) => s.kid === activeKid && s !== target)) {
      // The active kid already holds a live seal; a second one cannot exist.
      if (revokedKid === null)
        alarm({ alarm: 'seal-slot-occupied', outcomeId: row.outcome_id });
      skipped.add(row.outcome_id);
      continue;
    }
    // sealedAt comes from the database clock, never the host clock.
    const seal = sealReceipt(key, activeKid, row.receipt!, row.db_now);
    try {
      await opts.db.seal(
        row.outcome_id,
        activeKid,
        seal.sealedAt,
        Buffer.from(seal.sig, 'base64url'),
        target?.sealId ?? null,
      );
      written += 1;
    } catch (error) {
      alarm({
        alarm: 'seal-refused',
        outcomeId: row.outcome_id,
        detail: error instanceof Error ? error.message : 'refused',
      });
    }
  }
  return written;
}

async function activeKey(opts: SealerOptions) {
  const { state } = await loadAndReplay(opts);
  if (!state.active) throw new Error('No active key in the key history.');
  const now = (await opts.db.sealWork(0, null))[0];
  if (now?.active_kid !== state.active.kid)
    throw new Error('The database active key contradicts the key history.');
  return {
    kid: state.active.kid,
    key: await loadKey(opts.dir, state.active.kid),
  };
}

/** One-shot re-seal of every outcome sealed by a revoked kid. */
export async function reseal(
  opts: SealerOptions,
  revokedKid: string,
): Promise<number> {
  const { state } = await loadAndReplay(opts);
  if (!state.keys.get(revokedKid)?.revoked)
    throw new Error('Re-seal needs a revoked kid.');
  const { kid, key } = await activeKey(opts);
  const skipped = new Set<string>();
  let total = 0;
  for (;;) {
    const written = await sealBatch(opts, kid, key, revokedKid, skipped);
    total += written;
    if (written === 0) return total;
  }
}

/** The database connection ended or cannot be opened yet: nothing else. */
function lostConnection(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as NodeJS.ErrnoException).code ?? '';
  return (
    /^(?:08|57P0[123]$)/u.test(code) ||
    ['ECONNRESET', 'ECONNREFUSED', 'EPIPE', 'ETIMEDOUT', 'ENOENT'].includes(
      code,
    ) ||
    /^(?:Connection terminated|timeout exceeded when trying to connect)/u.test(
      error.message,
    )
  );
}

export async function start(
  opts: SealerOptions,
  run: { once?: boolean; signal?: AbortSignal; pollMs?: number } = {},
): Promise<void> {
  const { kid, key } = await activeKey(opts);
  const skipped = new Set<string>();
  for (;;) {
    let written = 0;
    try {
      written = await sealBatch(opts, kid, key, null, skipped);
    } catch (error) {
      // The long-running sealer outlives a database restart: it says so and
      // reads the work list again. `--once` and every other error still fail.
      if (run.once || !lostConnection(error)) throw error;
      (opts.alarm ?? stderrAlarm)({
        alarm: 'database-connection-lost',
        detail: (error as Error).message,
      });
    }
    if (run.once || run.signal?.aborted) return;
    if (written === 0)
      await sleep(run.pollMs ?? 2000, undefined, { signal: run.signal }).catch(
        () => undefined,
      );
  }
}

function flag(args: string[], name: string): string | undefined {
  const at = args.indexOf(name);
  return at === -1 ? undefined : args[at + 1];
}

async function main(args: string[]): Promise<void> {
  // TIME-ZONE-DATA-1 (R1): refuse old Node zone data before anything else.
  refuseStaleNodeZoneData();
  const url = process.env.RECEIPT_SIGNER_DATABASE_URL;
  const dir = process.env.RECEIPT_SEALER_DIR;
  if (!url || !dir || !isAbsolute(dir))
    throw new Error(
      'Set RECEIPT_SIGNER_DATABASE_URL and an absolute RECEIPT_SEALER_DIR.',
    );
  await refuseStaleZoneDataAt(url);
  // A connection that ends fails the query using it; it never ends the process.
  const pool = survivePoolClientErrors(
    new pg.Pool({
      connectionString: url,
      max: 2,
      connectionTimeoutMillis: 3000,
    }),
  );
  try {
    const { rows } = await pool.query<{ ok: boolean }>(
      "SELECT current_user='north_star_receipt_signer' AND session_user=current_user AS ok",
    );
    if (!rows[0]?.ok) throw new Error('The receipt signer login is required.');
    const opts: SealerOptions = {
      db: pgSealerDb(pool),
      dir,
      operator:
        flag(args, '--operator') ??
        process.env.RECEIPT_SEALER_OPERATOR ??
        userInfo().username,
    };
    const command = args[0];
    const need = (name: string) => {
      const value = flag(args, name);
      if (!value) throw new Error(`${command} needs ${name}.`);
      return value;
    };
    if (command === 'start') {
      const stop = new AbortController();
      process.once('SIGTERM', () => stop.abort());
      process.once('SIGINT', () => stop.abort());
      await start(opts, { once: args.includes('--once'), signal: stop.signal });
    } else if (command === 'init-root') console.log(await initRoot(opts));
    else if (command === 'rotate') console.log(await rotate(opts));
    else if (command === 'revoke')
      await revoke(opts, need('--kid'), need('--reason'));
    else if (command === 'break-glass')
      console.log(await breakGlass(opts, need('--reason')));
    else if (command === 'reseal')
      console.log(await reseal(opts, need('--kid')));
    else
      throw new Error(
        'usage: receipt-sealer start [--once] | init-root | rotate | revoke --kid <kid> --reason <text> | break-glass --reason <text> | reseal --kid <kid>',
      );
  } finally {
    await pool.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    stderrAlarm({
      alarm: 'sealer-stopped',
      detail: error instanceof Error ? error.message : String(error),
    });
    process.exitCode = 1;
  });
}
