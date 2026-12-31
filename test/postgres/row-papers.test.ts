// postgres-suite: postgres-242 (estimate 120 s)
/**
 * YEAR-SLIPS-1, part C, on PostgreSQL: a paper for each row of a report, on
 * types made up for the test that have nothing to do with money. Looked at,
 * made once, changed, made again, printed, listed; and what is told to nobody.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  ROW_PAPERS,
  ROW_PAPER_STATES,
} from '../../packages/canonical-model/src/row-paper-source.js';
import { NS } from '../helpers/change-history-fixture.js';
import { withHistoryWorld } from '../helpers/change-history-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import {
  papersOf,
  PAPERS_LIST,
  pdfWords,
  ROUNDS,
  wardenDesign,
  wardenRelease,
  YEAR,
} from '../helpers/row-papers-world.js';
import { sourceReportUrl } from '../helpers/source-report-designs.js';
import { readSourceView } from '../helpers/source-lists.js';

const design = wardenDesign();
const refused = (pattern: RegExp) => (error: unknown) =>
  error instanceof Error && pattern.test(error.message)
    ? true
    : assert.fail(String(error));

test(
  'papers for the rows of a report: made once, changed, made again, listed and printed',
  { timeout: 900_000 },
  async () => {
    await withHistoryWorld(async (w) => {
      const { scope, app } = w.f;
      const warden = (name: string, hut?: string) =>
        w.add('custom_warden', { name, ...(hut && { hut }) });
      // Two of one name are two papers.
      const ansel = await warden('Ansel', 'North hut');
      const other = await warden('Ansel', 'South hut');
      const berit = await warden('Berit');
      const cato = await warden('Cato', 'East hut');
      const round = (
        hours: string,
        month: string,
        of?: string,
        day = '2026-02-03',
      ) =>
        w.add(
          'custom_round',
          { name: `${month} ${hours}`, day, month, hours, steps: '1' },
          of ? { warden: of } : {},
        );
      await round('10', '01', ansel.recordId);
      const second = await round('5.5', '02', ansel.recordId);
      const others = await round('7', '01', other.recordId);
      const beritRound = await round('3', '03', berit.recordId);
      await round('1', '03', cato.recordId);
      await round('0.5', '04');
      // Another year is another set of papers.
      await round('100', '01', ansel.recordId, '2025-02-03');

      const at = papersOf(w, design.report);
      const first = await at.look();
      assert.deepEqual(
        [first.papers, first.fresh, first.figures, first.words, first.same],
        [3, 3, 0, 0, 0],
      );
      assert.deepEqual(first.empty, [{ label: 'Hut', names: ['Berit'] }]);
      assert.deepEqual(
        first.apart.map(({ kind, count, names, sums }) => [
          kind,
          count,
          names,
          sums.map(({ label, per, value }) => `${label} ${value} ${per!}`),
        ]),
        [
          ['below', 1, ['Cato'], ['Hours 1 h', 'Steps 1 k steps']],
          [
            'noRecord',
            1,
            ['No record is given'],
            ['Hours 0.5 h', 'Steps 1 k steps'],
          ],
        ],
      );
      assert.equal(first.total[0]!.value, '27');
      assert.equal(first.last, null);

      // Nothing was made by looking, and nothing without the very same answer.
      const sets = async () =>
        Number(
          (
            await w.f.pool.query(
              'SELECT count(*) FROM platform.report_paper_sets',
            )
          ).rows[0]!.count,
        );
      assert.equal(await sets(), 0);
      await assert.rejects(
        at.make({ digest: '0'.repeat(64), last: null }),
        refused(/Something changed since you looked/u),
      );

      // ---- as a person presses it, on the page of the report
      const headers = {
        cookie: 'northstar-demo-actor=manager',
        origin: app.baseUrl,
      };
      const url = sourceReportUrl(
        app.baseUrl,
        design.report,
        ROUNDS,
        scope,
        YEAR,
      );
      const page = await (await fetch(url, { headers })).text();
      assert.match(page, /Make papers<\/a>/u);
      const looked = await (
        await fetch(`${url}&papers=look`, { headers })
      ).text();
      assert.match(looked, /3 papers: 3 are new/u);
      assert.match(looked, /“Hut” is empty on 1 paper/u);
      const action = /action="(\/documents[^"]+)"/u
        .exec(looked)![1]!
        .replaceAll('&amp;', '&');
      const press = () =>
        fetch(app.baseUrl + action, {
          method: 'POST',
          headers,
          redirect: 'manual',
        });
      // Pressed twice before the first has answered.
      const twoPresses = await Promise.all([press(), press()]);
      const answers = twoPresses.map(
        (one) => one.headers.get('location') ?? '',
      );
      assert.deepEqual(
        twoPresses.map(({ status }) => status),
        [303, 303],
      );
      const after = answers.find((one) => /papersSaid=made/u.test(one))!;
      const theOther = answers.find((one) => one !== after)!;
      assert.match(theOther, /papersSaid=making/u);
      const told = await (
        await fetch(app.baseUrl + theOther, { headers })
      ).text();
      assert.match(told, /being made by a press before this one/u);
      assert.doesNotMatch(told, /Nothing was made/u);
      const made = await (await fetch(app.baseUrl + after, { headers })).text();
      assert.match(made, /3 papers, the newest of each/u);
      // The answer got lost on the way: the same press gives the same papers.
      const again = await press();
      assert.match(again.headers.get('location')!, /papersSaid=again/u);
      assert.equal(await sets(), 1);
      const audited = await w.f.pool.query(
        "SELECT count(*)::int AS n FROM platform.trust_business_change_documents WHERE record_type='northstar.runtime:entity.report_paper_set'",
      );
      assert.equal(audited.rows[0]!.n, 1);

      const file = /href="(\/documents\?mode=report-papers&amp;[^"]+)"/u
        .exec(made)![1]!
        .replaceAll('&amp;', '&');
      const print = async (path: string, actor = 'manager') => {
        const answer = await fetch(app.baseUrl + path, {
          headers: { cookie: `northstar-demo-actor=${actor}` },
        });
        const bytes = Buffer.from(await answer.arrayBuffer());
        return {
          status: answer.status,
          words:
            answer.status === 200 ? pdfWords(bytes) : bytes.toString('utf8'),
        };
      };
      const printed = await print(file);
      assert.equal(printed.status, 200, printed.words);
      for (const words of [
        'Hours walked',
        'Hut: North hut',
        'Hut: South hut',
        'Hut: -',
        'Hours: 15.5 h',
        'Hours: 7 h',
        'By month',
        'Made on',
      ])
        assert.ok(printed.words.includes(words), `${words}\n${printed.words}`);
      assert.match(printed.words, /From .*2026.* through .*2026/u);
      assert.doesNotMatch(printed.words, /Cato|115\.5/u);

      // ---- nothing changed: nothing to make
      const still = await at.look();
      assert.deepEqual([still.same, still.nothing], [3, true]);
      assert.deepEqual(await at.make(still), { kind: 'nothing' });
      assert.equal(await sets(), 1);

      // ---- a word changes between the look and the yes
      await w.edit('custom_warden', berit, { hut: 'West hut' }, 'buyer');
      const words = await at.look();
      assert.deepEqual([words.words, words.figures, words.same], [1, 0, 2]);
      await w.edit('custom_warden', ansel, { hut: 'High hut' }, 'buyer');
      await assert.rejects(at.make(words), refused(/Something changed/u));
      assert.equal(await sets(), 1);

      // ---- and a figure: version 2, and version 1 stays
      await w.edit('custom_round', second, { hours: '6.5' }, 'buyer');
      const changed = await at.look();
      assert.deepEqual(
        [changed.words, changed.figures, changed.same],
        [1, 1, 1],
      );
      assert.deepEqual(await at.make(changed), { kind: 'made' });
      const both = await w.f.pool.query<{ paper_id: string; version: number }>(
        'SELECT paper_id,version FROM platform.report_papers WHERE record_id=$1 ORDER BY version',
        [ansel.recordId],
      );
      assert.deepEqual(
        both.rows.map(({ version }) => version),
        [1, 2],
      );
      const one = (id: string) =>
        `/documents?mode=report-papers&company=${scope}&paper=${id}`;
      const old = await print(one(both.rows[0]!.paper_id));
      assert.ok(
        old.words.includes('Hours: 15.5 h') &&
          old.words.includes('Hut: North hut'),
      );
      const next = await print(one(both.rows[1]!.paper_id));
      assert.ok(
        next.words.includes('Hours: 16.5 h') &&
          next.words.includes('Hut: High hut'),
      );
      assert.match(
        next.words,
        /Version 2, made on .* It takes the place of version 1/u,
      );

      // ---- nothing is reported of one any more
      await w.archive('custom_round', beritRound, 'buyer');
      const less = await at.look();
      assert.deepEqual([less.gone, less.below, less.same], [['Berit'], [], 2]);
      assert.deepEqual(await at.make(less), { kind: 'made' });

      // ---- and one of whom too little is left
      const smaller = await w.edit(
        'custom_round',
        others,
        { hours: '1.5' },
        'buyer',
      );
      const under = await at.look();
      assert.deepEqual([under.gone, under.below], [['Ansel'], ['Ansel']]);
      await w.edit('custom_round', smaller, { hours: '7' }, 'buyer');
      assert.equal((await at.look()).nothing, true);

      // ---- the ordinary list over the source
      const read = (
        label: string,
        actor: 'manager' | 'buyer' = 'manager',
        company: string = scope,
      ) =>
        w.as(actor, (view) =>
          readSourceView(
            app.runtime.queryGateway,
            view,
            PAPERS_LIST,
            label,
            company,
          ),
        );
      const newest = await read('Newest');
      const cells = newest.rows.map(({ values }) =>
        [
          ROW_PAPERS.title,
          ROW_PAPERS.figure,
          ROW_PAPERS.quantity,
          ROW_PAPERS.unit,
          ROW_PAPERS.version,
        ].map((id) => values[id] ?? ''),
      );
      assert.deepEqual(cells.map((row) => row.join('|')).sort(), [
        'Ansel|Hours|16.5|h|2',
        'Ansel|Hours|7|h|1',
        'Ansel|Steps|1|k steps|1',
        'Ansel|Steps|2|k steps|2',
        'Berit|Nothing is reported any more|||3',
      ]);
      const all = await read('All versions');
      // Two figures each: three first papers and two second ones; and the row
      // of the paper that says nothing.
      assert.equal(all.total, 11);
      assert.equal(
        all.rows.filter(
          ({ values }) =>
            values[ROW_PAPERS.state] === ROW_PAPER_STATES.replaced,
        ).length,
        6,
      );
      const opens = String(newest.rows[0]!.values[ROW_PAPERS.open]);
      assert.equal((await print(opens)).status, 200);
      const gone = newest.rows.find(
        ({ values }) => values[ROW_PAPERS.title] === 'Berit',
      )!;
      assert.match(
        (await print(String(gone.values[ROW_PAPERS.open]))).words,
        /Nothing is reported on this paper any more\./u,
      );
      // Three rows of one paper are one paper.
      const id = both.rows[1]!.paper_id;
      const twice = await print(`${one(id)}&paper=${id}`);
      assert.equal(twice.words, next.words);
      // The list as a page of the browser, with a way to open each.
      const listed = await (
        await fetch(
          `${app.baseUrl}/?${new URLSearchParams({ surface: PAPERS_LIST, [`${PAPERS_LIST.replace(':surface.', ':parameter.')}_legal_entity_scope`]: scope }).toString()}`,
          { headers },
        )
      ).text();
      assert.match(listed, /href="\/documents\?mode=report-papers&amp;[^"]+"/u);

      // ---- without one list, each in turn: never another value; and by the
      // ruling on this source no word that something is left out
      const { asked } = await oneListAway({
        admin: w.f.pool,
        gateway: app.runtime.queryGateway,
        run: (work) => w.as('manager', (view) => work(view as never)),
        company: scope,
        silent: ['northstar.rowpapers:source.made'],
      });
      assert.deepEqual(asked, ['northstar.rowpapers:source.made']);

      // ---- on the page of a record: its own papers, and nobody else's
      const beside = async (recordId: string, actor = 'manager') =>
        (
          await fetch(
            `${app.baseUrl}/?${new URLSearchParams({ surface: `${NS}:surface.custom_warden_detail`, record: recordId, [`${NS}:parameter.custom_warden_get_legal_entity_scope`]: scope }).toString()}`,
            { headers: { cookie: `northstar-demo-actor=${actor}` } },
          )
        ).text();
      const papersOn = (html: string) =>
        new Set(
          [...html.matchAll(/&amp;paper=([0-9a-f-]{36})/gu)].map(([, p]) => p!),
        );
      const anselPage = await beside(ansel.recordId);
      assert.match(anselPage, /Papers of this warden/u);
      assert.deepEqual(
        [...papersOn(anselPage)].sort(),
        both.rows.map(({ paper_id: p }) => p).sort(),
      );
      assert.equal(papersOn(await beside(cato.recordId)).size, 0);

      // ---- who may not see all that a paper shows is told nothing of it
      const give = await w.rolesFor('buyer');
      await give({ company: null });
      assert.equal((await read('Newest', 'buyer')).total, 5);
      // Every paper names its company, which a role of one company may not read.
      await give({ company: scope });
      await assert.rejects(read('Newest', 'buyer'), /denied/u);
      assert.equal((await print(one(id), 'buyer')).status, 404);
      await give({ company: null, without: ['custom_warden_read'] });
      assert.equal((await read('Newest', 'buyer')).total, 0);
      assert.equal((await print(one(id), 'buyer')).status, 404);
      await assert.rejects(
        at.look('buyer'),
        refused(/not shown to you\. Nothing was made/u),
      );
      await assert.rejects(at.standing('buyer'), refused(/not shown to you/u));

      // ---- another company has none of them
      const company = randomUUID();
      const added = await w.f.invoke(
        'legal_entity_create',
        {
          recordId: company,
          relations: {},
          values: {
            [`${NS}:field.legal_entity_name`]: 'Second company',
            [`${NS}:field.legal_entity_code`]: 'SECB',
            [`${NS}:field.legal_entity_is_default`]: false,
            [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
          },
        },
        randomUUID(),
        'manager',
      );
      assert.equal(added.outcome, 'succeeded', JSON.stringify(added));
      // Somebody with every right in both.
      await give({ company: null });
      assert.equal((await read('All versions', 'buyer')).total, 11);
      assert.equal((await read('All versions', 'buyer', company)).total, 0);
      const theirs = await papersOf(w, design.report, YEAR, company).look(
        'buyer',
      );
      assert.deepEqual(
        [theirs.papers, theirs.nothing, theirs.count],
        [0, true, 0],
      );
      // The paper of one company asked for under the name of the other.
      const wrong = await print(one(id).replace(scope, company), 'buyer');
      assert.equal(wrong.status, 404, wrong.words);
    }, wardenRelease(design));
  },
);
