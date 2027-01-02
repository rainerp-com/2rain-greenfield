import type pg from 'pg';

/** The lots of this item have a date in this company, as `stock_part_set` (0306)
 * writes it for the owner: a row of the part (PARTS-2). */
export const lotDatesOn = (
  pool: pg.Pool,
  scope: { readonly tenantId: string; readonly environmentId: string },
  company: string,
  item: string,
  who: string,
): Promise<unknown> =>
  pool.query(
    `INSERT INTO platform.part_rows(tenant_id,environment_id,company_id,part,thing_id,state,from_day,door,principal_id,changed_at)
     VALUES ($1,$2,$3,'northstar.stock:part.expiry',$4,'begun',current_date,'owner',$5,clock_timestamp())`,
    [scope.tenantId, scope.environmentId, company, item, who],
  );
