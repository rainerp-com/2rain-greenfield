/**
 * UNIT-STOCK-1 slice 1: what a role whose unit is stock may be. Each refusal
 * is a sentence, because each would leave stock wrong or a hand-over that
 * moves none.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  documentPostingDeclarationProblem,
  type DocumentPostingContext,
} from '../../packages/canonical-model/src/document-posting.js';
import {
  DOCUMENT_POSTING_ENGINES,
  postingOperationReaderFloors,
} from '../../packages/canonical-model/src/document-posting-engines.js';
import { INVENTORY_STOCK_TRANSFER_ENGINE } from '../../packages/canonical-model/src/inventory-document-posting.js';
import {
  bookingDeclarationProblem,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  compiledLinkedSteps,
  declaresStockStep,
  LINKED_STEP_STOCK_OPERATION_READER,
} from '../../packages/canonical-model/src/linked-step.js';
import { equipmentId, visitId } from '../helpers/booking-rule-fixture.js';
import {
  deliveredUnitAuthored,
  deliveredUnitRelease,
} from '../helpers/delivered-unit-fixture.js';
import type { Authored } from '../helpers/open-item-fixture.js';
import {
  costedUnitStock,
  MOVE,
  RETURN,
  START,
  UNIT_LINKS,
  unitStockDefinition,
  unitStockRelease,
} from '../helpers/unit-stock-fixture.js';

const base = unitStockDefinition();
/** The authored definition with the defaults the checks read. */
const definition = (change: (app: Authored) => void = () => undefined) => {
  const app = structuredClone(base);
  change(app);
  for (const collection of [
    'capabilityRequirements',
    'entities',
    'fields',
    'operations',
    'permissions',
    'queries',
    'relations',
  ])
    for (const row of app[collection] as Authored[]) row.lifecycle ??= 'active';
  const always = { kind: 'booleanPredicate', schemaVersion: 'v6', value: true };
  for (const query of app.queries as Authored[]) query.filter ??= always;
  for (const op of app.operations as Authored[]) op.precondition ??= always;
  // Only this declaration is under test; the journal draft has its own.
  app.operations = (app.operations as Authored[]).filter(
    (o) => !o.documentPosting || o.operationId === MOVE,
  );
  return app as unknown as VersionedNormalizedApplicationPackage;
};
const context: DocumentPostingContext = {
  engines: DOCUMENT_POSTING_ENGINES,
  targetFamily: (id) => id.split(':entity.')[1] ?? null,
  storedLink: () => true,
  companyOwnedEntity: (id) => id === equipmentId || id === visitId,
  companyScopedRelation: () => true,
};
const operation = (app: Authored, id: string): Authored =>
  (app.operations as Authored[]).find((o) => o.operationId === id)!;
const problem = (
  change?: (app: Authored) => void,
  over: Partial<DocumentPostingContext> = {},
) => {
  const found = documentPostingDeclarationProblem(definition(change), {
    ...context,
    ...over,
  });
  return found?.operationId === MOVE ? found.reason : found;
};
/** Another operation on the stock-linked role. */
const also = (app: Authored, verb: string, booking: Authored = {}) => {
  const start = operation(app, START);
  const added = structuredClone(start);
  added.operationId = `${START}_${verb.toLowerCase()}`;
  delete added.booking.stock;
  Object.assign(added.booking, { operation: verb }, booking);
  app.operations.push(added);
};

test('a unit role linked to stock compiles, activates its reader and is admitted', () => {
  assert.equal(problem(), undefined);
  assert.ok(unitStockRelease());
});

test('each operation that would leave stock wrong is refused in words', () => {
  for (const verb of [
    'swap',
    'changeQuantity',
    'correctActuals',
    'recordExisting',
  ])
    assert.match(
      String(problem((app) => also(app, verb))),
      /cannot exchange a unit, change its quantity, correct its use or import a booking/u,
      verb,
    );
  assert.match(
    String(problem((app) => also(app, 'start'))),
    /one Hand over and one Return/u,
  );
  assert.match(
    String(
      problem((app) =>
        also(app, 'start', { slotId: 'northstar.app:slot.another_role' }),
      ),
    ),
    /Every role that hands this unit over moves its stock/u,
  );
});

for (const [verb, can] of [
  ['start', 'hand it over'],
  ['recordExisting', 'import it as in use'],
  ['swap', 'exchange it'],
  ['correctActuals', 'correct its use'],
] as const)
  test(`another role that can ${can} without moving stock is refused in words`, () => {
    const elsewhere = { slotId: 'northstar.app:slot.another_role' };
    const reason = String(problem((app) => also(app, verb, elsewhere)));
    assert.match(
      reason,
      /Every role that hands this unit over moves its stock/u,
    );
    assert.ok(reason.includes(can), reason);
    // The same operation for a unit of another record type is no concern here.
    assert.equal(
      problem((app) =>
        also(app, verb, { ...elsewhere, resourceEntity: visitId }),
      ),
      undefined,
    );
  });

test('a pool, a kit member and a class member are refused', () => {
  assert.match(
    String(
      problem((app) => {
        operation(app, START).booking.kind = 'pool';
      }),
    ),
    /one tracked role of single units/u,
  );
  assert.match(
    String(
      problem((app) => {
        const hold = operation(app, START.replace('_start', '_hold'));
        const kit = structuredClone(hold);
        kit.operationId = hold.operationId + '_kit';
        kit.booking.slotId = 'northstar.app:slot.kit';
        kit.booking.bindingVersion = 'booking.kit/v1';
        kit.booking.memberOperations = [hold.operationId];
        app.operations.push(kit);
      }),
    ),
    /cannot be part of a kit or a set/u,
  );
  assert.match(
    String(
      problem((app) => {
        const assign = structuredClone(operation(app, START));
        assign.operationId = START + '_assign';
        delete assign.booking.stock;
        delete assign.booking.stewardPermission;
        delete assign.booking.maxCorrectionAgeDays;
        Object.assign(assign.booking, {
          bindingVersion: 'booking.class/v1',
          operation: 'assignUnit',
          kind: 'class',
          slotId: 'northstar.app:slot.class',
          memberEntity: equipmentId,
          memberReadPermission: assign.booking.resourceReadPermission,
        });
        app.operations.push(assign);
      }),
    ),
    /cannot be a member of a class/u,
  );
});

test('the unit belongs to one company, and its links are its own', () => {
  assert.match(
    String(
      problem(undefined, { companyOwnedEntity: (id) => id !== equipmentId }),
    ),
    /belongs to one company/u,
  );
  assert.match(
    String(problem(undefined, { companyOwnedEntity: (id) => id !== visitId })),
    /booked by a record of one company/u,
  );
  assert.equal(
    problem((app) => {
      operation(app, MOVE).documentPosting.roles.outLocation =
        UNIT_LINKS.location;
    }),
    'role.outLocation',
  );
});

test('UNIT-LINK-LATER-1: a unit may leave its links empty, and each must still be named', () => {
  assert.equal(
    problem((app) => {
      for (const r of app.relations as Authored[])
        if ((Object.values(UNIT_LINKS) as string[]).includes(r.relationId))
          r.required = false;
    }),
    undefined,
  );
  for (const role of ['item', 'location', 'outLocation'])
    assert.equal(
      problem((app) => {
        delete operation(app, MOVE).documentPosting.roles[role];
      }),
      'binding',
    );
});

test('UNIT-LINK-LATER-1: a take, a return and a receipt still need links that are never empty', () => {
  const { app, take } = costedUnitStock();
  const links = take.block.roles as Record<string, string>;
  for (const role of ['item', 'location'])
    assert.throws(
      () => {
        const changed = structuredClone(app) as Authored;
        (changed.relations as Authored[]).find(
          (r) => r.relationId === links[role],
        )!.required = false;
        unitStockRelease(changed);
      },
      new RegExp(`role\\.${role}`, 'u'),
      role,
    );
  // Every other stock engine keeps the rule in its own declaration.
  for (const engine of DOCUMENT_POSTING_ENGINES)
    for (const [role, r] of Object.entries({
      ...engine.roles,
      ...engine.returnRoles,
    }))
      if (['item', 'location', 'originalIssue'].includes(role))
        assert.equal(
          r.required,
          engine !== INVENTORY_STOCK_TRANSFER_ENGINE,
          `${engine.bindingVersion} ${role}`,
        );
});

test('the booking half names a stock operation that names it back', () => {
  assert.equal(bookingDeclarationProblem(definition()), undefined);
  for (const change of [
    (app: Authored) => {
      operation(app, START).booking.stock = { operationId: RETURN };
    },
    (app: Authored) => {
      operation(app, MOVE).documentPosting.custody.out = RETURN;
    },
  ])
    assert.equal(bookingDeclarationProblem(definition(change)), START);
  assert.match(
    String(
      problem((app) => {
        delete operation(app, RETURN).booking.stock;
      }),
    ),
    /Stock moves with the Hand over and Return/u,
  );
});

test('DELIVER-UNIT-1: a linked step may hand over or return a unit whose stock moves, and an older runtime refuses the design', () => {
  const design = (stock: boolean, opens: boolean, operationId: string) => {
    const booking = structuredClone(operation(base, operationId)) as Authored;
    if (!stock) delete booking.booking.stock;
    if (opens)
      booking.opens = { entityId: 'northstar.app:entity.custom_check' };
    return {
      stateMachines: [
        {
          entity: { targetId: 'northstar.app:entity.trip' },
          transitions: [
            {
              transitionId: 'northstar.app:transition.go',
              linkedSteps: [
                {
                  kind: 'linkedStep',
                  relationId: 'northstar.app:relation.trip_visit',
                  operationId,
                  time: 'confirmation',
                  whenLinkEmpty: 'stop',
                  schemaVersion: 'v6',
                  stepId: 'northstar.app:step.go',
                },
              ],
            },
          ],
        },
      ],
      operations: [
        booking,
        {
          operationId: 'northstar.app:operation.go',
          confirmation: 'humanRequired',
          effect: {
            kind: 'transitionStateEffect',
            transition: { targetId: 'northstar.app:transition.go' },
          },
        },
      ],
      relations: [
        {
          relationId: 'northstar.app:relation.trip_visit',
          ownership: 'reference',
          sourceEntity: { targetId: 'northstar.app:entity.trip' },
          targetEntity: { targetId: visitId },
        },
      ],
    } as unknown as Parameters<typeof compiledLinkedSteps>[0];
  };
  for (const id of [START, RETURN]) {
    assert.equal(compiledLinkedSteps(design(true, false, id)).problem, null);
    assert.ok(declaresStockStep(design(true, false, id)), id);
    // A step whose unit is no stock keeps its readers and its bytes.
    assert.equal(declaresStockStep(design(false, false, id)), false, id);
  }
  // One that only opens a record asks for the reader by itself.
  assert.ok(declaresStockStep(design(false, true, RETURN)));
  const { moves } = compiledLinkedSteps(design(true, false, START));
  assert.deepEqual(
    moves,
    compiledLinkedSteps(design(false, false, START)).moves,
  );
  assert.ok(deliveredUnitRelease());
  assert.ok(
    postingOperationReaderFloors(deliveredUnitAuthored() as never).includes(
      LINKED_STEP_STOCK_OPERATION_READER,
    ),
  );
  assert.ok(
    !postingOperationReaderFloors(base as never).includes(
      LINKED_STEP_STOCK_OPERATION_READER,
    ),
  );
});
