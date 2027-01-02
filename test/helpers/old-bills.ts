/**
 * ADOPT-4: the open bills of another program in a company that keeps no books,
 * by the act of a type whose owner added it. Beside `older-papers-world.ts`,
 * whose types are made up in the tests; no line of the program knows them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { Json } from './monthly-books-designs.js';
import {
  BILL,
  INVOICE,
  NS,
  OLD,
  PAYMENT,
  saidBy,
  type OlderPapersWorld,
  type Paper,
} from './older-papers-world.js';

/** What the owner added in Customize: old bills come in as these three types. */
export const TAKES_OLD_BILLS: readonly Json[] = [INVOICE, BILL, PAYMENT].map(
  (type) => ({
    kind: 'declareOpenItemCarryIn',
    entity: `${NS}:entity.${type}`,
  }),
);

export function oldBills(w: OlderPapersWorld) {
  const f = (type: string, local: string) => `${NS}:field.${type}_${local}`;
  const invoke = async (operation: string, input: Json) => {
    const done = await w.world.invoke(operation, input as never);
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  };
  /** One bill of the old program: its number and what is left of it. */
  const bringOld = async (
    at: string,
    type: string,
    party: string,
    number: string,
    left: string,
    { day = OLD, currency = 'CAD' }: { day?: string; currency?: string } = {},
  ): Promise<Paper> => {
    const recordId = randomUUID();
    await invoke(`${type}_create`, {
      recordId,
      legalEntityId: at,
      values: {
        [f(type, 'name')]: `Old ${number}`,
        [f(type, 'currency')]: currency,
        [f(type, 'document_date')]: day,
      },
      relations: {
        [`${NS}:relation.${type}_${type === BILL ? 'supplier' : 'customer'}`]:
          party,
      },
    });
    await invoke(`${type}_action_carry_in`, {
      recordId,
      expectedRevision: 1,
      arguments: { mode: 'create', number, outstanding: left },
    });
    return [type, recordId];
  };
  /** The notes a paper has, and whether each stands beside an entry. */
  const notes = async ([, id]: Paper) =>
    (
      await w.pool.query<{ note: string }>(
        `SELECT reason_code||' '||coalesce(not_posted,'entry') AS note FROM platform.open_item_post_dispositions WHERE record_id=$1 ORDER BY 1`,
        [id],
      )
    ).rows.map((row) => row.note);
  /** One statement of the running program's own functions, as this person. */
  const asPerson = async <T extends object>(
    sql: string,
    values: readonly unknown[],
    principal = w.manager,
  ): Promise<T[]> => {
    const client = await w.runtimePool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        [w.tenantId, w.environmentId, principal],
      );
      const { rows } = await client.query<T>(sql, [...values]);
      await client.query('COMMIT');
      return rows;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
  /** The first day moved by the owner of the tables. */
  const firstDay = (at: string, day: string | null) =>
    w.asOwner('SELECT north_star_internal.ledger_set_books_start($1,$2)', [
      at,
      day,
    ]);
  /** The evidence of a tax inside, as the issue of a taxed paper leaves it. */
  const taxInside = (at: string, [type, id]: Paper) =>
    w.pool.query(
      `INSERT INTO platform.document_tax_assessments(tenant_id,environment_id,assessment_id,company_id,document_entity_id,record_id,invocation_id,
         direction,effect,currency_code,tax_point,tax_point_source,scale,subtotal,tax_total,grand_total)
       VALUES ($1,$2,gen_random_uuid(),$3,$4,$5,gen_random_uuid(),'output','charge','CAD',$6,'documentDate',2,9.50,0.50,10)`,
      [w.tenantId, w.environmentId, at, `${NS}:entity.${type}`, id, OLD],
    );
  return { bringOld, notes, asPerson, firstDay, taxInside, saidBy };
}
