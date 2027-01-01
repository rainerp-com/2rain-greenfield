/** READ-CHANGE-MUST: both walls, who may call the new functions, and how long everybody waits while it is counted. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { field, oneCompany, ZORBLE } from '../helpers/taken-back-world.js';
import { entity } from '../helpers/record-follows-fixture.js';

test('walls, callers, time', { timeout: 900_000 }, (t) =>
  oneCompany('read-walls', async (a, admin) => {
    await a.makeZorbles();
    await a.ship(field('Note'), 'note');
    const table = `north_star_module.${await a.table(admin)}`;
    const mine = await a.add({ name: 'Mine' });
    const at = (await admin.query(`SELECT tenant_id t, environment_id e, legal_entity_id c FROM ${table} WHERE record_id=$1`, [mine])).rows[0]!;
    await t.test('the database wall, alone and in a set, with everything opened', async () => {
      const f = { label: 'X', type: 'text', required: true };
      const mark = { olderRecords: 'newOnly' };
      const kinds: Record<string, (m: object) => object> = {
        addField: (m) => ({ kind: 'addField', entity: ZORBLE, field: { ...f, ...m } }),
        addLink: (m) => ({ kind: 'addLink', entity: ZORBLE, label: 'L', target: entity('zorble'), required: true, ...m }),
        addRecordType: (m) => ({ kind: 'addRecordType', label: 'T', companyOwnership: 'entityOwned', fields: [{ ...f, ...m }] }),
        'addRecordType lines': (m) => ({ kind: 'addRecordType', label: 'T', companyOwnership: 'entityOwned', fields: [f], lines: { label: 'B', fields: [{ ...f, ...m }] } }),
        addLineTable: (m) => ({ kind: 'addLineTable', entity: ZORBLE, label: 'B', fields: [{ ...f, ...m }] }),
      };
      const ask = async (change: object) => (await admin.query(`SELECT north_star_internal.staff_change_admitted($1,$2,'visualBuilder',$3) AS said`, [at.t, at.e, JSON.stringify(change)])).rows[0]!.said;
      const open: string[] = [];
      for (const [name, make] of Object.entries(kinds)) {
        const line = [await ask(make({})), await ask(make(mark)), await ask({ kind: 'changeSet', patches: [make({}), make({})] }), await ask({ kind: 'changeSet', patches: [make({}), make(mark)] })];
        console.log('# WALL', name, JSON.stringify(line));
        if (line[1] !== false || line[3] !== false) open.push(name);
      }
      assert.deepEqual(open, []);
    });
    await t.test('who may call', async () => {
      const { rows } = await admin.query(`SELECT p.proname, p.prosecdef, array_agg(r.rolname ORDER BY 1) AS who FROM pg_proc p CROSS JOIN pg_roles r
        WHERE p.proname IN ('musts_lacking','only_tried','must_label') AND has_function_privilege(r.oid,p.oid,'EXECUTE') AND NOT r.rolsuper GROUP BY 1,2`);
      console.log('# CALLERS', JSON.stringify(rows));
      const { rows: m } = await admin.query(`SELECT r.rolname, array_agg(m.rolname) AS in_it FROM pg_roles r LEFT JOIN pg_auth_members am ON am.roleid=r.oid LEFT JOIN pg_roles m ON m.oid=am.member WHERE r.rolname IN ('north_star_runtime','north_star_module_runtime','north_star_activation_verifier') GROUP BY 1`);
      console.log('# MEMBERS', JSON.stringify(m));
    });
    await t.test('the time', async () => {
      const c = await admin.connect();
      try {
        await c.query(`SET session_replication_role='replica'`);
        const cols = (await c.query<{ c: string }>(`SELECT quote_ident(column_name) c FROM information_schema.columns WHERE table_schema='north_star_module' AND table_name=$1 AND is_generated='NEVER' AND is_identity='NO'`, [(await a.table(admin)).replaceAll('"', '')])).rows.map((r) => r.c);
        const grow = (archived: boolean, many: number) => c.query(`INSERT INTO ${table} (${cols.join(',')}) SELECT ${cols.map((x) => x === 'record_id' ? 'gen_random_uuid()' : x === 'archived_at' ? (archived ? 'now()' : 'NULL') : x).join(',')} FROM ${table} CROSS JOIN generate_series(1,${many}) WHERE record_id=$1`, [mine]);
        await grow(false, 100000); await grow(true, 50000);
        // Each archived one has its two documents, as a real one has.
        const dcols = (await c.query<{ c: string }>(`SELECT quote_ident(column_name) c FROM information_schema.columns WHERE table_schema='platform' AND table_name='trust_business_change_documents' AND is_generated='NEVER' AND is_identity='NO'`)).rows.map((r) => r.c);
        const uuids = new Set((await c.query<{ c: string }>(`SELECT quote_ident(a.attname) c FROM pg_index i JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=ANY(i.indkey) WHERE i.indrelid='platform.trust_business_change_documents'::regclass AND i.indisunique AND a.atttypid='uuid'::regtype AND a.attname NOT IN ('tenant_id','environment_id')`)).rows.map((r) => r.c));
        await c.query(`INSERT INTO platform.trust_business_change_documents (${dcols.join(',')}) SELECT ${dcols.map((x) => x === 'record_id' ? 'z.record_id::text' : uuids.has(x) ? 'gen_random_uuid()' : `d.${x}`).join(',')} FROM platform.trust_business_change_documents d CROSS JOIN ${table} z WHERE d.record_id=$1 AND z.archived_at IS NOT NULL`, [mine]);
        await c.query(`RESET session_replication_role`);
        await c.query(`ANALYZE ${table}`); await c.query('ANALYZE platform.trust_business_change_documents');
        await c.query('BEGIN');
        await c.query(`SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true), set_config('north_star.principal_id',gen_random_uuid()::text,true)`, [at.t, at.e]);
        const rel = (await c.query(`SELECT release_id r FROM platform.active_release_pointers WHERE tenant_id=$1`, [at.t])).rows[0]!.r;
        const began = performance.now();
        const { rows } = await c.query(`SELECT * FROM north_star_internal.musts_lacking($1,gen_random_uuid(),$2)`, [rel, JSON.stringify([{ id: 'x', type: ZORBLE, table: (await a.table(admin)).replaceAll('"', ''), column: a.column('note').replaceAll('"', '') }])]);
        console.log('# TIME ms for 100000 live and 50000 archived without it', Math.round(performance.now() - began), JSON.stringify(rows));
        await c.query('ROLLBACK');
      } finally { c.release(); }
    });
  }));
