// postgres-suite: postgres-221 (estimate 415 s)
/**
 * LOOKUP-KEEP-1 on PostgreSQL (design read D1, review B3): what was agreed is
 * not filled in. A priced call, and a part of an agreed job, are edited only
 * with an approval, a closed job not at all, and a visit stays as it is while
 * its enquiry is accepted. Their prices are empty and their customer has one.
 * What the approver approves is what is written.
 *
 * Jobs, calls, visits and parts are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { rolesOf } from '../helpers/item-cost-people.js';
import { withProofWorld, words } from '../helpers/proof-world.js';
import {
  CALLS,
  DOOR_STEPS,
  ENQUIRIES,
  entity,
  field,
  HOURLY,
  hourlyRule,
  JOBS,
  LABOUR,
  MATERIALS,
  OWN_PRICE,
  PARTS,
  relation,
  SELLING,
  sellingRule,
  STARTING_SETUP,
} from '../helpers/starting-values-fixture.js';
import { startingWorld } from '../helpers/starting-values-world.js';

const N = 'northstar.app:';
const step = (name: string, ...patches: unknown[]) => ({
  name,
  draft: () =>
    patches.length === 1 ? patches[0] : { kind: 'changeSet', patches },
});
const STAGES = step('Stages of a job', {
  kind: 'declareLifecycle',
  entity: entity(JOBS),
  initial: 'Open',
  states: [
    { label: 'Open' },
    { label: 'Agreed', role: 'inProgress' },
    { label: 'Closed', role: 'success', locked: true },
  ],
  transitions: [
    { label: 'Agree', from: 'Open', to: 'Agreed' },
    { label: 'Close', from: 'Open', to: 'Closed' },
  ],
});
const APPROVALS = step(
  'Edits of a priced call and of an agreed part need approval',
  ...[
    [CALLS, 'Priced'],
    [PARTS, 'Agreed'],
  ].map(([one, stage]) => ({
    kind: 'requireApproval',
    entity: entity(one!),
    changes: true,
    whileIn: [stage],
    requesterMayDecide: true,
  })),
);
const cad = (label: string) => ({
  label,
  type: 'money',
  currency: { kind: 'fixed', code: 'CAD' },
});
const CALL_LABOUR = [
  step(
    'Hours of a call',
    ...[{ label: 'Hours', type: 'decimal', scale: 2 }, cad('Labour')].map(
      (one) => ({ kind: 'addField', entity: entity(CALLS), field: one }),
    ),
  ),
  step(
    'What a call comes to',
    JSON.parse(JSON.stringify(LABOUR).replaceAll(JOBS, CALLS)),
  ),
];
/** What is agreed of an enquiry: kept while the enquiry is accepted. */
const VISITS = 'custom_visits';
const VISIT_STEPS = [
  step(
    'Visits',
    {
      kind: 'addRecordType',
      label: 'Visits',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }, cad('Price')],
    },
    ...(['party', ENQUIRIES] as const).map((to) => ({
      kind: 'addLink',
      entity: entity(VISITS),
      target: entity(to),
      label: to === 'party' ? 'Customer' : 'Enquiry',
      required: false,
    })),
    {
      kind: 'declareLifecycle',
      entity: entity(VISITS),
      initial: 'Open',
      states: [
        { label: 'Open' },
        { label: 'Fixed', role: 'inProgress' },
        { label: 'Repriced', role: 'success' },
      ],
      transitions: [
        { label: 'Fix', from: 'Open', to: 'Fixed' },
        { label: 'Reprice', from: 'Fixed', to: 'Repriced' },
      ],
    },
    {
      kind: 'requireApproval',
      entity: entity(VISITS),
      action: 'Reprice',
      argumentFields: [field(`${VISITS}_price`)],
      requesterMayDecide: true,
    },
  ),
  step('A fixed visit stays as it is', {
    kind: 'declareKeptWhile',
    entity: entity(VISITS),
    link: relation(`${VISITS}_enquiry`),
    linkedStates: [`${N}state.${ENQUIRIES}_accepted`],
    states: [`${N}state.${VISITS}_fixed`],
    actions: [],
  }),
];
const VISIT_RULE = step('A visit starts at the price of its customer', {
  kind: 'declareStartingValue',
  entity: entity(VISITS),
  fieldId: field(`${VISITS}_price`),
  from: `${relation(`${VISITS}_customer`)} ${OWN_PRICE}`,
});
const CALL_RULE = DOOR_STEPS.find((s) => /starts at the price/u.test(s.name))!;

test('what was agreed is not filled in', { timeout: 900_000 }, (t) =>
  withProofWorld(
    'starting-agreed',
    [
      ...STARTING_SETUP,
      DOOR_STEPS[0]!,
      ...CALL_LABOUR,
      STAGES,
      APPROVALS,
      ...VISIT_STEPS,
    ],
    async (w) => {
      const s = startingWorld(w);
      const customer = await s.customer('Agreed', '85.00');
      const material = await s.material('20.00');
      await s.band('60');
      const made = async (stage?: 'agree' | 'close') => {
        const job = await s.job({ hours: '3' }, customer);
        const part = await s.part(job, material);
        if (stage) await w.move(JOBS, job, stage);
        return { job, part };
      };
      const [open, agreed, closed] = [
        await made(),
        await made('agree'),
        await made('close'),
      ];
      const enquiry = await w.create(ENQUIRIES, { name: 'Pump' }, { customer });
      const visits = {
        kept: await w.create(VISITS, { name: 'Kept' }, { customer, enquiry }),
        free: await w.create(VISITS, { name: 'Free' }, { customer }),
      };
      for (const visit of Object.values(visits))
        await w.move(VISITS, visit, 'fix');
      const call = await w.create(
        CALLS,
        { name: 'Pump', hours: '3' },
        { customer },
      );
      await w.move(CALLS, call, 'set_price', {
        [field(`${CALLS}_hourly_price`)]: null,
      });
      await w.move(ENQUIRIES, enquiry, 'accept');

      await w.ship([step('The rules', hourlyRule, sellingRule)]);
      await w.ship([CALL_RULE, VISIT_RULE]);

      const number = (value: unknown) =>
        value === null || value === undefined ? null : Number(value);
      const amounts = async ({ job, part }: typeof open) => {
        const [j, p] = [
          await w.world.read(JOBS, job),
          await w.world.read(PARTS, part),
        ];
        return [
          number(j.values[HOURLY]),
          number(j.values[field(`${JOBS}_labour`)]),
          number(p.values[SELLING]),
          number(p.values[field(`${PARTS}_amount`)]),
        ];
      };
      const as = <T>(actor: string, body: (view: never) => Promise<T>) =>
        w.app.runtime.entry.run(
          { headers: { cookie: `northstar-demo-actor=${actor}` } },
          body as never,
        ) as Promise<T>;
      const manager = <T>(body: (view: never) => Promise<T>) =>
        as('manager', body);
      const approvals = w.app.runtime.recordApprovals;
      const propose = async (
        type: string,
        id: string,
        patch: Record<string, ImmutableJsonValue>,
      ) => {
        const input = { ...(await w.onRecord(type, id)), patch };
        return manager((view) =>
          approvals.submit(
            view,
            `${N}operation.${type}_update`,
            input as never,
            COMPANY,
          ),
        );
      };
      const decide = (
        approvalId: string,
        actor: string,
        decision: 'APPROVED' | 'DECLINED',
      ) =>
        as(actor, (view) =>
          approvals.decide(view, approvalId, decision, 'As we said'),
        );
      const approve = (approvalId: string, actor = 'manager') =>
        decide(approvalId, actor, 'APPROVED');
      const approved = async (...change: Parameters<typeof propose>) =>
        assert.equal(await approve(await propose(...change)), 'decided');

      await t.test('an open job and its part are filled in', async () => {
        await w.edit(JOBS, open.job, { note: 'Called back' });
        await w.edit(PARTS, open.part, { task: 'Fit it' });
        assert.deepEqual(await amounts(open), [85, 255, 32, 32]);
      });

      await t.test(
        'an approved change writes what was approved and nothing else',
        async () => {
          const priced = async () => {
            const { values } = await w.world.read(CALLS, call);
            return [
              values[field(`${CALLS}_name`)],
              number(values[field(`${CALLS}_hourly_price`)]),
              number(values[field(`${CALLS}_labour`)]),
              values[field(`${CALLS}_hourly_price_comes_from`)] ?? null,
            ];
          };
          assert.match(
            await w.tried(`${CALLS}_update`, {
              ...(await w.onRecord(CALLS, call)),
              patch: { [field(`${CALLS}_name`)]: 'Called back' },
            }),
            /APPROVAL/u,
          );
          await approved(CALLS, call, {
            [field(`${CALLS}_name`)]: 'Called back',
          });
          assert.deepEqual(await priced(), ['Called back', null, null, null]);
          await approved(PARTS, agreed.part, {
            [field(`${PARTS}_task`)]: 'Fit it',
          });
          assert.equal(
            (await w.world.read(PARTS, agreed.part)).values[
              field(`${PARTS}_task`)
            ],
            'Fit it',
          );
          assert.deepEqual(await amounts(agreed), [null, null, null, null]);
          // An amount the approver reads and approves is written, as typed.
          await approved(CALLS, call, {
            [field(`${CALLS}_hourly_price`)]: '80',
          });
          assert.deepEqual((await priced()).slice(1, 3), [80, 240]);
        },
      );

      await t.test(
        'nobody approves that a price goes which they may not see',
        async () => {
          const at = await as('buyer', async (view) => {
            const { tenantId, environmentId, principalId } = view as never as {
              tenantId: string;
              environmentId: string;
              principalId: string;
            };
            return { tenantId, environmentId, principalId };
          });
          const give = await rolesOf(w.pool, at, at.principalId);
          await give({ company: null, without: ['price_list_read'] });
          const price = async (id = call) =>
            number(
              (await w.world.read(CALLS, id)).values[
                field(`${CALLS}_hourly_price`)
              ],
            );
          const asked = await propose(CALLS, call, {
            [field(`${CALLS}_hourly_price`)]: null,
            [field(`${CALLS}_name`)]: 'Without a price',
          });
          // Nor does the request tell a price that is proposed.
          const PRICE = field(`${CALLS}_hourly_price`);
          const cards = async (actor: string) =>
            words(
              await (
                await fetch(`${w.app.baseUrl}/?recordApprovals`, {
                  headers: { cookie: `northstar-demo-actor=${actor}` },
                })
              ).text(),
            );
          const other = await w.create(CALLS, { name: 'Other' }, { customer });
          await w.move(CALLS, other, 'set_price', { [PRICE]: '61' });
          const shown = await propose(CALLS, other, {
            [PRICE]: '63',
            [field(`${CALLS}_name`)]: 'Dearer',
          });
          assert.match(await cards('manager'), /Hourly price 63\b/u);
          const clerks = await cards('buyer');
          assert.match(clerks, /Name Dearer/u);
          assert.match(clerks, /Hourly price not shown to you/u);
          assert.doesNotMatch(clerks, /\b63\b/u);
          const history = await as('buyer', (view) =>
            approvals.history(view, {
              entityId: entity(CALLS),
              recordId: other,
              companyId: COMPANY,
            }),
          );
          const card = history.find((one) => one.approvalId === shown)!;
          assert.deepEqual(card.withheldFieldIds, [PRICE]);
          assert.doesNotMatch(JSON.stringify(card), /"63(?:\.0+)?"/u);

          // Approving what is not shown defeats the approval: 80.00 stays,
          // the request waits, and the clerk is offered Decline alone.
          const formOf = async (actor: string, approvalId: string) => {
            const html = await (
              await fetch(`${w.app.baseUrl}/?recordApprovals`, {
                headers: { cookie: `northstar-demo-actor=${actor}` },
              })
            ).text();
            const form = html
              .split('<form')
              .find((one) => one.includes(approvalId))!;
            return form.split('</form>')[0]!;
          };
          const clerksForm = await formOf('buyer', shown);
          assert.doesNotMatch(clerksForm, /value="APPROVED"/u);
          assert.match(clerksForm, /value="DECLINED"/u);
          assert.match(clerksForm, /Somebody who may see that value approves/u);
          assert.match(await formOf('manager', shown), /value="APPROVED"/u);
          assert.equal(await approve(shown, 'buyer'), 'valueHidden');
          assert.equal(await price(other), 61);
          assert.equal(await decide(shown, 'buyer', 'DECLINED'), 'decided');
          assert.equal(await price(other), 61);
          const dearer = await propose(CALLS, other, { [PRICE]: '8' });
          assert.equal(await approve(dearer, 'buyer'), 'valueHidden');
          assert.equal(await approve(dearer), 'decided');
          assert.equal(await price(other), 8);
          // An action that asks for the price is a request like it.
          const VISIT = field(`${VISITS}_price`);
          const reprice = await manager(async (view) =>
            approvals.submit(
              view,
              `${N}operation.${VISITS}_action_reprice`,
              {
                ...(await w.onRecord(VISITS, visits.free)),
                arguments: { [VISIT]: '8' },
              } as never,
              COMPANY,
            ),
          );
          assert.equal(await approve(reprice, 'buyer'), 'valueHidden');
          assert.equal(await approve(reprice), 'decided');

          assert.equal(await approve(asked, 'buyer'), 'valueHidden');
          assert.equal(await price(), 80);
          // It still waits, and somebody who sees the price decides it.
          assert.equal(await approve(asked), 'decided');
          assert.equal(await price(), null);
        },
      );

      await t.test('a job in a locked stage is not touched', async () => {
        for (const [type, id, label] of [
          [JOBS, closed.job, 'note'],
          [PARTS, closed.part, 'task'],
        ] as const)
          await assert.rejects(w.edit(type, id, { [label]: 'Late' }));
        assert.deepEqual(await amounts(closed), [null, null, null, null]);
      });

      await t.test('nor what is kept as it was agreed', async () => {
        await assert.rejects(w.edit(VISITS, visits.kept, { name: 'Changed' }));
        assert.deepEqual(await s.shown(VISITS, visits.kept, 'price'), [
          null,
          null,
          null,
        ]);
        await w.edit(VISITS, visits.free, { name: 'Changed' });
        assert.deepEqual(await s.shown(VISITS, visits.free, 'price'), [
          '85.00',
          '85.00',
          'Hourly price of Customer',
        ]);
      });

      await t.test(
        'the rule is off: where a value came from is told to who may read that',
        async () => {
          await w.ship([
            step('No rule', {
              kind: 'declareStartingValue',
              entity: entity(PARTS),
              fieldId: SELLING,
              remove: 'yes',
            }),
          ]);
          const at = await as('buyer', async (view) => {
            const { tenantId, environmentId, principalId } = view as never as {
              tenantId: string;
              environmentId: string;
              principalId: string;
            };
            return { tenantId, environmentId, principalId };
          });
          const give = await rolesOf(w.pool, at, at.principalId);
          const reads = async () => {
            const { records } = await as('buyer', (view) =>
              w.app.runtime.queryGateway.invoke(view, {
                schemaVersion: 'northstar.semantic-query-request/v1',
                queryId: `${N}query.${PARTS}_get`,
                arguments: {
                  recordId: open.part,
                  [`${N}parameter.${PARTS}_get_legal_entity_scope`]: COMPANY,
                },
              } as never),
            );
            const { values, withheldFieldIds = [] } = records[0]!;
            return [
              number(values[SELLING]),
              values[`${SELLING}_comes_from`] ?? null,
              withheldFieldIds.includes(`${SELLING}_comes_from`),
              withheldFieldIds.includes(`${SELLING}_looked_up`),
            ];
          };
          await give({ company: null });
          assert.deepEqual(await reads(), [
            32,
            'Cost of Material 20.00 plus 60 %',
            false,
            false,
          ]);
          await give({ company: null, without: [`${MATERIALS}_read`] });
          assert.deepEqual(await reads(), [32, null, true, true]);
        },
      );
    },
  ),
);
