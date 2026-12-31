// postgres-suite: postgres-880 (estimate 170 s)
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
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { literalValidationDraft } from '../../packages/customization/src/validation-draft.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import { base, installableRelease } from '../helpers/combined-business.js';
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
const steps = (of: string, by: string, operation: string, more = {}) => ({
  kind: 'addLinkedStep',
  entity: id(`entity.custom_${of}`),
  action: 'Finish',
  link: id(`relation.custom_${of}_${by}`),
  operation: id(`operation.custom_${operation}`),
  ...more,
});
const holds = (of: string, by: string, more = {}) =>
  steps(of, by, 'draw_action_hold', more);
const goOn = { whenRefused: 'goOn' };
const FRAME = id('relation.custom_draw_frame');

const DESIGN = [
  type('Frame', [
    decimal('Agreed'),
    decimal('Room'),
    decimal('Largest'),
    decimal('Width'),
  ]),
  type('Crew', []),
  type('Site', []),
  link('site', 'frame', 'Frame'),
  link('site', 'crew', 'Crew'),
  type('Draw', [decimal('Quantity', true)]),
  link('draw', 'crew', 'Crew'),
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
  // Its crew comes from the site, too, and is looked up before the frame.
  {
    kind: 'declareStartingValue',
    entity: id('entity.custom_draw'),
    fieldId: id('relation.custom_draw_crew'),
    from: `${id('relation.custom_draw_site')} ${id('relation.custom_site_crew')}`,
  },
  // A pull gets its frame later, and a rule of its own reads that frame.
  type('Pull', [decimal('Quantity', true), decimal('Width')]),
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
  // Its width starts from the frame, and a rule refuses a wide one.
  {
    kind: 'declareStartingValue',
    entity: id('entity.custom_pull'),
    fieldId: id('field.custom_pull_width'),
    from: `${id('relation.custom_pull_frame')} ${id('field.custom_frame_width')}`,
  },
  {
    kind: 'addValidation',
    rule: {
      kind: 'validationRule',
      schemaVersion,
      ruleId: id('rule.custom_pull_width'),
      targetId: id('entity.custom_pull'),
      boundOperationIds: [
        id('operation.custom_pull_create'),
        id('operation.custom_pull_update'),
      ],
      trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion },
      absence: { kind: 'validationThreeValued', schemaVersion },
      effect: 'refuse',
      existingRecords: 'grandfather',
      message: 'A pull is at most 100 wide.',
      fieldAnchors: [id('field.custom_pull_width')],
      predicate: {
        schemaVersion,
        kind: 'comparison',
        operator: 'lessThanOrEqual',
        left: {
          schemaVersion,
          kind: 'field',
          fieldId: id('field.custom_pull_width'),
          select: 'value',
        },
        right: {
          schemaVersion,
          kind: 'literal',
          scalar: {
            kind: 'decimal',
            precision: 18,
            scale: 2,
            currency: null,
            unit: null,
            value: '100',
          },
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
    links: [id('relation.custom_draw_round'), id('relation.custom_draw_site')],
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
  // A lap is done only without a held draw, and while its paper is there.
  type('Paper', []),
  type('Lap', []),
  link('lap', 'paper', 'Paper'),
  {
    kind: 'declareKeptLinks',
    entity: id('entity.custom_paper'),
    links: [id('relation.custom_lap_paper')],
  },
  link('draw', 'lap', 'Lap'),
  lifecycle('lap', 'Done', 'Finish'),
  {
    kind: 'guardMove',
    entity: id('entity.custom_lap'),
    action: 'Finish',
    requires: { kind: 'linkedActive', link: id('relation.custom_lap_paper') },
  },
  value('lap', {
    kind: 'total',
    label: 'Held draws',
    relationId: id('relation.custom_draw_lap'),
    operator: 'count',
    stages: ['Held'],
    showOn: ['page'],
  }),
  // "Finish" of a turn finishes the lap before, if it can, and holds a draw.
  type('Turn', []),
  link('turn', 'lap', 'Lap'),
  link('turn', 'draw', 'Draw'),
  lifecycle('turn', 'Done', 'Finish'),
  steps('turn', 'lap', 'lap_action_finish', goOn),
  holds('turn', 'draw'),
  // "Finish" of a load holds the first draw, if it can, and the second.
  type('Load', []),
  link('load', 'draw', 'First'),
  link('load', 'draw', 'Second'),
  lifecycle('load', 'Done', 'Finish'),
  holds('load', 'first', goOn),
  holds('load', 'second'),
];
const NONE_HELD = 'A draw of this round is held.';
/** The rule on "Finish" of a round or a lap, drafted as Customize drafts it. */
function noneHeld(local: string) {
  const applied = applyCustomizationPatches(base as never, DESIGN as never);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  const target = customizationTargets(
    normalizeApplicationPackage(applied.authored) as unknown as Parameters<
      typeof customizationTargets
    >[0],
  ).validationTargets?.find(
    ({ entityId }) => entityId === id(`entity.custom_${local}`),
  );
  assert.ok(target);
  const finish = target.actions?.find(({ label }) => label === 'Finish');
  assert.ok(finish);
  return literalValidationDraft(target, {
    fieldId: id(`field.custom_${local}_held_draws`),
    check: 'maximum',
    limit: '0',
    message: NONE_HELD,
    action: finish.operationIds[0],
  });
}

const RELEASE = installableRelease([
  ...DESIGN,
  noneHeld('round'),
  noneHeld('lap'),
] as never);

test(
  'one press that writes several records is judged as one',
  { timeout: 900_000 },
  (t) =>
    withEphemeralPostgres(
      'totals-rule-press',
      async ({ connection, pool }) => {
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

          await t.test(
            'a step that was passed over leaves no rule behind',
            async () => {
              const turn = async (kept: boolean) => {
                const paper = await made('paper', { name: 'Paper' });
                const lap = await made('lap', { name: 'Lap' }, { paper });
                const of = await draw(await frame({}), '1', { lap });
                const recordId = await made(
                  'turn',
                  { name: 'Turn' },
                  { lap, draw: of },
                );
                const looked = await finish('turn', recordId);
                // Between the look and the press, so the press tries the lap.
                if (!kept)
                  assert.equal(
                    await tried(
                      'custom_paper_archive',
                      await at('paper', paper),
                    ),
                    'done',
                  );
                return { lap, said: await looked.press() };
              };
              // Archived: the lap stays open, and its rule is not asked.
              const open = await turn(false);
              assert.equal(open.said, 'done');
              assert.equal(await shown('lap', open.lap, 'held_draws'), '1');
              // One that is finished keeps its rule to the end of the press.
              const done = await turn(true);
              assert.match(done.said, /A draw of this round is held\./u);
              assert.equal(await shown('lap', done.lap, 'held_draws'), '0');
            },
          );

          await t.test(
            'a step that may stay undone is passed over by a limit',
            async () => {
              const of = await frame({ agreed: '500' });
              assert.equal(await hold(await draw(of, '480')), 'done');
              const load = async (first: string, second: string) => {
                const pair = {
                  first: await draw(of, first),
                  second: await draw(of, second),
                };
                const recordId = await made('load', { name: 'Load' }, pair);
                return (await finish('load', recordId)).press();
              };
              assert.equal(await load('30', '15'), 'done');
              assert.equal(await shown('frame', of, 'held'), '495.00');
              // The second is not one of those: the whole press is refused.
              assert.match(await load('30', '6'), /Too much of the frame\./u);
              assert.equal(await load('3', '2'), 'done');
              assert.equal(await shown('frame', of, 'held'), '500.00');
            },
          );

          await t.test(
            'a busy record is not a refused starting value',
            async () => {
              const of = await frame({ room: '500', width: '60' });
              const pull = await made('pull', { name: 'Pull', quantity: '20' });
              const site = await made(
                'site',
                { name: 'Site' },
                { frame: of, crew: await made('crew', { name: 'Crew' }) },
              );
              const drawn = await made('draw', {
                name: 'Draw',
                quantity: '30',
              });
              const table = `north_star_module.${physicalNameFor('table', id('entity.custom_frame'))}`;
              const other = await pool.connect();
              try {
                await other.query('BEGIN');
                const { rowCount } = await other.query(
                  `SELECT 1 FROM ${table} AS t WHERE to_jsonb(t)::text LIKE '%' || $1 || '%' FOR UPDATE`,
                  [of],
                );
                assert.equal(rowCount, 1);
                // Somebody else has the frame until both presses have answered,
                // so no clock decides what they say. The pull meets them before
                // anything is filled in; the draw has its crew by then, and
                // whoever takes this for a refusal saves it without the frame.
                const busy = /Somebody else is changing the same record/u;
                assert.match(await lay('draw', 'site', drawn, site), busy);
                assert.match(await lay('pull', 'frame', pull, of), busy);
                assert.equal(await shown('pull', pull, 'width'), null);
              } finally {
                await other.query('ROLLBACK');
                other.release();
              }
              assert.equal(await shown('frame', of, 'drawn'), '0');
              await lay('draw', 'site', drawn, site);
              assert.equal(await shown('frame', of, 'drawn'), '30.00');
              assert.equal(await shown('frame', of, 'pulled'), '0');
              await lay('pull', 'frame', pull, of);
              assert.equal(await shown('pull', pull, 'width'), '60.00');
              assert.equal(await shown('frame', of, 'pulled'), '20.00');
            },
          );

          // Two people seldom share the moment that a missing lock leaves open, or
          // the one at which the way back gives it up. So whoever has set a link
          // takes a while to be saved: the other one, if it does not wait, cannot
          // see it yet.
          const pulls = `north_star_module.${physicalNameFor('table', id('entity.custom_pull'))}`;
          await pool.query(
            `CREATE FUNCTION public.slow_save() RETURNS trigger LANGUAGE plpgsql
               AS 'BEGIN PERFORM pg_sleep(0.5); RETURN NULL; END';
             CREATE CONSTRAINT TRIGGER slow_save AFTER UPDATE ON ${pulls}
               DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.slow_save()`,
          );
          for (const [name, width] of [
            ['a link set later waits its turn', undefined],
            ['a link that is tried again waits its turn, too', '120'],
          ] as const)
            await t.test(name, async () => {
              const free = async () =>
                made('pull', { name: 'Pull', quantity: '20' });
              for (let round = 0; round < (width ? 3 : 10); round += 1) {
                const of = await frame({
                  room: '500',
                  ...(width && { width }),
                });
                await made(
                  'pull',
                  {
                    name: 'Pull',
                    quantity: '480',
                    ...(width && { width: '90' }),
                  },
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
                // The frame is wider than a pull may be: that value stays out.
                if (width)
                  for (const one of [a, b])
                    assert.equal(await shown('pull', one, 'width'), null);
              }
            });
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
