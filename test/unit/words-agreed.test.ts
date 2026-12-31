/**
 * OUTSIDE-1-A4 without a database: words an action asks a person to agree to,
 * on record types a company made. What a design keeps of them, what a new text
 * does, whose press can agree, what is kept, what the page shows, and that it is
 * closed in the program, alone and inside a set.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  recordFactForms,
  recordFactSubmission,
} from '../../apps/web/src/record-fact-forms.js';
import { wordsQuestion } from '../../apps/web/src/surface-runtime.js';
import {
  wordsStillToRead,
  wordsTicked,
} from '../../apps/web/src/words-agreed-page.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  compiledMoveConditions,
  declaresWordsAgreed,
  WORDS_AGREED_OPERATION_READER,
  type MoveConditionDefinition,
} from '../../packages/canonical-model/src/move-condition.js';
import {
  agreedEntry,
  agreedWordsSaid,
  wordsElsewhere,
  WORDS_READ,
  wordsReadOf,
} from '../../packages/canonical-model/src/words-agreed.js';
import { moveConditionLines } from '../../packages/customization/src/guard-move.js';
import {
  applyCustomizationPatches,
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  parseCustomizationPatch,
  type CustomizationTargets,
} from '../../packages/customization/src/index.js';
import { consentDigest } from '../../packages/postgres-provider/src/signature-receipt.js';
import {
  everyKindOpened,
  partWaits,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import {
  agreedNow,
  wordsAgreedFact,
  wordsOfPress,
} from '../../packages/postgres-provider/src/words-agreed.js';
import {
  asks,
  field,
  NS,
  QUILLON,
  TOTAL_ABOVE,
  ZIBBET,
  ZIBBET_DESIGN,
} from '../helpers/asked-when-design.js';

type Row = Record<string, unknown>;
const TERMS = 'You bring the Zibbet back clean, dry and on the day agreed.';
const LATER = 'You bring the Zibbet back clean, dry and before noon.';
const words = (text = TERMS, title = 'Terms') => ({
  kind: 'wordsAgreed',
  title,
  text,
});
const parsed = (patch: unknown) => {
  const read = parseCustomizationPatch(patch);
  assert.ok(read.status === 'parsed', JSON.stringify(read));
  return read.patch;
};
const applied = (base: Row, patches: readonly unknown[]) =>
  applyCustomizationPatches(base, patches.map(parsed));
const made = applied(
  JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')) as Row,
  ZIBBET_DESIGN,
);
assert.ok(made.status === 'applied', JSON.stringify(made));
const BASE = made.authored as Row;
const authored = (...patches: readonly unknown[]): Row => {
  const next = applied(BASE, patches);
  assert.ok(next.status === 'applied', JSON.stringify(next));
  return next.authored as Row;
};
const refused = (...patches: readonly unknown[]): string => {
  const next = applied(BASE, patches);
  assert.ok(next.status !== 'applied', 'it was not refused');
  return JSON.stringify(next);
};
const normalized = (design: Row) =>
  normalizeApplicationPackage(
    design as Parameters<typeof normalizeApplicationPackage>[0],
  );
const machineOf = (design: Row, entity = ZIBBET) =>
  (design.stateMachines as Row[]).find(
    (one) => (one.entity as { targetId: string }).targetId === entity,
  )!;
const conditionsOf = (design: Row, label = 'Send', entity = ZIBBET) =>
  ((machineOf(design, entity).transitions as Row[]).find(
    (one) => one.label === label,
  )!.conditions ?? []) as MoveConditionDefinition[];
const consentOf = (one: MoveConditionDefinition | undefined) => {
  assert.ok(one?.kind === 'wordsAgreed');
  return one.consent;
};
const lines = (from: Row, to: Row) =>
  moveConditionLines(normalized(from) as never, normalized(to) as never);

test('a design keeps the very words as a signature slot does, on any type, and asks for a reader that knows them', () => {
  const design = authored(asks(words()), {
    ...asks(words(TERMS, 'House rules')),
    entity: QUILLON,
    action: 'Open it',
  });
  assert.deepEqual(consentOf(conditionsOf(design)[0]), {
    consentId: `${NS}:consent.custom_zibbet_send`,
    revision: 1,
    locale: 'en-CA',
    title: 'Terms',
    text: TERMS,
  });
  assert.equal(
    consentOf(conditionsOf(design, 'Open it', QUILLON)[0]).title,
    'House rules',
  );
  // This one action alone, and never a warning.
  assert.deepEqual(conditionsOf(design, 'Finish'), []);
  assert.ok(declaresWordsAgreed(normalized(design)));
  assert.ok(!declaresWordsAgreed(normalized(BASE)));
  for (const [one, asked] of [
    [design, true],
    [BASE, false],
  ] as const)
    assert.equal(
      postingOperationReaderFloors(normalized(one) as never).includes(
        WORDS_AGREED_OPERATION_READER,
      ),
      asked,
      'an older runtime would let Send go without a yes',
    );
  const machine = machineOf(normalized(design) as unknown as Row);
  const [compiled] = compiledMoveConditions(
    normalized(design),
    machine as never,
    { conditions: conditionsOf(design) },
  )!;
  assert.deepEqual(compiled, conditionsOf(design)[0]);
});

test('a new text takes the place of the older one, is another thing to agree to, and the approver reads both', () => {
  const first = authored(asks(words()));
  const second = authored(asks(words()), asks(words(LATER)));
  assert.equal(conditionsOf(second).length, 1);
  const [was, now] = [first, second].map((one) =>
    consentOf(conditionsOf(one)[0]),
  );
  assert.deepEqual([was!.revision, now!.revision], [1, 2]);
  assert.notEqual(consentDigest(was!), consentDigest(now!));
  // The first text again is a third version: it is asked anew as well.
  const third = authored(asks(words()), asks(words(LATER)), asks(words()));
  assert.notEqual(
    consentDigest(consentOf(conditionsOf(third)[0])),
    consentDigest(was!),
  );
  const [said, ...more] = lines(first, second);
  assert.equal(more.length, 0);
  assert.ok(said!.includes(`(version 2, en-CA): “${LATER}”`), said);
  assert.ok(
    said!.includes(
      `Until now these were the words (version 1): “${TERMS}” Whoever agreed to those is asked again.`,
    ),
    said,
  );
  const [fresh] = lines(BASE, first);
  assert.match(
    fresh!,
    /^Send on Zibbet is refused until a person has agreed to these words for that record\./u,
  );
  assert.match(
    fresh!,
    /A workflow, the clock, the assistant and a press on many records at once cannot agree/u,
  );
  // Who may not read it yet on the page is told how to.
  assert.match(fresh!, /The page of a Zibbet does not show its changes yet/u);
  const told = { kind: 'declareChangeHistory', entity: ZIBBET, show: true };
  assert.doesNotMatch(
    lines(authored(told), authored(told, asks(words())))[0]!,
    /does not show its changes/u,
  );
  // Another title stands beside it; the same words are not written twice.
  assert.equal(
    conditionsOf(authored(asks(words()), asks(words(TERMS, 'Privacy')))).length,
    2,
  );
  assert.match(
    refused(asks(words()), asks(words())),
    /already asks to agree to exactly these words/u,
  );
});

test('of which records it is asked goes with it as with every other thing', () => {
  const some = authored(asks(words(), TOTAL_ABOVE('1000')));
  assert.ok(conditionsOf(some)[0]!.askedWhen);
  // The same words after a second version: only of which records is said anew.
  const every = authored(
    asks(words()),
    asks(words(LATER), TOTAL_ABOVE('1000')),
    asks(words(LATER), null),
  );
  assert.equal(conditionsOf(every)[0]!.askedWhen, undefined);
  assert.equal(consentOf(conditionsOf(every)[0]).revision, 2);
  // A new text is asked of whom the change says, never by an older condition.
  const anew = authored(asks(words(), TOTAL_ABOVE('1000')), asks(words(LATER)));
  assert.equal(conditionsOf(anew)[0]!.askedWhen, undefined);
  const [said] = lines(some, anew);
  assert.match(said!, /Until now it was asked only when Total is more than/u);
  const narrowed = authored(
    asks(words()),
    asks(words(LATER), TOTAL_ABOVE('1000')),
  );
  assert.match(
    lines(authored(asks(words())), narrowed)[0]!,
    /Until now it was asked of every record\./u,
  );
});

test('what cannot stand is refused in words', () => {
  assert.match(
    refused(asks(words(), undefined, { otherwise: 'warn' })),
    /A warning cannot ask for it/u,
  );
  assert.match(
    refused(asks(words(), undefined, { message: 'Read it' })),
    /leave your own sentence empty/u,
  );
  for (const text of ['Too short', `${TERMS}<b>`, 'x'.repeat(4001)])
    assert.equal(
      parseCustomizationPatch(asks(words(text))).status,
      'invalid',
      text.slice(0, 20),
    );
});

test('only a press on a page agrees, and only to the words as they are now', () => {
  const [condition] = conditionsOf(authored(asks(words())));
  const consent = consentOf(condition);
  const digest = consentDigest(consent);
  const press = (channel: string, read: unknown) =>
    agreedNow(
      {
        channel,
        input: { recordId: 'x', expectedRevision: 1, [WORDS_READ]: read },
        definition: {
          effect: { kind: 'transitionStateEffect', conditions: [condition] },
        },
      } as never,
      'C0',
    );
  const [kept, ...more] = press('UI', [digest]);
  assert.equal(more.length, 0);
  assert.equal(kept!.fieldId, agreedEntry(digest, 'c0'));
  assert.notEqual(kept!.fieldId, agreedEntry(digest, null));
  // The whole words, from which the digest can be made again.
  assert.equal(
    consentDigest(JSON.parse(kept!.kept) as typeof consent),
    digest,
    'OUTSIDE-1-A4 other words are kept than were shown',
  );
  for (const channel of ['AGENT', 'WORKFLOW', 'SYSTEM', 'IMPORT', 'API'])
    assert.deepEqual(
      press(channel, [digest]),
      [],
      `OUTSIDE-1-A4 ${channel} agreed for a person`,
    );
  assert.deepEqual(
    press('UI', ['0'.repeat(64)]),
    [],
    'OUTSIDE-1-A4 other words are kept than were shown',
  );
  for (const none of [digest, [1], ['yes'], undefined, null])
    assert.deepEqual(wordsReadOf(none), []);
  // The history tells what was kept, whatever the design says now.
  assert.equal(
    agreedWordsSaid(kept!.fieldId, kept!.kept, consentDigest),
    `Agreed to “Terms” (version 1, en-CA): ${TERMS} (check number ${digest})`,
  );
  // Where the kept words do not give their number, nobody has to work it out.
  assert.equal(
    agreedWordsSaid(
      kept!.fieldId,
      kept!.kept.replace('clean', 'dirty'),
      consentDigest,
    ),
    `Agreed to “Terms” (version 1, en-CA): ${TERMS.replace('clean', 'dirty')} (check number ${digest}; these words do not give that number, so they are not the ones that were agreed to)`,
  );
});

test('without a yes the words are still to be agreed to, and with other words told so', async () => {
  const [condition] = conditionsOf(authored(asks(words())));
  const fact = (
    agreed: boolean,
    wordsRead: readonly string[] = [],
    olderRead = false,
  ) =>
    wordsAgreedFact({
      client: {
        query: () => Promise.resolve({ rows: [{ role: 'someone', agreed }] }),
      },
      storage: { entities: [{ entityId: ZIBBET, legalEntity: {} }] },
      given: {
        entityId: ZIBBET,
        recordId: 'r',
        company: 'c0',
        subject: 'Z',
        wordsRead,
        olderRead,
      },
      condition,
    } as never);
  assert.match(
    (await fact(false))?.sentence ?? 'nothing in the way',
    /^Nobody has agreed to “Terms” for Z yet\. A person does that on the page of the record/u,
    'OUTSIDE-1-A4 it went on although nobody agreed',
  );
  assert.match(
    (await fact(false, ['0'.repeat(64)], true))!.sentence,
    /“Terms” is not the text you were shown any more/u,
  );
  // Other words of the same action were ticked, and these were never shown.
  assert.match(
    (await fact(false, ['0'.repeat(64)]))!.sentence,
    /^Nobody has agreed to “Terms” for Z yet/u,
  );
  const ticked = (...read: readonly string[]) =>
    wordsOfPress({
      channel: 'UI',
      input: { [WORDS_READ]: read },
      definition: { effect: { conditions: [condition] } },
    } as never).olderRead;
  const now = consentDigest(consentOf(condition));
  assert.equal(ticked(now), false);
  assert.equal(ticked(now, '0'.repeat(64)), true);
  assert.equal(await fact(true), null);
  assert.equal(await fact(false, [consentDigest(consentOf(condition))]), null);
});

test('the page shows the words with an empty box, and again when they changed', () => {
  const [digest, other] = ['a', 'b'].map((one) => one.repeat(64)) as [
    string,
    string,
  ];
  const asked = [{ digest, title: 'Terms', text: 'One\n<two>', sure: true }];
  assert.equal(wordsStillToRead([], []), null);
  assert.equal(wordsStillToRead(asked, [digest]), null);
  assert.equal(wordsStillToRead(asked, [])!.changed, false);
  const still = wordsStillToRead(asked, [other])!;
  assert.equal(still.changed, true);
  const html = wordsQuestion(
    'Send',
    {
      recordId: 'r',
      confirmationGrant: 'g',
      [`agree_${other}`]: 'yes',
      [`agree_${digest}`]: 'yes',
    },
    'http://x.test/?surface=a&record=r',
    still,
  );
  assert.match(html, /The words were changed since you read them/u);
  assert.match(html, /One\n&lt;two&gt;/u);
  assert.doesNotMatch(html, /checked/u, 'OUTSIDE-1-A4 ticked beforehand');
  assert.match(html, /name="recordId" value="r"/u);
  // The yes of before, and its grant, do not travel on.
  assert.doesNotMatch(html, /confirmationGrant|agree_b/u);
  assert.equal(html.match(new RegExp(`agree_${digest}`, 'gu'))!.length, 1);
  assert.deepEqual(
    wordsTicked({ [`agree_${digest}`]: 'yes', [`agree_${other}`]: 'no' }),
    [digest],
  );
});

test('whoever cannot agree on the spot is told where it is done', () => {
  const one = (title: string, sure: boolean) => ({
    digest: '',
    title,
    text: TERMS,
    sure,
  });
  assert.equal(wordsElsewhere('Send', []), null);
  assert.deepEqual(
    wordsElsewhere('Send', [one('Terms', true), one('Fee', false)]),
    {
      sure: true,
      sentence:
        'Send asks a person to agree to “Terms” first. That is done on the page of the record, by pressing Send there. Nobody can agree here, so here it is refused.',
    },
  );
  assert.match(
    wordsElsewhere('Send', [one('Fee', false)])!.sentence,
    /^Send may ask a person to agree to “Fee” first\. .* if it asks, it is refused here\.$/u,
  );
});

test('the form and the assistant write the same change', async () => {
  const offered = customizationTargets(
    normalized(BASE) as never,
  ) as CustomizationTargets;
  const target = offered.guardMoves!.find((one) => one.entityId === ZIBBET)!;
  const send = target.moves.find(({ label }) => label === 'Send')!;
  assert.deepEqual(
    recordFactSubmission(target, {
      requires: 'wordsAgreed',
      wordsTitle: ' Terms ',
      wordsText: `${TERMS}\r\nAnd paid.`,
      wordsLocale: 'fr-CA',
    }),
    { ...words(`${TERMS}\nAnd paid.`), locale: 'fr-CA' },
  );
  assert.throws(
    () =>
      recordFactSubmission(target, {
        requires: 'wordsAgreed',
        wordsTitle: 'Terms',
        wordsText: 'Short',
      }),
    /20 to 4000 characters; it has 5/u,
  );
  // Every type with actions has the form, also one that has nothing else.
  for (const entityId of [ZIBBET, QUILLON, `${NS}:entity.custom_plonk`])
    assert.ok(
      recordFactForms(
        offered.guardMoves!.find((one) => one.entityId === entityId)!,
      ).some(({ requires }) => requires === 'wordsAgreed'),
      entityId,
    );
  const draft = (over: object) => {
    const answers = [
      {
        name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
        input: { kinds: ['guardMove'] },
      },
      {
        name: DRAFT_CUSTOMIZATION_TOOL,
        input: {
          kind: 'guardMove',
          entity: ZIBBET,
          action: send.operationId,
          ...over,
        },
      },
    ];
    return draftPatchFromRequest(
      {
        modelId: 'words-agreed-scripted',
        next() {
          const answer = answers.shift();
          return Promise.resolve({
            text: '',
            toolCalls: answer ? [{ id: 'c' + answer.name, ...answer }] : [],
          });
        },
      },
      'They agree to our terms before Send',
      offered,
    );
  };
  const drafted = await draft({ wordsAgreed: { title: 'Terms', text: TERMS } });
  assert.ok(
    'status' in drafted && drafted.status === 'parsed',
    JSON.stringify(drafted),
  );
  assert.deepEqual(drafted.patch, parsed(asks(words())));
});

test('it is closed by a word of its own, alone and inside a set, whatever is open', () => {
  const alone = parsed(asks(words()));
  const open = new Set(['guardMove', 'changeSet', 'addRecordType']);
  assert.equal(
    everyKindOpened(alone, open),
    false,
    'OUTSIDE-1-A4 closed: alone',
  );
  const set = { kind: 'changeSet', patches: [alone, ZIBBET_DESIGN[0]] };
  assert.equal(parseCustomizationPatch(set).status, 'unsupported');
  assert.equal(partWaits(set, open), true, 'OUTSIDE-1-A4 closed: in a set');
  const signed = asks({ kind: 'signed', field: field('x') });
  assert.equal(
    partWaits({ kind: 'changeSet', patches: [signed, ZIBBET_DESIGN[0]] }, open),
    false,
  );
});
