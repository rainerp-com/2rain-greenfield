"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const node_fs_1 = require("node:fs");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const index_js_3 = require("../../packages/compiler/src/index.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const compiler_js_1 = require("../fixtures/g2/party/compiler.js");
const definitions_js_1 = require("../fixtures/g2/module-conformance/definitions.js");
const field_kinds_js_1 = require("../fixtures/g2/module-conformance/field-kinds.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const identity = {
    environmentId: 'c2000000-0000-4000-8000-000000000001',
    principalId: 'c2000000-0000-4000-8000-000000000002',
    tenantId: 'c2000000-0000-4000-8000-000000000003',
};
const FORM_SURFACE = `${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_form`;
const READER_VOCABULARY_IS_THE_CANONICAL_ONE = true;
const policy = {
    async authorize() {
        return {
            decision: 'ALLOW',
            decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: 'field-kind-round-trip/v1',
        };
    },
    async readCurrentVersion() {
        return { policyVersion: 'field-kind-round-trip/v1' };
    },
};
function compileAt(version) {
    const normalized = (0, index_js_2.normalizeApplicationPackage)((0, field_kinds_js_1.everyFieldKindModule)());
    const result = (0, index_js_3.compileApplication)({
        dependencies: [],
        expectedActiveRelease: null,
        kind: 'compilerInput',
        limits: { ...index_js_3.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes: new TextEncoder().encode((0, index_js_2.canonicalize)(normalized)),
        profile: {
            ...index_js_3.MODULE_COMPILER_PROFILE,
            compilerSemanticProfileVersion: version,
            languageVersion: normalized.languageVersion,
            normalizationProfileVersion: normalized.normalizationProfileVersion,
        },
    });
    strict_1.default.equal(result.status, 'compiled', `expected a compile at ${version}: ${JSON.stringify(result.status === 'failed' ? result.diagnostics : [])}`);
    return result;
}
async function viewOf(compiled, transform = (projections) => projections) {
    const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => identity), {
        async load() {
            return {
                environmentId: identity.environmentId,
                pointer: {
                    fence: 1,
                    pointerId: 'c2000000-0000-4000-8000-000000000006',
                },
                projections: transform((0, compiler_js_1.partyRuntimeProjections)(compiled)),
                release: {
                    contentHash: compiled.releaseRoot,
                    releaseId: 'c2000000-0000-4000-8000-000000000007',
                },
                tenantId: identity.tenantId,
            };
        },
    }, policy);
    return entry.run({}, (view) => view);
}
/**
 * One corrupted payload per test, built from the REAL v2 compile so the specimen
 * differs from the admitted one in exactly the property under test. Every other
 * key -- ids, order, option shapes, the surrounding surfaces -- stays valid.
 */
async function viewWithCorruptedForm(corrupt) {
    return viewOf(compileAt(index_js_3.COMPILER_SEMANTIC_PROFILE_V2_VERSION), (projections) => {
        const payload = structuredClone(projections.surface.payload);
        const surface = payload.surfaces.find((entry) => entry.surfaceId === FORM_SURFACE);
        strict_1.default.ok(surface?.fields, 'the v2 payload must carry a form to corrupt');
        corrupt(surface);
        return { ...projections, surface: { ...projections.surface, payload } };
    });
}
function refusal(view) {
    try {
        (0, surface_contract_js_1.readCompiledSurfaceManifest)(view);
    }
    catch (error) {
        strict_1.default.ok(error instanceof surface_contract_js_1.SurfaceProjectionError);
        return error;
    }
    throw new strict_1.default.AssertionError({
        message: 'the reader admitted a payload it must refuse',
    });
}
function formOf(view) {
    const surface = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find((entry) => entry.surfaceId === FORM_SURFACE);
    strict_1.default.ok(surface, 'the reader must return the form surface');
    return surface;
}
function optionsOf(byId, fieldId) {
    const field = byId.get(fieldId);
    strict_1.default.ok(field?.kind === 'enumFieldType', `${fieldId} is not an enum`);
    return field.options;
}
function temporalOf(byId, fieldId) {
    const field = byId.get(fieldId);
    strict_1.default.ok(field, fieldId);
    strict_1.default.ok(field.kind === 'dateFieldType' ||
        field.kind === 'timeFieldType' ||
        field.kind === 'dateTimeFieldType', `${fieldId} is not temporal`);
    return field.temporal;
}
(0, node_test_1.default)('the reader vocabulary is exactly the canonical field-type vocabulary', () => {
    strict_1.default.equal(READER_VOCABULARY_IS_THE_CANONICAL_ONE, true);
    strict_1.default.equal(new Set(surface_contract_js_1.COMPILED_FIELD_KINDS).size, surface_contract_js_1.COMPILED_FIELD_KINDS.length, 'the vocabulary must not repeat a kind');
});
/**
 * The admission half of every refusal below: the untouched v2 payload -- the one
 * the compiler really emitted -- parses, carries a kind for every selected
 * field, and carries options for the enums and nothing else.
 *
 * Without this, each refusal test is satisfied by a reader that refuses
 * everything.
 */
(0, node_test_1.default)('a v2 payload survives the production reader with its kinds and options', async () => {
    const surface = formOf(await viewOf(compileAt(index_js_3.COMPILER_SEMANTIC_PROFILE_V2_VERSION)));
    strict_1.default.ok(surface.fields, 'the reader dropped the compiled field kinds');
    strict_1.default.deepEqual(surface.fields.map((field) => field.fieldId), [...surface.fieldIds]);
    const byId = new Map(surface.fields.map((field) => [field.fieldId, field]));
    strict_1.default.equal(byId.get(field_kinds_js_1.EVERY_KIND_FIELD_IDS.due)?.kind, 'dateFieldType');
    strict_1.default.equal(byId.get(field_kinds_js_1.EVERY_KIND_FIELD_IDS.active)?.kind, 'booleanFieldType');
    strict_1.default.equal(byId.get(field_kinds_js_1.EVERY_KIND_FIELD_IDS.price)?.kind, 'moneyFieldType');
    strict_1.default.equal(byId.get(field_kinds_js_1.EVERY_KIND_FIELD_IDS.weight)?.kind, 'quantityFieldType');
    strict_1.default.equal(optionsOf(byId, field_kinds_js_1.EVERY_KIND_FIELD_IDS.grade).length, 5);
    strict_1.default.equal(optionsOf(byId, field_kinds_js_1.EVERY_KIND_FIELD_IDS.region).length, 6);
    strict_1.default.equal(Object.hasOwn(byId.get(field_kinds_js_1.EVERY_KIND_FIELD_IDS.due) ?? {}, 'options'), false);
    // The discriminants survive the reader too, in both of their values. Read
    // through a narrowing helper: after the type discriminated on kind, `temporal`
    // is not reachable without knowing the kind, which is the point of it.
    strict_1.default.deepEqual(temporalOf(byId, field_kinds_js_1.EVERY_KIND_FIELD_IDS.offsetMoment), {
        precision: 'second',
        timezoneSemantics: 'offsetDateTime',
    });
    strict_1.default.deepEqual(temporalOf(byId, field_kinds_js_1.EVERY_KIND_FIELD_IDS.preciseTime), {
        precision: 'millisecond',
        timezoneSemantics: 'localWallTime',
    });
    strict_1.default.deepEqual(temporalOf(byId, field_kinds_js_1.EVERY_KIND_FIELD_IDS.due), {
        precision: null,
        timezoneSemantics: 'calendarDate',
    });
    strict_1.default.equal(Object.hasOwn(byId.get(field_kinds_js_1.EVERY_KIND_FIELD_IDS.price) ?? {}, 'temporal'), false);
    // Both directions, from the fixture's own ids rather than hand-built ones.
    strict_1.default.equal(byId.get(field_kinds_js_1.EVERY_KIND_FIELD_IDS.active)?.required, false);
    strict_1.default.equal(byId.get(definitions_js_1.FIXTURE_IDS.fieldIds.parentName)?.required, true);
    // Address first appeared in tenant-authored v6. Read that release as well as the historical fixture.
    const authored = 'apps/web/release/app.authored.json';
    const parent = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).application;
    const fieldId = 'northstar.app:field.custom_item_site';
    const candidate = await (0, index_js_1.compileInSandbox)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authored, 'northstar.app:package.application'),
        base: JSON.parse((0, node_fs_1.readFileSync)(authored, 'utf8')),
        tip: (0, index_js_1.serializeRelease)(parent),
        chain: [
            {
                kind: 'addAddressField',
                schemaVersion: 'v6',
                label: 'Site',
                entity: 'northstar.app:entity.item',
                fieldId,
                required: false,
            },
        ],
    });
    strict_1.default.ok(candidate.status === 'compiled', JSON.stringify(candidate));
    const tenantView = await viewOf((0, index_js_1.parseSerializedRelease)(candidate.steps[0].release).compiled);
    const address = (0, surface_contract_js_1.readCompiledSurfaceManifest)(tenantView)
        .surfaces.flatMap((s) => s.fields ?? [])
        .find((f) => f.fieldId === fieldId);
    strict_1.default.equal(address?.kind, 'addressFieldType');
    strict_1.default.deepEqual([
        ...new Set([...surface.fields.map((field) => field.kind), address.kind]),
    ].sort(), [...surface_contract_js_1.COMPILED_FIELD_KINDS].sort(), 'the compiled forms must exercise every kind in the reader vocabulary');
});
/**
 * The refusals for the discriminants the first cut did not carry at all. A
 * temporal kind whose declared domain is missing or unreadable is refused rather
 * than rendered: an enum without options shows a visibly empty choice, but a
 * date-time without its precision and timezone semantics renders a control that
 * looks correct and cannot express the stored value. The silent one is the one
 * that must fail loudly.
 *
 * Each on its own message, because a shared code cannot attribute which check
 * refused.
 */
(0, node_test_1.default)('RED: the reader refuses an unreadable or misplaced temporal domain', async () => {
    const grafted = refusal(await viewWithCorruptedForm((surface) => {
        const price = surface.fields?.find((field) => field.fieldId === field_kinds_js_1.EVERY_KIND_FIELD_IDS.price);
        strict_1.default.ok(price);
        price.temporal = { precision: 'second', timezoneSemantics: 'utcInstant' };
    }));
    strict_1.default.equal(grafted.code, 'INVALID_SURFACE_FIELD');
    strict_1.default.match(grafted.message, /temporal precision that does not belong to kind moneyFieldType/);
    const stripped = refusal(await viewWithCorruptedForm((surface) => {
        const due = surface.fields?.find((field) => field.fieldId === field_kinds_js_1.EVERY_KIND_FIELD_IDS.due);
        strict_1.default.ok(due);
        delete due.temporal;
    }));
    strict_1.default.equal(stripped.code, 'INVALID_SURFACE_FIELD');
    strict_1.default.match(stripped.message, /temporal precision that does not belong to kind dateFieldType/);
    const unknownSemantics = refusal(await viewWithCorruptedForm((surface) => {
        const moment = surface.fields?.find((field) => field.fieldId === field_kinds_js_1.EVERY_KIND_FIELD_IDS.offsetMoment);
        strict_1.default.ok(moment?.temporal);
        moment.temporal.timezoneSemantics = 'floatingLocal';
    }));
    strict_1.default.equal(unknownSemantics.code, 'INVALID_SURFACE_FIELD');
    strict_1.default.match(unknownSemantics.message, /unreadable temporal domain/);
    // `null` precision belongs to `dateFieldType` alone -- a calendar date has no
    // sub-day component. A null on any other temporal kind is a control that would
    // silently pick a 60-second step.
    const nulledPrecision = refusal(await viewWithCorruptedForm((surface) => {
        const moment = surface.fields?.find((field) => field.fieldId === field_kinds_js_1.EVERY_KIND_FIELD_IDS.offsetMoment);
        strict_1.default.ok(moment?.temporal);
        moment.temporal.precision = null;
    }));
    strict_1.default.equal(nulledPrecision.code, 'INVALID_SURFACE_FIELD');
    strict_1.default.match(nulledPrecision.message, /temporal precision that kind dateTimeFieldType cannot carry/);
    const datedPrecision = refusal(await viewWithCorruptedForm((surface) => {
        const due = surface.fields?.find((field) => field.fieldId === field_kinds_js_1.EVERY_KIND_FIELD_IDS.due);
        strict_1.default.ok(due?.temporal);
        due.temporal.precision = 'second';
    }));
    strict_1.default.equal(datedPrecision.code, 'INVALID_SURFACE_FIELD');
    strict_1.default.match(datedPrecision.message, /temporal precision that kind dateFieldType cannot carry/);
});
/**
 * The pairing, one control per mapping, each varying ONLY the spelling.
 *
 * This is the finding a review had to catch because nothing here could: the
 * first cut bound `precision` to the kind and checked `timezoneSemantics` for
 * membership in the union of all four spellings, so a valid-but-wrong pair was
 * admitted and the renderer then chose its control from `kind` alone. Every
 * negative control this file already had -- unknown spellings, missing
 * `temporal`, temporal on a non-temporal kind, misplaced precision -- passes
 * against that defect, because none of them varies a spelling that is valid
 * somewhere else.
 *
 * Each specimen keeps precision, kind, ids and order exactly as the compiler
 * emitted them and moves one word.
 */
(0, node_test_1.default)('RED: the reader refuses a timezone spelling its kind cannot carry', async () => {
    const cases = [
        [field_kinds_js_1.EVERY_KIND_FIELD_IDS.due, 'dateFieldType', 'utcInstant'],
        [field_kinds_js_1.EVERY_KIND_FIELD_IDS.preciseTime, 'timeFieldType', 'calendarDate'],
        [field_kinds_js_1.EVERY_KIND_FIELD_IDS.offsetMoment, 'dateTimeFieldType', 'localWallTime'],
    ];
    for (const [fieldId, kind, wrongSpelling] of cases) {
        const error = refusal(await viewWithCorruptedForm((surface) => {
            const field = surface.fields?.find((entry) => entry.fieldId === fieldId);
            strict_1.default.ok(field?.temporal, fieldId);
            field.temporal.timezoneSemantics = wrongSpelling;
        }));
        strict_1.default.equal(error.code, 'INVALID_SURFACE_FIELD', fieldId);
        strict_1.default.match(error.message, new RegExp(`timezone semantics ${wrongSpelling} that kind ${kind} cannot carry`), fieldId);
    }
});
/**
 * The admission twin for the three above: refusing all three is otherwise
 * satisfied by a reader that refuses every temporal field.
 *
 * `dateTimeFieldType` is the only kind with two legal spellings, so it is the
 * only place the twin can vary, and the fixture carries one field of each.
 */
(0, node_test_1.default)('the reader admits both spellings a date-time may legally carry', async () => {
    const surface = formOf(await viewOf(compileAt(index_js_3.COMPILER_SEMANTIC_PROFILE_V2_VERSION)));
    const byId = new Map((surface.fields ?? []).map((f) => [f.fieldId, f]));
    strict_1.default.deepEqual([
        temporalOf(byId, definitions_js_1.FIXTURE_IDS.fieldIds.parentUtcInstant),
        temporalOf(byId, field_kinds_js_1.EVERY_KIND_FIELD_IDS.offsetMoment),
    ], [
        { precision: 'millisecond', timezoneSemantics: 'utcInstant' },
        { precision: 'second', timezoneSemantics: 'offsetDateTime' },
    ]);
});
(0, node_test_1.default)('RED: the reader refuses a field that does not declare whether it is required', async () => {
    const missing = refusal(await viewWithCorruptedForm((surface) => {
        strict_1.default.ok(surface.fields?.[0]);
        delete surface.fields[0].required;
    }));
    strict_1.default.equal(missing.code, 'INVALID_SURFACE_FIELD');
    strict_1.default.match(missing.message, /does not declare whether it is required/);
    const notABoolean = refusal(await viewWithCorruptedForm((surface) => {
        strict_1.default.ok(surface.fields?.[0]);
        surface.fields[0].required = 'true';
    }));
    strict_1.default.equal(notABoolean.code, 'INVALID_SURFACE_FIELD');
    strict_1.default.match(notABoolean.message, /does not declare whether it is required/);
});
/**
 * The absence twin. A reader that invented `textFieldType` for a payload the
 * compiler never described would render a form that looks right and is a lie
 * about what the compiler said.
 *
 * REPOINTED TO v1 BY `profile-v2-adoption`. This read the adopted constant, and
 * its own title claimed "the shape every recorded release actually has".
 * Adoption made the adopted profile the one that DOES emit field kinds, so read
 * through the constant this became the same subject as the presence tests above
 * and would have proved nothing about absence at all.
 *
 * Pinned to v1 literally, and the sentence about recorded releases stays exactly
 * true of it: lineage entries 0-8 are recorded under v0/v1 and carry no `fields`
 * key. Entry 9, minted by this packet, is the first that does. Both halves of
 * the round trip are therefore live -- presence at v2, absence at v1 -- which is
 * what keeps the reader discriminating rather than merely permissive.
 */
(0, node_test_1.default)('an absent field list stays absent through the reader at a pre-v2 profile', async () => {
    // Which of the two profiles this file exercises is the one a real request
    // actually serves. Without this the file proves the reader handles presence
    // and absence correctly while saying nothing about which it will meet.
    // LIST-SEARCH-1 adopted v4, which keeps everything v2 emits (append-only).
    strict_1.default.ok((0, index_js_3.compilerSemanticProfileAtLeast)(index_js_3.ADOPTED_COMPILER_SEMANTIC_PROFILE_VERSION, index_js_3.COMPILER_SEMANTIC_PROFILE_V2_VERSION), 'the presence half is the shipped half; absence below is the historical one');
    const manifest = (0, surface_contract_js_1.readCompiledSurfaceManifest)(await viewOf(compileAt(index_js_3.COMPILER_SEMANTIC_PROFILE_V1_VERSION)));
    strict_1.default.ok(manifest.surfaces.length > 0);
    for (const surface of manifest.surfaces) {
        strict_1.default.equal(Object.hasOwn(surface, 'fields'), false, `${surface.surfaceId}: the reader invented field kinds the projection never emitted`);
    }
});
/**
 * `U5b`'s round-1 defect, one layer up. `parseSurface` builds a fresh object
 * from the keys it recognises, so a kind this reader does not know would be
 * dropped and the field would fall back to a bare text box -- indistinguishable
 * from a field the compiler never described. Refused, and the message NAMES the
 * kind, because a reader one release behind its compiler has to be able to learn
 * what it is missing.
 */
(0, node_test_1.default)('RED: the reader refuses a field kind outside the closed vocabulary', async () => {
    const view = await viewWithCorruptedForm((surface) => {
        const field = surface.fields?.[0];
        strict_1.default.ok(field);
        field.kind = 'relationFieldType';
    });
    const error = refusal(view);
    strict_1.default.equal(error.code, 'INVALID_SURFACE_FIELD');
    strict_1.default.match(error.message, /relationFieldType/);
});
/**
 * The dropped-field vector the projection deliberately does not guard. A short
 * `fields` array against a full `fieldIds` renders some controls correctly and
 * the rest as bare text -- the silent partial degradation this packet exists to
 * remove -- so it is one named fault instead.
 */
(0, node_test_1.default)('RED: the reader refuses a field list that does not match the selected fields', async () => {
    const dropped = refusal(await viewWithCorruptedForm((surface) => {
        surface.fields?.pop();
    }));
    strict_1.default.equal(dropped.code, 'INVALID_SURFACE_FIELD');
    strict_1.default.match(dropped.message, /do not match its selected fields/);
    const reordered = refusal(await viewWithCorruptedForm((surface) => {
        strict_1.default.ok(surface.fields && surface.fields.length > 1);
        surface.fields.reverse();
    }));
    strict_1.default.equal(reordered.code, 'INVALID_SURFACE_FIELD');
    strict_1.default.match(reordered.message, /do not match its selected fields/);
});
/**
 * The shape checks, one specimen each, asserted on their own MESSAGE rather
 * than on the shared code. A red count is not attribution: three specimens that
 * all report `INVALID_SURFACE_FIELD` would survive the deletion of two of the
 * three checks. The message is what says which one refused.
 */
(0, node_test_1.default)('RED: the reader refuses a malformed field list and a malformed entry', async () => {
    const notAList = refusal(await viewWithCorruptedForm((surface) => {
        surface.fields = 'not-an-array';
    }));
    strict_1.default.equal(notAList.code, 'INVALID_SURFACE_FIELD');
    strict_1.default.match(notAList.message, /non-array field list/);
    const noFieldId = refusal(await viewWithCorruptedForm((surface) => {
        strict_1.default.ok(surface.fields?.[0]);
        surface.fields[0] = {
            ...surface.fields[0],
            fieldId: '   ',
        };
    }));
    strict_1.default.equal(noFieldId.code, 'INVALID_SURFACE_FIELD');
    strict_1.default.match(noFieldId.message, /is not a declared field/);
});
/**
 * Options are present exactly when the kind is `enumFieldType`. Both directions
 * are corrupted, because each is a different production check: an enum with no
 * options renders a choice with nothing to choose, and options on a date field
 * mean the payload came from something this reader does not understand.
 */
(0, node_test_1.default)('RED: the reader refuses options that do not belong to the kind', async () => {
    const stripped = refusal(await viewWithCorruptedForm((surface) => {
        const grade = surface.fields?.find((field) => field.fieldId === field_kinds_js_1.EVERY_KIND_FIELD_IDS.grade);
        strict_1.default.ok(grade);
        delete grade.options;
    }));
    strict_1.default.equal(stripped.code, 'INVALID_SURFACE_FIELD');
    strict_1.default.match(stripped.message, /do not belong to kind enumFieldType/);
    const grafted = refusal(await viewWithCorruptedForm((surface) => {
        const due = surface.fields?.find((field) => field.fieldId === field_kinds_js_1.EVERY_KIND_FIELD_IDS.due);
        strict_1.default.ok(due);
        due.options = [{ label: 'Yesterday', optionId: 'x:option.yesterday' }];
    }));
    strict_1.default.equal(grafted.code, 'INVALID_SURFACE_FIELD');
    strict_1.default.match(grafted.message, /do not belong to kind dateFieldType/);
    const notAList = refusal(await viewWithCorruptedForm((surface) => {
        const grade = surface.fields?.find((field) => field.fieldId === field_kinds_js_1.EVERY_KIND_FIELD_IDS.grade);
        strict_1.default.ok(grade);
        grade.options = 'not-an-array';
    }));
    strict_1.default.equal(notAList.code, 'INVALID_SURFACE_FIELD');
    strict_1.default.match(notAList.message, /non-array option list/);
    const blank = refusal(await viewWithCorruptedForm((surface) => {
        const grade = surface.fields?.find((field) => field.fieldId === field_kinds_js_1.EVERY_KIND_FIELD_IDS.grade);
        strict_1.default.ok(grade?.options?.[0]);
        grade.options[0].label = '   ';
    }));
    strict_1.default.equal(blank.code, 'INVALID_SURFACE_FIELD');
    strict_1.default.match(blank.message, /invalid enum option/);
});
