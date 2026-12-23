// postgres-suite: postgres-234 (estimate 130 s)
/**
 * BATCH-260 on PostgreSQL: PART-FOR-JOB-1 beside ONE-DOOR-1. Closing a job needs
 * an approval and also finishes the case it links to. What arrived for the job
 * and is held for it is let go with the approved Close, once; when the case
 * refuses its step nothing is let go, and the approval is kept.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  changed,
  entity,
  field,
  JOB,
  ns,
  relation,
  withOrderingFor,
} from '../helpers/part-for-record-designs.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';

const CASE = 'custom_case';
const CLOSE = `${ns}operation.${JOB}_action_close`;

/** Close needs an approval, and finishes the case the job links to. */
const design = () =>
  changed(withOrderingFor(true), {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Case',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
      },
      {
        kind: 'declareLifecycle',
        entity: entity(CASE),
        initial: 'Open',
        states: [
          { label: 'Open' },
          { label: 'Finished' },
          { label: 'Stopped' },
        ],
        transitions: [
          { label: 'Finish', from: 'Open', to: 'Finished' },
          { label: 'Stop', from: 'Open', to: 'Stopped' },
        ],
      },
      {
        kind: 'addLink',
        entity: entity(JOB),
        label: 'Case',
        target: entity(CASE),
      },
      {
        kind: 'requireApproval',
        entity: entity(JOB),
        action: 'Close',
        requesterMayDecide: true,
      },
      {
        kind: 'extendLifecycle',
        entity: entity(JOB),
        states: [],
        transitions: [],
        stock: {
          lines: relation(`${JOB}_lines_parent`),
          beforeApproval: { take: ['Open'], hold: ['Open'] },
        },
      },
      {
        kind: 'addLinkedStep',
        entity: entity(JOB),
        action: 'Close',
        link: relation(`${JOB}_case`),
        operation: `${ns}operation.${CASE}_action_finish`,
      },
    ],
  });

test(
  'BATCH-260: an approved close with a linked step lets go of what arrived once, and of nothing when the step is refused',
  { timeout: 900_000 },
  async () => {
    const authored = design();
    await withEphemeralPostgres(
      'part-for-record-approved',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          authored,
          'part-for-record-approved',
          connection,
          pool,
        );
        try {
          const { runtime, world } = w;
          const as = <T>(work: (view: RequestRuntimeView) => Promise<T>) =>
            runtime.entry.run(w.manager, work);
          const stateOf = async (type: string, id: string) =>
            String(
              Object.entries((await world.read(type, id)).values).find(
                ([key]) => key.endsWith(`machine.${type}`),
              )?.[1],
            )
              .split('_')
              .at(-1);
          /** How often a hold for this line was let go. */
          const letGo = async (line: string) => {
            const r = w.table(entity('reservation'));
            const { rows } = await pool.query<{ n: number }>(
              `SELECT count(*)::int AS n FROM ${r.name}
                WHERE ${r.column(field('reservation_held_for_line'))} = $1
                  AND ${r.column(field('reservation_state'))} = $2`,
              [line, `${ns}option.reservation_state_released`],
            );
            return rows[0]!.n;
          };
          /** A job with 3 held on arrival, approved for Close, reviewed. */
          const ready = async (name: string) => {
            const item = await w.item(name.toUpperCase());
            const { recordId: linked } = await world.create(CASE, { name });
            const { recordId } = await world.create(
              JOB,
              { name },
              { customer: w.customer, location: w.main, case: linked },
            );
            const { recordId: line } = await world.create(
              `${JOB}_lines`,
              { line_number: '1', description: 'Part', needed: '3' },
              { parent: recordId, product: item },
            );
            const order = await w.order(`Order ${name}`, [
              { item, quantity: '3', for: line },
            ]);
            await w.receive(
              await w.arrival(`Truck ${name}`, order.recordId, [
                { item, quantity: '3', origin: order.lines[0]!, cost: '4' },
              ]),
            );
            await w.move(JOB, recordId, 'open');
            assert.equal(await w.heldFor(line), 3);
            const { revision } = await world.read(JOB, recordId);
            const approvalId = await as((view) =>
              runtime.recordApprovals.submit(
                view,
                CLOSE,
                { recordId, expectedRevision: revision },
                COMPANY,
              ),
            );
            assert.equal(
              await as((view) =>
                runtime.recordApprovals.decide(
                  view,
                  approvalId,
                  'APPROVED',
                  'Checked',
                ),
              ),
              'decided',
            );
            /** The review as the page shows it; the answer confirms it. */
            const reviewed = async () => {
              const prepared = await as((view) =>
                runtime.operationGateway.prepareMoveReview(
                  view,
                  runtime.operationMediation.issueInvocation(view, 'UI'),
                  CLOSE,
                  recordId,
                  COMPANY,
                ),
              );
              return () =>
                as((view) =>
                  runtime.operationGateway.invoke(
                    view,
                    {
                      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                      operationId: CLOSE,
                      input: prepared.input ?? null,
                      idempotencyKey: randomUUID(),
                      confirmationGrant: prepared.grant ?? null,
                    },
                    runtime.operationMediation.issueInvocation(view, 'UI'),
                  ),
                );
            };
            const approval = async () =>
              (
                await pool.query<{ status: string }>(
                  'SELECT status FROM platform.record_move_approvals WHERE approval_id=$1',
                  [approvalId],
                )
              ).rows[0]?.status;
            const states = async () => [
              await stateOf(JOB, recordId),
              await stateOf(CASE, linked),
            ];
            return { line, reviewed, approval, states, linked };
          };

          const both = await ready('Both');
          assert.equal((await (await both.reviewed())()).outcome, 'succeeded');
          assert.deepEqual(await both.states(), ['closed', 'finished']);
          assert.deepEqual(
            [await w.heldFor(both.line), await letGo(both.line)],
            [0, 1],
            'an approved close keeps what arrived, or lets it go twice',
          );

          // The case is stopped between the review and the yes, so it cannot be
          // finished any more.
          const refused = await ready('Refused');
          const confirm = await refused.reviewed();
          await w.move(CASE, refused.linked, 'stop');
          await assert.rejects(confirm(), {
            code: 'MODULE_LINKED_STEP_REFUSED',
          });
          assert.deepEqual(await refused.states(), ['open', 'stopped']);
          assert.deepEqual(
            [
              await w.heldFor(refused.line),
              await letGo(refused.line),
              await refused.approval(),
            ],
            [3, 0, 'APPROVED'],
            'a close whose linked step is refused lets go of the goods',
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
