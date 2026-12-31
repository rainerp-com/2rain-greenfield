import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

// BANK-MATCH-1: every reason an entry of the journal is written for, and whether it takes
// another one back. One that does nets with its first entry on an account that is matched
// with the bank (`bank_undone_pairs`), and is held back while that one is matched (the
// guard, or the act itself). A reason nobody answered here is red: answer it, and where it
// takes an entry back, write it into both functions of the last migration that has them, and
// where a record books it, into `bank_record_matched` too, which asks for one record alone.

/** How the pair is known, and what holds the undo back while the first is matched. */
const TAKES_BACK: Readonly<
  Record<
    string,
    {
      pair: string;
      held: 'guard' | 'its own act';
      /** Its two entries stand for no record: a deposit, a line, a step between companies. */
      noRecord?: true;
    }
  >
> = {
  'openItem.void': { pair: "'openItem.void'", held: 'guard' },
  'openItem.carryInVoid': { pair: "'openItem.carryInVoid'", held: 'guard' },
  'postingRule.reverse': { pair: "'postingRule.reverse'", held: 'guard' },
  'intercompany.reversal': {
    pair: "'intercompany.reversal'",
    held: 'guard',
    noRecord: true,
  },
  'bank.depositVoid': {
    pair: 'd.void_entry_id',
    held: 'its own act',
    noRecord: true,
  },
  'bank.postReversal': {
    pair: 'p.reversal_entry_id',
    held: 'its own act',
    noRecord: true,
  },
  'bank.differenceUndo': {
    pair: 's.undo_entry',
    held: 'its own act',
    noRecord: true,
  },
  // Its two entries name no record: the money that changed does, and a payment through the
  // account in between stands for its paper by its own entry (`openItem.void`).
  'currency.exchangeVoid': {
    pair: 'r.undo_from_entry',
    held: 'guard',
    noRecord: true,
  },
};
/** BOOKS-IN-1: they name what they take back by `reverses_entry_id`, as a journal that is
 * turned back does, and the guard holds them by it. */
const BY_THE_LINK = new Set([
  'opening.balancesBack',
  'opening.historyBackOut',
  'opening.historyOut',
]);
/** They take something back, and on accounts no bank sends a statement of: goods, months
 * of income or cost, wear, and what a rate did to what is owed. Their two entries stay two open amounts if ever listed. */
const NO_BANK_SHOWS_IT = new Set([
  'credit.void',
  'currency.monthEndBack',
  'fixedAsset.depreciationReversal',
  'recognition.reverse',
  'settlement.exchangeBack',
  'stock.companyMoveMirror',
  'stock.costWaitsBack',
  'stock.differenceMirror',
  'stock.finishUndone',
  'stock.fromOwnUse',
  'stock.ownUseMirror',
  'stock.return',
  'stock.shipmentMirror',
  'stock.shipmentPartReturn',
  'stock.supplierReturn',
  'stock.supplierTakeBack',
  'stock.takeBack',
]);
/** BOOKS-IN-1: the way back of a month of old books names no entry. It nets all the same: a
 * month nets with its own opposite, and its way back with the opposite of that. */
const NETS_BY_ITSELF = new Set(['opening.historyBack']);
const STANDS = new Set([
  'bank.deposit',
  'bank.difference',
  'bank.fee',
  'bank.interest',
  'credit.issue',
  'currency.exchange',
  'currency.monthEnd',
  'fixedAsset.depreciation',
  'fixedAsset.disposal',
  'intercompany.post',
  'openItem.carryIn',
  'openItem.issue',
  'opening.balances',
  'opening.history',
  'postingRule.post',
  'recognition.end',
  'recognition.run',
  'settlement.exchange',
  'stock.companyMove',
  'stock.costWaits',
  'stock.difference',
  'stock.finished',
  'stock.opening',
  'stock.ownUse',
  'stock.receipt',
  'stock.release',
  'stock.shipment',
  // TAX-BOXES-1: taken back by a reversal, which names its entry.
  'tax.returnFiled',
]);

const root = join(__dirname, '../..');
const migrations = readdirSync(join(root, 'db/migrations'))
  .filter((name) => name.endsWith('.sql'))
  .sort()
  .map((name) => readFileSync(join(root, 'db/migrations', name), 'utf8'));
const engines = readdirSync(join(root, 'packages/postgres-provider/src'))
  .filter((name) => name.endsWith('.ts'))
  .map((name) =>
    readFileSync(join(root, 'packages/postgres-provider/src', name), 'utf8'),
  );
/** The text of a function or trigger where it was last written. */
const last = (starts: RegExp, ends: string): string => {
  for (const text of [...migrations].reverse()) {
    const at = starts.exec(text);
    if (at) return text.slice(at.index, text.indexOf(ends, at.index));
  }
  throw new Error(`Not found: ${String(starts)}`);
};

test('every reason of an entry is known, and says whether it takes one back', () => {
  // Every name beside a reason, of whatever family; what the ledger refuses with is none.
  const said = new Set<string>();
  for (const text of [...migrations, ...engines])
    for (const line of text.split('\n'))
      if (/reason_?code|write_pair\(|reason := '/iu.test(line))
        for (const [, reason] of line.matchAll(
          /'((?!ledger\.)[a-z][A-Za-z]*\.[A-Za-z]+)'/gu,
        ))
          said.add(reason!);
  assert.ok(said.size > 25, 'the reasons were not found');
  assert.deepEqual(
    [...said].sort(),
    [
      ...Object.keys(TAKES_BACK),
      ...BY_THE_LINK,
      ...NETS_BY_ITSELF,
      ...NO_BANK_SHOWS_IT,
      ...STANDS,
    ].sort(),
  );
});

test('each one that takes an entry back nets with it, and is held back while it is matched', () => {
  const pairs = last(
    /CREATE (?:OR REPLACE )?FUNCTION north_star_internal\.bank_undone_pairs\(/u,
    '$$;',
  );
  const trigger = last(/CREATE TRIGGER bank_receipt_void_guard /u, ';');
  const ofRecord = last(
    /CREATE (?:OR REPLACE )?FUNCTION north_star_internal\.bank_record_matched\(/u,
    '$$;',
  );
  for (const [reason, { pair, held, noRecord }] of Object.entries(TAKES_BACK)) {
    assert.ok(pairs.includes(pair), `${reason} is no undone pair`);
    assert.equal(
      ofRecord.includes(pair),
      !noRecord,
      `${reason} is not answered for a record`,
    );
    if (held === 'guard')
      assert.ok(trigger.includes(`'${reason}'`), `${reason} is not held back`);
  }
  // A journal turned back has no reason of its own.
  assert.ok(pairs.includes('v.reverses_entry_id IS NOT NULL'));
  assert.ok(ofRecord.includes('v.reverses_entry_id IS NOT NULL'));
  assert.ok(trigger.includes('NEW.reverses_entry_id IS NOT NULL'));
});
