/**
 * EXCHANGE-ASKS-1, words: the signature places of a record before its
 * hand-over, by the record's own button and by a step of another record; the
 * kinds of an exchange named only as far as the person may read them; and the
 * form of Customize, which posts what the assistant drafts.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  exchangeAsksWords,
  unsignedSentence,
} from '../../apps/web/src/exchange-asks.js';
import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import { linkedStepLine } from '../../apps/web/src/linked-step-review.js';
import { customizationTargets } from '../../packages/customization/src/index.js';
import { draftSlotExchange } from '../../packages/customization/src/booking-slot-exchange.js';
import { DocumentRequestError } from '../../packages/runtime/src/document-gateway.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  ASKS,
  HIRE,
  PLAIN_STEPS,
  SLOT,
  SWAP,
  targetsOf,
  writeDown,
} from '../helpers/exchange-asks-steps.js';
import { N, entity, type Json } from '../helpers/proof-names.js';
import { composeSteps, normalized } from '../helpers/three-in-one-setup.js';

const place = (name: string, more: Json = {}) => ({
  type: 'signature',
  entityId: entity(HIRE),
  fieldId: `${N}field.${name}`,
  label: name,
  ...more,
});
const viewWith = (fields: readonly Json[]) =>
  ({
    projections: {
      documents: { payload: { fields } },
      surface: {
        payload: {
          surfaces: [
            { surfaceRole: 'record', surfaceId: `${N}surface.${HIRE}_detail` },
          ],
        },
      },
      operation: { payload: { operations: [] } },
    },
  }) as unknown as RequestRuntimeView;
const outcome = (kind: string, outcomeId: string, voids?: string) => ({
  kind,
  outcomeId,
  voids: voids ?? null,
});
const signed = (lines: readonly Json[] | Error, fields: readonly Json[]) => {
  let asked = 0;
  return unsignedSentence(
    viewWith(fields),
    {
      signatures: () => {
        asked += 1;
        return lines instanceof Error
          ? Promise.reject(lines)
          : Promise.resolve({ roots: [], lines } as never);
      },
    },
    [],
    { entityId: entity(HIRE), recordId: 'r', companyId: 'c' },
  ).then((said) => ({ said, asked }));
};

test('a place that nobody signed is named: never asked for, declined, voided or still open', async () => {
  const one = [place('Customer')];
  const empty = '“Customer” is not signed. You can still confirm.';
  const line = (...outcomes: Json[]) => [
    { fieldId: `${N}field.Customer`, outcomes },
  ];
  assert.equal((await signed([], one)).said, empty);
  assert.equal((await signed(line(), one)).said, empty);
  assert.equal((await signed(line(outcome('declined', 'a')), one)).said, empty);
  assert.equal(
    (
      await signed(
        line(outcome('signed', 'a'), outcome('voided', 'b', 'a')),
        one,
      )
    ).said,
    empty,
  );
  assert.equal((await signed(line(outcome('signed', 'a')), one)).said, null);
  assert.equal(
    (
      await signed(
        line(
          outcome('signed', 'a'),
          outcome('voided', 'b', 'a'),
          outcome('signed', 'c'),
        ),
        one,
      )
    ).said,
    null,
  );
  assert.equal(
    (await signed([], [place('A'), place('B')])).said,
    '“A” and “B” are not signed. You can still confirm.',
  );
});

test('a paper this person may not open is never said to be unsigned', async () => {
  const kept = (fields: readonly Json[]) =>
    unsignedSentence(
      viewWith(fields),
      {
        signatures: () =>
          Promise.resolve({
            roots: [],
            lines: [],
            keptBack: [`${N}field.A`],
          }),
      },
      [],
      { entityId: entity(HIRE), recordId: 'r', companyId: 'c' },
    );
  const words =
    'There is a paper here that you may not open, so this page does not say whether it is signed.';
  assert.equal(await kept([place('A')]), `${words} You can still confirm.`);
  assert.equal(
    await kept([place('A'), place('B')]),
    `“B” is not signed. ${words} You can still confirm.`,
  );
});

test('nothing is said, and nothing is read, of a type without a place; nor to a person who may not see signatures', async () => {
  const other = await signed(
    [],
    [place('X', { entityId: entity('custom_other') })],
  );
  assert.deepEqual(other, { said: null, asked: 0 });
  const retired = await signed([], [place('X', { lifecycle: 'retired' })]);
  assert.deepEqual(retired, { said: null, asked: 0 });
  const refused = await signed(new DocumentRequestError(403, 'no'), [
    place('X'),
  ]);
  assert.equal(refused.said, null);
  await assert.rejects(signed(new Error('down'), [place('X')]), /down/u);
});

test('a step of another record that hands over says it of that record', () => {
  const said = (unsigned?: string) =>
    linkedStepLine(
      { outcome: 'handOver', operation: 'start', viewerName: 'Ana' } as never,
      {
        step: 'hand over pump',
        target: 'Hire',
        targetName: 'H-1',
        unitName: 'P-1',
        unitRole: 'pump',
        source: 'delivery',
        move: 'delivered',
        ...(unsigned ? { unsigned } : {}),
      } as never,
    );
  assert.doesNotMatch(said(), /signed/u);
  assert.match(
    said('“Customer” is not signed. You can still confirm.'),
    /when you confirm\. On .*H-1.*, “Customer” is not signed\. You can still confirm\.$/u,
  );
});

test('a kind this person may not read is not named, only that it is another one', async () => {
  const words = (
    names: Readonly<Record<string, string>>,
    other: string | null,
  ) =>
    exchangeAsksWords(
      viewWith([]),
      {
        previewExchangeAsks: () =>
          Promise.resolve({
            otherKind: { entityId: 'size', first: 'small', other },
          }),
      },
      'x',
      'r',
      { id: 'b', revision: 1, resourceId: 'p1' },
      'c',
      'p2',
      {
        first: 'P-1',
        other: 'P-2',
        typeLabel: () => 'Size',
        nameOf: (_type, id) => Promise.resolve(names[id] ?? null),
      },
    ) as Promise<{ refusal: string }>;
  assert.equal(
    (await words({ small: 'Small', large: 'Large' }, 'large')).refusal,
    'P-2 is “Large” and P-1 is “Small”. Only one with the same Size can take its place. Choose another one.',
  );
  assert.equal(
    (await words({}, 'large')).refusal,
    'P-2 has another Size and P-1 has another Size. Only one with the same Size can take its place. Choose another one.',
  );
  assert.match(
    (await words({ small: 'Small' }, null)).refusal,
    /^P-2 has no Size and P-1 is “Small”/u,
  );
});

test('the form of Customize shows each choice off, and drafts exactly what is chosen', async () => {
  const app = composeSteps(PLAIN_STEPS).authored as Json;
  const drafted: unknown[] = [];
  const service = {
    history: () => Promise.resolve([]),
    list: () => Promise.resolve([]),
    release: () => Promise.resolve(app),
    status: () =>
      Promise.resolve({
        rollbackAvailable: false,
        activeChain: [],
        activeFence: 1,
        upgrades: [],
        upgradeRefusal: null,
        activeReleaseId: 'r',
        patches: [],
      }),
    targets: () => Promise.resolve(customizationTargets(normalized(app))),
    draft: (patch: unknown) => {
      drafted.push(patch);
      return Promise.resolve({ status: 'refused', code: 'X', message: 'stop' });
    },
  } as unknown as CustomizeScreenService;
  const page = (form: Record<string, string> | null) =>
    renderCustomizeScreen(service, 'http://local/?customize', form);
  const html = JSON.stringify(await page(null));
  assert.match(html, /name=\\"exchangeSame\\"/u);
  assert.match(html, /name=\\"exchangeReason\\" value=\\"yes\\">/u);
  const chosen = new RegExp(`value=\\\\"(\\d+) ${entity(SWAP)}\\\\"`, 'u').exec(
    html,
  );
  assert.ok(chosen, 'the Swap is offered');
  const part = (name: string) => `exchange_${chosen[1]!}_${name}`;
  await page({
    action: 'draft',
    kind: 'addBookingSlotTasks',
    slotId: SLOT,
    exchangeAction: 'allowExchange',
    exchangeSame: ASKS.sameLink,
    exchangeReason: 'yes',
    exchangeRecord: `${chosen[1]!} ${entity(SWAP)}`,
    [part('link')]: writeDown.link,
    [part('back')]: writeDown.cameBack,
    [part('out')]: writeDown.wentOut,
    [part('day')]: writeDown.day,
    [part('reason')]: writeDown.reason,
    [part('undo')]: writeDown.undo,
    [part(`copy_${writeDown.copies[0]!.to}`)]: writeDown.copies[0]!.from,
    // Of a type that is not chosen: it counts for nothing.
    exchange_99_day: writeDown.day,
  });
  assert.deepEqual(
    drafted[0],
    draftSlotExchange(targetsOf(app), {
      action: 'allowExchange',
      slotId: SLOT,
      ...ASKS,
    }),
  );
  await page({
    action: 'draft',
    kind: 'addBookingSlotTasks',
    slotId: SLOT,
    exchangeAction: 'allowExchange',
  });
  assert.ok(!JSON.stringify(drafted[1]).includes('"asks"'));
});
