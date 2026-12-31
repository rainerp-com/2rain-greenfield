/** PARTS-2, TRIAL, NOT TO SHIP: what the owner seat does to a part, through the
 * login of the application. */
import type pg from 'pg';

export interface RowAsked {
  readonly company: string;
  readonly part: string;
  readonly becomes: 'begun' | 'ending';
  readonly thing?: string;
  readonly day?: string;
  readonly question?: string;
  readonly answer?: string;
  readonly after?: string;
}
export const partOwner = (
  pool: pg.Pool,
  scope: { readonly tenantId: string; readonly environmentId: string },
  principal: string,
) => {
  /** Alone with the live version; `inside` is asked behind that lock. */
  const alone = async <T>(inside: (client: pg.PoolClient) => Promise<T>) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE north_star_runtime');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        [scope.tenantId, scope.environmentId, principal],
      );
      await client.query('SELECT platform.part_alone()');
      const done = await inside(client);
      await client.query('COMMIT');
      return done;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  };
  const add = (client: pg.PoolClient, r: RowAsked) =>
    client.query(
      'SELECT platform.part_row_add($1,$2,$3,$4,coalesce($5::date,current_date),$6,$7,$8)',
      [
        r.company,
        r.part,
        r.thing ?? null,
        r.becomes,
        r.day ?? null,
        r.question ?? null,
        r.answer ?? null,
        r.after ?? null,
      ],
    );
  return {
    alone,
    add,
    row: (r: RowAsked) => alone(async (client) => void (await add(client, r))),
  };
};
