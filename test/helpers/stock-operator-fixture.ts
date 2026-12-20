import type { PoolClient } from 'pg';

/**
 * TEST FIXTURE ONLY: the database setup operator's stock steps, for journeys
 * that start without the seated owner's stock setup (STOCK-ACCOUNT-SETUP-1
 * replaces them for the signed-in owner). `db` is the owner connection in the
 * trusted tenant scope.
 */
export async function operatorDesignatesStockAccounts(
  db: PoolClient,
  company: string,
  asset: string,
  clearing: string,
) {
  await db.query('SELECT north_star_internal.stock_enrol_company($1,$2,$3)', [
    company,
    asset,
    clearing,
  ]);
}

export async function operatorDesignatesCostOfSales(
  db: PoolClient,
  company: string,
  expense: string,
) {
  await db.query(
    'SELECT north_star_internal.stock_designate_cost_of_sales($1,$2)',
    [company, expense],
  );
}

export async function operatorEnablesStockBooksRoute(
  db: PoolClient,
  company: string,
  operation: string,
) {
  await db.query(
    'SELECT north_star_internal.stock_enable_document_books($1,$2)',
    [company, operation],
  );
}
