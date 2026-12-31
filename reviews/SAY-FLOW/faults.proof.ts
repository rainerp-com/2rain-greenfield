/** READ-SAY-FLOW, part 5: the faults that the packet names, pressed on packet/BATCH-304. */
import { randomUUID } from 'node:crypto';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../packages/runtime/src/semantic-operation-gateway.js';
import test, { describe } from 'node:test';
import { asksFor, COOL, stoves } from '../test/helpers/config-flow-runs.js';
import { eachLinked, stamped } from '../test/helpers/config-flow.js';
import { copied, makes } from '../test/helpers/config-flow.js';
import { field, link, lines, operation, relation, type } from '../test/helpers/config-made-up.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from '../test/helpers/postgres.js';
import { flowDesk, type FlowDesk } from '../test/helpers/workflow-flow-desk.js';

const world = (name: string, types: string[], more: readonly unknown[], work: (d: FlowDesk, say: (w: string) => void) => Promise<void>) =>
  test(name, { timeout: 280_000 }, (t) =>
    withEphemeralPostgres(`rsf304-${name}`, async ({ connection, pool }) => {
      const desk = await flowDesk(connection, pool, 'faults', types, more);
      try { await work(desk, (w) => t.diagnostic(w)); } finally { await desk.close(); }
    }, LINEAGE_INSTALL_VOLUME));
const how = (p: Promise<any>) => p.then((r) => String(r.outcome ?? r.status ?? JSON.stringify(r)), (e) => `${e.code}: ${e.message}`);
void describe('faults', { concurrency: 3 }, () => {
  for (const must of [true, false])
    world(must ? 'yes-must' : 'yes-loose', ['stove', 'ember'], stoves(must), async (desk, say) => {
      if (must)
        for (const [form, change] of [['in quotes', (b: string) => b], ['without quotes', (b: string) => b.replace("'arguments'", 'arguments')]] as const) {
          const one = asksFor(form === 'in quotes' ? 'why-a' : 'why-b', COOL, { why: 'It smokes' });
          say(`the workflow states the reason, ${form}: ${await desk.automate({ ...one, body: change(one.body) }).then(() => 'saved', (e: Error) => e.message.slice(0, 260))}`);
        }
      await desk.automate(asksFor('cool-it', COOL));
      const id = (await desk.world.create('custom_stove', { name: 'A stove', why: 'New' })).recordId;
      await desk.work();
      const look = (given?: object) => desk.as('manager', async (answers, view) => {
        const { rows } = await answers.open(view, { record: id });
        const row = rows.find((r) => r.workflowId === 'cool-it')!;
        const seen = (await (answers.read as any)(view, row.proposalId, given)) as any;
        return { row, seen };
      });
      const first = await look();
      say(`read without a value: ${first.seen.status} ${first.seen.error?.code ?? ''}; shown ask: ${JSON.stringify(first.row).slice(0, 700)}`);
      if (first.seen.status === 'review' && !must) {
        say(`yes without a value: ${await desk.as('manager', (a, v) => how((a.yes as any)(v, first.row.proposalId, first.seen.digest)))}`);
        return;
      }
      const given = { [field('stove_why')]: 'It smokes' };
      const { row, seen } = await look(given);
      say(`read with a value: ${seen.status} ${seen.error?.message ?? ''}`);
      say(`yes with a value: ${await desk.as('manager', (a, v) => how((a.yes as any)(v, row.proposalId, seen.digest, given)))}`);
      say(`what stands there: ${JSON.stringify((await desk.world.read('custom_stove', id)).values)}`);
    });
  world('papers', ['lamp_call', 'lamp_visit', 'lamp_street', 'lamp_post', 'lamp_repair', 'cup_need', 'cup_work'],
    [...stamped(), ...eachLinked(true),
      type('Cup need', [{ label: 'Words', type: 'text' }, { label: 'Remark', type: 'text' }]), type('Cup work'), link('cup_work', 'Need', 'cup_need'),
      lines('cup_work', 'Cups', [{ label: 'Words', type: 'text' }, { label: 'Remark', type: 'text' }]),
      makes('cup_need', 'Make it', 'cup_work', 'need', copied('cup_need', 'cup_work', [['name', 'name']]),
        { ownLine: { to: relation('cup_work_lines_parent'), map: copied('cup_need', 'cup_work_lines', [['words', 'words'], ['remark', 'remark']]) } })],
    async (desk, say) => {
      const press = async (type: string, op: string, id: string) =>
        how(desk.world.invoke(`custom_${op}`, { recordId: id, expectedRevision: (await desk.world.read(`custom_${type}`, id)).revision } as never));
      const cup = await desk.world.create('custom_cup_need', { name: 'A cup', words: 'Hello' });
      say(`own line, a box empty that may be empty on both sides: ${await press('cup_need', 'cup_need_cup_work_generate', cup.recordId)}`);
      const street = await desk.world.create('custom_lamp_street', { name: 'Oak' });
      const post = await desk.world.create('custom_lamp_post', { name: 'A post', height: '3' }, { street: street.recordId });
      await desk.world.create('custom_lamp_post_lines', { line_number: '1', fault: 'Bent' }, { parent: post.recordId });
      say(`look: ${await press('lamp_post', 'lamp_post_action_look', post.recordId)}`);
      const walker = await desk.person('walker', [['lamp_street', 'read'], ['lamp_street', 'lamp_repair_generate', 'lamp_repair']] as never);
      say(`repair all, by whoever sees no post and may not press its button: ${await walker(async (_a, view) => { const input = { recordId: street.recordId, expectedRevision: 1 }; const op = operation('lamp_street_lamp_repair_generate'); return how(desk.runtime.operationGateway.invoke(view, {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION as never, operationId: op,
        input, idempotencyKey: randomUUID(), confirmationGrant: desk.runtime.operationMediation.issueConfirmationGrant(view, op, input),
      } as never, desk.runtime.operationMediation.issueInvocation(view, 'UI'))); })}`);
      const c = await desk.pool.connect();
      try { await c.query('BEGIN'); await c.query("SET LOCAL session_replication_role='replica'"); await c.query('DELETE FROM platform.business_calendar_versions'); await c.query('DELETE FROM platform.business_calendars'); await c.query('COMMIT'); } finally { c.release(); }
      const call = await desk.world.create('custom_lamp_call', { name: 'A call' });
      say(`a stamp without a calendar: ${await press('lamp_call', 'lamp_call_lamp_visit_generate', call.recordId)}`);
    });
});
