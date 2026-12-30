import { performance } from 'node:perf_hooks';
import { startComposedApplication } from './composition-root.js';
import { refuseStaleNodeZoneData } from '../../../packages/postgres-provider/src/zone-data-guard.js';
/**
 * SPEED-1 slice 6: a record page's wall and CPU time, the same way under tsx
 * and compiled, on one machine:
 *
 *   DATABASE_URL=postgresql://postgres@127.0.0.1:PORT/postgres \
 *     node --import tsx apps/api/src/measure-page.ts
 *   DATABASE_URL=... node scripts/start-production.mjs dist/apps/api/src/measure-page.js
 *
 * It installs the demo seed into a fresh database and takes the first record
 * that a list of the menu opens, or the page `MEASURE_PATH` names. It loads that
 * page `MEASURE_WARMUP` times (default 5), then `MEASURE_RUNS` times
 * (default 20), and prints one JSON line: median and p95 wall per request at
 * the client, the server's own `app` duration, and this process's CPU per
 * request (server and client share the process). The database must be empty.
 */
// TIME-ZONE-DATA-1 (R1): refuse old Node zone data before anything else (the
// composition root then checks the database's).
refuseStaleNodeZoneData();
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
    process.stderr.write('MEASURE_PAGE_FAILED DATABASE_URL is required\n');
    process.exit(1);
}
const warmup = Number(process.env.MEASURE_WARMUP ?? 5);
const runs = Number(process.env.MEASURE_RUNS ?? 20);
const app = await startComposedApplication({
    databaseUrl,
    port: 0,
    seedProfile: 'demo',
    tenantSlug: 'measure-page',
});
try {
    const linksOf = (html) => [...html.matchAll(/href="([^"]+)"/gu)].map(([, href]) => href.replaceAll('&amp;', '&'));
    /** The server answers an address without a company by naming one with it. */
    const get = async (path) => {
        const answer = await fetch(new URL(path, app.baseUrl), {
            redirect: 'manual',
        });
        const there = answer.headers.get('location');
        return there === null ? answer : get(there);
    };
    const read = async (path) => (await get(path)).text();
    const recordPage = async () => {
        for (const list of linksOf(await read('/')))
            if (list.startsWith('/?surface=')) {
                const found = linksOf(await read(list)).find((href) => /[?&]record=[0-9a-f-]{36}/u.test(href));
                if (found)
                    return found;
            }
        throw new Error('no list of the menu opens a record');
    };
    const page = new URL((await get(process.env.MEASURE_PATH ?? (await recordPage()))).url);
    const shown = page.searchParams.get('record') ?? '';
    const load = async () => {
        const started = performance.now();
        const response = await get(page.href);
        const html = await response.text();
        const wall = performance.now() - started;
        if (response.status !== 200 || !html.includes(shown))
            throw new Error(`the page did not render (${response.status})`);
        const server = /(?:^|,\s*)app;dur=([\d.]+)/u.exec(response.headers.get('server-timing') ?? '');
        return { server: server ? Number(server[1]) : Number.NaN, wall };
    };
    for (let index = 0; index < warmup; index += 1)
        await load();
    const walls = [];
    const servers = [];
    const cpu = process.cpuUsage();
    for (let index = 0; index < runs; index += 1) {
        const sample = await load();
        walls.push(sample.wall);
        servers.push(sample.server);
    }
    const used = process.cpuUsage(cpu);
    const quantile = (values, q) => {
        const sorted = [...values].sort((left, right) => left - right);
        return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
    };
    process.stdout.write(`MEASURE_PAGE ${JSON.stringify({
        surface: page.searchParams.get('surface'),
        cpuMillisecondsPerRequest: Number(((used.user + used.system) / 1000 / runs).toFixed(1)),
        node: process.version,
        runs,
        serverMedianMilliseconds: Number(quantile(servers, 0.5).toFixed(1)),
        wallMedianMilliseconds: Number(quantile(walls, 0.5).toFixed(1)),
        wallP95Milliseconds: Number(quantile(walls, 0.95).toFixed(1)),
    })}\n`);
}
finally {
    await app.close();
}
