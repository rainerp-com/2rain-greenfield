// postgres-suite: postgres-709 (estimate 225 s)
/**
 * COST-FOLLOW-1 on PostgreSQL: a step adds a line to a record, with an amount
 * from what an item costs and one from what a customer agreed to pay. Whoever
 * may not read those reads neither the amounts nor a total of them, wherever
 * the line is shown; and closing the record writes them right all the same.
 *
 * Kilns and firings are made up for this test and stand in no runtime code.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { SharedListContractError } from '../../packages/runtime/src/list-behavior/index.js';
import { documentDeadline } from '../../packages/runtime/src/document-gateway.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  BILLED,
  BILLED_COST,
  CHARGE,
  DUE,
  FILL,
  FIRING,
  field,
  KILN,
  kilnRelease,
  OWN_RATE,
  PART,
  PART_COST,
  REFIT,
  REPORT,
  USE,
  USE_TOTAL,
  WEAR,
  WEAR_TOTAL,
} from '../helpers/added-line-costs-fixture.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import { rolesOf } from '../helpers/item-cost-people.js';
import { ARRIVAL } from '../helpers/part-for-record-designs.js';
import { words } from '../helpers/proof-world.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import { SCOPE, type Person } from '../helpers/time-clock-world.js';

const N = 'northstar.app:';
const NO_COSTS = [`${ARRIVAL}_read`];
const NO_PRICES = ['price_list_read'];
/** The cost 41.37 and the agreed 88.25, and each with a line of 10.00. */
const WORTH_SAID = /41\.37|51\.37/u;
const RATE_SAID = /88\.25|98\.25/u;

test('an amount a step adds to a line stays with who may read what it came from', async (t) => {
  const release = kilnRelease();
  const w = await roleReadsWorldOf('added-line-costs', release);
  const { ana, ben } = w;
  const give = await rolesOf(
    w.admin,
    { tenantId: w.tenant, environmentId: w.environment },
    ben.principal,
  );
  const shared = async (type: string, values: Record<string, string>) => {
    const recordId = randomUUID();
    const done = await w.invokeAs(ana, `${type}_create`, {
      recordId,
      values: Object.fromEntries(
        Object.entries(values).map(([key, value]) => [
          key.includes(':') ? key : field(`${type}_${key}`),
          value,
        ]),
      ),
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return recordId;
  };
  const item = await shared('item', {
    sku: 'KLN-7',
    name: 'Kiln 7',
    standard_cost_cad: '41.37',
    base_unit: 'EA',
    description: 'Test kiln',
  });
  const keeper = await shared('party', {
    number: 'K-1',
    name: 'Keeper One',
    [OWN_RATE]: '88.25',
  });
  /** Minutes from now, as a clock on the company's wall says it. */
  const wall = (minutes: number) =>
    new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'America/Edmonton',
      dateStyle: 'short',
      timeStyle: 'short',
    })
      .format(new Date(Date.now() + minutes * 60_000))
      .replace(' ', 'T');
  /** FIXTURE: a kiln is taken in use only inside its time, which begins ahead. */
  let ahead = 0;
  const later = (minutes: number) =>
    w.admin.query(
      `CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE
         SET search_path=pg_catalog,pg_temp AS $$ SELECT clock_timestamp() + interval '${String((ahead += minutes))} minutes' $$`,
    );
  const booked = async (name: string) => {
    const firing = await w.made(FIRING, { name, currency: 'CAD' });
    const kiln = await w.made(KILN, { name: `${name} kiln` }, { item, keeper });
    const press = async (verb: string, args: Record<string, unknown>) =>
      (await w.act(ana, FIRING, `kiln_${verb}`, firing, { arguments: args }))
        .capabilityResult as { bookingId: string; revision: number };
    const held = await press('hold', {
      resourceId: kiln,
      quantity: '1',
      interval: { kind: 'time', start: wall(ahead + 5), end: wall(1500) },
    });
    const confirmed = await press('confirm', {
      bookingId: held.bookingId,
      bookingRevision: held.revision,
    });
    // In use from now on: only then a step asks which one it is.
    await later(10);
    await press('start', {
      bookingId: confirmed.bookingId,
      bookingRevision: confirmed.revision,
      reason: null,
    });
    return firing;
  };
  /** Reads what "Close" would do and says yes to it, as this person. */
  const close = async (who: Person, firing: string) => {
    const operationId = `${N}operation.${FIRING}_action_close`;
    const { runtime } = w.world;
    const review = await w.run(who.actor, (view) =>
      runtime.operationGateway.prepareMoveReview(
        view,
        runtime.operationMediation.issueInvocation(view, 'UI'),
        operationId,
        firing,
        COMPANY,
      ),
    );
    assert.ok(review.grant, JSON.stringify(review));
    const done = await w.run(who.actor, (view) =>
      runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: review.input ?? null,
          idempotencyKey: randomUUID(),
          confirmationGrant: review.grant ?? null,
        },
        runtime.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return { review, done };
  };
  /** The line the step added, which says the name of the kiln. */
  const lineOf = async (who: Person, name: string) =>
    (await w.list(who, CHARGE)).records.find(
      ({ values }) => values[field(`${CHARGE}_what`)] === `${name} kiln`,
    )!;

  const firing = await booked('Spring firing');
  await w.made(
    CHARGE,
    { line_number: '1', what: 'By hand', wear: '10', use: '10' },
    { parent: firing },
  );
  await close(ana, firing);

  /** What this person reads of the firing: each amount, or null. */
  const read = async (who: Person) => {
    const record = (await w.get(who, FIRING, firing))!;
    const added = await lineOf(who, 'Spring firing');
    const line = (await w.get(who, CHARGE, added.recordId))!;
    const number = (value: unknown) =>
      value === undefined || value === null ? null : Number(value);
    return {
      wear: [
        number(added.values[WEAR]),
        number(line.values[WEAR]),
        number(record.values[WEAR_TOTAL]),
      ],
      use: [
        number(added.values[USE]),
        number(line.values[USE]),
        number(record.values[USE_TOTAL]),
      ],
      withheld: new Set([
        ...(line.withheldFieldIds ?? []),
        ...(record.withheldFieldIds ?? []),
      ]),
    };
  };
  const SHOWN = { wear: [41.37, 41.37, 51.37], use: [88.25, 88.25, 98.25] };
  const HIDDEN = [null, null, null];

  await t.test('who may read both reads them', async () => {
    const { wear, use, withheld } = await read(ana);
    assert.deepEqual({ wear, use }, SHOWN);
    assert.equal(withheld.size, 0);
  });
  await t.test('without the right to costs, the cost is withheld', async () => {
    await give({ company: null, without: NO_COSTS });
    const { wear, use, withheld } = await read(ben);
    assert.deepEqual(wear, HIDDEN, 'the added line tells what the item costs');
    assert.deepEqual(use, SHOWN.use);
    for (const id of [WEAR, WEAR_TOTAL])
      assert.ok(withheld.has(id), `${id} is not named as withheld`);
  });
  await t.test('without price lists, the agreed rate is', async () => {
    await give({ company: null, without: NO_PRICES });
    const { wear, use, withheld } = await read(ben);
    assert.deepEqual(use, HIDDEN, 'the added line tells the agreed rate');
    assert.deepEqual(wear, SHOWN.wear);
    for (const id of [USE, USE_TOTAL])
      assert.ok(withheld.has(id), `${id} is not named as withheld`);
  });

  const neither = () =>
    give({ company: null, without: [...NO_COSTS, ...NO_PRICES] });
  await t.test(
    'a search finds nothing by it, and no list is sorted by it',
    async () => {
      await neither();
      for (const figure of ['41.37', '88.25'])
        assert.equal(
          (await w.list(ben, CHARGE, { search: figure })).records.length,
          0,
          `found by ${figure}`,
        );
      for (const fieldId of [WEAR, USE]) {
        const sort = [{ fieldId, direction: 'ascending' }];
        assert.ok((await w.list(ana, CHARGE, { sort })).records.length);
        await assert.rejects(
          w.list(ben, CHARGE, { sort }),
          SharedListContractError,
          `sorted by ${fieldId}`,
        );
      }
    },
  );

  await t.test(
    'whoever may read neither closes a firing, and the lines are right',
    async () => {
      const second = await booked('Summer firing');
      await neither();
      const { review, done } = await close(ben, second);
      const told = JSON.stringify([
        { ...review, grant: null, input: null },
        done,
      ]);
      assert.doesNotMatch(told, WORTH_SAID);
      assert.doesNotMatch(told, RATE_SAID);
      const line = await lineOf(ana, 'Summer firing');
      assert.deepEqual(
        [Number(line.values[WEAR]), Number(line.values[USE])],
        [41.37, 88.25],
      );
      const theirs = await lineOf(ben, 'Summer firing');
      assert.ok(!(WEAR in theirs.values) && !(USE in theirs.values));
    },
  );

  await t.test(
    'a cost a fill copies onto an invoice is withheld there, and what it charges is not',
    async () => {
      const refit = await w.made(REFIT, { name: 'New floor' });
      const part = await w.made(
        PART,
        { line_number: '1', what: 'Shelf' },
        { parent: refit, item },
      );
      assert.equal(
        Number((await w.get(ana, PART, part))!.values[PART_COST]),
        41.37,
      );
      const due = await w.made(
        DUE,
        { name: 'Floor', currency: 'CAD', how_many: '1' },
        { refit, customer: keeper },
      );
      const seen = await w.run(ana.actor, (view) =>
        w.world.runtime.operationGateway.previewLineFill(
          view,
          `${N}operation.${FILL}`,
          due,
        ),
      );
      const done = await w.invokeAs(ana, FILL, seen.input as never);
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      const [filled] = (done.capabilityResult as { lines: string[] }).lines;
      const typed = await w.made(
        `${DUE}_lines`,
        { line_number: '2', what: 'Work', unit_cost: '41.37', amount: '75' },
        { parent: due },
      );
      await give({ company: null, without: NO_COSTS });
      for (const line of [filled!, typed]) {
        const whole = (await w.get(ana, `${DUE}_lines`, line))!;
        assert.equal(Number(whole.values[BILLED_COST]), 41.37);
        const read = (await w.get(ben, `${DUE}_lines`, line))!;
        assert.ok(
          !(BILLED_COST in read.values),
          'the invoice tells what the item costs',
        );
        assert.ok(read.withheldFieldIds?.includes(BILLED_COST as never));
        assert.equal(read.values[BILLED], whole.values[BILLED]);
      }
      const { records } = await w.list(ben, `${DUE}_lines`);
      assert.equal(records.length, 2);
      assert.doesNotMatch(JSON.stringify(records), WORTH_SAID);
      assert.match(JSON.stringify(records), /"75(?:\.0+)?"/u);
    },
  );

  await w.admin.query(
    'ALTER DATABASE "' +
      new URL(w.world.databaseUrl).pathname.slice(1) +
      "\" SET north_star.isolated_document_demo = 'on'",
  );
  const app = await startComposedApplication({
    compiledApplication: release,
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: 'agent-world',
    documentDemoScanner: true,
  });
  try {
    // Starting the demo gives its people their first roles again.
    await neither();
    const get = async (who: Person, more: Record<string, string>) => {
      const answer = await fetch(
        `${app.baseUrl}/?${new URLSearchParams(more).toString()}`,
        { headers: { cookie: `northstar-demo-actor=${who.actor}` } },
      );
      return { status: answer.status, text: words(await answer.text()) };
    };
    const record = {
      surface: `${N}surface.${FIRING}_detail`,
      record: firing,
      [SCOPE(FIRING)]: COMPANY,
    };
    const lines = {
      surface: `${N}surface.${CHARGE}_list`,
      [`${N}parameter.${CHARGE}_list_legal_entity_scope`]: COMPANY,
    };
    const reportId = String(
      await w.run(ana.actor, (view) =>
        Promise.resolve(
          (
            view.projections.surface.payload as {
              surfaces: { surfaceId: string; label: string }[];
            }
          ).surfaces.find(({ label }) => label === REPORT)?.surfaceId,
        ),
      ),
    );
    for (const [name, where] of [
      ['the page of the record', record],
      ['the list of the lines', lines],
      ['its download', { ...lines, export: 'csv' }],
      [
        'a report',
        {
          surface: reportId,
          [`${N}parameter.${CHARGE}_list_legal_entity_scope`]: COMPANY,
        },
      ],
    ] as const)
      await t.test(`${name} says neither amount`, async () => {
        const all = await get(ana, where);
        assert.match(all.text, WORTH_SAID, `Ana reads no cost: ${all.text}`);
        assert.match(all.text, RATE_SAID, `Ana reads no rate`);
        const { text } = await get(ben, where);
        assert.doesNotMatch(text, WORTH_SAID);
        assert.doesNotMatch(text, RATE_SAID);
      });

    await t.test('nor does a printed paper', async () => {
      const { runtime } = app;
      const target = {
        surfaceId: record.surface,
        recordId: firing,
        companyId: COMPANY,
      };
      const as = <T>(
        who: Person,
        work: Parameters<typeof runtime.entry.run<T>>[1],
      ) =>
        runtime.entry.run(
          { headers: { cookie: `northstar-demo-actor=${who.actor}` } },
          work,
        );
      const template = (
        await w.admin.query<{ id: string }>(
          `SELECT app->'documentTemplatePointers'->0->>'templateId' AS id
             FROM platform.document_app($1,$2) AS app`,
          [w.tenant, w.environment],
        )
      ).rows[0]!.id;
      const make = (who: Person) => {
        const limit = documentDeadline();
        return as(who, (view) =>
          runtime.documents!.generate!(
            view,
            target,
            template,
            randomUUID(),
            limit.signal,
            limit,
            null,
          ),
        );
      };
      const open = async (
        who: Person,
        file: { linkId: string; versionId: string },
      ) => {
        let body = Buffer.alloc(0);
        await as(who, (view) =>
          runtime.documents!.read(
            view,
            target,
            file.linkId,
            file.versionId,
            (_, bytes) => {
              body = Buffer.from(bytes);
            },
          ),
        );
        return documentPdfText(body);
      };
      const file = await make(ana);
      const paper = await open(ana, file);
      assert.match(paper, WORTH_SAID);
      assert.match(paper, RATE_SAID);
      // It is made whole or not at all, in the words of today.
      await assert.rejects(make(ben), /value or source record is unavailable/u);
    });
  } finally {
    await app.close();
  }
});
