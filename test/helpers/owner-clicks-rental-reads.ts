import type { BrowserStaffFixture } from './staff-browser-fixture.js';

/**
 * RENTAL-FORMS-1. Reads only: the prices published and the charges drafted in
 * the clicked company, as stored.
 */
export async function publishedPrices(f: BrowserStaffFixture) {
  const { rows } = await f.pool.query<{
    plan: string;
    price: string;
    from: string;
  }>(
    `SELECT p.plan->>'id' AS plan, t.body->'values'->>'price' AS price,
            to_char(t.effective_from AT TIME ZONE 'America/Edmonton','YYYY-MM-DD') AS "from"
       FROM platform.billing_rate_tables t
       JOIN LATERAL (
         SELECT value AS plan FROM platform.tenant_release_chunk_links l
           JOIN platform.release_artifact_blobs b ON b.content_hash=l.chunk_hash AND b.artifact_kind='projectionChunk'
           CROSS JOIN LATERAL jsonb_array_elements(convert_from(b.canonical_bytes,'UTF8')::jsonb->'billingPlans') value
          WHERE (l.tenant_id,l.environment_id,l.release_id)=(t.tenant_id,t.environment_id,t.release_id)
            AND value->'bindings'->>'publishOperationId' = (
              SELECT i.action_id FROM platform.trust_action_invocations i
               WHERE (i.tenant_id,i.environment_id,i.invocation_id)=(t.tenant_id,t.environment_id,t.invocation_id))
          LIMIT 1) p ON true
      WHERE (t.tenant_id,t.environment_id,t.company_id)=($1,$2,$3)
      ORDER BY 1, t.published_at`,
    [f.realm.tenantId, f.realm.environmentId, f.company],
  );
  return rows;
}

/** Every charge line of the company, with its rule and whether it is live. */
export async function chargesOf(f: BrowserStaffFixture, record: string) {
  const { rows } = await f.pool.query<{
    plan: string;
    cents: string;
    invoice: string;
    issued: boolean;
    released: boolean;
  }>(
    `SELECT s.plan_id AS plan, l.cents::text AS cents, i.item_id::text AS invoice,
            i.issued_at IS NOT NULL AS issued, i.released_at IS NOT NULL AS released
       FROM platform.billing_charge_lines l
       JOIN platform.billing_charge_sets s USING (tenant_id,environment_id,charge_set_id)
       JOIN platform.open_item_supplied_lines i USING (tenant_id,environment_id,line_id)
      WHERE (s.tenant_id,s.environment_id,s.legal_entity_id)=($1,$2,$3) AND s.service_record=$4
      ORDER BY 1, l.line_id`,
    [f.realm.tenantId, f.realm.environmentId, f.company, record],
  );
  return rows;
}
