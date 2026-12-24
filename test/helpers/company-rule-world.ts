/**
 * COMPANY-RULES-1 slice 2: customer A of the owner's example, whole. Hires are
 * for a client, in a currency; a loader can be booked, and not while it is in
 * service; an Extra charge is billed from its first stage by a button of the
 * invoice that collects. Every part is A's own customization, drafted by the
 * change kinds an owner uses; the words are of the tests only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

import type { renderSurfaceRuntimeWithData } from '../../apps/web/src/surface-runtime.js';
import { submitSurfaceRuntimeIntent } from '../../apps/web/src/surface-runtime.js';
import { bookingRuleTargets } from '../../packages/customization/src/booking-rules.js';
import * as customization from '../../packages/customization/src/index.js';
import { compileLogicBlock } from '../../packages/postgres-provider/src/logic-block-compile.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type LinkedStepPreview,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, type AgentWorld } from '../agent/agent-world.js';
import { BILLABLE, billableTypes } from './billable-fixture.js';
import {
  CHARGE,
  cleaningRule,
  HIRE,
  HIRE_LOADER,
  HOURS,
  hireBase,
  hireDesign,
  hireRelease,
  LOADER,
  NEEDS_SERVICE,
  proposed,
  type Row,
} from './company-rule-fixture.js';

const id = (local: string) => `northstar.app:${local}`;
const f = (local: string) => id(`field.custom_${local}`);
const rel = (local: string) => id(`relation.custom_${local}`);
export const RAISE_OP = id('operation.custom_hire_extra_charge_generate');
export const COLLECT_OP = id('operation.custom_invoice_collect_generate');
export const IN_SERVICE = id('state.custom_loader_in_service');

type Patch = customization.CustomizationPatch;
const links = (owner: string, label: string, target: string) => ({
  kind: 'addLink',
  entity: owner,
  label,
  target,
});

/** `hireDesign`, with a client, a currency and a stage to bill from. */
function billedHires(): Patch[] {
  return hireDesign().flatMap((patch) => {
    const one = structuredClone(patch) as unknown as Row;
    if (
      one.kind === 'addRecordType' &&
      (one.label === 'Hire' || one.label === 'Extra charge')
    ) {
      (one.fields as Row[]).push({ label: 'Currency', type: 'currency' });
      const own = one.label === 'Hire' ? HIRE : CHARGE;
      // For `hoursFromTheMeter`: customers of one database share a table.
      if (own === HIRE)
        for (const label of ['Hours entered', 'Hours at the end'])
          (one.fields as Row[]).push({ label, type: 'decimal', scale: 1 });
      return [one, links(own, 'Client', BILLABLE.client)] as never[];
    }
    // A loader has a third stage in which it can be booked, and a second one in
    // which it cannot, with a way of its own from there into service.
    if (one.kind === 'declareLifecycle' && one.entity === LOADER) {
      (one.states as Row[]).push({ label: 'On hire' }, { label: 'In repair' });
      (one.transitions as Row[]).push(
        { from: 'Ready', to: 'On hire', label: 'Send out' },
        { from: 'Ready', to: 'In repair', label: 'Break down' },
        { from: 'In repair', to: 'In service', label: 'Parts arrived' },
      );
      return [one] as never[];
    }
    // A hire that has its loader by a step of its own, and one that is called
    // off: what it has it then lets go of, whatever a rule there answers.
    if (one.kind === 'declareLifecycle' && one.entity === HIRE) {
      (one.states as Row[]).push({ label: 'On site' }, { label: 'Called off' });
      (one.transitions as Row[]).push(
        { from: 'Out', to: 'On site', label: 'Take to site' },
        { from: 'On site', to: 'Called off', label: 'Call off', cancels: true },
        { from: 'On site', to: 'Returned', label: 'Bring back' },
      );
      return [one] as never[];
    }
    if (one.kind === 'declareDocumentGeneration') {
      const target = one.target as { header: Row[] };
      target.header.push(
        { from: f('hire_currency'), to: f('extra_charge_currency') },
        { from: rel('hire_client'), to: rel('extra_charge_client') },
      );
      return [
        {
          kind: 'declareLifecycle',
          entity: CHARGE,
          initial: 'To bill',
          states: [{ label: 'To bill' }, { label: 'Dropped' }],
          transitions: [{ from: 'To bill', to: 'Dropped', label: 'Drop' }],
        },
        one,
      ] as never[];
    }
    return [one] as never[];
  });
}

/** The stages in which nobody can book a loader, as an owner says it. */
function bookedLoaders(before: readonly Patch[]): Patch[] {
  const more: Patch[] = [];
  const now = () => {
    const applied = customization.applyCustomizationPatches(hireBase(), [
      ...before,
      ...more,
    ]);
    assert.equal(
      applied.status,
      'applied',
      JSON.stringify(applied).slice(0, 900),
    );
    return (applied as { authored: Row }).authored as never;
  };
  const resource = customization.draftBookableResource(
    customization.bookableResourceTargets(now()),
    {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId: LOADER },
    },
  );
  const slot = customization.draftBookingSlot(
    customization.bookableResourceTargets(now()),
    customization.bookingOwnerTargets(now()),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: HIRE,
        resourceEntityId: LOADER,
        role: 'loader',
        roleLabel: 'Loader',
        fulfilment: 'tracked',
        maxBackdateDays: 2,
      },
    },
    [resource],
  );
  more.push(resource as Patch, slot as Patch);
  more.push(
    customization.draftResourceBlock(bookingRuleTargets(now()), {
      kind: 'declareResourceBlock',
      resourceBlock: {
        action: 'declare',
        resourceEntity: LOADER,
        fieldId: id('derived_state_field.machine.custom_loader'),
        values: [IN_SERVICE, id('state.custom_loader_in_repair')],
      },
    }) as Patch,
  );
  return more;
}

const collectCharges = {
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label: 'Collect billable',
  source: BILLABLE.invoice,
  target: {
    kind: 'collect',
    period: { from: f('invoice_period_from'), to: f('invoice_period_to') },
    sources: [
      {
        entity: CHARGE,
        counterparty: rel('extra_charge_client'),
        currency: { fieldId: f('extra_charge_currency') },
        states: [id('state.custom_extra_charge_to_bill')],
        earned: f('extra_charge_charged_on'),
        quantity: { fieldId: f('extra_charge_quantity') },
        price: { fieldId: f('extra_charge_price') },
        roleId: 'northstar.ledger:role.revenue',
        copy: [{ from: f('extra_charge_name'), to: f('invoice_lines_item') }],
      },
    ],
  },
} as unknown as Patch;

const set = (patches: readonly Patch[]) =>
  ({ kind: 'changeSet', patches }) as unknown as Patch;

/** A's own application, in the changes an owner would send, without a rule. */
export function customerAChanges(): readonly Patch[] {
  const client = billableTypes()[0] as unknown as Patch;
  const hires = billedHires();
  const design = [client, set(hires.slice(0, 7)), set(hires.slice(7))];
  const toSite = {
    kind: 'addLinkedStep',
    entity: HIRE,
    action: 'Take to site',
    link: HIRE_LOADER,
    operation: NEEDS_SERVICE,
  } as unknown as Patch;
  return [...design, set([...bookedLoaders(design), toSite]), collectCharges];
}

/**
 * A's whole application with these changes, compiled once and installed as it
 * is, the rules' programs compiled as drafting compiles them.
 */
export function customerARelease(
  extra: readonly unknown[],
  own: readonly Patch[] = customerAChanges(),
) {
  const applied = customization.applyCustomizationPatches(hireBase(), [
    ...own,
    ...extra.map((change) => {
      const { kind, block } = change as { kind: string; block: Row };
      return kind === 'saveLogicBlock'
        ? {
            kind,
            block: {
              ...block,
              compiled: {
                executable: compileLogicBlock(block as never).executable,
              },
            },
          }
        : change;
    }),
  ] as Patch[]);
  assert.equal(
    applied.status,
    'applied',
    JSON.stringify(applied).slice(0, 900),
  );
  const { authored } = applied as { authored: Row };
  return { authored, compiled: hireRelease(authored) };
}

/** “Returned” asks for the hours at the end, and a calculation works out Hours
 * used from them: the action itself then changes what the rule has read. (An
 * action gets a value to enter with an approval, which is taken off again.) */
export function hoursFromTheMeter(): readonly unknown[] {
  const port = (key: string) => ({
    key,
    label: key,
    type: 'integer',
    optional: true,
  });
  const reads = (key: string, field: string) => ({
    port: key,
    fieldId: f(field),
    decimals: 1,
  });
  const approval = {
    kind: 'requireApproval',
    entity: HIRE,
    action: 'Returned',
  };
  return [
    { ...approval, argumentFields: [f('hire_hours_at_the_end')] },
    { ...approval, required: false },
    {
      kind: 'saveLogicBlock',
      block: {
        logicBlockId: 'hours-used',
        label: 'Hours used',
        description: 'The hours at the end, or those entered before.',
        inputs: [port('entered'), port('end')],
        outputs: [{ key: 'hours', label: 'hours', type: 'integer' }],
        body: 'return { hours: input.end ?? input.entered ?? 0 };',
        examples: [
          {
            label: 'at the end',
            input: { entered: 2490, end: 2510 },
            output: { hours: 2510 },
          },
          {
            label: 'nothing yet',
            input: { entered: null, end: null },
            output: { hours: 0 },
          },
        ],
        uses: [
          {
            entityId: HIRE,
            inputs: [
              reads('entered', 'hire_hours_entered'),
              reads('end', 'hire_hours_at_the_end'),
            ],
            sets: [
              { port: 'hours', fieldId: HOURS, when: 'always', decimals: 1 },
            ],
            guards: [],
          },
        ],
      },
    },
  ];
}

/** A second rule, on the action that calls a hire off. */
export const callOffRule = () =>
  cleaningRule({
    steps: [
      proposed('late', NEEDS_SERVICE, {
        relationId: HIRE_LOADER,
        operationKind: 'move',
      }),
    ],
    block: { logicBlockId: 'call-off-rule', label: 'Call off rule' },
    use: {
      proposes: {
        transitionId: id('transition.custom_hire_call_off'),
        position: 1,
        steps: [
          proposed('late', NEEDS_SERVICE, {
            relationId: HIRE_LOADER,
            operationKind: 'move',
          }),
        ],
      },
    },
  });

/** A third rule, whose move brings a loader out of service again. */
export const bringBackRule = () => {
  const steps = [
    proposed('free', id('operation.custom_loader_action_service_done'), {
      relationId: HIRE_LOADER,
      operationKind: 'move',
    }),
  ];
  return cleaningRule({
    steps,
    block: { logicBlockId: 'bring-back-rule', label: 'Bring back rule' },
    use: {
      proposes: {
        transitionId: id('transition.custom_hire_bring_back'),
        position: 1,
        steps,
      },
    },
  });
};

type Runtime = {
  readonly entry: {
    run<T>(headers: object, run: (view: never) => Promise<T>): Promise<T>;
  };
  readonly operationGateway: unknown;
  readonly operationMediation: unknown;
  readonly queryGateway: unknown;
};
export interface Prepared {
  readonly review: LinkedStepPreview;
  readonly input?: Record<string, ImmutableJsonValue>;
  readonly grant?: string;
}

/** The presses, pages and tables of one customer of these tests. */
export function hirePresses(
  runtime: Runtime,
  world: AgentWorld,
  pool: Pool,
  tenantId: string,
) {
  const headers = { headers: { cookie: 'northstar-demo-actor=manager' } };
  const gateways = {
    queryGateway: runtime.queryGateway,
    operationGateway: runtime.operationGateway,
    operationMediation: runtime.operationMediation,
  } as Parameters<typeof renderSurfaceRuntimeWithData>[2];
  const run = <T>(
    act: (
      view: Parameters<typeof renderSurfaceRuntimeWithData>[0],
    ) => Promise<T>,
  ) => runtime.entry.run(headers, act as never) as Promise<T>;
  const mediation = gateways.operationMediation;
  const review = (
    operationId: string,
    recordId: string,
    company = COMPANY as string,
    entered?: Record<string, ImmutableJsonValue>,
  ): Promise<Prepared> =>
    run((view) =>
      gateways.operationGateway.prepareMoveReview(
        view as never,
        mediation.issueInvocation(view as never, 'UI'),
        operationId,
        recordId,
        company,
        entered,
      ),
    );
  const confirm = async (
    operationId: string,
    prepared: Prepared,
    idempotencyKey: string = randomUUID(),
  ) => {
    try {
      const result = await run((view) =>
        gateways.operationGateway.invoke(
          view as never,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: prepared.input ?? null,
            idempotencyKey,
            confirmationGrant: prepared.grant ?? null,
          },
          mediation.issueInvocation(view as never, 'UI'),
        ),
      );
      return { outcome: 'done', result, why: undefined };
    } catch (error) {
      const { code, details, cause } = error as {
        code?: string;
        details?: { reason?: string; message?: string };
        cause?: Error;
      };
      return {
        outcome: `${String(code)}${details?.reason ? `:${details.reason}` : ''}`,
        why: details?.message ?? cause?.message ?? (error as Error).message,
      };
    }
  };
  const url = (local: string, recordId: string) =>
    `/?surface=${encodeURIComponent(id(`surface.${local}_detail`))}&record=${recordId}&${encodeURIComponent(id(`parameter.${local}_get_legal_entity_scope`))}=${COMPANY}`;
  /** The page a person gets when they press an action, and its yes. */
  const page = async (local: string, operationId: string, recordId: string) => {
    const press = (fields: Record<string, string>) =>
      run((view) =>
        submitSurfaceRuntimeIntent(
          view,
          url(local, recordId),
          fields,
          gateways,
        ),
      );
    const { revision } = await world.read(local, recordId);
    const shown = await press({
      operationId,
      recordId,
      expectedRevision: String(revision),
      idempotencyKey: randomUUID(),
    });
    const text = shown.html
      .replaceAll(/<[^>]+>/gu, ' ')
      .replaceAll('&quot;', '"')
      .replaceAll(/\s+/gu, ' ');
    return {
      ...shown,
      text,
      confirm: () =>
        press(
          Object.fromEntries(
            Array.from(
              shown.html.matchAll(
                /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
              ),
              (m) => [m[1]!, m[2]!.replaceAll('&quot;', '"')],
            ),
          ),
        ),
    };
  };
  const stage = async (local: string, recordId: string) =>
    String(
      (await world.read(local, recordId)).values[
        id(`derived_state_field.machine.${local}`)
      ],
    ).slice(id(`state.${local}_`).length);
  /** Every charge raised from a hire, also an archived one. */
  const raised = async (hireId: string) =>
    (
      await pool.query<{ id: string }>(
        `SELECT target_record_id::text AS id FROM platform.docgen_raised_records
          WHERE tenant_id=$1 AND source_record_id=$2 AND released_at IS NULL ORDER BY 1`,
        [tenantId, hireId],
      )
    ).rows.map((row) => row.id);
  /** What the press wrote about each rule's step into the hire's history. */
  const history = async (hireId: string) =>
    (
      await pool.query<{ value: Row }>(
        `SELECT c.value#>'{newState,value}' AS value
           FROM platform.trust_business_change_documents d, jsonb_array_elements(d.changes) c(value)
          WHERE d.tenant_id=$1 AND d.changes::text LIKE '%rule%' AND c.value#>'{newState,value,rule}' IS NOT NULL
            AND d.record_id::text=$2 ORDER BY d.revision`,
        [tenantId, hireId],
      )
    ).rows.map((row) => row.value);
  return { run, gateways, review, confirm, page, stage, raised, history, url };
}
