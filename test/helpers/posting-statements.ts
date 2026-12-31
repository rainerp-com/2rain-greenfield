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
/** Done on the posting's own connection just before the database finishes it. */
type Beforehand = (
  ask: (text: string, values: readonly unknown[]) => Promise<unknown>,
  finish: readonly unknown[],
) => Promise<unknown>;
/** While somebody listens to how the database finishes a posting. */
let closing: { refusals: string[]; before?: Beforehand } | null = null;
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
  // BATCH-293: the worker looks for its own work every few seconds.
  const worker = (this as pg.Client).user === 'north_star_workflow_worker';
  if (text !== undefined && !worker && !STOCK_KEY.test(text))
    listening?.push(text);
  if (restate && text?.includes('platform.stock_attest_legacy(')) {
    const values = [...(given[1] as unknown[])];
    const review = JSON.parse(String(values.at(-1))) as Parameters<Restate>[0];
    restate(review);
    values[values.length - 1] = JSON.stringify(review);
    return real.call(this, first, values, ...given.slice(2));
  }
  if (closing && text?.includes('platform.stock_finish_')) {
    const { refusals, before } = closing;
    const finish = async () => {
      await before?.(
        (asked, values) =>
          real.call(this, asked, [...values]) as Promise<unknown>,
        given[1] as unknown[],
      );
      return real.apply(this, given);
    };
    return finish().catch((error: unknown) => {
      refusals.push(String(error));
      throw error;
    });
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

/** Refused by the closing question of the database, in whatever words the page
 * says it, and nothing stays written. */
async function incomplete(
  run: () => Promise<unknown>,
  what: string,
  facts: () => Promise<string>,
  before?: Beforehand,
) {
  const standing = await facts();
  const refusals: string[] = [];
  closing = { refusals, ...(before && { before }) };
  let answer: string;
  try {
    answer = await run().then(JSON.stringify, String);
  } finally {
    closing = null;
  }
  assert.equal(await facts(), standing, `${what} was posted`);
  assert.equal(refusals.length, 1, `${what} was not refused: ${answer}`);
  assert.match(
    refusals[0]!,
    /stockAccounting\.incomplete/u,
    `${what}: ${refusals[0]!}`,
  );
}

/** A document of which one line more is confirmed than it has: refused, whole. */
export async function oneLineMore(
  run: () => Promise<unknown>,
  what: string,
  facts: () => Promise<string>,
) {
  restate = ({ lines }) => {
    lines['999'] = Object.values(lines)[0]!;
  };
  try {
    await incomplete(run, what, facts);
  } finally {
    restate = null;
  }
}

/**
 * A document of two equal lines, of which one is moved twice and the other not
 * at all: as many movements as lines, so only "none twice" sees it. The keys of
 * a movement's source forbid it as well; here they are off, inside the posting's
 * own transaction, which the refusal takes back whole.
 */
export async function oneLineTwice(
  pool: pg.Pool,
  run: () => Promise<unknown>,
  what: string,
) {
  await pool.query(`
    CREATE SCHEMA one_line_twice; GRANT USAGE ON SCHEMA one_line_twice TO PUBLIC;
    CREATE FUNCTION one_line_twice.make(g uuid,tx uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
      SET search_path=pg_catalog,pg_temp SET session_replication_role='replica' AS $$
    DECLARE a platform.inventory_legacy_grants; ent jsonb; ids uuid[]; BEGIN
      SELECT * INTO STRICT a FROM platform.inventory_legacy_grants WHERE grant_id=g;
      SELECT v INTO STRICT ent FROM jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,
        'northstar.compiler:projection-family.storage-target')->'entities') v WHERE v ? 'factStorage';
      EXECUTE format('SELECT array_agg(record_id ORDER BY record_id) FROM north_star_module.%I WHERE %I=$1',
        ent->>'physicalTableName',a.reviewed->>'transactionColumn') INTO ids USING tx;
      IF cardinality(ids) IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'a document of two lines, not %',ids; END IF;
      EXECUTE format('UPDATE north_star_module.%1$I other SET %2$I=one.%2$I,%3$I=one.%3$I FROM north_star_module.%1$I one
          WHERE one.record_id=$1 AND other.record_id=$2',
        ent->>'physicalTableName',ent#>>'{factStorage,fieldColumns,sourceLine}',a.reviewed->>'lineColumn') USING ids[1],ids[2];
      IF to_regclass('platform.inventory_one_source_line') IS NOT NULL THEN
        ALTER TABLE platform.inventory_movement_facts DROP CONSTRAINT inventory_movement_facts_tenant_id_environment_id_company_i_key;
        DROP INDEX platform.inventory_one_source_line; END IF;
    END $$;`);
  try {
    await incomplete(
      run,
      what,
      () => movementFacts(pool),
      (ask, [grant, , transaction]) =>
        ask('SELECT one_line_twice.make($1,$2)', [grant, transaction]),
    );
  } finally {
    await pool.query('DROP SCHEMA one_line_twice CASCADE');
  }
}

export const movementFacts = async (pool: pg.Pool): Promise<string> =>
  (
    await pool.query<{ n: string }>(
      'SELECT count(*)::text AS n FROM platform.inventory_movement_facts',
    )
  ).rows[0]!.n;
