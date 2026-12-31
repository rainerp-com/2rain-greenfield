// postgres-suite: postgres-817 (estimate 150 s)
/**
 * PARTNER-CODES-1 on PostgreSQL: what one partner calls a thing. The types are
 * a made-up garden's (`partner-codes-types.ts`); the program knows none.
 *
 * Grower Ada calls our Hinge bulb "4711", grower Bo calls it "HX-9", and "4711"
 * at Bo is another bulb. By hand: under Ada 4711 is Hinge, under Bo it is Bolt,
 * with no grower both are told, each with whose.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { PoolClient } from 'pg';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { partnerCodeTaken } from '../../packages/postgres-provider/src/partner-code-guard.js';
import {
  partnerCodesNamed,
  partnersOf,
  thingsOf,
  type LinkedRecord,
} from '../../packages/runtime/src/partner-codes.js';
import { recordsNamed } from '../../packages/runtime/src/named-records.js';
import { recordChoices } from '../../packages/postgres-provider/src/record-choices.js';
import type { Actor } from '../helpers/change-history-world.js';
import {
  said,
  shopRelease,
  takesFile,
  withShop,
} from '../helpers/file-import-world.js';
import { jobsOf, sheet } from '../helpers/file-jobs-world.js';
import {
  entity,
  gardenTypes,
  NO_CODES,
  sharedGarden,
  TAGS_ARE_CODES,
} from '../helpers/partner-codes-types.js';

const TAKEN = /is in use at this partner already/u;

test('one code of one partner is one thing, wherever it is looked for', async (t) => {
  await withShop(
    async (w) => {
      const { scope } = w.f;
      const queries = w.f.app.runtime.queryGateway;
      const add = async (kind: string, name: string) => ({
        entityId: entity(kind),
        ...(await w.add(`custom_${kind}`, { name }, {}, 'manager')),
      });
      const ada = await add('grower', 'Ada');
      const bo = await add('grower', 'Bo');
      const hinge = await add('bulb', 'Hinge');
      const bolt = await add('bulb', 'Bolt');
      const tag = (
        grower: LinkedRecord,
        mark: string,
        bulb: LinkedRecord,
        words?: string,
      ) =>
        w.add(
          'custom_tag',
          { mark, ...(words && { their_words: words }) },
          { grower: grower.recordId, bulb: bulb.recordId },
          'manager',
        );
      const refused = async (press: () => Promise<unknown>, name?: RegExp) => {
        await assert.rejects(press, (error: unknown) => {
          const { message } = error as Error;
          assert.match(message, TAKEN);
          if (name) assert.match(message, name);
          return true;
        });
      };
      /** What a text is, with whose. */
      const found = (
        text: string,
        named: readonly LinkedRecord[] = [],
        actor: Actor = 'manager',
        company: string = scope,
      ) =>
        w.as(actor, async (view) =>
          thingsOf(
            (await partnerCodesNamed({ view, company, queries, named }, text))
              .codes,
          ).map(({ thing, said: by }) => `${String(thing.label)}: ${by}`),
        );

      const second = await w.secondCompany();
      await tag(ada, '4711', hinge, 'Door bulb');
      await tag(ada, '4712', bolt);
      await tag(bo, 'HX-9', hinge);
      await tag(bo, '4711', bolt);

      await t.test(
        'the partner decides, and without one both are told',
        async () => {
          assert.deepEqual(await found('4711', [ada]), ['Hinge: 4711 at Ada']);
          assert.deepEqual(await found('4711', [bo]), ['Bolt: 4711 at Bo']);
          assert.deepEqual((await found('4711')).sort(), [
            'Bolt: 4711 at Bo',
            'Hinge: 4711 at Ada',
          ]);
          assert.deepEqual(await found(' hx-9 '), ['Hinge: HX-9 at Bo']);
          assert.deepEqual(await found('HX-9', [ada]), []);
          // A dash is a part of a code, and their words are no code.
          assert.deepEqual(await found('HX9'), []);
          assert.deepEqual(await found('Door bulb'), []);
        },
      );

      await t.test(
        'a second thing for one code of one partner is refused',
        async () => {
          // A grower and marks of its own: nothing here is looked for later.
          const cy = await add('grower', 'Cy');
          const first = await tag(cy, 'C 1', hinge);
          // Who may open it reads what it stands for.
          await refused(() => tag(cy, 'C 1', bolt), /it stands for Hinge/u);
          await refused(() => tag(cy, ' c1', bolt));
          // Leading zeros and other signs count.
          for (const mark of ['0C1', 'C1-']) await tag(cy, mark, bolt);
          // Full-width letters are the same letters, whichever came first.
          await refused(() => tag(cy, 'Ｃ１', bolt), /it stands for Hinge/u);
          assert.deepEqual(await found('Ｃ１', [cy]), ['Hinge: C 1 at Cy']);
          const wide = await tag(cy, 'Ｗ９', bolt);
          await refused(() => tag(cy, 'W9', hinge));
          assert.deepEqual(await found('Ｗ９', [cy]), ['Bolt: Ｗ９ at Cy']);
          await w.archive('custom_tag', wide, 'manager');
          // The same thing twice says nothing else.
          const twice = await tag(cy, 'c1', hinge);
          const other = await tag(cy, 'C2', bolt);
          await refused(() =>
            w.edit('custom_tag', other, { mark: 'C1' }, 'manager'),
          );
          // Taken away it is free, and does not come back beside another.
          await w.archive('custom_tag', twice, 'manager');
          const was = await w.archive('custom_tag', first, 'manager');
          const now = await tag(cy, 'C1', bolt);
          await refused(() => w.restore('custom_tag', was, 'manager'));
          await w.archive('custom_tag', now, 'manager');
          await w.restore('custom_tag', was, 'manager');
          assert.deepEqual(await found('C1', [cy]), ['Hinge: C 1 at Cy']);
        },
      );

      await t.test('of two people at once one is refused', async () => {
        const both = await Promise.allSettled([
          tag(ada, 'NEW 1', hinge),
          tag(ada, 'new1', bolt),
        ]);
        assert.deepEqual(
          both.map(({ status }) => status).sort(),
          ['fulfilled', 'rejected'],
          JSON.stringify(both),
        );
        assert.equal((await found('NEW1', [ada])).length, 1);
      });

      await t.test('the second of two writes waits for the first', async () => {
        const type = entity('tag');
        const column = (id: string) => physicalNameFor('column', id);
        const linkColumn = (id: string) => column(`${id}/target-record-id`);
        const stored = {
          entityId: type,
          physicalTableName: physicalNameFor('table', type),
          recordIdentity: { column: 'record_id' },
          archive: { archivedAtColumn: 'archived_at' },
          legalEntity: { column: 'legal_entity_id' },
          columns: [
            {
              canonicalFieldId: TAGS_ARE_CODES.code,
              physicalName: column(TAGS_ARE_CODES.code),
            },
          ],
        };
        const links = [TAGS_ARE_CODES.partner, TAGS_ARE_CODES.thing];
        const storage = {
          relations: links.map((relationId) => ({
            relationId,
            sourceEntityId: type,
            relationColumn: { physicalName: linkColumn(relationId) },
          })),
        };
        const payload = await w.as('manager', (view) =>
          Promise.resolve(view.projections.surface.payload),
        );
        const { tenantId, environmentId } = w.f.app.runtime.identity;
        const mark = column(TAGS_ARE_CODES.code);
        const table = `north_star_module.${stored.physicalTableName}`;
        const write = async (client: PoolClient, bulb: string) => {
          await client.query('BEGIN');
          for (const [name, value] of [
            ['north_star.tenant_id', tenantId],
            ['north_star.environment_id', environmentId],
          ])
            await client.query('SELECT set_config($1,$2,true)', [name, value]);
          const recordId = randomUUID();
          await client.query(
            `INSERT INTO ${table} (tenant_id, environment_id, legal_entity_id, record_id, revision, ${mark}, ${links.map(linkColumn).join(', ')})
             VALUES ($1,$2,$3,$4,1,'ONCE',$5,$6)`,
            [tenantId, environmentId, scope, recordId, ada.recordId, bulb],
          );
          return () =>
            partnerCodeTaken(
              client,
              storage as never,
              payload,
              stored as never,
              recordId,
            );
        };
        const [one, two] = [await w.f.pool.connect(), await w.f.pool.connect()];
        try {
          const first = await write(one, hinge.recordId);
          const second = await write(two, bolt.recordId);
          assert.equal(await first(), null);
          let answered = false;
          const waits = second().then((taken) => {
            answered = true;
            return taken;
          });
          // It cannot answer before the first one is stored or gone.
          await new Promise((resolve) => setTimeout(resolve, 300));
          assert.equal(answered, false, 'the second did not wait');
          await one.query('COMMIT');
          assert.equal((await waits)?.thing, bolt.recordId);
        } finally {
          await two.query('ROLLBACK');
          await one.query('ROLLBACK');
          one.release();
          two.release();
        }
      });

      await t.test(
        'a record says its partner by any of its links',
        async () => {
          const bed = await w.add(
            'custom_bed',
            { name: 'North' },
            { grower: bo.recordId },
            'manager',
          );
          const named = await w.as('manager', (view) =>
            partnersOf(
              { view, company: scope, queries },
              { entityId: entity('bed'), recordId: bed.recordId },
            ),
          );
          assert.deepEqual(named, [
            { entityId: entity('grower'), recordId: bo.recordId },
          ]);
          const offered = await w.as('manager', (view) =>
            recordChoices(
              queries,
              view,
              entity('bulb'),
              ['4711'],
              [],
              scope,
              50,
              named,
            ),
          );
          assert.deepEqual(
            offered.map(({ label }) => label),
            ['Bolt, 4711 at Bo'],
          );
        },
      );

      await t.test('the search and a scan know them', async () => {
        const ask = (code: string, named: readonly LinkedRecord[] = []) =>
          w.as('manager', async (view) =>
            (
              await recordsNamed(
                {
                  view,
                  company: scope,
                  queries,
                  codes: w.f.app.runtime.recordCodes,
                  named,
                },
                code,
              )
            ).records.map(({ label, said: by }) => `${String(label)}: ${by!}`),
          );
        assert.equal((await ask('4711')).length, 2);
        assert.deepEqual(await ask('4711', [ada]), ['Hinge: 4711 at Ada']);
        const page = await w.get(
          `/?${new URLSearchParams([
            ['scanned', '4711'],
            ['scannedFor', scope],
            ['scannedWith', `${entity('grower')} ${bo.recordId}`],
          ]).toString()}`,
        );
        assert.match(page.html, /Bulb: Bolt, 4711 at Bo/u, page.html);
        assert.doesNotMatch(page.html, /Hinge/u);
      });

      await t.test('a file with their numbers', async () => {
        const check = await w.press(
          'custom_bed',
          'check',
          [
            'Name,Grower,Bulb',
            'East,Ada,4711',
            'West,Bo,4711',
            'South,,4711',
            'Lawn,Bo,Hinge',
            'Pond,Ada,HX-9',
            '',
          ].join('\n'),
        );
        const words = said(check.html);
        assert.match(words, /Rows ready to add 3/u, words);
        assert.match(words, /4 Bulb "4711" is .*Hinge \(4711 at Ada\)/u, words);
        assert.match(words, /6 Bulb No Bulb called "HX-9" was found/u, words);
        const done = await w.bring(
          'custom_bed',
          'Name,Grower,Bulb\nEast,Ada,4711\nWest,Bo,4711\nLawn,Bo,Hinge\n',
        );
        assert.match(said(done.html), /Added 3 records/u, said(done.html));
        const rows = (await w.live(entity('bed'))).map((row) =>
          JSON.stringify(Object.values(row)),
        );
        const of = (name: string) => rows.find((row) => row.includes(name))!;
        assert.ok(of('East').includes(hinge.recordId));
        assert.ok(of('West').includes(bolt.recordId));
        // Our own name is another one's code: nobody guesses.
        const clash = await add('bulb', '4712');
        const doubt = said(
          (
            await w.press(
              'custom_bed',
              'check',
              'Name,Grower,Bulb\nRoof,Ada,4712\n',
            )
          ).html,
        );
        assert.match(doubt, /another Bulb has it as its own name/u, doubt);
        void clash;
        // The codes themselves come from a file, one of them against the rule.
        const codes = await w.press(
          'custom_tag',
          'check',
          'Mark,Grower,Bulb\nA-1,Ada,Hinge\nA-1,Ada,Bolt\nA-2,Ada,Bolt\n',
        );
        assert.match(said(codes.html), TAKEN);
        assert.match(said(codes.html), /it stands for Hinge/u);
      });

      await t.test('a column says whose numbers it holds', async () => {
        const rows = async (whose: string, lines: string) =>
          said(
            (
              await w.press(
                'custom_bed',
                'check',
                `Name,Grower,Bulb\n${lines}\n`,
                { 'whose-3': whose },
              )
            ).html,
          );
        // "4712" is Ada's for Bolt, and the name of a bulb of our own.
        assert.match(await rows('theirs', 'Roof,Ada,4712'), /ready to add 1/u);
        assert.match(await rows('ours', 'Roof,Ada,4712'), /ready to add 1/u);
        // Said to be theirs, a name is no answer; said to be ours, no code is.
        assert.match(
          await rows('theirs', 'Roof,Ada,Hinge'),
          /"Hinge" is no code of the partner in this row/u,
        );
        assert.match(await rows('theirs', 'Roof,,4711'), /the row names none/u);
        assert.match(await rows('ours', 'Roof,Bo,HX-9'), /No Bulb called/u);
        const page = await w.press(
          'custom_bed',
          'match',
          'Name,Grower,Bulb\nA,Ada,1\n',
        );
        assert.match(page.html, /Their numbers/u);
        // A list no partner has codes for is not asked.
        const plain = await w.press('custom_tag', 'match', 'Mark\nA\n');
        assert.match(plain.html, /Their numbers/u);
      });

      // BATCH-293: a workbook goes in as a job, and its cells are looked up in
      // the same place as those of a small file.
      await t.test('a workbook with their numbers says the same', async () => {
        const { review, pressJob, settle } = jobsOf(w);
        const HEAD = ['Name', 'Grower', 'Bulb'];
        const read = (
          rows: readonly (readonly string[])[],
          whose?: 'theirs' | 'ours',
        ) =>
          review(
            'custom_bed',
            sheet([HEAD, ...rows]),
            whose ? { 'whose-3': whose } : {},
            { name: `beds-${randomUUID()}.xlsx` },
          );
        const all = said(
          (
            await read([
              ['East 2', 'Ada', '4711'],
              ['West 2', 'Bo', '4711'],
              ['South 2', '', '4711'],
              ['Pond 2', 'Ada', 'HX-9'],
              ['Roof 2', 'Ada', '4712'],
            ])
          ).html,
        );
        assert.match(all, /"4711" is .*Hinge \(4711 at Ada\)/u, all);
        assert.match(all, /No Bulb called "HX-9" was found/u, all);
        assert.match(all, /another Bulb has it as its own name/u, all);
        // "4712" is Ada's for Bolt, and the name of a bulb of our own.
        const bulbOf = async (name: string) =>
          JSON.stringify(
            (await w.live(entity('bed'))).find((row) =>
              JSON.stringify(Object.values(row)).includes(name),
            ),
          );
        for (const [whose, name, theirs] of [
          ['theirs', 'Roof theirs', true],
          ['ours', 'Roof ours', false],
        ] as const) {
          const page = await read([[name, 'Ada', '4712']], whose);
          await settle(
            'custom_bed',
            await pressJob('custom_bed', page, 'begin'),
          );
          assert.equal(
            (await bulbOf(name)).includes(bolt.recordId),
            theirs,
            `${whose}: ${await bulbOf(name)}`,
          );
        }
        assert.match(
          said((await read([['Shed', 'Ada', 'Hinge']], 'theirs')).html),
          /"Hinge" is no code of the partner in this row/u,
        );
      });

      await t.test(
        'who may not see one of the two learns of neither',
        async () => {
          const people = await w.rolesFor('buyer');
          await people({ company: scope });
          assert.equal((await found('4711', [], 'buyer')).length, 2);
          // The refusal of a code in use names nothing they may not open.
          await people({ company: scope, without: ['custom_bulb_read'] });
          await assert.rejects(
            w.add(
              'custom_tag',
              { mark: '4711' },
              { grower: ada.recordId, bulb: bolt.recordId },
              'buyer',
            ),
            (error: unknown) => {
              const { message } = error as Error;
              assert.match(
                message,
                /in use at this partner already, for something/u,
              );
              assert.doesNotMatch(message, /Hinge/u);
              return true;
            },
          );
          for (const kind of ['grower', 'bulb', 'tag']) {
            await people({ company: scope, without: [`custom_${kind}_read`] });
            assert.deepEqual(await found('4711', [], 'buyer'), [], kind);
            assert.deepEqual(await found('4711', [ada], 'buyer'), [], kind);
          }
        },
      );

      await t.test('a second company sees none and has its own', async () => {
        assert.deepEqual(await found('4711', [], 'manager', second), []);
        const own = async (
          kind: string,
          values: object,
          links: object = {},
        ) => {
          const recordId = randomUUID();
          const keyed = (what: string, of: object) =>
            Object.fromEntries(
              Object.entries(of).map(([key, value]) => [
                `northstar.app:${what}.custom_${kind}_${key}`,
                value as string,
              ]),
            );
          const done = await w.f.invoke(
            `custom_${kind}_create`,
            {
              recordId,
              legalEntityId: second,
              values: keyed('field', values),
              relations: keyed('relation', links),
            },
            randomUUID(),
            'manager',
          );
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          return recordId;
        };
        const grower = await own('grower', { name: 'Ada' });
        const bulb = await own('bulb', { name: 'Their own' });
        await own('tag', { mark: '4711' }, { grower, bulb });
        assert.deepEqual(await found('4711', [], 'manager', second), [
          'Their own: 4711 at Ada',
        ]);
        assert.equal((await found('4711')).length, 2);
        // Of a partner all companies share, each has codes of its own.
        const shared = async (kind: string, name: string) => {
          const recordId = randomUUID();
          const done = await w.f.invoke(
            `custom_${kind}_create`,
            {
              recordId,
              values: { [`northstar.app:field.custom_${kind}_name`]: name },
              relations: {},
            },
            randomUUID(),
            'manager',
          );
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          return recordId;
        };
        const nursery = await shared('nursery', 'North');
        const clay = await shared('pot', 'Clay pot');
        const glass = await shared('pot', 'Glass pot');
        await w.add(
          'custom_sticker',
          { name: 'P-1' },
          { nursery, pot: clay },
          'manager',
        );
        await own('sticker', { name: 'P-1' }, { nursery, pot: glass });
        assert.deepEqual(await found('P-1'), ['Clay pot: P-1 at North']);
        assert.deepEqual(await found('P-1', [], 'manager', second), [
          'Glass pot: P-1 at North',
        ]);
      });
    },
    shopRelease([
      ...gardenTypes(),
      ...sharedGarden(),
      TAGS_ARE_CODES,
      takesFile(entity('bed')),
      takesFile(entity('tag')),
    ]),
  );
});

test('taken off in Customize the rows stay, and nothing is found by them', async () => {
  await withShop(
    async (w) => {
      const made = async (kind: string, values: object, links: object = {}) =>
        (await w.add(`custom_${kind}`, values, links, 'manager')).recordId;
      const grower = await made('grower', { name: 'Ada' });
      const one = await made('bulb', { name: 'Hinge' });
      const two = await made('bulb', { name: 'Bolt' });
      await made('tag', { mark: '4711' }, { grower, bulb: one });
      await made('tag', { mark: '4711' }, { grower, bulb: two });
      const codes = await w.as('manager', (view) =>
        partnerCodesNamed(
          {
            view,
            company: w.f.scope,
            queries: w.f.app.runtime.queryGateway,
          },
          '4711',
        ),
      );
      assert.deepEqual(codes, { codes: [], exact: 0, more: false });
      assert.equal((await w.live(entity('tag'))).length, 2);
    },
    shopRelease([...gardenTypes(), TAGS_ARE_CODES, NO_CODES]),
  );
});
