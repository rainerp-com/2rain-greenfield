// postgres-suite: postgres-439 (estimate 130 s)
/**
 * ROLE-SHARED-2, slice 3: "this name is there already", by one rule for the
 * form of a record, the "+ new" of an order and Merge: always for a press by a
 * tick, for everybody else where the company put it on its form.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  renderSurfaceRuntimeWithData,
  submitSurfaceRuntimeIntent,
} from '../../apps/web/src/surface-runtime.js';
import { layoutCommand } from '../../packages/customization/src/index.js';
import { layoutOf } from '../helpers/fill-form-fixture.js';
import { wholeFormWith } from '../helpers/page-form.js';
import {
  sharedDesign,
  sharedDesignList,
} from '../helpers/role-shared-design.js';
import {
  field,
  NORA,
  NS,
  PRIYA,
  withRoleSharedWorld,
  type Who,
} from '../helpers/role-shared-world.js';
import { pageText } from '../helpers/visible-text.js';

const SAVE = 'id="surface-record-form"';
const value = (local: string) => `value:${field(local)}`;
const at = (surface: string, record?: string) => ({
  surface: `${NS}surface.${surface}`,
  ...(record && { record }),
});
const FOUND = /called the same is there already/u;

test('a record that is called the same is said before a second one is saved', async (t) => {
  await withRoleSharedWorld(
    'role-shared-same-name',
    async (w) => {
      const north = await w.company('North Yard');
      await w.giveRole(
        north,
        ['legal_entity_read'],
        ['addParties', 'customers'],
      );
      await w.alsoReads(['custom_insurer']);
      const add = async (type: string, values: Record<string, string>) => {
        const recordId = randomUUID();
        await w.ok(`${type}_create`, {
          recordId,
          values: Object.fromEntries(
            Object.entries(values).map(([name, one]) => [
              field(`${type}_${name}`),
              one,
            ]),
          ),
          relations: {},
        });
        return recordId;
      };
      const live = async (type: string, id: string) =>
        (await w.read(NORA, type, id)).records.length;
      const first = await add('party', { number: 'C-601', name: 'Oak & Sons' });
      const save = async (
        who: Who,
        surface: string,
        typed: Readonly<Record<string, string>>,
        record?: string,
      ) => {
        const opened = await w.page(who, at(surface, record));
        assert.doesNotMatch(opened.html, /data-same-name/u, 'opening asks');
        const form = { ...wholeFormWith(opened.html, SAVE), ...typed };
        return { form, done: await w.page(who, at(surface), form) };
      };
      /** The same Save again, from the form that came back. */
      const again = (
        who: Who,
        surface: string,
        html: string,
        typed: Readonly<Record<string, string>> = {},
      ) => w.page(who, at(surface), { ...wholeFormWith(html, SAVE), ...typed });

      await t.test('by a tick it is always asked, once', async () => {
        const { form, done } = await save(PRIYA, 'party_form', {
          [value('party_number')]: 'C-602',
          [value('party_name')]: 'OAK and sons, Inc.',
        });
        // "and" is a word of its own: another name. Nothing is asked.
        assert.equal(done.statusCode, 200);
        assert.equal(await live('party', form.recordId!), 1);
        const second = await save(PRIYA, 'party_form', {
          [value('party_number')]: 'C-603',
          [value('party_name')]: 'OAK & SONS Ltd.',
        });
        assert.equal(second.done.statusCode, 422);
        const words = pageText(second.done.html);
        assert.match(words, FOUND);
        assert.match(words, /Oak & Sons \(C-601\)/u);
        assert.ok(second.done.html.includes(`record=${first}`));
        assert.equal(await live('party', second.form.recordId!), 0);
        // Another name on the form that came back is asked about again.
        const other = await again(PRIYA, 'party_form', second.done.html, {
          [value('party_name')]: 'oak &  sons',
        });
        assert.match(pageText(other.html), FOUND);
        const saved = await again(PRIYA, 'party_form', other.html);
        assert.equal(saved.statusCode, 200, pageText(saved.html).slice(-600));
        assert.equal(
          await live('party', wholeFormWith(other.html, SAVE).recordId!),
          1,
        );
        // The same number is the same record too.
        const number = await save(PRIYA, 'party_form', {
          [value('party_number')]: 'c 601',
          [value('party_name')]: 'Somebody Else',
        });
        assert.match(pageText(number.done.html), /Oak & Sons \(C-601\)/u);
      });

      await t.test('a correction asks only about another name', async () => {
        const added = await save(PRIYA, 'party_form', {
          [value('party_number')]: 'C-610',
          [value('party_name')]: 'Birch Tools',
        });
        const id = added.form.recordId!;
        const plain = await save(
          PRIYA,
          'party_form',
          { [value('party_contact_summary')]: '555 0100' },
          id,
        );
        assert.equal(plain.done.statusCode, 200);
        const renamed = await save(
          PRIYA,
          'party_form',
          { [value('party_name')]: 'Oak & Sons' },
          id,
        );
        assert.match(pageText(renamed.done.html), FOUND);
        const done = await again(PRIYA, 'party_form', renamed.done.html);
        assert.equal(done.statusCode, 200, pageText(done.html).slice(-600));
        // It is called that now: asked before, and not again.
        const later = await save(
          PRIYA,
          'party_form',
          { [value('party_contact_summary')]: '555 0101' },
          id,
        );
        assert.equal(later.done.statusCode, 200);
      });

      await t.test(
        'everybody else: only where the form was given it',
        async () => {
          const typed = {
            [value('party_number')]: 'C-620',
            [value('party_name')]: 'Oak & Sons',
          };
          assert.equal(
            (await save(NORA, 'party_form', typed)).done.statusCode,
            200,
          );
          const insurer = await add('custom_insurer', {
            name: 'Harbour Mutual',
            phone: '1',
          });
          const theirs = {
            [value('custom_insurer_name')]: 'harbour-mutual',
            [value('custom_insurer_phone')]: '2',
          };
          const asked = await save(NORA, 'custom_insurer_form', theirs);
          assert.equal(asked.done.statusCode, 422);
          assert.match(pageText(asked.done.html), FOUND);
          assert.ok(asked.done.html.includes(`record=${insurer}`));
          const done = await again(
            NORA,
            'custom_insurer_form',
            asked.done.html,
          );
          assert.equal(done.statusCode, 200, pageText(done.html).slice(-600));
          // In the company's own order of the form, the tick's part is the same.
          const hers = await w.page(PRIYA, at('custom_insurer_form'));
          assert.match(hers.html, /data-layout-section/u);
          assert.match(pageText(hers.html), /For North Yard/u);
          assert.doesNotMatch(pageText(hers.html), /Region|Price list/u);
          // The form for an edit was not given it.
          assert.equal(
            (
              await save(
                NORA,
                'custom_insurer_form',
                { [value('custom_insurer_name')]: 'Harbour Mutual' },
                wholeFormWith(asked.done.html, SAVE).recordId!,
              )
            ).done.statusCode,
            200,
          );
        },
      );

      await t.test('what she may not open is not told', async () => {
        const answer = (who: Who) =>
          w.app.entry.run(who, (view) =>
            w.app.recordMerges.sameName(view as never, {
              entityId: `${NS}entity.custom_account`,
              recordId: randomUUID(),
              company: null,
              values: { [field('custom_account_name')]: 'trade prices' },
            }),
          );
        await add('custom_account', { name: 'Trade Prices' });
        assert.equal((await answer(NORA)).status, 'found');
        assert.deepEqual(await answer(PRIYA), { status: 'none' });
      });

      await t.test('a check that was not made says so', async () => {
        const url = '/?' + String(new URLSearchParams(at('party_form')));
        const slow = {
          ...w.gateways,
          recordMerges: {
            sameName: () => Promise.resolve({ status: 'notMade' as const }),
          } as never,
        };
        await w.app.entry.run(PRIYA, async (view) => {
          const opened = await renderSurfaceRuntimeWithData(view, url, slow);
          const form = {
            ...wholeFormWith(opened.html, SAVE),
            [value('party_number')]: 'C-630',
            [value('party_name')]: 'Elm Works',
          };
          const unsaved = await submitSurfaceRuntimeIntent(
            view,
            url,
            form,
            slow,
          );
          assert.equal(unsaved.statusCode, 422);
          assert.match(pageText(unsaved.html), /could not be checked/u);
          const saved = await submitSurfaceRuntimeIntent(
            view,
            url,
            wholeFormWith(unsaved.html, SAVE),
            slow,
          );
          assert.equal(saved.statusCode, 200);
        });
      });
    },
    {
      design: sharedDesign,
      // The company put the question on the form of a new insurer.
      then: (authored) => [
        layoutCommand(
          layoutOf(authored, `${NS}surface.custom_insurer_form`, 'create'),
          { action: 'askSameName' },
        ),
      ],
      list: sharedDesignList,
    },
  );
});
