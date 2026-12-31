// postgres-suite: postgres-618 (estimate 104 s)
/**
 * JOB-GAPS-276 on PostgreSQL, the crossings. A price of a ready-made list that
 * starts from an item's cost, once copied, stays hidden from a person who may
 * not see costs: on the page, in the history and from the assistant. And what
 * an action needs (a line, a price, a photo) is asked by several steps in one
 * press and by an action that needs an approval, and then nothing is changed.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/index.js';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { moveDeclaresLinkedStep } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { roleReadsRelease } from '../helpers/role-reads-fixture.js';
import {
  extraPatches,
  pricedFill,
  rulesOn,
} from '../helpers/job-gaps-276-setup.js';
import { ITEM } from '../helpers/item-cost-people.js';
import {
  field,
  fillHostPatches,
  id,
  relation,
} from '../helpers/line-fill-fixture.js';
import { publishedPhoto } from '../helpers/published-photo.js';
import { words } from '../helpers/rate-hires.js';
import { technicianOf } from '../helpers/shown-prices-world.js';

const N = 'northstar.app:';
const PRICE = 'sells_at';
const LINES = 'custom_sheet_lines';
const COPY = field(`sheet_lines_${PRICE}`);
const step = (name: string, ...patches: readonly unknown[]) => ({
  name,
  draft: () =>
    patches.length === 1 ? patches[0] : { kind: 'changeSet', patches },
});
const cad = {
  label: 'Sells at',
  type: 'money',
  currency: { kind: 'fixed', code: 'CAD' },
};
const alsoMoves = (action: string, link: string, does: string) => ({
  kind: 'addLinkedStep',
  entity: id('entity', 'rounds'),
  action,
  link: relation(`rounds_${link}`),
  operation: id('operation', `extras_action_${does}`),
});
const STEPS = [
  step(
    'Lists and sheets with a price',
    ...fillHostPatches(),
    ...['pattern_lines', 'sheet_lines'].map((entity) => ({
      kind: 'addField',
      entity: id('entity', entity),
      field: cad,
    })),
    {
      kind: 'addLink',
      entity: id('entity', 'pattern_lines'),
      target: `${N}entity.item`,
      label: 'Item',
      required: false,
    },
  ),
  step('A list sells an item at its cost', {
    kind: 'declareStartingValue',
    entity: id('entity', 'pattern_lines'),
    fieldId: field(`pattern_lines_${PRICE}`),
    from: `${relation('pattern_lines_item')} ${N}field.item_standard_cost_cad`,
  }),
  step(
    'A sheet takes the lines with their price',
    pricedFill({
      amounts: [{ from: field(`pattern_lines_${PRICE}`), to: COPY }],
    }),
  ),
  step('A sheet shows what was changed', {
    kind: 'declareChangeHistory',
    entity: id('entity', 'sheet'),
    show: true,
  }),
  step(
    'Extras and changes',
    ...extraPatches('Extras'),
    ...extraPatches('Changes'),
  ),
  ...['Extras', 'Changes'].flatMap((label) =>
    rulesOn(label).map((rule) => step(`${label}: ${rule.requires.kind}`, rule)),
  ),
  step(
    'Rounds move two extras at once',
    {
      kind: 'addRecordType',
      label: 'Rounds',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    ...['First', 'Second'].map((label) => ({
      kind: 'addLink',
      entity: id('entity', 'rounds'),
      target: id('entity', 'extras'),
      label,
      required: false,
    })),
    {
      kind: 'declareLifecycle',
      entity: id('entity', 'rounds'),
      initial: 'New',
      states: [{ label: 'New' }, { label: 'Sent' }, { label: 'Checked' }],
      transitions: [
        { label: 'Send', from: 'New', to: 'Sent' },
        { label: 'Check', from: 'New', to: 'Checked' },
      ],
    },
  ),
  step(
    'Send asks for both',
    alsoMoves('Send', 'first', 'ask'),
    alsoMoves('Send', 'second', 'ask'),
  ),
  step(
    'Check puts both in order',
    alsoMoves('Check', 'first', 'in_order'),
    alsoMoves('Check', 'second', 'in_order'),
  ),
  ...['Ask', 'In order'].map((action) =>
    step(`${action} of a change needs a yes`, {
      kind: 'requireApproval',
      entity: id('entity', 'changes'),
      action,
    }),
  ),
];

/** The whole design, installed as one release, and how a person uses it. */
async function openWorld({
  connection,
  pool,
}: Parameters<Parameters<typeof withEphemeralPostgres>[1]>[0]) {
  const app = await startComposedApplication({
    databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
    tenantSlug: 'job-gaps-rights',
    compiledApplication: roleReadsRelease(...STEPS.map((one) => one.draft())),
    port: 0,
  });
  const world = worldOver(app.runtime, String(connection.database));
  const press = async (operation: string, input: unknown) => {
    const done = await world.invoke(operation, input as never);
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return done;
  };
  const revision = async (type: string, recordId: string) =>
    (await world.read(type, recordId)).revision;
  const onRecord = async (type: string, recordId: string) => ({
    recordId,
    expectedRevision: await revision(type, recordId),
  });
  const create = async (
    type: string,
    values: Record<string, unknown>,
    links: Record<string, string> = {},
  ) => (await world.create(type, values as never, links)).recordId;
  const edit = async (
    type: string,
    recordId: string,
    values: Record<string, unknown>,
  ) =>
    press(`${type}_update`, {
      ...(await onRecord(type, recordId)),
      patch: Object.fromEntries(
        Object.entries(values).map(([k, v]) => [`${N}field.${type}_${k}`, v]),
      ),
    });
  const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
  /** One press with the steps it takes along: reviewed, then confirmed. */
  const move = async (type: string, recordId: string, action: string) => {
    const operationId = `${N}operation.${type}_action_${action}`;
    return app.runtime.entry.run(manager, async (view) => {
      assert.ok(moveDeclaresLinkedStep(view, operationId), action);
      const { operationGateway, operationMediation } = app.runtime;
      const reviewed = await operationGateway.prepareMoveReview(
        view,
        operationMediation.issueInvocation(view, 'UI'),
        operationId,
        recordId,
        COMPANY,
      );
      if (!reviewed.grant)
        throw new Error(`refused at the review: ${JSON.stringify(reviewed)}`);
      const done = await operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: reviewed.input ?? null,
          idempotencyKey: randomUUID(),
          confirmationGrant: reviewed.grant,
        },
        operationMediation.issueInvocation(view, 'UI'),
      );
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    });
  };
  const state = async (type: string, recordId: string) =>
    String(
      (await world.read(type, recordId)).values[
        `${N}derived_state_field.machine.${type}`
      ],
    ).split(`state.${type}_`)[1];
  const urlOf = (type: string, recordId: string) => {
    const url = new URL('/', app.baseUrl);
    url.searchParams.set('surface', `${N}surface.${type}_detail`);
    url.searchParams.set('record', recordId);
    url.searchParams.set(
      `${N}parameter.${type}_get_legal_entity_scope`,
      COMPANY,
    );
    return url;
  };
  return {
    app,
    pool,
    world,
    press,
    revision,
    onRecord,
    create,
    edit,
    move,
    state,
    urlOf,
  };
}
type Shop = Awaited<ReturnType<typeof openWorld>>;

/** One extra or change, with what it is given. */
async function extra(
  w: Shop,
  type: string,
  name: string,
  has: { task?: true; price?: true; photo?: true },
) {
  const recordId = await w.create(type, {
    name,
    ...(has.price && { currency: 'CAD', price: '120' }),
  });
  if (has.task)
    await w.create(
      `${type}_lines`,
      { line_number: '1', task: 'Fit' },
      { parent: recordId },
    );
  if (has.photo) await publishedPhoto(w, type, recordId);
  return recordId;
}
const saidBy = (work: Promise<unknown>) =>
  work.then(
    () => 'succeeded',
    (error: Error & { details?: { message?: string } }) =>
      error.details?.message ?? error.message,
  );
/** What lacks, on which action, and the words it is refused in. */
const CASES = [
  ['no task', 'ask', { price: true }, /has no line under “.*Tasks.*” yet/u],
  ['no price', 'ask', { task: true }, /“Price” on .+ is empty/u],
  ['no photo', 'in_order', {}, /“Photos” is empty/u],
] as const;
const WHOLE = { task: true, price: true, photo: true } as const;

test(
  'JOB-GAPS-276: a copied cost stays hidden, and what an action needs is asked by several steps and with an approval',
  { timeout: 1_200_000 },
  (t) =>
    withEphemeralPostgres(
      'job-gaps-rights',
      async (database) => {
        const w = await openWorld(database);
        try {
          await t.test(
            'a price made of a cost: page, history and assistant tell it only to who may see costs',
            async () => {
              await w.edit('item', ITEM, { standard_cost_cad: '37.31' });
              const list = await w.create('custom_pattern', {
                name: 'Door',
                batch: '1',
              });
              await w.create(
                'custom_pattern_lines',
                { line_number: '1', note: 'Hinge', amount: '1' },
                { parent: list, item: ITEM },
              );
              const sheet = await w.create(
                'custom_sheet',
                { name: 'Job', ordered: '2' },
                { pattern: list },
              );
              const { technician, read } = await technicianOf(w as never);
              const as = (actor: string) => ({
                headers: { cookie: `northstar-demo-actor=${actor}` },
              });
              const { input } = await w.app.runtime.entry.run(
                as('manager'),
                (view) =>
                  w.app.runtime.operationGateway.previewLineFill(
                    view,
                    id('operation', 'sheet_fill_pattern'),
                    sheet,
                  ),
              );
              const done = await w.press(
                'custom_sheet_fill_pattern',
                input as never,
              );
              const [line] = (done.capabilityResult as { lines: string[] })
                .lines;
              // Corrected by hand once, so that a history could tell both.
              await w.edit(LINES, line!, { [PRICE]: '41.73' });
              await w.edit(LINES, line!, { [PRICE]: '37.31' });
              await technician();

              const page = async (
                actor: string,
                type: string,
                record: string,
              ) =>
                words(
                  await (await fetch(w.urlOf(type, record), as(actor))).text(),
                );
              const assistant = async (actor: string) =>
                JSON.stringify(
                  await new OperationsAgentSession({
                    immediateEdits: firstPartyImmediateEdits(),
                    runtime: w.app.runtime,
                    personHeaders: { cookie: `northstar-demo-actor=${actor}` },
                    companyId: COMPANY,
                    businessCalendar: {
                      timeZone: 'America/New_York',
                      businessDayBoundary: '00:00',
                    },
                    autoApproveReversible: true,
                    approve: async () => true,
                  }).call('erp_query', {
                    queryId: `${N}query.${LINES}_get`,
                    arguments: { recordId: line },
                  }),
                );
              const all = async (actor: string) => [
                await page(actor, 'custom_sheet', sheet),
                await page(actor, LINES, line!),
                await assistant(actor),
              ];
              const FIGURES = /37\.31|41\.73/u;
              const owner = await all('manager');
              assert.match(owner[0]!, FIGURES);
              assert.match(owner[2]!, FIGURES);
              assert.match(
                owner.join(' '),
                /41\.73/u,
                'the history the test looks at is not there',
              );
              const { values, withheldFieldIds = [] } = await read(
                LINES,
                line!,
              );
              assert.equal(values[field('sheet_lines_note')], 'Hinge');
              assert.ok(withheldFieldIds.includes(COPY), 'it is not withheld');
              for (const told of await all('buyer')) {
                assert.match(told, /Hinge|Job/u);
                assert.doesNotMatch(told, FIGURES, 'the copy tells the cost');
              }
            },
          );

          await t.test(
            'two steps in one press: the second lacks something, and neither the two nor the round moves',
            async () => {
              for (const [name, action, has, why] of CASES) {
                const first = await extra(
                  w,
                  'custom_extras',
                  `Whole ${name}`,
                  WHOLE,
                );
                const second = await extra(w, 'custom_extras', name, has);
                const round = await w.create(
                  'custom_rounds',
                  { name },
                  { first, second },
                );
                const press = () =>
                  saidBy(
                    w.move(
                      'custom_rounds',
                      round,
                      action === 'ask' ? 'send' : 'check',
                    ),
                  );
                assert.match(await press(), why, name);
                for (const [type, one] of [
                  ['custom_extras', first],
                  ['custom_extras', second],
                  ['custom_rounds', round],
                ] as const)
                  assert.equal(await w.state(type, one), 'new', name);
                if (name === 'no photo') {
                  await publishedPhoto(w, 'custom_extras', second);
                  assert.equal(await press(), 'succeeded');
                  assert.equal(
                    await w.state('custom_extras', second),
                    'in_order',
                  );
                }
              }
            },
          );

          await t.test(
            'an action with an approval: asked, approved or pressed, it is refused in the same words',
            async () => {
              const run = <T>(
                actor: string,
                body: (view: never) => Promise<T>,
              ): Promise<T> =>
                w.app.runtime.entry.run(
                  { headers: { cookie: `northstar-demo-actor=${actor}` } },
                  body as never,
                );
              const { recordApprovals } = w.app.runtime;
              const operation = (action: string) =>
                `custom_changes_action_${action}`;
              /** Asked by one, answered by another, pressed by the first. */
              const through = async (
                recordId: string,
                action: string,
                meanwhile?: () => Promise<unknown>,
              ) =>
                saidBy(
                  (async () => {
                    const asked = await run('manager', async (view) =>
                      recordApprovals.submit(
                        view,
                        `${N}operation.${operation(action)}`,
                        {
                          recordId,
                          expectedRevision: await w.revision(
                            'custom_changes',
                            recordId,
                          ),
                        } as never,
                        COMPANY,
                      ),
                    );
                    assert.equal(
                      await run('buyer', (view) =>
                        recordApprovals.decide(view, asked, 'APPROVED', 'Good'),
                      ),
                      'decided',
                    );
                    await meanwhile?.();
                    await w.press(
                      operation(action),
                      await w.onRecord('custom_changes', recordId),
                    );
                  })(),
                );
              for (const [name, action, has, why] of CASES) {
                const one = await extra(w, 'custom_changes', name, has);
                assert.match(await through(one, action), why, name);
                assert.equal(await w.state('custom_changes', one), 'new', name);
              }
              // Whole when it was approved, and its only task gone at the press: the
              // yes was for the record as it was, so it no longer holds.
              const whole = await extra(w, 'custom_changes', 'Later', WHOLE);
              const [task] = await w.world.list(
                `${N}query.custom_changes_lines_list`,
                {
                  parentScope: {
                    recordId: whole,
                    relationId: relation('changes_lines_parent'),
                  },
                },
              );
              assert.match(
                await through(whole, 'ask', async () =>
                  w.press(
                    'custom_changes_lines_archive',
                    await w.onRecord('custom_changes_lines', task!.recordId),
                  ),
                ),
                /needs an approval of the current version/u,
              );
              assert.equal(await w.state('custom_changes', whole), 'new');
              const good = await extra(w, 'custom_changes', 'Good', WHOLE);
              assert.equal(await through(good, 'ask'), 'succeeded');
              assert.equal(await w.state('custom_changes', good), 'waiting');
            },
          );
        } finally {
          await w.app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
