// postgres-suite: postgres-454 (estimate 60 s)
/**
 * BILL-IN-1: a paper with thirty lines becomes what the one writer makes, on a
 * kite festival that no line of the program names. By hand: thirty kites of 1,
 * 2, … 30 pieces at 10.00 are 4,650.00. The reader is a script; no model.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { designWords } from '../../packages/postgres-provider/src/design-words.js';
import {
  paperGiven,
  paperTargetOf,
  saysNothing,
  type NameFinder,
  type PaperDesign,
} from '../../packages/postgres-provider/src/paper-record.js';
import { recordNamed } from '../../packages/postgres-provider/src/record-by-name.js';
import {
  paperKey,
  readPaper,
  type PaperTarget,
} from '../../packages/runtime/src/file-lines.js';
import type { FileReadInput } from '../../packages/runtime/src/file-read.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { authoredWith } from '../helpers/change-history-fixture.js';
import {
  FESTIVAL,
  festivalTypes,
  KITES,
  MAKER,
  of,
  withFestival,
} from '../helpers/given-record-world.js';

const f = (entity: string, name: string) => of(entity, 'field', name);
const TOTAL = f(FESTIVAL, 'total');
const FILE: FileReadInput = {
  fileName: 'kites.pdf',
  contentType: 'application/pdf',
  bytes: new Uint8Array([1]),
  pages: 1,
  tables: null,
};
const value = (key: string, label: string, text: string) => ({
  key,
  value: text,
  // As it is asked: the words of the paper with their printed heading.
  snippet: `${label}: ${text}`,
  confidence: 'sure',
  file: 1,
  page: 1,
});
const labelOf = (part: Pick<PaperTarget, 'fields' | 'links'>, id: string) =>
  [
    ...part.fields.map(({ fieldId, label }) => [fieldId, label]),
    ...part.links.map(({ relationId, label }) => [relationId, label]),
  ].find(([own]) => own === id)![1]!;
/** What a reader would answer of this paper: by field and link, as printed. */
const replyOf = (
  target: PaperTarget,
  header: Record<string, string>,
  kites: readonly Record<string, string>[],
) => {
  const kind = target.lines.findIndex(({ entityId }) => entityId === KITES);
  const said = (
    part: PaperTarget['lines'][number] | PaperTarget,
    own: object,
  ) =>
    Object.entries(own).map(([id, text]) =>
      value(paperKey(part, id), labelOf(part, id), String(text)),
    );
  return JSON.stringify({
    fields: said(target, header),
    lines: kites.map((one) => ({
      kind: `k${String(kind + 1)}`,
      values: said(target.lines[kind]!, one),
    })),
  });
};
const thirty = (maker: (at: number) => string) =>
  Array.from({ length: 30 }, (_, i) => ({
    [f(KITES, 'description')]: `Kite ${String(i + 1)}`,
    [f(KITES, 'pieces')]: String(i + 1),
    [f(KITES, 'price')]: '10.00',
    [f(KITES, 'amount')]: `${String((i + 1) * 10)}.00`,
    [of(KITES, 'relation', 'maker')]: maker(i),
  }));

test('a paper with thirty lines becomes a record with thirty lines', async (t) => {
  await withFestival(async (w) => {
    for (const code of ['BW', 'TT'])
      await w.add('custom_kite_maker', { name: `Works ${code}`, code });
    const { queryGateway } = w.f.app.runtime;
    const design = authoredWith(festivalTypes()) as unknown as PaperDesign;
    const read = (
      header: Record<string, string>,
      kites: readonly Record<string, string>[],
    ) =>
      w.as('manager', async (view) => {
        const target = paperTargetOf(
          design,
          parsePinnedOperationCatalog(view.projections.operation.payload),
          FESTIVAL,
          designWords(view, FESTIVAL),
        )!;
        const { answer } = await readPaper(
          target,
          [FILE],
          {
            read: async () => ({
              text: replyOf(target, header, kites),
              stop: 'end',
            }),
          },
          AbortSignal.timeout(5_000),
        );
        const find: NameFinder = (_, label, words) =>
          recordNamed(
            queryGateway,
            view,
            w.f.scope,
            { entityId: MAKER, label, codes: [f(MAKER, 'code')] },
            words,
          );
        return { answer, ...(await paperGiven(target, answer, find)) };
      });
    const header = { [f(FESTIVAL, 'name')]: 'Pier kites' };

    await t.test(
      'every line is linked, and the sums of paper and design agree',
      async () => {
        const { given, marks } = await read(
          { ...header, [TOTAL]: '4650.00' },
          thirty((i) => (i % 2 ? 'BW' : 'TT')),
        );
        assert.deepEqual(marks, []);
        const request = w.ask({ ...given, key: randomUUID() });
        const seen = await w.look(request);
        assert.equal(seen.status, 'ready', JSON.stringify(seen).slice(0, 1500));
        assert.ok(seen.status === 'ready');
        assert.deepEqual(seen.differs, []);
        await w.counts();
        const made = await w.make(request, seen.seen);
        assert.equal(made.status, 'made');
        assert.deepEqual(await w.counts(), [1, 30, 0]);
      },
    );

    await t.test(
      'lines that do not add up to the paper’s total are told, ours stays',
      async () => {
        const { given } = await read(
          { ...header, [TOTAL]: '5650.00' },
          thirty(() => 'BW'),
        );
        const seen = await w.look(w.ask(given));
        assert.ok(seen.status === 'ready', JSON.stringify(seen).slice(0, 1500));
        assert.deepEqual(
          seen.differs.map(({ line, column, given: paper, ours, kept }) => [
            line,
            column,
            paper,
            ours,
            kept,
          ]),
          [[null, 'Total', '5650.00', '4650.00', 'ours']],
        );
      },
    );

    await t.test(
      'a maker that is not there is marked at its line, and the line stays',
      async () => {
        const { given, marks } = await read(
          header,
          thirty((i) => (i === 6 ? 'Nobody’s' : 'BW')),
        );
        assert.deepEqual(
          marks.map(({ kind, line, column }) => [kind, line, column]),
          [['Kites', 7, 'Maker']],
        );
        assert.match(marks[0]!.reason, /No Maker called "Nobody’s"/u);
        const seen = await w.look(w.ask(given));
        assert.ok(seen.status === 'ready');
        assert.equal(seen.lines[0]!.rows.length, 30);
      },
    );

    await t.test('without a reader the form is what it was', async () => {
      const page = await fetch(
        `${w.f.app.baseUrl}/?${new URLSearchParams({
          surface: `${FESTIVAL.replace(':entity.', ':surface.')}_form`,
          [`${FESTIVAL.replace(':entity.', ':parameter.')}_get_legal_entity_scope`]:
            w.f.scope,
        }).toString()}`,
        { headers: { cookie: 'northstar-demo-actor=manager' } },
      );
      const html = await page.text();
      assert.match(html, /draft-editor-form/u);
      assert.doesNotMatch(html, /<div class="form-fill"|takePaper/u);
    });

    await t.test('an advert says nothing of this type', async () => {
      const { answer } = await read({}, []);
      assert.equal(saysNothing(answer), true);
    });
  });
});
