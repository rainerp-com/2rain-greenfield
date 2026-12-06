import assert from 'node:assert/strict';
import test from 'node:test';
import { BOOKING_EXACT_SET_OPERATION_READER } from '../../packages/canonical-model/src/booking.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  businesses,
  dispatchRelease,
  exactSetDefinition,
} from '../helpers/dispatch-definition.js';

for (const business of businesses)
  test(
    business.job + ' releases its own exact set and Operation reader',
    () => {
      const { authored } = exactSetDefinition(business);
      const { application } = parseCompiledApplication(
        dispatchRelease(authored),
      );
      const floor =
        application.compiled.bundle.releaseManifest.projections.find((p) =>
          p.requiredRuntimeCapability.capabilityId.endsWith(
            'operation-catalog',
          ),
        );
      assert.equal(
        floor?.requiredRuntimeCapability.minimumVersion,
        BOOKING_EXACT_SET_OPERATION_READER,
      );
    },
  );

test('a repeated slot and a member with another effect each refuse compilation', () => {
  for (const key of ['slots', 'memberOperations'] as const) {
    const { authored } = exactSetDefinition();
    const ops = authored.operations as {
      booking?: {
        bindingVersion: string;
        slots: string[];
        memberOperations: string[];
      };
    }[];
    const sets = ops.flatMap((op) =>
      op.booking?.bindingVersion === 'booking.exactSet/v1' ? [op.booking] : [],
    );
    sets[0]![key][1] =
      key === 'slots' ? sets[0]!.slots[0]! : sets[1]!.memberOperations[1]!;
    assert.throws(() => dispatchRelease(authored));
  }
});

test('a set cannot silently grant cancellation to a role allowed to hold', () => {
  const { authored, job } = exactSetDefinition();
  const operations = authored.operations as {
    operationId: string;
    permission: unknown;
  }[];
  const root = (verb: string) =>
    operations.find((op) =>
      op.operationId.endsWith('.' + job + '_set_' + verb),
    )!;
  root('cancel').permission = root('hold').permission;
  assert.throws(() => dispatchRelease(authored));
});
