/**
 * EVERY-LINKED-1, without a database: the arithmetic of a line billed in
 * shares against a plain model, the words, and the button as Customize, the
 * assistant and the approver know it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  billedSoFar,
  nextShare,
  NOTHING_BILLED,
  percentText,
  percentUnits,
  shareCents,
  shareDescription,
  shareRefusal,
  SHARE_TEXT_LENGTH,
  typedPercent,
  type NextShare,
  type ShareBill,
} from '../../packages/canonical-model/src/bill-share.js';
import { DOCGEN_SHARE_SURFACE_READER } from '../../packages/canonical-model/src/document-generation.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  draftPatchFromRequest,
  DRAFT_CUSTOMIZATION_TOOL,
  lineBillingKey,
  renderReleaseDiff,
} from '../../packages/customization/src/index.js';
import {
  shareButton,
  sharesInCustomize,
  wholeButton,
} from '../helpers/billed-shares-fixture.js';

const up = (percent: string) => percentUnits(percent)!;
const line = (agreedMinor: bigint, upTo: string, depositMinor?: bigint) => ({
  agreedMinor,
  upTo: up(upTo),
  depositMinor: depositMinor ?? null,
});

test('percent and cents: what is typed, half a cent up, and how it reads', () => {
  assert.equal(up('40'), 400_000n);
  assert.equal(up('33.3333'), 333_333n);
  for (const wrong of ['', '-1', '1,5', '33.33333', 'x', '1e2'])
    assert.equal(percentUnits(wrong), null, wrong);
  assert.ok('problem' in typedPercent('0'));
  assert.equal(percentText(up('55.50')), '55.5');
  // 1.01 at 50 % is 0.505: 0.51.
  assert.equal(shareCents(101n, up('50')), 51n);
  assert.equal(shareCents(1_000_000n, up('40')), 400_000n);
});

test('an amount below what is billed never gives a negative step', () => {
  const billed = { percent: up('40'), minor: 400_000n, depositMinor: 0n };
  // Agreed 5,000.00 now, up to 60 %: 3,000.00 less 4,000.00.
  assert.deepEqual(nextShare(line(500_000n, '60'), billed), {
    kind: 'refused',
    why: 'overbilled',
  });
  // Exactly what is billed: a step of 0.00 bills nothing, and that is said.
  assert.deepEqual(nextShare(line(800_000n, '50'), billed), {
    kind: 'none',
    comesTo: up('50'),
  });
  assert.deepEqual(nextShare(line(1_000_000n, '40'), billed), { kind: 'none' });
  assert.match(
    shareRefusal('overbilled', billed, 'remove it from the draft bill'),
    /Correct the agreed amount, or remove it from the draft bill\.$/u,
  );
  // Raised to 20,000.00: the next step takes the difference too.
  const next = nextShare(line(2_000_000n, '40'), billed);
  assert.ok(next.kind === 'share');
  assert.deepEqual([next.percent, next.minor], [0n, 400_000n]);
  const bill: ShareBill = {
    number: 'FN-1',
    currency: 'CAD',
    percent: up('40'),
    agreedMinor: 1_000_000n,
    minor: 400_000n,
    depositMinor: 80_000n,
    creditedMinor: 100_000n,
    appliedMinor: 0n,
    creditsUsedMinor: 100_000n,
  };
  const told = (change: Partial<Parameters<typeof billedSoFar>[0]>) =>
    billedSoFar({
      currency: 'CAD',
      agreedMinor: 2_000_000n,
      depositMinor: null,
      bills: [bill],
      whole: [],
      ...change,
    }).join(' ');
  assert.match(
    told({}),
    /Billed so far 40 %, CAD 4,000\.00 of CAD 20,000\.00\. At most 60 % more, CAD 16,000\.00, is still to bill\. CAD 1,000\.00 of it was credited\. A credit gives no share back/u,
  );
  // CANCELLED-ASKS-1: a cancelled record asks for no more; what is billed stays.
  assert.match(
    told({ cancelled: true }),
    /Billed so far 40 %, CAD 4,000\.00 of CAD 20,000\.00\. This record is cancelled: no button bills the other CAD 16,000\.00\. Bill by hand what is still owed\. CAD 1,000\.00 of it was credited\./u,
  );
  // A credit is never told as deposit money, and what is not told is said.
  assert.match(
    told({}),
    /deposit to take off this bill CAD 800\.00; money really applied to it so far CAD 0\.00, and credits of CAD 1,000\.00, which are no deposit\./u,
  );
  assert.match(
    told({ bills: [{ ...bill, appliedMinor: undefined }] }),
    /the money applied to it is not shown to you/u,
  );
  // The record changed its currency: no sum of two currencies is told.
  assert.match(
    told({ currency: 'USD' }),
    /^FN-1 bills 40 %, CAD 4,000\.00\. This record is in USD now\. The rest of this line is billed in CAD only: set the currency back, or take those bills back first\.$/u,
  );
  assert.equal(
    told({ bills: [], whole: ['FN-2'] }),
    'Billed whole, on FN-2. Nothing is left to bill.',
  );
  for (const deposit of [-1n, 1_000_001n])
    assert.deepEqual(
      nextShare(line(1_000_000n, '10', deposit), NOTHING_BILLED),
      { kind: 'refused', why: 'depositInvalid' },
    );
});

test('any order of bills and voids: never above the agreed amount, exact at 100 %', () => {
  let seed = 20261223;
  const random = (below: number) => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return seed % below;
  };
  for (let history = 0; history < 4_000; history += 1) {
    const agreed = BigInt(1 + random(2_000_000));
    const deposit = BigInt(random(Number(agreed) + 1));
    let live: NextShare[] = [];
    const sum = (of: (share: NextShare) => bigint) =>
      live.reduce((all, share) => all + of(share), 0n);
    for (let turn = 0; turn < 8; turn += 1) {
      if (live.length && random(3) === 0) {
        live.splice(random(live.length), 1);
        continue;
      }
      const upTo = turn === 7 ? 1_000_000n : BigInt(1 + random(1_000_000));
      const billed = {
        percent: sum((s) => s.percent),
        minor: sum((s) => s.minor),
        depositMinor: sum((s) => s.deposit?.minor ?? 0n),
      };
      const next = nextShare(
        { agreedMinor: agreed, upTo, depositMinor: deposit },
        billed,
      );
      if (next.kind !== 'share') continue;
      assert.equal(next.from, billed.percent);
      live = [...live, next];
      assert.equal(
        sum((s) => s.minor),
        shareCents(agreed, upTo),
        'the bills are not that percent of the agreed amount',
      );
      assert.equal(
        sum((s) => s.deposit?.minor ?? 0n),
        shareCents(deposit, upTo),
      );
    }
    if (sum((s) => s.percent) === 1_000_000n)
      assert.equal(
        sum((s) => s.minor),
        agreed,
      );
    assert.ok(sum((s) => s.minor) <= agreed);
  }
});

test('the bill line keeps its figures whole and shortens a long name', () => {
  const share = nextShare(
    line(99_999_999_999_999n, '33.3333', 99_999_999_999_999n),
    NOTHING_BILLED,
  );
  assert.ok(share.kind === 'share');
  const said = shareDescription('N'.repeat(300), share, SHARE_TEXT_LENGTH);
  assert.ok(said.length <= SHARE_TEXT_LENGTH, String(said.length));
  assert.match(said, /33\.3333 % of 999,999,999,999\.99; deposit/u);
});

test('Customize lists it, the approver reads it, the binder refuses what it cannot keep', () => {
  const c = sharesInCustomize();
  assert.deepEqual(
    c.offers
      .filter((o) => o.share && o.amount.endsWith('_agreed'))
      .map((o) => o.description.slice(o.description.indexOf(' · in shares'))),
    [
      ' · in shares, up to a percent typed each time',
      ' · in shares, up to a percent typed each time, with Deposit as a deposit to take off in step',
    ],
  );
  const { target } = c.member;
  assert.ok(target.kind === 'bill' && target.lines.kind === 'relation');
  const text = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: c.definition(c.without) as never,
    to: c.definition(c.authored) as never,
    storage: [],
  }).text;
  for (const words of [
    'at each press a person types up to which percent of its “Agreed” is billed',
    'More than 100 % over all buttons and kinds of bill is refused.',
    'a credit note gives no share back',
    'nothing is taken off by itself: a person applies that much',
    'A “Phases” line on an issued invoice cannot be archived, or changed in what was billed, until that invoice is void.',
  ])
    assert.ok(text.includes(words), words);
  // One more button of these lines onto another kind of bill.
  const second = c.saving(shareButton());
  assert.ok(second.status === 'applied', JSON.stringify(second));
  assert.match(
    renderReleaseDiff({
      diff: { changes: [] } as never,
      from: c.definition(c.authored) as never,
      to: c.definition(second.authored as never) as never,
      storage: [],
    }).text,
    /both bill shares, and together never more than 100 % of a line\./u,
  );
  assert.match(
    JSON.stringify(c.saving(wholeButton())),
    /onto another type of invoice, and a line is billed once/u,
    'a line may be billed whole beside its shares',
  );
  assert.match(c.refusals.depositIsAmount, /Choose another amount of Phases/u);
  assert.match(c.refusals.noText, /Choose a text field of/u);
  // An older runtime refuses the release instead of billing the line whole.
  assert.equal(c.compiled.status, 'compiled');
  const bytes = JSON.stringify(c.compiled, (_key, value: unknown) =>
    value instanceof Uint8Array ? Buffer.from(value).toString() : value,
  ).replaceAll('\\"', '"');
  assert.ok(
    bytes.includes(`"minimumVersion":${String(DOCGEN_SHARE_SURFACE_READER)}`),
    'a runtime that knows no shares could serve this release',
  );
});

test('the assistant chooses the same billing rule by its key', async () => {
  const c = sharesInCustomize();
  const targets = customizationTargets(c.definition(c.without) as never);
  const offered = targets.shareBilling!.find(
    (t) => t.share?.deposit && t.amount.endsWith('_agreed'),
  )!;
  const answers = [
    {
      name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareDocumentGeneration'] },
    },
    {
      name: DRAFT_CUSTOMIZATION_TOOL,
      input: {
        kind: 'declareDocumentGeneration',
        label: 'Bill phases',
        billMapping: lineBillingKey(offered),
      },
    },
  ];
  const drafted = await draftPatchFromRequest(
    {
      modelId: 'bill-share-scripted',
      next() {
        const answer = answers.shift();
        return Promise.resolve({
          text: '',
          toolCalls: answer ? [{ id: 'c' + answer.name, ...answer }] : [],
        });
      },
    },
    'Bill our phases in steps and take the deposit off in step',
    targets,
  );
  assert.ok(
    'status' in drafted && drafted.status === 'parsed',
    JSON.stringify(drafted).slice(0, 600),
  );
  assert.deepEqual(drafted.patch, c.member);
});
