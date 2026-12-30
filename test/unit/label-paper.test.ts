/**
 * SCAN-1 slice 3: a paper prints the code of its record, and a label is a paper
 * on a small sheet. "Plain" is a type made up for the test. The form and the
 * assistant write the same design; what cannot be is refused in words; and what
 * is drawn on the PDF is, square by square, the code.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  code128Bars,
  qrSquares,
} from '../../packages/canonical-model/src/code-drawing.js';
import {
  LABEL_SIZE_IDS,
  PAPER_CODE_SURFACE_READER,
  paperCodeRefusal,
} from '../../packages/canonical-model/src/label-paper.js';
import { compileDocumentTemplates } from '../../packages/compiler/src/document-templates.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import {
  draftDocumentTemplate,
  templatePatchFromForm,
} from '../../packages/customization/src/document-template-draft.js';
import { codeToPrint } from '../../packages/runtime/src/record-codes.js';
import { renderDocumentPdf } from '../../packages/postgres-provider/src/document-pdf.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { drawnCode } from '../../packages/postgres-provider/src/paper-code.js';
import {
  applyChain,
  authoredWith,
  historyRelease,
  orderTypes,
  PLAIN,
} from '../helpers/change-history-fixture.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import { paperTargets } from '../helpers/linked-paper-design.js';
import { normalized } from '../helpers/three-in-one-setup.js';

type Json = Record<string, unknown>;
const codes = {
  kind: 'declareRecordCodes',
  entity: PLAIN,
  codes: 'addAndMake',
};
const design = authoredWith([...orderTypes(), codes]);
const targetsOf = (source: Json) => paperTargets(source);
const targetOf = (source: Json) =>
  targetsOf(source).find(({ entityId }) => entityId === PLAIN)!;
const query = targetOf(design).queries[0]!;
const own = query.fields.find(({ kind }) => kind === 'textFieldType')!;
const label = (more: Json = {}) =>
  draftDocumentTemplate(targetsOf(design), {
    kind: 'addDocumentTemplateRevision',
    entity: PLAIN,
    templateEdit: {
      label: 'Sticker',
      documentKind: 'label',
      codes: ['qr', 'bars'],
      fields: [own.fieldId],
      ...more,
    },
  });
const refusal = (...chain: unknown[]) => {
  const outcome = applyChain([...orderTypes(), ...(chain as Json[])]);
  if (outcome.status !== 'applied')
    return 'message' in outcome ? outcome.message : '';
  return (
    compileDocumentTemplates(normalized(outcome.authored as never) as never)
      .message ?? ''
  );
};

test('the form and the assistant write the same label', () => {
  const drafted = label();
  assert.equal(drafted.identityFieldId, null);
  assert.equal(drafted.format.pageSize, LABEL_SIZE_IDS[0]);
  assert.equal(drafted.pageNumbers, false);
  assert.deepEqual(
    drafted.layout.map((block) => [
      block.kind,
      'draw' in block ? block.draw : null,
    ]),
    [
      ['heading', null],
      ['code', 'qr'],
      ['code', 'bars'],
      ['field', null],
    ],
  );
  const typed = templatePatchFromForm(
    {
      label: 'Sticker',
      documentKind: 'label',
      previousRevisionId: '',
      identity: `${query.queryId}/`,
      heading: 'Sticker',
      body: '',
      code_qr: 'on',
      code_bars: 'on',
      field_0: `${query.queryId}/${own.fieldId}`,
      locale: 'en-CA',
      timeZone: 'UTC',
      currency: 'CAD',
      dateStyle: 'medium',
      pageSize: LABEL_SIZE_IDS[0],
      numberGrouping: 'on',
    },
    targetOf(design),
  );
  assert.deepEqual(
    { ...typed, revisionId: null },
    { ...drafted, revisionId: null },
  );
});

test('it compiles, asks for its own reader, and a design without one does not', () => {
  const floor = (...more: unknown[]) =>
    parseCompiledApplication(
      historyRelease([...orderTypes(), codes, ...(more as Json[])]),
    ).application.compiled.bundle.releaseManifest.projections.find(
      ({ familyId }) => familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!.requiredRuntimeCapability.minimumVersion;
  assert.equal(refusal(codes, label()), '');
  assert.ok(floor(label()) >= PAPER_CODE_SURFACE_READER);
  assert.ok(floor() < PAPER_CODE_SURFACE_READER);
});

test('what cannot be is refused in words', () => {
  // A paper of a type without codes; and codes taken off while a paper has them.
  assert.match(refusal(label()), /its record type needs codes to scan/u);
  assert.match(
    refusal(codes, label(), { ...codes, codes: 'none' }),
    /needs codes to scan.*take the code off this paper first/u,
  );
  const revision = label() as never as Parameters<typeof paperCodeRefusal>[1];
  const said = (more: Json) =>
    paperCodeRefusal(design, { ...revision, ...more } as never);
  assert.equal(said({}), null);
  assert.match(
    said({ format: { ...revision.format, pageSize: 'A4' } })!,
    /one of the label sizes/u,
  );
  assert.match(said({ documentKind: 'workOrder' })!, /Only a label/u);
  assert.match(
    said({ layout: [...revision.layout, { kind: 'code', draw: 'qr' }] })!,
    /at most/u,
  );
  // Where codes are off, neither the form nor the assistant offers them.
  const without = authoredWith(orderTypes());
  assert.equal(targetOf(without).codes, undefined);
  assert.throws(
    () =>
      draftDocumentTemplate(targetsOf(without), {
        kind: 'addDocumentTemplateRevision',
        entity: PLAIN,
        templateEdit: { label: 'X', documentKind: 'label', codes: ['qr'] },
      }),
    /have no codes to scan/u,
  );
});

test('the code on a paper: the newest made here, else the newest it came with, never one of a batch', () => {
  const one = (code: string, addedAt: string, more: Json = {}) => ({
    codeId: code,
    code,
    made: false,
    trackingNumber: null,
    addedAt,
    removedAt: null,
    ...more,
  });
  const came = one('CAME', '2026-03-01');
  const old = one('OLD', '2026-01-01', { made: true });
  assert.equal(codeToPrint([came, old]), 'OLD');
  assert.equal(
    codeToPrint([came, old, one('NEW', '2026-02-01', { made: true })]),
    'NEW',
  );
  assert.equal(codeToPrint([came, one('B', '2026-04-01')]), 'B');
  assert.equal(
    codeToPrint([
      one('BATCH', '2026-05-01', { trackingNumber: 'L-1' }),
      one('OFF', '2026-05-01', { removedAt: '2026-06-01' }),
    ]),
    null,
  );
});

test('on the PDF stand the very squares and bars of the code, and only what fits', async () => {
  const signal = new AbortController().signal;
  const code = 'K7M2P9QX4T';
  const print = (
    paper: 'LABEL_50X25' | 'LABEL_57X32',
    ...blocks: Parameters<typeof renderDocumentPdf>[0]['blocks'][number][]
  ) =>
    renderDocumentPdf(
      {
        name: 'Nobody sees this',
        identity: null,
        paper,
        ink: '#112233',
        accent: '#112233',
        logoDataUri: null,
        pageNumbers: false,
        blocks: [],
        labels: [blocks],
      },
      signal,
    );
  const words = [
    { kind: 'heading' as const, text: 'Red kettle' },
    { kind: 'text' as const, text: 'Shelf: B-12' },
  ];
  const pdf = await print(
    'LABEL_57X32',
    ...words,
    drawnCode('qr', code),
    drawnCode('bars', code),
  );
  const text = documentPdfText(pdf);
  for (const said of ['Red kettle', 'Shelf: B-12', code])
    assert.ok(text.includes(said), text);
  assert.ok(!text.includes('Nobody'), text);
  // 57 by 32 mm, in points.
  assert.match(
    pdf.toString('latin1'),
    /MediaBox \[0 0 161\.57\d* 90\.70\d*\]/u,
  );
  const pieces = [
    ...pdf
      .toString('latin1')
      .matchAll(/^([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) re$/gmu),
  ].map((found) => found.slice(1).map(Number));
  const squares = qrSquares(code)!;
  const seen = squares.map((row) => row.map(() => false));
  for (const [x, y, wide] of pieces.filter(([, , , high]) => high === 1))
    for (let at = 0; at < wide!; at++) seen[y! - 4]![x! - 4 + at] = true;
  assert.deepEqual(seen, squares);
  assert.deepEqual(
    pieces.filter(([, , , high]) => high !== 1).map(([x, , wide]) => [x, wide]),
    code128Bars(code)!.bars.map(({ at, wide }) => [at + 10, wide]),
  );
  // Too much, or bars finer than a scanner reads: refused, never left out.
  for (const more of [
    { kind: 'text' as const, text: 'many words '.repeat(60) },
    drawnCode('bars', 'X'.repeat(60)),
  ])
    await assert.rejects(
      print('LABEL_50X25', ...words, more, drawnCode('qr', code)),
      /does not fit on its size/u,
    );
  assert.throws(() => drawnCode('bars', 'Krähe'), /Print it as a QR code/u);
  // A no-break space keeps its number in one piece: smaller, never broken.
  const number = '12\u00a0345\u00a0678,90\u00a0CAD\u00a0plus\u00a0taxes';
  const priced = documentPdfText(
    await print('LABEL_50X25', { kind: 'text', text: number }),
  );
  assert.ok(priced.includes(number), JSON.stringify(priced));
});
