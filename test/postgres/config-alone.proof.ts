/**
 * KIND-1-CURE: a looked-up must where no form is open, pressed at the gateway.
 * For each way in which a record or a line is made without its form: one small
 * company where the value is always found, and one where it may be missing. By
 * hand: `node --import tsx --test` this file.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { type TestContext } from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  openComposedApplicationRuntime,
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  provisionLocalDemoAuthorization,
  rolePool,
  trustedContext,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { workflowAutomationPrincipal } from '../../packages/postgres-provider/src/workflow-admission.js';
import { storeWorkflowBundle } from '../../packages/postgres-provider/src/workflow-bundle.js';
import { compileWorkflowBody } from '../../packages/postgres-provider/src/workflow-compile.js';
import { PostgresWorkflowConsumer } from '../../packages/postgres-provider/src/workflow-consumer.js';
import { PostgresWorkflowExecution } from '../../packages/postgres-provider/src/workflow-execution.js';
import { PostgresWorkflowGateway } from '../../packages/postgres-provider/src/workflow-gateway.js';
import { generateWorkflowSdk } from '../../packages/postgres-provider/src/workflow-sdk.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { placeButtons } from '../helpers/as-saved.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import { ALONE, jobOfEachOil, type Alone } from '../helpers/config-alone.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  designOf,
  entity,
  field,
  id,
  operation,
  permission,
  relation,
} from '../helpers/config-made-up.js';
import { presses } from '../helpers/config-press.js';
import { pressWay, sayWay } from '../helpers/config-ways.js';
import { ConfigDriver, withConfigWorld } from '../helpers/config-world.js';
import { placedButton } from '../helpers/engine-press.js';

const NOTHING = /Nothing in “Price of|MODULE_STARTING_VALUE_REFUSED/u;
const TWICE = /MODULE_STARTING_VALUE_REFUSED: Two records of/u;

type Name = keyof typeof ALONE;
/** Three applications, so that three can be pressed at once: `PART=0 OF=3`. */
const GROUPS: readonly (readonly Name[])[] = [
  ['fillNumber', 'fillTable', 'fillLink'],
  [
    'button',
    'buttonTable',
    'buttonFound',
    'buttonLinked',
    'buttonEachLine',
    'code',
  ],
  ['buttonLines', 'step', 'opens', 'copy', 'file'],
];
const { PART = '0', OF = '1' } = process.env;
for (const [at, names] of GROUPS.entries()) {
  if (at % Number(OF) !== Number(PART)) continue;
  test(names.join(', '), { timeout: 600_000 }, (t) => run(t, at, names));
}
async function run(t: TestContext, at: number, names: readonly Name[]) {
  const all = names.flatMap((name): Alone[] => [
    ALONE[name].right,
    ALONE[name].wrong,
  ]);
  const design = designOf(all.flatMap(({ patches }) => patches()));
  placeButtons(
    ...all.flatMap(({ types }) =>
      types.flatMap(
        (name): (readonly [string, 'fillLines' | 'copyRecord'])[] =>
          /_(?:lamp|visit)$/u.test(name)
            ? [[`custom_${name}`, 'fillLines']]
            : /^wren_._job$/u.test(name)
              ? [[`custom_${name}`, 'copyRecord']]
              : [],
      ),
    ),
  )(design);
  const report = checkConfig(design);
  const no: string[] = [];
  await withConfigWorld(
    `config-alone-${String(at)}`,
    design,
    hireRelease(design),
    async (world) => {
      const driver = new ConfigDriver(world, design, report);
      const does = presses(world, driver);
      const say = (what: string, said: string, expect: RegExp | 'goes') => {
        const well =
          expect === 'goes' ? said === 'succeeded' : expect.test(said);
        t.diagnostic(
          `${well ? 'ok' : 'NOT SO'} ${what}: ${said.slice(0, 400)}`,
        );
        if (!well) no.push(`${what}: ${said}`);
      };
      const make = async (
        ...[local, values, links]: Parameters<typeof does.make>
      ) => {
        const made = await does.make(local, values, links);
        assert.equal(made.said, 'succeeded', local);
        return made.recordId;
      };
      const part = async (of: Name, press: () => Promise<void>) => {
        if (!names.includes(of)) return;
        const name = ALONE[of].way;
        t.diagnostic(`---- ${name}`);
        await press().catch((error: unknown) => {
          no.push(
            `${name} broke off: ${String((error as Error).stack).slice(0, 900)}`,
          );
        });
      };
      /** An oil with a price and one without, by the word of a company. */
      const oil = (n: string, price?: string) =>
        make(`${n}_oil`, price === undefined ? {} : { price });
      /** The page of a button: what it answers to a press with one choice. */
      const page = (
        local: string,
        act: 'fillLines' | 'copyRecord',
        of: string,
      ) =>
        driver.owner()(async (view) => {
          const at = {
            surfaceId: id(`surface.custom_${local}_detail`),
            actionId: placedButton(act, `custom_${local}`, 'detail'),
            company: COMPANY,
            recordId: of,
            rowId: null,
          };
          const { stepButtons } = world.runtime;
          let seen = await stepButtons.read(
            view,
            at,
            { answers: {}, search: {} },
            false,
          );
          if (seen?.kind === 'ask') {
            const answers = Object.fromEntries(
              seen.asks.flatMap((one) =>
                one.type === 'choice' ? [[one.id, one.choices![0]!.id]] : [],
              ),
            );
            seen = await stepButtons.read(
              view,
              at,
              { answers, search: {} },
              false,
            );
          }
          return seen?.kind === 'refused'
            ? `refused: ${seen.sentence}`
            : seen?.kind === 'review'
              ? 'succeeded'
              : JSON.stringify(seen);
        });
      const lamp = async (n: string, of: string) => {
        const recipe = await make(`${n}_recipe`);
        await make(
          `${n}_recipe_lines`,
          { line_number: '1', drops: '5' },
          { parent: recipe, oil: of },
        );
        return make(`${n}_lamp`, { how_many: '2' }, { recipe });
      };
      const fill = (n: string, on: string, over: string, record: string) =>
        driver.fillLines(
          driver.owner(),
          operation(`${n}_${on}_fill_${over}`),
          record,
        );
      // First, while no record of a case below stands in the way.
      const types = new Set(all.flatMap((one) => one.types.map(entity)));
      let count = 0;
      for (const [type, ways] of report.ways)
        for (const way of types.has(type) ? ways : []) {
          count += 1;
          const said = await pressWay(world, driver, way);
          if (said) no.push(`WAY ${type}: ${sayWay(way)}: ${said}`);
        }
      t.diagnostic(`${String(count)} ways pressed`);
      await part('fillNumber', async () => {
        for (const [n, price, expect] of [
          ['drip_a', '2', 'goes'],
          ['drip_b', '2', 'goes'],
          ['drip_b', undefined, NOTHING],
        ] as const) {
          const on = await lamp(n, await oil(n, price));
          say(
            `${n} page, price ${String(price)}`,
            await page(`${n}_lamp`, 'fillLines', on),
            expect === 'goes' ? expect : /refused/u,
          );
          say(
            `${n} fill, price ${String(price)}`,
            await fill(n, 'lamp', 'recipe', on),
            expect,
          );
        }
      });
      const marks = async (n: string) => {
        for (const percent of ['10', '20'])
          await make(`${n}_mark`, { up_to: '100', percent });
      };
      await part('fillTable', async () => {
        const on = await lamp('wick_a', await oil('wick_a', '2'));
        say('one mark-up', await fill('wick_a', 'lamp', 'recipe', on), 'goes');
        const other = await lamp('wick_b', await oil('wick_b', '2'));
        say('no row', await fill('wick_b', 'lamp', 'recipe', other), 'goes');
        await marks('wick_b');
        const third = await lamp('wick_b', await oil('wick_b', '2'));
        say(
          'two rows, page',
          await page('wick_b_lamp', 'fillLines', third),
          /^/u,
        );
        say('two rows', await fill('wick_b', 'lamp', 'recipe', third), TWICE);
      });
      await part('fillLink', async () => {
        for (const [n, rings, expect] of [
          ['bell_a', true, 'goes'],
          ['bell_b', true, 'goes'],
          ['bell_b', false, /MODULE_STARTING_VALUE_REFUSED: Nothing in/u],
        ] as const) {
          const ringer = await make(`${n}_ringer`);
          const tower = await make(
            `${n}_tower`,
            {},
            rings ? { usual_ringer: ringer } : {},
          );
          const round = await make(`${n}_round`);
          await make(
            `${n}_round_lines`,
            { line_number: '1', strokes: '3' },
            { parent: round, tower },
          );
          const on = await make(`${n}_visit`, { how_many: '1' }, { round });
          say(
            `${n} page, ringer ${String(rings)}`,
            await page(`${n}_visit`, 'fillLines', on),
            expect === 'goes' ? expect : /refused/u,
          );
          say(
            `${n} fill, ringer ${String(rings)}`,
            await fill(n, 'visit', 'round', on),
            expect,
          );
        }
      });
      /** The yes to an action names the record it opens as well. */
      const opened = (n: string, wish: string) =>
        driver
          .owner()(async (view) => {
            const { operationGateway, operationMediation: asks } =
              world.runtime;
            const operationId = operation(`${n}_wish_action_agree`);
            const input = { recordId: wish, expectedRevision: 1 };
            const { outcome } = await operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                ...{ operationId, input, idempotencyKey: randomUUID() },
                confirmationGrant: asks.issueConfirmationGrant(
                  view,
                  operationId,
                  input,
                ),
              },
              asks.issueInvocation(view, 'UI', COMPANY, {
                entityId: entity(`${n}_job`),
                moves: [],
              }),
            );
            return String(outcome);
          })
          .catch(
            (error: unknown) =>
              `${String((error as { code?: string }).code)}: ${(error as Error).message} ${JSON.stringify(error)}`,
          );
      const press = (n: string, on: string, made: string, record: string) =>
        does.press(`${n}_${on}`, `${n}_${on}_${n}_${made}_generate`, record);
      const own = (price: string | undefined) =>
        price === undefined ? {} : { price };
      /** What is copied, the price of the oil, and what the program says. */
      const CASES = [
        ['3', '2', 'goes'],
        ['3', undefined, 'goes'],
        [undefined, '2', 'goes'],
        [undefined, undefined, NOTHING],
      ] as const;
      for (const [name, word] of [
        ['button', 'moth'],
        ['step', 'seal'],
        ['code', 'yaks'],
        ['opens', 'toad'],
      ] as const)
        await part(name, async () => {
          for (const side of ['a', 'b'])
            for (const [mine, theirs, expect] of CASES) {
              if (side === 'a' && !(mine && theirs)) continue;
              const n = `${word}_${side}`;
              const wish = await make(`${n}_wish`, own(mine), {
                oil: await oil(n, theirs),
              });
              say(
                `${n}, copied ${String(mine)}, looked up ${String(theirs)}`,
                name === 'button'
                  ? await press(n, 'wish', 'job', wish)
                  : name === 'step' || name === 'code'
                    ? await does.press(
                        `${n}_wish`,
                        `${n}_wish_action_agree`,
                        wish,
                        { reviewed: true },
                      )
                    : await opened(n, wish),
                expect,
              );
            }
        });
      await part('buttonTable', async () => {
        const wish = async (n: string) =>
          make(`${n}_wish`, {}, { oil: await oil(n, '2') });
        say(
          'one mark-up',
          await press('lynx_a', 'wish', 'job', await wish('lynx_a')),
          'goes',
        );
        say(
          'no row',
          await press('lynx_b', 'wish', 'job', await wish('lynx_b')),
          'goes',
        );
        await marks('lynx_b');
        say(
          'two rows',
          await press('lynx_b', 'wish', 'job', await wish('lynx_b')),
          TWICE,
        );
      });
      for (const [name, word] of [
        ['buttonFound', 'mole'],
        ['buttonLinked', 'newt'],
      ] as const)
        await part(name, async () => {
          for (const side of ['a', 'b'])
            for (const [mine, theirs, expect] of CASES) {
              const n = `${word}_${side}`;
              if ((side === 'a' && !theirs) || (n === 'newt_a' && !mine))
                continue;
              const fair = await make(`${n}_fair`);
              const stand = await make(`${n}_stand`, own(mine), {
                fair,
                oil: await oil(n, theirs),
              });
              assert.equal(
                await does.press(
                  `${n}_stand`,
                  `${n}_stand_action_agree`,
                  stand,
                ),
                'succeeded',
              );
              say(
                `${n}, copied ${String(mine)}, looked up ${String(theirs)}`,
                await press(n, 'fair', 'job', fair),
                expect,
              );
            }
        });
      for (const [name, word, made] of [
        ['buttonEachLine', 'crow', 'job'],
        ['buttonLines', 'hare', 'feast'],
      ] as const)
        await part(name, async () => {
          for (const side of ['a', 'b'])
            for (const [mine, theirs, expect] of CASES) {
              if (side === 'a' && !(mine && theirs)) continue;
              const n = `${word}_${side}`;
              const fair = await make(`${n}_fair`);
              await make(
                `${n}_fair_lines`,
                { line_number: '1', ...own(mine) },
                { parent: fair, oil: await oil(n, theirs) },
              );
              say(
                `${n}, copied ${String(mine)}, looked up ${String(theirs)}`,
                await press(n, 'fair', made, fair),
                expect,
              );
            }
        });
      await part('copy', async () => {
        for (const n of ['wren_a', 'wren_b']) {
          const of = await oil(n, '2');
          const job = await make(`${n}_job`, {}, { oil: of });
          say(
            `${n}, as it is`,
            await page(`${n}_job`, 'copyRecord', job),
            'goes',
          );
          if (n === 'wren_a') continue;
          const { revision } = await world.world.read(`custom_${n}_oil`, of);
          await driver.invoke(
            driver.owner(),
            operation(`${n}_oil_update`),
            {
              ...{ recordId: of, expectedRevision: revision },
              patch: { [field(`${n}_oil_price`)]: null },
            },
            false,
          );
          say(
            `${n}, the price went`,
            await page(`${n}_job`, 'copyRecord', job),
            /refused/u,
          );
        }
      });
      await part('file', async () => {
        for (const [n, price, typed, expect] of [
          ['loon_a', '2', '', /"refused":\[\]|succeeded|check/u],
          ['loon_b', undefined, '', /Nothing in “Price of/u],
          ['loon_b', undefined, '4', /check/u],
        ] as const) {
          const { recordId } = await does.make(`${n}_oil`, {
            name: `Oil ${n} ${typed}`,
            ...own(price),
          });
          void recordId;
          const said = await world.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            async (view) => {
              const target = {
                company: COMPANY,
                entityId: entity(`${n}_job`),
                entityLabel: 'Job',
                listQueryId: id(`query.custom_${n}_job_list`),
                fields: [
                  {
                    fieldId: field(`${n}_job_name`),
                    label: 'Name',
                    kind: 'textFieldType',
                  },
                  {
                    fieldId: field(`${n}_job_price`),
                    label: 'Price',
                    kind: 'exactDecimalFieldType',
                  },
                  {
                    fieldId: id(`relation.custom_${n}_job_oil`),
                    label: 'Oil',
                    kind: 'link',
                  },
                ],
              } as never;
              return JSON.stringify(
                await world.runtime.fileImport.check(view, target, {
                  bytes: Buffer.from(
                    `Name,Price,Oil\nA job,${typed},Oil ${n} ${typed}\n`,
                  ),
                  name: 'jobs.csv',
                  choices: [
                    field(`${n}_job_name`),
                    field(`${n}_job_price`),
                    id(`relation.custom_${n}_job_oil`),
                  ],
                }),
              );
            },
          );
          t.diagnostic(said.slice(0, 1500));
          say(`${n}, a file with “${typed}”`, said, expect);
        }
      });
    },
  );
  assert.deepEqual(no, []);
}

/** The shipped worker makes the job, with nobody there: the run of the oil that
 * has a price is done, and the other one ends with nothing made. */
if (3 % Number(OF) === Number(PART))
  test('workflow', { timeout: 600_000 }, async (t) => {
    const { right, wrong } = ALONE.workflow;
    const design = designOf([right, wrong].flatMap((one) => one.patches()));
    await withEphemeralPostgres(
      'config-alone-flow',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://postgres@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const at = {
          compiledApplication: hireRelease(design) as never,
          ...{ databaseUrl, tenantSlug: 'config-alone-flow' },
        };
        await (await startComposedApplication({ ...at, port: 0 })).close();
        const runtime = await openComposedApplicationRuntime(at);
        const { service, close } = await openCustomizeService(at);
        const [workers, runners] = [
          rolePool(databaseUrl, 'north_star_workflow_worker', 2),
          rolePool(databaseUrl, 'north_star_runtime', 4),
        ];
        try {
          const { tenantId, environmentId } = runtime.identity;
          const scope = { tenant_id: tenantId, environment_id: environmentId };
          const world = worldOver(runtime, String(connection.database));
          // Whoever approves a release approves the workflow, with their rights.
          const principalId = (
            await pool.query<{ id: string }>(
              'SELECT approving_human_id AS id FROM platform.release_approvals WHERE approving_human_id IS NOT NULL LIMIT 1',
            )
          ).rows[0]!.id;
          const operator = await trustedContext({
            ...{ tenantId, environmentId, principalId },
          } as never);
          const gateways = new PostgresWorkflowGateway(
            runners,
            INVENTORY_WRITE_INVARIANTS,
          );
          // The rights of whoever approves them, and of each: before either is
          // approved, or what was approved no longer stands.
          const rightsOf = (n: string) =>
            [
              ['job', 'create'],
              ['job', 'read'],
              ['oil', 'read'],
            ].map(([name, action]) => ({
              action,
              permissionId: permission(`${n}_${name!}_${action!}`),
              resourceId: entity(`${n}_${name!}`),
            }));
          for (const [who, principal, rights] of [
            [
              'approver',
              principalId,
              [...rightsOf('pike_a'), ...rightsOf('pike_b')],
            ],
            ...['pike_a', 'pike_b'].map(
              (n) =>
                [
                  n,
                  workflowAutomationPrincipal(
                    tenantId,
                    environmentId,
                    jobOfEachOil(n).workflowId,
                  ),
                  rightsOf(n),
                ] as const,
            ),
          ] as const)
            await provisionLocalDemoAuthorization(
              pool,
              { tenantId, environmentId, principalId: principal } as never,
              rights as never,
              `alone-${who}`,
            );
          for (const n of ['pike_a', 'pike_b']) {
            const flow = jobOfEachOil(n);
            const [create] = flow.grants.operations as [string];
            const event = {
              ...{ type: 'recordCreated', eventId: randomUUID() },
              recordTypeId: entity(`${n}_oil`),
              ...{ recordId: randomUUID(), legalEntityId: COMPANY },
            } as const;
            const values = { [field(`${n}_job_name`)]: 'Made by itself' };
            const body = `sdk.operation(${JSON.stringify(create)}, { recordId: event.eventId, legalEntityId: event.legalEntityId, values: ${JSON.stringify(values)}, relations: { ${JSON.stringify(relation(`${n}_job_oil`))}: event.recordId } });`;
            const sdk = generateWorkflowSdk(
              await gateways.loadView(operator),
              flow.grants,
              undefined,
              undefined,
              flow.trigger as never,
            );
            const recordId = event.eventId;
            const bodyDigest = await withTrustedRequestTransaction(
              runners,
              operator,
              (client) =>
                storeWorkflowBundle(client, operator, {
                  body,
                  executable: compileWorkflowBody(body, sdk).executable,
                  authoredBy: operator.principalId,
                  fixtures: [
                    {
                      event,
                      effects: [
                        {
                          call: {
                            ...{ kind: 'operation', id: create },
                            input: {
                              ...{ recordId, legalEntityId: COMPANY, values },
                              relations: {
                                [relation(`${n}_job_oil`)]: event.recordId,
                              },
                            },
                          },
                          result: {
                            outcome: 'succeeded',
                            readBack: { recordId, revision: 1, values: {} },
                          },
                        },
                      ],
                    } as never,
                  ],
                }),
            );
            const draft = await service.draft(
              {
                kind: 'saveWorkflow',
                workflow: { ...flow, bodyDigest },
              } as never,
              'conversationalAi',
            );
            assert.equal(draft.status, 'drafted', JSON.stringify(draft));
            await service.approve(
              draft.patchId,
              (draft as { workflowReviewDigest?: string })
                .workflowReviewDigest as never,
            );
            await service.activate(draft.patchId);
          }
          for (const [n, price] of [
            ['pike_a', '2'],
            ['pike_b', '2'],
            ['pike_b', null],
          ] as const) {
            const { outcome } = await world.invoke(`custom_${n}_oil_create`, {
              ...{ recordId: randomUUID(), legalEntityId: COMPANY },
              values: {
                [field(`${n}_oil_name`)]: `Oil at ${String(price)}`,
                ...(price && { [field(`${n}_oil_price`)]: price }),
              },
            });
            assert.equal(outcome, 'succeeded');
          }
          await new PostgresWorkflowConsumer(workers).claim(scope as never);
          const execution = new PostgresWorkflowExecution(
            ...([workers, runners, gateways] as const),
          );
          const runs = async () =>
            (
              await pool.query<{
                run_id: string;
                workflow_id: string;
                status: string;
                reason: string | null;
              }>(
                'SELECT run_id, workflow_id, status, reason FROM platform.workflow_runs ORDER BY workflow_id, status',
              )
            ).rows;
          for (const { run_id } of await runs())
            for (let n = 0; n < 4; n += 1)
              await execution
                .step(scope as never, run_id)
                .catch((error: unknown) => t.diagnostic(String(error)));
          const said = (await runs()).map(({ workflow_id, status, reason }) =>
            [workflow_id.slice(0, 6), status, reason].join(' '),
          );
          t.diagnostic(said.join('; '));
          assert.deepEqual(said, [
            'pike-a COMPLETED ',
            'pike-b COMPLETED ',
            'pike-b QUARANTINED MODULE_STARTING_VALUE_REFUSED',
          ]);
        } finally {
          await workers.end();
          await runners.end();
          await close();
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  });
