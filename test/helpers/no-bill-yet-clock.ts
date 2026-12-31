/** ACCRUE-1: hours that people clocked on a type a test makes, written as the
 * clock keeps them. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { MarksWorld } from './result-marks-world.js';

const NS = 'northstar.app';
export const FIRING = `${NS}:entity.custom_firing`;

export async function clockWorld(w: MarksWorld, company: string) {
  const firing = randomUUID();
  const made = await w.world.invoke('custom_firing_create', {
    recordId: firing,
    legalEntityId: company,
    values: { [`${NS}:field.custom_firing_name`]: 'Kiln two' },
    relations: {},
  });
  assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  /** So many hours of somebody on a day, as the clock keeps them. */
  const worked = async (day: string, hours: number) => {
    const client = await w.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL session_replication_role = replica');
      await client.query(
        `WITH v AS (INSERT INTO platform.time_entry_revisions(tenant_id,environment_id,entry_id,revision,block_id,company_id,entity_id,record_id,principal_id,worker_entity_id,worker_record_id,
             started_at,ended_at,seconds,work_day,calendar_id,calendar_version,state,cause,start_source,end_source,actor_principal_id,recorded_at,release_id,request_key,invocation_id)
           SELECT $1,$2,gen_random_uuid(),1,$3,$4,$5,$6,gen_random_uuid(),$5,gen_random_uuid(),at,at+make_interval(hours=>$7::int),$7::int*3600,$8::date,gen_random_uuid(),1,'closed','clockOut','clock','clock',
               gen_random_uuid(),clock_timestamp(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid() FROM (SELECT ($8::date+time '15:00') AT TIME ZONE 'UTC' AS at) x RETURNING *)
         INSERT INTO platform.time_entry_heads(tenant_id,environment_id,entry_id,revision,state,principal_id,block_id,entity_id,record_id,company_id,started_at,ended_at)
           SELECT tenant_id,environment_id,entry_id,revision,state,principal_id,block_id,entity_id,record_id,company_id,started_at,ended_at FROM v`,
        [
          ...w.scope,
          `${NS}:time.custom_firing`,
          company,
          FIRING,
          firing,
          hours,
          day,
        ],
      );
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  };
  return worked;
}
