// postgres-suite: postgres-943 (estimate 300 s)
/**
 * STANDING-YES-1, slice 3, on PostgreSQL: goods that come in, a slip and what it
 * takes out of stock, done by a company's own program under a standing yes. The
 * quantity is what the stock itself was moved by, and stock and books agree after
 * each; what is above the limit, in another unit or on another day waits.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  customPermissionBindings,
  deriveLineStockIds,
} from '../../packages/customization/src/index.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { COMPANY } from '../agent/agent-world.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  ownEquipmentDesign,
  ownEquipmentWorld,
} from '../helpers/own-equipment-world.js';
import {
  ARRIVAL,
  changed,
  JOB,
  ns,
  type Json,
} from '../helpers/part-for-record-designs.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { preparedPress } from '../helpers/prepared-press.js';
import { standingOver, type YesTerms } from '../helpers/standing-yes-world.js';
import { deskOver } from '../helpers/workflow-flow-desk.js';
import { J, NUDGE, nudgesFor } from '../helpers/workflow-prepared-world.js';

const STOCK = deriveLineStockIds(`${ns}entity.${JOB}_lines`);
const RECEIVE = `${ns}operation.${ARRIVAL}_action_receive_stock`;
const withNudges = (design: Json) => changed(design, NUDGE);
const ONE = 1_000_000;
/** “Up to 5 each, and 12 and 20 a day.” */
const PIECES: YesTerms = {
  most_count: 20,
  measure: 'quantity',
  unit: 'each',
  unit_scale: 6,
  most_one: 5 * ONE,
  most_day: 12 * ONE,
};

test(
  'goods move by themselves up to a quantity, and stock and books agree',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'standing-yes-stock',
      async ({ connection, pool }) => {
        const slug = 'standing-stock';
        const { design } = ownEquipmentDesign(withNudges);
        const w = await ownEquipmentWorld(slug, connection, pool, withNudges);
        const { user, host, port, database } = connection;
        const desk = await deskOver(
          w.runtime,
          {
            compiledApplication: rentalApplication(
              design as never,
              customPermissionBindings(design),
            ),
            databaseUrl: `postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`,
            tenantSlug: slug,
          },
          connection,
          pool,
          ['nudge'],
          (before) => ({ authored: before.reduce<Json>(changed, design) }),
        );
        const made = nudgesFor({
          draft: { act: STOCK.takeOperationId },
          slip: { act: STOCK.issueOperationId },
          goods: { act: RECEIVE },
        });
        await desk.automate(made);
        const y = await standingOver(desk, connection, pool, {
          asker: `workflow:${made.workflowId}`,
          program: 'Goods',
          rights: 'manager',
        });
        const { prepared } = preparedPress(desk);
        try {
          const nothingApart = async () =>
            assert.deepEqual(await w.reconciled(), [
              { difference: '0', first: null },
            ]);
          const unit = (
            await pool.query<{ unit: string }>(
              'SELECT DISTINCT base_unit_id AS unit FROM platform.inventory_movement_facts',
            )
          ).rows;
          const part = await w.item('PART');
          await w.shelf([[part, '9', '397']]);
          const terms = {
            ...PIECES,
            unit:
              unit[0]?.unit ??
              (
                await pool.query<{ unit: string }>(
                  'SELECT DISTINCT base_unit_id AS unit FROM platform.inventory_movement_facts',
                )
              ).rows[0]!.unit,
          };
          const arrival = async (quantity: string, name: string, ago = 0) => {
            const more = await w.item(name);
            const { recordId, lines } = await w.order(name, [
              { item: more, quantity, rate: '10' },
            ]);
            const at = await w.arrival(
              name,
              recordId,
              [{ item: more, quantity, origin: lines[0]!, cost: '10' }],
              w.now(ago),
            );
            const { rowId } = await prepared(
              'goods',
              `${ns}entity.${ARRIVAL}`,
              at,
            );
            return { item: more, proposal: rowId!, record: at };
          };
          const done = async (proposal: string) => {
            await y.pass();
            assert.deepEqual(y.faults, []);
            return y.ask(proposal);
          };

          await t.test('goods that arrive, up to the limit', async () => {
            await y.signed(RECEIVE, terms);
            const few = await arrival('5', 'FEW');
            const before = await w.held(few.item);
            const seen = await done(few.proposal);
            assert.equal(seen?.state, 'done', J(seen));
            assert.equal(seen.figure, String(5 * ONE));
            const after = await w.held(few.item);
            assert.equal(Number(after[0]), Number(before[0]) + 5, J(after));
            await nothingApart();
            const many = await arrival('6', 'MANY');
            const waits = await done(many.proposal);
            assert.equal(waits?.state, 'waits', J(waits));
            assert.match(waits.why!, /^6 EA is above 5, the most for one\.$/u);
            assert.equal(await y.status(many.proposal), 'open');
            await nothingApart();
          });

          await t.test(
            'a slip is made, and what it takes leaves the stock once',
            async () => {
              const job = await w.making('Job', part, '1', [[part, '1']]);
              await y.signed(STOCK.takeOperationId, {
                most_count: 5,
                measure: 'none',
              });
              const draft = await prepared(
                'draft',
                `${ns}entity.${JOB}`,
                job.recordId,
              );
              const drafted = await done(draft.rowId!);
              assert.equal(drafted?.state, 'done', J(drafted));
              const slips = (
                await w.world.list(
                  `${ns}query.${STOCK.slipEntityId.split('entity.')[1]!}_list`,
                )
              ).map(({ recordId }) => recordId);
              assert.equal(slips.length, 1, 'not one slip');
              await y.signed(STOCK.issueOperationId, terms);
              const take = await prepared(
                'slip',
                STOCK.slipEntityId,
                slips[0]!,
              );
              const before = await w.held(part);
              const taken = await done(take.rowId!);
              assert.equal(taken?.state, 'done', J(taken));
              assert.equal(taken.figure, String(ONE));
              const after = await w.held(part);
              assert.equal(Number(after[0]), Number(before[0]) - 1, J(after));
              await nothingApart();
            },
          );

          await t.test(
            'the books say that nobody confirmed it: the grant names the owner who answers, and the use',
            async () => {
              const { rows } = await pool.query<{
                robot: boolean;
                owner: boolean;
                used: boolean;
                approver: string | null;
                channel: string;
              }>(
                `SELECT g.principal_id=a.robot_principal_id AS robot, g.human_id=a.holder_principal_id AS owner, g.standing_ask=q.used_lease AS used,
                        i.approving_human_id::text AS approver, i.channel
                   FROM platform.inventory_document_grants g JOIN platform.trust_action_invocations i USING (tenant_id,environment_id,invocation_id)
                   JOIN platform.standing_yes_asks q ON q.used_lease=g.standing_ask JOIN platform.standing_authorities a USING (authority_id)
                  WHERE g.consumed_at IS NOT NULL`,
              );
              assert.deepEqual(
                rows,
                Array(2).fill({
                  robot: true,
                  owner: true,
                  used: true,
                  approver: null,
                  channel: 'SYSTEM',
                }),
              );
              const { rows: persons } = await pool.query(
                'SELECT 1 FROM platform.inventory_document_grants WHERE standing_ask IS NOT NULL AND consumed_at IS NOT NULL AND human_id=principal_id',
              );
              assert.equal(persons.length, 0);
            },
          );

          await t.test(
            'goods in another unit, and goods of another day, are a person’s',
            async () => {
              await y.signed(RECEIVE, { ...terms, unit: 'KG' });
              const other = await arrival('1', 'OTHER');
              const unit = await done(other.proposal);
              assert.match(
                String(unit?.why),
                /counted in another unit/u,
                J(unit),
              );
              await y.signed(RECEIVE, terms);
              const DAY = 86_400_000;
              const late = await arrival('1', 'LATE', 2 * DAY);
              const day = await done(late.proposal);
              assert.match(
                String(day?.why),
                /dated on another day than the standing yes allows/u,
                J(day),
              );
              await nothingApart();
              await y.signed(RECEIVE, { ...terms, days_back: 3 });
              const again = await arrival('1', 'AGAIN', 2 * DAY);
              const seen = await done(again.proposal);
              assert.equal(seen?.state, 'done', J(seen));
              await nothingApart();
            },
          );

          await t.test(
            'the robot reads the review that the owner reads, and has no right beside the act',
            async () => {
              await y.signed(RECEIVE, terms);
              const { proposal, record } = await arrival('2', 'SAME');
              const lease = (await y.lease())!;
              assert.equal(lease.proposalId, proposal);
              const review = async (
                view: Awaited<ReturnType<typeof desk.gateway.loadView>>,
              ) => {
                const { review: read } =
                  await w.runtime.operationGateway.prepareIssueConfirmation(
                    view as never,
                    RECEIVE,
                    record,
                    COMPANY,
                    undefined,
                    undefined,
                    false,
                  );
                return [read.summary, read.columns, read.rows];
              };
              const context = await y.robotOf(lease);
              const own = await desk.as('manager', (_, view) => review(view));
              const robot = await review(await desk.gateway.loadView(context));
              assert.deepEqual(robot, own);
              const { rows } = await withTrustedRequestTransaction(
                desk.runtimePool,
                context,
                (client) =>
                  client.query<{ own: boolean; other: boolean; slip: boolean }>(
                    `SELECT platform.standing_ask_may($1,$2,$3) AS own, platform.standing_ask_may(gen_random_uuid(),$2,$3) AS other,
                            platform.standing_ask_may($1,$4,$5) AS slip`,
                    [
                      COMPANY,
                      `${ns}permission.${ARRIVAL}_action_receive_stock`,
                      `${ns}entity.${ARRIVAL}`,
                      STOCK.issueOperationId.replace(
                        ':operation.',
                        ':permission.',
                      ),
                      STOCK.slipEntityId,
                    ],
                  ),
                'read committed',
              );
              assert.deepEqual(rows, [
                { own: true, other: false, slip: false },
              ]);

              // A grant past the application: only the robot of this lease, only while it is
              // leased, and never beside a person.
              const [one] = (
                await pool.query<{ robot: string; holder: string }>(
                  "SELECT robot_principal_id::text AS robot, holder_principal_id::text AS holder FROM platform.standing_authorities WHERE state='live' AND act=$1",
                  [RECEIVE],
                )
              ).rows;
              const grant = (
                principal: string,
                human: string,
                ask: string | null,
              ) =>
                pool.query(
                  `INSERT INTO platform.inventory_document_grants(grant_id,tenant_id,environment_id,principal_id,human_id,release_id,fence,operation_id,company_id,
                      source_entity_id,source_record_id,source_revision,line_digest,channel,reviewed,standing_ask)
                    SELECT gen_random_uuid(),tenant_id,environment_id,$1,$2,release_id,fence,operation_id,company_id,source_entity_id,source_record_id,source_revision,line_digest,channel,reviewed,$3
                      FROM platform.inventory_document_grants WHERE operation_id=$4 AND consumed_at IS NOT NULL LIMIT 1`,
                  [principal, human, ask, RECEIVE],
                );
              const { robot: program, holder } = one!;
              await assert.rejects(
                grant(program, holder, null),
                /standing\.notAPerson/u,
              );
              await assert.rejects(
                grant(holder, holder, lease.leaseToken),
                /standing\.notAPerson/u,
              );
              await assert.rejects(
                grant(program, holder, randomUUID()),
                /standing\.notAPerson/u,
              );
              assert.equal((await y.answer(lease)).kind, 'done');
              await assert.rejects(
                grant(program, holder, lease.leaseToken),
                /standing\.notAPerson/u,
              );
              await nothingApart();
            },
          );

          await t.test('stock is closed by a word of its own', async () => {
            const { proposal } = await arrival('1', 'CLOSED');
            const was = (
              await pool.query<{ text: string }>(
                "SELECT pg_get_functiondef('north_star_internal.code_open(text)'::regprocedure) AS text",
              )
            ).rows[0]!.text;
            await pool.query(
              was.replace(
                /WHEN 'aloneStock' THEN .*$/mu,
                "WHEN 'aloneStock' THEN false",
              ),
            );
            await y.pass();
            assert.equal(await y.ask(proposal), undefined);
            await assert.rejects(
              y.prepare(RECEIVE, terms),
              /standingYes\.closed/u,
            );
            await pool.query(was);
            assert.equal((await done(proposal))?.state, 'done');
          });
        } finally {
          await y.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
