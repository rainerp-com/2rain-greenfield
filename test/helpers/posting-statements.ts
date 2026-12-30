/**
 * COUNT-SPEED-1: what a posting sends to the database under its stock locks.
 * Import this before anything that connects: the program keeps a client's
 * `query` as it is at its first connection.
 */
import assert from 'node:assert/strict';
import pg from 'pg';

/** One key for each stock is taken one by one, in their order: that stays. */
const STOCK_KEY = /pg_advisory_xact_lock\(\$1::integer, \$2::integer\)/u;

/** What this process sends while somebody listens. */
let listening: string[] | null = null;
/** What the program states of a confirmed document, changed on its way. */
type Restate = (review: { lines: Record<string, object> }) => void;
let restate: Restate | null = null;
const proto = pg.Client.prototype as unknown as {
  query: (...given: unknown[]) => unknown;
};
const real = proto.query;
proto.query = function (this: unknown, ...given) {
  const [first] = given;
  const text =
    typeof first === 'string'
      ? first
      : (first as { text?: string } | undefined)?.text;
  if (text !== undefined && !STOCK_KEY.test(text)) listening?.push(text);
  if (restate && text?.includes('platform.stock_attest_legacy(')) {
    const values = [...(given[1] as unknown[])];
    const review = JSON.parse(String(values.at(-1))) as Parameters<Restate>[0];
    restate(review);
    values[values.length - 1] = JSON.stringify(review);
    return real.call(this, first, values, ...given.slice(2));
  }
  return real.apply(this, given);
};
export async function sent(run: () => Promise<unknown>): Promise<string[]> {
  const texts: string[] = [];
  listening = texts;
  try {
    await run();
  } finally {
    listening = null;
  }
  assert.ok(
    texts.some((text) => /^\s*INSERT INTO "north_star_module"/u.test(text)),
    'the posting itself was heard',
  );
  return texts;
}

/** The same statements for few lines as for many: names what grew. */
export function asMany(
  few: readonly string[],
  many: readonly string[],
  of: string,
) {
  const count = (texts: readonly string[]) => {
    const seen = new Map<string, number>();
    for (const text of texts) seen.set(text, (seen.get(text) ?? 0) + 1);
    return seen;
  };
  const before = count(few);
  const grown = [...count(many)].flatMap(([text, times]) =>
    times > (before.get(text) ?? 0) + 1
      ? [`${String(before.get(text) ?? 0)} -> ${String(times)}: ${text}`]
      : [],
  );
  assert.deepEqual(grown, [], `${of}: a statement for each line`);
}

/** A document of which one line more is confirmed than it has: refused, whole. */
export async function oneLineMore(
  run: () => Promise<unknown>,
  what: string,
  facts: () => Promise<string>,
) {
  const before = await facts();
  restate = ({ lines }) => {
    lines['999'] = Object.values(lines)[0]!;
  };
  try {
    await assert.rejects(
      run(),
      /INVENTORY_STOCK_ACCOUNTING_INCOMPLETE/u,
      `${what} was posted`,
    );
  } finally {
    restate = null;
  }
  assert.equal(await facts(), before, what);
}

export const movementFacts = async (pool: pg.Pool): Promise<string> =>
  (
    await pool.query<{ n: string }>(
      'SELECT count(*)::text AS n FROM platform.inventory_movement_facts',
    )
  ).rows[0]!.n;
