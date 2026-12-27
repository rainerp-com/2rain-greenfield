// postgres-suite: postgres-765 (estimate 230 s)
/**
 * RECORD-PARTS-1 on PostgreSQL: on a part its company placed, a missing right is
 * said, never told as nothing. A repair with 120.00 of parts and 150.00 of
 * income in the books and two hours at 40.00 (80.00) comes to -50.00; another
 * repair has nothing at all. Whoever may not read the ledger, or not the time,
 * reads the same words on both, and a page nobody arranged says nothing new.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { renderSurfaceRuntimeWithData } from '../../apps/web/src/surface-runtime.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { COST_SOURCES } from '../../packages/canonical-model/src/cost-object-source.js';
import {
  CORRECTED_COLUMNS,
  CORRECTED_SOURCE,
  TIME_COLUMNS,
  TIME_SOURCE,
} from '../../packages/canonical-model/src/time-entries-source.js';
import {
  customPermissionBindings,
  layoutCommand,
} from '../../packages/customization/src/index.js';
import { knownForPages } from '../../packages/customization/src/known-for-page.js';
import { COMPANY, NS, type DemoActor } from '../agent/agent-world.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { layoutOf } from '../helpers/fill-form-fixture.js';
import {
  labourCostAuthored,
  labourCostChain,
  readApp,
} from '../helpers/labour-cost-fixture.js';
import { repairOrderId } from '../helpers/time-clock-fixture.js';
import {
  ENTRIES_PERMISSION,
  REPAIR,
  SCOPE,
  timeWorld,
  type TimeWorld,
} from '../helpers/time-clock-world.js';

const PAGE = `${NS}:surface.${REPAIR}_detail`;
const LEDGER = 'northstar.ledger:permission.journal_read';
type Columns = readonly { readonly columnId: string }[];
const entry = (source: string, columns: Columns) => ({
  source,
  show: 'table' as const,
  columns: columns.map(({ columnId }) => ({ columnId })),
});
const cost = (of: keyof typeof COST_SOURCES) =>
  entry(COST_SOURCES[of].sourceId, COST_SOURCES[of].columns);
/** Each kind of cost in a part of its own: none hides behind another. */
const COSTS = Object.keys(COST_SOURCES) as (keyof typeof COST_SOURCES)[];
const PARTS = [
  {
    label: 'How did it go',
    entries: [entry(TIME_SOURCE, TIME_COLUMNS), cost('margin')],
  },
  { label: 'Put right', entries: [entry(CORRECTED_SOURCE, CORRECTED_COLUMNS)] },
  ...COSTS.map((of) => ({ label: `Cost ${of}`, entries: [cost(of)] })),
];

function release(arranged: boolean) {
  const base = readApp();
  const chain = [...labourCostChain(base)];
  if (arranged)
    for (const part of PARTS) {
      const authored = labourCostAuthored(base, chain) as Record<
        string,
        unknown
      > & { surfaces: { surfaceId: string }[] };
      const known = knownForPages(authored)(
        authored.surfaces.find(({ surfaceId }) => surfaceId === PAGE) as never,
      );
      chain.push(
        layoutCommand(
          { ...layoutOf(authored, PAGE, 'detail'), known },
          { action: 'addPart', part },
        ) as never,
      );
    }
  const authored = labourCostAuthored(base, chain);
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled') as Record<
      string,
      unknown
    >,
    authored,
    customPermissionBindings(authored),
  );
}

/** Ana holds the right by a role of her own; nobody else has it any more. */
async function hersAlone(w: TimeWorld, permission: string, resource: string) {
  const at = [w.tenant, w.environment];
  await w.admin.query(
    `UPDATE platform.current_policy_permission_grants SET revoked_at=statement_timestamp()
      WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3) AND revoked_at IS NULL`,
    [...at, permission],
  );
  const role = randomUUID();
  await w.admin.query(
    'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
    [...at, role, `hers-${role}`],
  );
  await w.admin.query(
    'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,$4,$5)',
    [...at, role, permission, resource],
  );
  await w.admin.query(
    'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)',
    [...at, w.ana.principal, role, COMPANY],
  );
}

/** 120.00 of parts and 150.00 of income on the repair, as the books hold them. */
async function post(w: TimeWorld, recordId: string) {
  const db = await w.admin.connect();
  try {
    await db.query(
      "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
      [w.tenant, w.environment, w.ana.principal],
    );
    await db.query('SELECT north_star_internal.ledger_provision_company($1)', [
      COMPANY,
    ]);
    await db.query(
      "SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')",
      [COMPANY],
    );
    const account: Record<string, string> = {};
    for (const kind of ['cash', 'revenue', 'cost_of_sales']) {
      account[kind] = randomUUID();
      await db.query(
        'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
        [
          COMPANY,
          account[kind],
          String(1000 * (1 + Object.keys(account).length)),
          `northstar.ledger:role.${kind}`,
          kind,
        ],
      );
    }
    const costObject = {
      dimensionId: 'costObject',
      entityId: repairOrderId,
      recordId,
    };
    for (const [debit, credit, amount] of [
      ['cost_of_sales', 'cash', 12_000],
      ['cash', 'revenue', 15_000],
    ] as const)
      await db.query(
        `SELECT north_star_internal.ledger_write_entry((SELECT release_id FROM platform.active_release_pointers
           WHERE (tenant_id,environment_id)=($1,$2)),$3,'manual','{"civil":"2026-03-01"}','CAD',$4,$5,NULL)`,
        [
          w.tenant,
          w.environment,
          COMPANY,
          JSON.stringify(
            [
              { of: debit, side: 'D' },
              { of: credit, side: 'C' },
            ].map(({ of, side }) => ({
              accountId: account[of],
              side,
              amount,
              ...(of !== 'cash' && { costObject }),
            })),
          ),
          { operationReceiptId: randomUUID(), entryOrdinal: 1 },
        ],
      );
  } finally {
    db.release(true);
  }
}

/** Every part of the page with its words, by its heading. */
async function partsOf(w: TimeWorld, actor: DemoActor, recordId: string) {
  const page = await w.run(actor, (view) =>
    renderSurfaceRuntimeWithData(
      view,
      `/?${new URLSearchParams({
        surface: PAGE,
        record: recordId,
        [SCOPE(REPAIR)]: COMPANY,
      }).toString()}`,
      w.world.runtime as never,
    ),
  );
  assert.equal(page.statusCode, 200, page.html.slice(0, 500));
  return Object.fromEntries(
    page.html
      .split(/(?=<section )/u)
      .filter((one) => one.includes('data-record-part='))
      .map((one) => {
        const [, title = '', rest = ''] =
          /<h2>(.*?)<\/h2>([\s\S]*?)<\/section>/u.exec(one) ?? [];
        return [
          title,
          rest
            .replaceAll(/<[^>]*>/gu, ' ')
            .replaceAll(/\s+/gu, ' ')
            .trim(),
        ];
      }),
  );
}

/** Two repairs: one with two hours at 40.00 and postings, one with nothing. */
async function repairs(w: TimeWorld) {
  await w.link(w.ana);
  await w.link(w.ben);
  const full = await w.record(REPAIR, 'Boiler');
  const none = await w.record(REPAIR, 'Empty');
  await w.clock('2031-05-06T07:00:00Z');
  const rated = await w.invoke(w.ana.actor, `${REPAIR}_set_rate`, {
    recordId: full,
    arguments: {
      workerRecordId: w.ben.worker,
      effectiveFrom: '2031-05-01',
      rate: '40.00',
      currency: 'CAD',
    },
  });
  assert.equal(rated.outcome, 'succeeded', JSON.stringify(rated));
  await w.clock('2031-05-06T08:00:00Z');
  const { entryId } = await w.clockIn(w.ben, REPAIR, full);
  await w.clock('2031-05-06T10:00:00Z');
  await w.clockOut(w.ben, REPAIR, full, String(entryId), 1);
  await w.clock('2031-05-06T12:00:00Z');
  await post(w, full);
  return { full, none };
}
const NO = 'Not shown to you.';
const FIGURES = /120|150|80\.00|50\.00|0\.00 |CAD/u;

test('placed parts: who may not read the ledger, or not the time, is told so in the same words, with and without anything posted', async (t) => {
  const w = await timeWorld('record-parts-rights', release(true));
  const { full, none } = await repairs(w);
  await hersAlone(w, LEDGER, 'northstar.ledger:capability.journal');

  await t.test('Ana reads 2.00 h and -50.00', async () => {
    const seen = await partsOf(w, 'manager', full);
    assert.match(seen['How did it go']!, /2\.00 h/u);
    assert.match(seen['How did it go']!, /-50\.00/u);
    for (const words of Object.values(seen)) assert.notEqual(words, NO);
    // Nothing is held back from her where there is nothing either.
    for (const words of Object.values(await partsOf(w, 'manager', none)))
      assert.doesNotMatch(words, /Not shown to you\./u);
  });

  await t.test(
    'Ben, without the ledger: his hours, and “Not shown to you.” for every cost',
    async () => {
      const [seen, empty] = [
        await partsOf(w, 'buyer', full),
        await partsOf(w, 'buyer', none),
      ];
      assert.match(seen['How did it go']!, /2\.00 h .*Not shown to you\.$/u);
      assert.match(
        empty['How did it go']!,
        /No time recorded yet\. Not shown to you\.$/u,
      );
      for (const of of COSTS) {
        assert.equal(seen[`Cost ${of}`], NO, of);
        assert.equal(empty[`Cost ${of}`], NO, of);
      }
      for (const words of [...Object.values(seen), ...Object.values(empty)])
        assert.doesNotMatch(words, FIGURES);
      // He may read the time: that nothing was put right is not held back.
      assert.equal(seen['Put right'], undefined);
    },
  );

  await t.test(
    'Ben, without the Time read as well: not one word tells the two repairs apart',
    async () => {
      await hersAlone(w, ENTRIES_PERMISSION(REPAIR), repairOrderId);
      const seen = await partsOf(w, 'buyer', full);
      assert.equal(seen['How did it go'], `${NO} ${NO}`);
      assert.equal(seen['Put right'], NO);
      assert.deepEqual(seen, await partsOf(w, 'buyer', none));
      assert.match(
        (await partsOf(w, 'manager', full))['How did it go']!,
        /2\.00 h/u,
      );
    },
  );
});

test('a page nobody arranged says nothing new to who holds neither right', async () => {
  const w = await timeWorld('record-parts-rights-default', release(false));
  const { full } = await repairs(w);
  await hersAlone(w, LEDGER, 'northstar.ledger:capability.journal');
  await hersAlone(w, ENTRIES_PERMISSION(REPAIR), repairOrderId);
  const hers = Object.values(await partsOf(w, 'manager', full)).join(' ');
  assert.match(hers, /2\.00 h/u);
  assert.match(hers, /-50\.00/u);
  for (const words of Object.values(await partsOf(w, 'buyer', full))) {
    assert.doesNotMatch(words, /Not shown to you\./u);
    assert.doesNotMatch(words, /2\.00 h|-50\.00/u);
  }
});
