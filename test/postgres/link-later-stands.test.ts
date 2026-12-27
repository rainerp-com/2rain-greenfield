// postgres-suite: postgres-661 (estimate 200 s)
/**
 * LINK-SET-LATER S3: what stands on an order when its customer changes. One
 * company of every engine (PAIRS-1): each action pressed on an order keeps the
 * customer in place and is named; taken back, it no longer does. A link that
 * nothing goes by changes beside all of it.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { BILL, JOB, ORDER, UNIT } from '../helpers/part-pairs-company.js';
import { mayChange } from '../helpers/link-later-change.js';
import { linkLaterPages, reasonOf } from '../helpers/link-later-world.js';
import { pairsReleaseWith, worldOn } from '../helpers/part-pairs-world.js';
import { timeWorld } from '../helpers/time-clock-world.js';

/** What refuses the change while the action stands, and once it is undone. */
const STANDS: Readonly<Record<string, readonly [string, string]>> = {
  bill: ['billed', 'preview'],
  take: ['taken', 'preview'],
  // Whoever had it owes for it, also once it is back (B2).
  handOver: ['out', 'used'],
  makeJob: ['made', 'preview'],
  fee: ['billed', 'preview'],
};

const DELIVERY = 'custom_deliveries';
const BACK = 'custom_goods_backs';
/** Goods come back on a document of their own, which gives back what the
 * deliveries counted. */
const GOODS_BACK = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Goods backs',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addLineTable',
      entity: `${NS}:entity.${BACK}`,
      label: 'Lines',
      fields: [
        {
          label: 'Back',
          type: 'exactDecimal',
          precision: 29,
          scale: 9,
          required: true,
        },
        { label: 'Unit', type: 'text', required: true },
      ],
    },
    {
      kind: 'addLink',
      entity: `${NS}:entity.${BACK}_lines`,
      target: `${NS}:entity.${ORDER}_lines`,
      label: 'Ordered',
      required: true,
    },
    {
      kind: 'declareLifecycle',
      entity: `${NS}:entity.${BACK}`,
      initial: 'Draft',
      states: [{ label: 'Draft' }, { label: 'In' }],
      transitions: [
        { label: 'Take in', from: 'Draft', to: 'In' },
        { label: 'Undo', from: 'In', to: 'Draft' },
      ],
      progress: {
        sourceLink: `${NS}:relation.${BACK}_lines_ordered`,
        quantity: `${NS}:field.${BACK}_lines_back`,
        unit: `${NS}:field.${BACK}_lines_unit`,
        apply: 'Take in',
        undo: 'Undo',
        cap: { kind: 'reduce', of: `${NS}:entity.${DELIVERY}` },
      },
    },
  ],
};

test('what stands on an order keeps its customer', async (t) => {
  const { authored, release } = pairsReleaseWith(
    [
      mayChange(ORDER, ['customer']) as CustomizationPatch,
      mayChange(JOB, ['customer', 'worker']) as CustomizationPatch,
      GOODS_BACK as unknown as CustomizationPatch,
    ],
    ['count.delivered'],
  );
  const w = await worldOn(authored, await timeWorld('link-later', release));
  const pages = linkLaterPages({
    run: w.time.run,
    gateway: w.world.runtime.linkChanges,
  });
  const party = async (name: string) => {
    const recordId = randomUUID();
    const made = await w.world.invoke('party_create', {
      recordId,
      values: {
        [`${NS}:field.party_name`]: name,
        [`${NS}:field.party_number`]: name,
      },
      relations: {},
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return recordId;
  };
  const oak = await party('Oak Hill');
  const customerOf = async (order: string) =>
    (
      await w.admin.query<{ id: string }>(
        `SELECT ${w.relation(`${ORDER}_customer`)}::text AS id FROM ${w.table(ORDER)} WHERE record_id=$1`,
        [order],
      )
    ).rows[0]!.id;

  await t.test('nothing stands: it changes, and once only', async () => {
    const on = await w.start();
    const at = pages.ask(ORDER, 'customer', on.order, oak);
    const seen = await pages.look(at);
    assert.equal(seen.kind, 'preview', JSON.stringify(seen));
    assert.equal(await customerOf(on.order), on.customer, 'a look wrote it');
    assert.equal(reasonOf(await pages.change(at)), 'changed');
    assert.equal(await customerOf(on.order), oak);
    assert.equal(reasonOf(await pages.change(at)), 'already');
    const { rows } = await w.admin.query<{ changes: unknown }>(
      `SELECT changes FROM platform.trust_business_change_documents
        WHERE record_id=$1 AND action_id=$2`,
      [on.order, `${NS}:operation.${ORDER}_set_customer`],
    );
    assert.equal(rows.length, 1, 'one line in the history');
    assert.match(JSON.stringify(rows[0]!.changes), new RegExp(oak, 'u'));
  });

  for (const action of w.actions) {
    const said = STANDS[action.id];
    if (!said) continue;
    await t.test(`${action.id} stands, then is taken back`, async () => {
      const on = await w.start();
      const at = pages.ask(ORDER, 'customer', on.order, oak);
      await action.press(on);
      assert.equal(reasonOf(await pages.look(at)), said[0]);
      assert.equal(await customerOf(on.order), on.customer);
      await action.undo(on);
      assert.equal(reasonOf(await pages.look(at)), said[1]);
    });
  }

  /** What another engine left, as the owner of the database writes it. */
  const asOwner = async (sql: string, args: readonly unknown[]) => {
    const client = await w.admin.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL session_replication_role = replica');
      await client.query(sql, [...args]);
      await client.query('COMMIT');
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  };
  const leaves = (table: string, row: Readonly<Record<string, unknown>>) => {
    const whole: Record<string, unknown> = {
      tenant_id: w.time.tenant,
      environment_id: w.time.environment,
      ...row,
    };
    const names = Object.keys(whole);
    const places = names.map((_name, at) => `$${String(at + 1)}`);
    return asOwner(
      `INSERT INTO platform.${table}(${names.join(',')}) VALUES (${places.join(',')})`,
      Object.values(whole),
    );
  };
  const HEX = 'a'.repeat(64);
  const entity = `${NS}:entity.${ORDER}`;
  const look = (order: string) =>
    pages.look(pages.ask(ORDER, 'customer', order, oak));

  await t.test('an email that went or may have gone', async () => {
    const on = await w.start();
    const message = randomUUID();
    await leaves('document_emails', {
      message_id: message,
      entity_id: entity,
      record_id: on.order,
      email_no: 1,
      company_id: COMPANY,
      operation_id: `${NS}:operation.x`,
      record_revision: 1,
      counterparty_entity_id: `${NS}:entity.party`,
      counterparty_id: on.customer,
      to_address: 'office@maple.example',
      subject: 'Quote',
      words: 'Here it is.',
      version_id: randomUUID(),
      digest: HEX,
      file_name: 'quote.pdf',
      sender: 'test',
      earlier_gone: 0,
      marks_sent: false,
      principal_id: randomUUID(),
      approved_by: randomUUID(),
      approved_on: '2026-07-02',
      own_day: true,
      invocation_id: randomUUID(),
    });
    assert.equal((await look(on.order)).kind, 'preview', 'not handed over yet');
    await leaves('document_email_events', {
      message_id: message,
      event_no: 2,
      state: 'unknown',
      reason: 'noAnswer',
    });
    assert.equal(reasonOf(await look(on.order)), 'sent');
  });

  await t.test('what is posted, until it is taken back', async () => {
    const on = await w.start();
    const entry = (over: Record<string, unknown>) =>
      leaves('ledger_entries', {
        company_id: COMPANY,
        currency_code: 'CAD',
        accounting_date: '2026-07-02',
        recorded_at: new Date(),
        entry_kind: 'posting',
        source_type_id: entity,
        record_id: on.order,
        source_header_revision: 1,
        source_line_set_version: 1,
        rule_id: `${NS}:rule.x`,
        rule_version: 1,
        inputs_digest: HEX,
        ...over,
      });
    const entry_id = randomUUID();
    await entry({ entry_id, entry_number: 900_001 });
    assert.equal(reasonOf(await look(on.order)), 'posted');
    await entry({
      entry_id: randomUUID(),
      entry_number: 900_002,
      entry_kind: 'reversal',
      reverses_entry_id: entry_id,
    });
    assert.equal(reasonOf(await look(on.order)), 'preview');
  });

  await t.test('what is held for it, until it is let go', async () => {
    const on = await w.start();
    await leaves('record_holds', {
      company_id: COMPANY,
      holder_entity: entity,
      holder_id: on.order,
      relation_id: `${NS}:relation.x`,
      held_entity: `${NS}:entity.${UNIT}`,
      held_id: on.unit,
      source: 'step',
      taken_by: `${NS}:operation.x`,
    });
    const said = await look(on.order);
    assert.equal(reasonOf(said), 'held');
    assert.ok(said.kind === 'refused');
    assert.equal(said.rests![0]!.record?.recordId, on.unit);
    await asOwner(
      `UPDATE platform.record_holds SET let_go_at=now(), let_go_by='x' WHERE holder_id=$1`,
      [on.order],
    );
    assert.equal(reasonOf(await look(on.order)), 'preview');
  });

  await t.test(
    'C2: a delivery typed by hand that counts its lines',
    async () => {
      const on = await w.start();
      const { rows } = await w.admin.query<{ id: string }>(
        `SELECT record_id::text AS id FROM ${w.table(`${ORDER}_lines`)}
          WHERE ${w.relation(`${ORDER}_lines_parent`)}=$1 ORDER BY record_id`,
        [on.order],
      );
      const { recordId: slip } = await w.world.create(
        DELIVERY,
        { name: 'Truck 1' },
        { order: on.order },
      );
      const delivered = async (line: string, quantity: string) =>
        w.world.create(
          `${DELIVERY}_lines`,
          { line_number: '1', delivered: quantity, unit: 'EA' },
          { parent: slip, ordered: line },
        );
      await delivered(rows[0]!.id, '1');
      assert.equal(reasonOf(await look(on.order)), 'preview', 'only a draft');
      await w.press(DELIVERY, 'action_confirm', slip);
      const said = await look(on.order);
      assert.equal(
        reasonOf(said),
        'counted',
        'goods that were delivered would be billed to somebody else',
      );
      assert.ok(said.kind === 'refused');
      assert.equal(said.rests![0]!.record?.recordId, slip);
      await w.press(DELIVERY, 'action_take_back', slip);
      assert.equal(reasonOf(await look(on.order)), 'preview');
    },
  );

  await t.test('C2: what a document gives back', async () => {
    const on = await w.start();
    // The item and the shelf of its first line.
    const { rows } = await w.admin.query<{ product: string; shelf: string }>(
      `SELECT ${w.relation(`${ORDER}_lines_product`)}::text AS product, ${w.relation(`${ORDER}_lines_take_from`)}::text AS shelf
         FROM ${w.table(`${ORDER}_lines`)} WHERE ${w.relation(`${ORDER}_lines_parent`)}=$1 LIMIT 1`,
      [on.order],
    );
    const { recordId: line } = await w.world.create(
      `${ORDER}_lines`,
      {
        line_number: '3',
        description: 'Bolts',
        quantity: '12',
        unit: 'EA',
        price: '8.5',
      },
      {
        parent: on.order,
        product: rows[0]!.product,
        take_from: rows[0]!.shelf,
      },
    );
    /** A document of these lines, all of the one order line, and its press. */
    const moved = async (
      type: string,
      cell: string,
      quantities: readonly string[],
    ) => {
      const { recordId } = await w.world.create(type, { name: type }, {});
      for (const [k, quantity] of quantities.entries())
        await w.world.create(
          `${type}_lines`,
          { line_number: String(k + 1), [cell]: quantity, unit: 'EA' },
          { parent: recordId, ordered: line },
        );
      await w.press(
        type,
        type === DELIVERY ? 'action_confirm' : 'action_take_in',
        recordId,
      );
      return recordId;
    };
    const stands = async () => reasonOf(await look(on.order));
    // Twice 6 on one delivery are 12, and 6 of them come back.
    const truck = await moved(DELIVERY, 'delivered', ['6', '6']);
    assert.equal(await stands(), 'counted');
    const half = await moved(BACK, 'back', ['6']);
    const said = await look(on.order);
    assert.equal(
      reasonOf(said),
      'counted',
      '6 pieces that are still out would be billed to somebody else',
    );
    assert.ok(said.kind === 'refused');
    assert.equal(said.rests![0]!.record?.recordId, truck);
    // 12 out and 12 back: nothing is left of it.
    await moved(BACK, 'back', ['6']);
    assert.equal(await stands(), 'preview', '12 and 12 back is not free');
    await w.press(BACK, 'action_undo', half);
    assert.equal(await stands(), 'counted');
  });

  await t.test('what the customer signed', async () => {
    const on = await w.start();
    await leaves('signature_obligations', {
      company_id: COMPANY,
      definition_id: `${NS}:customer_link.x`,
      entity_id: entity,
      record_id: on.order,
      field_id: `${NS}:field.x`,
      version_id: randomUUID(),
      digest: HEX,
      consent_digest: HEX,
      pointer_revision: 1,
      status: 'complete',
      release_id: randomUUID(),
      fence: 1,
    });
    assert.equal(reasonOf(await look(on.order)), 'signed');
  });

  await t.test(
    'an approval not used yet falls away, and it is told',
    async () => {
      const on = await w.start();
      await leaves('record_move_approvals', {
        approval_id: randomUUID(),
        approval_kind: 'move',
        record_type: entity,
        record_id: on.order,
        legal_entity_id: COMPANY,
        operation_id: `${NS}:operation.${ORDER}_action_agree`,
        transition_id: `${NS}:transition.${ORDER}_agree`,
        arguments_digest: HEX,
        release_id: randomUUID(),
        pointer_fence: 1,
        decider_permission_id: `${NS}:permission.x`,
        decider_resource_id: `${NS}:operation.x`,
        requester_may_decide: false,
        image_digest: HEX,
        requested_by: randomUUID(),
      });
      const seen = await look(on.order);
      assert.ok(seen.kind === 'preview', JSON.stringify(seen));
      assert.deepEqual([seen.waits, seen.agreed], [1, false]);
    },
  );

  await t.test('a booking that is only held, until its deadline', async () => {
    const on = await w.start();
    const day = new Date(Date.now() + 2 * 86_400_000).toISOString();
    const made = await w.press(ORDER, 'unit_hold', on.order, {
      arguments: {
        resourceId: on.unit,
        quantity: '1',
        interval: { kind: 'now', end: `${day.slice(0, 10)}T09:00` },
      },
    });
    const { bookingId } = made.capabilityResult as { bookingId: string };
    assert.equal(reasonOf(await look(on.order)), 'booked');
    await asOwner(
      `UPDATE platform.booking_commitments SET deadline=now()-interval '1 minute' WHERE booking_id=$1`,
      [bookingId],
    );
    assert.equal(reasonOf(await look(on.order)), 'preview');
  });

  const jobsOf = async (order: string) =>
    (
      await w.admin.query<{ id: string; customer: string }>(
        `SELECT record_id::text AS id, ${w.relation(`${JOB}_customer`)}::text AS customer
           FROM ${w.table(JOB)} WHERE ${w.relation(`${JOB}_order`)}=$1 AND archived_at IS NULL`,
        [order],
      )
    ).rows;
  const action = (id: string) => w.actions.find((one) => one.id === id)!;

  await t.test(
    'B4: a job that a button made keeps its customer; one typed by hand may change',
    async () => {
      const on = await w.start();
      await action('makeJob').press(on);
      const [made] = await jobsOf(on.order);
      const kept = await pages.look(pages.ask(JOB, 'customer', made!.id, oak));
      assert.equal(reasonOf(kept), 'from', JSON.stringify(kept));
      assert.ok(kept.kind === 'refused');
      assert.equal(kept.rests![0]!.record?.recordId, on.order);
      assert.equal(
        reasonOf(await pages.change(pages.ask(JOB, 'customer', on.job, oak))),
        'changed',
      );
    },
  );

  /** Runs while a table is closed for new rows, then lets both go on. */
  const whileClosed = async <T>(
    lock: string,
    args: readonly unknown[],
    run: (waiting: (many: number) => Promise<void>) => Promise<T>,
  ): Promise<T> => {
    const client = await w.admin.connect();
    try {
      await client.query('BEGIN');
      await client.query(lock, [...args]);
      const waiting = async (many: number) => {
        for (let tries = 0; tries < 400; tries++) {
          const { rows } = await client.query<{ n: number }>(
            `SELECT count(*)::integer AS n FROM pg_locks WHERE NOT granted`,
          );
          if (rows[0]!.n >= many) return;
          await new Promise((done) => setTimeout(done, 25));
        }
        throw new Error(`fewer than ${String(many)} wait`);
      };
      return await run(waiting);
    } finally {
      await client.query('ROLLBACK').catch(() => undefined);
      client.release();
    }
  };
  const settled = (run: Promise<unknown>) =>
    run.then(
      (value) => ({ ok: true, value }),
      (error: unknown) => ({ ok: false, value: String(error) }),
    );

  await t.test(
    'B3: the button is first: the change finds what it made',
    async () => {
      const on = await w.start();
      const at = pages.ask(ORDER, 'customer', on.order, oak);
      const seen = await pages.look(at);
      assert.ok(seen.kind === 'preview');
      const [raise, change] = await whileClosed(
        `LOCK TABLE ${w.table(JOB)} IN EXCLUSIVE MODE`,
        [],
        async (waiting) => {
          const pressed = settled(action('makeJob').press(on));
          await waiting(1);
          const changed = pages.yes(at, seen);
          await Promise.race([changed, waiting(2)]);
          return [pressed, changed] as const;
        },
      ).then(([one, other]) => Promise.all([one, other]));
      assert.equal(raise.ok, true, JSON.stringify(raise));
      assert.equal(reasonOf(change), 'made', JSON.stringify(change));
      assert.deepEqual(
        (await jobsOf(on.order)).map(({ customer }) => customer),
        [on.customer],
      );
      assert.equal(await customerOf(on.order), on.customer);
    },
  );

  await t.test(
    'B3: the change is first: the button makes nothing for the old customer',
    async () => {
      const on = await w.start();
      const elm = await party(`Elm ${randomUUID().slice(0, 6)}`);
      const at = pages.ask(ORDER, 'customer', on.order, elm);
      const seen = await pages.look(at);
      assert.ok(seen.kind === 'preview');
      const [raise, change] = await whileClosed(
        `SELECT FROM ${w.table('party')} WHERE record_id=$1 FOR UPDATE`,
        [elm],
        async (waiting) => {
          const changed = pages.yes(at, seen);
          await waiting(1);
          const pressed = settled(action('makeJob').press(on));
          await Promise.race([pressed, waiting(2)]);
          return [pressed, changed] as const;
        },
      ).then(([one, other]) => Promise.all([one, other]));
      assert.equal(reasonOf(change), 'changed', JSON.stringify(change));
      assert.equal(raise.ok, false, 'a job was made for the old customer');
      assert.deepEqual(await jobsOf(on.order), []);
      assert.equal(await customerOf(on.order), elm);
    },
  );

  await t.test('a bill and a change at once: one of them wins', async () => {
    const bills = async (customer: string) =>
      (
        await w.admin.query(
          `SELECT FROM ${w.table(BILL)} WHERE ${w.relation(`${BILL}_customer`)}=$1`,
          [customer],
        )
      ).rowCount;
    const on = await w.start();
    const at = pages.ask(ORDER, 'customer', on.order, oak);
    const seen = await pages.look(at);
    assert.ok(seen.kind === 'preview');
    const [bill, change] = await Promise.all([
      settled(w.press(ORDER, 'bills_generate', on.order)),
      pages.yes(at, seen),
    ]);
    const won = reasonOf(change) === 'changed';
    assert.notEqual(won, bill.ok, JSON.stringify([bill, change]));
    assert.equal(await bills(on.customer), won ? 0 : 1);
    assert.equal(await customerOf(on.order), won ? oak : on.customer);
  });
});
