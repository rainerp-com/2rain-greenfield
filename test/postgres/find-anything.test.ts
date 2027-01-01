// postgres-suite: postgres-703 (estimate 157 s)
/**
 * FIND-AND-NOTICE-1: one search over everything, made in Customize with one
 * press, on record types nobody named. What a person may not read is not found,
 * not counted and not told apart from what is not there.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import { FIND_SOURCE } from '../../packages/canonical-model/src/find-source.js';
import { COMPANY, NS, type DemoActor } from '../agent/agent-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import {
  field,
  hide,
  JOB,
  MACHINE,
  ownJobs,
  keyedRoleReadsRelease,
  TECHNICIAN,
  VISIT,
} from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import { assistantReads, readyList } from '../helpers/source-lists.js';

const LIST = `${NS}:surface.custom_find_anything_list`;
const SCOPE = `${NS}:parameter.`;
const CRATE = 'custom_crates';
const SERIAL = field(`${CRATE}_serial`);
/** A type of the company: its list hides the name, so the serial takes its
 * place, and the serial is kept from the technician. */
const crates = [
  {
    kind: 'addRecordType',
    label: 'Crates',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Serial', type: 'text' },
      { label: 'Contents', type: 'text' },
    ],
  },
  {
    kind: 'arrangeLayout',
    surface: `${NS}:surface.${CRATE}_list`,
    order: [SERIAL, field(`${CRATE}_contents`)],
    hide: [field(`${CRATE}_name`)],
  },
  hide(CRATE, SERIAL),
  {
    kind: 'declareRecordCodes',
    entity: `${NS}:entity.${CRATE}`,
    codes: 'add',
  },
];

test('one search over everything', { timeout: 900_000 }, async (t) => {
  const compiledApplication = keyedRoleReadsRelease(
    hide(MACHINE, field(`${MACHINE}_remark`)),
    ownJobs,
    ...crates,
    readyList(FIND_SOURCE) as never,
  );
  const w = await roleReadsWorldOf('find-anything', compiledApplication);
  const app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: compiledApplication as never,
  });
  await w.roleKey(w.ben, TECHNICIAN);
  const get = async (path: string, actor: DemoActor) => {
    const response = await fetch(`${app.baseUrl}${path}`, {
      headers: { cookie: `northstar-demo-actor=${actor}` },
      redirect: 'manual',
    });
    return {
      status: response.status,
      location: response.headers.get('location'),
      body: await response.text(),
    };
  };
  const plain = (html: string) =>
    html
      .replaceAll(/<[^>]+>/gu, ' ')
      .replaceAll(/\s+/gu, ' ')
      .trim();
  try {
    // The box as any page shows it: where it leads, and with what.
    const start = await get(
      `/?${new URLSearchParams({
        surface: `${NS}:surface.${MACHINE}_list`,
        [`${SCOPE}${MACHINE}_list_legal_entity_scope`]: COMPANY,
      }).toString()}`,
      w.ana.actor,
    );
    const box = /<form class="shell-search"[\s\S]*?<\/form>/u.exec(
      start.body,
    )?.[0];
    assert.ok(
      box,
      `every page has the box: ${String(start.status)} ${start.location ?? plain(start.body).slice(0, 300)}`,
    );
    const hidden = [
      ...box.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"/gu),
    ].map(([, name, value]) => [name!, value!] as const);
    const scope = hidden.find(([name]) => name.startsWith(SCOPE))?.[0];
    assert.ok(scope, 'and says which company');
    const busy = { expected: false };
    const find = async (
      q: string,
      actor: DemoActor = w.ana.actor,
      company: string = COMPANY,
      more: Record<string, string> = {},
    ) => {
      const parameters = new URLSearchParams({
        surface: LIST,
        [scope]: company,
        q,
        ...more,
      });
      let answer = await get(`/?${parameters.toString()}`, actor);
      // A busy machine took the time a type may have: that says nothing of what
      // is there, so it is asked again. A type that is really gone stays so.
      for (let tries = 1; tries < 3 && !busy.expected; tries += 1)
        if (/data-list-unread/u.test(answer.body))
          answer = await get(`/?${parameters.toString()}`, actor);
      const rows = [
        ...answer.body.matchAll(
          /<tr data-compact-card[^>]*>([\s\S]*?)<\/tr>/gu,
        ),
      ].map(([, row]) =>
        [
          ...row!.matchAll(
            /<td data-column-label="[^"]+"[^>]*>([\s\S]*?)<\/td>/gu,
          ),
        ].map(([, cell]) => plain(cell!)),
      );
      return { ...answer, rows };
    };
    /** Where the records of a type stand. */
    const tableOf = async (type: string) =>
      (
        await w.admin.query<{ name: string }>(
          `SELECT DISTINCT 'north_star_module.' || quote_ident(e->>'physicalTableName') AS name
             FROM platform.document_storage($1,$2) s, jsonb_array_elements(s->'entities') e
            WHERE e->>'entityId' = $3`,
          [w.tenant, w.environment, `${NS}:entity.${type}`],
        )
      ).rows[0]!.name;
    const kiln = await w.made(MACHINE, {
      name: 'Kestrel kiln',
      remark: 'Quillfeather',
    });
    await w.made(MACHINE, { name: 'Kestrel' });
    const job = await w.made(
      JOB,
      { name: 'Repaint the Kestrel', value: '10' },
      { machine: kiln },
    );
    await w.made(VISIT, { name: 'Zorblatt visit' }, { job });
    await w.made(MACHINE, { name: 'Harrowgate' }, {}, w.ana, w.companyB);

    await t.test('the box of every page leads to the list', () => {
      assert.deepEqual(
        hidden.find(([name]) => name === 'surface'),
        ['surface', LIST],
      );
      assert.match(box, /name="q"/u);
    });
    await t.test('with no company chosen the page asks for one', async () => {
      const { status, body } = await get(
        `/?${new URLSearchParams({ surface: LIST, q: 'kestrel' }).toString()}`,
        w.ana.actor,
      );
      assert.ok(status < 500, String(status));
      assert.doesNotMatch(plain(body), /Kestrel kiln/u);
    });
    await t.test('every type, the best first, its kind beside it', async () => {
      const { status, rows, body } = await find('kestrel');
      assert.equal(status, 200, plain(body).slice(0, 500));
      assert.deepEqual(
        rows.map(([name, kind, , fit]) => [name, kind, fit]),
        [
          ['Kestrel', 'Machines', 'Exactly'],
          ['Kestrel kiln', 'Machines', 'Begins with it'],
          ['Repaint the Kestrel', 'Jobs', 'Has it in it'],
          // By the name of what it links to, as its own list finds it.
          ['Zorblatt visit', 'Visits', 'Has it in it'],
        ],
      );
      assert.equal(rows[2]![2], 'Name: Repaint the Kestrel');
      assert.equal(rows[3]![2], 'Job: Repaint the Kestrel');
      assert.doesNotMatch(body, /data-list-partly/u, 'she may open every type');
    });
    await t.test('shared by all companies: a customer, a person', async () => {
      const { rows } = await find(w.ben.name);
      assert.ok(
        rows.some(([name]) => name!.startsWith(`${w.ben.name} worker`)),
        JSON.stringify(rows),
      );
    });
    await t.test('nothing typed: no rows, and what to do', async () => {
      const { rows, body } = await find('');
      assert.deepEqual(rows, []);
      assert.match(body, /Type a number, a name or a word/u);
    });
    await t.test(
      'a slip: missing, too many, another, changed over',
      async () => {
        for (const typed of ['zoblatt', 'zorrblatt', 'zorplatt', 'zorbaltt'])
          assert.deepEqual(
            (await find(typed)).rows.map(([name, , , fit]) => [name, fit]),
            [['Zorblatt visit', 'Nearly, one letter differs']],
            typed,
          );
        assert.deepEqual((await find('zrobaltt')).rows, [], 'two are not one');
      },
    );
    await t.test('one record, exactly: it opens; else the list', async () => {
      const one = await find('Zorblatt visit', w.ana.actor);
      assert.equal(one.status, 303);
      assert.match(one.location!, /surface=.*custom_visits.*record=/u);
      assert.equal((await find('kestrel')).status, 200);
      assert.equal((await find('zorplatt')).status, 200);
    });
    await t.test('another company: not found, in the same words', async () => {
      const here = await find('Harrowgate');
      const never = await find('Harrowxbte');
      assert.deepEqual(here.rows, []);
      const said = ({ body }: { body: string }) =>
        plain(body).replaceAll(/Harrow(?:ga|xb)te/gu, 'X');
      assert.equal(said(here), said(never));
      assert.match(plain(here.body), /Nothing found that you may open/u);
      assert.match(plain(never.body), /Nothing found that you may open/u);
      assert.equal(
        (await find('Harrowgate', w.ana.actor, w.companyB)).status,
        303,
        'there it opens',
      );
    });
    await t.test('a field that is kept from a role finds nothing', async () => {
      assert.deepEqual(
        (await find('quillfeath')).rows.map(([name, , where]) => [name, where]),
        [['Kestrel kiln', 'Remark: Quillfeather']],
      );
      for (const typed of ['quillfeather', 'quilfeather', 'Quillfeather']) {
        const { status, rows, body } = await find(typed, w.ben.actor);
        assert.equal(status, 200);
        assert.deepEqual(rows, []);
        assert.doesNotMatch(plain(body).replaceAll(typed, ''), /quill/iu);
      }
      const seen = await find('kestrel kil', w.ben.actor);
      assert.deepEqual(
        seen.rows.map(([name]) => name),
        ['Kestrel kiln'],
        'the record itself is his to find',
      );
      assert.doesNotMatch(seen.body, /Quillfeather/u);
    });
    await t.test(
      'the title of one type is kept from a role: every search answers',
      async () => {
        await w.made(CRATE, {
          name: 'Miller crate',
          serial: 'ZQ-771',
          contents: 'Brass hinges',
        });
        await w.made(MACHINE, { name: 'Miller press' });
        // A name of another type, and the crate by what the role may read.
        const both = await find('miller', w.ben.actor);
        assert.equal(both.status, 200, plain(both.body).slice(0, 500));
        assert.deepEqual(both.rows, [
          ['Miller press', 'Machines', 'Name: Miller press', 'Begins with it'],
          [
            'not shown to you',
            'Crates',
            'Name: Miller crate',
            'Begins with it',
          ],
        ]);
        assert.match(both.body, /record=[0-9a-f-]{36}/u);
        assert.doesNotMatch(both.body, /ZQ-?771|data-list-unread/iu);
        assert.deepEqual(
          (await find('brass hin', w.ben.actor)).rows.map(([name]) => name),
          ['not shown to you'],
        );
        // By the serial he finds nothing, in the words of what is not there.
        for (const typed of ['ZQ-771', 'zq771', 'ZQ-772', 'zq7']) {
          const there = await find(typed, w.ben.actor);
          assert.equal(there.status, 200);
          assert.deepEqual(there.rows, [], typed);
          assert.equal(
            plain(there.body),
            plain((await find('YV-338', w.ben.actor)).body),
          );
        }
        // Who may read it finds the crate by it, and it opens.
        assert.equal((await find('ZQ-771')).status, 303);
        assert.deepEqual(
          (await find('miller cr')).rows.map(([name]) => name),
          ['ZQ-771'],
        );
      },
    );
    await t.test(
      'the code on a thing finds it: on top as Exactly, and alone it opens',
      async () => {
        const crate = await w.made(CRATE, { name: 'Copper crate' });
        const codeOf = (who: typeof w.ana, code: string) =>
          app.runtime.entry.run(
            { headers: { cookie: `northstar-demo-actor=${who.actor}` } },
            (view) =>
              app.runtime.recordCodes.add(
                view as never,
                COMPANY,
                { entityId: `${NS}:entity.${CRATE}`, recordId: crate },
                code,
              ),
          );
        await codeOf(w.ana, 'KESTREL');
        await codeOf(w.ana, '5901234123457');
        // Others are called so too: the thing that has the code stands first.
        const several = await find('kestrel');
        assert.equal(several.status, 200);
        assert.deepEqual(
          several.rows
            .slice(0, 3)
            .map(([name, kind, where, fit]) => [name, kind, where, fit]),
          [
            ['Copper crate', 'Crates', 'Code: kestrel', 'Exactly'],
            ['Kestrel', 'Machines', 'Name: Kestrel', 'Exactly'],
            [
              'Kestrel kiln',
              'Machines',
              'Name: Kestrel kiln',
              'Begins with it',
            ],
          ],
        );
        const alone = await find('5901234123457');
        assert.equal(alone.status, 303);
        assert.ok(alone.location!.includes(crate), alone.location!);
        // Nearly a code is no code, and another company has none of it.
        assert.deepEqual((await find('5901234123458')).rows, []);
        assert.deepEqual(
          (await find('5901234123457', w.ana.actor, w.companyB)).rows,
          [],
        );
      },
    );
    await t.test(
      'one value that is just the words does not open by itself',
      async () => {
        const { status, rows } = await find('Quillfeather');
        assert.equal(status, 200);
        assert.deepEqual(rows, [
          [
            'Kestrel kiln',
            'Machines',
            'Remark: Quillfeather',
            'One value is exactly it',
          ],
        ]);
      },
    );
    await t.test('a role kept to its own finds no other', async () => {
      assert.deepEqual((await find('repaint', w.ben.actor)).rows, []);
      await w.made(
        JOB,
        { name: 'Repaint the shed', value: '1' },
        { technician: w.ben.worker },
      );
      assert.deepEqual(
        (await find('repaint', w.ben.actor)).rows.map(([name]) => name),
        ['Repaint the shed'],
      );
      assert.equal((await find('repaint the she')).rows.length, 1);
    });
    await t.test(
      'a type a role may not open is said of no search',
      async () => {
        await w.holdsOnly(w.ben, {
          key: 'technician',
          may: (id) => !id.includes(`permission.${VISIT}`),
        });
        const there = await find('zorblatt', w.ben.actor);
        const not = await find('zorblyyt', w.ben.actor);
        assert.deepEqual(there.rows, []);
        assert.equal(
          plain(there.body).replaceAll('zorblatt', ''),
          plain(not.body).replaceAll('zorblyyt', ''),
        );
      },
    );
    await t.test('a merged record leads to the one that stayed', async () => {
      const keepId = await w.made(MACHINE, { name: 'Saltmarsh loom' });
      const duplicateId = await w.made(MACHINE, { name: 'Thornwick loom' });
      const pair = { entityId: `${NS}:entity.${MACHINE}`, duplicateId, keepId };
      const { recordMerges } = w.world.runtime;
      const seen = await w.run(w.ana.actor, (view) =>
        recordMerges.preview(view, pair),
      );
      assert.ok(
        seen.kind === 'preview' && seen.confirmation,
        JSON.stringify(seen),
      );
      const { confirmation } = seen;
      const done = await w.run(w.ana.actor, (view) =>
        recordMerges.confirm(view, {
          ...pair,
          ...confirmation,
          requestKey: randomUUID(),
        }),
      );
      assert.equal(done.kind, 'merged', JSON.stringify(done));
      for (const typed of ['thornwick', 'thornwik'])
        assert.deepEqual(
          (await find(typed)).rows.map(([name]) => name),
          ['Saltmarsh loom'],
          typed,
        );
    });
    await t.test('one or two letters: what begins with them', async () => {
      assert.deepEqual(
        (await find('ke')).rows.flatMap(([name, kind]) =>
          kind === 'Machines' ? [name] : [],
        ),
        ['Kestrel', 'Kestrel kiln'],
      );
    });
    await t.test('an archived record is found no more', async () => {
      const old = await w.made(MACHINE, { name: 'Obsidian press' });
      assert.equal((await find('obsidian')).rows.length, 1);
      await w.act(w.ana, MACHINE, 'archive', old);
      assert.deepEqual((await find('obsidian')).rows, []);
    });
    await t.test(
      'more than fifty of a type: the best, and that is said',
      async () => {
        for (let n = 1; n <= 52; n += 1)
          await w.made(VISIT, {
            name: `Awk ${String(n).padStart(2, '0')} plover`,
          });
        await w.made(VISIT, { name: 'Plover' });
        const { rows, body } = await find('plover');
        assert.equal(rows.length, 50);
        assert.equal(rows[0]![0], 'Plover');
        assert.match(body, /data-list-more/u);
        const file = await find('plover', w.ana.actor, COMPANY, {
          export: 'csv',
        });
        assert.equal(file.status, 200);
        const lines = file.body.trim().split('\r\n');
        assert.match(lines[1]!, /^Plover,Visits,/u);
        assert.equal(
          lines.at(-1),
          '"These are the best of what was found, not all of it."',
        );
      },
    );
    await t.test('an exact number is there among many like it', async () => {
      for (let at = 0; at < 55; at += 11)
        await Promise.all(
          Array.from({ length: 11 }, (_, n) =>
            w.made(MACHINE, {
              name: `Anvil ${String(at + n)}`,
              remark: `40017-${String(at + n)}`,
            }),
          ),
        );
      await w.made(MACHINE, { name: 'Zenith', remark: '4-0017' });
      const { rows, body } = await find('40017');
      assert.deepEqual(rows[0], [
        'Zenith',
        'Machines',
        'Remark: 4-0017',
        'One value is exactly it',
      ]);
      assert.match(body, /data-list-more/u);
    });
    await t.test('the assistant finds what the person finds', async () => {
      const view = await w.run(
        w.ben.actor,
        async (at) =>
          readCompiledSurfaceManifest(at).surfaces.find(
            ({ surfaceId }) => surfaceId === LIST,
          )!.list!.views[0]!.viewId,
      );
      const asks = (type: string, ask: Record<string, string>) =>
        assistantReads(
          w.world.runtime,
          w.ben.actor,
          COMPANY,
          `${NS}:query.${type}_list`,
          ask,
        );
      // It reads the lists themselves; this one is opened, and that is said.
      const first = scope
        .slice(SCOPE.length)
        .replace(/_list_legal_entity_scope$/u, '');
      const told = await asks(first, { view });
      assert.equal(told.isError, true, JSON.stringify(told.content));
      assert.match(JSON.stringify(told.content), /cannot be listed here/u);
      const asked = await asks(CRATE, { search: 'ZQ-771' });
      assert.doesNotMatch(JSON.stringify(asked.content), /Miller|Brass/u);
      const by = await asks(CRATE, { search: 'Brass' });
      assert.match(JSON.stringify(by.content), /Brass/u);
      assert.doesNotMatch(JSON.stringify(by.content), /ZQ-?771/iu);
    });
    await t.test(
      'without one list, each in turn, no other answer',
      async () => {
        const { asked } = await oneListAway({
          admin: w.admin,
          gateway: w.world.runtime.queryGateway,
          run: (work) => w.run(w.ana.actor, (view) => work(view as never)),
          company: COMPANY,
          typed: 'kestrel',
        });
        assert.deepEqual(asked, ['northstar.find:source.records']);
      },
    );
    await t.test(
      'a type that cannot be read takes nothing from the others',
      async () => {
        const table = await tableOf(VISIT);
        const gone = table.replace(/"?$/u, (end) => `_away${end}`);
        await w.made(MACHINE, { name: 'Umberfield lathe' });
        busy.expected = true;
        const missing = async () => {
          for (const [typed, found] of [
            ['umberf', ['Umberfield lathe']],
            ['umberq', []],
          ] as const) {
            const { status, rows, body } = await find(typed);
            assert.equal(status, 200, plain(body).slice(0, 400));
            assert.deepEqual(
              rows.map(([name]) => name),
              found,
            );
            assert.match(
              plain(body),
              /Not everything was searched: Visits could not be read just now\./u,
            );
            assert.doesNotMatch(body, /Nothing found that you may open/u);
          }
          // Exactly one record: with a type missing it does not open by itself.
          assert.equal((await find('Umberfield lathe')).status, 200);
          const file = await find('umberf', w.ana.actor, COMPANY, {
            export: 'csv',
          });
          assert.match(
            file.body,
            /Umberfield lathe[\s\S]*Not everything was searched: Visits could not be read just now/u,
          );
        };
        await w.admin.query(
          `ALTER TABLE ${table} RENAME TO ${gone.split('.')[1]!}`,
        );
        try {
          await missing();
          // Ben may not open Visits (above): he is told of no type he lacks.
          const his = await find('umberf', w.ben.actor);
          assert.deepEqual(
            his.rows.map(([name]) => name),
            ['Umberfield lathe'],
          );
          assert.doesNotMatch(his.body, /data-list-unread|Visits/u);
        } finally {
          await w.admin.query(
            `ALTER TABLE ${gone} RENAME TO ${table.split('.')[1]!}`,
          );
        }
        // And one that only takes too long.
        const held = await w.admin.connect();
        try {
          await held.query(
            `BEGIN; LOCK TABLE ${table} IN ACCESS EXCLUSIVE MODE`,
          );
          const from = performance.now();
          const { rows, body } = await find('umberf');
          assert.deepEqual(
            rows.map(([name]) => name),
            ['Umberfield lathe'],
          );
          assert.match(body, /data-list-unread/u);
          assert.ok(performance.now() - from < 12_000);
        } finally {
          await held.query('ROLLBACK');
          held.release();
        }
        busy.expected = false;
        assert.equal((await find('Umberfield lathe')).status, 303);
      },
    );
    await t.test(
      'who may open none of it has no such box and no such page',
      async () => {
        await w.holdsOnly(w.ben, {
          key: 'doorkeeper',
          may: (id) => /permission\.legal_entity_(?:read|list|get)/u.test(id),
        });
        const { body } = await find('umberf', w.ben.actor);
        assert.doesNotMatch(body, /Umberfield|name="q"/u);
      },
    );
  } finally {
    await app.close();
    await w.close();
  }
});
