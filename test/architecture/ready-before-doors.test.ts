/**
 * CLOSE-LIST-1: every door a press can go through, each with "asks" or "not
 * offered". A check on a press whose door does not ask would stand in the design
 * and hold nothing back, so such a press is refused when it is put there
 * (`readyPressRefusal`). A door that is new and stands on neither list fails this
 * test: say which it is, and let it ask before its press is offered.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { PRESSES_THAT_ASK } from '../../packages/canonical-model/src/ready-before.js';
import { BOOKING_CAPABILITY } from '../../packages/canonical-model/src/booking.js';
import { TIME_CAPABILITY } from '../../packages/canonical-model/src/time-clock.js';
import { WORK_LOG_CAPABILITY } from '../../packages/canonical-model/src/work-log.js';
import { INVENTORY_POSTING_CAPABILITY_ID } from '../../packages/postgres-provider/src/inventory-posting-service.js';
import { LEDGER_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/ledger-capability-executor.js';

const PROVIDER = 'packages/postgres-provider/src';
const code = (path: string) =>
  readFileSync(path, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/^\s*(?:\/\/|--).*$/gmu, '');
const files = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? files(join(directory, entry.name))
      : [join(directory, entry.name)],
  );
const holding = (paths: readonly string[], what: RegExp) =>
  paths
    .filter((path) => what.test(code(path)))
    .map((path) => path.split('/').at(-1)!)
    .sort();

/** Files of the provider that keep the receipt of a press themselves. */
const RECEIPTS: Readonly<Record<string, 'asks' | 'not offered'>> = {
  'postgres-trust-service.ts': 'asks',
  // Opens the transaction for the one above.
  'record-writer-transaction.ts': 'asks',
  // Receive, ship, count, return.
  'inventory-posting-service.ts': 'asks',
  'booking-capability-executor.ts': 'asks',
  'time-clock.ts': 'asks',
  'work-log.ts': 'asks',
};
/** Who calls the SQL that writes the evidence of a press by itself. Each asks in
 * the same transaction, right after it. */
const WRITERS =
  /platform\.(?:booking_apply|time_apply|labour_rate_apply|worklog_apply|time_own_clock_out)\(/u;
const WRITERS_CALLED_BY: Readonly<Record<string, RegExp>> = {
  'booking-capability-executor.ts': /\bsettlePress\(/u,
  // The booking of a unit that moves: asked with its movement, before the end.
  'inventory-posting-service.ts': /\bsettlePress\([\s\S]*\bsettlePress\(/u,
  // A step of another press, on its connection.
  'linked-step-runner.ts': /\bsettlePart\(/u,
  // Clocking out is never offered: a running clock can always be stopped.
  'time-clock.ts': /\bsettlePress\(/u,
  'work-log.ts': /\bsettlePress\(/u,
};
/** Migrations with SQL that writes the evidence of a press by itself. */
const IN_SQL: Readonly<Record<string, 'asks' | 'not offered'>> = {
  '0050_booking_commitments.sql': 'asks',
  '0053_booking_authority.sql': 'asks',
  '0059_booking_fulfilment.sql': 'asks',
  // Money a card has paid already is written down whatever stands open. Whoever
  // answers by a link, or signs, has no right to any list, so nobody could say
  // for them that it is empty: a move they make cannot wait.
  '0117_hosted_card_collection.sql': 'not offered',
  '0127_customer_link_decisions.sql': 'not offered',
  '0130_contract_signatures.sql': 'not offered',
  '0203_customer_decision_stock_moves.sql': 'not offered',
  '0133_time_entries.sql': 'asks',
  '0134_work_log.sql': 'asks',
  '0220_labour_rate_lines.sql': 'asks',
  '0264_record_holds.sql': 'not offered',
  '0398_time_rules.sql': 'asks',
};

test('every place that keeps the receipt of a press asks, or its presses are not offered', () => {
  assert.deepEqual(
    holding(
      files(PROVIDER).filter((path) => path.endsWith('.ts')),
      /\bwithIdempotentTransaction\(|\bwithIdempotentRecordWrite\(|INSERT INTO platform\.trust_action_invocations/u,
    ).filter((name) => name !== 'request-context.ts'),
    Object.keys(RECEIPTS).sort(),
  );
  assert.deepEqual(
    holding(
      files('db/migrations').filter((path) => path.endsWith('.sql')),
      /INSERT INTO platform\.trust_action_invocations/u,
    ),
    Object.keys(IN_SQL).sort(),
  );
});

test('whoever calls an engine that keeps its evidence in SQL asks right after it', () => {
  const called = files(PROVIDER).filter(
    (path) => path.endsWith('.ts') && WRITERS.test(code(path)),
  );
  assert.deepEqual(
    called.map((path) => path.split('/').at(-1)!).sort(),
    Object.keys(WRITERS_CALLED_BY).sort(),
  );
  for (const path of called)
    assert.match(code(path), WRITERS_CALLED_BY[path.split('/').at(-1)!]!, path);
});

test('a press that is offered belongs to an engine whose door asks', () => {
  const ledger = new Set(
    LEDGER_CAPABILITY_EXECUTOR_FACTORIES.map(
      ({ capabilityId }) => capabilityId,
    ),
  );
  // These keep their evidence themselves and are asked for above.
  const own = [
    BOOKING_CAPABILITY,
    INVENTORY_POSTING_CAPABILITY_ID,
    TIME_CAPABILITY,
    WORK_LOG_CAPABILITY,
  ];
  assert.deepEqual(
    Object.keys(PRESSES_THAT_ASK)
      .filter((capability) => !ledger.has(capability))
      .sort(),
    own.sort(),
  );
  assert.match(
    code(`${PROVIDER}/ledger-capability-executor.ts`),
    /\.executeIdempotentAcceptedMutation</u,
  );
});

test('the lists are asked in two places, and the kept answer follows the evidence', () => {
  const asking = files(PROVIDER)
    .filter((path) => path.endsWith('.ts'))
    .flatMap((path) =>
      [...code(path).matchAll(/\b(?:readyBeforeMove|asksOfPress)\(/gu)].map(
        ([call]) => `${path.split('/').at(-1)!} ${call}`,
      ),
    )
    .sort();
  assert.deepEqual(asking, [
    'module-runtime-interpreter.ts readyBeforeMove(',
    'postgres-trust-service.ts asksOfPress(',
    // Its own words, and for engines that keep their evidence themselves.
    'ready-before.ts asksOfPress(',
    'ready-before.ts asksOfPress(',
    'ready-before.ts readyBeforeMove(',
  ]);
  const service = code(`${PROVIDER}/trust/postgres-trust-service.ts`);
  const door = service.slice(
    service.indexOf('async executeIdempotentAcceptedMutation<'),
    service.indexOf('async recordNonAcceptedInvocation('),
  );
  const at = (text: string) => {
    const found = door.indexOf(text);
    assert.ok(found >= 0, text);
    return found;
  };
  assert.ok(at('asked.during(') < at('persistAcceptedEvidence('));
  assert.ok(at('persistAcceptedEvidence(') < at('asked.settle('));
  assert.ok(at('asked.settle(') < at('insertIdempotencyReceipt(client'));
});
