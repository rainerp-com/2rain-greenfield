// postgres-suite: postgres-870 (estimate 120 s)
/**
 * RECORD-TREE-6 on PostgreSQL: what is a role's own passes down a tree. Every
 * statement of the rule is asked the same questions: the list, the record, the
 * question before an act, the database's own statement and its copy for a page
 * of links. The types are a made-up shore's (`role-tree-types.ts`).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { entity, link } from '../helpers/record-tree-types.js';
import { linkLaterPages } from '../helpers/link-later-world.js';
import { engineGateway, placedButton } from '../helpers/engine-press.js';
import { names } from '../helpers/role-reads-world.js';
import {
  CABIN,
  keeps,
  NOOK,
  PIECES,
  PORTER,
  PRICE,
  SECRET,
  TRINKET,
  DUNE,
  WARDEN,
} from '../helpers/role-tree-types.js';
import { roleTreeWorld } from '../helpers/role-tree-world.js';
import { COMPANY } from '../agent/agent-world.js';

/** Both roles may do all that Ana may; only what they are kept from differs. */
const custom = () => true;
const table = (of: string) =>
  `north_star_module."${physicalNameFor('table', entity(of))}"`;
const column = (of: string, at: string) =>
  `"${physicalNameFor('column', `${link(`${of}_${at}`)}/target-record-id`)}"`;

let shared: ReturnType<typeof shore> | undefined;
const world = () => (shared ??= shore());
async function shore() {
  const w = await roleTreeWorld(
    'role-tree',
    // The warden: cabins it keeps, and all that stands under them.
    keeps(WARDEN, 'cabin', { by: 'keeper' }),
    keeps(WARDEN, 'nook', { by: 'minder', under: true, hidden: [SECRET] }),
    keeps(WARDEN, 'trinket', { under: true, hidden: [PRICE] }),
    // The porter: the same link of a nook, passing nothing down; and the same
    // words for a trinket, over cabins by another link.
    keeps(PORTER, 'cabin', { by: 'host' }),
    keeps(PORTER, 'nook', { by: 'minder' }),
    keeps(PORTER, 'trinket', { under: true }),
  );
  const { ana, ben } = w;
  // All companies share a dune, so it is made without one.
  const dune = randomUUID();
  const laid = await w.invokeAs(ana, `${DUNE}_create`, {
    recordId: dune,
    values: { [`northstar.app:field.${DUNE}_name`]: 'Dune' },
    relations: {},
  });
  assert.equal(laid.outcome, 'succeeded', JSON.stringify(laid));
  const cabin = (name: string, links: Record<string, string>) =>
    w.made(CABIN, { name }, { on_dune: dune, ...links });
  const nook = (name: string, links: Record<string, string> = {}) =>
    w.made(NOOK, { name, secret: `secret of ${name}` }, links);
  const trinket = async (name: string, links: Record<string, string> = {}) => {
    const id = await w.made(TRINKET, { name, price: '7.5' }, links);
    await w.made(
      PIECES,
      { line_number: '1', what: `piece of ${name}` },
      { parent: id },
    );
    return id;
  };
  const kept = await cabin('kept', { keeper: ben.worker, host: ana.worker });
  const hosted = await cabin('hosted', {
    keeper: ana.worker,
    host: ben.worker,
  });
  const both = await cabin('both', { keeper: ben.worker, host: ben.worker });
  const other = await cabin('other', { keeper: ana.worker, host: ana.worker });
  const inKept = await nook('in kept', { in_cabin: kept });
  const deeper = await nook('deeper', { in_nook: inKept });
  const inOther = await nook('in other', { in_cabin: other });
  const minded = await nook('minded', {
    in_cabin: other,
    minder: ben.worker,
  });
  const inMinded = await nook('in minded', { in_nook: minded });
  const ids = {
    [CABIN]: { kept, hosted, both, other },
    [NOOK]: {
      'in kept': inKept,
      deeper,
      'in other': inOther,
      minded,
      'in minded': inMinded,
      'in both': await nook('in both', { in_cabin: both }),
      loose: await nook('loose'),
    },
    [TRINKET]: {
      't deeper': await trinket('t deeper', { in_nook: deeper }),
      't kept': await trinket('t kept', { in_cabin: kept }),
      't other': await trinket('t other', { in_nook: inOther }),
      't in minded': await trinket('t in minded', { in_nook: inMinded }),
      't hosted': await trinket('t hosted', { in_cabin: hosted }),
      't both': await trinket('t both', { in_cabin: both }),
      't loose': await trinket('t loose'),
    },
  } as const;
  return { ...w, dune, ids };
}
type World = Awaited<ReturnType<typeof shore>>;

/** What Ben may open of a type, by each statement of the rule. */
async function told(w: World, local: string, company = COMPANY) {
  const ids: Readonly<Record<string, string>> =
    w.ids[local as keyof typeof w.ids];
  const sorted = (of: readonly string[]) => [...of].sort();
  const list = names(
    await w.list(w.ben, local, {}, company),
    local,
  ) as string[];
  const get: string[] = [];
  for (const [name, id] of Object.entries(ids))
    if (await w.get(w.ben, local, id, company)) get.push(name);
  const act = await w.run(w.ben.actor, async (view) => {
    const mine: string[] = [];
    for (const [name, id] of Object.entries(ids))
      if (
        await w.world.runtime.operationGateway.mayTouchRecord(
          view as never,
          `northstar.app:entity.${local}`,
          id,
        )
      )
        mine.push(name);
    return mine;
  });
  const [database, page] = await w.asked(w.ben, async (client) => {
    const { rows } = await client.query<{
      name: string;
      alone: boolean;
      page: boolean;
    }>(
      `WITH page AS MATERIALIZED (SELECT ARRAY[jsonb_build_object('tenant',i.tenant_id,'environment',i.environment_id,'company',$1::text,'entity',$2::text,'release',p.release_id),
          platform.document_app(i.tenant_id,i.environment_id),platform.document_storage(i.tenant_id,i.environment_id),platform.live_role_reads()] AS page
        FROM platform.document_identity() i JOIN platform.active_release_pointers p USING(tenant_id,environment_id))
       SELECT one.key AS name,platform.record_kept_from_roles($1,$2,one.value::uuid) AS alone,
          platform.record_kept_from_roles_on_page(page.page,$1,$2,one.value::uuid) AS page
         FROM page,jsonb_each_text($3::jsonb) one`,
      [company, `northstar.app:entity.${local}`, JSON.stringify(ids)],
    );
    return [
      rows.filter((one) => !one.alone).map((one) => one.name),
      rows.filter((one) => !one.page).map((one) => one.name),
    ];
  });
  return {
    list: sorted(list),
    get: sorted(get),
    act: sorted(act),
    database: sorted(database!),
    page: sorted(page!),
  };
}
const alike = async (w: World, local: string, expected: readonly string[]) => {
  const all = [...expected].sort();
  assert.deepEqual(await told(w, local), {
    list: all,
    get: all,
    act: all,
    database: all,
    page: all,
  });
};
/** Whether Ben is kept from a field of one record: on the page, and by the
 * statement of the database for a paper that prints it, alone and on a page. */
const hides = async (
  w: World,
  local: string,
  fieldId: string,
  recordId: string,
) => {
  const record = (await w.get(w.ben, local, recordId))!;
  const type = `northstar.app:entity.${local}`;
  const paper = await w.asked(w.ben, async (client) => {
    const { rows } = await client.query<{ alone: boolean; page: boolean }>(
      `SELECT platform.paper_kept_from_roles($1,$2,$3,$4) AS alone,platform.paper_kept_from_roles_on_page(ARRAY[
          jsonb_build_object('tenant',i.tenant_id,'environment',i.environment_id,'company',$2::text,'entity',$3::text,'release',p.release_id),
          platform.document_app(i.tenant_id,i.environment_id),platform.document_storage(i.tenant_id,i.environment_id),platform.live_role_reads()],$1,$2,$3,$4) AS page
        FROM platform.document_identity() i JOIN platform.active_release_pointers p USING(tenant_id,environment_id)`,
      [
        JSON.stringify({
          queries: [{ entityId: type, fields: [{ fieldId }] }],
        }),
        COMPANY,
        type,
        recordId,
      ],
    );
    return rows[0]!;
  });
  return {
    page: record.values[fieldId] === undefined,
    paper: paper.alone,
    papers: paper.page,
  };
};
const HIDDEN = { page: true, paper: true, papers: true };

test('one role that passes down: its own, and all that stands under them', async () => {
  const w = await world();
  await w.holdsOnly(w.ben, { key: WARDEN, may: custom });
  await alike(w, CABIN, ['kept', 'both']);
  await alike(w, NOOK, ['in kept', 'deeper', 'minded', 'in minded', 'in both']);
  const mine = ['t deeper', 't kept', 't in minded', 't both'];
  await alike(w, TRINKET, mine);
  // The pieces of a trinket go with it.
  const pieces = await w.list(w.ben, PIECES);
  assert.deepEqual(
    pieces.records
      .map((one) => one.values[`northstar.app:field.${PIECES}_what`])
      .sort(),
    mine.map((name) => `piece of ${name}`).sort(),
  );
  const { NOOK: nooks, TRINKET: trinkets } = {
    NOOK: w.ids[NOOK],
    TRINKET: w.ids[TRINKET],
  };
  assert.deepEqual(await hides(w, NOOK, SECRET, nooks.deeper), HIDDEN);
  assert.deepEqual(await hides(w, TRINKET, PRICE, trinkets['t kept']), HIDDEN);
});

test('a role without the choice gets nothing from below', async () => {
  const w = await world();
  await w.holdsOnly(w.ben, { key: PORTER, may: custom });
  await alike(w, CABIN, ['hosted', 'both']);
  await alike(w, NOOK, ['minded']);
  // The minder of a nook is the porter's own link too, above a trinket.
  await alike(w, TRINKET, ['t hosted', 't both', 't in minded']);
});

test('two roles with one link, one passing down: both must hold, and what one hides stays hidden', async () => {
  const w = await world();
  await w.holdsOnly(
    w.ben,
    { key: WARDEN, may: custom },
    { key: PORTER, may: custom },
  );
  await alike(w, NOOK, ['minded']);
  assert.deepEqual(await hides(w, NOOK, SECRET, w.ids[NOOK].minded), HIDDEN);
  // The same words, "no link, this tree", over cabins that are own by other links.
  await alike(w, TRINKET, ['t both', 't in minded']);
  assert.deepEqual(
    await hides(w, TRINKET, PRICE, w.ids[TRINKET]['t both']),
    HIDDEN,
  );
});

test('acts go with it, and a stranger’s record is as if it were not there', async () => {
  const w = await world();
  await w.holdsOnly(w.ben, { key: WARDEN, may: custom });
  const { ben } = w;
  const edit = (id: string) =>
    w.said(
      w
        .act(ben, TRINKET, 'update', id, {
          patch: { [`northstar.app:field.${TRINKET}_name`]: 'renamed' },
        })
        .then((one) => {
          if (one.outcome !== 'succeeded') throw new Error(JSON.stringify(one));
        }),
    );
  assert.notEqual(await edit(w.ids[TRINKET]['t other']), 'succeeded');
  const mine = await w.made(
    TRINKET,
    { name: 'to rename', price: '1' },
    { in_nook: w.ids[NOOK].deeper },
  );
  assert.equal(await edit(mine), 'succeeded');
  const gone = await w.act(ben, TRINKET, 'archive', mine);
  assert.equal(gone.outcome, 'succeeded', JSON.stringify(gone));
});

test('two companies may hold a record under one ID: nothing passes from one to the other', async () => {
  const w = await world();
  await w.holdsOnly(w.ben, { key: WARDEN, may: custom });
  // Company B has a nook and a cabin under the IDs of two that are Ben's in the
  // first, and he keeps that cabin too. There the nook stands nowhere, and a
  // trinket stands in it.
  const stranger = await w.made(
    TRINKET,
    { name: 'stranger', price: '3' },
    {},
    w.ana,
    w.companyB,
  );
  const nook = w.ids[NOOK]['in both'];
  const cabin = w.ids[CABIN].both;
  /** Rows written straight into the tables, and taken off again. */
  const straight = async (
    work: (
      query: (sql: string, values: unknown[]) => Promise<unknown>,
    ) => Promise<void>,
  ) => {
    const client = await w.admin.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL session_replication_role = replica');
      await work((sql, values) => client.query(sql, values));
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  };
  const copied = async (of: string, id: string, without: readonly string[]) => {
    const { rows } = await w.admin.query<{ columns: string }>(
      `SELECT string_agg(quote_ident(column_name), ', ') AS columns FROM information_schema.columns
        WHERE table_schema = 'north_star_module' AND table_name = $1 AND is_generated = 'NEVER'`,
      [physicalNameFor('table', entity(of))],
    );
    const { columns } = rows[0]!;
    const changed = {
      legal_entity_id: w.companyB,
      ...Object.fromEntries(
        without.map((at) => [column(of, at).slice(1, -1), null]),
      ),
    };
    await straight(async (query) => {
      await query(
        `INSERT INTO ${table(of)} (${columns}) SELECT ${columns} FROM
           (SELECT (jsonb_populate_record(n, $2::jsonb)).* FROM ${table(of)} n WHERE n.record_id = $1) r`,
        [id, JSON.stringify(changed)],
      );
    });
  };
  await copied('nook', nook, ['in_cabin', 'in_nook']);
  await copied('cabin', cabin, []);
  await straight(async (query) => {
    await query(
      `UPDATE ${table('trinket')} SET ${column('trinket', 'in_nook')} = $1 WHERE record_id = $2`,
      [nook, stranger],
    );
  });
  try {
    const inB = async (who: typeof w.ben, local: string) =>
      names(await w.list(who, local, {}, w.companyB), local);
    assert.deepEqual(await inB(w.ana, TRINKET), ['stranger']);
    assert.deepEqual(await inB(w.ben, CABIN), ['both']);
    assert.deepEqual(await inB(w.ben, NOOK), []);
    assert.deepEqual(await inB(w.ben, TRINKET), []);
    assert.equal(await w.get(w.ben, TRINKET, stranger, w.companyB), null);
    assert.equal(
      await w.asked(w.ben, async (db) => {
        const answer = await db.query<{ kept: boolean }>(
          'SELECT platform.record_kept_from_roles($1,$2,$3) AS kept',
          [w.companyB, entity('trinket'), stranger],
        );
        return answer.rows[0]!.kept;
      }),
      true,
      'the database walked into the other company',
    );
  } finally {
    // Out of the way: an ID in two companies is theirs only by both.
    await straight(async (query) => {
      for (const [of, id] of [
        ['nook', nook],
        ['cabin', cabin],
      ] as const)
        await query(
          `DELETE FROM ${table(of)} WHERE record_id = $1 AND legal_entity_id = $2`,
          [id, w.companyB],
        );
    });
  }
});

test('a person linked to nobody sees none; a new record is own where it stands in one', async () => {
  const w = await world();
  await w.holdsOnly(w.ben, { key: WARDEN, may: custom });
  const placed = async (relation: string, id: string) =>
    w.run(w.ben.actor, async (view) => {
      const start = (await w.world.runtime.queryGateway.previewOwnStart(
        view as never,
        `northstar.app:query.${TRINKET}_get`,
        [COMPANY],
      ))!;
      assert.deepEqual(start.relationIds, []);
      assert.equal(start.rules.length, 1);
      return w.world.runtime.operationGateway.placeIsOwn(
        view as never,
        start.rules[0]!,
        link(`trinket_${relation}`),
        id,
      );
    });
  assert.equal(await placed('in_cabin', w.ids[CABIN].kept), true);
  assert.equal(await placed('in_nook', w.ids[NOOK].deeper), true);
  assert.equal(await placed('in_cabin', w.ids[CABIN].other), false);
  assert.equal(await placed('in_nook', w.ids[NOOK]['in other']), false);
  assert.equal(await placed('in_nook', randomUUID()), false);
  // The link of the tree, but not the one that was named.
  assert.equal(await placed('in_nook', w.ids[CABIN].kept), false);

  await w.admin.query(
    `UPDATE platform.staff_record_links SET unlinked_at=clock_timestamp(), unlinked_by=$2
      WHERE principal_id=$1 AND unlinked_at IS NULL`,
    [w.ben.principal, w.ana.principal],
  );
  try {
    await alike(w, TRINKET, []);
  } finally {
    await w.admin.query(
      `INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
       VALUES($1,$2,$3,'northstar.app:entity.party',$4,$5)`,
      [w.tenant, w.environment, w.ben.principal, w.ben.worker, w.ana.principal],
    );
  }
});

test('a record that waits to be made is told only to who will see it', async () => {
  const w = await world();
  await w.holdsOnly(w.ben, { key: WARDEN, may: custom });
  const step = (relations: Record<string, string>) =>
    w.run(w.ben.actor, (view) =>
      w.world.runtime.recordApprovals.readStep!(view, {
        operationId: `northstar.app:operation.${TRINKET}_create`,
        companyId: COMPANY,
        input: {
          recordId: randomUUID(),
          legalEntityId: COMPANY,
          values: { [`northstar.app:field.${TRINKET}_name`]: 'New' },
          relations,
        },
      }),
    );
  const at = (place: string) => link(`trinket_${place}`);
  assert.ok(await step({ [at('in_nook')]: w.ids[NOOK].deeper }));
  assert.ok(await step({ [at('in_cabin')]: w.ids[CABIN].kept }));
  for (const elsewhere of [
    { [at('in_nook')]: w.ids[NOOK]['in other'] },
    { [at('in_cabin')]: w.ids[CABIN].other },
    {},
  ])
    assert.equal(
      await step(elsewhere),
      null,
      'a trinket for somebody else is told',
    );
});

test('a move takes all that stands under it along, and the mover reads so first', async () => {
  const w = await world();
  await w.holdsOnly(w.ben, { key: WARDEN, may: custom });
  const pages = linkLaterPages({
    run: (actor, body) => w.run(actor, body),
    gateway: w.world.runtime.linkChanges,
  });
  const ids = w.ids;
  const look = (id: string, at: string, to: string | null) =>
    w.run(w.ben.actor, (view) =>
      w.world.runtime.linkChanges.preview(
        view as never,
        {
          entityId: entity('nook'),
          recordId: id,
          relationId: link(`nook_${at}`),
          company: COMPANY,
          to,
        } as never,
      ),
    );
  // Into a cabin Ben may not open, and out of one.
  const into = await look(ids[NOOK]['in kept'], 'in_cabin', ids[CABIN].other);
  assert.equal(into.kind, 'refused');
  assert.match(
    (into as { sentence?: string }).sentence!,
    /You may not open the record you chose, or there is none\./u,
    'a hidden destination lost the same refusal as a missing one',
  );
  assert.doesNotMatch(JSON.stringify(into), /"other"/u, 'it names the cabin');
  const none = await look(ids[NOOK]['in kept'], 'in_cabin', randomUUID());
  assert.equal(
    (none as { sentence?: string }).sentence,
    (into as { sentence?: string }).sentence,
    'a hidden record is told from one that is not there',
  );
  const out = await look(ids[NOOK].minded, 'in_cabin', ids[CABIN].kept);
  assert.match(
    (out as { sentence?: string }).sentence!,
    /^It stands in a record that you may not open\./u,
  );
  // Between two of his own he may; and reads what it does.
  const between = await look(ids[NOOK]['in kept'], 'in_cabin', ids[CABIN].both);
  assert.equal(between.kind, 'preview', JSON.stringify(between));
  assert.deepEqual((between as { opensUnder: unknown }).opensUnder, [
    link('nook_in_cabin'),
  ]);
  // What the page of the button says before the yes, in words.
  const press = (id: string, to: string) =>
    w.run(w.ana.actor, (view) =>
      engineGateway(w.world.runtime).read(
        view,
        {
          surfaceId: `northstar.app:surface.${NOOK}_detail`,
          actionId: placedButton('changeLink', NOOK, 'detail'),
          company: COMPANY,
          recordId: id,
          rowId: null,
        },
        { link: link('nook_in_cabin'), to },
      ),
    );
  const read = await press(ids[NOOK]['in kept'], ids[CABIN].other);
  assert.equal(read?.kind, 'review', JSON.stringify(read));
  assert.match(
    JSON.stringify(read),
    /Who may open this nook, or what stands under it, goes by in cabin: whoever sees only their own records may lose them or get them with this change, and may do with them what their role lets them do with their own\. There may be others under it that you may not open\./u,
  );
  // Ana moves it away: the nook, the nook in it and the trinket there are gone.
  const ask = pages.ask(
    NOOK,
    'in_cabin',
    ids[NOOK]['in kept'],
    ids[CABIN].other,
  );
  const seen = await pages.look(ask);
  assert.equal(seen.kind, 'preview', JSON.stringify(seen));
  assert.equal((await pages.yes(ask, seen as never)).kind, 'changed');
  await alike(w, NOOK, ['minded', 'in minded', 'in both']);
  await alike(w, TRINKET, ['t in minded', 't kept', 't both']);
});
