/**
 * GOING-OUT-1: how far ahead a date lies before a form says so. One distance for
 * a record type is named, changed and taken off again; the words of a date, and the builder form and the scripted AI drafter propose the
 * same member. The descriptor parity rows (change-kind-descriptors.test.ts)
 * cover its registries.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import {
  farDateSentence,
  stockBackDays,
  todayIn,
} from '../../packages/canonical-model/src/far-dates.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { farDatesKind } from '../../packages/customization/src/change-kinds/index.js';
import {
  billFirstDesign,
  D,
  id,
  looseArrivals,
  R,
} from '../helpers/bill-first-design.js';

type Json = Record<string, unknown>;
type Request = Parameters<customization.DraftingModel['next']>[0];
const base = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Json;
const EXAMPLE = 'northstar.app:entity.custom_example';
const recordType = {
  kind: 'addRecordType',
  label: 'Example',
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }],
};
const member = { kind: 'declareFarDates', entity: EXAMPLE, days: '90' };
const parse = (input: unknown) => {
  const parsed = customization.parseCustomizationPatch(input);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return (parsed as { patch: customization.CustomizationPatch }).patch;
};
const apply = (chain: unknown[]) =>
  customization.applyCustomizationPatches(base, chain.map(parse));
function withExample() {
  const applied = apply([recordType]);
  assert.equal(applied.status, 'applied');
  return (applied as { authored: Json }).authored;
}

const authored = (chain: unknown[]) => {
  const applied = apply(chain);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  return (applied as { authored: Json }).authored;
};
const without = { kind: 'declareFarDates', entity: EXAMPLE };

test('a distance is named, changed and taken off again', () => {
  const plain = withExample();
  const named = authored([recordType, member]);
  assert.deepEqual(named.farDates, [{ entityId: EXAMPLE, days: 90 }]);
  // What is released keeps it.
  assert.deepEqual(
    (normalizeApplicationPackage(named) as unknown as Json).farDates,
    named.farDates,
  );
  const more = authored([recordType, member, { ...member, days: '1825' }]);
  assert.deepEqual(more.farDates, [{ entityId: EXAMPLE, days: 1825 }]);
  assert.deepEqual(authored([recordType, member, without]), plain);
  assert.match(
    customization.farDatesSentences(plain, named).join(),
    /more than 90 days ahead; before, after a year \(365 days\)\. It only warns/u,
  );
  assert.deepEqual(customization.farDatesSentences(named, named), []);
  for (const wrong of [
    [recordType, without],
    [recordType, member, member],
    [{ ...member, entity: 'northstar.app:entity.custom_nothing' }],
    [recordType, { ...member, days: '99999' }],
  ])
    assert.equal(
      (apply(wrong) as { code?: string }).code,
      'CUSTOMIZE_FAR_DATES_INVALID',
    );
});

test('a date says how far away it is, and a near one nothing', () => {
  const said = (value: unknown, def: unknown = {}) =>
    farDateSentence('Ends at', value, def, EXAMPLE, '2026-12-28');
  assert.equal(said('2027-12-28'), null, 'a year is not far');
  assert.equal(
    said('2027-12-29'),
    '“Ends at” is 2027-12-29, 366 days from today. That is further away than a year. Check that it is the date you mean.',
  );
  assert.match(said({ civil: '2207-01-04T09:00' })!, /2207-01-04, 65750 days/u);
  assert.equal(said('2016-01-04'), null, 'what is over is not far ahead');
  assert.equal(said('soon'), null);
  // An hour the clocks skip is refused by the save, not asked about first.
  const zone = 'America/New_York';
  assert.equal(said({ civil: '2031-03-09T02:30', zone }), null);
  assert.match(said({ civil: '2031-03-09T03:30', zone })!, /is 2031-03-09/u);
  // The same where the company's calendar gives the zone and the form none.
  const inCompany = (civil: string) =>
    farDateSentence('Ends at', { civil }, {}, EXAMPLE, '2026-12-28', zone);
  assert.equal(inCompany('2031-03-09T02:30'), null);
  assert.match(inCompany('2031-03-09T03:30')!, /is 2031-03-09/u);
  assert.equal(said(null), null);
  const named = { farDates: [{ entityId: EXAMPLE, days: 90 }] };
  assert.equal(said('2027-03-28T09:00', named), null);
  assert.match(
    said('2027-03-29T09:00', named)!,
    /91 days from today\. That is further away than the 90 days your company set\./u,
  );
  // Another record type keeps its year.
  assert.equal(
    farDateSentence('Day', '2027-06-01', named, 'other', '2026-12-28'),
    null,
  );
  // The day is the one of the business, not of the server.
  const late = Date.parse('2026-12-29T03:00:00Z');
  assert.equal(todayIn('America/Toronto', late), '2026-12-28');
  assert.equal(todayIn(null, late), '2026-12-29');
});

test('how many days back goods may be dated: of one record type, or of all', () => {
  const design = looseArrivals(billFirstDesign());
  const arrival = id('entity', R.arrival);
  const company = 'northstar.app:entity.legal_entity';
  const back = (entity: string, days?: string) => ({
    kind: 'declareFarDates',
    entity,
    of: 'stockBack',
    ...(days !== undefined && { days }),
  });
  const after = (...chain: unknown[]) =>
    customization.applyCustomizationPatches(design, chain.map(parse));
  const stands = (...chain: unknown[]) => {
    const applied = after(...chain);
    assert.equal(applied.status, 'applied', JSON.stringify(applied));
    return (applied as { authored: Json }).authored;
  };
  const limited = stands(back(company, '30'), back(arrival, '0'));
  assert.equal(stockBackDays(limited, arrival), 0, 'its own counts first');
  assert.equal(stockBackDays(limited, id('entity', D.arrival)), 30);
  assert.equal(stockBackDays(design, arrival), undefined, 'the engine keeps 7');
  assert.equal(limited.farDates, undefined, 'no word about dates ahead');
  assert.deepEqual(
    (normalizeApplicationPackage(limited as never) as unknown as Json)
      .stockBack,
    [
      { entityId: arrival, days: 0 },
      { entityId: company, days: 30 },
    ],
  );
  assert.deepEqual(
    stands(back(arrival, '20'), back(arrival)),
    design,
    'taken off again, nothing is left',
  );
  assert.deepEqual(customization.farDatesSentences(design, limited), [
    'Every document that brings goods in or sends them back, and has no limit of its own, may be dated up to 30 days back; before, it may be dated up to 7 days back. A closed month stays closed, and who may press the button does not change.',
    '“Reed arrivals” may be dated on no earlier day; before, it may be dated up to 7 days back. A closed month stays closed, and who may press the button does not change.',
  ]);
  const refused = (change: unknown, words: RegExp) => {
    const result = after(change) as { status: string; message?: string };
    assert.equal(result.status, 'refused');
    assert.match(String(result.message), words);
  };
  refused(
    back(id('entity', R.paper), '9'),
    /brings no goods in and sends none back/u,
  );
  refused(back(arrival, '3651'), /at most 3650 days back/u);
  refused(back(company), /it may be dated 7 days back/u);
  refused(
    { kind: 'declareFarDates', entity: arrival, days: '0' },
    /at least 1 day/u,
  );
  // The form and the assistant are offered the same: what moves stock, and all.
  const offers = farDatesKind.targets!.offers(
    normalizeApplicationPackage(design as never) as never,
    undefined,
    engineCatalogue(design),
  ) as {
    entityId: string;
    label: string;
    of?: string;
  }[];
  const limits = offers.filter(({ of }) => of);
  assert.deepEqual(
    limits.map(({ label }) => label),
    ['All goods in and back', 'Loose arrivals', 'Reed arrivals'],
  );
  assert.deepEqual(
    customization.changeKindFormInput(farDatesKind, limits[2], { days: '30' }),
    back(arrival, '30'),
  );
});

test('declareFarDates: the builder form and the AI drafter propose the same member', async () => {
  const definition = normalizeApplicationPackage(withExample());
  const targets = customization.customizationTargets(
    definition as unknown as Parameters<
      typeof customization.customizationTargets
    >[0],
  );
  const offers = customization.changeKindOffers(farDatesKind, targets);
  const index = offers.findIndex(
    (o) => (o as { entityId: string }).entityId === EXAMPLE,
  );
  assert.ok(index >= 0, 'the builder offers the record type');
  const input = customization.changeKindFormInput(farDatesKind, offers[index], {
    days: '90',
  });
  assert.deepEqual(input, member);
  const [built] = customization.changeKindMembers(farDatesKind, input, targets);

  const seen: Request[] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareFarDates'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const model: customization.DraftingModel = {
    modelId: 'declare-far-dates',
    next(request) {
      seen.push(request);
      const answer = answers[seen.length - 1];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer ? [{ id: `c${String(seen.length)}`, ...answer }] : [],
      });
    },
  };
  const result = await customization.draftPatchFromRequest(
    model,
    'Say so when a date is more than 90 days ahead',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});
