/** READ-CHANGE-MUST: a full must at the go-live: two people in one second, another own company, another customer, archived, and what comes back. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { type Json } from '../helpers/record-follows-fixture.js';
import { field, twoCompanies, type Company } from '../helpers/taken-back-world.js';

const said = (work: Promise<{ status: string }>) =>
  work.then((live) => live.status, (error: Error) => error.message);
const full = async (a: Company, label: string) => {
  const { activeChain } = await a.service.status();
  const { patchId } = activeChain.findLast(({ displayLabel }) => String(displayLabel).includes(label))!;
  const made = await a.draft({ kind: 'declareLiveChange', of: patchId, instead: field(label, { required: true }), old: 'newOnly' } as Json);
  assert.match(made, /^[0-9a-f-]{36}$/u, made);
  await a.service.approve(made);
  return made;
};
test('the second of the go-live', { timeout: 900_000 }, (t) =>
  twoCompanies('read-second', async (a, b, admin) => {
    await a.makeZorbles();
    await b.makeZorbles();
    await a.ship(field('Note'), 'a free box');
    await b.ship(field('Note'), 'a free box');
    const table = `north_star_module.${await a.table(admin)}`;
    const note = a.column('note');
    const mine = await a.add({ name: 'Mine', note: 'has it' });
    await b.add({ name: 'Theirs' }); // another customer, without it
    const tenant = (await admin.query(`SELECT tenant_id t, environment_id e FROM ${table} WHERE record_id=$1`, [mine])).rows[0]!;
    const must = await full(a, 'Note');

    await t.test('one that is being saved in that second is counted', async () => {
      const writer = await admin.connect();
      try {
        await writer.query('BEGIN');
        // As every save does: the live pointer first, shared, then the record.
        await writer.query('SELECT 1 FROM platform.active_release_pointers WHERE (tenant_id, environment_id) = ($1,$2) FOR SHARE', [tenant.t, tenant.e]);
        await writer.query(`UPDATE ${table} SET ${note} = NULL WHERE record_id = $1`, [mine]);
        const pressed = said(a.service.activate(must));
        await new Promise((r) => setTimeout(r, 1500));
        await writer.query('COMMIT');
        const answer = await pressed;
        console.log('# BESIDE A SAVE', answer);
        assert.match(answer, /1 record of “Zorble” has nothing in “Note”/u);
      } finally { writer.release(); }
      await admin.query(`UPDATE ${table} SET ${note}='has it' WHERE record_id=$1`, [mine]);
    });
    await t.test('real saves beside the go-live', async () => {
      let stop = false; const answers: string[] = [];
      const stream = (async () => { while (!stop) answers.push(await a.tryAdd({ name: 'Race' })); })();
      await new Promise((r) => setTimeout(r, 300));
      const answer = await said(a.service.activate(must));
      stop = true; await stream;
      const live = (await admin.query(`SELECT count(*)::int n FROM ${table} WHERE tenant_id=$1 AND archived_at IS NULL AND ${note} IS NULL`, [tenant.t])).rows[0]!.n;
      console.log('# RACE', answer, 'without it', live, 'saved', answers.filter((x) => x === 'saved').length, 'others', [...new Set(answers.filter((x) => x !== 'saved'))].map((x) => x.slice(0, 120)));
      assert.ok(answer !== 'activated' || live === 0, 'live as a full must beside a record without it');
      await admin.query(`UPDATE ${table} SET ${note}='has it' WHERE tenant_id=$1 AND archived_at IS NULL`, [tenant.t]);
    });
    await t.test('another own company, and an archived one', async () => {
      const gone = await a.add({ name: 'Gone' });
      assert.equal(await a.archive(gone), 'saved');
      const one = await admin.connect();
      const other = '99999999-9999-4999-8999-999999999999';
      await one.query(`SET session_replication_role='replica'`);
      const cols = (await one.query<{ c: string }>(`SELECT quote_ident(column_name) c FROM information_schema.columns WHERE table_schema='north_star_module' AND table_name=$1 AND is_generated='NEVER'`, [(await a.table(admin)).replaceAll('"', '')])).rows.map((r) => r.c);
      await one.query(`INSERT INTO ${table} (${cols.join(',')}) SELECT ${cols.map((c) => c === 'legal_entity_id' ? `'${other}'` : c === 'record_id' ? 'gen_random_uuid()' : c === note || c === note.replaceAll('"', '') ? 'NULL' : c).join(',')} FROM ${table} WHERE record_id=$1`, [mine]);
      await one.query(`RESET session_replication_role`);
      const answer = await said(a.service.activate(must));
      console.log('# OTHER OWN COMPANY AND ARCHIVED', answer);
      assert.match(answer, /2 records/u);
      await one.query(`SET session_replication_role='replica'`);
      await one.query(`DELETE FROM ${table} WHERE legal_entity_id=$1`, [other]);
      await one.query(`RESET session_replication_role`);
      one.release();
      await admin.query(`UPDATE ${table} SET ${note}='has it' WHERE record_id=$1`, [gone]);
    });
    await t.test('then it goes live, and another customer does not stand in the way', async () => {
      assert.equal(await said(a.service.activate(must)), 'activated');
    });
    await t.test('what a go-live tried does not come back without it', async () => {
      const { rows } = await admin.query<{ record_id: string; revision: string }>(`SELECT record_id, revision FROM ${table} WHERE tenant_id=$1 AND archived_at IS NOT NULL AND ${note} IS NULL`, [tenant.t]);
      console.log('# TRIED AND LEFT', rows.length);
      assert.ok(rows.length);
      const answer = await a.invoke('custom_zorble_restore', { recordId: rows[0]!.record_id, expectedRevision: Number(rows[0]!.revision) } as never);
      const back = (await admin.query(`SELECT archived_at, ${note} AS note FROM ${table} WHERE record_id=$1`, [rows[0]!.record_id])).rows[0];
      console.log('# RESTORE', answer, JSON.stringify(back));
      assert.ok(back.archived_at !== null || back.note !== null, 'a live record without a full must');
    });
    await t.test('a step back and forward again', async () => {
      await a.takeBack();
      const made = await a.tryAdd({ name: 'Between' });
      console.log('# BETWEEN', made);
    });
  }));
