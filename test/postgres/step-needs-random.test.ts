// postgres-suite: postgres-881 (estimate 150 s)
/**
 * OUTSIDE-1-A2 on PostgreSQL: designs nobody chose, records nobody chose. Before
 * each press the page's reader says what the action still needs; the press then
 * says whether that was right, for every kind that needs no engine, "asked only
 * when" with it (`needs-beside.ts` does the same in the tests of the engines).
 * And of what somebody may not see, the reader tells the same whatever it is.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyCustomizationPatches,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import type {
  NeedKind,
  StepNeeds,
} from '../../packages/canonical-model/src/step-needs.js';
import {
  field,
  operation,
  option,
  ZIBBET,
} from '../helpers/asked-when-design.js';
import { differs } from '../helpers/needs-beside.js';
import { COMPANY, roleReadsWorldOf } from '../helpers/role-reads-world.js';
import {
  ACTIONS,
  actionOf,
  dice,
  PLAIN_KINDS,
  randomDesign,
  type Dice,
} from '../helpers/step-needs-design.js';
import { readApp } from '../helpers/labour-cost-fixture.js';
import { releaseOf } from '../helpers/time-billing-fixture.js';

const Z = 'custom_zibbet';
/** Another one with NEEDS_SEED; a failure names the one it was. */
const SEEDS = (process.env.NEEDS_SEED ?? '20261230,7')
  .split(',')
  .map((one) => Number(one));
type World = Awaited<ReturnType<typeof roleReadsWorldOf>>;

const release = (patches: readonly unknown[]) => {
  const chain = patches.map((patch): CustomizationPatch => {
    const read = parseCustomizationPatch(patch);
    assert.ok(read.status === 'parsed', JSON.stringify([patch, read]));
    return read.patch;
  });
  const base = readApp();
  const done = applyCustomizationPatches(base as never, chain);
  assert.ok(done.status === 'applied', JSON.stringify(done).slice(0, 900));
  return releaseOf({
    ...(done.authored as unknown as Record<string, unknown>),
    package: base.package,
  });
};

const needsOf = async (
  w: World,
  actor: World['ana']['actor'],
  recordId: string,
): Promise<readonly StepNeeds[]> => {
  const told = await w.run(actor, (view) =>
    w.world.runtime.operationGateway.whatIsNeeded(
      view as never,
      { entityId: ZIBBET, recordId },
      ACTIONS.map((one) => operation(actionOf(one))),
      COMPANY,
    ),
  );
  assert.ok(told, 'the page of the record is theirs to read');
  return told;
};
const GUARD = /MODULE_TRANSITION_GUARD_REFUSED/u;

for (const seed of SEEDS)
  test(
    `what a step still needs, design ${String(seed)}`,
    {
      timeout: 900_000,
    },
    async (t) => {
      const d = dice(seed);
      const seen = new Map<NeedKind, Set<string>>();
      const w = await roleReadsWorldOf(
        `needs-${String(seed)}`,
        release(randomDesign(d)),
      );
      /** Things to link to, made once. */
      const pool = await things(w);
      // One that never moves on, so that another "Same" is always there.
      await w.made(Z, { name: 'Same' });
      const zibbet = () => someZibbet(w, d, pool);

      await t.test('the page and the press say the same', async () => {
        let compared = 0;
        for (let k = 0; k < 45; k += 1) {
          const id = await zibbet();
          const told = await needsOf(w, w.ana.actor, id);
          assert.equal(told.length, ACTIONS.length);
          for (const action of d.shuffled(ACTIONS)) {
            const one = told.find(
              ({ operationId }) => operationId === operation(actionOf(action)),
            )!;
            assert.equal(one.stands, 'here');
            assert.ok(
              one.needs.every(
                ({ state }) => state === 'met' || state === 'missing',
              ),
              `design ${String(seed)}: ${JSON.stringify(one.needs)}`,
            );
            const refused = await w
              .act(
                w.ana,
                Z,
                `action_${action.toLowerCase().replace(' ', '_')}`,
                id,
              )
              .then(
                (result) => {
                  assert.equal(result.outcome, 'succeeded');
                  return null;
                },
                (error: unknown) => {
                  assert.match(
                    `${String((error as { code?: string }).code)}`,
                    GUARD,
                  );
                  return (error as Error).message;
                },
              );
            assert.equal(
              differs(one, refused),
              null,
              `OUTSIDE-1-A2 random, design ${String(seed)}, ${action}: ${JSON.stringify(one.needs)}`,
            );
            compared += 1;
            for (const { kind, state } of one.needs)
              seen.set(kind, (seen.get(kind) ?? new Set()).add(state));
            if (refused === null) {
              const after = await needsOf(w, w.ana.actor, id);
              assert.deepEqual(
                after.find((step) => step.operationId === one.operationId),
                { ...one, stands: 'over', needs: [] },
              );
              break;
            }
          }
        }
        assert.ok(compared > 60, String(compared));
        for (const kind of PLAIN_KINDS)
          assert.ok(
            seen.get(kind)?.has('missing'),
            `${kind} never stood in the way in design ${String(seed)}`,
          );
      });

      await t.test('what somebody may not see tells nothing', async () => {
        // Ben may read Zibbets and their lines, and of what those name nothing: no
        // Gadget, no Plonk and no Quillon.
        await w.holdsOnly(w.ben, {
          key: 'technician',
          may: (id) => !/custom_(?:plonk|quillon|gadget)/u.test(id),
        });
        let hidden = 0;
        for (let k = 0; k < 8; k += 1) {
          const [gadget, plonk, base] = [
            await w.made('custom_gadget', { name: 'G', worth: '10' }),
            await w.made('custom_plonk', { name: 'Hush', kind: null }),
            await w.made('custom_quillon', { name: 'Hush too' }),
          ];
          const id = await someZibbet(w, d, {
            gadgets: [gadget],
            plonks: [plonk],
            quillons: [base],
          });
          const first = await needsOf(w, w.ben.actor, id);
          const said = JSON.stringify(first);
          assert.doesNotMatch(said, /Hush|50000/u);
          hidden += first
            .flatMap(({ needs }) => needs)
            .filter(
              ({ state, asked }) => state === 'looked' || asked === 'unknown',
            ).length;
          // Everything he may not see is now something else.
          await w.act(w.ana, 'custom_gadget', 'update', gadget, {
            patch: { [field('custom_gadget_worth')]: '60000' },
          });
          await w.act(w.ana, 'custom_plonk', 'action_agree', plonk);
          await w.act(w.ana, 'custom_quillon', 'action_open_it', base);
          assert.equal(
            JSON.stringify(await needsOf(w, w.ben.actor, id)),
            said,
            `OUTSIDE-1-A2 told, design ${String(seed)}`,
          );
        }
        assert.ok(
          hidden > 8,
          `only ${String(hidden)} things were kept from him`,
        );
      });

      await t.test('looking holds nothing and waits for nobody', async () => {
        const id = await zibbet();
        const client = await w.admin.connect();
        try {
          await client.query('BEGIN');
          await client.query('SELECT set_config($1,$2,true)', [
            'statement_timeout',
            '60000',
          ]);
          for (const table of await tablesOf(client))
            await client.query(`SELECT 1 FROM ${table} FOR UPDATE`);
          const told = await needsOf(w, w.ana.actor, id);
          assert.ok(
            told
              .flatMap(({ needs }) => needs)
              .every(({ state }) => state !== 'unread'),
            'OUTSIDE-1-A2 held',
          );
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
      });
    },
  );

/** The tables of the made-up types. */
async function tablesOf(client: {
  query: (
    sql: string,
  ) => Promise<{ rows: readonly { readonly name: string }[] }>;
}): Promise<readonly string[]> {
  const { rows } = await client.query(
    `SELECT DISTINCT format('north_star_module.%I', e->>'physicalTableName') AS name
       FROM platform.release_artifact_blobs blob
      CROSS JOIN LATERAL jsonb_array_elements(convert_from(blob.canonical_bytes, 'UTF8')::jsonb->'entities') e
      WHERE blob.artifact_kind = 'projectionChunk' AND e ? 'physicalTableName'
        AND e->>'entityId' ~ 'custom_(zibbet|plonk|quillon|gadget)'`,
  );
  assert.ok(rows.length >= 5, JSON.stringify(rows));
  return rows.map(({ name }) => name);
}

interface Pool {
  readonly gadgets: readonly string[];
  readonly plonks: readonly string[];
  readonly quillons: readonly string[];
}
async function things(w: World): Promise<Pool> {
  const plonks = [
    await w.made('custom_plonk', { name: 'Asked one' }),
    await w.made('custom_plonk', { name: 'Agreed one' }),
  ];
  await w.act(w.ana, 'custom_plonk', 'action_agree', plonks[1]!);
  const quillons = [
    await w.made('custom_quillon', { name: 'Q1' }, { plonk: plonks[0]! }),
    await w.made('custom_quillon', { name: 'Q2' }, { plonk: plonks[1]! }),
    await w.made('custom_quillon', { name: 'Q3' }, { plonk: plonks[1]! }),
  ];
  await w.act(w.ana, 'custom_quillon', 'action_open_it', quillons[1]!);
  return {
    gadgets: [
      await w.made('custom_gadget', { name: 'G', worth: '50000' }),
      await w.made('custom_gadget', { name: 'D', worth: '50000.01' }),
    ],
    plonks,
    quillons,
  };
}

/** A Zibbet nobody chose, with its lines and what links to it. */
async function someZibbet(w: World, d: Dice, pool: Pool): Promise<string> {
  const maybe = <T>(value: T, chance = 0.6): T | null =>
    d.next() < chance ? value : null;
  const day = (add: number) =>
    new Date(Date.now() + add * 86_400_000).toISOString().slice(0, 10);
  const linked = (of: readonly string[], chance?: number) =>
    maybe(d.one(of), chance);
  const base = linked(pool.quillons, 0.7);
  const plonk = linked(pool.plonks, 0.75);
  const spare =
    d.next() < 0.5 ? await w.made('custom_gadget', { name: 'Spare' }) : null;
  const id = await w.made(
    Z,
    {
      name: d.next() < 0.3 ? 'Same' : `Z${String(d.upTo(1e9))}`,
      fee: maybe(d.one(['100', '100.01', '5'])),
      back_on: maybe(day(d.one([2, 30]))),
      note: maybe('Agreed', 0.7),
      reason: maybe('Because', 0.7),
    },
    { ...(base && { base }), ...(plonk && { plonk }), ...(spare && { spare }) },
  );
  const lines = d.upTo(3);
  for (let k = 0; k < lines; k += 1) {
    const gadget = linked(pool.gadgets, 0.8);
    await w.made(
      'custom_zibbet_lines',
      {
        line_number: String(k + 1),
        amount: d.one(['4', '10', '1000.01']),
        way: maybe(
          option(`custom_zibbet_lines_way_${d.one(['hired', 'sold'])}`),
          0.9,
        ),
      },
      { parent: id, ...(gadget && { gadget }) },
    );
  }
  if (d.next() < 0.4) {
    const here = await w.made(
      'custom_quillon',
      { name: 'Here' },
      { zibbet: id },
    );
    if (d.next() < 0.5)
      await w.act(w.ana, 'custom_quillon', 'action_open_it', here);
  }
  if (spare && d.next() < 0.5)
    await w.act(w.ana, 'custom_gadget', 'archive', spare);
  return id;
}
