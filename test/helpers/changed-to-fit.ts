/**
 * UPGRADE-REPAIR-1: every kind of change answered with "change it to fit": each
 * word its form asks is another one. By the worked cases of the upgrade tests,
 * so that a new kind is here by itself. Only the words differ: every part keeps
 * its ID, so what is saved and what names it is found as before.
 */
import assert from 'node:assert/strict';

import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  fitForm,
  fitted,
} from '../../packages/customization/src/change-to-fit.js';
import {
  parseCustomizationPatch,
  type UpgradeAnswer,
} from '../../packages/customization/src/index.js';
import { membersOf } from '../../packages/customization/src/upgrade-answers.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import { changeKindCases, type ReplayCase } from './change-kind-cases.js';
import { chainOf } from './left-out.js';

const ANOTHER = ' neu';
const another = (word: string) =>
  /^[A-Z][A-Z0-9]*$/u.test(word) ? `${word.slice(0, 5)}NEU` : word + ANOTHER;

/** The design as it is stored, without the words that were changed and without
 * the digests, which speak of the words. */
const bare = (design: unknown, anew: ReadonlyMap<string, string>): string => {
  let text = canonicalize(
    normalizeApplicationPackage(structuredClone(design) as never) as never,
  );
  for (const [word, now] of anew)
    if (!now.endsWith(ANOTHER))
      text = text.replaceAll(JSON.stringify(now), JSON.stringify(word));
  return text.replaceAll(ANOTHER, '').replaceAll(/[0-9a-f]{64}/gu, '#');
};

/** How many of its changes have words to change. */
function assertChangedToFit(kind: string, example: ReplayCase): number {
  const { base, chain, patchIds, origins } = chainOf(example);
  const last = chain.length - 1;
  const stands = (all: readonly UpgradeAnswer[]) => {
    const made = replayCustomizationPatches(base, chain, origins, undefined, {
      live: [],
      liveChanges: 0,
      all,
    });
    assert.ok(
      made.status === 'applied',
      `${kind}: ${JSON.stringify(made).slice(0, 800)}`,
    );
    return made.authored;
  };
  const plain = stands([]);
  let tried = 0;
  for (const [member, change] of membersOf(chain[last]!).entries()) {
    const form = fitForm(change, [], plain, plain);
    if (!form.words.length) continue;
    const anew = new Map(
      form.words.map(({ value }) => [value, another(value)] as const),
    );
    const to = fitted(change, form, {
      words: new Map(
        form.words.map(({ path, value }) => [path, another(value)]),
      ),
      instead: new Map(),
    });
    assert.equal(
      parseCustomizationPatch(to).status,
      'parsed',
      `${kind}, ${change.kind}: ${JSON.stringify(to).slice(0, 400)}`,
    );
    const made = stands([
      {
        patchId: patchIds[last]!,
        member,
        findings: [{ code: 'ASKED', subject: 'ASKED' }],
        from: '0'.repeat(64),
        answer: { do: 'change', to },
      },
    ]);
    assert.equal(
      bare(made, anew),
      bare(plain, new Map()),
      `${kind}, ${change.kind}: more than its words changed`,
    );
    tried += 1;
  }
  return tried;
}

export function assertChangedToFitKinds(part: 1 | 2 | 3 | 4): void {
  const mine = Object.entries<ReplayCase>(changeKindCases).filter(
    (_, index) => index % 4 === part - 1,
  );
  let tried = 0;
  for (const [kind, example] of mine)
    tried += assertChangedToFit(kind, example);
  assert.ok(tried >= 10, String(tried));
}
