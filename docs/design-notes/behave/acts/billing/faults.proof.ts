/** LIST-MONEY-1: what a person is told when a value of "Generate charges" or "Publish" is missing, pressed at the gateway on PostgreSQL.
 * One price rule on the record, as most companies have. It prints; it asserts the two worst.
 * ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH node --import tsx --test docs/design-notes/behave/acts/billing/faults.proof.ts */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { plainRefusalSentence } from '../../../../../apps/web/src/plain-refusals.js';
import { refusalWords } from '../../../../../apps/web/src/refusal-words.js';
import { COMPANY } from '../../../../../test/agent/agent-world.js';
import { CODE_FIELD, civil, withBillingDraftsWorld } from '../../../../../test/helpers/billing-drafts-world.js';
import { CUSTOMER, ENDS, STARTS, field } from '../../../../../test/helpers/role-binding-fixture.js';

test('what a missing value says', { timeout: 300_000 }, async () => {
  await withBillingDraftsWorld('list-money-1', { tax: 'receivable', lines: [{ componentId: 'time', taxCode: { fieldId: CODE_FIELD } }] }, { daily: '30' }, async (w) => {
    const say = async (what: string, op: string, input: Record<string, unknown>) => {
      const answer = await w.world.invoke(op, input as never).then((r) => ({ code: r.outcome, person: '' }), (e: Error & { code?: string }) => ({
        code: `${String(e.code)}: ${e.message}`.slice(0, 200),
        person: plainRefusalSentence(e) ?? refusalWords(e)?.sentence ?? '(no words: the page says only that it did not work)' }));
      console.log(`PRESS ${what} | ${answer.code} | READS ${answer.person}`);
      return answer;
    };
    const revision = async (id: string) => { const a = w.physical('northstar.app:entity.custom_agreement');
      return Number((await w.pool.query<{ r: string }>(`SELECT revision::text AS r FROM ${a.table} WHERE record_id=$1`, [id])).rows[0]!.r); };
    const op = 'custom_agreement_billing_generate';
    // The review the page shows before the yes, then the press itself (which the assistant, a step list and the API reach without it).
    const generate = async (what: string, id: string) => {
      const expectedRevision = await revision(id);
      const shown = await w.world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) =>
        w.world.runtime.operationGateway.previewTaskStep(view, `northstar.app:operation.${op}`, { recordId: id, expectedRevision, company: COMPANY }))
        .then((r) => r?.kind === 'refused' ? `refused: ${r.message}` : `${String(r?.kind)}: ${r?.kind === 'preview' ? r.summary : ''}`, (e: Error & { code?: string }) => `throws ${String(e.code)}: ${e.message} / ${refusalWords(e)?.sentence ?? 'no words'}`);
      console.log(`REVIEW ${what} | ${shown.slice(0, 260)}`);
      return { ...(await say(what, op, { recordId: id, expectedRevision })), shown };
    };

    const full = await w.service('All filled in', 'TEST-GST');
    await generate('everything filled in (control)', full.hire.recordId);
    const blank = await w.service('No tax code', 'TEST-GST');
    // The box may be optional in a company's own design; here it is a must, so it is emptied in the store.
    const a = w.physical('northstar.app:entity.custom_agreement');
    await w.pool.query(`UPDATE ${a.table} SET ${a.column(CODE_FIELD)}='' WHERE record_id=$1`, [blank.hire.recordId]);
    const tax = await generate('the tax code box of the record is empty', blank.hire.recordId);
    const mangled = await w.service('A tax code with a space', 'my gst');
    await generate('the tax code box holds something that is no code', mangled.hire.recordId);
    const usd = await w.service('Other currency', 'TEST-GST');
    await w.updateAgreement(usd.hire.recordId, { [field('agreement_currency')]: 'USD' });
    const money = await generate('the currency of the record is not that of the rule', usd.hire.recordId);
    const none = await w.service('No start', 'TEST-GST', { starts: null, ends: null });
    await generate('no start', none.hire.recordId);
    const turned = await w.service('End before start', 'TEST-GST', { starts: -3, ends: -5 });
    await generate('the end before the start', turned.hire.recordId);

    // Publish: the price sheet of the record.
    const sheet = async (what: string, text: string | undefined) => {
      const made = await w.world.invoke('custom_agreement_create', { recordId: randomUUID(), legalEntityId: COMPANY, relations: { [CUSTOMER]: full.customer }, values: {
        [field('agreement_name')]: 'Prices', [field('agreement_currency')]: 'CAD', [CODE_FIELD]: 'X', [STARTS]: civil(-3), [ENDS]: civil(3), ...(text !== undefined && { [field('agreement_billing_proposal')]: text }) } } as never);
      const row = made.readBack!;
      return say(what, 'custom_agreement_billing_publish', { recordId: row.recordId, expectedRevision: row.revision });
    };
    await sheet('publish with no prices filled in', undefined);
    await sheet('publish what is no price sheet', '{}');

    // Prices are only ever added. 256 published price sheets of one rule, then one more (copied in the store).
    const old = await w.service('Many prices', 'TEST-GST');
    const add = async (upTo: number) => {
      const c = await w.pool.connect();
      try {
        // Each copy gets a press of its own by number alone; the store's own check of that press is left out for these copies.
        await c.query("BEGIN; SET LOCAL session_replication_role = replica");
        await c.query(`INSERT INTO platform.billing_rate_tables SELECT (jsonb_populate_record(t, jsonb_build_object('version_id', 'p'||n, 'invocation_id', gen_random_uuid(), 'effective_from', t.effective_from + n * interval '1 day',
          'body', t.body || jsonb_build_object('version','p'||n,'effectiveFrom', to_char((t.effective_from + n * interval '1 day') AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))))).*
          FROM platform.billing_rate_tables t, generate_series((SELECT count(*) FROM platform.billing_rate_tables),$1::int) n WHERE t.version_id='a'`, [upTo - 1]);
        await c.query('COMMIT');
      } finally { c.release(); }
      return Number((await w.pool.query<{ n: string }>('SELECT count(*) AS n FROM platform.billing_rate_tables')).rows[0]!.n);
    };
    assert.equal(await add(256), 256);
    const last = await generate('256 price sheets were published', old.hire.recordId);
    assert.equal(await add(257), 257);
    const next = await w.service('One price too many', 'TEST-GST');
    const over = await generate('257 price sheets were published', next.hire.recordId);
    assert.equal(last.code, 'succeeded'); assert.match(over.code, /EXECUTION_FAILED/u);

    await w.activateOptions({ waiver: true, lines: [{ componentId: 'time', taxCode: { fieldId: CODE_FIELD } }, { componentId: 'waiver', taxCode: { fieldId: CODE_FIELD } }] });
    const fresh = await w.service('No price yet', 'TEST-GST');
    const price = await generate('no price is published for the rule', fresh.hire.recordId);
    assert.match(price.code, /EXECUTION_FAILED/u); assert.match(money.code, /EXECUTION_FAILED/u);
    assert.match(price.shown, /no price is published/u);
    assert.match(tax.shown, /^preview: These charges are drafted/u); assert.match(tax.person, /where the prices are kept/u);
  });
});
