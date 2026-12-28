/** SERVICE-DUE-1: due-changes.ts applied, normalized and compiled. */
import { DUE_SOURCE } from '../../packages/canonical-model/src/due-again-source.js';
import { readyList } from './source-lists.js';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookableResource,
  draftBookingSlot,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { slotExchangeMember } from '../../packages/customization/src/booking-slot-exchange.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { DUE, DUE_NS, checkDue, dueChain } from './due-changes.js';
import { rentalApplication } from './line-totals-fixture.js';

type Json = Record<string, unknown>;
export * from './due-changes.js';

const base = () =>
  JSON.parse(
    readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
  ) as Json;

export function applyDueChain(chain: readonly Json[], from: Json = base()) {
  return applyCustomizationPatches(
    from,
    chain.map((patch) => {
      const parsed = parseCustomizationPatch(patch);
      if (parsed.status !== 'parsed') throw new Error(JSON.stringify(parsed));
      return parsed.patch;
    }),
  );
}
export function dueAuthored(chain: readonly Json[] = dueChain()): Json {
  const applied = applyDueChain(chain);
  if (applied.status !== 'applied') throw new Error(JSON.stringify(applied));
  return applied.authored as Json;
}
export const dueDefinition = (chain?: readonly Json[]) =>
  normalizeApplicationPackage(dueAuthored(chain));

/** The compiled application an owner's changes give, ready to install. */
export function dueRelease(
  chain: readonly Json[] = dueChain(),
  place?: (authored: Record<string, unknown>) => void,
) {
  const authored = dueAuthored(chain);
  place?.(authored as Record<string, unknown>);
  authored.package = base().package;
  return rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
}

/** A design with the list of what is due, as one press in Customize makes it. */
export const withDueList = (chain: readonly Json[] = dueChain()): Json[] => [
  ...chain,
  readyList(DUE_SOURCE)(dueAuthored(chain) as never) as unknown as Json,
];
export const DUE_LIST = `${DUE_NS}:surface.custom_due_list`;
export const dueView = (label: string) =>
  `${DUE_NS}:list_view.custom_custom_due_list_${label.toLowerCase().replaceAll(' ', '_')}`;

export const HIRE = `${DUE_NS}:entity.custom_hire`;
/** The same design with a second rule and a Hire that books a Machine. */
export function dueBookingChain(
  rules: readonly Json[] = [checkDue()],
  /** Tracked, and the booked one can be exchanged for another. */
  exchange = false,
): Json[] {
  const chain: Json[] = [
    ...dueChain(),
    ...rules,
    {
      kind: 'addRecordType',
      label: 'Hire',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
  ];
  const resource = draftBookableResource(
    bookableResourceTargets(dueAuthored(chain) as never),
    {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId: DUE.machine },
    },
  );
  const owners = dueAuthored(chain) as never;
  const slot = draftBookingSlot(
    bookableResourceTargets(owners),
    bookingOwnerTargets(owners),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: HIRE,
        resourceEntityId: DUE.machine,
        role: 'machine',
        roleLabel: 'Machine',
        fulfilment: exchange ? 'tracked' : 'scheduled',
      },
    },
    [resource],
  );
  chain.push({
    kind: 'changeSet',
    patches: [resource, slot] as unknown as Json[],
  });
  if (exchange)
    chain.push(
      slotExchangeMember(
        `${DUE_NS}:slot.custom_hire_machine`,
        true,
      ) as unknown as Json,
    );
  return chain;
}
