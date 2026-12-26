/** LOST-SAYS-1: a list of steps takes the diaries of its units where the one
 * order of locks has them (ADR-0094 point 9): inside `lockStepKeys`, which
 * takes them before the company. `lost-says-locks` proves that function with
 * two sessions; this holds that every list goes through it. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (name: string) =>
  readFileSync(`packages/postgres-provider/src/${name}.ts`, 'utf8');
const times = (text: string, what: string) => text.split(what).length - 1;

test('a list of steps takes the diary of each unit inside the keys, before the company, and nowhere else', () => {
  const source = read('module-runtime-interpreter');
  const from = source.indexOf('  async #lockStepList(');
  const list = source.slice(from, source.indexOf('\n  }\n', from));
  const keys = list.slice(
    list.indexOf('await lockStepKeys('),
    list.indexOf('\n      );\n', list.indexOf('await lockStepKeys(')),
  );
  assert.equal(times(list, 'platform.lock_record_allocations'), 1);
  assert.equal(times(keys, 'platform.lock_record_allocations'), 1);
  // The units it ends and those of the press it takes back, in one order.
  assert.match(
    keys,
    /booked\.map\(\(\{ unit \}\) => unit\), \.\.\.undone\.units\]/u,
  );
  const order = read('step-locks');
  const at = (what: string) => {
    assert.equal(times(order, what), 1, what);
    return order.indexOf(what);
  };
  assert.ok(at('await lockCharges?.();') < at('await lockUnits?.();'));
  assert.ok(
    at('await lockUnits?.();') < at('if (creates) await lockCompany();'),
  );
});
