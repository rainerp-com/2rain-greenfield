// STORAGE-RETIRE-2 (review F3): a write through the real semantic operation
// gateway and the generic interpreter, on the live release the harness's
// scope points at. The database check may admit an option a refused change
// added; this is how a person's form, the API, imports, workflows and AI tools
// write, so it is where the application's own refusal is asserted.
import { randomUUID } from 'node:crypto';

import { PostgresModuleRuntimeInterpreter } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { TrustedActorEnvelopeIssuer } from '../../packages/postgres-provider/src/trust/trusted-actor-envelope.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  CURRENT_POLICY_DECISION_VERSION,
  type CurrentPolicyGateway,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  SemanticOperationGateway,
  SemanticOperationMediationAuthority,
  type SemanticOperationResultEnvelope,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { FIXTURE_IDS } from '../fixtures/g2/module-conformance/definitions.js';
import type { Harness } from './module-storage-retire-harness.js';

const allow: CurrentPolicyGateway = {
  async authorize() {
    return {
      decision: 'ALLOW' as const,
      decisionVersion: CURRENT_POLICY_DECISION_VERSION,
      policyVersion: 'storage-retire-gateway/v1',
    };
  },
  async readCurrentVersion() {
    return { policyVersion: 'storage-retire-gateway/v1' };
  },
};

function humanActorIssuer(): TrustedActorEnvelopeIssuer {
  return new TrustedActorEnvelopeIssuer({
    async resolve(context) {
      return {
        approvingHumanId: null,
        delegation: null,
        executionPrincipal: { kind: 'HUMAN', principalId: context.principalId },
        initiatingHumanId: context.principalId,
        subject: null,
      };
    },
  });
}

/** Invoke one operation of the fixture module as the harness's author. */
export async function gatewayOperation(
  harness: Harness,
  localId: string,
  input: Record<string, unknown>,
): Promise<SemanticOperationResultEnvelope> {
  const { tenantId, environmentId, principalId } = harness.context;
  const entry = new AuthenticatedRequestRuntimeEntryAdapter(
    new AuthenticatedRequestEntryAdapter(async () => ({
      environmentId,
      principalId,
      tenantId,
    })),
    new PostgresRequestRuntimeViewService(harness.runtime),
    allow,
  );
  const view: RequestRuntimeView = await entry.run(
    {},
    async (issued) => issued,
  );
  const mediation = new SemanticOperationMediationAuthority();
  const gateway = new SemanticOperationGateway(
    allow,
    new PostgresModuleRuntimeInterpreter(harness.runtime, humanActorIssuer()),
    mediation,
  );
  const operationId = `${FIXTURE_IDS.namespace}:operation.${localId}`;
  const confirmationRequired = (
    view.projections.operation.payload as {
      operations: Array<{ confirmation: string; operationId: string }>;
    }
  ).operations.some(
    (candidate) =>
      candidate.operationId === operationId &&
      candidate.confirmation === 'humanRequired',
  );
  return gateway.invoke(
    view,
    {
      confirmationGrant: confirmationRequired
        ? mediation.issueConfirmationGrant(
            view,
            operationId,
            input as ImmutableJsonValue,
          )
        : null,
      idempotencyKey: randomUUID(),
      input,
      operationId,
      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
    },
    mediation.issueInvocation(view, 'API'),
  );
}

/** A parent record and a role on it with the given option, through the
 *  gateway. */
export async function createRoleThroughGateway(
  harness: Harness,
  option: string,
): Promise<SemanticOperationResultEnvelope> {
  const parentId = randomUUID();
  await gatewayOperation(harness, 'master_create', {
    recordId: parentId,
    relations: {},
    values: {
      [`${FIXTURE_IDS.namespace}:field.master_name`]: 'Gateway parent',
      [`${FIXTURE_IDS.namespace}:field.master_number`]: `R-${randomUUID()}`,
    },
  });
  return gatewayOperation(harness, 'master_role_create', {
    recordId: randomUUID(),
    relations: {
      [`${FIXTURE_IDS.namespace}:relation.master_role_parent`]: parentId,
    },
    values: { [FIXTURE_IDS.fieldIds.childRole]: option },
  });
}
