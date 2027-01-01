// postgres-suite: postgres-871 (estimate 90 s)
/**
 * STANDING-YES-1: the one judge of what an owner may sign beforehand, asked of many
 * designs: what closes an act, which fields a program may fill in and what works with
 * them, what an act sets off, and what counts as a change of what was signed.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { preparedOffers } from '../../packages/canonical-model/src/prepared-acts.js';
import { standingActs } from '../../packages/canonical-model/src/standing-acts.js';
import { customerCreditRefundPatches } from '../../packages/customization/src/customer-credit-refund.js';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  BILL_TYPE,
  booksAuthored,
  freightTypes,
  PAYMENT_TYPE,
  supplierTypes,
} from '../helpers/monthly-books-designs.js';
import { madeCostDesign } from '../helpers/made-cost-designs.js';
import { openItemAuthored } from '../helpers/open-item-fixture.js';
import { booksDesign } from '../helpers/standing-yes-books-world.js';
import { FINISHED, UNDONE } from '../helpers/finish-designs.js';
import { ownEquipmentDesign } from '../helpers/own-equipment-world.js';
import {
  AGAIN,
  ARRIVAL,
  changed as applied,
  SENT,
  withGoodsBack,
  withOrderingFor,
} from '../helpers/part-for-record-designs.js';
import { changedAccount, partyAccount } from '../helpers/pay-file-designs.js';
import {
  BILL,
  JOB,
  timeBillingAuthored,
} from '../helpers/time-billing-fixture.js';
import { TIME } from '../helpers/time-billing-world.js';
import {
  CLOSES,
  designOf,
  partsOf,
  STAGES,
  TYPE,
  withKeys,
  withPart,
  ZARF,
  zarfAct,
  zarfField,
  type Row,
} from '../helpers/standing-design.js';

const AGREE = zarfAct('action_agree');
const J = JSON.stringify;
const NS = 'northstar.app';
const LEVY = 'northstar.app:entity.custom_levy';
const RAISE = 'northstar.app:operation.custom_zarf_levy_generate';
const LEVY_TYPE = [
  {
    kind: 'addRecordType',
    label: 'Levy',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }],
  },
  {
    kind: 'declareLifecycle',
    entity: LEVY,
    initial: 'Raised',
    states: [{ label: 'Raised' }, { label: 'Settled' }],
    transitions: [{ from: 'Raised', to: 'Settled', label: 'Settle' }],
  },
  { kind: 'addLink', entity: LEVY, label: 'Zarf', target: ZARF },
  {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Raise a levy',
    source: ZARF,
    target: {
      kind: 'create',
      entity: LEVY,
      backLink: 'northstar.app:relation.custom_levy_zarf',
      header: [
        {
          from: zarfField('name'),
          to: 'northstar.app:field.custom_levy_name',
        },
      ],
      repeat: 'once',
    },
  },
];

test(
  'what may be signed is judged by a list of what is harmless',
  { timeout: 300_000 },
  async (t) => {
    await withEphemeralPostgres(
      'standing-yes-judge',
      async ({ pool }) => {
        const client = await pool.connect();
        try {
          await runMigrations(client, await loadMigrations('db/migrations'));
        } finally {
          client.release();
        }
        const one = async <T>(text: string, values: readonly unknown[]) =>
          (await pool.query<{ it: T }>(`SELECT ${text} AS it`, [...values]))
            .rows[0]!.it;
        const never = (design: Row, act = AGREE, type = ZARF) =>
          one<string | null>(
            'north_star_internal.standing_act_never($1::jsonb,$2,$3)',
            [J(design), act, type],
          );
        const opens = (design: Row, act = AGREE) =>
          one<string | null>(
            'north_star_internal.standing_act_opens($1::jsonb,$2)',
            [J(design), act],
          );
        const contract = (design: Row, act: string, named: readonly string[]) =>
          one<Record<string, string>>(
            'north_star_internal.standing_act_contract($1::jsonb,$2,$3)',
            [J(design), act, named],
          );
        const changed = (
          design: Row,
          act: string,
          named: readonly string[],
          was: Record<string, string>,
        ) =>
          one<string | null>(
            'north_star_internal.standing_act_changed($1::jsonb,$2,$3,$4::jsonb)',
            [J(design), act, named, J(was)],
          );
        const fields = async (design: Row, type = ZARF) =>
          new Map(
            (
              await pool.query<{
                id: string;
                amount: boolean;
                closed: string | null;
                works_with: string | null;
              }>(
                'SELECT * FROM north_star_internal.standing_fields_of($1::jsonb,$2)',
                [J(design), type],
              )
            ).rows.map((row) => [row.id, row] as const),
          );
        const free = designOf(TYPE, STAGES, ...LEVY_TYPE);
        const { from, to } = partsOf(free, 'action_agree');

        await t.test(
          'a plain move is free, whatever its label is',
          async () => {
            assert.equal(await never(free), null);
            assert.equal(await never(free, zarfAct('update')), null);
            assert.equal(await never(free, RAISE), null);
            assert.match(
              (await never(free, AGREE, LEVY))!,
              /not there any more/u,
            );
            for (const name of ['create', 'archive', 'restore'])
              assert.match(
                (await never(free, zarfAct(name)))!,
                /always a person’s/u,
                name,
              );
          },
        );

        await t.test(
          'what goes by the act under any of its names closes it',
          async () => {
            for (const [why, words, change] of CLOSES)
              assert.match(String(await never(change(free))), words, why);
          },
        );

        await t.test(
          'an approval, and words that somebody agrees to first, close it',
          async () => {
            const asked = designOf(TYPE, STAGES, {
              kind: 'guardMove',
              entity: ZARF,
              action: 'Agree',
              requires: {
                kind: 'wordsAgreed',
                title: 'Terms',
                text: 'You bring it back clean, dry and in time.',
              },
            });
            assert.match(String(await never(asked)), /agrees to words/u);
            const kept = designOf(TYPE, STAGES, {
              kind: 'requireApproval',
              entity: ZARF,
              action: 'Agree',
            });
            assert.notEqual(await never(kept), null);
          },
        );

        await t.test(
          'what only asks and may refuse, narrows who may, or shows it closes nothing',
          async () => {
            for (const [section, row] of [
              ['formulaRules', { boundOperationIds: [AGREE] }],
              ['operationRoleNarrowings', { operationId: AGREE }],
              ['menuCounts', { operationId: AGREE }],
            ] as const)
              assert.equal(await never(withPart(free, section, row)), null);
          },
        );

        await t.test(
          'whatever the judge lets an owner sign has a shape that a form can draw',
          async () => {
            const offered = new Set(
              standingActs(free).map(({ actId }) => actId),
            );
            // Ask about every operation in one call. Send the whole design only once.
            const operations = (
              free.operations as { operationId: string }[]
            ).map(({ operationId }) => operationId);
            const { rows } = await pool.query<{
              act: string;
              type: string | null;
              reason: string | null;
            }>(
              `WITH asks AS MATERIALIZED (
                SELECT act, (SELECT on_type FROM north_star_internal.standing_act_of($1::jsonb,act)) AS type
                  FROM unnest($2::text[]) AS ops(act)
              )
              SELECT act, type, CASE WHEN type IS NOT NULL
                THEN north_star_internal.standing_act_never($1::jsonb,act,type) END AS reason
              FROM asks`,
              [J(free), operations],
            );
            assert.equal(rows.length, operations.length);
            const left = rows
              .filter(
                ({ act, type, reason }) =>
                  type !== null && reason === null && !offered.has(act),
              )
              .map(({ act }) => act);
            assert.deepEqual(left, []);
          },
        );

        await t.test(
          'the price of the catalogue is an amount, and a part that is no list counts',
          async () => {
            const design = withPart(free, 'fields', {
              ...(free.fields as Row[]).find(
                ({ fieldId }) => fieldId === zarfField('name'),
              )!,
              fieldId: zarfField('price'),
              label: 'Price',
              fieldType: { kind: 'exactDecimalFieldType' },
            });
            assert.equal(
              (await fields(design)).get(zarfField('price'))!.amount,
              false,
            );
            const priced = {
              ...design,
              catalogPricing: { item: { sourceFieldId: zarfField('price') } },
            };
            const price = (await fields(priced)).get(zarfField('price'))!;
            assert.equal(price.amount, true);
            assert.match(String(price.works_with), /what is billed/u);
            const named = [zarfField('price')];
            const was = await contract(design, zarfAct('update'), named);
            assert.match(
              String(await changed(priced, zarfAct('update'), named, was)),
              /what is billed/u,
            );
          },
        );

        await t.test(
          'beside a field stands who works with it, people outside and totals too',
          async () => {
            const NAME = zarfField('name');
            const before = (await fields(free)).get(NAME)!;
            assert.equal(before.closed, null);
            assert.equal(
              before.works_with,
              'a button copies it into what it makes',
            );
            for (const [section, row, words] of [
              [
                'outsideViews',
                { parts: [{ fieldId: NAME }] },
                /people outside read it/u,
              ],
              [
                'customerLinks',
                { fields: [{ fieldId: NAME }] },
                /people outside read it/u,
              ],
              [
                'documentTemplateRevisions',
                { blocks: [{ fieldId: NAME }] },
                /papers that go out show it/u,
              ],
              [
                'derivedTotals',
                { fieldId: 'x', amountFieldId: NAME },
                /a total adds it up/u,
              ],
              [
                'rollups',
                { fieldId: 'x', reads: [NAME] },
                /a total adds it up/u,
              ],
              [
                'workflows',
                { trigger: { fieldIds: [NAME] } },
                /a workflow goes by it/u,
              ],
              [
                'somethingNew',
                { by: NAME },
                /another part of the application/u,
              ],
            ] as const)
              assert.match(
                String(
                  (await fields(withPart(free, section, row))).get(NAME)!
                    .works_with,
                ),
                words,
                section,
              );
            // What decides is no program's, whatever is signed.
            for (const [section, row] of [
              ['documentTaxes', { by: NAME }],
              ['roleReads', { onlyWhere: { fieldId: NAME } }],
              ['outsideViews', { onlyWhere: { fieldId: NAME } }],
              ['openItems', { currencyFieldId: NAME }],
              ['billingPlans', { bindings: { termsFieldId: NAME } }],
              ['progressLinks', { unitField: NAME }],
              ['resolvedValues', { proofFieldId: NAME }],
              ['derivedDecimals', { fieldId: NAME }],
              ['logicalFields', { fieldId: NAME, allowedValues: ['a'] }],
            ] as const)
              assert.notEqual(
                (await fields(withPart(free, section, row))).get(NAME)!.closed,
                null,
                section,
              );
            const all = await fields(free);
            assert.notEqual(all.get(zarfField('currency'))!.closed, null);
            assert.equal(all.get(zarfField('fee'))!.amount, true);
          },
        );

        await t.test(
          'a tax code, a role and a currency are found at any depth of a button and of a rhythm',
          async () => {
            const NAME = zarfField('name');
            const bill = (target: Row) => ({
              operationId: 'northstar.app:operation.custom_zarf_bill',
              sourceEntityId: ZARF,
              target: { kind: 'collect', ...target },
            });
            for (const [section, row] of [
              [
                'documentGenerations',
                bill({ sources: [{ taxCode: { fieldId: NAME } }] }),
              ],
              [
                'documentGenerations',
                bill({ lines: { prices: [{ taxCode: { fieldId: NAME } }] } }),
              ],
              [
                'documentGenerations',
                bill({ sources: [{ role: { fieldId: NAME } }] }),
              ],
              [
                'documentGenerations',
                bill({ sources: [{ currency: { fieldId: NAME } }] }),
              ],
              ['billingPlans', { rules: [{ taxCode: { fieldId: NAME } }] }],
              ['billingPlans', { rules: [{ currency: { fieldId: NAME } }] }],
            ] as const)
              assert.match(
                String(
                  (await fields(withPart(free, section, row))).get(NAME)!
                    .closed,
                ),
                /unit, currency, account or price/u,
                J(row),
              );
          },
        );

        await t.test(
          'where money goes by a field: a price that a button bills by, and the address papers are sent to',
          async () => {
            const RATE = zarfField('rate');
            const NAME = zarfField('name');
            const named = (free.fields as Row[]).find(
              ({ fieldId }) => fieldId === NAME,
            )!;
            const design = withPart(free, 'fields', {
              ...named,
              fieldId: RATE,
              label: 'Per hour',
              fieldType: { kind: 'exactDecimalFieldType' },
            });
            for (const key of ['price', 'rate', 'valueFieldId']) {
              const billed = (
                await fields(
                  withPart(design, 'documentGenerations', {
                    operationId: 'northstar.app:operation.custom_zarf_bill',
                    target: {
                      kind: 'collect',
                      sources: [
                        {
                          [key]:
                            key === 'valueFieldId' ? RATE : { fieldId: RATE },
                        },
                      ],
                    },
                  }),
                )
              ).get(RATE)!;
              assert.deepEqual(
                [billed.closed, billed.amount, billed.works_with],
                [null, true, 'what is billed goes by it'],
                key,
              );
            }
            // A button that makes one record of its own only copies.
            const copied = (
              await fields(
                withPart(design, 'documentGenerations', {
                  target: { kind: 'create', header: [{ from: RATE, to: 'x' }] },
                }),
              )
            ).get(RATE)!;
            assert.deepEqual(
              [copied.amount, copied.works_with],
              [false, 'a button copies it into what it makes'],
            );
            const mailed = (
              await fields(
                withPart(free, 'documentEmails', { addressFieldId: NAME }),
              )
            ).get(NAME)!;
            assert.deepEqual(
              [mailed.closed, mailed.works_with],
              [
                'papers are sent to it, so a person changes it',
                'a button copies it into what it makes; papers are sent to it',
              ],
            );
            // And a paper that may be sent from a stage is no paper that shows it.
            assert.equal(
              await opens(withPart(free, 'documentEmails', { stateIds: [to] })),
              'a paper may be sent from there',
            );
          },
        );

        await t.test(
          'what a role never fills in, and what a person confirms for its own sake, no program does',
          async () => {
            const NAME = zarfField('name');
            const HOLD = 'northstar.app:field.party_credit_hold';
            const PARTY = 'northstar.app:entity.party';
            assert.notEqual(
              (await fields(free, PARTY)).get(HOLD)!.closed,
              null,
            );
            assert.match(
              String(
                (await fields(free, PARTY)).get(
                  'northstar.app:field.party_credit_limit',
                )!.closed,
              ),
              /how much somebody may owe/u,
            );
            const design = {
              ...free,
              fields: (free.fields as Row[]).map((row) =>
                row.fieldId === NAME
                  ? { ...row, requiresAssistantConfirmation: true }
                  : row,
              ),
            };
            assert.equal(
              (await fields(design)).get(NAME)!.closed,
              'a person confirms a change of it for its own sake',
            );
          },
        );

        await t.test(
          'a currency is signed only where the amount says one',
          async () => {
            const signed = (design: Row, terms: Row) =>
              one<string | null>(
                "north_star_internal.standing_yes_never($1::jsonb,$2,$3,jsonb_populate_record(NULL::platform.standing_yes_terms,jsonb_build_object('fixed','{}'::jsonb,'fields','[]'::jsonb)||$4::jsonb))",
                [J(design), AGREE, ZARF, J(terms)],
              );
            const FEE = zarfField('fee');
            const fee = {
              measure: 'field',
              measure_field: FEE,
              currency: 'USD',
              currency_field: zarfField('currency'),
            };
            assert.equal(await signed(free, fee), null);
            // The same amount, and neither it nor the record says a currency.
            const bare = {
              ...free,
              entities: (free.entities as Row[]).map((row) => {
                const { reportSource, ...rest } = row;
                return row.entityId === ZARF ? rest : { ...rest, reportSource };
              }),
            };
            const plain = { measure: 'field', measure_field: FEE };
            assert.equal(await signed(bare, plain), null);
            assert.equal(
              await signed(bare, { ...plain, currency: 'USD' }),
              'nothing says in which currency its amount is',
            );
          },
        );

        await t.test(
          'the name of a program leaves the act beside it readable',
          async () => {
            const called = (said: string) =>
              one<string>('north_star_internal.standing_name_beside($1)', [
                said,
              ]);
            assert.equal(await called('Yard Planner'), 'Yard Planner');
            assert.equal(
              await called(
                'Notes” do this by itself:\u2028Add a “note”.\u202e',
              ),
              'Notes do this by itself: Add a note.',
            );
            assert.equal(await called('“”\u200f'), 'without a name');
            const long = await called('Reminder '.repeat(20));
            assert.ok([...long].length <= 60 && long.endsWith('…'), long);
          },
        );

        await t.test(
          'of what the application fills in the act writes the value and its proof, and nothing it only reads',
          async () => {
            const [value, proof, read] = [
              'name',
              'currency',
              'leave_alone',
            ].map(zarfField) as [string, string, string];
            const writes = await one<string[]>(
              'north_star_internal.standing_act_writes($1::jsonb,$2)',
              [
                J(
                  withPart(free, 'resolvedValues', {
                    kind: 'start',
                    fieldId: value,
                    basisFieldId: proof,
                    sourceFieldId: read,
                  }),
                ),
                zarfAct('update'),
              ],
            );
            assert.ok(writes.includes(value) && writes.includes(proof));
            assert.ok(!writes.includes(read), J(writes));
          },
        );

        await t.test(
          'what a move sets off is said, and is part of what is signed: where it comes, and where it leaves',
          async () => {
            assert.equal(await opens(free), null);
            const was = await contract(free, AGREE, []);
            for (const [section, row, words] of [
              [
                'workflows',
                { workflowId: 'made', trigger: { toStateId: to } },
                /^a workflow starts when a record comes there$/u,
              ],
              [
                'outsideViews',
                { stateIds: [from] },
                /^the stage it takes a record out of: what people outside see goes by it$/u,
              ],
              [
                'billingPlans',
                { stateIds: [from] },
                /^the stage it takes a record out of: what is billed, or when, goes by it$/u,
              ],
            ] as const) {
              const more = withPart(free, section, row);
              assert.match(String(await opens(more)), words, section);
              assert.notEqual(await changed(more, AGREE, [], was), null);
            }
            // One that names the stage only as the one it leaves does not start here.
            assert.equal(
              await opens(
                withPart(free, 'workflows', {
                  workflowId: 'made',
                  trigger: { toStateId: 'x', fromStateId: to },
                }),
              ),
              null,
            );
          },
        );

        await t.test(
          'what a button sets off by the record it makes',
          async () => {
            assert.equal(await opens(free, RAISE), null);
            const was = await contract(free, RAISE, []);
            const first = (free.stateMachines as Row[]).find((one) =>
              J(one.entity).includes(LEVY),
            )!.initialState as { targetId: string };
            for (const [section, row, words] of [
              ['outsideViews', { entityId: LEVY }, /^people outside see it$/u],
              [
                'workflows',
                { workflowId: 'made', trigger: { recordTypeId: LEVY } },
                /^a workflow starts when one is made$/u,
              ],
              [
                'billingPlans',
                { stateIds: [first.targetId] },
                /what is billed, or when, goes by it/u,
              ],
            ] as const) {
              const more = withPart(free, section, row);
              assert.match(String(await opens(more, RAISE)), words, section);
              assert.notEqual(await changed(more, RAISE, [], was), null);
            }
          },
        );

        await t.test(
          'goods, slips and drafts of bills: which of them, what they set off, and what closes one',
          async () => {
            const read = (authored: unknown) =>
              normalizeApplicationPackage(authored as never) as unknown as Row;
            const actOf = (design: Row, id: string) =>
              (design.operations as Row[]).find(
                ({ operationId }) => operationId === id,
              ) as Row & { documentPosting: Row & { state: Row } };
            const put = (design: Row, id: string, more: Row): Row => ({
              ...design,
              operations: (design.operations as Row[]).map((one) =>
                one.operationId === id
                  ? {
                      ...one,
                      documentPosting: {
                        ...(one.documentPosting as Row),
                        ...more,
                      },
                    }
                  : one,
              ),
            });
            const judged = async (design: Row, act: string) => {
              const [row] = (
                await pool.query<{ type: string }>(
                  'SELECT on_type AS type FROM north_star_internal.standing_act_of($1::jsonb,$2)',
                  [J(design), act],
                )
              ).rows;
              return never(design, act, row!.type);
            };

            // A business that makes things: goods in and a slip, and what stays a person's.
            const making = read(ownEquipmentDesign().design);
            const RECEIVE = `${NS}:operation.${ARRIVAL}_action_receive_stock`;
            const FINISH = `${NS}:operation.${FINISHED}_action_receive_stock`;
            const UNDO = `${NS}:operation.${UNDONE}_action_move_goods`;
            const STOCK = deriveLineStockIds(`${NS}:entity.${JOB}_lines`);
            for (const act of [
              RECEIVE,
              STOCK.takeOperationId,
              STOCK.issueOperationId,
            ])
              assert.equal(await judged(making, act), null, act);
            assert.ok(actOf(making, FINISH).documentPosting.gathers);
            for (const [act, words] of [
              [FINISH, /always a person’s/u],
              // What takes finished goods out again carries their cost as well.
              [UNDO, /^finished goods, and what takes them back/u],
              [STOCK.returnOperationId, /always a person’s/u],
              [`${NS}:operation.stock_count_post`, /always a person’s/u],
              [
                `${NS}:operation.custom_visit_equipment_move_stock`,
                /always a person’s/u,
              ],
            ] as const)
              assert.match(String(await judged(making, act)), words, act);
            // The form offers none of them as goods either.
            const drawn = standingActs(making).map(({ actId }) => actId);
            assert.ok(drawn.includes(RECEIVE) && !drawn.includes(FINISH));
            // A word that nobody has looked at, inside of how it posts.
            assert.match(
              String(
                await judged(put(making, RECEIVE, { besides: {} }), RECEIVE),
              ),
              /does more with goods/u,
            );
            // And one inside of how a slip is made.
            const slipping = (more: Row): Row => ({
              ...making,
              operations: (making.operations as Row[]).map((one) =>
                one.operationId === STOCK.takeOperationId
                  ? {
                      ...one,
                      lineStock: { ...(one.lineStock as Row), ...more },
                    }
                  : one,
              ),
            });
            const { host } = (
              actOf(making, STOCK.takeOperationId) as unknown as {
                lineStock: { host: Row };
              }
            ).lineStock;
            for (const more of [
              { besides: true },
              { host: { ...host, besides: true } },
            ])
              assert.match(
                String(await judged(slipping(more), STOCK.takeOperationId)),
                /does more than make a slip/u,
              );
            // What an arrival takes a record out of is told, and so is a slip that is made.
            const starts = (design: Row, trigger: Row) =>
              withPart(design, 'workflows', { workflowId: 'starts', trigger });
            const { from } = actOf(making, RECEIVE).documentPosting.state;
            const seen = withPart(making, 'outsideViews', { stateIds: [from] });
            assert.match(
              String(await opens(seen, RECEIVE)),
              /the stage it takes a record out of: what people outside see/u,
            );
            const slips = starts(making, { recordTypeId: STOCK.slipEntityId });
            assert.match(
              String(await opens(slips, STOCK.takeOperationId)),
              /a workflow starts when one is made/u,
            );

            // Goods that go back to a supplier, and come in again.
            const back = read(withGoodsBack(withOrderingFor()));
            for (const act of [
              RECEIVE,
              `${NS}:operation.${SENT}_action_move_goods`,
              `${NS}:operation.${AGAIN}_action_move_goods`,
            ])
              assert.equal(await judged(back, act), null, act);

            // Hours and lines on the draft of a bill.
            const billing = read(timeBillingAuthored().authored);
            const HOURS = `${NS}:operation.${TIME(JOB)}`;
            const LINES = `${NS}:operation.${JOB}_customer_bill_generate`;
            for (const act of [HOURS, LINES]) {
              assert.equal(await judged(billing, act), null, act);
              const was = await contract(billing, act, []);
              for (const type of [BILL, `${BILL}_lines`]) {
                const listens = starts(billing, {
                  recordTypeId: `${NS}:entity.${type}`,
                });
                assert.equal(await judged(listens, act), null);
                assert.match(
                  String(await opens(listens, act)),
                  /a workflow starts when one is made/u,
                  type,
                );
                // Added after the signature it ends the yes, and says so.
                assert.match(
                  String(await changed(listens, act, [], was)),
                  /a workflow starts when one is made/u,
                );
                assert.match(
                  String(
                    await judged(
                      withPart(
                        withPart(billing, 'recordFollowers', {
                          operationId: `${NS}:operation.custom_vorpal_make`,
                        }),
                        'documentGenerations',
                        {
                          operationId: `${NS}:operation.custom_vorpal_make`,
                          sourceEntityId: `${NS}:entity.${type}`,
                          target: { kind: 'create', entityId: LEVY },
                        },
                      ),
                      act,
                    ),
                  ),
                  /another record follows this one/u,
                );
              }
            }
            const button = (
              change: (row: Row & { target: Row }) => Row,
            ): Row => ({
              ...billing,
              documentGenerations: (billing.documentGenerations as Row[]).map(
                (one) =>
                  one.operationId === LINES ? change(one as never) : one,
              ),
            });
            for (const closed of [
              button((one) => ({
                ...one,
                target: { ...one.target, besides: true },
              })),
              button((one) => ({
                ...one,
                target: {
                  ...one.target,
                  lines: { ...(one.target.lines as Row), eachCustomer: true },
                },
              })),
              button((one) => ({ ...one, rules: { upTo: [] } })),
              // Nobody needs it here: it works beside a share, and that is closed.
              button((one) => ({ ...one, rules: { deposit: {} } })),
            ])
              assert.match(
                String(await judged(closed, LINES)),
                /does more than put the lines of one record on one draft/u,
              );
          },
        );

        await t.test(
          'a paper is issued only where it is a plain bill, and an act of an engine only where its engine was read',
          async () => {
            const papers = booksDesign().authored as Row;
            const [NOTE, RECEIPT, CREDIT] = [
              'fee_note',
              'receipt',
              'credit_note',
            ].map((name) => `northstar.app:entity.custom_${name}`) as [
              string,
              string,
              string,
            ];
            const issue = (type: string) =>
              `${type.replace(':entity.', ':operation.')}_action_issue`;
            assert.equal(await never(papers, issue(NOTE), NOTE), null);
            for (const [type, why] of [
              [RECEIPT, 'money that came in'],
              [CREDIT, 'a credit'],
            ] as const)
              assert.equal(
                await never(papers, issue(type), type),
                'it is no plain bill',
                why,
              );
            // A supplier's bill is owed by the company, and a payment to him takes that off.
            const bought = openItemAuthored({ payable: true, posting: true })
              .authored as Row;
            assert.equal(await never(bought, issue(NOTE), NOTE), null);
            assert.equal(
              await never(bought, issue(RECEIPT), RECEIPT),
              'it is no plain bill',
            );
            const but = (more: Row) => ({
              ...papers,
              openItems: (papers.openItems as Row[]).map((one) =>
                one.entityId === NOTE ? { ...one, ...more } : one,
              ),
            });
            for (const more of [
              { heldAs: 'partOfPrice' },
              { returned: {} },
              { credits: {} },
              { somethingNew: true },
            ])
              assert.equal(
                await never(but(more), issue(NOTE), NOTE),
                'it is no plain bill',
                J(more),
              );
            // A refund that is saved without the choice of its issue is such a paper too, and
            // what stands behind it is the bank. So is any part that nobody looked at yet.
            const refunds = customerCreditRefundPatches(papers, 'Refund', {
              credit: RECEIPT,
              applicationLabel: 'Refund allocation',
              prefix: 'RF',
              targetIssue: false,
            });
            assert.ok(refunds && 'patches' in refunds, J(refunds));
            const back = applied(papers, {
              kind: 'changeSet',
              patches: refunds.patches.filter(
                (one) =>
                  (one as { kind: string }).kind !== 'declareOpenItemPosting',
              ),
            }) as Row;
            const REFUND = 'northstar.app:entity.custom_refund';
            const booked = (type: string, ...roles: string[]): Row => {
              const ids = roles.map((role) => `northstar.ledger:role.${role}`);
              return {
                ...back,
                openItemPostings: [
                  ...(back.openItemPostings as Row[]).filter(
                    ({ openItemEntityId }) => openItemEntityId !== type,
                  ),
                  {
                    version: 1,
                    openItemEntityId: type,
                    counterRole: {
                      defaultRoleId: ids[0],
                      allowedRoleIds: ids,
                    },
                  },
                ],
              };
            };
            for (const roles of [
              ['cash'],
              ['undeposited_funds'],
              ['other_current_liability'],
              ['revenue', 'cash'],
              ['something_new'],
            ])
              for (const type of [REFUND, NOTE])
                assert.equal(
                  await never(booked(type, ...roles), issue(type), type),
                  'it is no plain bill',
                  `${type} ${J(roles)}`,
                );
            assert.equal(
              await never(
                booked(NOTE, 'revenue', 'deferred_revenue'),
                issue(NOTE),
                NOTE,
              ),
              null,
            );
            // A rule that does something at the issue closes it, by either name.
            assert.notEqual(
              await never(
                withPart(papers, 'somethingElse', { at: issue(NOTE) }),
                issue(NOTE),
                NOTE,
              ),
              null,
            );

            const JOURNAL = 'northstar.app:entity.bookkeeping_draft';
            const POST = 'northstar.app:operation.bookkeeping_draft_post';
            const TURN = 'northstar.steps:act.turn_back';
            assert.equal(await never(papers, TURN, JOURNAL), null);
            assert.equal(
              await never(papers, POST, JOURNAL),
              'an act of this kind is always a person’s',
            );
            // Twice the same button is no answer to which: such a design signs none.
            const pays = booksAuthored([supplierTypes()]) as Row;
            for (const design of [
              madeCostDesign(),
              pays,
              booksAuthored([supplierTypes(), freightTypes()]),
            ] as Row[]) {
              const shapes = new Map(
                standingActs(design).map((shape) => [shape.actId, shape]),
              );
              // Send each complete design once, with every action it offers.
              const offersById = [...preparedOffers(design)];
              const { rows } = await pool.query<{
                act: string;
                type: string | null;
                called: string | null;
                reason: string | null;
              }>(
                `SELECT act,
                    (SELECT on_type FROM north_star_internal.standing_act_of($1::jsonb,act)) AS type,
                    north_star_internal.standing_act_called($1::jsonb,act) AS called,
                    CASE WHEN target IS NOT NULL THEN north_star_internal.standing_act_never($1::jsonb,act,target) END AS reason
                   FROM unnest($2::text[], $3::text[]) AS asks(act,target)`,
                [
                  J(design),
                  offersById.map(([id]) => id),
                  offersById.map(([id]) => shapes.get(id)?.typeId ?? null),
                ],
              );
              assert.equal(rows.length, offersById.length);
              const answers = new Map(rows.map((row) => [row.act, row]));
              for (const [actId, offers] of offersById) {
                const shape = shapes.get(actId);
                const { type, called, reason } = answers.get(actId)!;
                // The database and the form have the same closed list, by the same names.
                assert.deepEqual(
                  [type, called],
                  shape
                    ? [shape.typeId, offers[0]!.entry.button.label]
                    : [null, null],
                  actId,
                );
                if (shape) assert.equal(reason, null, actId);
              }
            }
            assert.equal(
              await never(
                pays,
                'northstar.app:operation.custom_office_allocation_create',
                BILL_TYPE,
              ),
              'the act is not there any more',
            );
          },
        );

        await t.test(
          'what the company asks of a payment, and what starts when a document is paid, is part of what is signed',
          async () => {
            const PAY = 'northstar.steps:act.pay_whole';
            const plain = [
              supplierTypes(),
              partyAccount(),
              changedAccount(),
            ] as const;
            const pays = booksAuthored(plain) as Row;
            assert.equal(await never(pays, PAY, BILL_TYPE), null);
            const was = await contract(pays, PAY, []);
            assert.equal(await changed(pays, PAY, [], was), null);

            // What is asked of the payment is asked of the act: with an approval nobody
            // signs it, from whatever amount, and one that came or went ends the yes.
            const approved = (above: string) =>
              booksAuthored([
                ...plain,
                {
                  kind: 'requireApproval',
                  entity: PAYMENT_TYPE,
                  action: 'Issue',
                  amount: {
                    fieldId: `${NS}:field.custom_office_payment_amount`,
                    currencyCode: 'CAD',
                  },
                  steps: [{ above, approver: { kind: 'owner' } }],
                },
              ] as never) as Row;
            const asked = approved('1000.00');
            assert.equal(
              await never(asked, PAY, BILL_TYPE),
              'it needs an approval of its own',
            );
            assert.notEqual(await changed(asked, PAY, [], was), null);
            const before = await contract(asked, PAY, []);
            for (const after of [approved('5000.00'), pays])
              assert.notEqual(await changed(after, PAY, [], before), null);
            // So does the warning about the supplier's account, once it is taken off.
            assert.notEqual(
              await changed(
                booksAuthored([supplierTypes(), partyAccount()]) as Row,
                PAY,
                [],
                was,
              ),
              null,
            );

            // The bill ends settled, and so does its payment; both leave where they stood.
            const at = (type: string, stage: string) =>
              `${type.replace(':entity.', ':state.')}_${stage}`;
            const starts = (stage: string, type = BILL_TYPE): Row =>
              withPart(pays, 'workflows', {
                workflowId: 'starts',
                trigger: {
                  kind: 'recordTransitioned',
                  recordTypeId: type,
                  toStateId: stage,
                },
              });
            for (const type of [BILL_TYPE, PAYMENT_TYPE]) {
              const listens = starts(at(type, 'settled'), type);
              assert.equal(await never(listens, PAY, BILL_TYPE), null);
              assert.match(
                String(await opens(listens, PAY)),
                /a workflow starts when a record comes there/u,
              );
              assert.match(
                String(await changed(listens, PAY, [], was)),
                /a workflow starts when a record comes there/u,
              );
              assert.match(
                String(
                  await opens(
                    withPart(pays, 'outsideViews', {
                      stateIds: [at(type, 'settled')],
                    }),
                    PAY,
                  ),
                ),
                /what people outside see goes by it/u,
              );
            }
            assert.match(
              String(
                await opens(
                  withPart(pays, 'outsideViews', {
                    stateIds: [at(BILL_TYPE, 'partially_settled')],
                  }),
                  PAY,
                ),
              ),
              /the stage it takes a record out of: what people outside see/u,
            );
            // What starts when a bill is called off is no part of it.
            assert.equal(
              await changed(starts(at(BILL_TYPE, 'void')), PAY, [], was),
              null,
            );

            // A check on the payment itself is asked as it is made, so it is part of it.
            const check = (most: string, of = 'custom_office_payment'): Row =>
              withPart(pays, 'formulaRules', {
                kind: 'validationRule',
                ruleId: `${NS}:rule.custom_most`,
                boundOperationIds: [
                  `${NS}:operation.${of}_create`,
                  `${NS}:operation.${of}_update`,
                ],
                message: most,
              });
            const checked = check('1000.00');
            assert.equal(await never(checked, PAY, BILL_TYPE), null);
            assert.match(
              String(await changed(checked, PAY, [], was)),
              /a rule of yours asks it/u,
            );
            const withCheck = await contract(checked, PAY, []);
            assert.equal(await changed(checked, PAY, [], withCheck), null);
            for (const after of [check('5000.00'), pays])
              assert.notEqual(await changed(after, PAY, [], withCheck), null);
            // One on a type that the act does not make is none of it.
            assert.equal(
              await changed(check('1000.00', 'custom_elsewhere'), PAY, [], was),
              null,
            );

            // Two ways to pay it: the first by character, as the page and the engine
            // take it, also where the language of the database sorts otherwise.
            const [way] = (pays.openItemApplications as Row[]).filter((one) =>
              String(one.applyOperationId).includes('custom_office_allocation'),
            );
            const other = String(way!.applyOperationId).replace(
              /:operation\..*$/u,
              ':operation.Zeta_apply',
            );
            const two = withPart(pays, 'openItemApplications', {
              ...way,
              applyOperationId: other,
            });
            assert.equal(
              await one<boolean>('$1 COLLATE "und-x-icu" > $2', [
                other,
                way!.applyOperationId,
              ]),
              true,
            );
            assert.equal(
              await one<string>(
                "north_star_internal.standing_pays($1::jsonb,$2)->>'apply'",
                [J(two), PAY],
              ),
              other,
            );
          },
        );

        await t.test(
          'a next step, a label and a field elsewhere are no change of what was signed',
          async () => {
            const was = await contract(free, AGREE, []);
            const next = designOf(
              TYPE,
              {
                ...STAGES,
                transitions: [
                  ...STAGES.transitions,
                  { from: 'Agreed', to: 'Open', label: 'Open again' },
                ],
              },
              ...LEVY_TYPE,
            );
            assert.equal(await changed(next, AGREE, [], was), null);
            assert.equal(
              await changed(
                withKeys(free, 'action_agree', { act: { label: 'Accept' } }),
                AGREE,
                [],
                was,
              ),
              null,
            );
            // What the workflow does that starts there is for whoever wrote it.
            const starts = (body: string) =>
              withPart(free, 'workflows', {
                workflowId: 'made',
                trigger: { toStateId: to },
                body,
              });
            assert.equal(
              await changed(
                starts('b'),
                AGREE,
                [],
                await contract(starts('a'), AGREE, []),
              ),
              null,
            );
            assert.equal(
              await changed(
                withKeys(free, 'action_agree', {
                  move: { conditions: [{ kind: 'notBooked' }] },
                }),
                AGREE,
                [],
                was,
              ),
              'the act itself',
            );
          },
        );
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
