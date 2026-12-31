// postgres-suite: postgres-1000 (estimate 40 s)
/**
 * BATCH-300: papers for the rows of a report (YEAR-SLIPS-1) by a layout that says
 * what an empty field does (PAPERS-GAPS-1). A needed field that is empty makes no
 * paper and says whose; one that is left out leaves no line behind.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { ROW_PAPERS } from '../../packages/canonical-model/src/row-paper-source.js';
import { documentDeadline } from '../../packages/runtime/src/document-gateway.js';
import { historyRelease, NS } from '../helpers/change-history-fixture.js';
import { withHistoryWorld } from '../helpers/change-history-world.js';
import {
  madeBy,
  papersOf,
  PAPERS_LIST,
  pdfWords,
  wardenDesign,
  wardenTypes,
} from '../helpers/row-papers-world.js';
import { readSourceView } from '../helpers/source-lists.js';

const field = (name: string) => `${NS}:field.custom_warden_${name}`;
const [warden, ...others] = wardenTypes;
const design = wardenDesign(
  // REPORT-TWO-1: what a row without an answer is called.
  { 'by1.none': 'No month given' },
  {
    types: [
      {
        ...warden,
        fields: [
          ...(warden!.fields as object[]),
          { label: 'Badge', type: 'text' },
        ],
      },
      ...others,
    ],
    edit: {
      fields: [field('name'), field('hut'), field('badge')],
      whenEmpty: [
        { field: field('hut'), do: 'leaveOut' },
        { field: field('badge'), do: 'stop' },
      ],
    },
  },
);

test(
  'a needed field that is empty makes no paper; one that is left out leaves no line',
  { timeout: 600_000 },
  async () => {
    await withHistoryWorld(async (w) => {
      const ansel = await w.add('custom_warden', {
        name: 'Ansel',
        hut: 'North hut',
        badge: 'B-1',
      });
      let berit = await w.add('custom_warden', { name: 'Berit' });
      for (const { recordId } of [ansel, berit])
        await w.add(
          'custom_round',
          { name: 'R', day: '2026-02-03', hours: '3', steps: '1' },
          { warden: recordId },
        );
      const at = papersOf(w, design.report);
      await assert.rejects(
        at.look(),
        /“Badge” is needed on these papers and is empty for “Berit”\. Nothing was made/u,
        'a paper was shown without a field it cannot do without',
      );
      berit = await w.edit('custom_warden', berit, { badge: 'B-2' }, 'buyer');
      const look = await at.look();
      assert.equal(look.papers, 2);
      assert.deepEqual(look.empty, [{ label: 'Hut', names: ['Berit'] }]);
      assert.deepEqual(await at.make(look), { kind: 'made' });
      const { rows } = await w.as('manager', (view) =>
        readSourceView(
          w.f.app.runtime.queryGateway,
          view,
          PAPERS_LIST,
          'All versions',
          w.f.scope,
        ),
      );
      const ids = [
        ...new Set(
          rows.map(({ values }) =>
            String(values[ROW_PAPERS.open]).split('paper=').at(-1)!,
          ),
        ),
      ];
      const said = await Promise.all(
        ids.map(async (id) =>
          pdfWords(
            await w.as('manager', (view) =>
              madeBy(w).print(view, w.f.scope, [id], documentDeadline()),
            ),
          ),
        ),
      );
      const of = (name: string) => said.find((text) => text.includes(name))!;
      assert.match(of('Ansel'), /Hut: North hut/u);
      assert.match(of('Berit'), /Badge: B-2/u);
      assert.match(
        of('Berit'),
        /No month given/u,
        'a row without an answer is not called as the report calls it',
      );
      assert.doesNotMatch(
        of('Berit'),
        /Hut/u,
        'an empty field that is left out stands on the paper',
      );
    }, historyRelease(design.all));
  },
);
