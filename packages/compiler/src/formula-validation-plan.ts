import {
  bindLiteralValidation,
  isTransitionGuard,
  type BoundFormulaValidation,
} from '../../canonical-model/src/formula-validation-bindings.js';
import { canonicalize } from '../../canonical-model/src/canonicalize.js';
import type { VersionedNormalizedApplicationPackage } from '../../canonical-model/src/schemas.js';

import {
  synthesizeLiteralRows,
  synthesizeRelatedRows,
  MAXIMUM_WIDER_ROWS,
  synthesizeWiderRows,
} from './formula-validation-examples.js';
import {
  proveJointValidationWitnesses,
  runsOnEdit,
  satisfiesValidations,
  type FixedOnce,
  type JointValidationWitnesses,
  type ValidationRelatedValues,
  type ValidationWitness,
} from './formula-validation-witness.js';
import {
  resolveLegalEntityFamily,
  resolveLegalEntityRelationSemantics,
} from './conformance.js';
import type {
  RulePredicate,
  ValidationScalar,
} from '../../canonical-model/src/formula-validation.js';
import { declaresWorkedRules } from '../../canonical-model/src/worked-rule.js';
import { hashCanonical } from './hash.js';
import { plainStageMoves } from './plain-stage-moves.js';
import { takenLimitProblem } from './taken-limit-problem.js';
import { guardableMachineIds } from './workflows.js';

export const FORMULA_RULE_PAYLOAD_VERSION =
  'northstar.formula-rule-payload/v1' as const;
const FORMULA_RULE_IR_DOMAIN = 'northstar.formula-rule-ir/v1';
const VERIFICATION_BUSINESS_DATE = '2026-06-15';
/** How many records an example of an edit may start from. */
const MOST_BEFORE = 8;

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
    if (result.binding.taken) {
      // TOTALS-RULE-1: asked of real records by both sides, so the made-up
      // ones of the release check owe no example of it.
      guardable ??= guardableMachineIds(revision);
      const message = takenLimitProblem(revision, result.binding, guardable);
      if (message)
        return { status: 'refused', subjectId: rule.ruleId, message };
      continue;
    }
    const entityBindings = byEntity.get(rule.targetId) ?? [];
    entityBindings.push(binding);
    byEntity.set(rule.targetId, entityBindings);
  }

  // CUSTOMIZE-6: a field's declared allowed values bound its witnesses, so
  // verification never writes a value the write contract refuses.
  const allowedTexts = new Map<string, readonly string[]>(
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
  // FACTS-OF-DATES-1: a choice is written as one of its options; a record that
  // is linked to is made in its lifecycle's first stage and moved from there.
  const waysOf = plainStageMoves(revision);
  const stageWays = new Map<string, ReadonlyMap<string, readonly string[]>>();
  for (const { watchedFields, paths } of bindings)
    for (const fieldId of [
      ...Object.keys(watchedFields),
      ...(paths ?? []).map((path) => path.fieldId),
    ]) {
      const type = fields.get(fieldId)?.fieldType;
      if (type?.kind !== 'enumFieldType' || allowedTexts.has(fieldId)) continue;
      const ways = waysOf(fieldId);
      if (ways) stageWays.set(fieldId, ways);
      allowedTexts.set(
        fieldId,
        ways ? [...ways.keys()] : type.options.map(({ optionId }) => optionId),
      );
    }
  // REAL-FAULTS-1: no edit writes these, so no example of one changes them.
  const fixedOnce: FixedOnce = new Set(
    (revision.createOnlyFields ?? []).map(({ fieldId }) => fieldId as string),
  );
  const witnesses: ProvedWitnesses[] = [];
  for (const entityBindings of byEntity.values()) {
    const made = synthesizeLiteralRows(
      entityBindings,
      revision.fields,
      VERIFICATION_BUSINESS_DATE,
      allowedTexts,
    );
    // FORMULAS-1: the two examples a person gave stand first. They are tried
    // on their own formula, and refused where they do not do what they say.
    const given = exampleRows(entityBindings, made);
    if (typeof given.wrong === 'string')
      return {
        status: 'refused',
        subjectId: given.ruleId,
        message: given.wrong,
      };
    const rows = given.rows.length ? [...given.rows, ...made] : made;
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
    const fixtures = entityBindings.some(
      ({ linkRelationIds, paths }) => paths?.length || linkRelationIds?.length,
    )
      ? related
      : [undefined];
    let lastRefusal:
      Extract<FormulaValidationPlan, { status: 'refused' }> | undefined;
    const asked = [
      ...new Set(
        entityBindings.flatMap(({ linkRelationIds }) => linkRelationIds ?? []),
      ),
    ].sort();
    /** The example with how its linked records reach their stage. */
    const moved = <T extends ValidationWitness>(example: T): T => {
      const relatedMoves = Object.fromEntries(
        Object.entries(example.relatedValues ?? {}).flatMap(([id, row]) => {
          const ways = Object.entries(row ?? {}).flatMap(([fieldId, scalar]) =>
            scalar?.kind === 'text'
              ? [stageWays.get(fieldId)?.get(scalar.value) ?? []]
              : [],
          );
          const way = ways.find((one) => one.length);
          return way ? [[id, way]] : [];
        }),
      );
      return Object.keys(relatedMoves).length
        ? { ...example, relatedMoves }
        : example;
    };
    /** FACTS-OF-DATES-1: beside the passing example, one with each asked link
     * filled in, so whatever fills it can be tried. False: there is none. */
    const keep = (
      proved: readonly ProvedWitnesses[],
      tried: readonly ValidationWitness['values'][],
    ): boolean => {
      const whole = proved.map((proof) => {
        const { invocation, relatedValues } = proof.satisfying;
        const linked =
          invocation.kind !== 'create'
            ? []
            : asked.flatMap((id) => {
                if (relatedValues?.[id]) return [];
                for (const row of related)
                  if (row?.[id])
                    for (const values of tried) {
                      const example = { values, relatedValues: row };
                      if (
                        satisfiesValidations(
                          invocation,
                          entityBindings,
                          example,
                        )
                      )
                        return [moved({ ...example, invocation })];
                    }
                return [null];
              });
        return linked.includes(null)
          ? null
          : {
              ...proof,
              satisfying: moved(proof.satisfying),
              violating: proof.violating.map(moved),
              ...(linked.length
                ? { linked: linked as ValidationWitness[] }
                : {}),
            };
      });
      if (whole.includes(null)) return false;
      witnesses.push(...(whole as ProvedWitnesses[]));
      return true;
    };
    const prove = (tried: readonly ValidationWitness['values'][]) => {
      for (const fixture of fixtures) {
        const result = proveInvocations(
          entityBindings,
          creates,
          updates,
          tried,
          fixedOnce,
          fixture,
        );
        if (result.status === 'proved') {
          if (keep(result.witnesses, tried)) return true;
          continue;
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
      const result = proveInvocations(
        entityBindings,
        creates,
        updates,
        tried,
        fixedOnce,
        [...linked, emptyLinks(linked[0]!)],
      );
      return result.status === 'proved' && keep(result.witnesses, tried);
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
    const formula = entityBindings.find(
      ({ rule }) =>
        rule.examples === undefined &&
        declaresWorkedRules({ formulaRules: [rule] }),
    );
    if (!proved && formula)
      return {
        status: 'refused',
        subjectId: formula.rule.ruleId,
        message:
          'No example was found that passes this formula and one that it refuses. Give one of each: the values the formula reads.',
      };
    if (!proved && asked.length)
      return {
        status: 'refused',
        subjectId:
          entityBindings.find(({ linkRelationIds }) => linkRelationIds)?.rule
            .ruleId ?? ids[0]!,
        message:
          'This rule cannot be tried out before it goes live: no example of it can be made. Either nobody could ever fill in the link with it, or the stage it asks for is reached only by actions that wait for something themselves. Put the rule before an action instead.',
      };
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
const isFilled = (term: RulePredicate, fields: Fields): string | null =>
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
function alwaysHolds(term: RulePredicate, fields: Fields): boolean {
  if (term.kind === 'any')
    return term.terms.some((child) => alwaysHolds(child, fields));
  if (term.kind === 'all')
    return term.terms.every((child) => alwaysHolds(child, fields));
  return isFilled(term, fields) !== null;
}
function filledNames(term: RulePredicate, fields: Fields): string[] {
  if (term.kind === 'any' || term.kind === 'all')
    return [
      ...new Set(term.terms.flatMap((child) => filledNames(child, fields))),
    ];
  const id = isFilled(term, fields);
  return id === null ? [] : [fields.get(id)!.label];
}

/** FORMULAS-1: the examples a person gave, as rows of every field that is
 * watched: what they do not name is as in the rows that were made. */
function exampleRows(
  bindings: readonly CompiledFormulaBinding[],
  made: readonly ValidationWitness['values'][],
): {
  readonly rows: readonly ValidationWitness['values'][];
  readonly ruleId: string;
  readonly wrong: string | null;
} {
  const rows: ValidationWitness['values'][] = [];
  for (const binding of bindings) {
    const { examples, ruleId, boundOperationIds } = binding.rule;
    if (!examples) continue;
    const typed = (
      example: Readonly<Record<string, string | boolean | null>>,
    ) =>
      Object.fromEntries(
        Object.entries(example).flatMap(([fieldId, value]) => {
          const type = binding.watchedFields[fieldId];
          return type
            ? [
                [
                  fieldId,
                  value === null
                    ? null
                    : ({
                        ...(type.kind === 'address' ? { kind: 'text' } : type),
                        value,
                      } as ValidationScalar),
                ],
              ]
            : [];
        }),
      );
    const bases = made.length ? made.slice(0, 24) : [{}];
    for (const [name, holds] of [
      ['passes', true],
      ['refused', false],
    ] as const) {
      const row = typed(examples[name]);
      const alone = { ...binding, rule: { ...binding.rule } };
      const kept = satisfiesValidations(
        {
          operationId: boundOperationIds[0]!,
          kind: 'create',
          businessDate: VERIFICATION_BUSINESS_DATE,
        },
        [alone],
        { values: { ...bases[0], ...row } },
      );
      if (kept !== holds)
        return {
          rows,
          ruleId,
          wrong: holds
            ? 'The formula refuses the example that should pass.'
            : 'The formula lets the example through that should be refused.',
        };
      rows.push(...bases.map((base) => ({ ...base, ...row })));
    }
  }
  return { rows, ruleId: '', wrong: null };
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
  fixedOnce: FixedOnce,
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
    // No edit runs a rule about links alone, or about what is fixed once, so
    // none is tried.
    if (
      !bindings.some(
        (binding) =>
          binding.rule.boundOperationIds.includes(operationId) &&
          runsOnEdit(binding, fixedOnce),
      )
    )
      continue;
    /** REAL-FAULTS-1: before an edit the record holds the same in its fixed
     * boxes, so each example starts from records that differ in the others. */
    const fixed = [
      ...new Set(
        bindings.flatMap(({ watchedFields }) =>
          Object.keys(watchedFields).filter((id) => fixedOnce.has(id)),
        ),
      ),
    ];
    const kept = (values: ValidationWitness['values']) =>
      canonicalize(fixed.map((id) => values[id] ?? null));
    const passes = (
      values: ValidationWitness['values'],
      related: ValidationRelatedValues | undefined,
    ) =>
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
        { values, ...(related && { relatedValues: related }) },
      );
    // Each record is judged once for each linked one, however many boxes.
    const alike = new Map(
      fixed.length
        ? fixtureList.map((related) => [
            related,
            Map.groupBy(
              rows.filter((values) => passes(values, related)),
              kept,
            ),
          ])
        : [],
    );
    const proof = proveJointValidationWitnesses(
      { operationId, kind: 'update', businessDate: VERIFICATION_BUSINESS_DATE },
      bindings,
      candidates.flatMap((candidate) => {
        if (fixed.length)
          return (
            alike.get(candidate.relatedValues)?.get(kept(candidate.values)) ??
            []
          )
            .filter((values) => values !== candidate.values)
            .slice(0, MOST_BEFORE)
            .map((prior) => ({ ...candidate, previousValues: prior }));
        if (!mixed) return [{ ...candidate, previousValues }];
        // BUILTIN-LINKS-2: with examples on different linked records, the
        // prior record is one that passes the rules on the example's own
        // linked record, so the verifier can create it before the update.
        const prior = rows.find((values) =>
          passes(values, candidate.relatedValues),
        );
        return prior ? [{ ...candidate, previousValues: prior }] : [];
      }),
      fixedOnce,
    );
    if (proof.status === 'unproved') {
      // FORMULAS-1: where one value alone passes ([Code] = "x"), no edit of it
      // can pass again. The new record above was tried both ways, by the same
      // rule; that is what this formula can show.
      if (
        creates.length &&
        bindings.some(({ rule }) =>
          declaresWorkedRules({ formulaRules: [rule] }),
        )
      )
        continue;
      return {
        status: 'refused',
        subjectId: proof.ruleIds[0] ?? operationId,
        message:
          'The compiler could not prove both a satisfying and violating changed-field update.',
      };
    }
    witnesses.push(proof);
  }
  return { status: 'proved', witnesses };
}
