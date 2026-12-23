/**
 * GREEN-TAG-1 (review round 3, the GENERAL RULE): a company whose changes were
 * recorded before this packet let an owner open further stages for editing.
 * Its contracts have lines, a locked stage, an approval of a move, one of a
 * line and one of edits of a line: all that `openedStagesProblem` now judges.
 * `test/fixtures/stored-reads/older-settled.json` holds the changes with the
 * root each had in batch 259 (9a92a6bd8). To make it again, copy this file and
 * `older-designs.ts` into a checkout of that commit and run there
 * `node --import tsx -e "console.log(require('./test/helpers/older-settled.ts').olderSettledFile())"`.
 */
import { readFileSync } from 'node:fs';

import {
  CustomizationPatchSchema,
  preparePatchForRecording,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { compiled, shippedNow } from './older-designs.js';

const PATH = 'test/fixtures/stored-reads/older-settled.json';
export const CONTRACTS = 'northstar.app:entity.custom_contracts';
const LINES = `${CONTRACTS}_lines`;

export const olderSettled = () =>
  JSON.parse(readFileSync(PATH, 'utf8')) as {
    readonly shipped: string;
    readonly changes: readonly {
      readonly change: CustomizationPatch;
      readonly releaseRoot: string;
    }[];
  };

const made = (): readonly CustomizationPatch[] =>
  [
    {
      kind: 'changeSet',
      patches: [
        {
          kind: 'addRecordType',
          label: 'Contracts',
          companyOwnership: 'entityOwned',
          fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
          kind: 'addLineTable',
          entity: CONTRACTS,
          label: 'Lines',
          fields: [{ label: 'Description', type: 'text', required: true }],
        },
        {
          kind: 'declareLifecycle',
          entity: CONTRACTS,
          initial: 'Draft',
          states: [
            { label: 'Draft' },
            { label: 'Offered' },
            { label: 'Agreed', locked: true },
            { label: 'Closed', role: 'success' },
          ],
          transitions: [
            { label: 'Offer', from: 'Draft', to: 'Offered' },
            { label: 'Agree', from: 'Offered', to: 'Agreed' },
            { label: 'Revise', from: 'Agreed', to: 'Draft' },
            { label: 'Close', from: 'Agreed', to: 'Closed' },
          ],
        },
        {
          kind: 'declareLifecycle',
          entity: LINES,
          initial: 'Open',
          states: [{ label: 'Open' }, { label: 'Settled' }],
          transitions: [{ label: 'Settle', from: 'Open', to: 'Settled' }],
        },
      ],
    },
    {
      kind: 'changeSet',
      patches: [
        { kind: 'requireApproval', entity: CONTRACTS, action: 'Agree' },
        { kind: 'requireApproval', entity: LINES, action: 'Settle' },
        {
          kind: 'requireApproval',
          entity: LINES,
          changes: true,
          whileIn: ['Settled'],
        },
      ],
    },
  ].map((change) =>
    preparePatchForRecording(CustomizationPatchSchema.parse(change)),
  );

/** The file, as the compiler of the checkout it runs in makes it. */
export function olderSettledFile(): string {
  const changes = made();
  const out = compiled(changes);
  if (out.status !== 'compiled')
    throw new Error(JSON.stringify(out).slice(0, 900));
  return JSON.stringify({
    shipped: shippedNow(),
    changes: changes.map((change, index) => ({
      change,
      releaseRoot: out.steps[index]!.release.releaseRoot,
    })),
  });
}
