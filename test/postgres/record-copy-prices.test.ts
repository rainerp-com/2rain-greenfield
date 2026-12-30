// postgres-suite: postgres-767 (estimate 120 s)
/**
 * COPY-RECORD-1 on a company's own orders priced from its price lists, whose
 * prices a person may only set with a right of its own: a copy never carries a price past that
 * right, a price that ends is told with its end, and a customer is chosen
 * where the form holds it in a text. Beside it a moment of a type made here,
 * and "Fill lines" that leaves out what a line needs.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { recordCopyOffers } from '../../packages/customization/src/change-kinds/declare-record-copy.js';
import type { StepAnswer } from '../../packages/postgres-provider/src/step-engines.js';
import { partOf, placedButton } from '../helpers/engine-press.js';
import { COMPANY, N, withTeaHouse } from '../helpers/record-copy-world.js';
import { composeSteps, type Step } from '../helpers/three-in-one-setup.js';

type Json = Record<string, unknown>;
const ORDER = 'custom_order_sheet';
const LINE = `${ORDER}_lines`;
const MAY_PRICE = `${LINE}_catalog_override`;
const EVENING = 'custom_tasting_evening';
const RACK = 'custom_rack';
const PLAN = 'custom_rack_plan';
const f = (of: string, name: string) => `${N}field.${of}_${name}`;
const rel = (of: string, name: string) => `${N}relation.${of}_${name}`;
const entity = (of: string) => `${N}entity.${of}`;
const J = (value: unknown) => JSON.stringify(value).slice(0, 3000);

const everything =
  (of: string, name: string, more: Json): Step['draft'] =>
  (authored) => ({
    kind: 'declareRecordCopy',
    entity: entity(of),
    name,
    along: recordCopyOffers(authored)
      .find((one) => one.entityId === entity(of) && !one.now)!
      .parts.map(({ value }) => value),
    ...more,
  });
const named = (label: string, fields: Json[] = []) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const slots = (of: string) => ({
  kind: 'addLineTable',
  entity: entity(of),
  label: 'Slots',
  fields: [
    { label: 'Colour', type: 'text', required: true },
    { label: 'Wide', type: 'decimal', scale: 2 },
  ],
});
const linkTo = (label: string) => ({
  kind: 'addLink',
  entity: entity(RACK),
  label,
  target: entity(PLAN),
  required: false,
});
/** "Fill lines" of a rack from its plan, without the colour that no slot can be
 * saved without. */
const fills = () => ({
  kind: 'declareLineFill',
  schemaVersion: 'v6',
  recordType: entity(RACK),
  lines: rel(`${RACK}_lines`, 'parent'),
  sourceLink: rel(RACK, 'plan'),
  sourceLines: rel(`${PLAN}_lines`, 'parent'),
  quantity: f(RACK, 'how_many'),
  map: ['line_number', 'wide'].map((name) => ({
    from: f(`${PLAN}_lines`, name),
    to: f(`${RACK}_lines`, name),
    scaled: false,
  })),
  states: [`${N}state.${RACK}_draft`],
});
const steps = composeSteps(
  (
    [
      {
        kind: 'addRecordType',
        label: 'Order sheet',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Notes', type: 'text' },
        ],
        pricedLines: { label: 'Lines', quantityLabel: 'Quantity' },
      },
      everything(ORDER, 'As it was', {
        starts: 'asTheyWere',
        asksLink: f(ORDER, 'customer'),
      }),
      everything(ORDER, 'Of today', { starts: 'asToday' }),
      named('Tasting evening'),
      {
        kind: 'addDateTimeField',
        schemaVersion: 'northstar.date-time-field/v1',
        target: { kind: 'tenantRecordType', recordTypeId: entity(EVENING) },
        fieldId: f(EVENING, 'opens_at'),
        label: 'Opens at',
        required: true,
        zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
      },
      {
        kind: 'addDateTimeField',
        schemaVersion: 'northstar.date-time-field/v1',
        target: { kind: 'tenantRecordType', recordTypeId: entity(EVENING) },
        fieldId: f(EVENING, 'called_at'),
        label: 'Called at',
        required: false,
        zoneSource: { kind: 'perRecordIana', version: 'v1' },
      },
      everything(EVENING, 'Again', { starts: 'asToday' }),
      named('Rack plan'),
      slots(PLAN),
      named('Rack', [{ label: 'How many', type: 'decimal', scale: 2 }]),
      slots(RACK),
      linkTo('Plan'),
      {
        kind: 'declareLifecycle',
        entity: entity(RACK),
        initial: 'Draft',
        states: [{ label: 'Draft' }, { label: 'Up' }],
        transitions: [{ label: 'Put up', from: 'Draft', to: 'Up' }],
      },
      // As a company could set it up before: it stands, and has to say why.
      fills(),
    ] as (Json | Step['draft'])[]
  ).map((step, at) => ({
    name: `step ${String(at + 1)}`,
    draft: typeof step === 'function' ? step : () => step,
  })),
);

test(
  'a copy keeps to the rights of its prices, and says when one ends',
  { timeout: 600_000 },
  async (t) => {
    await withTeaHouse(
      'record-copy-prices',
      async (w) => {
        const { as, world } = w;
        // Nobody holds the right of a price that is typed until it is given.
        const seller = await as('manager', (view) => Promise.resolve(view));
        await w.pool.query(
          `WITH r AS (INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key)
             VALUES($1,$2,gen_random_uuid(),'may-price') RETURNING role_id),
           g AS (INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
             SELECT $1,$2,role_id,$4,$5 FROM r)
           INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
             SELECT $1,$2,gen_random_uuid(),$3,role_id,NULL FROM r`,
          [
            seller.tenantId,
            seller.environmentId,
            seller.principalId,
            `${N}permission.${MAY_PRICE}`,
            entity(LINE),
          ],
        );
        const put = async (
          of: string,
          values: Json,
          relations: Record<string, string> = {},
          shared = false,
        ) => {
          const recordId = randomUUID();
          const made = await world.invoke(`${of}_create`, {
            recordId,
            ...(!shared && { legalEntityId: COMPANY }),
            values: Object.fromEntries(
              Object.entries(values).map(([name, value]) => [
                f(of, name),
                value as string,
              ]),
            ),
            relations: Object.fromEntries(
              Object.entries(relations).map(([name, id]) => [
                rel(of, name),
                id,
              ]),
            ),
          });
          assert.equal(made.outcome, 'succeeded');
          return recordId;
        };
        const press = (
          of: string,
          recordId: string,
          action = 'copyRecord',
        ) => ({
          surfaceId: `${N}surface.${of}_detail`,
          actionId: placedButton(action as never, of, 'detail'),
          company: COMPANY,
          recordId,
          rowId: null,
        });
        const look = async (
          of: string,
          recordId: string,
          answers: Record<string, string>,
          actor: 'manager' | 'buyer' = 'manager',
          action = 'copyRecord',
        ) => {
          const requestKey = randomUUID();
          const at = press(of, recordId, action);
          const seen = (await as(actor, (view) =>
            w.app.runtime.stepButtons.read(
              view,
              at,
              { answers, search: {} },
              false,
              undefined,
              requestKey,
            ),
          ))!;
          return {
            seen,
            yes: () =>
              as(actor, (view) =>
                w.app.runtime.stepButtons.confirm(view, at, answers, {
                  digest: (seen as { digest: string }).digest,
                  // As the page sends it back.
                  proof: (seen as { proof?: string | null }).proof ?? null,
                  requestKey,
                  carry: null,
                }),
              ),
          };
        };
        const review = (seen: StepAnswer) => {
          assert.ok(seen.kind === 'review', J(seen));
          return seen;
        };
        const table = (seen: StepAnswer, title: string) => {
          const part = review(seen).parts.find(
            (one) => one.kind === 'table' && one.title === title,
          );
          return part?.kind === 'table' ? part.rows : null;
        };
        const pricesOf = async (order: string) =>
          (
            await world.list(`${N}query.${LINE}_list`, {
              parentScope: { recordId: order, relationId: rel(LINE, 'parent') },
            })
          )
            .map(({ values }) => [
              Number(values[f(LINE, 'line_number')]),
              Number(values[f(LINE, 'unit_price')]).toFixed(2),
            ])
            .sort((a, b) => Number(a[0]) - Number(b[0]));

        const party = async (name: string) => {
          const id = await put(
            'party',
            {
              number: `P-${randomUUID().slice(0, 8)}`,
              name,
            },
            {},
            true,
          );
          await put(
            'party_role',
            {
              kind: `${N}option.customer`,
              status: `${N}option.active`,
            },
            { party: id },
            true,
          );
          return id;
        };
        const [first, other] = [
          await party('Quay Tearoom'),
          await party('Hill Cafe'),
        ];
        const item = (name: string, price: string) =>
          put(
            'item',
            {
              sku: `I-${randomUUID().slice(0, 8)}`,
              name,
              base_unit: 'EA',
              price_cad: price,
            },
            {},
            true,
          );
        const [pot, cup] = [await item('Pot', '20'), await item('Cup', '4')];
        const list = await put(
          'price_list',
          {
            code: 'WINTER',
            name: 'Winter deal',
            currency: 'CAD',
            priority: '10',
            status: `${N}option.price_list_status_active`,
          },
          {},
          true,
        );
        const entry = await put(
          'price_list_entry',
          {
            item_id: pot,
            minimum_quantity: '1',
            unit_price: '15',
            valid_to: '2099-12-31',
          },
          { price_list: list },
          true,
        );
        await put(
          'price_list_assignment',
          { party_id: first },
          { price_list: list },
          true,
        );
        const order = await put(ORDER, {
          name: 'For the tearoom',
          customer: first,
          pricing_date: new Date().toISOString().slice(0, 10),
          currency: 'CAD',
          notes: 'Deliver at the back',
        });
        const line = (number: string, item_id: string, unit_price: string) =>
          put(
            LINE,
            {
              line_number: number,
              item: item_id,
              quantity: '2',
              unit_price,
            },
            { parent: order },
          );
        await line('1', pot, '15');
        await line('2', cup, '5');
        await line('3', cup, '4');
        assert.deepEqual(await pricesOf(order), [
          [1, '15.00'],
          [2, '5.00'],
          [3, '4.00'],
        ]);
        const copies = await as('manager', (view) =>
          w.app.runtime.stepButtons.read(view, press(ORDER, order), null),
        );
        assert.ok(copies?.kind === 'ask', J(copies));
        const [which] = copies.asks;
        const copyOf = (label: string) =>
          which!.type === 'choice'
            ? which!.choices!.find((one) => one.label === label)!.id
            : assert.fail();

        await t.test(
          'the customer is chosen by name, and where a price came from is told with its end',
          async () => {
            const asked = await as('manager', (view) =>
              w.app.runtime.stepButtons.read(
                view,
                press(ORDER, order),
                {
                  answers: { copy: copyOf('As it was') },
                  search: { to: 'Hill' },
                },
                true,
              ),
            );
            assert.ok(asked?.kind === 'ask', J(asked));
            const to = asked.asks.find(({ id }) => id === 'to');
            assert.ok(to?.type === 'record');
            assert.deepEqual(
              to.choices?.map(({ id }) => id),
              [other],
            );
            const { seen, yes } = await look(ORDER, order, {
              copy: copyOf('As it was'),
              to: other,
            });
            // The price of line 1 is left to the setup, so its old list is no
            // longer where it comes from.
            const from = table(seen, 'Where these prices came from')!;
            assert.match(String(from[0]![0]), / 2$/u);
            assert.equal(from[0]![2], 'typed by hand');
            assert.doesNotMatch(J(from), /Winter deal/u);
            // Only what was typed on line 2 differs from the setup’s own.
            assert.deepEqual(
              table(
                seen,
                'What stays, though your setup says something else today',
              )!.map((row) => row.slice(2)),
              [['5', '4']],
            );
            // 15 is below what the company lets anybody ask of this one, so it
            // is no price of theirs, and no yes makes it one.
            assert.match(
              partOf(review(seen), 'follows').sentences.join('\n'),
              /You may not set [^.]* 1\) to what it was, so your setup’s own is taken/u,
            );
            const done = await yes();
            assert.ok(done?.kind === 'done', J(done));
            assert.deepEqual(await pricesOf(done.made![0]!.recordId), [
              [1, '20.00'],
              [2, '5.00'],
              [3, '4.00'],
            ]);
          },
        );

        await t.test(
          'who may not set a price gets the setup’s own, line by line, and is told',
          async () => {
            await w.roles({ company: null });
            const count = await w.rows(ORDER);
            const { seen, yes } = await look(
              ORDER,
              order,
              { copy: copyOf('As it was') },
              'buyer',
            );
            // The price of the list is the setup’s own for this customer still.
            const from = table(seen, 'Where these prices came from')!;
            assert.match(
              String(from[0]![2]),
              /^price list “.*Winter deal.*”, until 2099-12-31$/u,
            );
            assert.ok(
              !from.some((row) => / 2$/u.test(String(row[0]))),
              J(from),
            );
            assert.match(
              partOf(review(seen), 'follows').sentences.join('\n'),
              /You may not set [^.]* 2\) to what it was, so your setup’s own is taken/u,
            );
            const done = await yes();
            assert.ok(done?.kind === 'done', J(done));
            assert.equal(await w.rows(ORDER), count + 1);
            assert.deepEqual(await pricesOf(done.made![0]!.recordId), [
              [1, '15.00'],
              [2, '4.00'],
              [3, '4.00'],
            ]);
            const { values } = await world.read(ORDER, done.made![0]!.recordId);
            assert.equal(values[f(ORDER, 'customer')], first);
            assert.equal(values[f(ORDER, 'notes')], 'Deliver at the back');
          },
        );

        await t.test(
          'a customer they may not open is said, and nothing is made',
          async () => {
            await w.roles({
              company: null,
              without: ['party_read'],
            });
            const count = await w.rows(ORDER);
            const { seen } = await look(
              ORDER,
              order,
              { copy: copyOf('As it was') },
              'buyer',
            );
            assert.ok(seen.kind === 'refused', J(seen));
            assert.equal(seen.reason, 'doubts');
            assert.match(J(seen.parts), /no such Customer that you may open/u);
            assert.doesNotMatch(J(seen), /Quay Tearoom/u);
            assert.equal(await w.rows(ORDER), count);
          },
        );

        await t.test('a price that is over is asked anew', async () => {
          // The list ended; the price on line 1 was agreed under it.
          const kettle = await item('Kettle', '20');
          const dearer = await put(
            'price_list_entry',
            {
              item_id: kettle,
              minimum_quantity: '1',
              unit_price: '25',
              valid_to: '2099-12-31',
            },
            { price_list: list },
            true,
          );
          const kettles = await put(ORDER, {
            name: 'For the tearoom',
            customer: first,
            pricing_date: new Date().toISOString().slice(0, 10),
            currency: 'CAD',
          });
          await put(
            LINE,
            {
              line_number: '1',
              item: kettle,
              quantity: '2',
              unit_price: '25',
            },
            { parent: kettles },
          );
          for (const one of [entry, dearer]) {
            const at = await w.pool.query<{ revision: string }>(
              `SELECT max(revision) AS revision
                 FROM platform.trust_business_change_documents
                WHERE record_id = $1`,
              [one],
            );
            const ended = await world.invoke('price_list_entry_update', {
              recordId: one,
              expectedRevision: Number(at.rows[0]!.revision),
              patch: { [f('price_list_entry', 'valid_to')]: '2020-01-31' },
            });
            assert.equal(ended.outcome, 'succeeded');
          }
          // 25 may still be asked, and stays: its list is told with its end.
          const kept = await look(ORDER, kettles, {
            copy: copyOf('As it was'),
          });
          assert.match(
            String(table(kept.seen, 'Where these prices came from')![0]![2]),
            /until 2020-01-31$/u,
          );
          // No page shows a person the marks the server keeps of a price.
          assert.doesNotMatch(
            J(review(kept.seen).parts),
            /Price source|T00:00:00/u,
          );
          const { seen, yes } = await look(ORDER, order, {
            copy: copyOf('Of today'),
          });
          assert.deepEqual(
            table(seen, 'What is different today')!.map((row) => row.slice(2)),
            [
              ['15', '20'],
              ['5', '4'],
            ],
          );
          const done = await yes();
          assert.ok(done?.kind === 'done', J(done));
          assert.deepEqual(await pricesOf(done.made![0]!.recordId), [
            [1, '20.00'],
            [2, '4.00'],
            [3, '4.00'],
          ]);
        });

        await t.test(
          'a moment goes along whole, where one is needed',
          async () => {
            const evening = await put(EVENING, {
              name: 'Oolong',
              opens_at: {
                schemaVersion: 'northstar.date-time-value/v1',
                civil: '2026-12-10T19:30',
              },
            });
            const { seen, yes } = await look(EVENING, evening, {});
            review(seen);
            const done = await yes();
            assert.ok(done?.kind === 'done', J(done));
            const at = async (id: string) =>
              (await world.read(EVENING, id)).values[f(EVENING, 'opens_at')];
            assert.deepEqual(
              await at(done.made![0]!.recordId),
              await at(evening),
            );
          },
        );

        await t.test('one time on two clocks is two moments', async () => {
          const at = (zone: string) => ({
            schemaVersion: 'northstar.date-time-value/v1',
            civil: '2026-12-10T15:00',
            zone,
          });
          const ask = (zone: string, key: string) => ({
            entityId: entity(EVENING),
            company: COMPANY,
            key,
            channel: 'UI' as const,
            values: {
              [f(EVENING, 'name')]: 'A call',
              [f(EVENING, 'opens_at')]: '2026-12-10T19:30',
              [f(EVENING, 'called_at')]: at(zone),
            },
            lines: [],
          });
          const { recordWithLines } = w.app.runtime;
          const key = randomUUID();
          const found = await as('manager', async (view) => {
            const first = ask('America/Toronto', key);
            const seen = await recordWithLines.look(view, first);
            assert.ok(seen.status === 'ready', J(seen));
            const made = await recordWithLines.make(view, first, seen.seen);
            assert.equal(made.status, 'made', J(made));
            return recordWithLines.look(view, ask('America/Vancouver', key));
          });
          assert.ok(found.status === 'there', J(found));
          assert.deepEqual(
            found.other?.differs.map(({ column, given, ours }) => [
              column,
              given,
              ours,
            ]),
            [
              [
                'Called at',
                '2026-12-10 15:00 (America/Vancouver)',
                '2026-12-10 15:00 (America/Toronto)',
              ],
            ],
          );
        });

        await t.test(
          'a fill that leaves out what a line needs says so on the page',
          async () => {
            const plan = await put(PLAN, { name: 'Wall plan' });
            await put(
              `${PLAN}_lines`,
              { line_number: '1', colour: 'Green', wide: '2' },
              { parent: plan },
            );
            const rack = await put(
              RACK,
              { name: 'Wall', how_many: '1' },
              { plan },
            );
            const { seen } = await look(RACK, rack, {}, 'manager', 'fillLines');
            const answer =
              seen.kind === 'ask'
                ? (
                    await look(
                      RACK,
                      rack,
                      {
                        from:
                          seen.asks[0]!.type === 'choice'
                            ? seen.asks[0]!.choices![0]!.id
                            : '',
                      },
                      'manager',
                      'fillLines',
                    )
                  ).seen
                : seen;
            assert.ok(answer.kind === 'refused', J(answer));
            assert.match(
              answer.sentence,
              /A line cannot be saved without “Colour”.*Nothing was added/u,
            );
          },
        );
      },
      steps,
    );
  },
);
