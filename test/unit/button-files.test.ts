/**
 * OUTSIDE-1-A6: which files a button may take along, what it is refused for,
 * what the approver reads, and that the form, the assistant and the member
 * come to the same. Made-up types.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buttonFilesForms,
  submittedButtonFiles,
} from '../../apps/web/src/customize-button-files-form.js';
import { declaresCreatedFiles } from '../../packages/canonical-model/src/created-files.js';
import type { DocumentGenerationDeclaration } from '../../packages/canonical-model/src/document-generation-schema.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/normalize.js';
import { applyOne } from '../../packages/customization/src/apply.js';
import {
  draftButtonFiles,
  fileButtons,
} from '../../packages/customization/src/button-files-draft.js';
import { draftDocumentGenerationFromInput } from '../../packages/customization/src/document-generation-draft.js';
import { documentFieldMembers } from '../../packages/customization/src/field-member-draft.js';
import {
  CustomizationPatchSchema,
  type SingleCustomizationPatch,
} from '../../packages/customization/src/patch.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import {
  filesNotes,
  filesRefusal,
} from '../../packages/postgres-provider/src/docgen-files.js';
import {
  filedHouse,
  goAlong,
  PLACE,
  takesFiles,
} from '../helpers/button-files-design.js';
import { entity, MAKE, QUIL } from '../helpers/button-lists-design.js';

const plain = filedHouse();
type Authored = typeof plain.authored;
const after = (before: Authored, ...patches: readonly object[]) => {
  const authored = structuredClone(before);
  for (const patch of patches) {
    const refused = applyOne(
      authored,
      CustomizationPatchSchema.parse(patch) as SingleCustomizationPatch,
      [],
    );
    if (refused) return { authored, message: JSON.stringify(refused) };
  }
  return { authored, message: null };
};
const buttonOf = (authored: Authored) =>
  (
    authored.documentGenerations as unknown as DocumentGenerationDeclaration[]
  ).find((one) => one.operationId === MAKE)!;
const filesIn = (authored: Authored) =>
  (buttonOf(authored).target as { files?: { places: unknown[] } }).files;

void test('OUTSIDE-1-A6: files go from a place of the record or its lines into one of what is made', () => {
  const { authored, message } = after(plain.authored, takesFiles('stop'));
  assert.equal(message, null);
  assert.equal(filesIn(authored)?.places.length, 4);
  const refusedFor = (pairs: typeof goAlong) =>
    after(plain.authored, takesFiles('stop', pairs)).message ?? 'not refused';
  // Out of what is made; onto the line of another list; twice to one record.
  assert.match(
    refusedFor([['seen', 'letters']]),
    /Choose a place for files of the record/u,
  );
  assert.match(
    refusedFor([['front', 'snaps']]),
    /Choose where the files of Photos, Front go: a place for files of Quillon/u,
  );
  assert.match(
    refusedFor([
      ['front', 'seen'],
      ['front', 'letters'],
    ]),
    /go into one place of Quillon, so that each is there once/u,
  );
  // A place that takes less than the first one holds.
  const narrow = documentFieldMembers(entity(QUIL), 'Drawings', {
    accepted: 'images',
  });
  const [field, kind] = narrow as unknown as {
    fieldId: string;
    categoryId: string;
  }[];
  const into = {
    ...takesFiles('stop'),
    target: {
      kind: 'files',
      button: MAKE,
      files: [
        {
          from: PLACE.papers,
          to: { field: field!.fieldId, kind: kind!.categoryId },
        },
      ],
      whenLeft: 'stop',
    },
  };
  assert.match(
    after(plain.authored, ...narrow, into).message ?? '',
    /may hold files that Drawings of Quillon does not take, by type or by size/u,
  );
});

void test('OUTSIDE-1-A6: taken off again, the button is as it was, and nothing else changes', () => {
  const on = after(plain.authored, takesFiles('goOn')).authored;
  const { files, ...target } = buttonOf(on).target as { files?: unknown };
  assert.ok(files);
  assert.deepEqual(target, buttonOf(plain.authored).target);
  const off = after(on, takesFiles('stop', []));
  assert.equal(off.message, null);
  assert.deepEqual(buttonOf(off.authored), buttonOf(plain.authored));
  assert.match(
    after(on, takesFiles('goOn')).message ?? '',
    /already says that/u,
  );
  const asks = (authored: Authored) =>
    declaresCreatedFiles([buttonOf(authored)]);
  assert.deepEqual([asks(plain.authored), asks(on)], [false, true]);
});

void test('OUTSIDE-1-A6: the form, the assistant and the member are one, and stopping is the start value', () => {
  const buttons = fileButtons(plain.authored);
  const button = buttons.find((one) => one.button === MAKE)!;
  assert.equal(button.whenLeft, 'stop');
  assert.deepEqual(
    button.places.map(({ label }) => label),
    [
      'Photos, Front of Zibbet',
      'Photos, Back of Zibbet',
      'Papers of Zibbet',
      'Shots of Things',
    ],
  );
  const files = goAlong.map(([from, to]) => ({
    from: PLACE[from],
    to: PLACE[to],
  }));
  const drafted = draftButtonFiles(buttons, { button: MAKE, files });
  assert.deepEqual(drafted, takesFiles('stop'));
  assert.deepEqual(
    draftDocumentGenerationFromInput(
      { fileButtons: buttons },
      {
        kind: 'declareDocumentGeneration',
        label: button.label,
        buttonFiles: { button: MAKE, files },
      },
    ),
    takesFiles('stop'),
  );
  // As a browser sends it: the names and values of the page itself.
  const html = buttonFilesForms([button]);
  const key = (one: { field: string; kind?: string }) =>
    one.kind ? `${one.field} ${one.kind}` : one.field;
  const into = new Map(
    button.places.flatMap((from) =>
      from.into.map((to) => [key(to as never), to.on] as const),
    ),
  );
  const sent = new Map<string, string>([['filesButton', MAKE]]);
  for (const { from, to } of files) {
    const name = `files ${key(from)} ${into.get(key(to))!}`;
    assert.ok(html.includes(`name="${name}"`), name);
    assert.ok(html.includes(`value="${key(to)}"`), key(to));
    sent.set(name, key(to));
  }
  assert.deepEqual(
    draftButtonFiles(
      buttons,
      submittedButtonFiles((one) => sent.get(one) ?? '', buttons),
    ),
    takesFiles('stop'),
  );
  assert.throws(
    () =>
      draftButtonFiles(buttons, {
        button: MAKE,
        files: [{ from: PLACE.front, to: PLACE.snaps }],
      }),
    /Choose where the files of Photos, Front of Zibbet go/u,
  );
});

void test('OUTSIDE-1-A6: the approver reads which files go, into what, and what then stops', () => {
  const read = (from: Authored, to: Authored) =>
    renderReleaseDiff({
      diff: { changes: [] } as never,
      from: normalizeApplicationPackage(from) as never,
      to: normalizeApplicationPackage(to) as never,
      storage: [],
    }).text;
  const on = after(plain.authored, takesFiles('stop')).authored;
  const said = read(plain.authored, on);
  for (const words of [
    '“Photos, Front” of “Zibbet” into “Pictures, Seen” of “Quillon”',
    '“Shots” of “Things” into “Snaps” of “Lent things”',
    'taken off one of the two, it stays on the other',
    'When one stays behind, nothing is made; but one that was taken off or did not pass the check never stops the press.',
    'a page for people outside that shows that place shows it too',
    'one that the new place does not take',
  ])
    assert.ok(said.includes(words), `${words}\n${said}`);
  const goes = after(plain.authored, takesFiles('goOn')).authored;
  assert.match(read(on, goes), /the record is made without it/u);
  assert.match(read(on, plain.authored), /takes no files along any more/u);
  assert.doesNotMatch(read(plain.authored, plain.authored), /files along/u);
});

void test('OUTSIDE-1-A6: a press says numbers and reasons, never a name', () => {
  const none = {
    closed: 0,
    off: 0,
    unchecked: 0,
    refused: 0,
    adding: 0,
    place: 0,
  };
  const said = {
    carried: 2,
    left: none,
    held: none,
    stopped: false,
    full: null,
  };
  assert.equal(filesRefusal('Make', said), undefined);
  assert.deepEqual(filesNotes(said), ['2 files went along.']);
  assert.deepEqual(filesNotes({ ...said, carried: 0 }), []);
  const left = { ...none, closed: 1, off: 2 };
  assert.deepEqual(filesNotes({ ...said, carried: 1, left }), [
    '1 file went along.',
    'Left behind: 1 file that you may not open, 2 files that were taken off.',
  ]);
  assert.match(
    filesRefusal('Make', {
      ...said,
      carried: 0,
      left,
      held: { ...none, closed: 1 },
      stopped: true,
    })!,
    /not all of them can go: 1 file that you may not open\. Nothing was made\. Put that right/u,
  );
  assert.match(
    filesRefusal('Make', {
      ...said,
      carried: 0,
      left,
      held: { ...none, unchecked: 1 },
      stopped: true,
    })!,
    /was sent within the last day, and this passes by itself\. Put that right/u,
  );
});
