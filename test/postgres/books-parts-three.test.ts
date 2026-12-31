// postgres-suite: postgres-859 (estimate 130 s)
/**
 * BOOKS-PARTS-1 on PostgreSQL, as the owner says it is done: one company adds
 * the bank alone, one the assets alone, one nothing. Each sees its own part on
 * its own pages, in the menu, in the search and in what the assistant is offered,
 * and the third one's pages are byte for byte those of a design that knows no
 * part and never had the books.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  unplacedThings,
  withTheirRecords,
} from '../../packages/canonical-model/src/placed-things.js';
import { pinnedCatalog } from '../../packages/operations-agent/src/catalog.js';
import { COMPANY } from '../agent/agent-world.js';
import { calledAct } from '../helpers/books-act-press.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import {
  withMonthlyBooks,
  type MonthlyBooksWorld,
} from '../helpers/monthly-books-world.js';
import { addTo, partOn, withoutBooks } from '../helpers/no-books-design.js';

type Design = Record<string, unknown>;
const BANK = [
  calledAct('depositReceipts'),
  calledAct('voidDeposit'),
  calledAct('startReconciliation'),
  calledAct('matchBankLines'),
  calledAct('postBankLine'),
  calledAct('completeReconciliation'),
  calledAct('reopenReconciliation'),
  calledAct('discardReconciliation'),
];
const ASSETS = [
  calledAct('chooseAssetAccounts'),
  calledAct('putAssetInService'),
  calledAct('depreciateAssets'),
  calledAct('disposeOfAsset'),
];
const BEGIN = [calledAct('setBooksStart'), calledAct('putAccount')];
const OTHERS = [
  calledAct('setUpChart'),
  calledAct('closeBooks'),
  calledAct('setUpStockBooks'),
  calledAct('recognizeOverTime'),
  calledAct('postBetweenCompanies'),
];
const operations = (view: Parameters<typeof pinnedCatalog>[0]) =>
  pinnedCatalog(view)
    .operations.map(({ operationId }) => operationId)
    .filter((one) => one.includes('bookkeeping_'))
    .map((one) => one.split('bookkeeping_')[1]!);

/** Somebody who holds every right there is looks at the company. */
async function sees(
  w: MonthlyBooksWorld,
  shown: readonly string[],
  hidden: readonly string[],
) {
  await booksGaps(w).holds('buyer', null);
  // The assets' own rights are in no role until an owner names them.
  await w.pool.query(
    `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
     SELECT r.tenant_id,r.environment_id,r.role_id,g.p||n,g.r FROM platform.current_policy_roles r,
            unnest(ARRAY['configure','depreciate','dispose']) n,
            (VALUES ('northstar.app:permission.bookkeeping_fixed_asset_','northstar.app:entity.legal_entity'),
                    ('northstar.ledger:permission.assets_','northstar.ledger:capability.fixed_assets')) g(p,r)
      WHERE r.role_key LIKE 'part-%'`,
  );
  const page = await w.visit(
    w.recordUrl('legal_entity', COMPANY),
    undefined,
    'buyer',
  );
  assert.equal(page.status, 200);
  for (const label of shown)
    assert.equal(page.html.split(`>${label}<`).length - 1, 1, label);
  for (const label of hidden)
    assert.ok(!page.html.includes(`>${label}<`), label);
  assert.doesNotMatch(page.html, /bookkeeping_draft|Trial balance/u);
  const found = await w.visit(
    `${w.app.baseUrl}/?find=${encodeURIComponent('Journal')}`,
    undefined,
    'buyer',
  );
  assert.doesNotMatch(found.html, /bookkeeping_draft/u);
  return w.app.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=buyer' } },
    (view) => Promise.resolve(operations(view)),
  );
}
const company = (
  name: string,
  design: Design,
  work: (w: MonthlyBooksWorld) => Promise<void>,
) => withMonthlyBooks(name, [], work, { authored: design });

test('a company with the bank alone', { timeout: 300_000 }, () =>
  company(
    'books-three-bank',
    addTo(withoutBooks(), partOn('bank', 'legal_entity')),
    async (w) => {
      const offered = await sees(
        w,
        [...BEGIN, ...BANK],
        [...ASSETS, ...OTHERS],
      );
      assert.ok(offered.includes('bank_deposit'));
      assert.ok(!offered.some((one) => one.startsWith('fixed_asset')));
    },
  ),
);

test('a company with the assets alone', { timeout: 300_000 }, () =>
  company(
    'books-three-assets',
    addTo(withoutBooks(), partOn('fixed_assets', 'legal_entity')),
    async (w) => {
      const offered = await sees(
        w,
        [...BEGIN, ...ASSETS],
        [...BANK, ...OTHERS],
      );
      assert.ok(!offered.some((one) => one.startsWith('bank_')));
    },
  ),
);

/** What differs between two installs of anything, and nothing else. */
const bare = (html: string) =>
  html
    .replace(/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gu, 'ID')
    .replace(/[0-9a-f]{64}/gu, 'HASH')
    .replace(/http:\/\/127\.0\.0\.1:\d+/gu, 'HOST');
const PAGES = [
  '/',
  '/?surface=northstar.app:surface.legal_entity_list',
  `/?surface=northstar.app:surface.legal_entity_detail&record=${COMPANY}`,
  '/?surface=northstar.app:surface.legal_entity_form',
  '/?surface=northstar.app:surface.item_list',
  '/?surface=northstar.app:surface.item_form',
  '/?surface=northstar.app:surface.party_list',
  '/?surface=northstar.app:surface.stock_count_list',
  '/?surface=northstar.app:surface.inventory_transaction_list',
  '/?find=Journal',
];

test(
  'a company with nothing has the pages of one that never heard of the books',
  { timeout: 600_000 },
  async () => {
    const nothing = withoutBooks();
    const closed = withTheirRecords(nothing, unplacedThings(nothing));
    const { placedThings: _none, ...never } = nothing;
    void _none;
    for (const [key, idOf] of [
      ['operations', 'operationId'],
      ['queries', 'queryId'],
      ['surfaces', 'surfaceId'],
      ['entities', 'entityId'],
      ['fields', 'fieldId'],
      ['relations', 'relationId'],
      ['stateMachines', 'machineId'],
    ] as const)
      never[key] = (never[key] as Design[]).map((one) => {
        if (!closed.has(String(one[idOf]))) return one;
        // A page that is gone has no place in the menu, an act no engine.
        const { workspace: _place, documentPosting: _post, ...rest } = one;
        void [_place, _post];
        return { ...rest, lifecycle: 'retired' };
      });
    const pagesOf = async (name: string, design: Design) => {
      const pages: string[] = [];
      await company(name, design, async (w) => {
        for (const page of PAGES) {
          const { status, html } = await w.visit(w.app.baseUrl + page);
          assert.equal(status, 200, page);
          assert.doesNotMatch(html, /bookkeeping_|Journal draft/u, page);
          pages.push(bare(html));
        }
        const offered = await w.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          (view) => Promise.resolve(operations(view)),
        );
        assert.deepEqual(offered, []);
      });
      return pages;
    };
    const now = await pagesOf('books-three-none', nothing);
    const before = await pagesOf('books-three-never', never);
    for (const [at, page] of PAGES.entries())
      assert.equal(now[at], before[at], page);
  },
);
