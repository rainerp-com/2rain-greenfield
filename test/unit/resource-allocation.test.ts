/**
 * RESOURCE-ALLOCATION-1: `limitBookingStates` widened with `release`. The
 * member writes `releaseOutsideStates` on the role's Hold only and takes it
 * off when the limit is opened; a release-less limit keeps its bytes; the
 * compiler admits the rule only on a limited unit or pool Hold; a release
 * declaring it asks for the release reader; the screen form and the drafter
 * draft the same member. The move refusal is in
 * test/postgres/resource-allocation.test.ts.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  BOOKING_RELEASE_OPERATION_READER,
  BOOKING_STATE_LIMIT_OPERATION_READER,
  bookingDeclarationProblem,
  bookingReleaseGuards,
  normalizeApplicationPackage,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  bookingStatesChangeSentences,
  bookingStatesRevision,
  bookingStatesSentence,
  bookingStatesTargets,
  compileInSandbox,
  draftBookingStates,
  serializeRelease,
} from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  SLOT,
  STATE,
  applied,
  openAgain,
  statesFixture,
} from '../helpers/booking-states-fixture.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const authoredPath = resolve('apps/web/release/app.authored.json');
const base = JSON.parse(readFileSync(authoredPath, 'utf8')) as Row;
const f = statesFixture(base);
const STATE_FIELD = `${NS}:derived_state_field.machine.custom_visit`;
const releasing = (authored: Row) =>
  draftBookingStates(bookingStatesTargets(authored), {
    kind: 'limitBookingStates',
    bookingStates: {
      action: 'limit',
      slotId: SLOT,
      states: ['Contract'],
      release: true,
    },
  });
const [releaseLimit] = releasing(f.typed);
const released = applied(base, [...f.chain, releaseLimit!]);
const limited = applied(base, [...f.chain, f.limit]);
const op = (d: Row, verb: string) =>
  (d.operations as Row[]).find(
    (o) =>
      (o.booking as Row | undefined)?.slotId === SLOT &&
      (o.booking as Row).operation === verb,
  )!;
const normalized = (d: Row) =>
  normalizeApplicationPackage(d) as VersionedNormalizedApplicationPackage;

test('release writes releaseOutsideStates on the Hold only; a limit without it keeps its bytes', () => {
  assert.deepEqual(releaseLimit!.choices, {
    stateField: STATE_FIELD,
    states: [STATE('contract')],
    release: true,
  });
  assert.equal(
    (op(released, 'hold').booking as Row).releaseOutsideStates,
    true,
  );
  for (const verb of ['confirm', 'cancel', 'changeInterval'])
    assert.equal(
      (op(released, verb).booking as Row).releaseOutsideStates,
      undefined,
      verb,
    );
  // The existing limit's revision is the digest of the same two fields.
  assert.equal(
    f.limit.revision,
    bookingStatesRevision(SLOT, {
      stateField: STATE_FIELD,
      states: [STATE('contract')],
    }),
  );
  assert.notEqual(releaseLimit!.revision, f.limit.revision);
  assert.equal(
    (op(limited, 'hold').booking as Row).releaseOutsideStates,
    undefined,
  );
});

test('opening a releasing limit takes the rule off; the bytes equal those before any limit', () => {
  const [open] = openAgain(released);
  assert.equal(open!.revision, releaseLimit!.revision);
  const reopened = applied(base, [...f.chain, releaseLimit!, open!]);
  assert.equal(
    (op(reopened, 'hold').booking as Row).releaseOutsideStates,
    undefined,
  );
  assert.deepEqual(
    normalized(reopened).operations,
    normalized(f.typed).operations,
  );
});

test('the compiler admits the rule only on a limited Hold', () => {
  assert.equal(bookingDeclarationProblem(normalized(released)), undefined);
  // On Confirm: refused by name.
  const onConfirm = structuredClone(released);
  (op(onConfirm, 'confirm').booking as Row).releaseOutsideStates = true;
  assert.equal(
    bookingDeclarationProblem(normalized(onConfirm)),
    String(op(released, 'confirm').operationId),
  );
  // Without a state limit it names no states to leave: refused.
  const unlimited = structuredClone(f.typed);
  (op(unlimited, 'hold').booking as Row).releaseOutsideStates = true;
  assert.equal(
    bookingDeclarationProblem(normalized(unlimited)),
    String(op(f.typed, 'hold').operationId),
  );
});

test('the guard is read from the catalog; the release asks for the release reader', () => {
  assert.deepEqual(
    bookingReleaseGuards(normalized(released), `${NS}:entity.custom_visit`),
    [
      {
        slotId: SLOT,
        holdOperationId: String(op(released, 'hold').operationId),
        stateFieldId: STATE_FIELD,
        states: [STATE('contract')],
      },
    ],
  );
  assert.deepEqual(
    bookingReleaseGuards(normalized(limited), `${NS}:entity.custom_visit`),
    [],
  );
  assert.deepEqual(
    bookingReleaseGuards(normalized(released), `${NS}:entity.custom_other`),
    [],
  );
  assert.deepEqual(postingOperationReaderFloors(normalized(limited)), [
    BOOKING_STATE_LIMIT_OPERATION_READER,
  ]);
  // The floor is the highest rung declared: the release reader.
  assert.deepEqual(postingOperationReaderFloors(normalized(released)), [
    BOOKING_RELEASE_OPERATION_READER,
  ]);
});

test('the sentences say the record cannot leave while the booking is live', () => {
  const t = bookingStatesTargets(released).find((x) => x.slotId === SLOT)!;
  assert.equal(t.releases, true);
  assert.equal(t.canRelease, true);
  assert.match(
    bookingStatesSentence(t),
    /The Visit cannot leave Contract while the booking is held, confirmed or in use\./u,
  );
  const lines = bookingStatesChangeSentences(f.typed, released);
  assert.ok(
    lines.some((l) =>
      /cannot move to another state while its Equipment booking/u.test(l),
    ),
    lines.join('\n'),
  );
  // Adding release to an existing limit is a change the preview names.
  assert.ok(bookingStatesChangeSentences(limited, released).length > 0);
});

test('a releasing limit compiles through the sandbox', async () => {
  const compiled = JSON.parse(
    readFileSync(resolve('apps/web/release/app.compiled.json'), 'utf8'),
  ) as unknown;
  const result = await compileInSandbox({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      authoredPath,
      'northstar.app:package.application',
    ),
    base,
    chain: [...f.chain, releaseLimit!],
    tip: serializeRelease(parseCompiledApplication(compiled).application),
  });
  assert.equal(
    result.status,
    'compiled',
    JSON.stringify(result).slice(0, 1500),
  );
});

test('the form and the drafter change only the release box on an existing limit (open and limit in one change)', () => {
  // The screen form passes no history; the opening is drafted from the
  // current limit's choices, so ticking or clearing the box alone applies.
  for (const [from, chain, release] of [
    [limited, [...f.chain, f.limit], true],
    [released, [...f.chain, releaseLimit!], false],
  ] as const) {
    const members = draftBookingStates(bookingStatesTargets(from), {
      kind: 'limitBookingStates',
      bookingStates: {
        action: 'limit',
        slotId: SLOT,
        states: ['Contract'],
        release,
      },
    });
    assert.equal(members.length, 2);
    assert.equal(members[0]!.choices, null);
    const after = applied(base, [...chain, ...members]);
    assert.equal(
      (op(after, 'hold').booking as Row).releaseOutsideStates,
      release ? true : undefined,
    );
    const t = bookingStatesTargets(after).find((x) => x.slotId === SLOT)!;
    assert.equal(t.releases, release);
    assert.deepEqual(t.current, [STATE('contract')]);
  }
});

test('the approver is told every writer is covered, archive is refused, and rows already outside keep their booking', () => {
  const lines = bookingStatesChangeSentences(f.typed, released).join('\n');
  assert.match(
    lines,
    /whatever moves it \(a person, stock, posting, settlement or delivery\), and cannot be archived then/u,
  );
  assert.match(
    lines,
    /A Visit already outside Contract with such a booking keeps it until it is cancelled or returned, and until then can move only back into Contract\./u,
  );
  const t = bookingStatesTargets(released).find((x) => x.slotId === SLOT)!;
  assert.match(
    bookingStatesSentence(t),
    /It cannot be archived then either; one already outside them keeps its booking until it is cancelled or returned\./u,
  );
});
