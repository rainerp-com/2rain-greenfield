// postgres-suite: postgres-840 (estimate 220 s)
/**
 * FIND-AND-NOTICE-1: one search over everything, made in Customize with one
 * press, on record types nobody named. What a person may not read is not found,
 * not counted and not told apart from what is not there.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { FIND_SOURCE } from '../../packages/canonical-model/src/find-source.js';
import { COMPANY, NS, type DemoActor } from '../agent/agent-world.js';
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
import { readyList } from '../helpers/source-lists.js';

const LIST = `${NS}:surface.custom_find_anything_list`;
const SCOPE = `${NS}:parameter.`;

test('one search over everything', { timeout: 900_000 }, async (t) => {
  const compiledApplication = keyedRoleReadsRelease(
    hide(MACHINE, field(`${MACHINE}_remark`)),
    ownJobs,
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
    const find = async (
      q: string,
      actor: DemoActor = w.ana.actor,
      company: string = COMPANY,
      go = false,
    ) => {
      const parameters = new URLSearchParams({
        surface: LIST,
        [scope]: company,
        q,
        ...(go && { go: '1' }),
      });
      const answer = await get(`/?${parameters.toString()}`, actor);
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
        `/?${new URLSearchParams({ surface: LIST, q: 'kestrel', go: '1' }).toString()}`,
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
      const one = await find('Zorblatt visit', w.ana.actor, COMPANY, true);
      assert.equal(one.status, 303);
      assert.match(one.location!, /surface=.*custom_visits.*record=/u);
      assert.equal(
        (await find('kestrel', w.ana.actor, COMPANY, true)).status,
        200,
      );
      assert.equal(
        (await find('zorplatt', w.ana.actor, COMPANY, true)).status,
        200,
      );
    });
    await t.test('another company: not found, in the same words', async () => {
      const here = await find('Harrowgate');
      const never = await find('Harrowgbte');
      assert.deepEqual(here.rows, []);
      const said = ({ body }: { body: string }) =>
        plain(body).replaceAll(/Harrowg[ab]te/gu, 'X');
      assert.equal(said(here), said(await find('Harrowgate')));
      assert.match(plain(here.body), /Nothing found that you may open/u);
      assert.match(plain(never.body), /Nothing found that you may open/u);
      assert.equal(
        (await find('Harrowgate', w.ana.actor, w.companyB)).rows.length,
        1,
      );
    });
    await t.test('a field that is kept from a role finds nothing', async () => {
      assert.deepEqual(
        (await find('quillfeather')).rows.map(([name, , where]) => [
          name,
          where,
        ]),
        [['Kestrel kiln', 'Remark: Quillfeather']],
      );
      for (const typed of ['quillfeather', 'quilfeather', 'Quillfeather']) {
        const { status, rows, body } = await find(typed, w.ben.actor);
        assert.equal(status, 200);
        assert.deepEqual(rows, []);
        assert.doesNotMatch(plain(body).replaceAll(typed, ''), /quill/iu);
      }
      const seen = await find('kestrel kiln', w.ben.actor);
      assert.deepEqual(
        seen.rows.map(([name]) => name),
        ['Kestrel kiln'],
        'the record itself is his to find',
      );
      assert.doesNotMatch(seen.body, /Quillfeather/u);
    });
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
      assert.equal((await find('repaint the shed')).rows.length, 1);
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
      },
    );
  } finally {
    await app.close();
    await w.close();
  }
});
