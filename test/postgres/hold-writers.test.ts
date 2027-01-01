// postgres-suite: postgres-162 (estimate 158 s)
/**
 * HOLD-WRITERS-1 on PostgreSQL (review of batch 246, findings H1, M1 to M3,
 * L1, L2): every way a record moves meets its stock hold as the by-hand
 * press does. One repair order an owner built in Customize holds parts at
 * "Parts used" (asks for Units) and at "Quick parts"; its lines need
 * "Per unit" x the order's Units; a line can be dropped (asks for Per
 * unit); a Dispatch starts and stops the job through linked steps.
 * Industry names are test cases only (rule 17).
 *
 * Claims with an expected-red control (test/evidence/HOLD-WRITERS-1.
 * expected-red.json): the customer decision door's own re-read refuses a
 * move the hold names (H1); a hold move that sets what the lines' quantities
 * read is refused before anything is held (M2); a line's move that changes
 * the held quantity meets the hold (M3).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { ent, fld, op, rel } from '../helpers/line-stock-fixture.js';
import { MANAGER, prepareLineStockWorld } from '../helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';

const NS = 'northstar.app';
const RESERVATION = `${NS}:entity.reservation`;
const rf = (name: string) => `${NS}:field.reservation_${name}`;
const move = (local: string) => op(`repair_order_action_${local}`);
const UNITS = fld('repair_order_units');
const PER_UNIT = fld('repair_order_lines_per_unit');
const FACTOR = fld('repair_order_lines_factor');
const NEEDED = fld('repair_order_lines_needed');
const STATE = `${NS}:derived_state_field.machine.custom_repair_order`;
const FEEDS =
  /LINE_STOCK_HOLD_REFUSED: This move sets a value the lines' quantities read, so stock cannot be held on it; set the value before this move\./u;

const refusal = (result: unknown) => {
  const r = result as {
    outcome?: string;
    error?: { code?: string; message?: string };
    code?: string;
    message?: string;
  };
  return `${r.error?.code ?? r.code ?? r.outcome}: ${r.error?.message ?? r.message ?? ''}`;
};
const rejected = async (promise: Promise<unknown>) => {
  try {
    return refusal(await promise);
  } catch (error) {
    const e = error as {
      code?: string;
      message?: string;
      details?: { reason?: string; engineCode?: string; message?: string };
    };
    // A linked step's refusal names its reason, B's code and B's sentence.
    return e.details?.reason
      ? `${String(e.code)}: ${e.details.reason} ${String(e.details.engineCode)}: ${String(e.details.message)}`
      : `${String(e.code)}: ${String(e.message)}`;
  }
};

/** Shipped after the repair order, before "Lines take stock". */
const before = [
  {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addField',
        entity: ent('repair_order'),
        field: { label: 'Units', type: 'decimal', scale: 2 },
      },
      {
        kind: 'addField',
        entity: ent('repair_order_lines'),
        field: { label: 'Per unit', type: 'decimal', scale: 2 },
      },
      {
        kind: 'addField',
        entity: ent('repair_order_lines'),
        field: { label: 'Factor', type: 'decimal', scale: 2 },
      },
      {
        kind: 'addField',
        entity: ent('repair_order_lines'),
        field: { label: 'Needed', type: 'decimal', scale: 2 },
      },
    ],
  },
  // Review B2: the held quantity reads the order's Units through a chain
  // (Needed = Factor, Factor = Per unit x the order's Units), so the hold
  // move's check must follow the line's values in evaluation order; the
  // first link of the chain is the direct header read.
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: ent('repair_order_lines'),
    value: {
      kind: 'derived',
      fieldId: FACTOR,
      expression: {
        kind: 'arithmetic',
        operator: 'multiply',
        left: { kind: 'field', fieldId: PER_UNIT },
        right: {
          kind: 'path',
          relationIds: [rel('repair_order_lines_parent')],
          fieldId: UNITS,
        },
      },
    },
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: ent('repair_order_lines'),
    value: {
      kind: 'derived',
      fieldId: NEEDED,
      expression: { kind: 'field', fieldId: FACTOR },
    },
  },
  // The approval declares the argument; taking it off keeps the argument.
  {
    kind: 'requireApproval',
    entity: ent('repair_order'),
    action: 'Parts used',
    argumentFields: [UNITS],
  },
  {
    kind: 'requireApproval',
    entity: ent('repair_order'),
    action: 'Parts used',
    required: false,
  },
  // After the approval is off: two moves on one edge share it.
  {
    kind: 'extendLifecycle',
    entity: ent('repair_order'),
    states: [],
    transitions: [{ label: 'Quick parts', from: 'Open', to: 'Parts used' }],
    editableIn: ['Parts used'],
  },
  {
    kind: 'declareLifecycle',
    entity: ent('repair_order_lines'),
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Dropped', role: 'blocked' }],
    transitions: [{ label: 'Drop', from: 'Open', to: 'Dropped' }],
  },
  {
    kind: 'requireApproval',
    entity: ent('repair_order_lines'),
    action: 'Drop',
    argumentFields: [PER_UNIT],
  },
  {
    kind: 'requireApproval',
    entity: ent('repair_order_lines'),
    action: 'Drop',
    required: false,
  },
  {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Dispatch',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addLink',
        entity: ent('dispatch'),
        label: 'Job',
        target: ent('repair_order'),
      },
      {
        kind: 'declareLifecycle',
        entity: ent('dispatch'),
        initial: 'Open',
        states: [
          { label: 'Open' },
          { label: 'Started', role: 'inProgress' },
          { label: 'Stopped', role: 'blocked' },
        ],
        transitions: [
          { label: 'Start', from: 'Open', to: 'Started' },
          { label: 'Stop', from: 'Started', to: 'Stopped' },
        ],
      },
    ],
  },
  {
    kind: 'addLinkedStep',
    entity: ent('dispatch'),
    action: 'Start',
    link: rel('dispatch_job'),
    operation: move('quick_parts'),
  },
  {
    kind: 'addLinkedStep',
    entity: ent('dispatch'),
    action: 'Stop',
    link: rel('dispatch_job'),
    operation: move('reopen'),
  },
];

/**
 * The changes above in two change sets (at most 16 changes each), applied in
 * the same order: one publish each instead of one per change. The world
 * took 1000 s to build with fourteen publishes; its cases take seconds.
 */
const shippedTogether = (changes: readonly unknown[]) => {
  const flat = changes.flatMap((c) =>
    (c as { kind: string }).kind === 'changeSet'
      ? (c as { patches: unknown[] }).patches
      : [c],
  );
  const half = Math.ceil(flat.length / 2);
  return [
    { kind: 'changeSet', patches: flat.slice(0, half) },
    { kind: 'changeSet', patches: flat.slice(half) },
  ];
};

test(
  'HOLD-WRITERS-1: the decision door, a hold move with values, a line move and a linked move each meet the stock hold',
  { timeout: 1_800_000 },
  async (t) => {
    await withEphemeralPostgres(
      'hold-writers',
      async ({ connection, pool }) => {
        const w = await prepareLineStockWorld(
          connection,
          pool,
          'hold-writers',
          {
            before: shippedTogether(before),
            hold: {
              on: [move('parts_used'), move('quick_parts')],
              releaseOn: [move('cancel'), move('invoice'), move('reopen')],
            },
            member: { quantity: NEEDED },
          },
        );
        // Progress on the console: subtests report only when the test ends.
        const step = (name: string, body: () => Promise<void>) =>
          t.test(name, async () => {
            console.log(`hold-writers: ${name}`);
            await body();
          });
        try {
          const option = (state: string) =>
            `${NS}:option.reservation_state_${state}`;
          const holds = async (recordId: string) =>
            (
              await pool.query<{ state: string; quantity: string }>(
                `SELECT r.${w.column(RESERVATION, rf('state'))} AS state,
                        trim_scale(r.${w.column(RESERVATION, rf('quantity'))})::text AS quantity
                   FROM ${w.table(RESERVATION)} r
                  WHERE r.${w.column(RESERVATION, rf('held_for_record'))} = $1
                  ORDER BY r.${w.column(RESERVATION, rf('number'))}, r.revision`,
                [recordId],
              )
            ).rows;
          const live = async (recordId: string) =>
            (await holds(recordId))
              .filter((h) => h.state === option('active'))
              .map((h) => h.quantity);
          const read = (recordId: string) =>
            w.world.read('custom_repair_order', recordId);

          /** A repair order taking from the van; one stocked line. */
          const job = async (name: string, units: string, perUnit: string) => {
            const recordId = randomUUID();
            w.succeeded(
              await w.world.invoke('custom_repair_order_create', {
                recordId,
                legalEntityId: COMPANY,
                values: {
                  [fld('repair_order_name')]: name,
                  [UNITS]: units,
                },
                relations: { [rel('repair_order_take_from')]: w.van },
              }),
            );
            const lineId = randomUUID();
            w.succeeded(
              await w.world.invoke('custom_repair_order_lines_create', {
                recordId: lineId,
                legalEntityId: COMPANY,
                values: {
                  [fld('repair_order_lines_line_number')]: '1',
                  [fld('repair_order_lines_description')]: 'Hose',
                  [PER_UNIT]: perUnit,
                },
                relations: {
                  [rel('repair_order_lines_parent')]: recordId,
                  [rel('repair_order_lines_item')]: w.item,
                },
              }),
            );
            return { recordId, lineId };
          };
          const press = async (
            recordId: string,
            local: string,
            args?: Record<string, string>,
          ) =>
            w.world.invoke(`custom_repair_order_action_${local}`, {
              recordId,
              expectedRevision: (await read(recordId)).revision,
              ...(args ? { arguments: args } : {}),
            });

          await step(
            'H1: the decision door’s own re-read refuses a move the hold names, and keeps an ordinary one',
            async () => {
              const edge = async (operationId: string) =>
                Number(
                  (
                    await pool.query<{ n: string }>(
                      `SELECT count(*) AS n
                         FROM platform.active_release_pointers p,
                              platform.contact_decision_edge(
                                platform.document_app(p.tenant_id, p.environment_id),
                                $1, $2)`,
                      [ent('repair_order'), operationId],
                    )
                  ).rows[0]?.n,
                );
              assert.equal(
                await edge(move('quick_parts')),
                0,
                'the decision door would place a hold it never places',
              );
              assert.equal(
                await edge(move('cancel')),
                0,
                'the decision door would make a release it never makes',
              );
              assert.equal(await edge(move('done')), 1);
            },
          );

          await step(
            'B1: the door counts a move out of the take steps only from a take step, and refuses any such move while a slip waits',
            async () => {
              // The released binding with take steps put in, as a release
              // that declares them would carry them.
              const app = `jsonb_set(platform.document_app(p.tenant_id, p.environment_id), '{operations}',
                (SELECT jsonb_agg(CASE WHEN o #>> '{lineStock,host,entity}' = $1
                    THEN jsonb_set(o, '{lineStock,host,takeIn}', $3::jsonb) ELSE o END ORDER BY i)
                   FROM jsonb_array_elements(platform.document_app(p.tenant_id, p.environment_id)->'operations')
                        WITH ORDINALITY x(o, i)))`;
              const takeIn = (states: string[], leaveMoves: string[]) =>
                JSON.stringify({
                  field: STATE,
                  states: states.map(
                    (st) => `${NS}:state.custom_repair_order_${st}`,
                  ),
                  leaveMoves,
                });
              const edge = async (operationId: string, taking: string) =>
                Number(
                  (
                    await pool.query<{ n: string }>(
                      `SELECT count(*) AS n FROM platform.active_release_pointers p,
                              platform.contact_decision_edge(${app}, $1, $2)`,
                      [ent('repair_order'), operationId, taking],
                    )
                  ).rows[0]?.n,
                );
              // Done starts in Parts used: refused when that is a take step,
              // offered when the take steps are elsewhere.
              assert.equal(
                await edge(
                  move('done'),
                  takeIn(['parts_used'], [move('done')]),
                ),
                0,
                'a customer decision could move the record out of a take step',
              );
              assert.equal(
                await edge(move('done'), takeIn(['open'], [move('done')])),
                1,
                'a move starting before the take steps was refused',
              );
              // A slip waits on a record whose take steps changed under it.
              const waiting = await job('JOB-H', '1', '1');
              const idle = await job('JOB-I', '1', '1');
              w.succeeded(await w.take(waiting.recordId));
              const waits = async (recordId: string, operationId: string) =>
                (
                  await pool.query<{ waits: boolean }>(
                    `SELECT platform.contact_decision_slip_waits(p.tenant_id, p.environment_id, ${app},
                              platform.document_storage(p.tenant_id, p.environment_id), $1, $2, $4::uuid, $5::uuid) AS waits
                       FROM platform.active_release_pointers p`,
                    [
                      ent('repair_order'),
                      operationId,
                      takeIn(['parts_used'], [move('done')]),
                      COMPANY,
                      recordId,
                    ],
                  )
                ).rows[0]?.waits;
              assert.equal(
                await waits(waiting.recordId, move('done')),
                true,
                'a customer decision could leave the take steps while a slip waits',
              );
              assert.equal(await waits(idle.recordId, move('done')), false);
              assert.equal(
                await waits(waiting.recordId, move('invoice')),
                false,
              );
            },
          );

          await step(
            'H1 (review, lower): the door’s re-read refuses a decision on a record type with a calculation reading its step',
            async () => {
              const edge = async (fieldId: string) =>
                Number(
                  (
                    await pool.query<{ n: string }>(
                      `SELECT count(*) AS n FROM platform.active_release_pointers p,
                              platform.contact_decision_edge(
                                jsonb_set(platform.document_app(p.tenant_id, p.environment_id), '{logicBlocks}',
                                  jsonb_build_array(jsonb_build_object('uses', jsonb_build_array(jsonb_build_object(
                                    'entityId', $1::text, 'inputs', jsonb_build_array(jsonb_build_object('port', 'step', 'fieldId', $3::text))))))),
                                $1, $2)`,
                      [ent('repair_order'), move('done'), fieldId],
                    )
                  ).rows[0]?.n,
                );
              assert.equal(
                await edge(STATE),
                0,
                'a customer decision would skip a calculation that reads the step',
              );
              assert.equal(await edge(UNITS), 1);
            },
          );

          await step(
            'M1 cannot happen through Customize: a calculation may not read the record’s step',
            async () => {
              const drafted = await w.opened.service.draft(
                {
                  kind: 'saveLogicBlock',
                  block: {
                    logicBlockId: 'units-at-step',
                    label: 'Units at a step',
                    description: 'Sets four units whatever the step.',
                    inputs: [{ key: 'step', label: 'Step', type: 'text' }],
                    outputs: [
                      { key: 'units', label: 'Units', type: 'integer' },
                    ],
                    body: 'return { units: 4 };',
                    examples: [
                      {
                        label: 'Any step',
                        input: { step: 'x' },
                        output: { units: 4 },
                      },
                    ],
                    uses: [
                      {
                        entityId: ent('repair_order'),
                        inputs: [{ port: 'step', fieldId: STATE }],
                        sets: [
                          { port: 'units', fieldId: UNITS, when: 'always' },
                        ],
                        guards: [],
                      },
                    ],
                  },
                } as never,
                'visualBuilder',
              );
              assert.notEqual(drafted.status, 'drafted');
              // Review (lower): refused for the reason, not any malformed draft.
              assert.match(
                JSON.stringify(drafted),
                /The calculation uses [^"]*derived_state_field[^"]*, which is not a field of /u,
              );
            },
          );

          await step(
            'M2: a hold move that sets the value the lines’ quantities read is refused by name, nothing held, nothing stored',
            async () => {
              // Branch A: nothing needed before the move, 6 after.
              const empty = await job('JOB-A', '0', '2');
              assert.match(
                await rejected(
                  press(empty.recordId, 'parts_used', { [UNITS]: '3' }),
                ),
                FEEDS,
                'the hold move held the lines before their quantities',
              );
              assert.deepEqual(await live(empty.recordId), []);
              assert.equal((await read(empty.recordId)).revision, 1);
              // Branch B: 2 needed before the move, 6 after.
              const some = await job('JOB-B', '1', '2');
              assert.match(
                await rejected(
                  press(some.recordId, 'parts_used', { [UNITS]: '3' }),
                ),
                FEEDS,
              );
              assert.deepEqual(await live(some.recordId), []);
              // The same move without a new value holds what is stored.
              w.succeeded(
                await press(some.recordId, 'parts_used', { [UNITS]: '1' }),
              );
              assert.deepEqual(await live(some.recordId), ['2']);
              w.succeeded(await press(some.recordId, 'reopen'));
              assert.deepEqual(await live(some.recordId), []);
            },
          );

          await step(
            'M3: a line’s own move that changes the held quantity meets the hold, and a waiting slip',
            async () => {
              const held = await job('JOB-C', '1', '2');
              w.succeeded(await press(held.recordId, 'quick_parts'));
              assert.deepEqual(await live(held.recordId), ['2']);
              const line = await w.world.read(
                'custom_repair_order_lines',
                held.lineId,
              );
              assert.match(
                await rejected(
                  w.world.invoke('custom_repair_order_lines_action_drop', {
                    recordId: held.lineId,
                    expectedRevision: line.revision,
                    arguments: { [PER_UNIT]: '0' },
                  }),
                ),
                /LINE_STOCK_HOLD_REFUSED: Parts are held for this record\. Release the hold before changing the lines\./u,
                'a line move changed the held quantity under the hold',
              );
              assert.deepEqual(await live(held.recordId), ['2']);
              w.succeeded(await press(held.recordId, 'reopen'));
              // Nothing held, a slip waiting: the line move waits for it.
              const waiting = await job('JOB-D', '1', '1');
              w.succeeded(await w.take(waiting.recordId));
              const waitingLine = await w.world.read(
                'custom_repair_order_lines',
                waiting.lineId,
              );
              assert.match(
                await rejected(
                  w.world.invoke('custom_repair_order_lines_action_drop', {
                    recordId: waiting.lineId,
                    expectedRevision: waitingLine.revision,
                    arguments: { [PER_UNIT]: '0' },
                  }),
                ),
                /LINE_STOCK_SLIP_WAITING: Parts slip .+ is waiting\. Take or discard it before changing the lines\./u,
              );
              // TAKEN-LINE-1: the 1 part is taken. Neither the line's own move
              // nor a number of the order it is calculated from lowers it.
              const slip = (await w.slips(waiting.recordId)).at(-1)!;
              w.succeeded(await w.post(await w.review(slip.id)));
              const out =
                /LINE_STOCK_PARTS_OUT: Line 1 · .+: 1 .*taken from stock and not put back, so this line cannot be lowered to 0\./u;
              assert.match(
                await rejected(
                  w.world.invoke('custom_repair_order_lines_action_drop', {
                    recordId: waiting.lineId,
                    expectedRevision: waitingLine.revision,
                    arguments: { [PER_UNIT]: '0' },
                  }),
                ),
                out,
                'a line move lowered a line whose part is out',
              );
              assert.match(
                await rejected(
                  w.world.invoke('custom_repair_order_update', {
                    recordId: waiting.recordId,
                    expectedRevision: (await read(waiting.recordId)).revision,
                    patch: { [UNITS]: '0' },
                  }),
                ),
                out,
                'an order number lowered a line whose part is out',
              );
            },
          );

          await step(
            'TAKEN-LINE-1: a line added later that is only partly held says so on the page',
            async () => {
              const clamp = await w.stockItem('CLAMP-1', '5');
              const open = await job('JOB-P', '1', '1');
              w.succeeded(await press(open.recordId, 'quick_parts'));
              const inPart = async () => {
                const lines = await w.app.runtime.entry.run(MANAGER, (view) =>
                  w.app.runtime.orderedFor.heldInPart(view, COMPANY, {
                    entityId: ent('repair_order'),
                    recordId: open.recordId,
                  }),
                );
                assert.ok(lines !== 'withheld');
                return lines;
              };
              assert.deepEqual(await inPart(), []);
              const added = randomUUID();
              w.succeeded(
                await w.world.invoke('custom_repair_order_lines_create', {
                  recordId: added,
                  legalEntityId: COMPANY,
                  values: {
                    [fld('repair_order_lines_line_number')]: '2',
                    [fld('repair_order_lines_description')]: 'Clamp',
                    [PER_UNIT]: '8',
                  },
                  relations: {
                    [rel('repair_order_lines_parent')]: open.recordId,
                    [rel('repair_order_lines_item')]: clamp,
                  },
                }),
              );
              assert.deepEqual((await live(open.recordId)).toSorted(), [
                '1',
                '5',
              ]);
              assert.deepEqual(
                (await inPart()).map((l) => [
                  l.lineNumber,
                  l.item,
                  l.needs,
                  l.held,
                  l.open,
                ]),
                [[2, 'CLAMP-1', '8', '5', '3']],
                'a line that is only partly held does not say so',
              );
              w.succeeded(await press(open.recordId, 'reopen'));
              assert.deepEqual(await inPart(), []);
            },
          );

          await step(
            'L1, L2: a linked step holds, releases once, waits for a slip and refuses a short hold as its rule',
            async () => {
              const dispatch = async (jobId: string) => {
                const recordId = randomUUID();
                w.succeeded(
                  await w.world.invoke('custom_dispatch_create', {
                    recordId,
                    legalEntityId: COMPANY,
                    values: { [fld('dispatch_name')]: 'D' },
                    relations: { [rel('dispatch_job')]: jobId },
                  }),
                );
                return recordId;
              };
              const linked = (recordId: string, verb: 'start' | 'stop') =>
                w.app.runtime.entry.run(MANAGER, async (view) => {
                  const operationId = op(`dispatch_action_${verb}`);
                  const prepared =
                    (await w.app.runtime.operationGateway.prepareMoveReview(
                      view,
                      w.app.runtime.operationMediation.issueInvocation(
                        view,
                        'UI',
                      ),
                      operationId,
                      recordId,
                      COMPANY,
                    )) as { input?: unknown; grant?: string };
                  return w.app.runtime.operationGateway.invoke(
                    view,
                    {
                      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                      operationId,
                      input: (prepared.input ?? null) as never,
                      idempotencyKey: randomUUID(),
                      confirmationGrant: prepared.grant ?? null,
                    },
                    w.app.runtime.operationMediation.issueInvocation(
                      view,
                      'UI',
                    ),
                  );
                });
              const dispatchState = async (recordId: string) =>
                (await w.world.read('custom_dispatch', recordId)).values[
                  `${NS}:derived_state_field.machine.custom_dispatch`
                ];

              const one = await job('JOB-E', '1', '3');
              const d1 = await dispatch(one.recordId);
              w.succeeded(await linked(d1, 'start'));
              assert.deepEqual(await live(one.recordId), ['3']);
              w.succeeded(await linked(d1, 'stop'));
              assert.deepEqual(await live(one.recordId), []);
              assert.deepEqual(
                (await holds(one.recordId)).map((h) => h.state),
                [option('released')],
              );

              // A waiting slip on the job rolls the dispatch back.
              const two = await job('JOB-F', '1', '1');
              const d2 = await dispatch(two.recordId);
              w.succeeded(await linked(d2, 'start'));
              w.succeeded(await w.take(two.recordId));
              assert.match(
                await rejected(linked(d2, 'stop')),
                /^MODULE_LINKED_STEP_REFUSED: rule LINE_STOCK_SLIP_WAITING: Parts slip .+ is waiting\. Take or discard it/u,
              );
              assert.equal(
                await dispatchState(d2),
                `${NS}:state.custom_dispatch_started`,
              );
              assert.deepEqual(await live(two.recordId), ['1']);

              // More than is free: the step's rule, with the sentence.
              const big = await job('JOB-G', '1', '500');
              const d3 = await dispatch(big.recordId);
              assert.match(
                await rejected(linked(d3, 'start')),
                /^MODULE_LINKED_STEP_REFUSED: rule LINE_STOCK_HOLD_REFUSED: Only .+ is free at this location/u,
                'a linked hold move short of stock was not the step’s rule',
              );
              assert.equal(
                await dispatchState(d3),
                `${NS}:state.custom_dispatch_open`,
              );
            },
          );
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
