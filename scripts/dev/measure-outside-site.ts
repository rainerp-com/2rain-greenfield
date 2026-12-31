/**
 * OUTSIDE-1: what the public site costs. `pages`: how long a page, a next page
 * and a search take in the database and from the site, one at a time and six at
 * once, with many records in one view. `staff`: how long a page of the staff
 * application takes while ten thousand calls a minute reach the site beside it,
 * from one address and from many, for its first page, for a search over five
 * thousand records, and for pages, pictures and baskets of fifty lines together.
 * `basket`: what a page costs with and without baskets, and what a basket does.
 * The site is a process of its own, as `staff
 * site` starts it, and so is what calls it. Not in the suite.
 *   PATH=/tmp/fakebin:$PATH node --import tsx scripts/dev/measure-outside-site.ts pages [records] | staff [seconds] [mixed] | basket
 */
import { fork, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { Agent, request } from 'node:https';

import {
  readSiteKeys,
  siteAddresses,
} from '../../apps/api/src/site-address.js';
import { guestCookie, newGuestKey } from '../../apps/api/src/site-guest.js';
import { SITE_SETTINGS } from '../../apps/api/src/site-settings.js';
import { recordStaffKinds } from '../../apps/api/src/staff-open-kinds.js';

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const spread = (all: readonly number[]) => {
  const sorted = [...all].sort((a, b) => a - b);
  const at = (part: number) =>
    sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * part))]!;
  return { middle: at(0.5), most: at(0.95), n: sorted.length };
};
const said = ({ middle, most, n }: ReturnType<typeof spread>) =>
  `${middle.toFixed(1)} (${most.toFixed(1)}) ms, ${String(n)} times`;

/** Calls a site so often a minute, each from its address, and counts answers. */
async function call(
  origin: string,
  aMinute: number,
  addresses: number,
  seconds: number,
  /** One after the other; with a cookie where a guest asks. */
  paths: readonly (readonly [string, string?])[],
) {
  const { hostname, port, host } = new URL(origin);
  const agent = new Agent({ keepAlive: true, maxSockets: 100 });
  const answers: Record<string, number> = {};
  const open: Promise<void>[] = [];
  const from = performance.now();
  for (let n = 0; n < (aMinute * seconds) / 60; n += 1) {
    const due = from + (n * 60_000) / aMinute;
    if (due > performance.now()) await wait(due - performance.now());
    const who = n % addresses;
    const [path, cookie] = paths[n % paths.length]!;
    open.push(
      new Promise((done) => {
        request(
          {
            agent,
            host: '127.0.0.1',
            port,
            path,
            servername: hostname,
            // A test's certificate, on this machine.
            rejectUnauthorized: false,
            headers: {
              host,
              ...(cookie && { cookie }),
              'x-real-ip': `198.${String(18 + (who >> 16))}.${String((who >> 8) & 255)}.${String(who & 255)}`,
            },
          },
          (res) => {
            const code = `${paths.length > 1 ? `${path.slice(0, 3)} ` : ''}${String(res.statusCode)}`;
            answers[code] = (answers[code] ?? 0) + 1;
            res.resume().on('end', done);
          },
        )
          .on('error', () => {
            answers.error = (answers.error ?? 0) + 1;
            done();
          })
          .end();
      }),
    );
  }
  await Promise.all(open);
  agent.destroy();
  return answers;
}

async function staff(seconds: number, mixed: boolean) {
  const { previewWorld } =
    await import('../../test/helpers/outside-preview-world.js');
  const { installed } =
    await import('../../test/helpers/role-reads-fixture.js');
  const {
    CHANGES_OF_MORE,
    PAGE_TITLE,
    Z,
    ZIBBET,
    zibbetColumn,
    zibbets,
    zibbetTable,
  } = await import('../../test/helpers/outside-more-world.js');
  const { addressOf, WEST, siteFiles } =
    await import('../../test/helpers/outside-site-world.js');
  const { writeSiteHost } = await import('../../apps/api/src/site-host.js');
  const { COMPANY } = await import('../../test/agent/agent-world.js');
  const { MACHINE, shopWith } =
    await import('../../test/helpers/outside-visitor-world.js');
  const { viewIdOf } = await import('../../test/helpers/outside-fixture.js');
  const { guestUrl } =
    await import('../../test/helpers/outside-guest-world.js');
  const changes: Parameters<typeof shopWith> = [
    ...CHANGES_OF_MORE,
    zibbets({ title: 'To keep', basket: 'yes' }),
    (now) => ({
      kind: 'declareOutsidePage',
      audience: 'everyone',
      title: 'To keep',
      parts: [`cards ${viewIdOf(now, 'To keep')}`],
    }),
  ];
  const { design } = shopWith(...changes);
  const w = await previewWorld(
    'measure-site-staff',
    installed(((one: unknown) => one) as never, changes),
    design,
    'everyone',
  );
  let child: ChildProcess | undefined;
  try {
    const scope = { tenantId: w.tenant, environmentId: w.environment };
    await writeSiteHost(w.admin, scope, COMPANY, WEST);
    for (let n = 0; n < 30; n += 1)
      await w.made(MACHINE, { name: `M ${String(n)}`, show_on_the_site: true });
    const one = await w.made(ZIBBET, { name: 'Zib', currency: 'CAD' });
    const table = `north_star_module."${zibbetTable.physicalTableName}"`;
    const { rows: kept } = await w.admin.query<{ columns: string }>(
      `SELECT string_agg(quote_ident(attname), ',') AS columns FROM pg_attribute
        WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''`,
      [table],
    );
    const { columns } = kept[0]!;
    await w.admin.query(
      `INSERT INTO ${table} (${columns}) SELECT ${columns} FROM generate_series(1,5000) n CROSS JOIN LATERAL (
         SELECT (jsonb_populate_record(t, to_jsonb(t) || jsonb_build_object('record_id', gen_random_uuid(),
             '${zibbetColumn(Z.name)}', 'Zib '||md5(n::text), '${zibbetColumn(Z.shown)}', true,
             '${zibbetColumn(Z.note)}', 'Note '||repeat(md5((n*7)::text)||' ', 6)))).*
           FROM ${table} t WHERE t.record_id=$1) x`,
      [one],
    );
    await w.admin.query('ANALYZE');
    const { rows } = await w.admin.query<{ number: string }>(
      'SELECT restore_generation AS number FROM platform.contact_realms',
    );
    const url = new URL(w.world.databaseUrl);
    const connection = {
      host: url.hostname,
      port: Number(url.port),
      database: url.pathname.slice(1),
    };
    const files = await siteFiles(connection, rows[0]!.number, {
      settings: {
        SITE_PROXY_ADDRESSES: '127.0.0.1',
        SITE_GUEST_DATABASE_URL: guestUrl(connection),
      },
    });
    await recordStaffKinds(w.admin, scope, true, {
      kinds: ['outsideBasket'],
      ruling: 'measured on a made-up shop',
    });
    // A hundred guests, each with fifty lines.
    const keys = Array.from({ length: 100 }, newGuestKey);
    const view = viewIdOf(design, 'To keep');
    await w.admin.query(
      `WITH made AS (INSERT INTO platform.outside_guests (tenant_id,environment_id,company_id,key_digest,restore_generation)
           SELECT $1,$2,$3,sha256(k),$4 FROM unnest($5::bytea[]) k RETURNING tenant_id,environment_id,guest_id)
       INSERT INTO platform.outside_begun (tenant_id,environment_id,guest_id,lines)
         SELECT m.*, (SELECT jsonb_agg(jsonb_build_object('view',$6::text,'record',z.record_id,'many',1)) FROM (SELECT record_id FROM ${table} LIMIT 50) z) FROM made m`,
      [w.tenant, w.environment, COMPANY, rows[0]!.number, keys, view],
    );
    const { rows: some } = await w.admin.query<{ id: string }>(
      `SELECT record_id AS id FROM ${table} LIMIT 50`,
    );
    const { rows: doors } = await w.admin.query<{ id: string }>(
      "SELECT door_id AS id FROM platform.outside_doors WHERE state='live'",
    );
    const addresses = siteAddresses(
      readSiteKeys(`1 ${files.key}`, Date.now()),
      WEST,
      Date.now,
    );
    child = spawn(
      process.execPath,
      ['--import', 'tsx', 'apps/api/src/site-main.ts'],
      {
        env: Object.fromEntries(
          SITE_SETTINGS.map((key) => [
            key,
            (files.environment as NodeJS.ProcessEnv)[key] ?? process.env[key],
          ]),
        ),
        stdio: ['ignore', 'pipe', 'inherit'],
      },
    );
    await once(child.stdout!, 'data');
    const cookie = { cookie: 'northstar-demo-actor=manager' };
    const home = await (await fetch(w.app.baseUrl, { headers: cookie })).text();
    const to = [...home.matchAll(/href="([^"]*)"/gu)]
      .map(([, one]) => one!.replaceAll('&amp;', '&'))
      .find((one) => one.includes(MACHINE));
    if (!to) throw new Error('no list of the machines on the first page');
    const list = new URL(to, w.app.baseUrl);
    list.searchParams.set(
      `northstar.app:parameter.${MACHINE}_list_legal_entity_scope`,
      COMPANY,
    );
    /** The list of machines, again and again, as somebody works in it. */
    const timed = async (until: () => boolean) => {
      const times: number[] = [];
      while (!until()) {
        const from = performance.now();
        const page = await fetch(list, { headers: cookie });
        const text = await page.text();
        if (page.status !== 200 || !text.includes('M 1'))
          throw new Error(
            `the staff page ${list.search}: ${String(page.status)} ${text.replaceAll(/<style.*?<\/style>|<script.*?<\/script>|<[^>]*>/gsu, ' ').slice(0, 300)}`,
          );
        times.push(performance.now() - from);
        await wait(50);
      }
      return spread(times);
    };
    const alone = async () => {
      const end = performance.now() + (seconds * 1_000) / 2;
      return timed(() => performance.now() > end);
    };
    await alone();
    console.log(`the staff list alone: ${said(await alone())}`);
    const search = `/${addressOf(design, PAGE_TITLE)}?list=1&find=zib+abc+note`;
    // Every hall full: a search, a picture that is asked for and is not there,
    // and a basket.
    const all = keys.flatMap((key, n): [string, string?][] => [
      [search],
      [
        `/p/${addresses.write('picture', [doors[0]!.id, view, some[n % 50]!.id, 'f'.repeat(32)])}`,
      ],
      ['/b/', guestCookie(key).split(';')[0]!],
    ]);
    const runs: [string, number, [string, string?][]][] = mixed
      ? [['searches, pictures and baskets', 1_000, all]]
      : [
          ['the first page', 1, [['/']]],
          ['the first page', 1_000, [['/']]],
          ['a search', 1_000, [[search]]],
        ];
    for (const [what, visitors, paths] of runs) {
      const caller = fork(
        process.argv[1]!,
        [
          'call',
          files.origin,
          '10000',
          String(visitors),
          String(seconds),
          JSON.stringify(paths),
        ],
        { execArgv: process.execArgv, stdio: 'inherit' },
      );
      let answers: unknown;
      caller.on('message', (message) => (answers = message));
      const beside = await timed(() => answers !== undefined);
      console.log(
        `beside 10,000 calls a minute from ${String(visitors)} addresses for ${what}: ${said(beside)}; answers ${JSON.stringify(answers)}`,
      );
      console.log(`alone again: ${said(await alone())}`);
    }
    child.kill('SIGTERM');
    await once(child, 'exit');
    await files.remove();
  } finally {
    child?.kill('SIGKILL');
    await w.app.close();
    await w.cleaner.end();
  }
}

/** One view with so many records, in an order, searched and narrowed. */
async function pages(many: number) {
  const {
    makeMoreTables,
    moreWorld,
    moreShop,
    PAGE_TITLE,
    sizeOf,
    Z,
    ZIBBETS,
    zibbetColumn,
    zibbetTable,
  } = await import('../../test/helpers/outside-more-world.js');
  const { addressOf, startedSite, WEST } =
    await import('../../test/helpers/outside-site-world.js');
  const { writeSiteHost } = await import('../../apps/api/src/site-host.js');
  const { sitePool } = await import('../../apps/api/src/site-main.js');
  const { loadMigrations, runMigrations } =
    await import('../../packages/postgres-provider/src/migrations.js');
  const { withEphemeralPostgres } =
    await import('../../test/helpers/postgres.js');
  await withEphemeralPostgres(
    'measure-site-pages',
    async ({ pool, connection }) => {
      const client = await pool.connect();
      try {
        const all = await loadMigrations('db/migrations');
        const at = all.findIndex(({ name }) =>
          name.endsWith('_outside_visitor.sql'),
        );
        await runMigrations(client, all.slice(0, at));
        await makeMoreTables(client);
        await runMigrations(client, all);
      } finally {
        client.release();
      }
      const w = await moreWorld(pool, connection);
      const door = await w.open();
      const columns = Object.entries({
        [Z.name]: "'Zib '||md5(n::text)",
        [Z.note]: "'Note '||repeat(md5((n*7)::text)||' ', 6)",
        [Z.count]: 'n%97',
        [Z.size]: `CASE WHEN n%3=0 THEN '${sizeOf('large')}' ELSE '${sizeOf('small')}' END`,
        [Z.ready]: 'n%2=0',
        [Z.currency]: "'CAD'",
        [Z.rent]: 'n%500',
        [Z.shown]: 'true',
      });
      await pool.query(
        `INSERT INTO north_star_module."${zibbetTable.physicalTableName}" (tenant_id,environment_id,record_id,legal_entity_id,${columns.map(([id]) => `"${zibbetColumn(id)}"`).join(',')})
         SELECT $1,$2,gen_random_uuid(),$3,${columns.map(([, value]) => value).join(',')} FROM generate_series(1,${String(many)}) n`,
        [w.scope.tenantId, w.scope.environmentId, w.west],
      );
      await pool.query('ANALYZE');
      await writeSiteHost(pool, w.scope, w.west, WEST);
      const { rows } = await pool.query<{ number: string; middle: string }>(
        `SELECT (SELECT restore_generation FROM platform.contact_realms WHERE (tenant_id,environment_id)=($1,$2)) AS number,
            (SELECT record_id FROM north_star_module."${zibbetTable.physicalTableName}" ORDER BY "${zibbetColumn(Z.name)}" OFFSET ${String(many / 2)} LIMIT 1) AS middle`,
        [w.scope.tenantId, w.scope.environmentId],
      );
      const { number, middle } = rows[0]!;
      const measured = async (
        name: string,
        ask: () => Promise<unknown>,
        /** Between six and the next six: without it they are a rush that lasts
         * (site-limits.ts). */
        quietMs = 0,
        calls = 60,
      ) => {
        const all = [];
        for (const together of [1, 6]) {
          const times: number[] = [];
          for (let n = 0; n < calls / together + 1; n += 1) {
            const round = await Promise.all(
              Array.from({ length: together }, async () => {
                const from = performance.now();
                await ask();
                return performance.now() - from;
              }),
            );
            // The first makes the connections.
            if (n) times.push(...round);
            if (together > 1) await wait(quietMs);
          }
          all.push(said(spread(times)));
        }
        console.log(
          `${name}: one at a time ${all[0]!}; six at once ${all[1]!}`,
        );
      };
      console.log(`${String(many)} records in the view`);
      const read = sitePool({ ...connection, user: 'north_star_visitor' });
      const asks: Record<string, [string | null, unknown]> = {
        'a page': [null, null],
        'a next page, from the middle': [middle, null],
        'a search that finds a few': [null, { search: 'zib abc' }],
        'a search that finds nothing': [null, { search: 'zz yy xx' }],
        'a choice and a search, from the middle': [
          middle,
          { search: 'ab', by: { Size: 'Large', Ready: 'yes' } },
        ],
      };
      for (const [name, [after, asked]] of Object.entries(asks))
        await measured(`the database, ${name}`, () =>
          read.query('SELECT platform.outside_records($1,$2,$3,$4)', [
            door,
            ZIBBETS,
            after,
            asked,
          ]),
        );
      await read.end();
      const site = await startedSite(connection, number, {
        settings: { SITE_PROXY_ADDRESSES: '127.0.0.1' },
      });
      let visitor = 0;
      const get = async (path: string) => {
        visitor += 1;
        const got = await site.get(path, {
          'x-real-ip': `198.18.${String(visitor >> 8)}.${String(visitor & 255)}`,
        });
        if (got.status !== 200) throw new Error(String(got.status));
        return got;
      };
      const page = `/${addressOf(moreShop.design, PAGE_TITLE)}`;
      const next = /<a href="([^"#]*)[^"]*">Show more/u
        .exec((await get(page)).text)![1]!
        .replaceAll('&amp;', '&');
      for (const [name, path] of Object.entries({
        'a page': page,
        'a next page': next,
        'a search': `${page}?list=1&find=zib+abc`,
      })) {
        await measured(`the site, ${name}`, () => get(path), 2_000);
        // Long enough that nearly all of it is the rush that lasts.
        await measured(
          `the site without a pause, ${name}`,
          () => get(path),
          0,
          300,
        );
      }
      await site.stop();
      await w.end();
    },
    { dataSizeMegabytes: 512 },
  );
}

/** The same page of a site that keeps baskets and of one that does not, and what
 * is asked of a basket, one at a time. */
async function basket() {
  const { guestUrl, guestWorld } =
    await import('../../test/helpers/outside-guest-world.js');
  const { addressOf, FIND, siteShop, startedSite } =
    await import('../../test/helpers/outside-site-world.js');
  const { NAME } = await import('../../test/helpers/outside-visitor-world.js');
  const { makeLineTables } =
    await import('../../test/helpers/outside-lines-world.js');
  const { loadMigrations, runMigrations } =
    await import('../../packages/postgres-provider/src/migrations.js');
  const { withEphemeralPostgres } =
    await import('../../test/helpers/postgres.js');
  await withEphemeralPostgres(
    'measure-site-basket',
    async ({ pool, connection }) => {
      const client = await pool.connect();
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
      const w = await guestWorld(pool, connection);
      await w.open();
      const ids: string[] = [];
      for (let n = 0; n < 50; n += 1)
        ids.push(await w.machine({ [NAME]: `Saw ${String(n + 10)}` }));
      const few = await w.came(ids[0]!);
      const many = await w.came(ids[0]!);
      for (const id of ids.slice(1)) await w.keep(many, id);
      await pool.query('ANALYZE');
      const settings = { SITE_PROXY_ADDRESSES: '127.0.0.1' };
      const plain = await startedSite(connection, w.number, { settings });
      const keeps = await startedSite(connection, w.number, {
        settings: {
          ...settings,
          SITE_GUEST_DATABASE_URL: guestUrl(connection),
        },
      });
      const page = `/${addressOf(siteShop.design, FIND)}`;
      let visitor = 0;
      const from = () => ({
        'x-real-ip': `198.18.0.${String((visitor += 1) % 250)}`,
      });
      const what = /name="what" value="([^"]+)"/u.exec(
        (await keeps.get(page, from())).text,
      )![1]!;
      const asks: Record<string, () => Promise<{ status: number }>> = {
        'a page without baskets': () => plain.get(page, from()),
        'a page with them': () => keeps.get(page, from()),
        'the first thing kept': () => keeps.get('/b/keep', from(), { what }),
        ...Object.fromEntries(
          (
            [
              ['one line', few],
              ['fifty lines', many],
            ] as const
          ).flatMap(([size, key]) => {
            const cookie = `__Host-basket=${key.toString('base64url')}`;
            return [
              [
                `a basket of ${size}`,
                () => keeps.get('/b/', { ...from(), cookie }),
              ],
              [
                `a press that changes one of ${size}`,
                () =>
                  keeps.get(
                    '/b/keep',
                    { ...from(), cookie },
                    { what, many: '2' },
                  ),
              ],
            ];
          }),
        ),
      };
      // Few of each: a guest asks thirty times a minute of a basket.
      for (const [name, ask] of Object.entries(asks)) {
        const times: number[] = [];
        for (let n = 0; n < 15; n += 1) {
          const at = performance.now();
          const { status } = await ask();
          if (status >= 400) throw new Error(`${name}: ${String(status)}`);
          if (n) times.push(performance.now() - at);
          await wait(200);
        }
        console.log(`${name}: ${said(spread(times))}`);
      }
      await plain.stop();
      await keeps.stop();
      await w.end();
    },
  );
}

const [, , what, ...given] = process.argv;
if (what === 'call') {
  const [origin, aMinute, addresses, seconds, paths] = given;
  void call(
    origin!,
    Number(aMinute),
    Number(addresses),
    Number(seconds),
    JSON.parse(paths!) as [string, string?][],
  ).then((answers) => process.send!(answers, () => process.disconnect()));
} else if (what === 'pages') void pages(Number(given[0] ?? 5_000));
else if (what === 'staff')
  void staff(Number(given[0] ?? 60), given[1] === 'mixed').then(() =>
    process.exit(),
  );
else if (what === 'basket') void basket();
