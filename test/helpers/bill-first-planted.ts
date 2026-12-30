/**
 * BILL-FIRST-1: a row that no door writes, planted by the owner of the test
 * database: the line of an arrival without an order, counted by an order all
 * the same. It proves that such an arrival is never billed as if alone.
 */
import type { BillFirstWorld } from './bill-first-world.js';

export async function countedByAnOrder(
  w: Pick<BillFirstWorld, 'pool' | 'scope' | 'company' | 'key'>,
  arrival: { readonly arrival: string; readonly line: string },
): Promise<void> {
  const db = await w.pool.connect();
  try {
    await db.query('SET session_replication_role = replica');
    await db.query(
      `INSERT INTO platform.progress_allocations
         (tenant_id,environment_id,company_id,measure_id,source_line_id,source_parent_id,link_id,
          target_header_id,target_line_id,header_revision,quantity,unit_id,release_id,invocation_id)
       VALUES ($1,$2,$3,'planted',$4,$5,'planted',$6,$7,1,10,'EA',$8,$9)`,
      [
        w.scope.t,
        w.scope.e,
        w.company,
        w.key(),
        w.key(),
        arrival.arrival,
        arrival.line,
        w.key(),
        w.key(),
      ],
    );
    await db.query('RESET session_replication_role');
  } finally {
    db.release();
  }
}

/**
 * The check at the end of a transaction that books a bill (`bill_claim_posted`),
 * asked once for each of its clauses: the owner of the test database changes one
 * thing inside the press's own transaction, asks the function about the very
 * claim, and takes the change back. The answers are read after the press.
 */
export async function claimChecked(
  pool: BillFirstWorld['pool'],
): Promise<() => Promise<Record<string, string>>> {
  const now = 'claimed_xact=pg_current_xact_id()';
  const arrival = `(SELECT transaction_id FROM platform.stock_books_claims WHERE ${now})`;
  const cases = {
    'as it is': '',
    'a line with a cost is not on the bill': `DELETE FROM platform.bill_clearing_settlements WHERE claim_id IN (SELECT claim_id FROM platform.bill_clearing_claims WHERE ${now})`,
    'goods that left': `UPDATE platform.inventory_movement_facts SET effect='issue',quantity_delta=-quantity_delta WHERE transaction_id=${arrival}`,
    'another company': `UPDATE platform.stock_books_claims SET company_id=gen_random_uuid() WHERE ${now}`,
    'taking an arrival back': `UPDATE platform.stock_books_claims SET original_entry_id=gen_random_uuid() WHERE ${now}`,
    'an older arrival, released now': `UPDATE platform.stock_accounting_obligations SET document_xact='3' WHERE transaction_id=${arrival}`,
    'no goods that anybody owes for': `DELETE FROM platform.stock_clearing_entitlements WHERE transaction_id=${arrival}`,
    'one entry for both': `UPDATE platform.stock_books_claims SET inputs_digest=(SELECT inputs_digest FROM platform.bill_clearing_claims WHERE ${now}) WHERE ${now}`,
    'the bill is made void': `UPDATE platform.open_item_post_dispositions SET reason_code='openItem.void' WHERE grant_id=(SELECT grant_id FROM platform.bill_clearing_claims WHERE ${now})`,
  };
  await pool.query(`
    CREATE SCHEMA planted;
    CREATE TABLE planted.claim (LIKE platform.bill_clearing_claims);
    CREATE TRIGGER asked AFTER INSERT ON planted.claim
      FOR EACH ROW EXECUTE FUNCTION north_star_internal.bill_claim_posted();
    CREATE TABLE planted.cases (at integer, name text, change text);
    CREATE TABLE planted.said (at integer, name text, answer text);
    CREATE FUNCTION planted.ask() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $ask$
    DECLARE k planted.cases; asked platform.bill_clearing_claims; answer text; BEGIN
      FOR k IN SELECT * FROM planted.cases ORDER BY at LOOP
        BEGIN
          asked := NEW;
          IF k.change<>'' THEN
            PERFORM set_config('session_replication_role','replica',true);
            EXECUTE k.change;
            PERFORM set_config('session_replication_role','origin',true);
          END IF;
          IF k.name='the bill is made void' THEN asked.reason_code := 'openItem.void'; END IF;
          INSERT INTO planted.claim SELECT asked.*;
          RAISE EXCEPTION 'passes';
        EXCEPTION WHEN OTHERS THEN answer := SQLERRM; END;
        INSERT INTO planted.said VALUES (k.at,k.name,answer);
      END LOOP;
      RETURN NULL; END $ask$;
    CREATE CONSTRAINT TRIGGER aaa_ask AFTER INSERT ON platform.bill_clearing_claims
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION planted.ask();`);
  for (const [at, [name, change]] of Object.entries(cases).entries())
    await pool.query('INSERT INTO planted.cases VALUES ($1,$2,$3)', [
      at,
      name,
      change,
    ]);
  return async () =>
    Object.fromEntries(
      (
        await pool.query<{ name: string; answer: string }>(
          'SELECT name, answer FROM planted.said ORDER BY at',
        )
      ).rows.map(({ name, answer }) => [name, answer]),
    );
}
