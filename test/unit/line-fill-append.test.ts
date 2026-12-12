/**
 * BOM-2: "Fill lines from a linked record" adds after existing lines
 * (`mode: 'append'`) and rounds up to whole units (`round: 'up'`), design note
 * BOM-PLANNING §3.2-§3.3 and design read amendments 6-7. The runtime side
 * (same-source refusal, offset line numbers) is in
 * `test/postgres/line-fill-append.test.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalize,
  normalizeApplicationPackage,
  postingOperationReaderFloors,
} from '../../packages/canonical-model/src/index.js';
import {
  declaresLineFillOptions,
  LINE_FILL_APPEND_OPERATION_READER,
  LINE_FILL_OPERATION_READER,
  lineFillOperations,
  scaledLineValue,
} from '../../packages/canonical-model/src/line-fill.js';
import { OPERATION_READER_MAXIMUM } from '../../packages/canonical-model/src/reader-rungs.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  applyWith,
  fillMember,
  memberFixture,
} from '../helpers/bom-fill-fixture.js';
import { choosesKinds, kindChoice } from '../helpers/drafting-kind-choice.js';
import { fill, field, fillFixture } from '../helpers/line-fill-fixture.js';
import { compileRental } from '../helpers/line-totals-fixture.js';
import {
  lineFillEditor,
  lineFillSubmission,
} from '../../apps/web/src/customize-screen.js';

type Json = Record<string, unknown>;
const normalized = (authored: Json) =>
  normalizeApplicationPackage(authored as never);
const fillsOf = (authored: Json) =>
  (normalized(authored) as { lineFills?: Json[] }).lineFills ?? [];

/** O3: the exact rational s × q ÷ b, rounded once at `places`. */
function oracle(
  s: string,
  q: string,
  b: string,
  places: number,
  round: 'halfUp' | 'up',
) {
  const frac = (text: string) => {
    const [whole, part = ''] = text.replace('-', '').split('.');
    const sign = text.startsWith('-') ? -1n : 1n;
    return {
      n: sign * BigInt(whole! + part),
      d: 10n ** BigInt(part.length),
    };
  };
  const [x, y, z] = [frac(s), frac(q), frac(b)];
  const n = x.n * y.n * z.d * 10n ** BigInt(places);
  const d = x.d * y.d * z.n;
  const negative = n < 0n;
  const m = negative ? -n : n;
  const whole = m / d;
  const rest = m - whole * d;
  const r =
    round === 'up'
      ? whole + (rest > 0n ? 1n : 0n)
      : whole + (2n * rest >= d ? 1n : 0n);
  const digits = r.toString().padStart(places + 1, '0');
  const text = places
    ? `${digits.slice(0, -places)}.${digits.slice(-places)}`
    : digits;
  const trimmed = places ? text.replace(/0+$/u, '').replace(/\.$/u, '') : text;
  return r === 0n ? '0' : (negative ? '-' : '') + trimmed;
}

test('up rounds once after the exact product: 3 × (1 ÷ 3) is 1, not 3', () => {
  assert.equal(
    scaledLineValue('1', '3', '3', 2, 'up'),
    '1',
    'up was rounded per step, not once after the exact product',
  );
  assert.equal(scaledLineValue('2', '5', '1', 0, 'up'), '10');
  assert.equal(scaledLineValue('2.5', '2', '1', 2, 'up'), '5');
});

test('up rounds to whole units, not to the field’s decimal places', () => {
  // BOM-2 review 1: "Up, to whole units" — 1 bolt ÷ 3 is 1 bolt, not 0.34.
  assert.equal(
    scaledLineValue('1', '1', '3', 2, 'up'),
    '1',
    'up rounded to the field’s decimal places, not to whole units',
  );
  assert.equal(scaledLineValue('10', '1', '3', 2, 'up'), '4');
  assert.equal(scaledLineValue('1', '6', '9', 2, 'up'), '1');
  assert.equal(scaledLineValue('0.1', '1', '3', 2, 'up'), '1');
  assert.equal(scaledLineValue('0.1', '1', '3', 2), '0.03');
  assert.equal(scaledLineValue('10', '1', '3', 2), '3.33');
});

test('up rounds a negative line away from zero', () => {
  assert.equal(
    scaledLineValue('-1', '1', '3', 2, 'up'),
    '-1',
    'up rounded a negative line toward zero',
  );
  assert.equal(scaledLineValue('-1', '1', '3', 2), '-0.33');
  assert.equal(scaledLineValue('-0.5', '3', '3', 0, 'up'), '-1');
});

test('up never rounds a nonzero value to zero, and keeps the batch refusal', () => {
  assert.equal(scaledLineValue('0.001', '1', '1000', 2, 'up'), '1');
  assert.throws(
    () => scaledLineValue('0.001', '1', '1000', 2),
    (e: { code?: string }) => e.code === 'lineFill.roundsToZero',
  );
  assert.throws(
    () => scaledLineValue('1', '1', '0', 2, 'up'),
    (e: { code?: string }) => e.code === 'lineFill.nonpositiveBatch',
  );
  assert.equal(scaledLineValue('0', '7', '3', 2, 'up'), '0');
});

test('O3: every scaled value equals the exact oracle rounded once (seeded grid)', () => {
  let seed = 20261211;
  const next = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed;
  };
  const decimal = (signed: boolean) => {
    const places = next() % 4;
    const coefficient = (next() % 20000) + 1;
    const text = (coefficient / 10 ** places).toFixed(places);
    return signed && next() % 3 === 0 ? '-' + text : text;
  };
  for (let i = 0; i < 2000; i += 1) {
    const s = decimal(true),
      q = decimal(false),
      b = decimal(false),
      places = next() % 4;
    for (const round of ['halfUp', 'up'] as const) {
      // `up` is to whole units (BOM-2 review 1); half-up at the places.
      const expected = oracle(s, q, b, round === 'up' ? 0 : places, round);
      let actual: string;
      try {
        actual = scaledLineValue(s, q, b, places, round);
      } catch (e) {
        assert.equal((e as { code?: string }).code, 'lineFill.roundsToZero');
        assert.equal(round, 'halfUp');
        assert.equal(expected, '0');
        continue;
      }
      assert.equal(
        actual,
        expected,
        `${s} × ${q} ÷ ${b} at ${places} ${round}`,
      );
    }
  }
});

test('append and up write binding keys and ask for rung 109; the defaults write none', () => {
  const plain = memberFixture(
    fillMember({ mode: 'emptyOnly', round: 'halfUp' }),
  );
  const [defaults] = fillsOf(plain.authored as Json);
  assert.ok(defaults);
  for (const key of ['mode', 'round', 'offset'])
    assert.equal(key in defaults, false, `a default wrote ${key}`);
  assert.equal(declaresLineFillOptions(plain.authored), false);
  const both = memberFixture(fillMember({ mode: 'append', round: 'up' }));
  const [written] = fillsOf(both.authored as Json);
  assert.equal(written?.mode, 'append');
  assert.equal(written?.round, 'up');
  // The copied Customize line number continues after the record's last line.
  assert.equal(written?.offset, field('sheet_lines_line_number'));
  assert.equal(declaresLineFillOptions(both.authored), true);
  assert.deepEqual(postingOperationReaderFloors(both.authored), [
    LINE_FILL_APPEND_OPERATION_READER,
  ]);
  assert.ok(LINE_FILL_APPEND_OPERATION_READER > LINE_FILL_OPERATION_READER);
  assert.ok(LINE_FILL_APPEND_OPERATION_READER <= OPERATION_READER_MAXIMUM);
  const [op] = lineFillOperations(normalized(both.authored as Json));
  assert.equal(op?.lineFill.mode, 'append');
  assert.equal(op?.lineFill.round, 'up');
  const release = compileRental(both.authored, both.bindings);
  assert.ok(
    release.status === 'compiled',
    JSON.stringify(release.status === 'compiled' ? [] : release.diagnostics),
  );
  const up = memberFixture(fillMember({ round: 'up' }));
  const [onlyUp] = fillsOf(up.authored as Json);
  assert.equal('mode' in onlyUp!, false);
  assert.equal('offset' in onlyUp!, false);
  assert.equal(onlyUp?.round, 'up');
});

test('append without a copied line number writes no offset; a multiplied one is refused', () => {
  const noNumber = memberFixture(
    fillMember({
      mode: 'append',
      map: fill.map.filter((p) => p.to !== field('sheet_lines_line_number')),
    }),
  );
  const [written] = fillsOf(noNumber.authored as Json);
  assert.equal(written?.mode, 'append');
  assert.equal('offset' in written!, false);
  const scaled = applyWith([
    fillMember({
      mode: 'append',
      map: fill.map.map((p) =>
        p.to === field('sheet_lines_line_number') ? { ...p, scaled: true } : p,
      ),
    }),
  ]);
  assert.ok(scaled.status === 'refused', JSON.stringify(scaled));
  assert.equal(
    scaled.message,
    customization.LINE_FILL_SENTENCES.appendLineNumber,
  );
});

test('the binder refuses an offset outside append, or on a field it does not copy', () => {
  const bind = (over: Json) => {
    const hand = fillFixture();
    hand.authored.lineFills = [{ ...structuredClone(fill), ...over }];
    return () => lineFillOperations(normalized(hand.authored));
  };
  const offset = field('sheet_lines_line_number');
  assert.throws(bind({ offset }), { message: 'lineFill.invalidOffset' });
  assert.throws(bind({ mode: 'append', offset: field('sheet_lines_amount') }), {
    message: 'lineFill.invalidOffset',
  });
  assert.throws(
    bind({
      mode: 'append',
      offset,
      map: fill.map.filter((p) => p.to !== offset),
    }),
    { message: 'lineFill.invalidOffset' },
  );
  assert.equal(bind({ mode: 'append', offset })().length, 1);
});

test('the preview, the screen and the drafter say and reach append and round up', async () => {
  const host = applyWith([]);
  assert.ok(host.status === 'applied');
  const text = customization.renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalized(host.authored as Json) as never,
    to: normalized(
      memberFixture(fillMember({ mode: 'append', round: 'up' }))
        .authored as Json,
    ) as never,
    storage: [],
  }).text;
  assert.match(
    text,
    /A Sheet in “Draft” can add the lines of its Pattern after the lines it already has\. The same Pattern cannot be added twice until it changes\./u,
  );
  assert.match(
    text,
    /exactly, rounded up once to whole units \(away from zero\)\./u,
  );

  const targets = customization.customizationTargets(host.authored as never);
  const offer = targets.lineFills!.find(
    (o) => o.sourceLink === fill.sourceLink,
  )!;
  const html = lineFillEditor(offer);
  assert.match(html, /name="mode"/u);
  assert.match(html, /name="round"/u);
  const form: Record<string, string> = {
    offer: offer.key,
    quantity: fill.scale.targetQuantityField,
    batch: fill.scale.sourceBatchField,
    mode: 'append',
    round: 'up',
  };
  offer.pairs.forEach((p, i) => {
    const mapped = fill.map.find((m) => m.to === p.id);
    form['pair' + String(i)] = !mapped
      ? 'skip'
      : mapped.scaled
        ? 'multiply'
        : 'copy';
  });
  offer.states.forEach((s, i) => {
    if (fill.allowedStates.includes(s.id)) form['state' + String(i)] = s.id;
  });
  const member = customization.CustomizationPatchSchema.parse(
    fillMember({ mode: 'append', round: 'up' }),
  );
  const screen = lineFillSubmission(offer, form);
  assert.ok(typeof screen !== 'string', String(screen));
  assert.equal(canonicalize(screen.member), canonicalize(member));
  assert.match(screen.sentences.join(' '), /after the lines it already has/u);

  const drafted = await customization.draftPatchFromRequest(
    {
      modelId: 'scripted',
      next: async (request) => {
        if (choosesKinds(request))
          return kindChoice([{ kind: 'declareLineFill' }]);
        return {
          text: '',
          toolCalls: [
            {
              id: 'fill',
              name: customization.DRAFT_CUSTOMIZATION_TOOL,
              input: {
                kind: 'declareLineFill',
                sourceLink: offer.sourceLink,
                targetLines: offer.lines,
                sourceLines: offer.sourceLines,
                quantity: fill.scale.targetQuantityField,
                batch: fill.scale.sourceBatchField,
                copy: fill.map.map((p) => ({ to: p.to, multiply: p.scaled })),
                states: fill.allowedStates,
                append: true,
                roundUp: true,
              },
            },
          ],
        };
      },
    },
    'Add the pattern lines after the sheet lines, rounded up',
    targets,
    { definition: host.authored as never, maximumRepairs: 0 },
  );
  assert.ok(drafted.status === 'parsed', JSON.stringify(drafted));
  assert.deepEqual(drafted.patch, member);
});

test('"Test it yourself" step 3: the form’s defaults with "Add after its lines" apply', () => {
  // BOM-2 review 4: on the BOM-1 base the line number defaulted to Multiply,
  // and an append refused it. Read every default the editor renders.
  const host = applyWith([]);
  assert.ok(host.status === 'applied');
  const targets = customization.customizationTargets(host.authored as never);
  const offer = targets.lineFills!.find(
    (o) => o.sourceLink === fill.sourceLink,
  )!;
  const html = lineFillEditor(offer);
  const form: Record<string, string> = {};
  for (const [, name, body] of html.matchAll(
    /<select name="([^"]+)">(.*?)<\/select>/gsu,
  )) {
    const options = [
      ...body!.matchAll(/<option value="([^"]*)"( selected)?/gu),
    ];
    form[name!] = (options.find((o) => o[2]) ?? options[0]!)[1]!;
  }
  for (const [, name, value] of html.matchAll(
    /<input type="checkbox" name="([^"]+)" value="([^"]*)" checked>/gu,
  ))
    form[name!] = value!;
  const number = offer.pairs.findIndex(
    (p) => p.id === field('sheet_lines_line_number'),
  );
  assert.ok(number >= 0);
  form.mode = 'append';
  form.round = 'up';
  const screen = lineFillSubmission(offer, form);
  const applied =
    typeof screen === 'string'
      ? { status: 'refused', message: screen }
      : applyWith([screen.member]);
  assert.equal(
    applied.status,
    'applied',
    'the form’s defaults with append were refused: ' + JSON.stringify(applied),
  );
  assert.equal(form['pair' + String(number)], 'copy');
  const [written] = fillsOf((applied as { authored: Json }).authored).filter(
    (f) => f.mode === 'append',
  );
  assert.equal(written?.offset, field('sheet_lines_line_number'));
  assert.equal(written?.round, 'up');
});
