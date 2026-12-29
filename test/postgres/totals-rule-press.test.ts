// postgres-suite: postgres-865 (estimate 170 s)
/**
 * TOTALS-RULE-1 on PostgreSQL: presses that write more than one record. A list
 * of steps is judged as a whole; an action is asked again after its own steps;
 * a link that fills itself in, and one set later, wait for the record they
 * take from. Made-up types only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  customizationTargets,
} from '../../packages/customization/src/index.js';
import { literalValidationDraft } from '../../packages/customization/src/validation-draft.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import { changeKindBase } from '../helpers/change-kind-cases.js';
import { installableRelease } from '../helpers/combined-business.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import { linkLaterPages } from '../helpers/link-later-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const id = (local: string) => `${NS}:${local}`;
const name = { label: 'Name', type: 'text', required: true };
const decimal = (label: string, required = false) => ({
  label,
  type: 'decimal',
  scale: 2,
  ...(required && { required }),
});
const type = (label: string, fields: readonly unknown[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [name, ...fields],
});
const link = (from: string, to: string, label: string) => ({
  kind: 'addLink',
  entity: id(`entity.custom_${from}`),
  target: id(`entity.custom_${to}`),
  label,
});
const value = (of: string, member: Record<string, unknown>) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: id(`entity.custom_${of}`),
  value: member,
});
const total = (
  of: string,
  label: string,
  by: string,
  amount: string,
  more: Record<string, unknown> = {},
) =>
  value(of, {
    kind: 'total',
    label,
    relationId: id(`relation.custom_${by}`),
    operator: 'sum',
    aggregandFieldId: id(`field.custom_${amount}`),
    showOn: ['page'],
    ...more,
  });
const limit = (of: string, taken: string, atMost: string) => ({
  kind: 'declareTakenLimit',
  entity: id(`entity.custom_${of}`),
  total: id(`field.custom_${of}_${taken}`),
  atMost: id(`field.custom_${of}_${atMost}`),
  message: `Too much of the ${of}.`,
});
const schemaVersion = 'v6';

const lifecycle = (of: string, to: string, action: string) => ({
  kind: 'declareLifecycle',
  entity: id(`entity.custom_${of}`),
  initial: 'Open',
  states: [{ label: 'Open' }, { label: to }],
  transitions: [{ label: action, from: 'Open', to }],
});
const holds = (of: string, by: string) => ({
  kind: 'addLinkedStep',
  entity: id(`entity.custom_${of}`),
  action: 'Finish',
  link: id(`relation.custom_${of}_${by}`),
  operation: id('operation.custom_draw_action_hold'),
});
const FRAME = id('relation.custom_draw_frame');

const DESIGN = [
  type('Frame', [decimal('Agreed'), decimal('Room'), decimal('Largest')]),
  type('Site', []),
  link('site', 'frame', 'Frame'),
  type('Draw', [decimal('Quantity', true)]),
  link('draw', 'frame', 'Frame'),
  link('draw', 'site', 'Site'),
  lifecycle('draw', 'Held', 'Hold'),
  total('frame', 'Drawn', 'draw_frame', 'draw_quantity'),
  limit('frame', 'drawn', 'room'),
  total('frame', 'Held', 'draw_frame', 'draw_quantity', { stages: ['Held'] }),
  limit('frame', 'held', 'agreed'),
  {
    kind: 'declareStartingValue',
    entity: id('entity.custom_draw'),
    fieldId: FRAME,
    from: `${id('relation.custom_draw_site')} ${id('relation.custom_site_frame')}`,
  },
  // A pull gets its frame later, and a rule of its own reads that frame.
  type('Pull', [decimal('Quantity', true)]),
  link('pull', 'frame', 'Frame'),
  total('frame', 'Pulled', 'pull_frame', 'pull_quantity'),
  limit('frame', 'pulled', 'room'),
  {
    kind: 'addValidation',
    rule: {
      kind: 'validationRule',
      schemaVersion,
      ruleId: id('rule.custom_pull_largest'),
      targetId: id('entity.custom_pull'),
      boundOperationIds: [
        id('operation.custom_pull_create'),
        id('operation.custom_pull_update'),
      ],
      trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion },
      absence: { kind: 'validationThreeValued', schemaVersion },
      effect: 'refuse',
      existingRecords: 'grandfather',
      message: 'One pull is larger than the frame gives at once.',
      fieldAnchors: [id('field.custom_pull_quantity')],
      predicate: {
        schemaVersion,
        kind: 'comparison',
        operator: 'lessThanOrEqual',
        left: {
          schemaVersion,
          kind: 'field',
          fieldId: id('field.custom_pull_quantity'),
          select: 'value',
        },
        right: {
          schemaVersion,
          kind: 'path',
          relationIds: [id('relation.custom_pull_frame')],
          fieldId: id('field.custom_frame_largest'),
        },
      },
    },
  },
  {
    kind: 'declareLinkLater',
    entity: id('entity.custom_pull'),
    links: [id('relation.custom_pull_frame')],
    change: 'yes',
  },
  // "Finish" of a trip holds two draws.
  type('Trip', []),
  link('trip', 'draw', 'First'),
  link('trip', 'draw', 'Second'),
  lifecycle('trip', 'Done', 'Finish'),
  holds('trip', 'first'),
  holds('trip', 'second'),
  // "Finish" of a round holds a draw, and that draw counts at the round.
  type('Round', []),
  link('round', 'draw', 'First'),
  link('draw', 'round', 'Round'),
  {
    kind: 'declareLinkLater',
    entity: id('entity.custom_draw'),
    links: [id('relation.custom_draw_round')],
    change: 'yes',
  },
  lifecycle('round', 'Done', 'Finish'),
  value('round', {
    kind: 'total',
    label: 'Held draws',
    relationId: id('relation.custom_draw_round'),
    operator: 'count',
    stages: ['Held'],
    showOn: ['page'],
  }),
  holds('round', 'first'),
];
const NONE_HELD = 'A draw of this round is held.';
/** The rule on "Finish" of a round, drafted as the form of Customize drafts it. */
function roundRule() {
  const applied = applyCustomizationPatches(changeKindBase, DESIGN as never);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  const target = customizationTargets(
    normalizeApplicationPackage(applied.authored) as unknown as Parameters<
      typeof customizationTargets
    >[0],
  ).validationTargets?.find(
    ({ entityId }) => entityId === id('entity.custom_round'),
  );
  assert.ok(target);
  const finish = target.actions?.find(({ label }) => label === 'Finish');
  assert.ok(finish);
  return literalValidationDraft(target, {
    fieldId: id('field.custom_round_held_draws'),
    check: 'maximum',
    limit: '0',
    message: NONE_HELD,
    action: finish.operationIds[0],
  });
}

const RELEASE = installableRelease([...DESIGN, roundRule()] as never);

test(
  'one press that writes several records is judged as one',
  { timeout: 900_000 },
  (t) =>
    withEphemeralPostgres(
      'totals-rule-press',
      async ({ connection }) => {
        const url = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await startRuntime(url, 'totals-rule-press', {
          compiledApplication: RELEASE,
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        });
        try {
          const world = worldOver(
            runtime,
            String(connection.database),
            url,
            'totals-rule-press',
          );
          const values = (local: string, given: Record<string, unknown>) =>
            Object.fromEntries(
              Object.entries(given).map(([k, v]) => [
                id(`field.custom_${local}_${k}`),
                v,
              ]),
            ) as never;
          const tried = async (operation: string, input: unknown) => {
            try {
              const done = await world.invoke(operation, input as never);
              return done.outcome === 'succeeded'
                ? 'done'
                : JSON.stringify(done);
            } catch (error) {
              return (error as Error).message;
            }
          };
          const add = async (
            local: string,
            given: Record<string, unknown>,
            links: Record<string, string> = {},
          ) => {
            const recordId = randomUUID();
            const said = await tried(`custom_${local}_create`, {
              recordId,
              legalEntityId: COMPANY,
              values: values(local, given),
              relations: Object.fromEntries(
                Object.entries(links).map(([k, v]) => [
                  id(`relation.custom_${local}_${k}`),
                  v,
                ]),
              ),
            });
            return { recordId, said };
          };
          const made = async (...of: Parameters<typeof add>) => {
            const { recordId, said } = await add(...of);
            assert.equal(said, 'done');
            return recordId;
          };
          const at = async (local: string, recordId: string) => ({
            recordId,
            expectedRevision: (await world.read(`custom_${local}`, recordId))
              .revision,
          });
          const shown = async (local: string, recordId: string, one: string) =>
            (await world.read(`custom_${local}`, recordId)).values[
              id(`field.custom_${local}_${one}`)
            ];
          const manager = {
            headers: { cookie: 'northstar-demo-actor=manager' },
          };
          /** What a person reads before "Finish", and what the press then says. */
          const finish = async (local: string, recordId: string) => {
            const operationId = id(`operation.custom_${local}_action_finish`);
            const gateway = runtime.operationGateway;
            const looked = await runtime.entry
              .run(manager, (view) =>
                gateway.prepareMoveReview(
                  view,
                  runtime.operationMediation.issueInvocation(view, 'UI'),
                  operationId,
                  recordId,
                  COMPANY,
                ),
              )
              .then(
                (seen) => ({ seen, said: 'done' }),
                (error: Error) => ({ seen: null, said: error.message }),
              );
            const press = (prepared: typeof looked.seen) =>
              runtime.entry
                .run(manager, (view) =>
                  gateway.invoke(
                    view,
                    {
                      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                      operationId,
                      input: prepared?.input ?? null,
                      idempotencyKey: randomUUID(),
                      confirmationGrant: prepared?.grant ?? null,
                    },
                    runtime.operationMediation.issueInvocation(view, 'UI'),
                  ),
                )
                .then(
                  ({ outcome }) => (outcome === 'succeeded' ? 'done' : outcome),
                  (error: Error) => error.message,
                );
            return { ...looked, press: () => press(looked.seen) };
          };
          const pages = linkLaterPages({
            run: (actor, body) =>
              runtime.entry.run(
                { headers: { cookie: `northstar-demo-actor=${actor}` } },
                body,
              ),
            gateway: runtime.linkChanges,
          });
          /** The link of a saved record is set to this one. */
          const lay = (
            local: string,
            by: string,
            recordId: string,
            to: string,
          ) =>
            pages
              .change(pages.ask(`custom_${local}`, by, recordId, to))
              .then(JSON.stringify, (error: Error) => error.message);
          const frame = (given: Record<string, unknown>) =>
            made('frame', { name: 'Frame', largest: '480', ...given });
          const hold = async (recordId: string) =>
            tried('custom_draw_action_hold', await at('draw', recordId));
          const draw = (of: string, quantity: string, more = {}) =>
            made('draw', { name: 'Draw', quantity }, { frame: of, ...more });

          await t.test('a list of steps is judged whole', async () => {
            const of = await frame({ agreed: '500' });
            assert.equal(await hold(await draw(of, '480')), 'done');
            const trip = async (first: string, second: string) =>
              made(
                'trip',
                { name: 'Trip' },
                {
                  first: await draw(of, first),
                  second: await draw(of, second),
                },
              );
            // Each of the two alone would fit.
            const looked = await finish('trip', await trip('15', '15'));
            assert.match(await looked.press(), /Too much of the frame\./u);
            assert.equal(await shown('frame', of, 'held'), '480.00');
            const fits = await finish('trip', await trip('10', '10'));
            assert.equal(fits.said, 'done');
            // The room is gone between the look and the press.
            const late = await draw(of, '5');
            assert.equal(await hold(late), 'done');
            assert.match(await fits.press(), /Too much of the frame\./u);
            assert.equal(await shown('frame', of, 'held'), '485.00');
            const both = await finish('trip', await trip('5', '10'));
            assert.equal(await both.press(), 'done');
            assert.equal(await shown('frame', of, 'held'), '500.00');
          });

          await t.test(
            'an action is asked again after its own steps',
            async () => {
              const of = await frame({});
              const first = await draw(of, '1');
              const round = await made('round', { name: 'Round' }, { first });
              assert.equal(await shown('round', round, 'held_draws'), '0');
              // Nothing is held before the press; its own step holds one.
              assert.match(
                await lay('draw', 'round', first, round),
                /changed/u,
              );
              const looked = await finish('round', round);
              assert.match(
                await looked.press(),
                /A draw of this round is held\./u,
              );
              assert.equal(await shown('round', round, 'held_draws'), '0');
              const other = await made('round', { name: 'Other' }, { first });
              assert.equal(
                await (await finish('round', other)).press(),
                'done',
              );
            },
          );

          await t.test('two moves at once, or two that come back', async () => {
            for (let round = 0; round < 10; round += 1) {
              const of = await frame({ agreed: '500' });
              assert.equal(await hold(await draw(of, '480')), 'done');
              const [a, b] = [await draw(of, '20'), await draw(of, '20')];
              const both = await Promise.all([hold(a), hold(b)]);
              assert.equal(
                both.filter((said) => said.startsWith('Too much of')).length,
                1,
                `both were held: ${JSON.stringify(both)}`,
              );
              assert.equal(await shown('frame', of, 'held'), '500.00');
            }
            for (let round = 0; round < 10; round += 1) {
              const of = await frame({ room: '40' });
              const pair = [await draw(of, '20'), await draw(of, '20')];
              const back: Awaited<ReturnType<typeof at>>[] = [];
              for (const one of pair) {
                const now = await at('draw', one);
                assert.equal(await tried('custom_draw_archive', now), 'done');
                back.push({
                  ...now,
                  expectedRevision: Number(now.expectedRevision) + 1,
                });
              }
              assert.equal(await shown('frame', of, 'drawn'), '0');
              await draw(of, '20');
              const both = await Promise.all(
                back.map((one) => tried('custom_draw_restore', one)),
              );
              assert.equal(
                both.filter((said) => said.startsWith('Too much of')).length,
                1,
                `both came back: ${JSON.stringify(both)}`,
              );
            }
          });

          await t.test(
            'a link that fills itself in waits its turn',
            async () => {
              for (let round = 0; round < 10; round += 1) {
                const of = await frame({ room: '500' });
                const site = await made(
                  'site',
                  { name: 'Site' },
                  { frame: of },
                );
                const by = (quantity: string) =>
                  add('draw', { name: 'Draw', quantity }, { site });
                assert.equal((await by('480')).said, 'done');
                const both = await Promise.all([by('20'), by('20')]);
                assert.deepEqual(
                  both.map(({ said }) => said.slice(0, 22)).sort(),
                  ['Too much of the frame.', 'done'],
                );
                assert.equal(await shown('frame', of, 'drawn'), '500.00');
              }
            },
          );

          await t.test('a link set later waits its turn', async () => {
            const free = async () =>
              made('pull', { name: 'Pull', quantity: '20' });
            for (let round = 0; round < 10; round += 1) {
              const of = await frame({ room: '500' });
              await made(
                'pull',
                { name: 'Pull', quantity: '480' },
                { frame: of },
              );
              const [a, b] = [await free(), await free()];
              const both = await Promise.all([
                lay('pull', 'frame', a, of),
                lay('pull', 'frame', b, of),
              ]);
              assert.equal(
                both.filter((said) => said.includes('Too much of the frame.'))
                  .length,
                1,
                JSON.stringify(both),
              );
              assert.equal(await shown('frame', of, 'pulled'), '500.00');
            }
          });
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
