// BANK-MATCH-1: which open amounts make up one amount, and when that is sure.
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { describe, it } from 'node:test';

import {
  findParts,
  type FindOptions,
  type OpenAmount,
} from '../../packages/canonical-model/src/find-parts.js';

const DAY = '2026-04-15';
const open = (
  id: string,
  amount: number,
  more: Partial<OpenAmount> = {},
): OpenAmount => ({
  id,
  amount,
  day: DAY,
  days: { before: 5, after: 5 },
  party: id,
  ...more,
});
const find = (
  amount: number,
  text: string,
  rows: readonly OpenAmount[],
  options?: FindOptions,
) => findParts({ amount, day: DAY, text }, rows, options);
const ids = (found: ReturnType<typeof findParts>, at = 0) =>
  found.answers[at]?.parts.map(({ id }) => id).sort();

describe('findParts', () => {
  it('finds 1,043.00 in 500.00, 300.00 and 243.00 of one party', () => {
    const rows = [
      open('a', 50000, { party: 'p', names: ['Alder Works'] }),
      open('b', 30000, { party: 'p', names: ['Alder Works'] }),
      open('c', 24300, { party: 'p', names: ['Alder Works'] }),
      open('d', 11100, { party: 'p', names: ['Alder Works'] }),
      open('e', 99900),
    ];
    const named = find(104300, 'PAYMENT ALDER WORKS', rows);
    assert.deepEqual(ids(named), ['a', 'b', 'c']);
    assert.equal(named.sure, 'exact');
    const plain = find(104300, 'PAYMENT', rows);
    assert.deepEqual(ids(plain), ['a', 'b', 'c']);
    assert.deepEqual(plain.unsure, { why: 'notNamed' });
  });

  it('tells an allowed difference apart, and finds none beyond it', () => {
    const rows = [open('a', 50000, { numbers: ['INV-1042'] })];
    const found = find(49750, 'Deposit INV-1042', rows, {
      allowedDifference: 250,
    });
    assert.equal(found.sure, 'exactWithDifference');
    assert.equal(found.answers[0]?.difference, -250);
    for (const allowedDifference of [0, 249])
      assert.deepEqual(
        find(49750, 'Deposit INV-1042', rows, {
          allowedDifference,
        }).answers.filter(({ how }) => how === 'whole'),
        [],
      );
  });

  it('keeps the sign of money out, of its parts and of its difference', () => {
    const found = find(
      -50250,
      'BIRCH LTD',
      [open('in', 50000), open('out', -50000, { names: ['Birch Ltd'] })],
      { allowedDifference: 250 },
    );
    assert.deepEqual(ids(found), ['out']);
    assert.equal(found.answers[0]?.parts[0]?.amount, -50000);
    assert.equal(found.answers[0]?.difference, -250);
  });

  it('asks where two amounts are equal, whatever the text names', () => {
    for (const text of ['PAYMENT', 'ALDER WORKS', 'INV 1042']) {
      const found = find(85000, text, [
        open('a', 85000, { names: ['Alder Works'], numbers: ['INV 1042'] }),
        open('b', 85000, { names: ['Birch Ltd'] }),
      ]);
      assert.equal(found.sure, 'ask');
      assert.deepEqual(found.unsure, { why: 'several', answers: 2 });
    }
  });

  it('asks where a second set of the same party has the amount', () => {
    const own = { party: 'p', names: ['Alder Works'] };
    const found = find(30000, 'ALDER WORKS', [
      open('a', 10000, own),
      open('b', 20000, own),
      open('c', 20000, own),
    ]);
    assert.deepEqual(found.unsure, { why: 'several', answers: 2 });
  });

  it('asks where the text names the number of another open amount, whatever its amount, day or way', () => {
    const own = { party: 'p', names: ['Alder Works'] };
    const fits = open('fits', 85000, { ...own, numbers: ['INV-1010'] });
    const why = (more: OpenAmount, text = 'ALDER WORKS INV-1001') =>
      find(85000, text, [fits, more]);
    const other = { ...own, numbers: ['INV-1001'] };
    for (const more of [
      open('other', 120000, other),
      open('other', 50000, other),
      open('other', 85000, { ...other, day: '2026-01-02' }),
      open('other', -20000, other),
      // A rule of the company does not get past it, on either of the two.
      open('other', 120000, { ...other, ruled: true }),
    ]) {
      const found = why(more);
      assert.equal(found.sure, 'ask');
      assert.deepEqual(found.unsure, {
        why: 'namesAnother',
        number: 'INV-1001',
      });
    }
    assert.deepEqual(
      find(85000, 'ALDER WORKS INV-1001', [
        { ...fits, ruled: true },
        open('other', 120000, other),
      ]).unsure,
      { why: 'namesAnother', number: 'INV-1001' },
    );
    // Its own number, or that of neither, leaves it as it was.
    const more = open('other', 120000, other);
    assert.equal(why(more, 'ALDER WORKS INV-1010').sure, 'exact');
    assert.equal(why(more, 'ALDER WORKS').sure, 'exact');
  });

  it('asks where the text says that other number the way people write it: the word for it, no letters, no zeros', () => {
    const own = { party: 'p', names: ['Alder Works'] };
    const why = (
      text: string,
      number = 'INV-1001',
      answers = 'INV-1010',
      amount = 85000,
    ) =>
      find(amount, text, [
        open('fits', amount, { ...own, numbers: [answers] }),
        open('other', amount + 35000, { ...own, numbers: [number] }),
      ]).unsure;
    for (const [text, number] of [
      ['ALDER WORKS INVOICE 1001', 'INV-1001'],
      ['ALDER WORKS INV NO 1001', 'INV-1001'],
      ['ALDER WORKS 1001', 'INV-1001'],
      ['ALDER WORKS NO.1001', 'INV-1001'],
      ['ALDER WORKS INV001001', 'INV-1001'],
      ['ALDER WORKS INVOICE 1001', 'INV-001001'],
      ['ALDER WORKS INV 71', 'INV-000071'],
      ['ALDER WORKS INV71', 'INV-000071'],
      ['ALDER WORKS INV-0071', 'INV-000071'],
      ['ALDER WORKS INV 2026 41', 'INV-2026-0041'],
      ['ALDER WORKS INV 41', 'INV-2026-0041'],
      ['ALDER WORKS INVOICE 1001', 'INV-2026-1001'],
      // Both are said: what fits is not all of it.
      ['ALDER WORKS INVOICE 1010 1001', 'INV-1001'],
    ] as const)
      assert.deepEqual(
        why(text, number),
        { why: 'namesAnother', number },
        text,
      );
    // It proves nothing: only the name does.
    assert.deepEqual(
      find(85000, 'INVOICE 1010', [
        open('fits', 85000, { ...own, numbers: ['INV-1010'] }),
      ]).unsure,
      { why: 'notNamed' },
    );
    for (const [text, number] of [
      ['ALDER WORKS INVOICE 1010', 'INV-1001'],
      ['ALDER WORKS 71', 'INV-000071'],
      ['ALDER WORKS INVOICE 10010', 'INV-1001'],
      // A year is no number of a paper that has one of its own beside it.
      ['ALDER WORKS APRIL 2026', 'INV-2026-0041'],
    ] as const)
      assert.equal(why(text, number), null, text);
    // The amount itself says no number, however it is written.
    for (const text of ['ALDER WORKS 1200', 'ALDER WORKS 1,200.00 CAD'])
      assert.equal(why(text, 'INV-1200', 'INV-1010', 120000), null, text);
    assert.equal(why('ALDER WORKS 1,200.00', 'INV-200', 'B-7', 120000), null);
    // The same digits in the answer: the text says that one.
    assert.equal(why('ALDER WORKS 1010', 'CRN-1010'), null);
    assert.deepEqual(why('ALDER WORKS CRN 1010', 'CRN-001010'), {
      why: 'namesAnother',
      number: 'CRN-001010',
    });
  });

  it('asks where an equal amount of the same party, or a named one, lies outside the days', () => {
    const own = { party: 'p', names: ['Alder Works'] };
    const near = open('near', 85000, own);
    const old = { day: '2026-04-03' };
    const far = open('far', 85000, { ...own, ...old });
    const why = (
      rows: readonly OpenAmount[],
      text = 'ALDER WORKS',
      options?: FindOptions,
    ) => find(85000, text, rows, options).unsure;
    const outside = { why: 'outsideDays', apart: 12 };
    // The near one stays the best guess.
    assert.deepEqual(ids(find(85000, 'ALDER WORKS', [far, near])), ['near']);
    assert.deepEqual(why([far, near]), outside);
    // Within the difference, and as a set, also with one that is near.
    const most = { allowedDifference: 250 };
    const less = open('far', 84750, { ...own, ...old });
    assert.deepEqual(why([near, less], undefined, most), outside);
    assert.equal(why([near, less]), null);
    assert.deepEqual(
      why([
        near,
        open('one', 50000, { ...own, ...old }),
        open('two', 35000, own),
      ]),
      outside,
    );
    // A set comes near by chance: it counts to the cent only.
    const chance = [
      near,
      open('one', 50100, { ...own, ...old }),
      open('two', 35000, { ...own, ...old }),
    ];
    assert.equal(why(chance, undefined, most), null);
    // The near one is named by its number, the other is only of the party.
    const numbered = open('near', 85000, { ...own, numbers: ['INV-1010'] });
    assert.deepEqual(why([numbered, far], 'INV-1010'), outside);
    // Somebody else's: only where the text names them too.
    const birch = open('far', 85000, { names: ['Birch Ltd'], ...old });
    assert.deepEqual(why([near, birch], 'ALDER WORKS BIRCH LTD'), outside);
    assert.equal(why([near, birch]), null);
    assert.deepEqual(why([far]), { why: 'days', apart: 12, allowed: 5 });
  });

  it('asks where the name is only a piece of a longer known name in the text', () => {
    const pier = open('pier', 50000, { names: ['North Pier'] });
    const marina = open('marina', 70000, { names: ['North Pier Marina'] });
    const longer = {
      why: 'longerName',
      name: 'North Pier',
      longer: 'North Pier Marina',
    };
    const why = (text: string, options?: FindOptions, rows = [pier]) =>
      find(50000, text, rows, options);
    const found = why('NORTH PIER MARINA', undefined, [pier, marina]);
    assert.equal(found.sure, 'ask');
    assert.deepEqual(found.unsure, longer);
    // The longer one owes nothing, and is known all the same.
    const known = { knownNames: ['North Pier', 'NORTH-PIER Marina'] };
    assert.deepEqual(why('NORTH PIER MARINA', known).unsure, {
      ...longer,
      longer: 'NORTH-PIER Marina',
    });
    assert.equal(why('NORTH PIER 04', known).sure, 'exact');
    // The bank leaves a word of it out: the next word is enough, on either side.
    const ltd = { knownNames: ['North Pier Marina Ltd', 'Old North Pier Co'] };
    for (const [text, name] of [
      ['NORTH PIER MARINA', 'North Pier Marina Ltd'],
      ['OLD NORTH PIER 04', 'Old North Pier Co'],
    ] as const)
      assert.deepEqual(why(text, ltd).unsure, { ...longer, longer: name });
    for (const text of ['NORTH PIER', 'NORTH PIER 04', 'MARINA NORTH PIER'])
      assert.equal(why(text, ltd).sure, 'exact', text);
    assert.equal(
      why('NORTH PIER', { knownNames: ['North Pier Ltd'] }).sure,
      'exact',
    );
    // The longer one itself, and a name of the same party, are no doubt.
    assert.equal(
      find(70000, 'NORTH PIER MARINA', [pier, marina]).sure,
      'exact',
    );
    const both = open('pier', 50000, {
      names: ['North Pier', 'North Pier Marina'],
    });
    assert.equal(why('NORTH PIER MARINA', known, [both]).sure, 'exact');
    // Named by its number, the name proves nothing and spoils nothing.
    const numbered = open('pier', 50000, {
      names: ['North Pier'],
      numbers: ['INV-1042'],
    });
    assert.equal(
      why('NORTH PIER MARINA INV-1042', known, [numbered]).sure,
      'exact',
    );
  });

  it('asks where another open line could take the answer, or a part of it', () => {
    const own = { party: 'p', names: ['Alder Works'] };
    const rows = [open('a', 50000, own), open('b', 30000, own)];
    const sure = (amount: number, day = DAY) =>
      find(80000, 'ALDER WORKS', rows, { otherLines: [{ amount, day }] });
    for (const amount of [80000, 50000, 30000])
      assert.deepEqual(sure(amount).unsure, { why: 'otherLine' });
    for (const amount of [-80000, 20000])
      assert.equal(sure(amount).sure, 'exact');
    assert.equal(sure(80000, '2026-04-21').sure, 'exact');
  });

  it('counts the last allowed day, on both sides', () => {
    const at = (day: string) =>
      find(100, 'ALDER WORKS', [
        open('a', 100, {
          names: ['Alder Works'],
          day,
          days: { before: 3, after: 1 },
        }),
      ]).sure;
    assert.deepEqual(
      ['2026-04-11', '2026-04-12', '2026-04-16', '2026-04-17'].map(at),
      ['ask', 'exact', 'exact', 'ask'],
    );
  });

  it('takes a whole name and a whole number only as proof', () => {
    const sure = (text: string, more: Partial<OpenAmount>, amount = 7000) =>
      find(amount, text, [open('a', amount, more)]).sure;
    const name = { names: ['Érable & Fils'] };
    assert.equal(sure('VIR ERABLE FILS 04', name), 'exact');
    assert.equal(sure('VIR ERABLE', name), 'ask');
    assert.equal(sure('VIR ERABLE FILSON', name), 'ask');
    assert.equal(sure('X', { names: ['X'] }), 'ask');
    const number = { numbers: ['INV-1042'] };
    assert.equal(sure('REF INV1042', number), 'exact');
    assert.equal(sure('REF INV-10420', number), 'ask');
    assert.equal(sure('REF 1042', number), 'ask');
    assert.equal(sure('REF 12', { numbers: ['12'] }), 'ask');
    // The text says the amount, not the paper of that number.
    assert.equal(sure('TRANSFER 500', { numbers: ['500'] }, 50000), 'ask');
    assert.equal(sure('ANYTHING', { ruled: true }), 'exact');
  });

  it('is never exact where one part of several is not named', () => {
    const found = find(30000, 'ALDER WORKS', [
      open('a', 10000, { names: ['Alder Works'] }),
      open('b', 20000, { names: ['Birch Ltd'] }),
    ]);
    assert.deepEqual(ids(found), ['a', 'b']);
    assert.equal(found.answers[0]?.parties, 'several');
    assert.deepEqual(found.unsure, { why: 'notNamed' });
  });

  it('uses the papers the text names, also more than four of several parties', () => {
    const rows = [1, 2, 3, 4, 5, 6].map((n) =>
      open(`r${String(n)}`, n * 1000, { numbers: [`90${String(n)}1`] }),
    );
    const found = find(21000, '9011 9021 9031 9041 9051 9061', rows);
    assert.equal(found.answers[0]?.parts.length, 6);
    assert.deepEqual(found.unsure, { why: 'manyParts' });
  });

  it('proposes a piece of a larger amount, and asks', () => {
    const found = find(20000, 'ALDER WORKS PART 1', [
      open('a', 50000, { names: ['Alder Works'] }),
    ]);
    assert.deepEqual(found.answers[0]?.parts[0]?.amount, 20000);
    assert.deepEqual(found.unsure, { why: 'piece' });
  });

  it('asks where two answers lie within the allowed difference', () => {
    const own = { party: 'p', names: ['Alder Works'] };
    const why = (amount: number, rows: readonly OpenAmount[]) =>
      find(amount, 'ALDER WORKS', rows, { allowedDifference: 250 }).unsure;
    const several = { why: 'several', answers: 2 };
    assert.deepEqual(
      why(49750, [open('a', 50000, own), open('b', 49900, own)]),
      several,
    );
    // To the cent beside one with a difference.
    assert.deepEqual(
      why(50000, [open('a', 50000, own), open('b', 50100, own)]),
      several,
    );
    // One amount beside a set that is a little off.
    assert.deepEqual(
      why(50000, [
        open('a', 50000, own),
        open('b', 20000, own),
        open('c', 30100, own),
      ]),
      several,
    );
    assert.equal(
      why(50000, [open('a', 50000, own), open('b', 50251, own)]),
      null,
    );
  });

  it('holds another line to the allowed difference too', () => {
    const rows = [open('a', 50000, { names: ['Alder Works'] })];
    const sure = (amount: number) =>
      find(50000, 'ALDER WORKS', rows, {
        allowedDifference: 250,
        otherLines: [{ amount, day: DAY }],
      }).sure;
    assert.deepEqual([49750, 49749].map(sure), ['ask', 'exact']);
  });

  it('is not exact where not all was given', () => {
    const one = [open('a', 85000, { names: ['Alder Works'] })];
    assert.deepEqual(
      find(85000, 'ALDER WORKS', one, { notAllGiven: true }).unsure,
      { why: 'notAllGiven' },
    );
  });

  it('looks for other answers of up to four parts, and of no more', () => {
    const own = { party: 'p', names: ['Alder Works'] };
    const why = (sizes: readonly number[]) =>
      find(10000, 'ALDER WORKS', [
        open('a', 10000, own),
        ...sizes.map((size, n) => open(`m${String(n)}`, size, own)),
      ]).unsure;
    assert.deepEqual(why([1000, 2000, 3000, 4000]), {
      why: 'several',
      answers: 2,
    });
    assert.equal(why([1000, 1500, 2100, 2500, 2900]), null);
  });

  it('meets every set of up to four parts, as trying them all one by one does', () => {
    let seed = 11;
    const next = () => (seed = (seed * 48271) % 2147483647);
    const met = { one: 0, several: 0 };
    for (let round = 0; round < 200; round += 1) {
      const sizes = Array.from({ length: 9 }, () => 100 + (next() % 400));
      const total = 500 + (next() % 500);
      const within = round % 3 === 0 ? 0 : 2;
      let sets = 0;
      for (let mask = 1; mask < 512; mask += 1) {
        const taken = sizes.filter((_, n) => mask & (1 << n));
        const sum = taken.reduce((all, size) => all + size, 0);
        if (taken.length <= 4 && Math.abs(sum - total) <= within) sets += 1;
      }
      const { answers, unsure } = find(
        total,
        'ALDER WORKS',
        sizes.map((size, n) =>
          open(`m${String(n)}`, size, { party: 'p', names: ['Alder Works'] }),
        ),
        { allowedDifference: within },
      );
      // The best answer may be a larger set; then a person is asked anyway.
      if (sets === 0 || sets >= 20 || answers[0]!.parts.length > 4) continue;
      met[sets === 1 ? 'one' : 'several'] += 1;
      assert.deepEqual(
        unsure,
        sets === 1 ? null : { why: 'several', answers: sets },
      );
    }
    assert.ok(met.one > 10 && met.several > 10, JSON.stringify(met));
  });

  describe('the other side of own money', () => {
    const TO = 'TRANSFER TO SAVINGS';
    const savings = (more: Partial<OpenAmount> = {}) =>
      open('savings', -40000, {
        party: null,
        names: ['Savings'],
        mirror: { text: 'TRANSFER FROM CHEQUING', names: ['Chequing'] },
        ...more,
      });
    const why = (
      rows: readonly OpenAmount[],
      text = TO,
      options?: FindOptions,
    ) => find(-40000, text, rows, options);

    it('is exact only where each text names the other side', () => {
      assert.equal(why([savings()]).sure, 'exact');
      for (const [text, back] of [
        [TO, 'DEPOSIT'],
        ['PAYMENT', 'TRANSFER FROM CHEQUING'],
        ['PAYMENT', 'DEPOSIT'],
      ] as const)
        assert.deepEqual(
          why([savings({ mirror: { text: back, names: ['Chequing'] } })], text)
            .unsure,
          { why: 'notNamed' },
          text,
        );
    });

    it('is a rival of an entry or a paper of the same amount, named or not', () => {
      const bill = open('bill', -40000, { names: ['Birch Ltd'] });
      assert.equal(why([bill], 'BIRCH LTD').sure, 'exact');
      assert.deepEqual(why([bill, savings()], 'BIRCH LTD').unsure, {
        why: 'several',
        answers: 2,
      });
      const [second] = [savings({ names: ['Till'] })].map((one) => ({
        ...one,
        id: 'till',
      }));
      assert.deepEqual(why([savings(), second!]).unsure, {
        why: 'several',
        answers: 2,
      });
    });

    it('stands alone and to the cent: in no set, with no difference', () => {
      const most = { allowedDifference: 250 };
      const small = open('small', -100, { party: 'p' });
      assert.deepEqual(
        why([savings(), small], TO, most).answers.map(({ parts }) =>
          parts.map(({ id }) => id),
        ),
        [['savings']],
      );
      assert.deepEqual(why([savings({ amount: -40100 })], TO, most).unsure, {
        why: 'nothing',
      });
    });

    it('asks where the text names somebody, a longer account or another number, or it is far away', () => {
      assert.deepEqual(
        why([savings()], 'BIRCH LTD SAVINGS', { knownNames: ['Birch Ltd'] })
          .unsure,
        { why: 'namesSomebody', name: 'Birch Ltd' },
      );
      assert.deepEqual(
        why([savings()], 'TO SAVINGS RESERVE', {
          ownNames: ['Savings', 'Savings Reserve 2'],
        }).unsure,
        {
          why: 'longerName',
          name: 'Savings',
          longer: 'Savings Reserve 2',
        },
      );
      const other = open('other', -7000, { numbers: ['BILL-1001'] });
      assert.deepEqual(why([savings(), other], 'TO SAVINGS 1001').unsure, {
        why: 'namesAnother',
        number: 'BILL-1001',
      });
      const far = { ...savings({ day: '2026-04-03' }), id: 'far' };
      assert.deepEqual(why([savings(), far]).unsure, {
        why: 'outsideDays',
        apart: 12,
      });
      assert.deepEqual(why([far]).unsure, {
        why: 'days',
        apart: 12,
        allowed: 5,
      });
    });

    it('between two companies a person is always asked', () => {
      const { text, names } = savings().mirror!;
      assert.deepEqual(
        why([savings({ mirror: { text, names, asks: true } })]).unsure,
        { why: 'mirrorAsks' },
      );
    });
  });

  it('puts what was chosen before first, and still asks', () => {
    const found = find(85000, 'PAYMENT', [
      open('a', 85000),
      open('b', 85000, { before: 2 }),
    ]);
    assert.deepEqual(ids(found), ['b']);
    assert.equal(found.sure, 'ask');
  });

  it('says that nothing fits, and refuses what is no amount, no day or given twice', () => {
    assert.deepEqual(find(100, 'X', [open('a', 900)]).unsure, {
      why: 'nothing',
    });
    assert.throws(() => find(0, 'X', []), RangeError);
    assert.throws(() => find(1.5, 'X', []), RangeError);
    assert.throws(() => find(1, 'X', [open('a', 1), open('a', 1)]), RangeError);
    assert.throws(
      () => find(1, 'X', [open('a', 1, { day: '1 May' })]),
      RangeError,
    );
  });

  it('gives the same answer whatever the order of what is open', () => {
    const rows = Array.from({ length: 12 }, (_, n) =>
      open(`r${String(n)}`, 1000 + ((n * 700) % 2900), {
        party: `p${String(n % 3)}`,
      }),
    );
    const straight = find(5000, 'X', rows);
    assert.ok(straight.answers.length > 0);
    assert.deepEqual(
      find(5000, 'X', [...rows].reverse()).answers[0],
      straight.answers[0],
    );
  });

  it('answers over 200 open amounts in under a second, of one party and of many', () => {
    let seed = 7;
    const next = () => (seed = (seed * 48271) % 2147483647);
    for (const parties of [1, 20, 200]) {
      const rows = Array.from({ length: 200 }, (_, n) =>
        open(`r${String(n)}`, 1000 + (next() % 900000), {
          party: `p${String(n % parties)}`,
        }),
      );
      for (const amount of [104300, 7777777, 999]) {
        const began = performance.now();
        find(amount, 'PAYMENT', rows);
        const took = performance.now() - began;
        assert.ok(
          took < 1000,
          `${String(parties)}/${String(amount)}: ${String(took)} ms`,
        );
      }
    }
  });
});
