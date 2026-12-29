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
  'inventory-posting-service.ts': 'not offered',
  'booking-capability-executor.ts': 'not offered',
  'time-clock.ts': 'not offered',
  'work-log.ts': 'not offered',
};
/** Migrations with SQL that writes the evidence of a press by itself. */
const IN_SQL: Readonly<Record<string, 'not offered'>> = {
  '0050_booking_commitments.sql': 'not offered',
  '0053_booking_authority.sql': 'not offered',
  '0059_booking_fulfilment.sql': 'not offered',
  // The online card, a customer's answer by a link, and a signature.
  '0117_hosted_card_collection.sql': 'not offered',
  '0127_customer_link_decisions.sql': 'not offered',
  '0130_contract_signatures.sql': 'not offered',
  '0203_customer_decision_stock_moves.sql': 'not offered',
  '0133_time_entries.sql': 'not offered',
  '0134_work_log.sql': 'not offered',
  '0220_labour_rate_lines.sql': 'not offered',
  '0264_record_holds.sql': 'not offered',
  '0398_time_rules.sql': 'not offered',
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

test('a press that is offered belongs to an engine whose door asks', () => {
  const ledger = new Set(
    LEDGER_CAPABILITY_EXECUTOR_FACTORIES.map(
      ({ capabilityId }) => capabilityId,
    ),
  );
  for (const capability of Object.keys(PRESSES_THAT_ASK))
    assert.ok(ledger.has(capability), `${capability} is offered elsewhere`);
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
