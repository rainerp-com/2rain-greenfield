"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PUBLISH-RETRY-1: a leftover is recognised by proof from the change
 * documents, never by a name pattern or by age. One case for each way a
 * record a person made (or anyone else touched) could look like a leftover.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const verification_leftovers_js_1 = require("../../packages/postgres-provider/src/verification-leftovers.js");
const VERIFIER = '00000000-0000-4000-8000-00000000000a';
const PERSON = '00000000-0000-4000-8000-00000000000b';
const R = '00000000-0000-4000-8000-0000000000f1';
const ABANDONED = '00000000-0000-4000-8000-0000000000f2';
const LIVE = '00000000-0000-4000-8000-0000000000f3';
const ENTITY = 'northstar.app:entity.item';
let clock = 1_000_000;
function doc(recordId, revision, overrides = {}) {
    clock += 10;
    return {
        recordType: ENTITY,
        recordId,
        revision,
        releaseId: R,
        executionPrincipalKind: 'HUMAN',
        executionPrincipalId: VERIFIER,
        subjectPrincipalId: null,
        initiatingHumanId: VERIFIER,
        approvingHumanId: null,
        delegationId: null,
        archives: false,
        legalEntityId: null,
        at: String(clock),
        ...overrides,
    };
}
const classify = (documents, candidates = [R]) => (0, verification_leftovers_js_1.classifyLeftovers)(documents, {
    principalId: VERIFIER,
    candidateReleaseIds: new Set(candidates),
    releaseId: R,
});
const ids = (records) => records.map((record) => record.recordId);
(0, node_test_1.default)('a record this release verification created and left live is a leftover; archived, it is clean', () => {
    const found = classify([
        doc('live', 1, { legalEntityId: 'company' }),
        doc('live', 2),
        doc('done', 1),
        doc('done', 2, { archives: true }),
    ]);
    strict_1.default.deepEqual(ids(found.leftovers), ['live']);
    strict_1.default.equal(found.leftovers[0].legalEntityId, 'company');
    strict_1.default.deepEqual(found.touched, []);
    strict_1.default.deepEqual(ids(found.proven).sort(), ['done', 'live']);
});
(0, node_test_1.default)('leftovers come back oldest first, the order verification created them', () => {
    const second = doc('second', 1);
    const first = { ...doc('first', 1), at: '5' };
    strict_1.default.deepEqual(ids(classify([second, first]).leftovers), [
        'first',
        'second',
    ]);
});
(0, node_test_1.default)('a record a person created is never a leftover, whatever release it was written under', () => {
    const found = classify([
        doc('mine', 1, { executionPrincipalId: PERSON, initiatingHumanId: PERSON }),
    ]);
    strict_1.default.deepEqual(found, { leftovers: [], touched: [], proven: [], attempted: false }, 'a record a person created was taken for a leftover');
});
(0, node_test_1.default)('a record the verification identity wrote under a live (admitted) release is never a leftover', () => {
    // The caller passes only releases with neither admission nor evidence.
    const found = classify([doc('seeded', 1, { releaseId: LIVE })]);
    strict_1.default.deepEqual(found, {
        leftovers: [],
        touched: [],
        proven: [],
        attempted: false,
    });
});
(0, node_test_1.default)('a record verification created that a person changed afterwards is touched, not a leftover', () => {
    const found = classify([
        doc('edited', 1),
        doc('edited', 2, {
            executionPrincipalId: PERSON,
            initiatingHumanId: PERSON,
        }),
    ]);
    strict_1.default.deepEqual(found.leftovers, [], 'a record a person changed after verification created it was taken for a leftover');
    strict_1.default.deepEqual(ids(found.touched), ['edited']);
    strict_1.default.match(found.touched[0].reason, /someone else/u);
});
(0, node_test_1.default)('a later change by the same principal acting for someone else (subject, approver or delegation) is someone else', () => {
    for (const extra of [
        { subjectPrincipalId: PERSON },
        { approvingHumanId: PERSON },
        { delegationId: PERSON },
        { initiatingHumanId: PERSON },
        { executionPrincipalKind: 'SERVICE' },
    ]) {
        const found = classify([doc('x', 1), doc('x', 2, extra)]);
        strict_1.default.deepEqual(ids(found.touched), ['x'], `a change made for someone else was not taken as touched: ${JSON.stringify(extra)}`);
        strict_1.default.deepEqual(found.leftovers, []);
    }
});
(0, node_test_1.default)('a later change under another release is touched', () => {
    const found = classify([
        doc('moved', 1),
        doc('moved', 2, { releaseId: LIVE }),
    ]);
    strict_1.default.deepEqual(ids(found.touched), ['moved']);
    strict_1.default.match(found.touched[0].reason, /another release/u);
});
(0, node_test_1.default)('a record created twice (a second revision 1 by anyone) is touched', () => {
    const found = classify([
        doc('twice', 1),
        doc('twice', 1, {
            executionPrincipalId: PERSON,
            initiatingHumanId: PERSON,
        }),
    ]);
    strict_1.default.deepEqual(ids(found.touched), ['twice']);
    strict_1.default.deepEqual(found.leftovers, []);
});
(0, node_test_1.default)('a record whose first change was made by someone else and later by verification is touched, never archived', () => {
    const found = classify([
        {
            ...doc('theirs', 1, {
                executionPrincipalId: PERSON,
                initiatingHumanId: PERSON,
            }),
            at: '1',
        },
        doc('theirs', 1),
    ]);
    strict_1.default.deepEqual(found.leftovers, []);
    strict_1.default.deepEqual(ids(found.touched), ['theirs']);
});
(0, node_test_1.default)('an abandoned draft is found by the same rule; archived by a later verification under its own release, it is clean', () => {
    const found = classify([
        doc('old', 1, { releaseId: ABANDONED }),
        doc('cleared', 1, { releaseId: ABANDONED }),
        doc('cleared', 2, { archives: true }), // archived under R
    ], [R, ABANDONED]);
    strict_1.default.deepEqual(ids(found.leftovers), ['old']);
    strict_1.default.equal(found.leftovers[0].releaseId, ABANDONED);
    strict_1.default.deepEqual(found.touched, []);
    strict_1.default.deepEqual(ids(found.proven).sort(), ['cleared', 'old']);
});
(0, node_test_1.default)('an archive by someone else does not make a record clean', () => {
    const found = classify([
        doc('x', 1),
        doc('x', 2, {
            archives: true,
            executionPrincipalId: PERSON,
            initiatingHumanId: PERSON,
        }),
    ]);
    strict_1.default.deepEqual(ids(found.touched), ['x'], 'an archive by someone else was taken for a verification archive');
});
(0, node_test_1.default)('every refusal code of the family maps to a sentence, on the error or its cleanup error', () => {
    for (const [code, sentence] of Object.entries(verification_leftovers_js_1.VERIFICATION_REFUSAL_SENTENCES)) {
        strict_1.default.ok(sentence.length > 40 && /[.]$/u.test(sentence), code);
        strict_1.default.deepEqual((0, verification_leftovers_js_1.explainVerificationRefusal)({ code }), { code, sentence });
        strict_1.default.deepEqual((0, verification_leftovers_js_1.explainVerificationRefusal)({ code: 'OTHER', cleanupError: { code } }), { code, sentence });
        const error = Object.assign(new Error('detail'), { code });
        strict_1.default.equal((0, verification_leftovers_js_1.leadWithVerificationSentence)(error).message, `${sentence} Detail: detail`);
        // Not twice.
        strict_1.default.equal((0, verification_leftovers_js_1.leadWithVerificationSentence)(error).message, `${sentence} Detail: detail`);
    }
    strict_1.default.equal((0, verification_leftovers_js_1.explainVerificationRefusal)(new Error('x')), null);
    strict_1.default.equal((0, verification_leftovers_js_1.explainVerificationRefusal)(null), null);
});
(0, node_test_1.default)('the release-scope lock key is the one withReleaseScopeLock takes', () => {
    strict_1.default.equal((0, verification_leftovers_js_1.releaseScopeLockKey)({ tenantId: 't', environmentId: 'e' }), 'northstar.release-scope:t:e');
});
(0, node_test_1.default)('review M1: a leftover carries the revision of its last change document, the revision its proof saw', () => {
    const found = classify([doc('x', 1), doc('x', 2), doc('x', 3)]);
    strict_1.default.equal(found.leftovers[0].revision, 3, 'a leftover does not carry the revision its proof saw');
});
(0, node_test_1.default)('review H3: the proof a leftover carries changes when any change document is written to it later, and not otherwise', () => {
    const documents = [doc('x', 1), doc('x', 2)];
    const found = classify(documents);
    strict_1.default.equal(found.leftovers[0].documents, (0, verification_leftovers_js_1.changeDocumentsProof)(documents), 'a leftover does not carry the proof of its change documents');
    strict_1.default.equal((0, verification_leftovers_js_1.changeDocumentsProof)([...documents].reverse()), found.leftovers[0].documents, 'the same change documents read in another order changed the proof');
    const edit = doc('x', 3, {
        executionPrincipalId: PERSON,
        initiatingHumanId: PERSON,
        releaseId: LIVE,
    });
    strict_1.default.notEqual((0, verification_leftovers_js_1.changeDocumentsProof)([...documents, edit]), found.leftovers[0].documents, 'a change document written after the proof left the proof unchanged');
    // The same revision written again by someone else (a replayed number).
    strict_1.default.notEqual((0, verification_leftovers_js_1.changeDocumentsProof)([
        documents[0],
        doc('x', 2, { executionPrincipalId: PERSON, at: documents[1].at }),
    ]), found.leftovers[0].documents, 'a change document by someone else at the same revision left the proof unchanged');
});
(0, node_test_1.default)("review H1: a release had an earlier attempt when any change document of a candidate record was written under it, its own or another draft's leftovers it archived", () => {
    strict_1.default.equal(classify([doc('own', 1), doc('own', 2, { archives: true })]).attempted, true, 'its own earlier records were not taken for an earlier attempt');
    strict_1.default.equal(classify([
        doc('theirs', 1, { releaseId: ABANDONED }),
        doc('theirs', 2, { archives: true }), // archived under R
        doc('left', 1, { releaseId: ABANDONED }),
    ], [R, ABANDONED]).attempted, true, "another draft's leftovers an earlier attempt of this release archived were not taken for an earlier attempt");
    strict_1.default.equal(classify([doc('left', 1, { releaseId: ABANDONED })], [R, ABANDONED])
        .attempted, false, 'a first attempt was taken for a retry');
});
