/**
 * SMALL-GAPS-275 in Customize: what a second number at an action, two links
 * that agree, a linked record that is still active and the stages that are
 * ready to bill refuse, in which words, what the approver and the assistant
 * read, and what the page "Ready to bill" says when it cannot tell all.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  NO_PRICES,
  renderReadyLines,
} from '../../apps/web/src/surface-runtime.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
  renderReleaseDiff,
  type DiffDefinition,
} from '../../packages/customization/src/index.js';
import { normalizeApplicationPackage as normalize } from '../../packages/canonical-model/src/index.js';
import { agreeKey } from '../../packages/canonical-model/src/linked-record-facts.js';
import {
  lookForOpen,
  READY_LOOK,
  READY_PAGE,
} from '../../packages/postgres-provider/src/unbilled-lines-read.js';
import { presentationOperands } from '../../packages/canonical-model/src/surface-presentation.js';
import {
  DRAFTER_RECORD_FACTS,
  draftedRecordFact,
  recordFactOffers,
} from '../../packages/customization/src/record-fact-draft.js';
import {
  draftReadyStages,
  readyButtons,
} from '../../packages/customization/src/ready-to-bill-draft.js';
import {
  CONTRACT_THEIRS,
  guard,
  HIRE as RENTALS,
  JOB as WORKSHOP_JOB,
  MACHINE,
  pair,
  STILL_THERE,
  THEIRS,
  WORKSHOP,
} from '../helpers/links-agree-fixture.js';
import {
  APPROVAL_NUMBER,
  CONTRACT_NUMBER,
  HIRE,
  moveId,
  QUOTE_NUMBER,
  TYPES,
} from '../helpers/move-number-fixture.js';
import { entity, field, N, relation } from '../helpers/proof-names.js';
import {
  AHEAD_FIELD,
  aheadBy,
  HOURS,
  ORDER,
  readyWhen,
  SECTION,
  TRADES,
} from '../helpers/ready-lines-fixture.js';
import {
  composeSteps,
  type Step,
  type ThreeInOne,
} from '../helpers/three-in-one-setup.js';

const ways = (steps: readonly Step[]) => {
  let made: ThreeInOne | undefined;
  const now = () => (made ??= composeSteps(steps));
  /** What Customize says to one more change, or 'applied'. */
  const one = (patch: unknown) => {
    const parsed = parseCustomizationPatch(patch);
    if (parsed.status !== 'parsed') return JSON.stringify(parsed);
    const { base, changes } = now();
    const done = applyCustomizationPatches(
      base,
      [...changes.map((change) => change.patch), parsed.patch],
      undefined,
      true,
    );
    return done.status === 'applied'
      ? 'applied'
      : (done as { message: string }).message;
  };
  /** What the approver reads of the last steps. */
  const reads = (more: readonly Step[]) =>
    renderReleaseDiff({
      diff: { changes: [] } as never,
      from: normalize(now().authored) as unknown as DiffDefinition,
      to: normalize(
        composeSteps([...steps, ...more]).authored,
      ) as unknown as DiffDefinition,
      storage: [],
    }).text;
  return { now, one, reads };
};

test('a number at an action: what is refused, and in which words', () => {
  const w = ways([TYPES, QUOTE_NUMBER, CONTRACT_NUMBER]);
  const agree = moveId(w.now().authored, HIRE, 'Agree');
  const number = (more: object) => ({
    kind: 'declareNumbering',
    entity: entity(HIRE),
    ...more,
  });
  const at = (more: object) => {
    const only = ways([TYPES, QUOTE_NUMBER]);
    return only.one(
      number({
        label: 'Contract number',
        prefix: 'C',
        start: '1',
        onMoves: [agree],
        ...more,
      }),
    );
  };
  assert.equal(at({}), 'applied');
  // The assistant's list names the action by its operation: the same change.
  const onMovesOf = (onMoves: string[]) =>
    JSON.stringify(
      (
        composeSteps([
          TYPES,
          {
            name: 'by operation',
            draft: () =>
              number({ label: 'Number', prefix: 'C', start: '1', onMoves }),
          },
        ]).authored.fields as { numbering?: { onMoves?: string[] } }[]
      ).flatMap((one) => one.numbering?.onMoves ?? []),
    );
  assert.equal(
    onMovesOf([`${N}operation.${HIRE}_action_agree`]),
    onMovesOf([agree]),
  );
  assert.match(at({ prefix: 'Q' }), /starts with Q already.*other letters/u);
  assert.match(at({ earlier: 'inOrder' }), /given only by that action/u);
  assert.match(at({ name: 'yes' }), /cannot be called by it/u);
  assert.match(
    at({ onMoves: [moveId(w.now().authored, 'custom_jobs', 'Approve')] }),
    /Choose an action of Hires that only a person makes/u,
  );
  assert.match(
    at({ label: undefined, numberField: field(`${HIRE}_name`) }),
    /must be filled in on every Hires record/u,
  );
  // Two numbers: which one stops is asked, and one can stop alone.
  assert.match(
    w.one(number({ remove: 'yes' })),
    /two numbers: “Quote number” and “Contract number”\. Choose which one stops/u,
  );
  assert.equal(
    w.one(
      number({ remove: 'yes', numberField: field(`${HIRE}_contract_number`) }),
    ),
    'applied',
  );
  const text = ways([TYPES, QUOTE_NUMBER]).reads([CONTRACT_NUMBER]);
  assert.match(text, /Contract number/u);
  assert.match(text, /Agree/u);
  assert.match(
    ways([TYPES]).reads([APPROVAL_NUMBER]),
    /Approve.*Approve by phone/u,
  );
});

test('two links and a link that is still there: refused, read and drafted', () => {
  const w = ways([WORKSHOP, RENTALS]);
  const { authored } = w.now();
  const says = (requires: object, more: object = {}) =>
    w.one({ ...guard(WORKSHOP_JOB, 'Agree', requires), ...more });
  const agree = {
    kind: 'linksAgree',
    ...pair(WORKSHOP_JOB, MACHINE, 'machine'),
  };
  assert.equal(says(agree), 'applied');
  assert.match(
    says({ ...agree, own: relation(`${WORKSHOP_JOB}_estimate`) }),
    /do not lead to records of one type/u,
  );
  assert.match(
    says({ ...agree, saves: true }, { otherwise: 'warn' }),
    /A save is refused or it is not/u,
  );
  const there = {
    kind: 'linkedActive',
    link: relation(`${WORKSHOP_JOB}_customer`),
  };
  assert.equal(says(there), 'applied');
  assert.match(says({ ...there, link: 'x:relation.none' }), /has no link/u);
  assert.match(
    says({
      ...there,
      line: {
        lines: relation('party_role_party'),
        answers: [{ field: field('party_role_kind'), answer: 'Neighbour' }],
      },
    }),
    /has no answer "Neighbour"\. Its answers are: .*Customer/u,
  );
  const text = w.reads([THEIRS, CONTRACT_THEIRS, ...STILL_THERE]);
  assert.match(text, /Machine/u);
  assert.match(text, /every save|at each save|whenever/iu);
  assert.match(text, /archived/u);

  // The assistant chooses from what is listed, and drafts what the form does.
  const offers = recordFactOffers(authored, entity(WORKSHOP_JOB));
  const compare = offers.agreeing!.find(
    (one) =>
      one.through.relationId === agree.link && one.own.relationId === agree.own,
  )!;
  const chosen = { linksAgree: { compare: agreeKey(compare), saves: true } };
  assert.ok(
    DRAFTER_RECORD_FACTS.linksAgree.safeParse(chosen.linksAgree).success,
  );
  assert.deepEqual(draftedRecordFact(chosen, offers), {
    ...agree,
    saves: true,
  });
  assert.deepEqual(
    draftedRecordFact({ linkedActive: { link: there.link } }, offers),
    there,
  );
  for (const wrong of [
    { linksAgree: { compare: 'none' } },
    { linkedActive: { link: 'none' } },
    { ...chosen, linkedActive: { link: there.link } },
    { ...chosen, textGiven: 'any' },
  ])
    assert.throws(() => draftedRecordFact(wrong, offers), /Choose one listed/u);
});

test('ready to bill: the stages an owner names, and nothing guessed', () => {
  const w = ways(TRADES);
  const buttons = readyButtons(w.now().authored);
  assert.deepEqual(
    buttons.map(({ source, now }) => [source, now]),
    [ORDER, SECTION].map((type) => [entity(type), []]),
  );
  const [button] = buttons;
  assert.ok(button!.stages.some(({ label }) => label === 'Done'));
  assert.throws(
    () => draftReadyStages(buttons, { button: 'none', states: [] }),
    /Choose a listed button/u,
  );
  const elsewhere = {
    ...draftReadyStages(buttons, {
      button: button!.button,
      states: [button!.stages[0]!.id],
    }),
  } as { target: { states: string[] } };
  elsewhere.target.states = [`${N}state.${SECTION}_done`];
  assert.match(w.one(elsewhere), /Choose stages|listed|not one of/iu);
  const done = readyWhen(ORDER, 'Done', 'Closed');
  const text = w.reads([done]);
  assert.match(
    text,
    /The list of Orders gets a page “Ready to bill”: every Orders record that is “Done” or “Closed” and of which “Bill the work” has not billed everything/u,
  );
  const none = ways([...TRADES, done]).reads([readyWhen(ORDER)]);
  assert.match(none, /no longer has the page “Ready to bill”/u);
});

test('a colour rule reads a total the list shows', () => {
  const steps = [...TRADES, ...HOURS];
  const list = `${N}surface.${ORDER}_list`;
  const read = (authored: unknown) => {
    const def = normalize(authored) as unknown as Parameters<
      typeof presentationOperands
    >[0] & { surfaces: { surfaceId: string }[] };
    return presentationOperands(
      def,
      def.surfaces.find(({ surfaceId }) => surfaceId === list) as never,
    ).map(({ fieldId }) => fieldId);
  };
  const { authored } = composeSteps(steps);
  assert.ok(read(authored).includes(AHEAD_FIELD));
  // A total that is no column of the list is not offered.
  assert.ok(!read(authored).includes(field(`${ORDER}_hours_used`)));
  const { surfaces } = composeSteps([...steps, aheadBy('20')]).authored as {
    surfaces: { surfaceId: string; presentation?: unknown }[];
  };
  assert.match(
    JSON.stringify(surfaces.find((one) => one.surfaceId === list)),
    /Hours run ahead of the work/u,
  );
});

test('the page says what it cannot tell, and never a total of what it did not read', () => {
  const page = (read: object) =>
    renderReadyLines(
      'Orders <b>',
      [{ operationId: 'x', label: 'Bill', read: read as never }],
      undefined,
      {
        record: (id) => `/r/${id}`,
        at: (part, after) => `/p/${String(part)}/${after ?? 'first'}`,
        list: '/list',
        day: () => '1 Dec',
      },
    );
  const none = {
    status: 'read',
    rows: [],
    zone: 'UTC',
    unread: 0,
    later: false,
    next: null,
  };
  assert.ok(page({ status: 'withheld' }).includes(NO_PRICES));
  assert.match(page(none), /Nothing that is done is left to bill/u);
  assert.doesNotMatch(page(none), /earlier pages/u);
  assert.match(
    page({ ...none, later: true }),
    /Nothing further on is left to bill\. There may be some on earlier pages\./u,
  );
  const some = page({ ...none, unread: 1, later: true, next: 'x_1' });
  assert.match(some, /There may be some on earlier pages/u);
  assert.match(some, /Nothing this page looked at is known to be left/u);
  assert.match(
    some,
    /1 more is done, but what is left to bill cannot be told/u,
  );
  assert.match(
    some,
    /href="\/p\/0\/first"[^>]*>Look from the first one again/u,
  );
  assert.match(some, /href="\/p\/0\/x_1"[^>]*>Look at the next ones/u);
  assert.doesNotMatch(some, /<b>/u);
  const row = {
    record: { recordId: 'a', values: {} },
    customer: 'Birch',
    since: '',
    amount: 'CAD 8000.00 and USD 1234567.50',
  };
  assert.match(
    page({ ...none, rows: [row] }),
    /CAD 8,000\.00 and USD 1,234,567\.50/u,
  );
});

test('a look goes on past what is billed, to a stated end, and the next one starts there', async () => {
  const id = (n: number) =>
    `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const done = Array.from({ length: 1003 }, (_, n) => ({
    recordId: id(n),
    // Two came there at the same instant; the last ones have no history.
    since:
      n > 1000
        ? null
        : `2026-12-01T00:00:00.${String(n >> 1).padStart(6, '0')}Z`,
  }));
  let worked = 0;
  const look = (after: string | null, open: (n: number) => boolean) => {
    worked = 0;
    return lookForOpen(done, after, ({ recordId }) => {
      worked += 1;
      const n = Number(recordId.slice(-12));
      return Promise.resolve(open(n) ? n : null);
    });
  };
  // 1,000 are billed and three are new.
  const fresh = (n: number) => n >= 1000;
  let after: string | null = null;
  const seen: number[] = [];
  for (let page = 1; page <= 6; page += 1) {
    const { rows, next } = await look(after, fresh);
    seen.push(...rows);
    assert.equal(worked, page < 6 ? READY_LOOK : 3);
    assert.equal(next === null, page === 6);
    after = next;
  }
  assert.deepEqual(seen, [1000, 1001, 1002]);
  // A full page ends at its last row, and none is told twice or left out.
  const first = await look(null, (n) => n % 3 === 0);
  assert.equal(first.rows.length, READY_PAGE);
  assert.equal(worked, 73);
  const second = await look(first.next, (n) => n % 3 === 0);
  assert.equal(second.rows[0], 75);
});
