/**
 * FREIGHT-COST-1: "Costs on these bills can be added to stock" in Customize.
 * The member writes, on a supplier bill the owner built, two permissions given
 * by name only, two person-confirmed ledger operations and their Tasks; it is
 * refused anywhere else; the compiler refuses the operations off such a bill
 * or under a permission every "all" role would hold; the Builder's box, its
 * saved form and the scripted AI drafter give the same member.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';
import {
  normalizeApplicationPackage,
  STOCK_COST_ARGUMENTS,
  STOCK_COST_CAPABILITIES,
  stockCostDeclarationProblem,
  stockCostSentence,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { stockCostsKind } from '../../packages/customization/src/change-kinds/index.js';
import {
  additionSummary,
  additionTable,
  typedShares,
  unitCost,
} from '../../packages/postgres-provider/src/stock-cost-review.js';

type Json = Record<string, unknown>;
type Request = Parameters<customization.DraftingModel['next']>[0];
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Json;
const PARTY = 'northstar.app:entity.party';
const BILL = 'northstar.app:entity.custom_other_bill';
const terms = {
  target: PARTY,
  prefix: 'OB',
  paymentLabel: 'Money out',
  paymentPrefix: 'MO',
  applicationLabel: 'Pay a bill',
};
const settlement = (choice: object = {}) =>
  customization.draftSupplierSettlement(base, 'Other bill', {
    ...terms,
    ...choice,
  });
const parse = (input: unknown) => {
  const parsed = customization.parseCustomizationPatch(input);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed).slice(0, 400));
  return (parsed as { patch: customization.CustomizationPatch }).patch;
};
const apply = (chain: unknown[]) =>
  customization.applyCustomizationPatches(base, chain.map(parse));
const authoredBy = (chain: unknown[]) => {
  const applied = apply(chain);
  assert.equal(
    applied.status,
    'applied',
    JSON.stringify(applied).slice(0, 300),
  );
  return (applied as { authored: Json }).authored;
};
const member = { kind: 'declareStockCosts', entity: BILL };
const rows = (a: Json, key: string) => (a[key] ?? []) as Json[];

test('declareStockCosts writes two by-name rights, two confirmed operations and their Tasks', () => {
  const authored = authoredBy([settlement(), member]);
  for (const act of ['add', 'undo'] as const) {
    const own = `custom_other_bill_stock_cost_${act}`;
    const right = rows(authored, 'permissions').find(
      (p) => p.permissionId === `northstar.app:permission.${own}`,
    );
    assert.equal(right?.byNameOnly, true, `${act} is given by name only`);
    const op = rows(authored, 'operations').find(
      (o) => o.operationId === `northstar.app:operation.${own}`,
    );
    assert.equal(op?.confirmation, 'humanRequired');
    assert.deepEqual(op?.stockCost, {
      bindingVersion: 'stockCost/v1',
      act,
      entityId: BILL,
    });
    const page = rows(authored, 'surfaces').find(
      (s) => s.surfaceId === 'northstar.app:surface.custom_other_bill_detail',
    );
    const task = ((page?.composition as Json).actions as Json[]).find(
      (a) => a.actionId === `northstar.app:action.${own}`,
    );
    const bound = ((task?.steps as Json[])[0]!.bindings as Json[])
      .map((b) => b.path as string[])
      .filter((path) => path[0] === 'arguments')
      .map((path) => path[1]);
    assert.deepEqual(bound, STOCK_COST_ARGUMENTS[act]);
  }
  const compiled = normalizeApplicationPackage(authored as never);
  assert.equal(stockCostDeclarationProblem(compiled as never), null);
});

test('the approver reads what the new act does to the books, once', () => {
  const say = (from: unknown[], to: unknown[]) =>
    customization.renderReleaseDiff({
      diff: { changes: [] } as never,
      from: normalizeApplicationPackage(authoredBy(from)) as never,
      to: normalizeApplicationPackage(authoredBy(to)) as never,
      storage: [],
    }).text;
  const sentence =
    /“Add Other bill costs to stock” can move an amount an issued Other bill charged to an expense account into the cost of received goods\. .* goes to cost of sales\. .* never in a closed month\./u;
  assert.match(say([settlement()], [settlement(), member]), sentence);
  for (const chain of [[settlement()], [settlement(), member]])
    assert.doesNotMatch(say(chain, chain), sentence);
});

test('declareStockCosts is refused off a supplier bill the owner built, and twice', () => {
  const refusedWith = (chain: unknown[]) => {
    const result = apply(chain);
    assert.equal(result.status, 'refused');
    return result as { code: string; message: string };
  };
  for (const entity of [
    'northstar.app:entity.vendor_bill',
    'northstar.app:entity.custom_money_out',
    'northstar.app:entity.custom_other_bill_lines',
  ])
    assert.equal(
      refusedWith([settlement(), { ...member, entity }]).code,
      'CUSTOMIZE_STOCK_COSTS_INVALID',
      entity,
    );
  assert.match(
    refusedWith([settlement(), member, member]).message,
    /Other bill already adds its costs to stock/u,
  );
});

test('the compiler refuses the act on another record type, and a right every "all" role would hold', () => {
  const problem = (change: (pkg: Json) => void) => {
    const pkg = structuredClone(
      normalizeApplicationPackage(authoredBy([settlement(), member]) as never),
    ) as unknown as Json;
    change(pkg);
    return stockCostDeclarationProblem(pkg as never)?.subject;
  };
  const op = (pkg: Json, act: string) =>
    rows(pkg, 'operations').find(
      (o) => (o.stockCost as Json | undefined)?.act === act,
    )!;
  const add = 'northstar.app:operation.custom_other_bill_stock_cost_add';
  assert.equal(
    problem((pkg) => {
      (op(pkg, 'add').stockCost as Json).entityId =
        'northstar.app:entity.custom_money_out';
    }),
    add,
  );
  assert.equal(
    problem((pkg) => {
      delete rows(pkg, 'permissions').find(
        (p) =>
          p.permissionId ===
          'northstar.app:permission.custom_other_bill_stock_cost_add',
      )!.byNameOnly;
    }),
    add,
    'a role with all permissions would hold the right',
  );
  assert.equal(
    problem((pkg) => {
      op(pkg, 'undo').confirmation = 'none';
    }),
    'northstar.app:operation.custom_other_bill_stock_cost_undo',
  );
  assert.equal(
    problem((pkg) => {
      pkg.operations = rows(pkg, 'operations').filter(
        (o) => o !== op(pkg, 'undo'),
      );
    }),
    BILL,
    'an act without its undo',
  );
  assert.equal(new Set(Object.values(STOCK_COST_CAPABILITIES)).size, 2);
});

test('the Builder’s box, its saved form and the approval’s rebuild agree', () => {
  const plain = settlement();
  assert.deepEqual(
    settlement({ stockCosts: true })!.patches.slice(0, -1),
    plain!.patches,
    'without the box nothing changes',
  );
  const recorded = customization.preparePatchForRecording(
    parse(settlement({ stockCosts: true })),
  );
  const model = normalizeApplicationPackage(
    authoredBy([settlement({ stockCosts: true })]) as never,
  );
  const saved = customization.pinCompiledPostings(recorded, model as never);
  assert.deepEqual(customization.savedSupplierSettlement(base, saved), {
    label: 'Other bill',
    ...terms,
    stockCosts: true,
  });
  assert.equal(settlement({ stockCosts: 'yes' }), null);
});

test('declareStockCosts: the builder form and the AI drafter propose the same member', async () => {
  const targets = customization.customizationTargets(
    normalizeApplicationPackage(
      authoredBy([settlement()]) as never,
    ) as unknown as Parameters<typeof customization.customizationTargets>[0],
  );
  const offers = customization.changeKindOffers(stockCostsKind, targets);
  assert.deepEqual(offers, [{ entityId: BILL, label: 'Other bill' }]);
  const input = customization.changeKindFormInput(
    stockCostsKind,
    offers[0],
    {},
  );
  assert.deepEqual(input, member);
  const [built] = customization.changeKindMembers(
    stockCostsKind,
    input,
    targets,
  );
  const seen: Request[] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareStockCosts'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'declare-stock-costs',
      next(request) {
        seen.push(request);
        const answer = answers[seen.length - 1];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer
            ? [{ id: `c${String(seen.length)}`, ...answer }]
            : [],
        });
      },
    },
    'Let the freight on our other bills count in what the goods cost',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});

test('the review shows every line to the cent and the cost of one unit before and after', () => {
  const plan = {
    digest: '',
    currency: 'CAD',
    scale: 2,
    amount: '1000',
    date: '2026-12-22',
    stocked: '833',
    line: 2,
    account: '5200',
    accountLabel: 'Freight',
    split: 'value',
    lines: [
      {
        movement: 'a',
        quantity: '3',
        unit: 'EA',
        cost: '1000',
        share: '667',
        stocked: '500',
      },
      {
        movement: 'b',
        quantity: '2.5',
        unit: 'KG',
        cost: '500',
        share: '333',
        stocked: '333',
      },
    ],
    gone: [{ record: 'job', amount: '167' }],
  };
  const answer = {
    act: 'add' as const,
    words: { a: { item: 'Bolt', document: 'Arrivals GR-1' } },
  };
  assert.deepEqual(additionTable(answer as never, plan).rows, [
    [
      'Bolt, Arrivals GR-1',
      '3 EA',
      '10.00',
      '6.67',
      '16.67',
      '3.333333',
      '5.556667',
      '5.00',
      '1.67',
    ],
    [
      'Product not shown to you, Arrival not shown to you',
      '2.5 KG',
      '5.00',
      '3.33',
      '8.33',
      '2.00',
      '3.332',
      '3.33',
      '0.00',
    ],
  ]);
  assert.match(
    additionSummary(plan, { code: '5200', label: 'Freight', on: 'Job J-2' }),
    /CAD 10\.00 moves out of 5200 Freight for Job J-2 on 2026-12-22: CAD 8\.33 into stock and CAD 1\.67 into cost of sales/u,
  );
  // A charge booked on a record this person may not read says so; one on none says nothing.
  for (const [charge, words] of [
    [{ on: null }, 'Freight for a record not shown to you on'],
    [{}, 'Freight on'],
  ] as const)
    assert.ok(
      additionSummary(plan, {
        code: '5200',
        label: 'Freight',
        ...charge,
      }).includes(words),
    );
  assert.equal(unitCost(1n, '3', 0), '0.333333');
  assert.equal(unitCost(1200n, '4', 0), '300');
  assert.deepEqual(typedShares(['a', 'b'], '1.5; 2'), ['a=1.5', 'b=2']);
  for (const typed of ['1.5', '1;2;3', '1,5; 2', '-1; 2', ''])
    assert.equal(typedShares(['a', 'b'], typed), null, typed);
});

test('every refusal of the ledger is a sentence', () => {
  const sql = readFileSync(
    'db/migrations/0261_stock_cost_additions.sql',
    'utf8',
  );
  const codes = new Set(
    [...sql.matchAll(/'(stockCost\.[A-Za-z]+)(: %( %)?)?'/gu)].map(
      (m) => m[1]!,
    ),
  );
  codes.delete('stockCost.reviewChanged');
  // TAX-IN-COST-1 (0405) took this refusal out: no live function raises it.
  codes.delete('stockCost.taxed');
  assert.ok(codes.size > 20);
  for (const code of codes)
    assert.match(stockCostSentence(`${code}: 1 2`) ?? '', /\.$/u, code);
  assert.equal(stockCostSentence('ledger.unavailable'), null);
  assert.equal(
    stockCostSentence('stockCost.beforeCost: 2026-06-05 Carrier bill SB-7'),
    'The cost of Carrier bill SB-7 counts from 2026-06-05. Date this 2026-06-05 or later, or undo that cost, post this, and add it again.',
  );
  assert.match(
    stockCostSentence('stockCost.beforeCost: 2026-06-05 ')!,
    /^The cost added to these goods counts from 2026-06-05\./u,
  );
});

/** The lines of the last live body that are gone, each read: the same rule stands there again, with the added cents. */
const GONE = {
  ledger_claimed_origins: [],
  stock_book_merge: [
    "OR (SELECT (coalesce(sum(k.minor_delta),0),coalesce(sum(m.quantity_delta) FILTER (WHERE m.disposition='complete'),0))=(0,0)",
  ],
  // Its last look at what stays, and the declarations: `carries` is new.
  stock_books_receive_whole: [
    'original uuid; source platform.stock_accounting_outcomes; held text; entry uuid; ids uuid[]',
    'IF NOT shipping AND EXISTS (',
    'SELECT FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k',
    'GROUP BY m.item_id HAVING sum(m.quantity_delta)<0 OR sum(k.minor_delta)<0',
    'OR (sum(m.quantity_delta)=0 AND sum(k.minor_delta)<>0))',
    "THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF",
  ],
  stock_books_send_back: [
    'plan jsonb; legs jsonb; prov jsonb; total bigint; ids uuid[]; entry uuid; digest text; claim uuid; BEGIN',
    'IF NOT taking AND EXISTS (SELECT FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k',
    'GROUP BY m.item_id HAVING sum(m.quantity_delta)<0 OR sum(k.minor_delta)<0',
    'OR (sum(m.quantity_delta)=0 AND sum(k.minor_delta)<>0))',
    "THEN RAISE EXCEPTION 'stockAccounting.returnValue'; END IF",
  ],
  stock_ship_relief: [
    "sum(m.quantity_delta) FILTER (WHERE m.disposition<>'quantityOnly') OVER book_order AS running_q,",
    'sum(k.minor_delta) OVER book_order AS running_minor',
    'WINDOW book_order AS (PARTITION BY m.item_id ORDER BY m.effective_at,m.recorded_at,',
    `(CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN 'documentStock' ELSE m.effect END) COLLATE "C",`,
    `(CASE WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN m.transaction_id ELSE m.source_record_id END),m.source_line_id,m.effect COLLATE "C",m.movement_id)`,
    'count(*)=count(DISTINCT movement_id) AND count(DISTINCT currency)=1',
  ],
};

test('a function stated again for the added cents keeps every clause of its last live body', () => {
  const files = globSync('db/migrations/*.sql').sort();
  const mine = files.find((f) => f.endsWith('_stock_cost_additions.sql'))!;
  const bodies = (file: string) =>
    [
      ...readFileSync(file, 'utf8').matchAll(
        /CREATE (OR REPLACE )?(?:FUNCTION|VIEW)\s+north_star_internal\.(\w+)[\s\S]*?(?:AS (\$\w*\$)[\s\S]*?\3|\bAS\b[\s\S]*?;)/gu,
      ),
    ].map((m) => ({ again: !!m[1], name: m[2]!, body: m[0] }));
  const lines = (body: string) =>
    body
      .split('\n')
      .slice(1)
      .map((line) => line.replace(/\s+/gu, ' ').replace(/;$/u, '').trim())
      .filter(Boolean);
  const earlier = files.slice(0, files.indexOf(mine)).flatMap(bodies);
  const gone = Object.fromEntries(
    bodies(mine)
      .filter(({ again }) => again)
      .map(({ name, body }) => {
        // 0248 only renamed this one; its body is 0164's.
        const born = name.replace(/_receive_whole$/u, '_receive');
        const live = earlier
          .filter(
            (one) => one.name === born && !one.body.includes('receive_whole'),
          )
          .at(-1);
        assert.ok(live, `${name} replaces nothing`);
        const now = new Set(lines(body));
        return [name, lines(live.body).filter((line) => !now.has(line))];
      }),
  );
  assert.deepEqual(gone, GONE);
});
