// postgres-suite: postgres-868 (estimate 115 s)
/**
 * OUTSIDE-1, the public site (migration `outside_site`): which company a host
 * belongs to, the pages of its open door by their address, as the visitor's
 * login; and the same pages from `staff site`, a process of its own, over HTTPS
 * on a test's address. Hosts, companies and record types are made up.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { connect, createServer, type AddressInfo, type Socket } from 'node:net';
import test, { after, before } from 'node:test';

import pg from 'pg';

import {
  siteAddresses,
  readSiteKeys,
} from '../../apps/api/src/site-address.js';
import { writeSiteHost } from '../../apps/api/src/site-host.js';
import { sitePool, siteReader } from '../../apps/api/src/site-main.js';
import type { SiteAnswer } from '../../apps/api/src/site-pages.js';
import { dateTimeComponentId } from '../../packages/canonical-model/src/date-time-field.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { looked, photo } from '../helpers/made-pictures.js';
import { outcomeOf, type Json } from '../helpers/outside-door-world.js';
import {
  CHARGE,
  CURRENCY,
  keptIn,
  KIND,
  makeLineTables,
  OF_JOB,
  VIEW,
} from '../helpers/outside-lines-world.js';
import {
  ALL_VIEW,
  partsWorld,
  RESULT,
} from '../helpers/outside-parts-world.js';
import {
  addressOf,
  DUE,
  DUE_VIEW,
  EAST,
  linksIn,
  siteShop,
  siteWorld,
  startedSite,
  WEST,
  type SiteWorld,
} from '../helpers/outside-site-world.js';
import { viewIdOf } from '../helpers/outside-fixture.js';
import {
  JOB,
  MACHINE,
  NAME,
  SITE,
  SIZE,
} from '../helpers/outside-visitor-world.js';

import {
  type EphemeralPostgres,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

let database: Promise<EphemeralPostgres>;
let finish: () => void = () => undefined;
let finished: Promise<void> = Promise.resolve();
before(() => {
  database = new Promise((resolve, reject) => {
    finished = withEphemeralPostgres('outside-site', async (opened) => {
      const client = await opened.pool.connect();
      try {
        const all = await loadMigrations('db/migrations');
        const at = all.findIndex(({ name }) =>
          name.endsWith('_outside_visitor.sql'),
        );
        await runMigrations(client, all.slice(0, at));
        await makeLineTables(client, siteShop);
        await runMigrations(client, all);
      } finally {
        client.release();
      }
      resolve(opened);
      await new Promise<void>((done) => {
        finish = done;
      });
    }).catch(reject);
  });
});
after(async () => {
  finish();
  await finished;
});
const siteTest = (name: string, run: (w: SiteWorld) => Promise<void>) =>
  test(name, async () => {
    const { pool, connection } = await database;
    const w = await siteWorld(pool, connection);
    try {
      await run(w);
    } finally {
      for (const [who, company] of [
        [w.ana, w.west],
        [w.ben, w.east],
      ] as const)
        await w.close(who, company).catch(() => false);
      await w.end();
    }
  });

const { design } = siteShop;
const FIRST = addressOf(design, 'Our machines');
const WORK = addressOf(design, 'What we do');
const ACCOUNT = addressOf(design, 'Your account');
const RENT = viewIdOf(design, 'What we rent');
const NONE = { state: 'none', language: 'en' };
type Rows = Json[];

siteTest(
  'a host gives the name, the look and the first page of its company, and an address the page as it was made',
  async (w) => {
    assert.deepEqual(await w.site(), NONE);
    assert.equal(await w.page(FIRST), null);
    const door = await w.open();
    assert.deepEqual(await w.site(), {
      state: 'open',
      language: 'en',
      door,
      name: 'Harbour Tools',
      look: design.companyLook,
      first: FIRST,
    });
    assert.deepEqual(await w.page(FIRST), {
      door,
      title: 'Our machines',
      parts: [
        { kind: 'words', text: '# Machines for a day' },
        {
          kind: 'records',
          view: RENT,
          as: 'cards',
          title: 'What we rent',
          alone: false,
        },
      ],
    });
    // In the order of the design, a table as a table, and what has lines.
    assert.deepEqual((await w.page(WORK))!.parts, [
      { kind: 'words', text: '# Work and machines' },
      { kind: 'words', text: 'Call us before you come.' },
      {
        kind: 'records',
        view: ALL_VIEW,
        as: 'table',
        title: 'All of it',
        alone: true,
      },
      { kind: 'page', title: 'Our machines', address: FIRST },
      {
        kind: 'records',
        view: RENT,
        as: 'cards',
        title: 'What we rent',
        alone: false,
      },
      {
        kind: 'records',
        view: VIEW,
        as: 'cards',
        title: 'What we have done',
        alone: true,
      },
    ]);
    // The name is read as it stands now; no yes covers it.
    await w.renameCompany(w.west, 'Harbour Tools and Sons');
    const now = await w.site();
    assert.equal(now?.state === 'open' && now.name, 'Harbour Tools and Sons');
    for (const none of ['nobody', '', FIRST.toUpperCase(), RENT, null])
      assert.equal(await w.page(none), null, String(none));
  },
);

siteTest(
  'the same words that stand twice on a page are told twice, and a part that was not signed is not told',
  async (w) => {
    const change = (parts: (now: Rows) => Rows): Json => {
      const of = structuredClone(design);
      const page = (of.outsidePages as Rows).find(
        ({ title }) => title === 'What we do',
      )!;
      page.parts = parts(page.parts as Rows);
      return of;
    };
    const words = { kind: 'words', text: 'Call us before you come.' };
    await w.live(change((now) => [...now, words]));
    await w.worker();
    await w.open();
    const texts = async () =>
      (await w.page(WORK))!.parts.flatMap((one) =>
        one.kind === 'words' ? [one.text] : [],
      );
    assert.deepEqual(await texts(), [
      '# Work and machines',
      words.text,
      words.text,
    ]);
    // Another order is seen at once, other words wait for a yes, and a view as
    // cards where it was signed as a table does too.
    await w.live(
      change((now) => [
        { ...words, text: 'Nobody signed this.' },
        ...now
          .toReversed()
          .map((one) => (one.as === 'table' ? { ...one, as: 'cards' } : one)),
      ]),
    );
    await w.worker();
    assert.deepEqual(await texts(), [words.text, '# Work and machines']);
    assert.deepEqual(
      (await w.page(WORK))!.parts.map((one) => ('view' in one ? one.view : '')),
      [VIEW, RENT, '', '', ''],
    );
  },
);

siteTest(
  'a page for the other people is told to nobody, also while theirs are open, and no button leads to it',
  async (w) => {
    const of = structuredClone(design);
    const pages = of.outsidePages as Rows;
    pages.find(({ title }) => title === 'What we do')!.parts = [
      { kind: 'words', text: 'Here is more.' },
      {
        kind: 'page',
        pageId: pages.find(({ title }) => title === 'Your account')!.pageId,
      },
    ];
    await w.live(of);
    await w.worker();
    await w.open(w.ana, w.west, 'customer');
    assert.deepEqual(await w.site(), NONE);
    assert.equal(await w.page(ACCOUNT), null);
    const door = await w.open();
    // By this door the button goes out, and it has no address yet.
    assert.ok(
      Object.keys((await w.goesOut(door))!).some((one) =>
        one.includes('your_account'),
      ),
    );
    assert.equal(await w.page(ACCOUNT), null);
    assert.deepEqual((await w.page(WORK))!.parts, [
      { kind: 'words', text: 'Here is more.' },
    ]);
  },
);

siteTest(
  'a host gives the pages of its own company and never of another',
  async (w) => {
    const east = await w.open(w.ben, w.east);
    // Another tenant has a company of the very same ID, and its pages are open.
    const { pool, connection } = await database;
    const other = await partsWorld(pool, connection, siteShop);
    try {
      await other.addCompany(w.west, 'Another Tenant');
      const twin = await other.open(other.ana, w.west);
      assert.ok(await other.goesOut(twin));
      assert.deepEqual(await w.site(WEST), NONE);
      assert.equal(await w.page(FIRST, WEST), null);
    } finally {
      await other.close(other.ana, w.west);
      await other.end();
    }
    const theirs = await w.site(EAST);
    assert.deepEqual(theirs?.state === 'open' && [theirs.name, theirs.door], [
      'Eastern Pumps',
      east,
    ]);
    const west = await w.open();
    for (const [host, door] of [
      [WEST, west],
      [EAST, east],
    ] as const)
      assert.equal((await w.page(FIRST, host))!.door, door);
    // A host nobody has, and one that only looks like ours.
    for (const host of [
      'shop.nobody.test',
      `www.${WEST}`,
      WEST.toUpperCase(),
      `${WEST}.`,
      '',
      null,
    ]) {
      assert.equal(await w.site(host), null, String(host));
      assert.equal(await w.page(FIRST, host), null, String(host));
    }
  },
);

siteTest(
  'nothing is told while the pages are closed, and of a new design only that it is being checked',
  async (w) => {
    await w.open();
    assert.ok(await w.page(FIRST));
    await w.live(design);
    assert.deepEqual(await w.site(), { state: 'shortly', language: 'en' });
    assert.equal(await w.page(FIRST), null);
    await w.worker();
    assert.ok(await w.page(FIRST));
    await w.word(false);
    assert.deepEqual(await w.site(), NONE);
    assert.equal(await w.page(FIRST), null);
    await w.word(true);
    assert.ok(await w.page(FIRST));
    await w.close();
    assert.deepEqual(await w.site(), NONE);
    assert.equal(await w.page(FIRST), null);
  },
);

/** Closes the pages while `ask` stands between its two askings of the door: it
 * was told that they are open, and has not answered yet. `second`: while it
 * stands before the second one. */
async function closedInBetween<T>(
  w: SiteWorld,
  ask: (client: pg.Client) => Promise<T>,
  meanwhile: () => Promise<unknown>,
  second = false,
): Promise<T> {
  const { pool, connection } = await database;
  const out = 'north_star_internal.outside_out(platform.outside_doors)';
  await pool.query(`
    CREATE TABLE north_star_internal.gate ();
    ALTER FUNCTION ${out} RENAME TO outside_out_kept;
    CREATE FUNCTION north_star_internal.outside_out(d platform.outside_doors) RETURNS jsonb LANGUAGE plpgsql AS $$
    DECLARE goes jsonb; here boolean := false; BEGIN
      IF session_user = 'north_star_visitor' THEN
        here := coalesce(current_setting('test.asked', true), '') = '${second ? 'x' : ''}';
        PERFORM set_config('test.asked', coalesce(current_setting('test.asked', true), '') || 'x', true); END IF;
      IF here AND ${String(second)} THEN LOCK TABLE north_star_internal.gate IN ACCESS SHARE MODE; END IF;
      goes := north_star_internal.outside_out_kept(d);
      IF here AND NOT ${String(second)} THEN LOCK TABLE north_star_internal.gate IN ACCESS SHARE MODE; END IF;
      RETURN goes; END $$`);
  const holding = await pool.connect();
  const client = new pg.Client({ ...connection, user: 'north_star_visitor' });
  try {
    await client.connect();
    await client.query("SET lock_timeout='20s'; SET statement_timeout='20s'");
    await holding.query('BEGIN');
    await holding.query('LOCK TABLE north_star_internal.gate');
    const asking = ask(client);
    for (let tries = 0; ; tries += 1) {
      const { rowCount } = await pool.query(
        "SELECT FROM pg_stat_activity WHERE wait_event_type='Lock' AND usename='north_star_visitor'",
      );
      if (rowCount) break;
      assert.ok(tries < 200, 'it never stood in between');
      await new Promise((done) => setTimeout(done, 20));
    }
    await meanwhile();
    await holding.query('COMMIT');
    return await asking;
  } finally {
    await holding.query('ROLLBACK');
    holding.release();
    await client.end();
    await pool.query(`
      DROP FUNCTION ${out};
      ALTER FUNCTION north_star_internal.outside_out_kept(platform.outside_doors) RENAME TO outside_out;
      DROP TABLE north_star_internal.gate`);
  }
}

siteTest(
  'pages that are closed while somebody asks for them are told no more, neither that the site is there nor a page',
  async (w) => {
    await w.open();
    const site = async (client: pg.Client) =>
      (
        await client.query<{ answer: SiteAnswer }>(
          'SELECT platform.outside_site($1,$2) AS answer',
          [WEST, w.number],
        )
      ).rows[0]!.answer;
    const page = async (client: pg.Client) =>
      (
        await client.query<{ answer: unknown }>(
          'SELECT platform.outside_page($1,$2) AS answer',
          [WEST, FIRST],
        )
      ).rows[0]!.answer;
    const nothing = async () => undefined;
    // The same wait, and nobody closes.
    assert.equal((await closedInBetween(w, site, nothing)).state, 'open');
    assert.ok(await closedInBetween(w, page, nothing));
    // A new design in between waits to be checked.
    assert.deepEqual(await closedInBetween(w, site, () => w.live(design)), {
      state: 'shortly',
      language: 'en',
    });
    await w.worker();
    // One that was checked in between, and shows a page that waits for a yes:
    // the site is open, and there again in a moment.
    const changed = structuredClone(design);
    (changed.outsidePages as Json[]).find(
      ({ address }) => address === WORK,
    )!.title = 'What we do now';
    const checked = async (to: Json) => {
      await w.live(to);
      await w.worker();
    };
    assert.deepEqual(
      await closedInBetween(w, site, () => checked(changed), true),
      { state: 'shortly', language: 'en' },
    );
    assert.equal((await w.site())?.state, 'open');
    await checked(design);
    assert.equal(await closedInBetween(w, page, () => w.live(design)), null);
    await w.worker();
    assert.deepEqual(await closedInBetween(w, site, () => w.close()), NONE);
    await w.open();
    assert.equal(await closedInBetween(w, page, () => w.close()), null);
  },
);

siteTest(
  'the database itself ends a question when the time of its answer is over, whatever is left of the two seconds of the login',
  async (w) => {
    const { pool, connection } = await database;
    await w.open();
    const visitors = sitePool({ ...connection, user: 'north_star_visitor' });
    const settings = {
      origin: new URL(`https://${WEST}`),
      restoreNumber: w.number,
      proxies: new Set<string>(),
    };
    const holding = await pool.connect();
    try {
      await holding.query('BEGIN');
      await holding.query('LOCK TABLE platform.outside_sites');
      const from = performance.now();
      await assert.rejects(siteReader(visitors, settings, () => 200).site(), {
        code: '57014',
      });
      const took = performance.now() - from;
      assert.ok(took > 150 && took < 1_500, String(took));
      const { rowCount } = await pool.query(
        "SELECT FROM pg_stat_activity WHERE usename='north_star_visitor' AND state='active'",
      );
      assert.equal(rowCount, 0);
      // Nothing is asked any more when nothing is left.
      await assert.rejects(siteReader(visitors, settings, () => 0).site(), {
        code: 'LATE',
      });
      await holding.query('ROLLBACK');
      // The next answer has its own time.
      const next = siteReader(visitors, settings, () => 2_000);
      assert.equal((await next.site())?.state, 'open');
    } finally {
      await holding.query('ROLLBACK');
      holding.release();
      await visitors.end();
    }
  },
);

siteTest(
  'whoever does not know the restore number of today is told nothing, and a restored backup leaves the site closed',
  async (w) => {
    await w.open();
    for (const number of [randomUUID(), null])
      assert.equal(await w.site(WEST, number), null);
    const now = await w.restored();
    assert.equal(await w.site(WEST, w.number), null);
    assert.deepEqual(await w.site(WEST, now), NONE);
    assert.equal(await w.page(FIRST), null);
    await w.open();
    assert.equal((await w.site(WEST, now))?.state, 'open');
    assert.ok(await w.page(FIRST));
  },
);

siteTest(
  'no site stands on or below a domain that passkeys belong to, whichever came first',
  async (w) => {
    await w.open();
    const { pool } = await database;
    const refused = (host: string) =>
      outcomeOf(writeSiteHost(pool, w.scope, w.west, host));
    for (const host of ['door.test', 'shop.door.test'])
      assert.match(await refused(host), /passkeys belong to/u, host);
    // The domain of a passkey that is written down later ends the site.
    const domain = (rp: string) =>
      pool.query(
        'UPDATE platform.staff_relying_parties SET rp_id=$3 WHERE (tenant_id,environment_id)=($1,$2)',
        [w.scope.tenantId, w.scope.environmentId, rp],
      );
    for (const rp of ['harbour.test', WEST, 'Harbour.test']) {
      await domain(rp);
      assert.equal(await w.site(), null, rp);
      assert.equal(await w.page(FIRST), null, rp);
    }
    await domain('bour.test');
    assert.equal((await w.site())?.state, 'open');
  },
);

siteTest(
  'the installer’s command alone writes a host, for a company that is there, and never takes one from another',
  async (w) => {
    const { pool } = await database;
    const write = (company: string, host: string, language?: string) =>
      outcomeOf(writeSiteHost(pool, w.scope, company, host, language));
    assert.match(await write(w.west, EAST), /site of another company/u);
    assert.match(
      await write(randomUUID(), 'shop.new.test'),
      /no such company/u,
    );
    for (const host of [
      'Shop.New.test',
      'shop',
      'https://shop.new.test',
      'a..b',
    ])
      assert.match(await write(w.west, host), /in small letters/u, host);
    assert.match(await write(w.west, 'shop.new.test', 'xx'), /speaks en/u);
    const hosts = async () =>
      (
        await pool.query<{ host: string }>(
          'SELECT host FROM platform.outside_sites ORDER BY host',
        )
      ).rows.map(({ host }) => host);
    assert.deepEqual(await hosts(), [EAST, WEST]);
    // A company that moves has one host, and its old one is nobody's.
    assert.equal(await write(w.west, 'shop.new.test'), 'ok');
    assert.deepEqual(await hosts(), [EAST, 'shop.new.test']);
    await w.open();
    assert.equal(await w.site(WEST), null);
    assert.equal((await w.site('shop.new.test'))?.state, 'open');
  },
);

/** Two machines, and a job with a picture, a task and a link. */
const filled = async (w: SiteWorld) => {
  const machine = await w.add(MACHINE, {
    [NAME]: 'Digger',
    [SITE]: true,
    [SIZE]: 'northstar.app:option.custom_machines_size_large',
  });
  await w.add(MACHINE, { [NAME]: 'Kept inside', [SITE]: false });
  const job = await w.job({ [OF_JOB]: machine, [CURRENCY]: 'CAD' });
  await w.task(job, 'Dig', {
    [CHARGE]: '9.9',
    [KIND]: 'northstar.app:option.custom_jobs_lines_kind_of_later',
  });
  await w.put('job', job, photo(80, 60));
  await w.make();
  return { machine, job };
};

siteTest(
  'the site serves the pages, a record alone and its picture, and no ID of ours',
  async (w) => {
    const { connection } = await database;
    const door = await w.open();
    const { machine, job } = await filled(w);
    const site = await startedSite(connection, w.number);
    try {
      const first = await site.get('/');
      assert.equal(first.status, 200, first.text);
      assert.match(first.text, /Digger/u);
      assert.doesNotMatch(first.text, /Kept inside/u);
      assert.match(first.text, /data-accent="plum"/u);
      const work = await site.get(`/${WORK}`);
      const [record] = linksIn(work.text, 'r');
      const [picture] = linksIn(work.text, 'p');
      const alone = await site.get(record!);
      assert.equal(alone.status, 200);
      assert.match(alone.text, /<h1>Fence<\/h1>/u);
      assert.match(alone.text, /9\.90 CAD/u);
      // A choice nobody signed leaves neither its code nor its heading.
      assert.doesNotMatch(alone.text, /of_later|Kind/u);
      for (const { text } of [first, work, alone])
        for (const ours of [
          machine,
          job,
          door,
          w.west,
          w.scope.tenantId,
          'northstar',
          'nsm_',
          RESULT.name,
        ])
          assert.ok(!text.includes(ours), ours);
      const small = await site.get(picture!);
      assert.deepEqual(
        [small.status, small.headers['cache-control']],
        [200, 'private, max-age=300'],
      );
      assert.deepEqual(
        small.body,
        await w.small(door, job, ALL_VIEW, RESULT.name),
      );
      assert.ok(looked(small.body));
      const mark = { 'if-none-match': small.headers.etag! };
      assert.equal((await site.get(picture!, mark)).status, 304);

      // A record that is not shown any more is as one that never was; so is all
      // of a site that was closed, and a host that is not this one.
      const wrong = await site.get(`${record!.slice(0, -3)}AAA`);
      assert.equal(wrong.status, 404);
      const inside = siteAddresses(
        readSiteKeys(`1 ${site.key}`, Date.now()),
        WEST,
        Date.now,
      ).write('record', [ALL_VIEW, randomUUID()]);
      assert.deepEqual(await site.get(`/r/${inside}`), wrong);
      await w.set(JOB, job, 'archived_at=now()');
      assert.deepEqual(await site.get(record!), wrong);
      assert.deepEqual(await site.get(picture!, mark), wrong);
      await w.set(JOB, job, 'archived_at=NULL');
      assert.equal((await site.get(record!)).status, 200);
      assert.deepEqual(await site.get('/', { host: EAST }), wrong);
      await w.live(design);
      const soon = await site.get('/');
      assert.deepEqual([soon.status, soon.headers['retry-after']], [503, '30']);
      await w.worker();
      assert.equal((await site.get('/')).status, 200);
      await w.close();
      for (const path of ['/', `/${WORK}`, record!, picture!])
        assert.deepEqual(await site.get(path), wrong, path);
      // Another yes: a record has the address it had.
      await w.open();
      assert.equal((await site.get(record!)).status, 200);
      // A number that changed while it runs ends it, until it is started anew.
      await w.restored();
      await w.open();
      assert.deepEqual(await site.get('/'), wrong);
    } finally {
      await site.stop();
    }
  },
);

siteTest(
  'a date with a time says the hour of the place where it was entered, on a record, on a line and through a link',
  async (w) => {
    const { connection } = await database;
    const door = await w.open();
    // 17:00 of 10 December in Edmonton is midnight of the next day in UTC.
    const at = (fieldId: string, civil: string | null) => ({
      [fieldId]: '2026-12-10T17:00:00-07:00',
      [dateTimeComponentId(fieldId, 'civil')]: civil,
    });
    const there = '2026-12-10 17:00:00';
    const machine = await w.add(MACHINE, {
      [NAME]: 'Digger',
      ...at(DUE.machine, '2026-07-01 08:30:00'),
    });
    const job = await w.job({ [OF_JOB]: machine, ...at(DUE.job, there) });
    await w.task(job, 'Dig', at(DUE.task, there));
    await w.task(job, 'Posts');
    const seen = (await w.one(door, job, undefined, DUE_VIEW))!;
    const said = {
      kind: 'dateTime',
      label: 'Due back',
      value: '2026-12-11T00:00:00+00:00',
      local: '2026-12-10T17:00:00',
    };
    assert.deepEqual(seen.fields.slice(1), [
      said,
      { ...said, label: 'Machine · Due back', local: '2026-07-01T08:30:00' },
    ]);
    assert.deepEqual(
      seen.lines!.lines.map(({ fields }) => fields[1]),
      [said, { kind: 'dateTime', label: 'Due back', value: null }],
    );
    const site = await startedSite(connection, w.number);
    try {
      const { text } = await site.get(
        `/${addressOf(design, 'When it is due')}`,
      );
      const alone = await site.get(linksIn(text, 'r')[0]!);
      assert.match(
        alone.text,
        /<dt>Due back<\/dt><dd>Dec 10, 2026, 17:00<\/dd>/u,
      );
      assert.match(alone.text, /<dd>Jul 1, 2026, 08:30<\/dd>/u);
      assert.match(alone.text, /<td>Dig<\/td><td>Dec 10, 2026, 17:00<\/td>/u);
      // One that does not know its hour is left out, and never told in UTC.
      await w.set(
        JOB,
        job,
        `"${keptIn(siteShop).column(JOB, dateTimeComponentId(DUE.job, 'civil'))}"=NULL`,
      );
      const unknown = await site.get(linksIn(text, 'r')[0]!);
      assert.doesNotMatch(unknown.text, /<dt>Due back|Dec 11|UTC/u);
    } finally {
      await site.stop();
    }
  },
);

siteTest(
  'the site goes on when the job of the worker ends its sessions, and says so while the database is away',
  async (w) => {
    const { connection, pool } = await database;
    await w.open();
    const site = await startedSite(connection, w.number);
    const ends = () =>
      pool.query(
        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename='north_star_visitor'",
      );
    try {
      assert.equal((await site.get('/')).status, 200);
      await ends();
      await new Promise((done) => setTimeout(done, 200));
      assert.equal((await site.get('/')).status, 200);
      await pool.query('ALTER ROLE north_star_visitor NOLOGIN');
      await ends();
      await new Promise((done) => setTimeout(done, 200));
      const away = await site.get('/');
      assert.equal(away.status, 503);
      assert.doesNotMatch(away.text, /Harbour|Digger/u);
      await pool.query('ALTER ROLE north_star_visitor LOGIN');
      assert.equal((await site.get('/')).status, 200);
    } finally {
      await pool.query('ALTER ROLE north_star_visitor LOGIN');
      await site.stop();
    }
  },
);

/** The database behind a line that can go dead: what is sent arrives nowhere,
 * and nobody says so. */
async function lineTo({ host, port }: pg.PoolConfig) {
  let dead = false;
  const ends = new Set<Socket>();
  const line = createServer((near) => {
    const far = connect(port!, host);
    for (const [from, to] of [
      [near, far],
      [far, near],
    ] as const) {
      ends.add(from);
      from.on('data', (chunk) => dead || to.write(chunk));
      from.on('close', () => to.destroy());
      from.on('error', () => undefined);
    }
  });
  await new Promise<void>((done) => line.listen(0, '127.0.0.1', done));
  return {
    port: (line.address() as AddressInfo).port,
    dead: (is: boolean) => (dead = is),
    end: () => {
      line.close();
      for (const one of ends) one.destroy();
    },
  };
}

siteTest(
  'a database that does not answer at all brings the same page as one that is away, and the site goes on',
  async (w) => {
    const { connection, pool } = await database;
    await w.open();
    const line = await lineTo(connection);
    const site = await startedSite(
      { ...connection, host: '127.0.0.1', port: line.port },
      w.number,
    );
    try {
      assert.equal((await site.get('/')).status, 200);
      line.dead(true);
      const from = performance.now();
      const silent = await site.get('/');
      assert.ok(performance.now() - from < 4_000);
      line.dead(false);
      await pool.query('ALTER ROLE north_star_visitor NOLOGIN');
      await pool.query(
        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename='north_star_visitor'",
      );
      await new Promise((done) => setTimeout(done, 200));
      assert.deepEqual(silent, await site.get('/'));
      assert.deepEqual(
        [silent.status, silent.headers['retry-after']],
        [503, '30'],
      );
      await pool.query('ALTER ROLE north_star_visitor LOGIN');
      assert.equal((await site.get('/')).status, 200);
      // It ends as well while nothing answers.
      line.dead(true);
      const asked = site.get('/').catch(() => null);
      await site.stop();
      await asked;
    } finally {
      await pool.query('ALTER ROLE north_star_visitor LOGIN');
      line.end();
    }
  },
);

siteTest(
  'whoever asks too often is told nothing of the site, and nothing of them is kept',
  async (w) => {
    const { connection, pool } = await database;
    await w.open();
    const site = await startedSite(connection, w.number);
    const said: string[] = [];
    const write = process.stderr.write.bind(process.stderr);
    process.stderr.write = ((text: string) => {
      said.push(String(text));
      return true;
    }) as never;
    let over;
    try {
      let last = await site.get('/');
      for (let n = 0; n < 200 && last.status === 200; n += 1)
        last = await site.get('/', { 'x-real-ip': `198.51.100.${String(n)}` });
      over = last;
      // The same for a page that nobody has.
      assert.deepEqual(await site.get('/nobody-has-this'), over);
    } finally {
      process.stderr.write = write;
      await site.stop();
    }
    assert.deepEqual([over.status, over.headers['retry-after']], [429, '60']);
    assert.doesNotMatch(over.text, /Harbour|127\.0/u);
    assert.deepEqual(said, []);
    // The login could write nothing down, and has no word for who asked.
    const { rows } = await pool.query<{ tables: string }>(
      `SELECT string_agg(c.oid::regclass::text, ', ') AS tables FROM pg_class c
        WHERE c.relkind IN ('r','p') AND c.relnamespace::regnamespace::text NOT IN ('pg_catalog','information_schema')
          AND has_table_privilege('north_star_visitor', c.oid, 'SELECT, INSERT, UPDATE, DELETE')`,
    );
    assert.equal(rows[0]!.tables, null);
  },
);

siteTest(
  'the site says of a key file whether others can read it',
  async (w) => {
    const { connection } = await database;
    const said: string[] = [];
    const write = process.stderr.write.bind(process.stderr);
    process.stderr.write = ((text: string) => {
      said.push(String(text));
      return true;
    }) as never;
    try {
      for (const keyMode of [0o600, 0o640])
        await (await startedSite(connection, w.number, { keyMode })).stop();
    } finally {
      process.stderr.write = write;
    }
    assert.deepEqual(said, [
      'The file of SITE_KEY_FILE can be read by others than the account of the site. Let that account alone read it.\n',
    ]);
  },
);

siteTest(
  'the site starts with the visitor’s login alone, under the restore number of the database',
  async (w) => {
    const { connection, pool } = await database;
    const start = async (number: string, settings?: NodeJS.ProcessEnv) => {
      try {
        await (
          await startedSite(connection, number, { settings: settings ?? {} })
        ).stop();
        return 'ok';
      } catch (error) {
        return (error as Error).message;
      }
    };
    const as = (login: string) => ({
      SITE_VISITOR_DATABASE_URL: `postgresql://${login}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
    });
    assert.equal(await start(w.number), 'ok');
    assert.match(await start(randomUUID()), /restore number/u);
    for (const login of [
      'north_star_customer',
      'north_star_runtime',
      'postgres',
    ])
      assert.match(
        await start(w.number, as(login)),
        /as north_star_visitor alone/u,
        login,
      );
    await pool.query('CREATE ROLE a_group NOLOGIN');
    try {
      await pool.query('GRANT a_group TO north_star_visitor');
      assert.match(await start(w.number), /in no group/u);
      await pool.query('REVOKE a_group FROM north_star_visitor');
      // The setting of guests takes the login of guests alone, in the same way.
      const guest = (login: string) =>
        start(w.number, {
          SITE_GUEST_DATABASE_URL: as(login).SITE_VISITOR_DATABASE_URL,
        });
      assert.equal(await guest('north_star_guest'), 'ok');
      for (const login of [
        'north_star_visitor',
        'north_star_runtime',
        'postgres',
      ])
        assert.match(await guest(login), /as north_star_guest alone/u, login);
      await pool.query('GRANT a_group TO north_star_guest');
      assert.match(
        await guest('north_star_guest'),
        /as north_star_guest alone, in no group/u,
      );
    } finally {
      await pool.query('DROP ROLE a_group');
    }
    // It loses its site when the domain of a passkey comes above it.
    const domain = (rp: string) =>
      pool.query(
        'UPDATE platform.contact_realms SET rp_id=$3 WHERE (tenant_id,environment_id)=($1,$2)',
        [w.scope.tenantId, w.scope.environmentId, rp],
      );
    await domain('harbour.test');
    assert.match(await start(w.number), /does not know this site/u);
    await domain('door.test');
  },
);

test('how long a page, a record and a picture take, one at a time and six at once', async (t) => {
  const { pool, connection } = await database;
  const w = await siteWorld(pool, connection);
  let site: Awaited<ReturnType<typeof startedSite>> | undefined;
  try {
    const door = await w.open();
    const { job } = await filled(w);
    for (let n = 0; n < 30; n += 1)
      await w.machine({ [NAME]: `M ${String(n)}` });
    /** `rush`: so many times six at once, with quiet between them, for without
     * it the site holds them for a rush that lasts (site-limits.ts). */
    const measured = async (
      what: string,
      ask: () => Promise<unknown>,
      rush?: number,
    ) => {
      for (const atOnce of [1, 6]) {
        const times: number[] = [];
        const rounds = rush ? (atOnce > 1 ? rush : 30) : Math.ceil(60 / atOnce);
        for (let round = 0; round < rounds; round += 1) {
          await Promise.all(
            Array.from({ length: atOnce }, async () => {
              const from = performance.now();
              await ask();
              times.push(performance.now() - from);
            }),
          );
          if (rush && atOnce > 1)
            await new Promise((done) => setTimeout(done, 2_000));
        }
        times.sort((a, b) => a - b);
        const [middle, most] = [0.5, 0.95].map((part) =>
          times[Math.floor(times.length * part)]!.toFixed(1),
        );
        t.diagnostic(
          `${what}, ${String(atOnce)} at once: ${middle!}, ${most!} ms`,
        );
      }
    };
    // By the five connections that the site has.
    const read = sitePool({ ...connection, user: 'north_star_visitor' });
    try {
      for (const [what, sql, values] of [
        ['site', 'outside_site($1,$2)', [WEST, w.number]],
        ['page', 'outside_page($1,$2)', [WEST, WORK]],
        ['records', 'outside_records($1,$2,NULL)', [door, RENT]],
        ['record', 'outside_record($1,$2,$3)', [door, ALL_VIEW, job]],
        [
          'picture',
          'outside_picture($1,$2,$3,$4)',
          [door, ALL_VIEW, job, RESULT.name],
        ],
      ] as const)
        await measured(`${what} in the database`, () =>
          read.query(`SELECT platform.${sql}`, [...values]),
        );
    } finally {
      await read.end();
    }
    // Each call from another address, as our own server in front says it: one
    // address may not ask so often (site-limits.ts).
    const started = await startedSite(connection, w.number, {
      settings: { SITE_PROXY_ADDRESSES: '127.0.0.1' },
    });
    site = started;
    let visitor = 0;
    const ask = (path: string) =>
      started.get(path, {
        'x-real-ip': `198.51.${String((visitor += 1) >> 8)}.${String(visitor & 255)}`,
      });
    const work = (await ask(`/${WORK}`)).text;
    for (const [what, path] of Object.entries({
      'first page': '/',
      'page with three views': `/${WORK}`,
      record: linksIn(work, 'r')[0]!,
      picture: linksIn(work, 'p')[0]!,
    }))
      await measured(
        `${what} from the site`,
        async () => {
          assert.equal((await ask(path)).status, 200);
        },
        3,
      );
  } finally {
    await site?.stop();
    await w.close(w.ana);
    await w.end();
  }
});
