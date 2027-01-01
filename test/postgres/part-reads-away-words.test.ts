// postgres-suite: postgres-907 (estimate 90 s)
/**
 * PARTS-2-JOIN-1 (found by the reader of READS): a yard log is of both companies and can
 * name a raft trip, which is of a part that Harbour does not have. Harbour still makes
 * yard logs, and its assistant does not know the word. All of it is made up.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/session.js';
import { COMPANY as TIDEWATER, NS } from '../agent/agent-world.js';
import { allOf } from '../helpers/part-reads-world.js';
import {
  entity,
  field,
  keyedRoleReadsRelease,
  relation,
} from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';

const [TRIP, LOG] = ['custom_raft_trip', 'custom_yard_log'];
const type = (label: string, ...fields: unknown[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});

test('the company without the part', { timeout: 300_000 }, async (t) => {
  const release = keyedRoleReadsRelease({
    kind: 'changeSet',
    patches: [
      type('Yard log', { label: 'Pump word', type: 'text' }),
      type('Raft trip'),
      {
        kind: 'addLink',
        entity: entity(LOG),
        label: 'Ferry',
        target: entity(TRIP),
        required: false,
      },
    ],
  });
  const w = await roleReadsWorldOf('reader-away', release);
  const harbour = w.companyB;
  const { reads, pages } = await w.run(w.ana.actor, async (view) =>
    allOf(view, entity(TRIP)),
  );
  const boxes = [
    { fieldId: field(`${LOG}_pump_word`) },
    { relationId: relation(`${LOG}_ferry`) },
  ];
  const at = [w.tenant, w.environment];
  await w.admin.query(
    `INSERT INTO platform.part_things(tenant_id,environment_id,part,width,label,acts,finishes,reads,pages,stops,boxes,release_id)
     SELECT tenant_id,environment_id,'made.up:part.rafts','company','Rafting','{}','{}',$3,$4,'{}',$5,release_id
       FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)`,
    [...at, reads, pages, JSON.stringify(boxes)],
  );
  await w.admin.query(
    `INSERT INTO platform.part_rows(tenant_id,environment_id,company_id,part,state,from_day,door,principal_id,changed_at)
     VALUES($1,$2,$3,'made.up:part.rafts','begun',current_date,'owner',$4,clock_timestamp())`,
    [...at, TIDEWATER, w.ana.principal],
  );
  const app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: release as never,
  });
  const cookie = `northstar-demo-actor=${w.ana.actor}`;
  const form = async (company: string, more: Record<string, string> = {}) => {
    const address = new URLSearchParams({
      surface: `${NS}:surface.${LOG}_form`,
      [`${NS}:parameter.${LOG}_get_legal_entity_scope`]: company,
      ...more,
    });
    return (
      await fetch(`${app.baseUrl}/?${address.toString()}`, {
        headers: { cookie },
      })
    ).text();
  };
  try {
    await t.test('1. a new record of a type that both have', async () => {
      assert.match(await form(TIDEWATER), /Pump word/u);
      const away = await form(harbour);
      assert.doesNotMatch(away, /RELATION_ENUMERATION_UNAVAILABLE/u);
      assert.match(away, /name="[^"]*custom_yard_log_name"/u);
      assert.doesNotMatch(away, /Ferry|Pump word/iu);
      const log = await w.made(LOG, { name: 'Day' }, {}, w.ana, harbour);
      assert.doesNotMatch(await form(harbour, { record: log }), /Ferry/iu);
    });
    await t.test('2. what the assistant is told', async () => {
      const asks = async (company: string) => {
        const session = new OperationsAgentSession({
          immediateEdits: [],
          runtime: app.runtime,
          personHeaders: { cookie },
          companyId: company,
          approve: () => Promise.resolve(false),
        });
        const queryId = `${NS}:query.${LOG}_list`;
        return JSON.stringify([
          await session.call('erp_discover', {
            mode: 'contracts',
            canonicalIds: [queryId],
          }),
          await session.call('erp_query', {
            queryId,
            arguments: { rows: true },
          }),
        ]);
      };
      assert.match(await asks(TIDEWATER), /Pump word/u);
      assert.doesNotMatch(await asks(harbour), /Pump word|Raft trip/u);
    });
  } finally {
    await app.close();
  }
});
