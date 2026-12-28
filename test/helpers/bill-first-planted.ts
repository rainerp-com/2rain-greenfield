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
