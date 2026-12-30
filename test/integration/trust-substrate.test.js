"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const contracts_js_1 = require("../../packages/platform-runtime/src/trust/contracts.js");
const trusted_actor_envelope_js_1 = require("../../packages/postgres-provider/src/trust/trusted-actor-envelope.js");
const tenantId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const environmentId = 'a1000000-0000-4000-8000-000000000001';
const humanId = 'aa000000-0000-4000-8000-000000000001';
const agentId = 'aa000000-0000-4000-8000-000000000002';
const automationId = 'aa000000-0000-4000-8000-000000000003';
const systemId = 'aa000000-0000-4000-8000-000000000004';
const approvingHumanId = 'aa000000-0000-4000-8000-000000000005';
const delegationId = 'aa000000-0000-4000-8000-000000000006';
const identities = new Map([
    ['human', identity(humanId)],
    ['agent', identity(agentId)],
    ['automation', identity(automationId)],
    ['system', identity(systemId)],
]);
(0, node_test_1.default)('trusted actor envelopes preserve distinct execution and delegation identities', async () => {
    const contexts = await Promise.all([...identities.keys()].map((session) => issueContext(session)));
    const attributionByPrincipal = new Map([
        [humanId, attribution('HUMAN', humanId)],
        [
            agentId,
            attribution('AGENT', agentId, {
                approvingHumanId,
                delegation: {
                    delegatedTo: { kind: 'AGENT', principalId: agentId },
                    delegatingPrincipal: { kind: 'HUMAN', principalId: humanId },
                    delegationId,
                },
                initiatingHumanId: humanId,
                subject: { kind: 'HUMAN', principalId: humanId },
            }),
        ],
        [automationId, attribution('AUTOMATION', automationId)],
        [systemId, attribution('SYSTEM', systemId)],
    ]);
    const issuer = new trusted_actor_envelope_js_1.TrustedActorEnvelopeIssuer({
        async resolve(context) {
            const attribution = attributionByPrincipal.get(context.principalId);
            if (!attribution)
                throw new Error('fixture attribution missing');
            return attribution;
        },
    });
    const envelopes = await Promise.all(contexts.map((context) => issuer.issue(context)));
    strict_1.default.deepEqual(envelopes.map(({ actor }) => actor.executionPrincipal.kind), ['HUMAN', 'AGENT', 'AUTOMATION', 'SYSTEM']);
    for (const [index, envelope] of envelopes.entries()) {
        (0, trusted_actor_envelope_js_1.assertTrustedActorEnvelope)(envelope);
        strict_1.default.equal(envelope.principalId, contexts[index]?.principalId);
        strict_1.default.equal(envelope.actor.executionPrincipal.principalId, contexts[index]?.principalId);
        strict_1.default.equal(Object.isFrozen(envelope), true);
        strict_1.default.equal(Object.isFrozen(envelope.actor), true);
    }
    strict_1.default.deepEqual(envelopes[1]?.actor, {
        approvingHumanId,
        delegation: {
            delegatedTo: { kind: 'AGENT', principalId: agentId },
            delegatingPrincipal: { kind: 'HUMAN', principalId: humanId },
            delegationId,
        },
        executionPrincipal: { kind: 'AGENT', principalId: agentId },
        initiatingHumanId: humanId,
        subject: { kind: 'HUMAN', principalId: humanId },
    });
    strict_1.default.notDeepEqual(envelopes[2]?.actor.executionPrincipal, {
        kind: 'HUMAN',
        principalId: humanId,
    });
    strict_1.default.notDeepEqual(envelopes[3]?.actor.executionPrincipal, {
        kind: 'HUMAN',
        principalId: humanId,
    });
    const forged = {
        environmentId,
        principalId: humanId,
        requestId: 'aa000000-0000-4000-8000-000000000099',
        tenantId,
    };
    await strict_1.default.rejects(issuer.issue(forged), /must be issued by AuthenticatedRequestEntryAdapter/);
    const mismatchIssuer = new trusted_actor_envelope_js_1.TrustedActorEnvelopeIssuer({
        async resolve() {
            return attribution('HUMAN', humanId);
        },
    });
    await strict_1.default.rejects(mismatchIssuer.issue(contexts[1]), /must match the issued request context/);
});
(0, node_test_1.default)('classified evidence redacts secret and sensitive values before persistence shapes exist', () => {
    const sensitiveFixtureValue = 'g2-sensitive-fixture-value';
    const secretFixtureValue = 'g2-secret-fixture-value';
    const metadata = (0, contracts_js_1.redactEvidenceMetadata)({
        credentialMaterial: {
            classification: 'SECRET',
            value: secretFixtureValue,
        },
        internalRoute: { classification: 'INTERNAL', value: 'master-fixture' },
        personalContact: {
            classification: 'SENSITIVE',
            value: sensitiveFixtureValue,
        },
        publicSource: { classification: 'PUBLIC', value: 'integration-test' },
    });
    strict_1.default.deepEqual(metadata, {
        credentialMaterial: {
            classification: 'SECRET',
            representation: 'REDACTED',
        },
        internalRoute: {
            classification: 'INTERNAL',
            representation: 'VALUE',
            value: 'master-fixture',
        },
        personalContact: {
            classification: 'SENSITIVE',
            representation: 'REDACTED',
        },
        publicSource: {
            classification: 'PUBLIC',
            representation: 'VALUE',
            value: 'integration-test',
        },
    });
    strict_1.default.doesNotMatch(JSON.stringify(metadata), /g2-(?:secret|sensitive)/);
    const changes = (0, contracts_js_1.redactBusinessChanges)([
        {
            classification: 'PUBLIC',
            fieldId: 'displayName',
            newState: { state: 'VALUE', value: 'new' },
            oldState: { state: 'VALUE', value: 'old' },
        },
        {
            classification: 'INTERNAL',
            fieldId: 'optionalCode',
            newState: { state: 'VALUE', value: 'A-1' },
            oldState: { state: 'ABSENT' },
        },
        {
            classification: 'PUBLIC',
            fieldId: 'nickname',
            newState: { state: 'CLEARED' },
            oldState: { state: 'VALUE', value: 'before' },
        },
        {
            classification: 'SECRET',
            fieldId: 'credentialMaterial',
            newState: { state: 'VALUE', value: secretFixtureValue },
            oldState: { state: 'VALUE', value: sensitiveFixtureValue },
        },
    ]);
    strict_1.default.deepEqual(changes[1]?.oldState, { state: 'ABSENT' });
    strict_1.default.deepEqual(changes[2]?.newState, { state: 'CLEARED' });
    strict_1.default.deepEqual(changes[3]?.oldState, {
        classification: 'SECRET',
        representation: 'REDACTED',
        state: 'VALUE',
    });
    strict_1.default.doesNotMatch(JSON.stringify(changes), /g2-(?:secret|sensitive)/);
});
(0, node_test_1.default)('compiled O0 is the single lifecycle authority and the superseded service is absent', () => {
    strict_1.default.equal((0, node_fs_1.existsSync)((0, node_path_1.resolve)('packages/platform-runtime/src/trust/lifecycle-service.ts')), false);
    const decision = (0, node_fs_1.readFileSync)((0, node_path_1.resolve)('docs/decisions/ADR-0010-lifecycle-audit-correction-and-recovery.md'), 'utf8');
    strict_1.default.match(decision, /compiled O0 archive\/restore path through `SemanticOperationGateway` is\s+the sole generic lifecycle executor/);
});
function identity(principalId) {
    return { environmentId, principalId, tenantId };
}
async function issueContext(session) {
    const entry = new request_context_js_1.AuthenticatedRequestEntryAdapter(async (request) => {
        const fixtureSession = request.headers?.authorization;
        return typeof fixtureSession === 'string'
            ? (identities.get(fixtureSession) ?? null)
            : null;
    });
    return entry.enter({ headers: { authorization: session } });
}
function attribution(kind, principalId, overrides = {}) {
    return {
        approvingHumanId: null,
        delegation: null,
        executionPrincipal: { kind, principalId },
        initiatingHumanId: null,
        subject: null,
        ...overrides,
    };
}
