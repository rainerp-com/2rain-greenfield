/**
 * WRITTEN-AT-APPLY-1, test (c): IDs are frozen, words are free. For every kind
 * of change this pins the IDs it writes, the type of each field and the
 * binding versions; never a word. A field's column in the database comes from
 * its ID, so an ID that moves is a new, empty field at the next upgrade.
 *
 * Red because you reworded something? The word also made an ID. Keep the new
 * word and give the change that adds the field the OLD one as its `key`
 * (`addField`, FIELD-ID-CHOICE-1): the ID then stays.
 *
 * `change-kinds.json` also holds one recorded change of each kind as it is
 * stored: a change a company has live must always be read again (row 71 of
 * posting-kernel-guarantees.md). A new kind is added with
 * UPDATE_CHANGE_KINDS=1; that never touches a kind that is there. An entry
 * that has to move is taken out by hand, with the ruling in the record.
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import test from 'node:test';

import { canonicalize } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  changeKindBase,
  changeKindCases,
  type ReplayCase,
} from '../helpers/change-kind-cases.js';
import { recordedChanges } from '../helpers/stored-start.js';

const PATH = 'test/fixtures/change-kinds.json';
interface Written {
  readonly ids: readonly string[];
  readonly types: Readonly<Record<string, string>>;
  readonly versions: readonly string[];
}
type Pinned = Record<string, { change: unknown; writes: Written }>;

/** A view, a report and a card get an ID of their own when they are drafted:
 * which one is no matter, that it stands there is. */
const plain = (id: string) =>
  id.replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gu, '<own>');
const ID = /^[a-z][\w.]*:[\w./-]+$/u;
const VERSION = /^[\w.-]+(?:[:.][\w.-]+)*\/v\d+$/u;

/** Every identity a design declares, the field types and the versions. */
function identities(design: unknown) {
  const ids = new Set<string>();
  const types = new Map<string, string>();
  const versions = new Set<string>();
  const read = (value: unknown): void => {
    if (typeof value === 'string') {
      if (VERSION.test(value)) versions.add(value);
      return;
    }
    if (typeof value !== 'object' || value === null) return;
    for (const [key, entry] of Object.entries(value)) {
      if (/(?:Id|^id|^columnId)$/u.test(key) && typeof entry === 'string')
        if (ID.test(entry)) ids.add(plain(entry));
      read(entry);
    }
    const { fieldId, fieldType } = value as {
      fieldId?: unknown;
      fieldType?: Record<string, unknown>;
    };
    if (typeof fieldId === 'string' && typeof fieldType?.kind === 'string')
      types.set(
        plain(fieldId),
        [
          fieldType.kind,
          ...Object.entries(fieldType)
            .filter(([, limit]) => typeof limit === 'number')
            .map(([name, limit]) => `${name} ${String(limit)}`)
            .sort(),
        ].join(', '),
      );
  };
  read(design);
  return { ids, types, versions };
}

function written({ source, prefix, change }: ReplayCase): Written {
  const start = source ?? changeKindBase;
  const design = (chain: readonly unknown[]) => {
    const result = applyCustomizationPatches(
      start,
      recordedChanges(chain),
      undefined,
      true,
    );
    assert.ok(result.status === 'applied', JSON.stringify(result));
    return identities(result.authored);
  };
  const before = prefix?.length ? design(prefix) : identities(start);
  const after = design([...(prefix ?? []), change]);
  return {
    ids: [...after.ids].filter((id) => !before.ids.has(id)).sort(),
    types: Object.fromEntries(
      [...after.types]
        .filter(([id, type]) => before.types.get(id) !== type)
        .sort(([left], [right]) => (left < right ? -1 : 1)),
    ),
    versions: [...after.versions]
      .filter((version) => !before.versions.has(version))
      .sort(),
  };
}

const kinds = Object.entries<ReplayCase>(changeKindCases);
const pinned = JSON.parse(readFileSync(PATH, 'utf8')) as Pinned;
if (process.env.UPDATE_CHANGE_KINDS === '1') {
  for (const [kind, example] of kinds)
    pinned[kind] ??= {
      change: recordedChanges([example.change])[0],
      writes: written(example),
    };
  writeFileSync(PATH, `${JSON.stringify(pinned, null, 1)}\n`);
}

test('every kind of change writes the IDs, field types and binding versions it always wrote', () => {
  assert.deepEqual(
    Object.keys(pinned).sort(),
    kinds.map(([kind]) => kind).sort(),
    'a kind has no pin: UPDATE_CHANGE_KINDS=1',
  );
  for (const [kind, example] of kinds)
    assert.deepEqual(
      written(example),
      pinned[kind]!.writes,
      `${kind} writes other IDs than it did`,
    );
});

test('a recorded change of every kind is read as it is stored', () => {
  for (const [kind, { change }] of Object.entries(pinned)) {
    const read = parseCustomizationPatch(change);
    assert.ok(
      read.status === 'parsed',
      `a stored ${kind} is refused: ${JSON.stringify(read)}`,
    );
    assert.equal(
      canonicalize(read.patch),
      canonicalize(change as never),
      `a stored ${kind} is read as another change`,
    );
  }
});
