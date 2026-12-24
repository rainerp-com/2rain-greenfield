// postgres-suite: postgres-212 (estimate 252 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { escapeIdentifier } from 'pg';
import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { draftTemplateBinding } from '../../packages/customization/src/record-template-binding.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  AMOUNT,
  h,
  l,
  NS,
  TEMPLATE_FORM,
  TOTAL,
} from '../helpers/line-totals-fixture.js';
import {
  arrange,
  canonical,
  deadlocks,
  lockWaiters,
  outcome,
  tableHolding,
  withRental,
} from '../helpers/line-totals-suite.js';

test(
  'LINE-TOTALS-s1 maximum: a shared contract with unconstrained operands verifies, refuses line N+1 on create and restore, and its concurrent line writes serialize without deadlock',
  { timeout: 900_000 },
  async () => {
    await withRental(
      'line-totals-maximum',
      {
        shared: true,
        validations: false,
        pathValidation: true,
        maximumLines: 3,
      },
      async (world, pool) => {
        const { contract, line, lifecycle, read } = arrange(world, true);
        const full = await contract();
        const lines = [];
        for (let index = 0; index < 3; index += 1) {
          const created = await line(full.recordId, {
            days: '1',
            daily_rate: '1',
          });
          assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
          lines.push(created.readBack!);
        }
        assert.match(
          await outcome(line(full.recordId, { days: '1', daily_rate: '1' })),
          /^MODULE_LINE_MAXIMUM_EXCEEDED /u,
          'line N+1 was accepted on create',
        );
        // Archive one, fill its place, and restoring it would be line N+1.
        const archived = await lifecycle('archive', lines[0]!);
        assert.equal(archived.outcome, 'succeeded', JSON.stringify(archived));
        assert.equal(
          (await line(full.recordId, { days: '1', daily_rate: '1' })).outcome,
          'succeeded',
        );
        assert.match(
          await outcome(lifecycle('restore', archived.readBack!)),
          /^MODULE_LINE_MAXIMUM_EXCEEDED /u,
          'a restore past the maximum was accepted',
        );

        // The header lock is taken before the path read (prepareMutation's
        // FOR SHARE on the parent). Made deterministic: a third session holds
        // the header FOR UPDATE, both creates queue on it, then it is
        // released. Locked first, the two creates serialize on the header;
        // had the lock come after the path read, both would hold FOR SHARE
        // and each ask for NO KEY UPDATE, which deadlocks.
        const placed = await contract();
        for (let index = 0; index < 2; index += 1)
          assert.equal(
            (await line(placed.recordId, { days: '1', daily_rate: '1' }))
              .outcome,
            'succeeded',
          );
        const headerTable = await tableHolding(pool, placed.recordId);
        const unplaced = await deadlocks(pool);
        const blocker = await pool.connect();
        let queued: string[];
        try {
          await blocker.query('BEGIN');
          await blocker.query(
            `SELECT 1 FROM north_star_module.${escapeIdentifier(headerTable)} WHERE record_id = $1 FOR UPDATE`,
            [placed.recordId],
          );
          const racing = [0, 1].map(() =>
            outcome(line(placed.recordId, { days: '1', daily_rate: '1' })),
          );
          await lockWaiters(pool, 2);
          await blocker.query('COMMIT');
          queued = await Promise.all(racing);
        } finally {
          await blocker.query('ROLLBACK').catch(() => undefined);
          blocker.release();
        }
        assert.equal(
          await deadlocks(pool, unplaced),
          unplaced,
          `line creates took the header lock after the path read and deadlocked: ${queued.join(' | ')}`,
        );
        assert.equal(
          queued.filter((entry) => /"outcome":"succeeded"/u.test(entry)).length,
          1,
          `two concurrent creates at max-1 did not serialize: ${queued.join(' | ')}`,
        );

        // Two concurrent creates at maximum - 1 under a parent-path
        // validation: exactly one is refused by name, and none deadlocks. A
        // deadlock is retried once by the write path, so it is observed in
        // the database's own deadlock counter, not in the outcome.
        const before = await deadlocks(pool);
        for (let round = 0; round < 6; round += 1) {
          const header = await contract();
          for (let index = 0; index < 2; index += 1)
            assert.equal(
              (await line(header.recordId, { days: '1', daily_rate: '1' }))
                .outcome,
              'succeeded',
            );
          const raced = await Promise.all(
            [0, 1].map(() =>
              outcome(line(header.recordId, { days: '1', daily_rate: '1' })),
            ),
          );
          assert.equal(
            raced.filter((entry) => /"outcome":"succeeded"/u.test(entry))
              .length,
            1,
            `two concurrent creates at max-1 did not serialize: ${raced.join(' | ')}`,
          );
          assert.ok(
            raced.some((entry) =>
              /^MODULE_LINE_MAXIMUM_EXCEEDED /u.test(entry),
            ),
            `two concurrent creates at max-1 did not serialize: ${raced.join(' | ')}`,
          );
        }
        assert.equal(
          await deadlocks(pool, before),
          before,
          'concurrent line creates under a parent-path validation deadlocked',
        );

        // A shared line's update and its archive never deadlock: both lock
        // the line before the header. Made deterministic: a third session
        // holds the line FOR SHARE, the update queues for the line first, the
        // archive second (and has waited past deadlock_timeout), and then the
        // line is released. Had the archive taken the header first, the
        // update would hold the line and wait on the header while the archive
        // held the header and waited on the line; the update, detecting it,
        // would lose and find the line archived on its retry.
        const header = await contract();
        const created = await line(header.recordId, {
          days: '2',
          daily_rate: '5',
        });
        assert.equal(created.outcome, 'succeeded');
        const record = created.readBack!;
        const table = await tableHolding(pool, record.recordId);
        const ordered = await deadlocks(pool);
        const holder = await pool.connect();
        let settled: string[];
        try {
          await holder.query('BEGIN');
          await holder.query(
            `SELECT 1 FROM north_star_module.${escapeIdentifier(table)} WHERE record_id = $1 FOR SHARE`,
            [record.recordId],
          );
          const updating = outcome(
            lifecycle('update', record, { daily_rate: '6' }),
          );
          await lockWaiters(pool, 1);
          const archiving = outcome(lifecycle('archive', record));
          await lockWaiters(pool, 2);
          await new Promise((resolve) => setTimeout(resolve, 1_500));
          await holder.query('COMMIT');
          settled = await Promise.all([updating, archiving]);
        } finally {
          await holder.query('ROLLBACK').catch(() => undefined);
          holder.release();
        }
        assert.equal(
          await deadlocks(pool, ordered),
          ordered,
          `a shared update and an archive of one line deadlocked: ${settled.join(' | ')}`,
        );
        assert.match(
          settled[0]!,
          /"outcome":"succeeded"/u,
          `a shared update and an archive of one line deadlocked: ${settled.join(' | ')}`,
        );
        assert.match(settled[1]!, /^MODULE_REVISION_CONFLICT /u, settled[1]);

        // The amount is derived from what a caller sends.
        assert.equal(
          canonical((await read(lines[1]!.recordId)).values[AMOUNT]),
          '1',
        );
      },
    );
  },
);

test(
  'LINE-TOTALS-s1 template: a template member line and an entered line each store their derived amount, and the header total is their sum',
  { timeout: 900_000 },
  async () => {
    // A record-template binding on the contract form (maximum 200, the
    // compile minimum for a templated relation). Template columns carry no
    // decimal, so the amount's operands default when blank: one day at 40.00.
    await withRental(
      'line-totals-template',
      { template: true, maximumLines: 200 },
      async (world, _pool, install) => {
        const { read, header } = arrange(world);
        // Template verification needs the verifier connection, which only
        // the Customize service's admission has: the binding is activated
        // there, over the installed declaring release.
        const opened = await openCustomizeService({
          databaseUrl: install.databaseUrl,
          tenantSlug: 'line-totals-template',
          compiledApplication: install.compiledApplication as never,
        });
        try {
          const offers = (await opened.service.targets()).templateBindings!;
          const offer = offers.find(
            (entry) => entry.frame.formId === TEMPLATE_FORM,
          );
          assert.ok(offer, 'the rental form offers no template binding');
          const drafted = await opened.service.draft(
            draftTemplateBinding(offers, {
              formId: TEMPLATE_FORM,
              contextId: null,
              required: false,
              lifecycle: 'active',
              fields: offer.columns.map((column) => ({
                fieldId: column.fieldId,
                copyEligible: true,
              })),
            }),
            'visualBuilder',
          );
          assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
          await opened.service.approve(drafted.patchId);
          await opened.service.activate(drafted.patchId);
        } finally {
          await opened.close();
        }
        const library = world.runtime.recordTemplates;
        const run = <T>(work: (view: RequestRuntimeView) => Promise<T>) =>
          world.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            work,
          );
        const target = { company: COMPANY, form: TEMPLATE_FORM };
        const review = await run((view) =>
          library.review(view, target, null, 0, {
            version: 1,
            label: 'Standard hire',
            columns: [{ fieldId: l('item'), caption: 'Item' }],
            members: [
              {
                key: 'delivery',
                kind: 'row',
                caption: 'Delivery',
                cells: { [l('item')]: 'Delivery' },
              },
            ],
          }),
        );
        const published = await run((view) =>
          library.publish(view, review.reviewId, review.digest),
        );
        await run((view) =>
          library.assign(view, target, 'wholeType', 0, published.revisionId),
        );

        // One create inserts the template's member line (insert site one)
        // and one entered line (insert site two) under the new header.
        const entered = randomUUID();
        const input = {
          recordId: randomUUID(),
          legalEntityId: COMPANY,
          relations: {},
          values: { [h('name')]: 'Templated hire', [h('currency')]: 'USD' },
          templateLines: [
            {
              recordId: entered,
              values: {
                [l('item')]: 'Excavator',
                [l('days')]: '2',
                [l('daily_rate')]: '15',
              },
            },
          ],
        };
        const key = randomUUID();
        await run((view) =>
          library.prepareCreate(view, TEMPLATE_FORM, key, input),
        );
        const created = await world.invoke(
          'custom_rental_contract_create',
          input,
          { idempotencyKey: key },
        );
        assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
        const pin = await run((view) =>
          library.application(view, target, input.recordId),
        );
        const member = pin?.memberRows.delivery;
        assert.ok(member, JSON.stringify(pin));
        assert.equal(
          canonical((await read(member)).values[AMOUNT]),
          '40',
          'a template member line did not derive its amount',
        );
        assert.equal(
          canonical((await read(entered)).values[AMOUNT]),
          '30',
          'an entered template line did not derive its amount',
        );
        assert.equal(
          canonical((await header(input.recordId)).values[TOTAL]),
          '70',
          'the header total is not the sum of its template lines',
        );
      },
    );
  },
);

test(
  'LINE-TOTALS-s1 maximum: another company header id refuses as an unknown id and is never locked (G16 N1)',
  { timeout: 900_000 },
  async () => {
    await withRental(
      'line-totals-parent-oracle',
      { validations: false, maximumLines: 1 },
      async (world, pool) => {
        const { contract, line } = arrange(world);
        const south = randomUUID();
        const created = await world.invoke('legal_entity_create', {
          recordId: south,
          values: {
            [`${NS}:field.legal_entity_code`]: 'SOUTH',
            [`${NS}:field.legal_entity_name`]: 'South',
            [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
            [`${NS}:field.legal_entity_is_default`]: false,
          },
        });
        assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
        // South's contract is at its line maximum.
        const southern = await contract(south);
        const filled = await line(
          southern.recordId,
          { days: '1', daily_rate: '1' },
          south,
        );
        assert.equal(filled.outcome, 'succeeded', JSON.stringify(filled));
        const unknown = await outcome(
          line(randomUUID(), { days: '1', daily_rate: '1' }),
        );
        assert.match(unknown, /^MODULE_RELATION_TARGET_NOT_FOUND /u);
        // South's header held by South's own writer: a line in the default
        // company naming it neither waits on that lock nor counts its lines.
        const table = await tableHolding(pool, southern.recordId);
        const holder = await pool.connect();
        try {
          await holder.query('BEGIN');
          await holder.query(
            `SELECT 1 FROM north_star_module.${escapeIdentifier(table)}
              WHERE record_id = $1 FOR NO KEY UPDATE`,
            [southern.recordId],
          );
          let timer: NodeJS.Timeout | undefined;
          const crossed = await Promise.race([
            outcome(line(southern.recordId, { days: '1', daily_rate: '1' })),
            new Promise<string>((resolve) => {
              timer = setTimeout(() => resolve('waited on the lock'), 15_000);
            }),
          ]);
          clearTimeout(timer);
          await holder.query('ROLLBACK');
          assert.equal(
            crossed,
            unknown,
            'G16 line parent oracle: another company header id was told apart from an unknown id',
          );
        } finally {
          await holder.query('ROLLBACK').catch(() => undefined);
          holder.release();
        }
      },
    );
  },
);
