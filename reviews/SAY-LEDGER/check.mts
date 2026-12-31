/** READ-SAY-LEDGER: what the check says of the four designs, of the codes that I
 * found unstated, and of each option of a rule. Run it from the root:
 * `node --import tsx reviews/SAY-LEDGER/check.mts`. */
import {
  checkConfig,
  together,
} from '../../packages/canonical-model/src/config-check.js';
import { accountFor } from '../../packages/canonical-model/src/config-blocks-papers.js';
import { hireBase, type Row } from '../../test/helpers/company-rule-fixture.js';
import { bookkeeping } from '../../test/helpers/config-ledger-world.js';
import { kindOfAccount } from '../../test/helpers/config-papers.js';
import { entity } from '../../test/helpers/config-made-up.js';
import { DESIGNS, KINDS } from './designs.js';

const say = (words: string) => process.stdout.write(`${words}\n`);
const ofBench = (design: Row, kinds: readonly string[]) => {
  const { types, findings, hints, can } = checkConfig(design, {
    companies: [bookkeeping(kinds)],
  });
  return {
    types: [...types].filter(([one]) => one.includes('custom_bench')),
    findings: findings.filter((one) => /bench/u.test(JSON.stringify(one))),
    hints: hints.filter(({ subject }) => subject.includes('bench')),
    can: can.filter(({ act }) => act.actId.includes('bench')),
  };
};
for (const [name, design] of Object.entries(DESIGNS)) {
  const { types, findings, hints, can } = ofBench(design(), KINDS[name]!);
  say(`\n== ${name}`);
  for (const [one, verdict] of types)
    say(`${one.split('custom_')[1]!}: ${verdict}`);
  for (const one of findings)
    say(`  ${one.answer} ${one.question}: ${one.story} | ${one.cure}`);
  for (const { act, by } of can)
    if (/action/u.test(act.actId))
      say(`  can ${act.actId.split('custom_')[1]!}: ${by.join(', ')}`);
  for (const { subject, story } of hints)
    if (/below nothing|lines_/u.test(subject + story))
      say(`  hint ${subject.split('custom_')[1] ?? subject}: ${story}`);
}

say('\n== codes, anywhere in what is said of the act or of its type');
const base = hireBase();
/** Every account an act of the books asks for is there. */
const ACCOUNTS = [
  ['cash'],
  ['bank_fees', 'other_expense', 'other_income'],
  ['accumulated_depreciation'],
  ['expense', 'cost_of_sales', 'other_expense'],
  ['inventory_asset'],
  ['accrued_liability'],
].map((kinds) => accountFor(...kinds.map(kindOfAccount)));
const report = checkConfig(base, {
  companies: [bookkeeping([], { name: 'north', setUp: ACCOUNTS })],
});
const { acts } = together(base);
const POST = 'northstar.app:operation.bookkeeping_draft_post';
const at = (act: string) => `northstar.app:operation.bookkeeping_${act}`;
for (const [actId, codes] of [
  [
    `turnBack ${POST}`,
    [
      'bank.entryMatched',
      'bank.entryFinished',
      'fixedAsset.sourceCapitalized',
      'fixedAsset.sourceDisposed',
      'taxReturn.filedEntry',
      'ledger.reversalPosted',
    ],
  ],
  [at('bank_line_post'), ['ledger.beforeBooksStart', 'ledger.closedBooks']],
  [at('bank_deposit'), ['ledger.accountInactive', 'bank.accountNotBank']],
  [
    at('fixed_asset_register'),
    ['fixedAsset.accountRefused', 'fixedAsset.accountsNotSet'],
  ],
  [
    at('fixed_asset_run'),
    ['fixedAsset.accountRefused', 'fixedAsset.notPosted'],
  ],
] as const) {
  const act = acts.get(actId);
  const open = report.findings.filter(
    (one) => one.answer === 'notKnown' && one.entityId === act?.entityId,
  );
  say(
    `${actId}: ${act ? act.label : 'NOT THERE'}; its type is ${String(report.types.get(act!.entityId))}, of the act itself ${String(report.findings.filter(({ subject }) => subject === actId).length)} findings, it can be done: ${String(report.can.some((one) => one.act.actId === actId))}`,
  );
  for (const code of codes)
    say(
      `  ${code}: act ${String(JSON.stringify(act).includes(code))}, not known ${String(open.some((one) => JSON.stringify(one).includes(code)))}`,
    );
}
say(
  `journal, not known: ${report.findings
    .filter(
      ({ entityId }) => entityId === 'northstar.app:entity.bookkeeping_draft',
    )
    .map(({ subject, story }) => `${subject}: ${story}`)
    .join('\n   ')}`,
);

say('\n== options of a rule, one by one');
const rule = (one: Row) => (one.postingRules as Row[])[0]!;
for (const [name, from, work] of [
  ['as it is', 'R1', () => undefined],
  ['no way back', 'R1', (one: Row) => delete rule(one).reverseStepId],
  ['ended', 'R1', (one: Row) => (rule(one).retired = true)],
  [
    'a balance',
    'R1',
    (one: Row) => ((rule(one).legs as Row[])[1]!.amount = { kind: 'balance' }),
  ],
  [
    'a shop, not a job',
    'R2',
    (one: Row) => {
      one.ledgerDimensions = [
        {
          dimensionId: 'shop',
          entityId: entity('bench_repair'),
          label: 'Shop',
        },
      ];
      delete one.costObjects;
    },
  ],
] as const) {
  const design = structuredClone(DESIGNS[from]!());
  work(design);
  const { types, findings } = ofBench(design, KINDS[from]!);
  say(
    `${name}: ${types.map(([one, v]) => `${one.split('custom_')[1]!} ${v}`).join(', ')}${findings.map((one) => `\n   ${one.answer}: ${one.story}`).join('')}`,
  );
}
