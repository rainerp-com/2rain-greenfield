/**
 * TASKS-MAKING: the drafts of the shop, made in a process of their own while
 * the application starts: each as its form sends it, on what the ones before it
 * left, and the design they come to. `forkedDrafts` is what the test calls.
 */
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { join } from 'node:path';

import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import type { Json } from './proof-names.js';
import { shopSteps } from './tasks-making-shop.js';
import { composeSteps } from './three-in-one-setup.js';

export interface Drafts {
  readonly drafts: readonly CustomizationPatch[];
  readonly authored: Json;
}
const ASKED = 'tasks-making-drafts';

function draftAll(): Drafts {
  const drafts: CustomizationPatch[] = [];
  const { authored } = composeSteps(
    shopSteps().map((step) => ({
      name: step.name,
      draft: (at: Json) => {
        const draft = step.draft(at);
        drafts.push(draft as CustomizationPatch);
        return draft;
      },
    })),
  );
  return { drafts, authored };
}

export const forkedDrafts = () =>
  new Promise<Drafts>((resolve, reject) => {
    const child = fork(join(__dirname, 'tasks-making-drafts.ts'), [ASKED], {
      execArgv: ['--import', 'tsx'],
    });
    child.once('message', (made) => resolve(made as Drafts));
    child.once('error', reject);
    child.once('exit', (code) =>
      reject(new Error(`the drafts were not made (${String(code)})`)),
    );
  });

if (process.argv[2] === ASKED) {
  assert.ok(process.send, 'only a test asks for the drafts');
  process.send(draftAll(), () => process.disconnect());
}
