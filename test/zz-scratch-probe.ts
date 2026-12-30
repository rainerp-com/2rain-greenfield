import { readFileSync, writeFileSync } from 'node:fs';
import { AsyncLocalStorage } from 'node:async_hooks';
import pg from 'pg';
import { openComposedApplicationRuntime } from '../apps/api/src/composition-root.js';
import { COMPANY } from './agent/agent-world.js';
void (async () => {
  const world = JSON.parse(readFileSync(process.env.WORLD!, 'utf8'));
  const port = process.env.PGPORT_X!;
  let log: { sql: string; ms: number }[] = [];
  const q = pg.Client.prototype.query;
  pg.Client.prototype.query = function (this: any, ...a: any[]) {
    const sql = typeof a[0] === 'string' ? a[0] : (a[0]?.text ?? '');
    const e: any = { sql, ms: 0 };
    if (process.env.TRACE) {
      Error.stackTraceLimit = 60;
      e.at = new Error()
        .stack!.split('\n')
        .slice(1)
        .map((l) =>
          l.replace(/^\s*at (async )?/, '').replace(/\(.*\/src\//, '('),
        )
        .filter(
          (l) =>
            !/node_modules|node:|request-context|zz-scratch|charge-page|AsyncLocal/.test(
              l,
            ),
        )
        .slice(0, 9)
        .join(' < ');
    }
    log.push(e);
    const t = performance.now();
    const r = (q as any).apply(this, a);
    if (r?.then) {
      r.then(
        () => {
          e.ms = performance.now() - t;
        },
        () => {},
      );
    }
    return r;
  } as any;
  const runtime = await openComposedApplicationRuntime({
    databaseUrl: `postgresql://postgres@127.0.0.1:${port}/postgres`,
    tenantSlug: 'speed-scratch',
  });
  const pool = new pg.Pool({
    connectionString: `postgresql://postgres@127.0.0.1:${port}/postgres`,
  });
  const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
  const N = 'northstar.app:';
  const read = async (ids: string[], more: any = {}, type = 'custom_orders') =>
    runtime.entry.run(manager, async (view) => {
      const c = runtime.chargesSoFar;
      const rec = [];
      for (const id of ids) rec.push({ recordId: id, revision: revs.get(id)! });
      const t = performance.now();
      log = [];
      const cpu = process.cpuUsage();
      const r = await c.read(view, {
        quoteQueryId: c.quoteFor(view, `${N}entity.${type}`)!,
        records: rec,
        company: COMPANY,
        ...more,
      });
      const u = process.cpuUsage(cpu);
      return { r, ms: performance.now() - t, cpu: u.user / 1000, log };
    });
  const revs = new Map<string, number>();
  const tables = (
    await pool.query(
      "select c.oid::regclass::text t from pg_class c join pg_attribute a on a.attrelid=c.oid and a.attname='record_id' join pg_attribute b on b.attrelid=c.oid and b.attname='revision' join pg_attribute d on d.attrelid=c.oid and d.attname='archived_at' where c.relkind in ('r','p')",
    )
  ).rows.map((r) => r.t);
  for (const t of tables)
    for (const r of (
      await pool.query(`select record_id::text id, revision::int rev from ${t}`)
    ).rows)
      revs.set(r.id, r.rev);
  const all = world.orders.map((o: any) => o.id);
  const summary = (l: typeof log) => {
    const m = new Map<string, [number, number]>();
    for (const { sql, ms } of l) {
      const k = sql.replace(/\s+/g, ' ').slice(0, 150);
      const v = m.get(k) ?? [0, 0];
      v[0]++;
      v[1] += ms;
      m.set(k, v);
    }
    return [...m]
      .sort((a, b) => b[1][1] - a[1][1])
      .slice(0, Number(process.env.TOP ?? 25))
      .map(
        ([k, [n, ms]]) =>
          `${String(n).padStart(4)} ${ms.toFixed(0).padStart(6)}ms ${k}`,
      )
      .join('\n');
  };
  for (let k = 0; k < 6; k++) {
    const x = await read([all[(k % 3) + 5]!]);
    console.log(
      `one record: ${x.ms.toFixed(0)} ms cpu ${x.cpu.toFixed(0)} statements ${x.log.length}`,
      k === 5 ? '\n' + summary(x.log) : '',
    );
  }
  const quick = { together: () => undefined };
  for (let k = 0; k < 3; k++) {
    const x = await read(all);
    const c: any = (x.r as any).cells;
    console.log(
      `page of ${all.length}: ${x.ms.toFixed(0)} ms cpu ${x.cpu.toFixed(0)} statements ${x.log.length}`,
      'later',
      Object.values(c).filter((v: any) =>
        /Open this record/.test(v.reason ?? ''),
      ).length,
    );
    if (k === 2 && process.env.PAGE) console.log(summary(x.log));
  }
  if (process.env.TRACE) {
    const x = await read([all[Number(process.env.TRACE)]!]);
    for (const e of x.log as any[])
      console.log(
        e.ms.toFixed(1),
        e.sql.replace(/\s+/g, ' ').slice(0, 110),
        '\n      ',
        e.at,
      );
  }
  if (process.env.DUMP) {
    const out: any = {};
    for (const [name, more] of Object.entries({
      plain: {},
      due: { due: true },
      finished: { finished: true },
      anyStage: { anyStage: true },
    }))
      for (const id of all) out[`${name}:${id}`] = (await read([id], more)).r;
    writeFileSync(process.env.DUMP, JSON.stringify(out, null, 1));
  }
  await pool.end();
  process.exit(0);
})();
