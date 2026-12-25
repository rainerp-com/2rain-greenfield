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
  paysBills,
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

test('a payment run stands only beside a payment type it can fill in whole', () => {
  const parts = (authored: Json) =>
    customization
      .changeKindOffers(
        monthlyBooksKind,
        customization.customizationTargets(normal(authored)),
      )
      .map((o) => {
        const { part, entityId } = o as MonthlyBooksOffer;
        return `${part} ${entityId}`;
      })
      .sort();
  const always = [
    'cashFlow northstar.app:entity.legal_entity',
    `repeatingJournal ${DRAFT}`,
  ];
  assert.deepEqual(parts(baseAuthored()), always);
  assert.deepEqual(parts(booksAuthored([supplierTypes()])), [
    always[0],
    `paymentRun ${PAYMENT_TYPE}`,
    always[1],
  ]);
  const asks = {
    kind: 'addField',
    entity: PAYMENT_TYPE,
    field: { label: 'Reason', type: 'text', required: true },
  };
  assert.deepEqual(parts(booksAuthored([supplierTypes(), asks])), always);
  const on = booksAuthored([supplierTypes(), paysBills(), showsCashFlow()]);
  const words = monthlyBooksSentences(booksAuthored([supplierTypes()]), on);
  assert.equal(words.length, 2);
  assert.match(words.join(' '), /all of them, or none/u);
  assert.match(words.join(' '), /No bank file is made and nothing is sent/u);
  assert.match(words.join(' '), /A move between own accounts counts nowhere/u);
});

test('it is closed where people sign in, by its kind and by its pages', () => {
  assert.ok(
    STAFF_KINDS_AFTER_OWN_REVIEW.includes('declareMonthlyBooks'),
    'the kind is open in the real sign-in',
  );
  const pilot = readFileSync('apps/api/src/pilot-composition-root.ts', 'utf8');
  for (const page of ['repeatingJournals', 'paymentRun', 'cashFlow'])
    assert.ok(!pilot.includes(page), `${page} is composed for the sign-in`);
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
