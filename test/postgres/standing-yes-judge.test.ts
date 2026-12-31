// postgres-suite: postgres-960 (estimate 90 s)
/**
 * STANDING-YES-1: the one judge of what an owner may sign beforehand, asked of many
 * designs: what closes an act, which fields a program may fill in and what works with
 * them, what an act sets off, and what counts as a change of what was signed.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { standingActs } from '../../packages/canonical-model/src/standing-acts.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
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
          'the shape that a form offers is never wider than the judge says',
          async () => {
            const offered = new Set(
              standingActs(free).map(({ actId }) => actId),
            );
            const left: string[] = [];
            for (const { operationId } of free.operations as {
              operationId: string;
            }[]) {
              const type = await one<string | null>(
                '(SELECT on_type FROM north_star_internal.standing_act_of($1::jsonb,$2))',
                [J(free), operationId],
              );
              if (
                type !== null &&
                (await never(free, operationId, type)) === null &&
                !offered.has(operationId)
              )
                left.push(operationId);
            }
            // Nothing that the application holds back by itself is open in the database.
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
