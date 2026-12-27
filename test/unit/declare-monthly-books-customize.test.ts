/**
 * BOOKS-MONTH-1: a part of the monthly books, as Customize, the assistant and
 * the approver see it; a company that did not ask for it keeps every byte.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  MONTHLY_BOOKS_OPERATION_READER,
  monthlyBooksProblem,
} from '../../packages/canonical-model/src/monthly-books.js';
import { bindTickActions } from '../../packages/canonical-model/src/tick-actions.js';
import { withoutEngine } from '../../packages/postgres-provider/src/step-engines.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  monthlyBooksKind,
  monthlyBooksSentences,
  type MonthlyBooksOffer,
} from '../../packages/customization/src/change-kinds/declare-monthly-books.js';
import { STAFF_KINDS_AFTER_OWN_REVIEW } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import {
  baseAuthored,
  booksAuthored,
  booksChain,
  DRAFT,
  PAYMENT_TYPE,
  repeats,
  showsCashFlow,
  supplierTypes,
  type Json,
} from '../helpers/monthly-books-designs.js';

type Request = Parameters<customization.DraftingModel['next']>[0];
const normal = (source: Json) =>
  normalizeApplicationPackage(structuredClone(source) as never) as never;

test('a part is added and taken off again, and leaves no trace', () => {
  const before = baseAuthored();
  const on = booksAuthored([repeats()]);
  assert.deepEqual(on.monthlyBooks, [
    { part: 'repeatingJournal', entityId: DRAFT },
  ]);
  const rest = { ...on };
  delete rest.monthlyBooks;
  assert.deepEqual(rest, booksAuthored([repeats(), repeats(false)]));
  assert.deepEqual(rest.permissions, before.permissions);
  assert.deepEqual(rest.operations, before.operations);
  assert.ok(
    !postingOperationReaderFloors(normal(before)).includes(
      MONTHLY_BOOKS_OPERATION_READER,
    ),
  );
  assert.equal(
    Math.max(...postingOperationReaderFloors(normal(on))),
    MONTHLY_BOOKS_OPERATION_READER,
  );
});

test('what changes nothing, and a record type that cannot carry it, are refused in words', () => {
  const refused = (...chain: Json[]) => {
    const outcome = booksChain(chain);
    assert.equal(outcome.status, 'refused');
    return outcome as { code: string; message: string };
  };
  assert.match(refused(repeats(), repeats()).message, /has this part already/u);
  assert.match(refused(repeats(false)).message, /does not have this part/u);
  const item = 'northstar.app:entity.item';
  const { code, message } = refused({ ...repeats(), entity: item });
  assert.equal(code, 'CUSTOMIZE_MONTHLY_BOOKS_INVALID');
  assert.match(message, /cannot stand beside that record type/u);
  // The compiler asks the same question of a design written by hand.
  const forged = {
    ...baseAuthored(),
    monthlyBooks: [{ part: 'repeatingJournal', entityId: item }],
  };
  assert.equal(monthlyBooksProblem(forged)?.entityId, item);
});

test('the approver reads what comes, that nothing posts by itself, and what stays', () => {
  const [from, to] = [baseAuthored(), booksAuthored([repeats()])];
  const [sentence, ...more] = monthlyBooksSentences(from, to);
  assert.equal(more.length, 0);
  assert.match(sentence!, /“Journal draft” gets “Repeat this journal”/u);
  assert.match(sentence!, /Nothing is posted by itself/u);
  assert.match(sentence!, /no permission is added/u);
  assert.match(monthlyBooksSentences(to, from)[0]!, /no longer repeats/u);
  assert.deepEqual(monthlyBooksSentences(to, to), []);
});

test('the parts that are offered, and what the approver reads of a cash flow statement', () => {
  const parts = customization
    .changeKindOffers(
      monthlyBooksKind,
      customization.customizationTargets(
        normal(booksAuthored([supplierTypes()])),
      ),
    )
    .map((o) => {
      const { part, entityId } = o as MonthlyBooksOffer;
      return `${part} ${entityId}`;
    })
    .sort();
  assert.deepEqual(parts, [
    'cashFlow northstar.app:entity.legal_entity',
    `repeatingJournal ${DRAFT}`,
  ]);
  const words = monthlyBooksSentences(
    booksAuthored([supplierTypes()]),
    booksAuthored([supplierTypes(), showsCashFlow()]),
  );
  assert.equal(words.length, 1);
  assert.match(words[0]!, /A move between own accounts counts nowhere/u);
});

test('TICK-ACT-1: a payment run published before is replayed byte for byte, does nothing and is only taken off', () => {
  const run = (show: boolean): Json => ({
    kind: 'declareMonthlyBooks',
    part: 'paymentRun',
    entity: PAYMENT_TYPE,
    show,
  });
  const plain = booksAuthored([supplierTypes()]);
  const on = booksAuthored([supplierTypes(), run(true)]);
  // The design as it was stored before, and nothing of today's catalogue in it.
  assert.deepEqual(on, {
    ...plain,
    monthlyBooks: [{ part: 'paymentRun', entityId: PAYMENT_TYPE }],
  });
  assert.deepEqual(
    booksAuthored([supplierTypes(), run(true), run(false)]),
    plain,
  );
  assert.deepEqual(bindTickActions(normal(on)), []);
  const offered = (authored: Json) =>
    customization
      .changeKindOffers(
        monthlyBooksKind,
        customization.customizationTargets(normal(authored)),
      )
      .some((one) => (one as MonthlyBooksOffer).part === 'paymentRun');
  assert.equal(offered(plain), false);
  assert.equal(offered(on), true);
});

test('it is closed where people sign in, by its kind and by its pages', () => {
  assert.ok(
    STAFF_KINDS_AFTER_OWN_REVIEW.includes('declareMonthlyBooks'),
    'the kind is open in the real sign-in',
  );
  const pilot = readFileSync('apps/api/src/pilot-composition-root.ts', 'utf8');
  for (const page of ['repeatingJournals', 'cashFlow'])
    assert.ok(!pilot.includes(page), `${page} is composed for the sign-in`);
  // TICK-ACT-1: ticked rows are there, the engine that pays is not.
  assert.match(
    pilot,
    /tickRun: tickRun\(\s*pool,\s*operationGateway,\s*operationMediation,\s*withoutEngine\(engines, 'settle'\),\s*\)/u,
    'paying several bills is composed for the sign-in',
  );
  assert.equal(pilot.match(/tickRun\(/gu)?.length, 1);
  const engines = { of: (kind: string) => ({ kind }) as never };
  assert.equal(withoutEngine(engines, 'settle').of('settle'), null);
  assert.ok(withoutEngine(engines, 'settle').of('prepareDue'));
});

test('the form and the assistant propose the same change', async () => {
  const targets = customization.customizationTargets(normal(baseAuthored()));
  const offers = customization.changeKindOffers(
    monthlyBooksKind,
    targets,
  ) as readonly MonthlyBooksOffer[];
  const offer = offers.find((o) => o.part === 'repeatingJournal');
  assert.ok(offer, 'the builder offers the journal draft');
  const input = customization.changeKindFormInput(monthlyBooksKind, offer, {});
  assert.deepEqual(input, repeats());
  const shown = customization.changeKindOffers(
    monthlyBooksKind,
    customization.customizationTargets(normal(booksAuthored([repeats()]))),
  ) as readonly MonthlyBooksOffer[];
  assert.deepEqual(
    customization.changeKindFormInput(
      monthlyBooksKind,
      shown.find((o) => o.part === 'repeatingJournal'),
      {},
    ),
    repeats(false),
  );
  const [built] = customization.changeKindMembers(
    monthlyBooksKind,
    input,
    targets,
  );
  const seen: Request[] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareMonthlyBooks'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'declare-monthly-books',
      next(request) {
        seen.push(request);
        const answer = answers[seen.length - 1];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer
            ? [{ id: `c${String(seen.length)}`, ...answer }]
            : [],
        });
      },
    },
    'Our rent is the same every month',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});
