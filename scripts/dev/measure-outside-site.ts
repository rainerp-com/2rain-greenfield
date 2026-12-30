/**
 * OUTSIDE-1: what the public site costs. `pages`: how long a page, a next page
 * and a search take in the database and from the site, one at a time and six at
 * once, with many records in one view. `staff`: how long a page of the staff
 * application takes while ten thousand calls a minute reach the site beside it,
 * from one address and from many. The site is a process of its own, as `staff
 * site` starts it, and so is what calls it. Not in the suite.
 *   PATH=/tmp/fakebin:$PATH node --import tsx scripts/dev/measure-outside-site.ts staff [seconds]
 */
import { fork, spawn } from 'node:child_process';
import { once } from 'node:events';
import { Agent, request } from 'node:https';

import { SITE_SETTINGS } from '../../apps/api/src/site-settings.js';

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
    open.push(
      new Promise((done) => {
        request(
          {
            agent,
            host: '127.0.0.1',
            port,
            path: '/',
            servername: hostname,
            // A test's certificate, on this machine.
            rejectUnauthorized: false,
            headers: {
              host,
              'x-real-ip': `198.${String(18 + (who >> 16))}.${String((who >> 8) & 255)}.${String(who & 255)}`,
            },
          },
          (res) => {
            const code = String(res.statusCode);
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

async function staff(seconds: number) {
  const { previewWorld } =
    await import('../../test/helpers/outside-preview-world.js');
  const { installed } =
    await import('../../test/helpers/role-reads-fixture.js');
  const { CHANGES_OF_PARTS, partShop } =
    await import('../../test/helpers/outside-parts-world.js');
  const { WEST, siteFiles } =
    await import('../../test/helpers/outside-site-world.js');
  const { writeSiteHost } = await import('../../apps/api/src/site-host.js');
  const { COMPANY } = await import('../../test/agent/agent-world.js');
  const { MACHINE } =
    await import('../../test/helpers/outside-visitor-world.js');
  const w = await previewWorld(
    'measure-site-staff',
    installed(((one: unknown) => one) as never, CHANGES_OF_PARTS),
    partShop.design,
    'everyone',
  );
  try {
    const scope = { tenantId: w.tenant, environmentId: w.environment };
    await writeSiteHost(w.admin, scope, COMPANY, WEST);
    for (let n = 0; n < 30; n += 1)
      await w.made(MACHINE, { name: `M ${String(n)}`, show_on_the_site: true });
    const { rows } = await w.admin.query<{ number: string }>(
      'SELECT restore_generation AS number FROM platform.contact_realms',
    );
    const url = new URL(w.world.databaseUrl);
    const files = await siteFiles(
      {
        host: url.hostname,
        port: Number(url.port),
        database: url.pathname.slice(1),
      },
      rows[0]!.number,
      { settings: { SITE_PROXY_ADDRESSES: '127.0.0.1' } },
    );
    const child = spawn(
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
    for (const addresses of [1, 1_000]) {
      const caller = fork(
        process.argv[1]!,
        ['call', files.origin, '10000', String(addresses), String(seconds)],
        { execArgv: process.execArgv, stdio: 'inherit' },
      );
      let answers: unknown;
      caller.on('message', (message) => (answers = message));
      const beside = await timed(() => answers !== undefined);
      console.log(
        `beside 10,000 calls a minute from ${String(addresses)} addresses: ${said(beside)}; answers ${JSON.stringify(answers)}`,
      );
      console.log(`alone again: ${said(await alone())}`);
    }
    child.kill('SIGTERM');
    await once(child, 'exit');
    await files.remove();
  } finally {
    await w.app.close();
    await w.cleaner.end();
  }
}

const [, , what, ...given] = process.argv;
if (what === 'call') {
  const [origin, aMinute, addresses, seconds] = given;
  void call(origin!, Number(aMinute), Number(addresses), Number(seconds)).then(
    (answers) => process.send!(answers, () => process.disconnect()),
  );
} else if (what === 'staff')
  void staff(Number(given[0] ?? 60)).then(() => process.exit());
