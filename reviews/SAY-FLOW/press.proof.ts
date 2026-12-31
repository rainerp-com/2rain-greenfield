/** READ-SAY-FLOW: the four designs, pressed at the gateway on PostgreSQL 16. Every
 * press is written down; a name after `ONLY=` runs one of them. */
import assert from 'node:assert/strict';
import test, { describe } from 'node:test';

import { checkConfig } from '../packages/canonical-model/src/config-check.js';
import { CALENDAR } from '../packages/canonical-model/src/config-contract.js';
import { COMPANY } from '../test/agent/agent-world.js';
import { hireRelease, type Row } from '../test/helpers/company-rule-fixture.js';
import { designOf, operation } from '../test/helpers/config-made-up.js';
import { presses } from '../test/helpers/config-press.js';
import { pressWay, sayWay } from '../test/helpers/config-ways.js';
import { ConfigDriver, withConfigWorld, type ConfigWorld } from '../test/helpers/config-world.js';
import { R1, R2, R3, R4, R5, W1, W2, W3, W4, W6 } from './designs.js';

const only = process.env.ONLY;
interface Desk {
  world: ConfigWorld; driver: ConfigDriver; does: ReturnType<typeof presses>;
  say: (what: string, said: string, is: RegExp) => void;
  by: (role: string, type: string, op: string, id: string, more?: object) => Promise<string>;
  move: (role: string | null, type: string, op: string, id: string, answers: Record<string, string>) => Promise<string>;
}
const at = (name: string, patches: () => readonly unknown[], work: (d: Desk) => Promise<void>) =>
  (!only || only === name) &&
  test(name, { timeout: 500_000 }, async (t) => {
    const design: Row = designOf(patches());
    const no: string[] = [];
    await withConfigWorld(`rsf-${name.toLowerCase()}`, design, hireRelease(design), async (world) => {
      const report = checkConfig(design, { companies: [{ name: 'north', setUp: [CALENDAR.id] }] });
      const driver = new ConfigDriver(world, design, report, true);
      const who = (role: string | null) => world.people.get(role ? `somebody with the role “${role}”` : 'the owner')!;
      const names = (patches() as Row[]).filter((p) => p.kind === 'addRecordType').map((p) => `entity.custom_${String(p.label).toLowerCase().replaceAll(' ', '_')}`);
      const ways = [...report.ways].flatMap(([id, all]) => (names.some((n) => JSON.stringify([id, all]).includes(n)) ? all : [])).filter((w) => !w.some(({ act }) => /Move/.test(act.label)));
      let went = 0;
      for (const way of ways) {
        const said = await pressWay(world, driver, way);
        if (said) { t.diagnostic(`WAY FAILS ${sayWay(way)}: ${said}`); no.push(sayWay(way)); } else went += 1;
      }
      t.diagnostic(`${String(went)} of ${String(ways.length)} ways went`);
      const local = (type: string) => `custom_${type}`;
      await work({
        world, driver, does: presses(world, driver),
        say: (what, said, is) => { t.diagnostic(`${what}: ${said}`); if (!is.test(said)) no.push(`${what}: ${said}`); },
        by: async (role, type, op, id, more = {}) => driver.invoke(who(role), operation(op), { recordId: id, expectedRevision: (await world.world.read(local(type), id)).revision, ...more }, false),
        move: async (role, type, op, id, answers) => {
          const { revision } = await world.world.read(local(type), id);
          const shown = await who(role)((view) => world.runtime.operationGateway.previewTaskStep(view, operation(op), { recordId: id, expectedRevision: revision, company: COMPANY, answers })).catch((e: unknown) => `${String((e as { code?: string }).code)}: ${String((e as Error).message)}`);
          if (typeof shown === 'string') return `on reading: ${shown}`;
          if (shown?.kind !== 'preview') return `on reading: ${String(shown?.message)}`;
          return driver.invoke(who(role), operation(op), { recordId: id, expectedRevision: revision, arguments: answers, ...shown.carries }, false);
        },
      });
    });
    assert.deepEqual(no, []);
  });
const OK = /^succeeded$/;
const ID = 'crate_move_crate_lines_generate';
const crates = (label: string, values: Row, wrong: boolean) => async ({ does, say, move, world }: Desk) => {
  const helper = [...world.people.keys()].some((one) => one.includes('Helper'));
  const crate = async (n: number) => {
    const one = await does.make('crate', values as never);
    assert.equal(one.said, 'succeeded', one.said);
    const all: string[] = [];
    for (let i = 1; i <= n; i += 1) {
      const line = await does.make('crate_lines', { line_number: String(i), title: 'A book' }, { parent: one.recordId });
      assert.equal(line.said, 'succeeded', line.said);
      all.push(line.recordId);
    }
    return { id: one.recordId, all };
  };
  const [a, b] = [await crate(4), await crate(0)];
  say(`${label}, into another crate, the owner`, await move(null, 'crate', ID, a.id, { lines: a.all[0]!, into: b.id }), OK);
  if (helper) say(`${label}, into another crate, the helper`, await move('Helper', 'crate', ID, a.id, { lines: a.all[1]!, into: b.id }), OK);
  if (helper) say(`${label}, into a new crate, the helper`, await move('Helper', 'crate', ID, a.id, { lines: a.all[2]!, into: 'new', name: 'New crate' }), /press|right|MISSING|refus|may not/i);
  say(`${label}, into a new crate, the owner`, await move(null, 'crate', ID, a.id, { lines: a.all[2]!, into: 'new', name: 'New crate' }), wrong ? /VALIDATION/ : OK);
};
void describe('READ-SAY-FLOW', { concurrency: 3 }, () => {
  at('R1', () => R1, async () => {});
  at('R2', () => R2(), async ({ does, say }) => {
    const full = await does.make('cake_order', { weight: '2', words: 'Hurrah' });
    say('both boxes', await does.press('cake_order', 'cake_order_cake_job_generate', full.recordId), OK);
    const half = await does.make('cake_order', { weight: '2' });
    say('one box empty', await does.press('cake_order', 'cake_order_cake_job_generate', half.recordId), /INVALID/);
  });
  at('W1', () => W1(), crates('no shelf taken over', { shelf: 'North' }, false));
  at('W1copied', () => W1(true, true), crates('the shelf is taken over', { shelf: 'North' }, false));
  at('W3', () => W3, crates('a check asks for the shelf', { shelf: 'North' }, true));
  at('W4', () => W4, async ({ does, say, move, by }) => {
    const a = (await does.make('crate')).recordId, b = (await does.make('crate')).recordId;
    const line = (await does.make('crate_lines', { line_number: '1', title: 'A book' }, { parent: a })).recordId;
    say('the helper, whose role the edit of a book is taken from', await move('Helper', 'crate', ID, a, { lines: line, into: b }), /not press/);
    say('the helper edits a book by hand', await by('Helper', 'crate_lines', 'crate_lines_update', line, { patch: { 'northstar.app:field.custom_crate_lines_title': 'Another' } }), /./);
    say('the owner', await move(null, 'crate', ID, a, { lines: line, into: b }), OK);
  });
  at('R4', () => R4(), async ({ does, say }) => {
    const job = (await does.make('frame_job', { picture: 'Sea' })).recordId;
    say('a hand without a name', (await does.make('frame_job_lines', { line_number: '1' }, { parent: job })).said, /VALIDATION/);
    await does.make('frame_job_lines', { line_number: '1', who: 'Lou' }, { parent: job });
    say('Plan it', await does.press('frame_job', 'frame_job_frame_plan_generate', job), OK);
  });
  for (const condition of [true, false])
    at(condition ? 'R5' : 'R5loose', () => R5(condition), async ({ does, say }) => {
      const kind = (await does.make('wood_kind')).recordId;
      const full = (await does.make('bench_job', { many: '2' }, { makes: kind })).recordId;
      await does.press('bench_job', 'bench_job_action_begin', full);
      say('all said, Finish it', await does.press('bench_job', 'bench_job_bench_slip_generate', full), OK);
      const bare = (await does.make('bench_job')).recordId;
      await does.press('bench_job', 'bench_job_action_begin', bare);
      say('nothing said, Finish it', await does.press('bench_job', 'bench_job_bench_slip_generate', bare), condition ? /is there only while/ : /leaves something empty/);
    });
  at('R3', () => R3, async ({ does, say }) => {
    const round = (await does.make('glass_round')).recordId;
    say('a stop without a street', (await does.make('glass_round_lines', { line_number: '1' }, { parent: round })).said, /VALIDATION/);
    say('a stop with one', (await does.make('glass_round_lines', { line_number: '1', street: 'Oak' }, { parent: round })).said, OK);
    say('Hand out', await does.press('glass_round', 'glass_round_glass_task_generate', round), OK);
  });
  at('W2', () => W2(), async ({ does, say, by }) => {
    const tool = await does.make('tool', { most_days: '9' });
    const ask = async () => (await does.make('tool_request', { days: '3' }, { tool: tool.recordId })).recordId;
    const go = 'tool_request_tool_loan_generate';
    say('Lend it, the desk that may not read tools', await by('Desk', 'tool_request', go, await ask()), /REFUSED|READ|INVALID/i);
    say('Lend it, the owner', await does.press('tool_request', go, await ask()), OK);
    const list = await does.make('shed_list');
    say('a line that is short', (await does.make('shed_list_lines', { line_number: '1', thing: 'Rope', needed: '3', there: '1' }, { parent: list.recordId })).said, /./);
    await does.make('shed_list_lines', { line_number: '2', thing: 'Tar', needed: '1', there: '1' }, { parent: list.recordId });
    say('Ask for it', await does.press('shed_list', 'shed_list_shed_wish_generate', list.recordId), /is short/);
  });
  at('W6', () => W6, async ({ does, say }) => {
    const list = (await does.make('shed_list')).recordId;
    say('needs five of five', (await does.make('shed_list_lines', { line_number: '1', thing: 'Rope', needed: '5', there: '5' }, { parent: list })).said, OK);
    say('needs six', (await does.make('shed_list_lines', { line_number: '2', thing: 'Tar', needed: '6', there: '5' }, { parent: list })).said, /VALIDATION/);
    say('Ask for it', await does.press('shed_list', 'shed_list_shed_wish_generate', list), /is short/);
  });
  at('W2sees', () => W2(true, false), async ({ does, say, by }) => {
    const tool = await does.make('tool', { most_days: '9' });
    const one = await does.make('tool_request', { days: '3' }, { tool: tool.recordId });
    say('Lend it, a desk that may read tools', await by('Desk', 'tool_request', 'tool_request_tool_loan_generate', one.recordId), OK);
  });
});
