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
/**
 * SQL that writes on a table of records and keeps no receipt in the same file:
 * how many such statements, and what becomes of a stage they move. `asks`: the
 * press that runs them asks. `not offered`: an engine or the system moves it, and
 * no check can be put on that move. `no stage`: they write values, links, a choice
 * or the archive. Who adds one says here which it is.
 */
type Moving = readonly [
  statements: number,
  stage: 'asks' | 'not offered' | 'no stage',
];
const WRITES_RECORDS: Readonly<Record<string, Moving>> = {
  // The one state writer.
  'module-runtime-interpreter.ts': [5, 'asks'],
  // A paper that moves its own stock: the engine asks before its end.
  'document-stock.ts': [1, 'asks'],
  // The system readies and discards its own slips.
  'line-stock-draft.ts': [1, 'not offered'],
  // Orders, invoices, bills and payments, by the presses of their engines.
  'fulfillment-lifecycle.ts': [4, 'not offered'],
  'open-item-capability-executor.ts': [3, 'not offered'],
  'purchasing-order-lifecycle.ts': [2, 'not offered'],
  'settlement-capability-executor.ts': [1, 'not offered'],
  'billed-line-removal.ts': [1, 'no stage'],
  'fulfillment-projections.ts': [1, 'no stage'],
  'line-stock-hold.ts': [5, 'no stage'],
  'line-stock-owed.ts': [1, 'no stage'],
  'module-storage-materializer.ts': [2, 'no stage'],
  'received-quantity-projection.ts': [1, 'no stage'],
  // FIRST-STOCK-1: with what a line comes to once the day before is known.
  'stock-count-route.ts': [3, 'no stage'],
  // SETS-1: the parts of a set go into the archive with its line.
  'set-parts.ts': [1, 'no stage'],
  // Posting a journal, as it was written anew each time: through the common door.
  '0079_ledger_document_post.sql': [1, 'asks'],
  '0095_document_transition_occurrence.sql': [1, 'asks'],
  '0102_ledger_cost_objects.sql': [1, 'asks'],
  '0154_ledger_scheduled_reversals.sql': [1, 'asks'],
  '0317_supplier_tax.sql': [1, 'asks'],
  '0447_home_currency.sql': [1, 'asks'],
  // Balances and old months are the Post of the journal that was brought in.
  '0453_moving_over.sql': [1, 'asks'],
  '0302_credit_limit_closed.sql': [1, 'no stage'],
  // DOOR-2: what an app writes by itself. The record is in its first stage before
  // and after, or nothing of it is written.
  '0469_program_door.sql': [1, 'no stage'],
  // BILL-TWICE-CURE: asks whether a bill can be made void. It always raises, so
  // nothing it writes ever stands; the void of a person asks as before.
  '0517_void_asked.sql': [1, 'not offered'],
  // PARTS-2: the row of a thing is locked and keeps every value it has.
  '0527_part_rows.sql': [1, 'no stage'],
};
const WRITES_A_RECORD =
  /\bUPDATE\s+(?:ONLY\s+)?(?:north_star_module\.|\$\{|%I|%s|%\d\$I)/giu;

test('SQL that moves a stage without keeping a receipt asks, or its move is not offered', () => {
  const found: Record<string, number> = {};
  for (const path of [
    ...files(PROVIDER).filter((one) => one.endsWith('.ts')),
    ...files('db/migrations').filter((one) => one.endsWith('.sql')),
  ]) {
    const name = path.split('/').at(-1)!;
    const statements = code(path).match(WRITES_A_RECORD)?.length ?? 0;
    if (statements && !(name in RECEIPTS) && !(name in IN_SQL))
      found[name] = statements;
  }
  assert.deepEqual(
    found,
    Object.fromEntries(
      Object.entries(WRITES_RECORDS).map(([name, [count]]) => [name, count]),
    ),
    'say in WRITES_RECORDS whether the press asks before this moves a stage',
  );
  // What `asks` rests on, for each of them.
  assert.match(
    code(`${PROVIDER}/module-runtime-interpreter.ts`),
    /async function requireConditionsMet\([\s\S]{0,400}?await readyBeforeMove\(/u,
  );
  assert.match(
    code(`${PROVIDER}/inventory-posting-service.ts`),
    WRITERS_CALLED_BY['inventory-posting-service.ts']!,
  );
  const journal = 'northstar.ledger:capability.general_ledger';
  assert.ok(journal in PRESSES_THAT_ASK);
  assert.deepEqual(
    holding(
      files(PROVIDER).filter((path) => path.endsWith('.ts')),
      /platform\.ledger_apply_document_post\b/u,
    ),
    ['ledger-capability-executor.ts'],
  );
});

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
  const own = [BOOKING_CAPABILITY, TIME_CAPABILITY, WORK_LOG_CAPABILITY];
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
