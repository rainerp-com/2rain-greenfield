import {
  bindLiteralValidation,
  isTransitionGuard,
  type BoundFormulaValidation,
} from '../../canonical-model/src/formula-validation-bindings.js';
import type { VersionedNormalizedApplicationPackage } from '../../canonical-model/src/schemas.js';

import {
  synthesizeLiteralRows,
  synthesizeRelatedRows,
  MAXIMUM_WIDER_ROWS,
  synthesizeWiderRows,
} from './formula-validation-examples.js';
import {
  proveJointValidationWitnesses,
  satisfiesValidations,
  type JointValidationWitnesses,
  type ValidationRelatedValues,
  type ValidationWitness,
} from './formula-validation-witness.js';
import {
  resolveLegalEntityFamily,
  resolveLegalEntityRelationSemantics,
} from './conformance.js';
import type { ValidationPredicate } from '../../canonical-model/src/formula-validation.js';
import { hashCanonical } from './hash.js';
import { guardableMachineIds } from './workflows.js';

export const FORMULA_RULE_PAYLOAD_VERSION =
  'northstar.formula-rule-payload/v1' as const;
const FORMULA_RULE_IR_DOMAIN = 'northstar.formula-rule-ir/v1';
const VERIFICATION_BUSINESS_DATE = '2026-06-15';

type ProvedWitnesses = Extract<JointValidationWitnesses, { status: 'proved' }>;

type CompiledFormulaBinding = BoundFormulaValidation & {
  readonly irHash: string;
  readonly permissionIds: readonly string[];
  readonly fieldClassifications: Readonly<Record<string, string>>;
  readonly assertionOperationIds: readonly string[];
};

export interface FormulaRulePayload {
  readonly kind: 'formulaRulePayload';
  readonly schemaVersion: typeof FORMULA_RULE_PAYLOAD_VERSION;
  readonly bindings: readonly CompiledFormulaBinding[];
  readonly verificationBusinessDate: string;
  readonly witnesses: readonly ProvedWitnesses[];
}

export type FormulaValidationPlan =
  | { readonly status: 'absent' }
  | { readonly status: 'compiled'; readonly payload: FormulaRulePayload }
  | {
      readonly status: 'refused';
      readonly subjectId: string;
      readonly message: string;
    };

export function compileLiteralFormulaRules(
  revision: VersionedNormalizedApplicationPackage,
): FormulaValidationPlan {
  if (revision.languageVersion !== 'v6' || !revision.formulaRules)
    return { status: 'absent' };
  const fields = new Map<string, (typeof revision.fields)[number]>(
    revision.fields.map((field) => [field.fieldId, field]),
  );
  const operations = new Map<string, (typeof revision.operations)[number]>(
    revision.operations.map((operation) => [operation.operationId, operation]),
  );
  const byEntity = new Map<string, CompiledFormulaBinding[]>();
  const seenRuleIds = new Set<string>();
  let guardable: ReadonlySet<string> | undefined;
  const bindings: CompiledFormulaBinding[] = [];
  for (const rule of revision.formulaRules) {
    const result = bindLiteralValidation(rule, revision);
    if (result.status === 'refused' || seenRuleIds.has(rule.ruleId)) {
      return {
        status: 'refused',
        subjectId: rule.ruleId,
        message:
          result.status === 'refused'
            ? result.message
            : 'A validation rule ID must be unique.',
      };
    }
    for (const path of result.binding.paths ?? []) {
      const target = revision.entities.find(
        (entity) => entity.entityId === path.targetEntityId,
      )!;
      const family = resolveLegalEntityFamily(
        revision.package.packageId,
        target,
      );
      // G16: a company-owned target is admitted only through a link whose
      // foreign key carries the company (`sameEntity`) and a company-scoped
      // get; the runtime then reads it in the source record's company.
      const source = revision.entities.find(
        (entity) => entity.entityId === rule.targetId,
      );
      const reader = revision.queries.find(
        (query) => query.queryId === path.readQueryId,
      );
      if (
        family.status === 'classified' &&
        family.classification === 'entityOwned' &&
        (!source ||
          reader?.legalEntityScope?.cardinality !== 'exactlyOne' ||
          resolveLegalEntityRelationSemantics(
            revision.package.packageId,
            source,
            target,
          ) !== 'sameEntity')
      )
        return {
          status: 'refused',
          subjectId: rule.ruleId,
          message: 'This related field requires a company-scoped read.',
        };
    }
    const permissionIds = new Set<string>();
    for (const id of rule.boundOperationIds) {
      const operation = operations.get(id);
      if (!operation)
        return {
          status: 'refused',
          subjectId: id,
          message: 'The bound operation is unavailable.',
        };
      permissionIds.add(operation.permission.targetId);
    }
    for (const path of result.binding.paths ?? [])
      permissionIds.add(path.readPermissionId);
    for (const aggregate of result.binding.aggregates ?? [])
      permissionIds.add(aggregate.readPermissionId);
    const fieldClassifications = Object.fromEntries(
      Object.keys(result.binding.watchedFields).map((fieldId) => [
        fieldId,
        fields.get(fieldId)!.classification,
      ]),
    );
    const binding: CompiledFormulaBinding = {
      ...result.binding,
      irHash: hashCanonical(FORMULA_RULE_IR_DOMAIN, rule.predicate).digest,
      permissionIds: [...permissionIds].sort(),
      fieldClassifications,
      assertionOperationIds: rule.boundOperationIds,
    };
    seenRuleIds.add(rule.ruleId);
    bindings.push(binding);
    if (isTransitionGuard(rule, revision)) {
      // X3 A2: a guard is admitted only when EVERY machine whose move it
      // binds is moved by the generic transition writer alone (decided per
      // exact machine: all edges generic, no declared block, no kernel
      // writer). A capability executor or the posting definer moving it
      // would skip the guard. A guard joins no write witness.
      guardable ??= guardableMachineIds(revision);
      for (const id of rule.boundOperationIds) {
        const effect = operations.get(id)?.effect;
        const machine =
          effect?.kind === 'transitionStateEffect'
            ? revision.stateMachines.find(
                (candidate) =>
                  candidate.lifecycle !== 'retired' &&
                  candidate.entity.targetId === rule.targetId &&
                  candidate.transitions.some(
                    ({ transitionId }) =>
                      transitionId === effect.transition.targetId,
                  ),
              )
            : undefined;
        if (!machine || !guardable.has(machine.machineId))
          return {
            status: 'refused',
            subjectId: rule.ruleId,
            message:
              'A transition guard needs a lifecycle that only its own actions move.',
          };
      }
      continue;
    }
    const entityBindings = byEntity.get(rule.targetId) ?? [];
    entityBindings.push(binding);
    byEntity.set(rule.targetId, entityBindings);
  }

  // CUSTOMIZE-6: a field's declared allowed values bound its witnesses, so
  // verification never writes a value the write contract refuses.
  const allowedTexts = new Map(
    (
      (
        revision as {
          logicalFields?: readonly {
            fieldId: string;
            allowedValues?: readonly string[];
          }[];
        }
      ).logicalFields ?? []
    ).flatMap((declaration) =>
      declaration.allowedValues
        ? [[declaration.fieldId, declaration.allowedValues] as const]
        : [],
    ),
  );
  const witnesses: ProvedWitnesses[] = [];
  for (const entityBindings of byEntity.values()) {
    const rows = synthesizeLiteralRows(
      entityBindings,
      revision.fields,
      VERIFICATION_BUSINESS_DATE,
      allowedTexts,
    );
    const ids = [
      ...new Set(entityBindings.flatMap(({ rule }) => rule.boundOperationIds)),
    ].sort();
    const creates = ids.filter(
      (id) => operations.get(id)?.effect.kind === 'createRecordEffect',
    );
    const updates = ids.filter(
      (id) => operations.get(id)?.effect.kind === 'updateRecordEffect',
    );
    const related = synthesizeRelatedRows(
      entityBindings,
      revision.fields,
      VERIFICATION_BUSINESS_DATE,
      allowedTexts,
    );
    const fixtures = entityBindings.some(({ paths }) => paths?.length)
      ? related
      : [undefined];
    let lastRefusal:
      Extract<FormulaValidationPlan, { status: 'refused' }> | undefined;
    const prove = (tried: readonly ValidationWitness['values'][]) => {
      for (const fixture of fixtures) {
        const result = proveInvocations(
          entityBindings,
          creates,
          updates,
          tried,
          fixture,
        );
        if (result.status === 'proved') {
          witnesses.push(...result.witnesses);
          return true;
        }
        lastRefusal = result;
      }
      // BUILTIN-LINKS-2: an equality with a linked record's field (an order's
      // customer equals its agreement's customer) has no single fixture with
      // both a satisfying and a violating changed-field UPDATE: the linked
      // record stays the same, so the field cannot change and still match.
      // Only when every single fixture fails, the examples may each carry
      // their own linked record, or none (an empty link reads as absent, which
      // never refuses); the verifier arranges each example's own linked
      // records, so every example is still executed exactly as proved.
      const linked = related.filter(Boolean);
      if (linked.length === 0) return false;
      const result = proveInvocations(entityBindings, creates, updates, tried, [
        ...linked,
        emptyLinks(linked[0]!),
      ]);
      if (result.status !== 'proved') return false;
      witnesses.push(...result.witnesses);
      return true;
    };
    const always = entityBindings.find(({ rule }) =>
      alwaysHolds(rule.predicate, fields),
    );
    if (always)
      return {
        status: 'refused',
        subjectId: always.rule.ruleId,
        message: `${filledNames(always.rule.predicate, fields)
          .map((label) => `“${label}”`)
          .join(
            ' and ',
          )} must always be filled in, so this rule would never refuse anything. Leave it out of the rule.`,
      };
    // SMALL-GAPS-271: more rows only where the first ones prove nothing.
    const proved =
      prove(rows) ||
      prove(
        synthesizeWiderRows(
          entityBindings,
          revision.fields,
          VERIFICATION_BUSINESS_DATE,
          allowedTexts,
          // Each is tried against every linked record: no more than before.
          Math.max(
            rows.length,
            MAXIMUM_WIDER_ROWS / Math.max(1, fixtures.length),
          ),
        ),
      );
    if (!proved)
      return (
        lastRefusal ?? {
          status: 'refused',
          subjectId: ids[0] ?? entityBindings[0]!.rule.ruleId,
          message:
            'The compiler could not synthesize a visible related record fixture.',
        }
      );
  }

  return {
    status: 'compiled',
    payload: {
      kind: 'formulaRulePayload',
      schemaVersion: FORMULA_RULE_PAYLOAD_VERSION,
      bindings,
      verificationBusinessDate: VERIFICATION_BUSINESS_DATE,
      witnesses,
    },
  };
}

type Fields = ReadonlyMap<
  string,
  { readonly presence: string; readonly label: string }
>;
const isFilled = (term: ValidationPredicate, fields: Fields): string | null =>
  term.kind === 'required' &&
  term.operand.kind === 'field' &&
  term.operand.select === 'value' &&
  fields.get(term.operand.fieldId)?.presence === 'required'
    ? term.operand.fieldId
    : null;
/**
 * SMALL-GAPS-271: "at least one of these" with a field that every record must
 * fill in: no record can break it, so no refused example exists to be found.
 */
function alwaysHolds(term: ValidationPredicate, fields: Fields): boolean {
  if (term.kind === 'any')
    return term.terms.some((child) => alwaysHolds(child, fields));
  if (term.kind === 'all')
    return term.terms.every((child) => alwaysHolds(child, fields));
  return isFilled(term, fields) !== null;
}
function filledNames(term: ValidationPredicate, fields: Fields): string[] {
  if (term.kind === 'any' || term.kind === 'all')
    return [
      ...new Set(term.terms.flatMap((child) => filledNames(child, fields))),
    ];
  const id = isFilled(term, fields);
  return id === null ? [] : [fields.get(id)!.label];
}

/** The same links, each empty. */
function emptyLinks(fixture: ValidationRelatedValues): ValidationRelatedValues {
  return Object.fromEntries(Object.keys(fixture).map((id) => [id, null]));
}

function proveInvocations(
  bindings: readonly BoundFormulaValidation[],
  creates: readonly string[],
  updates: readonly string[],
  rows: readonly ValidationWitness['values'][],
  relatedValues?: ValidationRelatedValues | readonly ValidationRelatedValues[],
):
  | Extract<FormulaValidationPlan, { status: 'refused' }>
  | {
      readonly status: 'proved';
      readonly witnesses: readonly ProvedWitnesses[];
    } {
  const witnesses: ProvedWitnesses[] = [];
  const mixed = Array.isArray(relatedValues);
  const fixtureList: readonly (ValidationRelatedValues | undefined)[] =
    Array.isArray(relatedValues)
      ? (relatedValues as readonly ValidationRelatedValues[])
      : [relatedValues as ValidationRelatedValues | undefined];
  const candidates = fixtureList.flatMap((related) =>
    rows.map((values) => ({
      values,
      ...(related ? { relatedValues: related } : {}),
    })),
  );
  let createFixture: ValidationWitness['values'] | undefined;
  for (const operationId of creates) {
    const proof = proveJointValidationWitnesses(
      { operationId, kind: 'create', businessDate: VERIFICATION_BUSINESS_DATE },
      bindings,
      candidates,
    );
    if (proof.status === 'unproved')
      return {
        status: 'refused',
        subjectId: proof.ruleIds[0] ?? operationId,
        message:
          'The compiler could not prove both a satisfying and violating create example.',
      };
    createFixture ??= proof.satisfying.values;
    witnesses.push(proof);
  }
  const previousValues = createFixture ?? rows[0];
  if (!previousValues)
    return {
      status: 'refused',
      subjectId: creates[0] ?? updates[0] ?? bindings[0]!.rule.ruleId,
      message:
        'The compiler could not synthesize a valid fixture for this record type.',
    };
  for (const operationId of updates) {
    const proof = proveJointValidationWitnesses(
      { operationId, kind: 'update', businessDate: VERIFICATION_BUSINESS_DATE },
      bindings,
      candidates.flatMap((candidate) => {
        if (!mixed) return [{ ...candidate, previousValues }];
        // BUILTIN-LINKS-2: with examples on different linked records, the
        // prior record is one that passes the rules on the example's own
        // linked record, so the verifier can create it before the update.
        const prior = rows.find((values) =>
          satisfiesValidations(
            {
              operationId,
              kind: 'create',
              businessDate: VERIFICATION_BUSINESS_DATE,
            },
            bindings.map((binding) => ({
              ...binding,
              rule: { ...binding.rule, boundOperationIds: [operationId] },
            })),
            {
              values,
              ...(candidate.relatedValues && {
                relatedValues: candidate.relatedValues,
              }),
            },
          ),
        );
        return prior ? [{ ...candidate, previousValues: prior }] : [];
      }),
    );
    if (proof.status === 'unproved')
      return {
        status: 'refused',
        subjectId: proof.ruleIds[0] ?? operationId,
        message:
          'The compiler could not prove both a satisfying and violating changed-field update.',
      };
    witnesses.push(proof);
  }
  return { status: 'proved', witnesses };
}
