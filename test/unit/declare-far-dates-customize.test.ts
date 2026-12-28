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
import {
  farDateSentence,
  todayIn,
} from '../../packages/canonical-model/src/far-dates.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { farDatesKind } from '../../packages/customization/src/change-kinds/index.js';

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
