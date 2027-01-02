// postgres-suite: postgres-478 (estimate 228 s)
/**
 * SELL-HOME-1, SCENARIOS-HIRE.md S31 with S29's figures: a pump is sold or
 * written off only while nothing has it and no booking waits. Every other case
 * is refused in words, whichever way it is asked, and its stock says 2 / 0 only
 * once the slip is made that the review names.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import pg from 'pg';

import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import { linkedStepRefusalMessage } from '../../apps/web/src/linked-step-review.js';
import {
  OperationsAgentSession,
  type PlanForApproval,
} from '../../packages/operations-agent/src/index.js';
import { storageOf } from '../../packages/postgres-provider/src/charge-so-far.js';
import { withModuleRuntimeRole } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import { RECORD_FACT_ANSWERS } from '../../packages/postgres-provider/src/record-facts.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  CHECK,
  HIRE,
  PUMP,
  REPAIR,
  refusal,
  stocked,
} from '../helpers/proof-hire-stock.js';
import { later } from '../helpers/proof-hire-price.js';
import {
  at,
  N,
  withProofWorld,
  words,
  type Json,
} from '../helpers/proof-world.js';
import { DEAL, RULES, SELL_STEPS } from '../helpers/sell-home-steps.js';

const WHY = /MODULE_TRANSITION_GUARD_REFUSED/u;
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };

test('only a free pump is sold or written off', { timeout: 900_000 }, (t) =>
  withProofWorld('sell-home', [...SELL_STEPS, ...RULES], async (w) => {
    const alder = await w.party('Alder');
    const birk = await w.party('Birk');
    const state = (pump: string) => w.state(PUMP, pump);
    const today = later(new Date().toISOString().slice(0, 10) + 'T09:00', 0);
    const day = (n: number, time = '09:00') =>
      later(today, n).slice(0, 11) + time;
    const iso = (civil: string) => new Date(at(civil)).toISOString();
    let sets = 0;
    /** Three pumps of their own, in stock for a week: 3 / 0. */
    const three = () =>
      stocked(w, { code: `-S${String((sets += 1))}`, since: iso(day(-6)) });
    type Yard = Awaited<ReturnType<typeof three>>;
    const outSince = async (y: Yard, pump: string, from = -3) => {
      await w.clock(day(-6, '10:00'));
      const one = await y.booked(alder, pump, day(from), day(3));
      await w.clock(Date.now());
      await one.out(iso(day(from)));
      return one;
    };
    const op = (action: string, type = PUMP) =>
      `${N}operation.${type}_action_${action}`;
    const asks = <T>(
      run: (
        gateway: typeof w.world.runtime.operationGateway,
        view: Parameters<Parameters<typeof w.world.runtime.entry.run>[1]>[0],
      ) => Promise<T>,
    ) =>
      w.world.runtime.entry.run(manager, (view) =>
        run(w.world.runtime.operationGateway, view),
      );
    /** What the review says before the yes: that it stops, or a note. */
    const stop = (action: string, id: string) =>
      asks((gateway, view) =>
        gateway.previewMoveStop(view, op(action), id, COMPANY),
      );
    const notes = async (action: string, id: string) =>
      (
        await asks((gateway, view) =>
          gateway.previewMoveWarnings(view, op(action), id, COMPANY),
        )
      ).join(' ');
    const opened = async (type: string, run: () => Promise<unknown>) => {
      const all = async () =>
        (await w.world.list(`${N}query.${type}_list`)).map((r) => r.recordId);
      const before = new Set(await all());
      await run();
      return (await all()).filter((id) => !before.has(id));
    };

    await t.test('with a customer: refused, 2 / 1 stays true', async () => {
      const y = await three();
      const one = await outSince(y, y.p1);
      for (const action of ['sell', 'scrap']) {
        const said = await refusal(w.move(PUMP, y.p1, action));
        assert.match(said, WHY);
        assert.match(
          said,
          /P-1-S1 is not free: Hires Hire from \S+, handed over, \d{4}-\d\d-\d\d 09:00 to \d{4}-\d\d-\d\d 09:00\. Return it, or finish or cancel that first\. Nothing was changed\./u,
        );
        // The same sentence stands on the review, before the yes.
        assert.ok(said.includes((await stop(action, y.p1))!));
        assert.equal(await state(y.p1), 'available');
      }
      // Lost with the customer: still not written off while the hire has it.
      await w.move(PUMP, y.p1, 'report_lost');
      assert.match(await refusal(w.move(PUMP, y.p1, 'write_off')), WHY);
      assert.equal(await state(y.p1), 'lost');
      assert.equal(await y.pieces(), '2/1');
      // Back at the depot it goes, and then its stock by the slip: 2 / 0.
      await w.move(PUMP, y.p1, 'found_again');
      await w.clock(Date.now());
      const [check] = await opened(CHECK, () => one.back());
      assert.equal(await y.pieces(), '3/0');
      await w.move(CHECK, check!, 'in_order');
      await w.move(PUMP, y.p1, 'scrap');
      assert.equal(await y.pieces(), '3/0');
      await y.writtenOff('1', y.depot);
      assert.equal(await y.pieces(), '2/0');
    });

    await t.test(
      'in a check, and in repair: each with its reason',
      async () => {
        const y = await three();
        const one = await outSince(y, y.p1);
        await w.clock(Date.now());
        const [check] = await opened(CHECK, () => one.back());
        assert.equal(await state(y.p1), 'in_check');
        assert.match(
          await refusal(w.move(PUMP, y.p1, 'sell_from_check')),
          /P-1-S2 is not free: Checks Hire from \S+ has it since \d{4}-\d\d-\d\d \d\d:\d\d\./u,
        );
        assert.match(
          await refusal(w.move(PUMP, y.p1, 'scrap_from_check')),
          WHY,
        );
        await w.move(CHECK, check!, 'in_order');
        const repair = await w.create(REPAIR, { name: 'Seal' }, { pump: y.p1 });
        await w.move(REPAIR, repair, 'take_the_pump_in');
        for (const action of ['sell_from_repair', 'scrap_from_repair'])
          assert.match(
            await refusal(w.move(PUMP, y.p1, action)),
            /P-1-S2 is not free: Repairs Seal has it since /u,
          );
        assert.equal(await state(y.p1), 'in_repair');
        // The repair's own button writes it off, and it still has it afterwards.
        await w.move(REPAIR, repair, 'give_up');
        assert.equal(await state(y.p1), 'written_off');
        // A check's own button lets go of what it throws away. Another record's
        // button does not take it out of that check.
        const next = await outSince(y, y.p3);
        await w.clock(Date.now());
        const [last] = await opened(CHECK, () => next.back());
        const deal = await w.create(DEAL, { name: 'Early' }, { pump: y.p3 });
        assert.match(
          await refusal(w.move(DEAL, deal, 'hand_it_over')),
          /refused at the review|MODULE_LINKED_STEP_REFUSED/u,
        );
        assert.equal(await state(y.p3), 'in_check');
        await w.move(CHECK, last!, 'throw_away');
        assert.equal(await state(y.p3), 'written_off');
        // Sent to repair by hand, nothing has it: the company offers the action.
        await w.move(PUMP, y.p2, 'send_to_repair');
        await w.move(PUMP, y.p2, 'sell_from_repair');
        assert.equal(await state(y.p2), 'sold');
      },
    );

    await t.test('every booking that waits is named with its day', async () => {
      const y = await three();
      const days = [2, 4, 6, 8, 10];
      const booked = [];
      for (const n of days)
        booked.push(
          await y.booked(n % 4 ? alder : birk, y.p1, day(n), day(n + 1)),
        );
      const said = await refusal(w.move(PUMP, y.p1, 'sell'));
      for (const n of days)
        assert.ok(
          said.includes(
            `confirmed, ${day(n).replace('T', ' ')} to ${day(n + 1).replace('T', ' ')}`,
          ),
          said,
        );
      // Begun and not handed over yet: it stands.
      await w.clock(day(2, '12:00'));
      for (const one of booked.slice(1)) await one.cancel();
      assert.match(await refusal(w.move(PUMP, y.p1, 'sell')), WHY);
      await booked[0]!.cancel();
      await w.clock(Date.now());
      await w.move(PUMP, y.p1, 'sell');
      assert.equal(await state(y.p1), 'sold');
    });

    await t.test(
      'the review names the slip, and undo names it too',
      async () => {
        const y = await three();
        const sale = await notes('sell', y.p1);
        assert.equal(
          sale,
          'P-1-S4 is also stock: 1 of Pump-S4 kept at DEPOT-S4 by its own record. “Sell” takes nothing out of stock. If no slip of any kind has taken this one out yet, make a slip of the sale. If one has, do not make a second.',
        );
        assert.match(
          await notes('scrap', y.p1),
          /If no slip of any kind has taken this one out yet, make a stock adjustment of -1\./u,
        );
        // The page of the action says it, before the button that confirms it.
        const review = await pressed(PUMP, y.p1, 'sell');
        assert.ok(review.includes(sale), review);
        assert.equal(await stop('sell', y.p1), null);
        await w.move(PUMP, y.p1, 'scrap');
        await y.writtenOff('1', y.depot);
        assert.equal(await y.pieces(), '2/0');
        // Undo: the action says which slip to reverse; both are then as before.
        assert.match(
          await notes('keep_it_after_all', y.p1),
          /“Keep it after all” changes no stock\. Only if the thing itself comes back with this, and a slip took it out, reverse that slip\./u,
        );
        await w.move(PUMP, y.p1, 'keep_it_after_all');
        assert.equal(await state(y.p1), 'available');
        // An action that has nothing to do with it says nothing.
        assert.equal(await notes('report_lost', y.p1), '');
      },
    );

    await t.test('another record’s button, and the assistant', async () => {
      const y = await three();
      const one = await outSince(y, y.p1);
      const deal = await w.create(DEAL, { name: 'Deal' }, { pump: y.p1 });
      // The page prints the sentence of the linked pump's own rule.
      const refused = await w.move(DEAL, deal, 'hand_it_over').then(
        () => null,
        (error: unknown) => linkedStepRefusalMessage(error),
      );
      assert.match(String(refused), /P-1-S5 is not free: Hires /u);
      assert.deepEqual(
        [await w.state(DEAL, deal), await state(y.p1)],
        ['open', 'available'],
      );
      const blocked = await planned(op('sell'), y.p1);
      assert.match(JSON.stringify(blocked), /P-1-S5 is not free: Hires /u);
      assert.equal(await state(y.p1), 'available');
      await w.clock(Date.now());
      const [check] = await opened(CHECK, () => one.back());
      await w.move(CHECK, check!, 'in_order');
      assert.match(
        JSON.stringify(await planned(op('sell'), y.p2)),
        /If no slip of any kind has taken this one out yet, make a slip of the sale\./u,
      );
      assert.equal(await state(y.p2), 'sold');
      await w.move(DEAL, deal, 'hand_it_over');
      assert.equal(await state(y.p1), 'sold');
    });

    await t.test(
      'what the pressing record has by a step is let go, its own booking never',
      async () => {
        const y = await three();
        const one = await outSince(y, y.p1);
        await w.clock(Date.now());
        const [check] = await opened(CHECK, () => one.back());
        assert.ok(check);
        const two = await outSince(y, y.p2);
        const { host, port, database } = w.pool.options;
        const reader = new pg.Pool({
          host,
          port,
          database,
          user: 'north_star_runtime',
        });
        reader.on('error', () => undefined);
        try {
          /** The sentence of the rule, for a step of this record. */
          const said = (recordId: string, type: string, holder: string) =>
            w.world.runtime.entry.run(manager, async (view) => {
              const storage = await storageOf(reader, view);
              return withTrustedRequestTransaction(
                reader,
                trustedContextForRequestRuntimeView(view),
                (client) =>
                  withModuleRuntimeRole(client, () =>
                    RECORD_FACT_ANSWERS.notBooked({
                      client,
                      storage: storage as never,
                      given: {
                        view,
                        releaseId: view.release.releaseId,
                        principalId: view.principalId,
                        entityId: `${N}entity.${PUMP}`,
                        recordId,
                        company: COMPANY,
                        subject: 'It',
                        pressing: {
                          entityId: `${N}entity.${type}`,
                          recordId: holder,
                        },
                      },
                      condition: {
                        kind: 'notBooked',
                        nobodyHas: true,
                        otherwise: 'refuse',
                      },
                      names: {
                        type: () => 'One',
                        title: () => Promise.resolve('named'),
                        told: () => Promise.resolve(() => ({ title: 'named' })),
                        isTheirs: () => Promise.resolve(true),
                        onlyTheirs: () => false,
                        state: () => '',
                        mayRead: () => true,
                      },
                    }),
                  ),
              );
            });
          assert.equal(await said(y.p1, CHECK, check), null);
          assert.match(
            String((await said(y.p1, HIRE, one.id))?.sentence),
            /One named has it since/u,
          );
          assert.match(
            String((await said(y.p2, HIRE, two.id))?.sentence),
            /One named, handed over/u,
          );
        } finally {
          await reader.end();
        }
      },
    );

    await t.test('a Hold and a sale at one moment: one of them', async () => {
      const y = await three();
      for (const pump of [y.p1, y.p2, y.p3]) {
        const hire = await y.hire(birk, day(20), day(21));
        await hire.move('agree');
        const said = await Promise.all([
          refusal(hire.hold(pump)),
          refusal(w.move(PUMP, pump, 'scrap')),
        ]);
        assert.equal(
          said.filter((x) => x === 'done').length,
          1,
          said.join('\n'),
        );
      }
    });

    await t.test('who may not read the hire is not told of it', async () => {
      const y = await three();
      await outSince(y, y.p1);
      const { rowCount } = await w.pool.query(
        'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL',
        [`${N}permission.${HIRE}_read`],
      );
      assert.ok(rowCount, 'the right to read hires has another name');
      const said = await refusal(w.move(PUMP, y.p1, 'sell'));
      assert.match(
        said,
        /P-1-S8 is not free: a record that is not shown to you has it or booked it\. Return it, or finish or cancel that first\. Nothing was changed\./u,
      );
      assert.doesNotMatch(said, /Hire from|\d{4}-\d\d-\d\d/u);
    });

    /** The review a person reads after pressing a button of the page. */
    async function pressed(type: string, id: string, action: string) {
      const url = w.urlOf(type, id);
      const html = await (await fetch(url, manager)).text();
      const form = html
        .split('<form')
        .find((one) => one.includes(`value="${op(action, type)}"`))!
        .split('</form>')[0]!;
      const answer = await fetch(url, {
        method: 'POST',
        headers: { ...manager.headers, origin: url.origin },
        body: new URLSearchParams(
          Object.fromEntries(
            [
              ...form.matchAll(
                /<(?:input|button)[^>]*name="([^"]+)"[^>]*value="([^"]*)"/gu,
              ),
            ].map(([, name, value]) => [name!, value!]),
          ),
        ),
      });
      return words(await answer.text());
    }
    /** What the assistant shows for its yes, its plan and what it did. */
    async function planned(operationId: string, target: string) {
      const shown: PlanForApproval[] = [];
      const assistant = new OperationsAgentSession({
        immediateEdits: firstPartyImmediateEdits(),
        runtime: w.world.runtime,
        personHeaders: manager.headers,
        companyId: COMPANY,
        approve: (one) => {
          shown.push(one);
          return Promise.resolve(true);
        },
      });
      await assistant.call('erp_query', {
        queryId: `${N}query.${PUMP}_get`,
        arguments: { recordId: target },
      });
      const plan = (
        await assistant.call('erp_plan', { intents: [{ operationId, target }] })
      ).content as Json;
      const done = plan.planId
        ? (
            await assistant.call('erp_execute', {
              planId: String(plan.planId),
              executionIdempotencyKey: 'once',
            })
          ).content
        : null;
      return { plan, shown, done };
    }
  }),
);
