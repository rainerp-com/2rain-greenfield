/**
 * SAY-LEDGER-CURE: no guard of the books is left out. For every act that is
 * stated: each trigger on the tables it writes, each refusal of the functions
 * it runs and each account it books on is stated, a hint, or “not known” by its
 * own name. It reads the database as it stands, so a new guard, or a new
 * refusal in an old one, is red here until somebody states it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkConfig,
  together,
} from '../../packages/canonical-model/src/config-check.js';
import { statedBooksActs } from '../../packages/canonical-model/src/config-blocks-books.js';
import { hireBase, type Row } from '../helpers/company-rule-fixture.js';
import {
  costs,
  guarded,
  ledgerDesign,
  repeating,
  splits,
  wages,
} from '../helpers/config-ledger.js';
import { bookkeeping } from '../helpers/config-ledger-world.js';
import {
  gapsOf as gapsIn,
  reachFrom,
  theDatabase,
  type Look,
  type Said,
  type Snapshot,
} from '../helpers/config-guards.js';
import { LEDGER, LOOKS, RULE_LOOKS } from '../helpers/config-ledger-guards.js';

const db = theDatabase();
const gapsOf = (from: Snapshot, look: Look, said: Said) =>
  gapsIn(from, look, said, LEDGER);
type Acts = ReturnType<typeof together>['acts'];
const saidOf = (design: Row, pick: (acts: Acts) => readonly string[]): Said => {
  const { acts } = together(design);
  const all = pick(acts).map((id) => acts.get(id)!);
  const types = new Set(all.map(({ entityId }) => entityId));
  return {
    stated: JSON.stringify(all.map(({ needs, inside }) => [needs, inside])),
    open: new Map(
      checkConfig(design, { companies: [bookkeeping([])] })
        .findings.filter(
          ({ answer, entityId }) =>
            answer === 'notKnown' && types.has(String(entityId)),
        )
        .map(({ subject, story }) => [subject, story]),
    ),
  };
};
const plain = repeating();
const acts = new Map(
  Object.keys(LOOKS).map((id) => [id, saidOf(plain, () => [id])] as const),
);
const RULES = ledgerDesign(guarded(), wages(), splits(), costs());
// Keep a later switch among the rules that can post. The other rules
// were switched on when made and do not need a later start date.
(RULES.postingRules as Row[]).find((rule) =>
  String(rule.sourceTypeId).endsWith('.custom_lamp_costs'),
)!.switchedOn = 'later';
const ofRules = (ends: RegExp) =>
  saidOf(RULES, (all) =>
    [...all.keys()].filter((id) => /custom_lamp/u.test(id) && ends.test(id)),
  );
const rules = {
  post: ofRules(/_action_(?:book|split_it)$/u),
  reverse: ofRules(/_action_undo$/u),
};

test('every act of the books that is stated stands in the list', () => {
  const { acts: all } = together(hireBase());
  for (const name of statedBooksActs()) {
    const op = (hireBase().operations as Row[]).find(({ effect }) =>
      String(
        ((effect as Row).capability as Row | undefined)?.targetId,
      ).endsWith(`:capability.${name}`),
    )!;
    assert.ok(all.has(String(op.operationId)), name);
    assert.ok(Object.hasOwn(LOOKS, String(op.operationId)), name);
  }
});

test('each refusal of every act is stated, a hint, or not known by its name', () => {
  for (const [id, look] of Object.entries(LOOKS))
    assert.deepEqual(gapsOf(db, look, acts.get(id)!), [], id);
  for (const does of ['post', 'reverse'] as const)
    assert.deepEqual(gapsOf(db, RULE_LOOKS[does], rules[does]), [], does);
});

test('the list says nothing that is not so any more', () => {
  for (const [id, look] of [
    ...Object.entries(LOOKS),
    ...Object.entries(RULE_LOOKS),
  ]) {
    const { codes } = reachFrom(db, look.runs);
    const said = acts.get(id)?.stated ?? rules[id as keyof typeof rules].stated;
    for (const code of [
      ...Object.values(look.unknown ?? {}).flatMap((all) => all.split(/\s+/u)),
    ]) {
      assert.ok(codes.has(code), `${id} does not meet ${code}`);
      assert.ok(!said.includes(`"${code}"`), `${id} states ${code}`);
    }
    // What is explained away is not stated as well: one of the two is wrong.
    assert.deepEqual(
      Object.keys(look.not ?? {}).filter((code) => said.includes(`"${code}"`)),
      [],
      id,
    );
  }
});

/** The database with one trigger more, or one refusal more in a function. */
const TABLES = {
  ledger_entries: `northstar.app:operation.bookkeeping_bank_line_post`,
  ledger_lines: `turnBack northstar.app:operation.bookkeeping_draft_post`,
  bank_deposits: `northstar.app:operation.bookkeeping_bank_deposit`,
  fixed_assets: `northstar.app:operation.bookkeeping_fixed_asset_register`,
} as const;
test('red: a new guard on one of these tables, and a new refusal in an old one', () => {
  for (const [relation, id] of Object.entries(TABLES)) {
    const more = {
      triggers: [
        ...db.triggers,
        {
          ...{ schema: 'platform', relation, name: 'lamp_guard' },
          definition: `CREATE TRIGGER lamp_guard BEFORE INSERT ON platform.${relation} FOR EACH ROW EXECUTE FUNCTION north_star_internal.lamp_guard()`,
        },
      ],
      routines: [
        ...db.routines,
        {
          name: 'lamp_guard',
          definition: `BEGIN RAISE EXCEPTION 'ledger.lampLit'; END`,
        },
      ],
    };
    assert.deepEqual(gapsOf(more, LOOKS[id]!, acts.get(id)!), [
      `a new guard: ${relation} lamp_guard (lamp_guard)`,
      'ledger.lampLit (lamp_guard) is told by nobody',
    ]);
  }
  const worse = {
    ...db,
    routines: [
      ...db.routines,
      {
        name: 'bank_receipt_void_guard',
        definition: `BEGIN RAISE EXCEPTION 'bank.lampLit: %', 1; END`,
      },
    ],
  };
  const turn = TABLES.ledger_lines;
  assert.deepEqual(gapsOf(worse, LOOKS[turn]!, acts.get(turn)!), [
    'bank.lampLit (bank_receipt_void_guard) is told by nobody',
  ]);
});

test('red: a new refusal that a function only answers, and another one raises', () => {
  // Since batch 304 “Set books start” raises what `ledger_start_held` answers.
  const id = 'northstar.app:operation.bookkeeping_books_start_set';
  const held = db.routines.find(({ name }) => name === 'ledger_start_held')!;
  assert.ok(reachFrom(db, LOOKS[id]!.runs).codes.has('ledger.booksStartUsed'));
  const more = {
    ...db,
    routines: [
      ...db.routines,
      { ...held, definition: `BEGIN RETURN 'ledger.lampLit'; END` },
    ],
  };
  assert.deepEqual(gapsOf(more, LOOKS[id]!, acts.get(id)!), [
    'ledger.lampLit (ledger_start_held) is told by nobody',
  ]);
});

test('red: a statement that is taken out again, and an account nobody asked about', () => {
  const without = (id: string, code: string) => {
    const said = acts.get(id)!;
    return gapsOf(db, LOOKS[id]!, {
      ...said,
      stated: said.stated.replaceAll(`"${code}"`, '""'),
    }).join('\n');
  };
  for (const [act, code] of [
    [TABLES.ledger_lines, 'bank.entryMatched'],
    [TABLES.ledger_lines, 'bank.entryFinished'],
    [TABLES.ledger_lines, 'fixedAsset.sourceCapitalized'],
    [TABLES.ledger_entries, 'ledger.beforeBooksStart'],
    [TABLES.bank_deposits, 'ledger.accountInactive'],
    [TABLES.bank_deposits, 'bank.entryUnknown'],
    [TABLES.fixed_assets, 'fixedAsset.accountRefused'],
  ] as const)
    assert.match(without(act, code), new RegExp(code, 'u'), act);
});
