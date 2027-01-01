/**
 * PARTS-2 PRESS: a part that one own company has and another has not, on types that
 * no code names. What a part consists of is written by a go-live (`part_go_live`);
 * until designs can say it, the test writes that row itself, as the database owner.
 * Who has it is written through the owner's seat, by the shipped door.
 */
import { randomUUID } from 'node:crypto';

import type pg from 'pg';

import { registerEnginePart } from '../../packages/canonical-model/src/engine-parts.js';
import {
  addPartRow,
  aloneWithParts,
  type PartRowAsked,
} from '../../packages/postgres-provider/src/part-rows.js';
import { seatStaffAccount } from './stock-tracking-owner.js';

export const LENDING = 'made.up:part.lending';

export interface PartsWorld {
  /** Alone with the live version; `inside` is run behind that lock. */
  readonly alone: <T>(
    inside: (client: pg.PoolClient) => Promise<T>,
  ) => Promise<T>;
  readonly add: (
    client: pg.PoolClient,
    asked: Pick<PartRowAsked, 'company' | 'becomes'>,
  ) => Promise<string>;
  readonly row: (
    company: string,
    becomes: PartRowAsked['becomes'],
  ) => Promise<void>;
}

/** The register knows the part, the database what it consists of. */
export async function lendingPart(
  pool: pg.Pool,
  scope: { readonly tenantId: string; readonly environmentId: string },
  {
    acts,
    finishes,
    reads = [],
    pages = [],
    owner: seated,
  }: {
    readonly acts: readonly string[];
    readonly finishes: readonly string[];
    readonly reads?: readonly string[];
    readonly pages?: readonly string[];
    /** Whoever sits in the owner's seat already. */
    readonly owner?: string;
  },
): Promise<PartsWorld> {
  registerEnginePart({
    partId: LENDING,
    label: 'Lending',
    about: 'Things that are lent.',
    acts,
    finishes,
    width: 'company',
    takenOff: ['What is out stays out.'],
    clock: 'none',
  });
  await pool.query(
    `INSERT INTO platform.part_things(tenant_id,environment_id,part,width,label,acts,finishes,reads,pages,stops,boxes,release_id)
     SELECT tenant_id,environment_id,$3,'company','Lending',$4,$5,$6,$7,'{}','[]',release_id
       FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)`,
    [
      scope.tenantId,
      scope.environmentId,
      LENDING,
      acts,
      finishes,
      reads,
      pages,
    ],
  );
  const owner = seated ?? (await seatStaffAccount(pool, scope, 'staff-owner'));
  const within = async <T>(inside: (client: pg.PoolClient) => Promise<T>) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE north_star_runtime');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true),set_config('north_star.request_id',$4,true)",
        [scope.tenantId, scope.environmentId, owner, randomUUID()],
      );
      // The two seconds of `part_alone` begin again with each press it waits for,
      // so many presses at once can keep it for ever: this is all of its time.
      await client.query("SET LOCAL statement_timeout='2500ms'");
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
  const add: PartsWorld['add'] = (client, asked) =>
    addPartRow(client, { ...asked, part: LENDING });
  return {
    alone: (inside) =>
      within(async (client) => {
        await aloneWithParts(client);
        return inside(client);
      }),
    add,
    row: (company, becomes) =>
      within(async (client) => void (await add(client, { company, becomes }))),
  };
}
