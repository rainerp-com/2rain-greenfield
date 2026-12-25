/**
 * BOOKING-EDGES-1, review round 9: three companies whose changes were recorded
 * before this packet asked its two new questions (`undecidedSteps`,
 * `mutualWaits`). `test/fixtures/stored-reads/older-designs.json` holds the
 * changes with the root each had in batch 259 (9a92a6bd8). To make it again,
 * copy this file into a checkout of that commit and run there
 * `node --import tsx -e "console.log(require('./test/helpers/older-designs.ts').olderDesignsFile())"`.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  preparePatchForRecording,
  serializeRelease,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookableResource,
  draftBookingSlot,
} from '../../packages/customization/src/booking-slot.js';
import {
  bookingRuleTargets,
  draftResourceBlock,
  lifecycleStateField,
} from '../../packages/customization/src/booking-rules.js';
import { compileChain } from '../../packages/customization/src/sandbox-chain.js';
import type { SandboxRequest } from '../../packages/customization/src/sandbox.js';
import { acknowledgement, base, tip } from './combined-business.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const PATH = 'test/fixtures/stored-reads/older-designs.json';
const entity = (type: string) => `${NS}:entity.custom_${type}`;
const relation = (local: string) => `${NS}:relation.custom_${local}`;
const LOADER = entity('loaders');
const JOB = entity('jobs');
const VISIT = entity('visits');

export type Company = 'paint' | 'waiting' | 'putRight';
export interface OlderDesign {
  readonly changes: readonly {
    readonly change: CustomizationPatch;
    readonly releaseRoot: string;
  }[];
  /** The change that would be refused if it were saved today. */
  readonly offending: number;
}
export const olderDesigns = () =>
  JSON.parse(readFileSync(PATH, 'utf8')) as {
    /** The shipped application they were made on. */
    readonly shipped: string;
  } & Readonly<Record<Company, OlderDesign>>;

/** The shipped application a stored root rests on. */
export const shippedNow = () =>
  createHash('sha256')
    .update(readFileSync('apps/web/release/app.authored.json'))
    .digest('hex');

/** What the service sends to the isolated compile, in process. */
export const compiled = (
  chain: readonly CustomizationPatch[],
  extra: Partial<SandboxRequest> = {},
) =>
  compileChain(
    { acknowledgement, base, chain, tip: serializeRelease(tip), ...extra },
    {
      kind: 'processIsolatedCompile',
      heapLimitBytes: 2 * 1024 * 1024 * 1024,
      wallClockLimitMilliseconds: 120_000,
    },
  );

const type = (label: string) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }],
});
const link = (from: string, label: string, target: string) => ({
  kind: 'addLink',
  entity: from,
  label,
  target,
  required: false,
});
const stages = (
  of: string,
  states: readonly string[],
  moves: readonly (readonly [string, string, string])[],
) => ({
  kind: 'declareLifecycle',
  entity: of,
  initial: states[0],
  states: states.map((label) => ({ label })),
  transitions: moves.map(([label, from, to]) => ({ label, from, to })),
});
const step = (action: string, move: string) => ({
  kind: 'addLinkedStep',
  entity: JOB,
  action,
  link: relation('jobs_loader'),
  operation: `${NS}:operation.custom_loaders_action_${move}`,
});
const waits = (of: string, action: string, over: string, stage: string) => ({
  kind: 'guardMove',
  entity: of,
  action,
  requires: { kind: 'linkedIn', link: relation(over), states: [stage] },
});
const colour = (of: string) =>
  ({
    kind: 'addField',
    entity: of,
    field: { label: 'Colour', type: 'text' },
  }) as CustomizationPatch;

const set = (patches: readonly unknown[]) =>
  ({ kind: 'changeSet', patches }) as CustomizationPatch;
/** A shop that hires loaders out and has jobs on them, in one change, and the
 * list of stages in which a loader cannot be booked. */
function shop(
  loader: readonly [
    states: readonly string[],
    moves: readonly (readonly [string, string, string])[],
  ],
  job: readonly [
    states: readonly string[],
    moves: readonly (readonly [string, string, string])[],
  ],
  steps: readonly unknown[],
  blocked: readonly string[],
) {
  const own = [
    type('Loaders'),
    stages(LOADER, ...loader),
    type('Hires'),
    type('Jobs'),
    link(JOB, 'Loader', LOADER),
    stages(JOB, ...job),
    ...steps,
  ];
  const design = (...patches: CustomizationPatch[]) => {
    const applied = applyCustomizationPatches(base, patches);
    assert.equal(applied.status, 'applied', JSON.stringify(applied));
    return (applied as { authored: Row }).authored;
  };
  const authored = design(set(own));
  const resources = bookableResourceTargets(authored as never);
  const resource = draftBookableResource(resources, {
    kind: 'declareBookableResource',
    bookableResource: { action: 'declare', entityId: LOADER },
  });
  const slot = draftBookingSlot(
    resources,
    bookingOwnerTargets(authored as never),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: entity('hires'),
        resourceEntityId: LOADER,
        role: 'unit',
        roleLabel: 'Loader',
        fulfilment: 'tracked',
        maxBackdateDays: 31,
      },
    },
    [resource],
  );
  const first = set([...own, resource, slot]);
  const machine = (authored.stateMachines as Row[]).find(
    (m) => (m.entity as Row).targetId === LOADER,
  )!;
  const list = draftResourceBlock(bookingRuleTargets(design(first) as never), {
    kind: 'declareResourceBlock',
    resourceBlock: {
      action: 'declare',
      resourceEntity: LOADER,
      fieldId: lifecycleStateField(String(machine.machineId)),
      values: blocked.map((stage) => `${NS}:state.custom_loaders_${stage}`),
    },
  });
  return [first, list as CustomizationPatch];
}

/** A change that has nothing to do with any of it. */
export const note = {
  kind: 'addField',
  entity: entity('jobs'),
  field: { label: 'Remark', type: 'text' },
} as CustomizationPatch;

/** The changes, made anew. */
export function olderChanges(): Record<
  Company,
  {
    readonly changes: readonly CustomizationPatch[];
    readonly offending: number;
  }
> {
  const made = (changes: readonly unknown[], offending: number) => ({
    changes: changes.map((change) =>
      preparePatchForRecording(CustomizationPatchSchema.parse(change)),
    ),
    offending,
  });
  return {
    // The list is the last word on "To paint", and nobody was asked who has
    // the loader after it.
    paint: made(
      [
        ...shop(
          [
            ['Available', 'In repair', 'In paint'],
            [
              ['Send to repair', 'Available', 'In repair'],
              ['Paint', 'In repair', 'In paint'],
              ['Paint is dry', 'In paint', 'Available'],
            ],
          ],
          [
            ['Open', 'Loader in repair', 'Painting', 'Closed'],
            [
              ['Take loader in', 'Open', 'Loader in repair'],
              ['To paint', 'Loader in repair', 'Painting'],
              ['Finish', 'Painting', 'Closed'],
            ],
          ],
          [
            step('Take loader in', 'send_to_repair'),
            step('To paint', 'paint'),
            step('Finish', 'paint_is_dry'),
          ],
          ['in_repair', 'in_paint'],
        ),
        colour(LOADER),
      ],
      1,
    ),
    // Two plain rules that wait for each other. Nothing takes a rule off.
    waiting: made(
      [
        set([
          type('Jobs'),
          type('Visits'),
          link(JOB, 'Visit', VISIT),
          link(VISIT, 'Job', JOB),
          stages(JOB, ['Open', 'Closed'], [['Close', 'Open', 'Closed']]),
          stages(
            VISIT,
            ['Planned', 'Finished'],
            [['Finish', 'Planned', 'Finished']],
          ),
        ]),
        waits(JOB, 'Close', 'jobs_visit', 'Finished'),
        waits(VISIT, 'Finish', 'visits_job', 'Closed'),
        colour(VISIT),
      ],
      2,
    ),
    // "Ready" waits for what only "Hand back" brings, put right by taking the
    // step off "Hand back", as the sentence of today advises.
    putRight: made(
      [
        set(
          shop(
            [
              ['Available', 'In repair'],
              [
                ['Send to repair', 'Available', 'In repair'],
                ['Back in service', 'In repair', 'Available'],
              ],
            ],
            [
              ['Open', 'Loader in repair', 'Done', 'Closed'],
              [
                ['Take loader in', 'Open', 'Loader in repair'],
                ['Ready', 'Loader in repair', 'Done'],
                ['Hand back', 'Done', 'Closed'],
              ],
            ],
            [
              step('Take loader in', 'send_to_repair'),
              step('Hand back', 'back_in_service'),
            ],
            ['in_repair'],
          ).flatMap((change) =>
            change.kind === 'changeSet' ? change.patches : [change],
          ),
        ),
        waits(JOB, 'Ready', 'jobs_loader', 'Available'),
        {
          kind: 'addLinkedStep',
          entity: JOB,
          action: 'Hand back',
          remove: true,
        },
      ],
      1,
    ),
  };
}

/** The file, as the compiler of the checkout it runs in makes it. */
export function olderDesignsFile(): string {
  const designs = Object.fromEntries(
    Object.entries(olderChanges()).map(([name, { changes, offending }]) => {
      const out = compiled(changes);
      if (out.status !== 'compiled')
        throw new Error(`${name}: ${JSON.stringify(out).slice(0, 900)}`);
      return [
        name,
        {
          offending,
          changes: changes.map((change, index) => ({
            change,
            releaseRoot: out.steps[index]!.release.releaseRoot,
          })),
        },
      ];
    }),
  );
  return JSON.stringify({ shipped: shippedNow(), ...designs });
}
