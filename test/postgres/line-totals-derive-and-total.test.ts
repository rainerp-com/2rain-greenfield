// postgres-suite: postgres-228 (estimate 127 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { registeredSemanticQueryFromPinnedView } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { AMOUNT, h, l, NS, TOTAL } from '../helpers/line-totals-fixture.js';
import {
  arrange,
  canonical,
  outcome,
  withRental,
} from '../helpers/line-totals-suite.js';

test(
  'LINE-TOTALS-s1 derive: a line stores its rounded amount on create and update, refuses a sent amount, and the header currency is create-only',
  { timeout: 900_000 },
  async () => {
    await withRental('line-totals-derive', {}, async (world) => {
      const { contract, line, read } = arrange(world);
      const header = await contract();

      // Derived on create, read back by a plain GET: 1.5 x 0.33 = 0.495,
      // rounded half away from zero to 0.50.
      const first = await line(header.recordId, {
        days: '1.5',
        daily_rate: '0.33',
      });
      assert.equal(first.outcome, 'succeeded', JSON.stringify(first));
      assert.equal(
        canonical((await read(first.readBack!.recordId)).values[AMOUNT]),
        '0.5',
        'a line create did not derive its amount',
      );

      // A blank discount is priced as 0 (absentAs); 12.5% is applied exactly.
      const discounted = await line(header.recordId, {
        days: '1',
        daily_rate: '10',
        discount: '12.5',
      });
      assert.equal(discounted.outcome, 'succeeded');
      assert.equal(
        canonical(discounted.readBack!.values[AMOUNT]),
        '8.75',
        'the read-back lost the stored derived value',
      );

      // A rate-only update recomputes from the stored days (the merge).
      const updated = await world.invoke(
        'custom_rental_contract_lines_update',
        {
          recordId: first.readBack!.recordId,
          expectedRevision: first.readBack!.revision,
          patch: { [l('daily_rate')]: '0.5' },
        },
      );
      assert.equal(updated.outcome, 'succeeded', JSON.stringify(updated));
      assert.equal(
        canonical((await read(first.readBack!.recordId)).values[AMOUNT]),
        '0.75',
        'a rate-only update did not recompute the amount from the stored days',
      );

      // A caller-sent amount is refused as a field outside the writable set.
      const sent = await outcome(
        line(header.recordId, { days: '1', daily_rate: '1', amount: '999' }),
      );
      assert.match(
        sent,
        /^MODULE_FIELD_UNSUPPORTED operation input contains a field outside its writable set/u,
        'a caller-sent derived amount was accepted',
      );

      // An amount that does not fit its field refuses by name, never 22003.
      const overflow = await outcome(
        line(header.recordId, {
          days: '999999999',
          daily_rate: '999999999',
        }),
      );
      assert.match(
        overflow,
        /^MODULE_DERIVED_VALUE_OVERFLOW /u,
        'an overflowing derived amount was not refused by name',
      );

      // Q2, declared as validations on the operands: a discount above 100
      // and a negative rate (stored-currency money against zero) refuse.
      const discount = await outcome(
        line(header.recordId, {
          days: '1',
          daily_rate: '1',
          discount: '150',
        }),
      );
      assert.match(
        discount,
        /Use a discount from 0 to 100\./u,
        'a 150% discount was accepted',
      );
      const negative = await outcome(
        line(header.recordId, { days: '1', daily_rate: '-1' }),
      );
      assert.match(
        negative,
        /The daily rate cannot be negative\./u,
        'a negative stored-currency rate was accepted',
      );

      // The header currency is create-only: an update naming it is refused.
      const currency = await outcome(
        world.invoke('custom_rental_contract_update', {
          recordId: header.recordId,
          expectedRevision: header.revision,
          patch: { [h('currency')]: 'CAD' },
        }),
      );
      assert.match(
        currency,
        /^MODULE_FIELD_UNSUPPORTED operation input contains a field outside its writable set/u,
        'a create-only currency was changed on update',
      );
      const renamed = await world.invoke('custom_rental_contract_update', {
        recordId: header.recordId,
        expectedRevision: header.revision,
        patch: { [h('name')]: 'Summer hire' },
      });
      assert.equal(renamed.outcome, 'succeeded', JSON.stringify(renamed));
    });
  },
);

test(
  'LINE-TOTALS-s1 total: the header get reads the sum of its live lines, absent with an unpriced line, per company, and withheld without the line read',
  { timeout: 900_000 },
  async () => {
    await withRental('line-totals-total', {}, async (world, pool) => {
      const { contract, line, lifecycle, header, get } = arrange(world);
      const north = await contract();
      const other = await contract(COMPANY, 'USD', 'Autumn hire');
      for (const values of [
        { days: '1.5', daily_rate: '0.33' },
        { days: '1', daily_rate: '10', discount: '12.5' },
      ]) {
        const created = await line(north.recordId, values);
        assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
      }
      // Another contract's line of the same company.
      assert.equal(
        (await line(other.recordId, { days: '7', daily_rate: '100' })).outcome,
        'succeeded',
      );
      assert.equal(
        canonical((await header(north.recordId)).values[TOTAL]),
        '9.25',
        "the total counted another record's lines or missed its own",
      );
      // An empty contract totals a typed zero.
      assert.equal(
        canonical((await header((await contract()).recordId)).values[TOTAL]),
        '0',
      );

      // One unpriced live line makes the total ABSENT, never a partial sum.
      const unpriced = await line(north.recordId, { days: '2' });
      assert.equal(unpriced.outcome, 'succeeded', JSON.stringify(unpriced));
      const absent = await header(north.recordId);
      assert.ok(Object.hasOwn(absent.values, TOTAL));
      assert.equal(
        absent.values[TOTAL],
        null,
        'an unpriced line did not make the total absent',
      );
      // Archived, it is left out again.
      const archived = await lifecycle('archive', unpriced.readBack!);
      assert.equal(archived.outcome, 'succeeded', JSON.stringify(archived));
      assert.equal(
        canonical((await header(north.recordId)).values[TOTAL]),
        '9.25',
        'an archived line was counted in the total',
      );

      // Two companies in the SAME tenant and environment.
      const south = randomUUID();
      const southCreated = await world.invoke('legal_entity_create', {
        recordId: south,
        values: {
          [`${NS}:field.legal_entity_code`]: 'SOUTH',
          [`${NS}:field.legal_entity_name`]: 'South',
          [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
          [`${NS}:field.legal_entity_is_default`]: false,
        },
      });
      assert.equal(southCreated.outcome, 'succeeded');
      const southern = await contract(south);
      assert.equal(
        (await line(southern.recordId, { days: '9', daily_rate: '999' }, south))
          .outcome,
        'succeeded',
      );
      assert.equal(
        canonical((await header(southern.recordId, south)).values[TOTAL]),
        '8991',
      );
      assert.equal(
        canonical((await header(north.recordId)).values[TOTAL]),
        '9.25',
        "another company's line counted in the total",
      );
      // A North-scoped principal is refused South's contract and its total.
      const { tenantId, environmentId } = world.runtime.identity;
      const narrowed = await pool.query(
        'UPDATE platform.current_policy_memberships SET legal_entity_id=$3 WHERE (tenant_id,environment_id)=($1,$2) AND legal_entity_id IS NULL AND revoked_at IS NULL',
        [tenantId, environmentId, COMPANY],
      );
      assert.ok(narrowed.rowCount);
      const crossed = await outcome(
        get('custom_rental_contract', southern.recordId, south),
      );
      assert.doesNotMatch(crossed, /8991/u, "South's total reached North");
      assert.match(crossed, /SEMANTIC_QUERY_POLICY_DENIED|"records":\[\]/u);

      // Without the lines' read the total is WITHHELD and the header answered.
      const { permissionId } = await world.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        (view) =>
          Promise.resolve(
            registeredSemanticQueryFromPinnedView(
              view,
              `${NS}:query.custom_rental_contract_lines_list`,
            )!,
          ),
      );
      const removed = await pool.query(
        `DELETE FROM platform.current_policy_permission_grants
          WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3`,
        [tenantId, environmentId, permissionId],
      );
      assert.ok(removed.rowCount);
      const withheld = await header(north.recordId);
      assert.equal(withheld.values[h('name')], 'Spring hire');
      assert.ok(
        !Object.hasOwn(withheld.values, TOTAL) &&
          JSON.stringify(withheld.withheldFieldIds) === JSON.stringify([TOTAL]),
        `a total over lines the reader cannot see was not withheld: ${JSON.stringify(withheld)}`,
      );
    });
  },
);
