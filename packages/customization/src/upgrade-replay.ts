import { bringsButtons } from './brings-buttons.js';
import { undeclaredStaffRolePermission } from './apply/staff-role.js';
import {
  presentationReplayProblem,
  supersededPresentations,
} from './presentation-revision.js';
import {
  changeKindDescriptor,
  describedBoardSupersession,
  isDescribedBoardRevision,
  takenOffOf,
} from './change-kinds/index.js';
import { retiredBookingRules, isBookingRule } from './booking-rules.js';
import { rebindArchivedPopup } from './popup-revision.js';
import { retiredBookingClasses } from './booking-class.js';
import { retiredBookableResources } from './booking-slot.js';
import { supersededReports } from './report-revision.js';
import {
  boundPopupOption,
  popupOptions,
} from '../../canonical-model/src/popup-actions.js';
import { compileLiteralFormulaRules } from '../../compiler/src/formula-validation-plan.js';
import {
  GIVES_WAY_PARTS,
  givesWay,
  WORKFLOW_GIVES_WAY_PARTS,
} from '../../canonical-model/src/company-code.js';
import { retypedCalculatedDisplayField } from '../../canonical-model/src/calculated-display-bindings.js';
import {
  retypedFormulaRule,
  takenLimitSides,
} from '../../canonical-model/src/formula-validation-bindings.js';
import {
  canonicalize,
  normalizeApplicationPackage,
  type VersionedNormalizedApplicationPackage,
  type LayoutDefinition,
} from '@north-star/canonical-model';
import {
  applyOne,
  customPermissionBindings,
  settleApplied,
  type AppliedCustomization,
} from './apply.js';
import {
  compatibleFieldType,
  currentLayout,
  historicalLayout,
  reseatAdoptedLayouts,
} from './layout-revision.js';
import {
  supersededBoardRevisions,
  type BoardApplyProblem,
  type BoardCheck,
} from './board-revision.js';
import type { CustomizationPatch, SingleCustomizationPatch } from './patch.js';
import {
  answered,
  answeredMembers,
  asChain,
  membersOf,
  placeKey,
  type UpgradeAnswer,
} from './upgrade-answers.js';
import { isTenantId } from './apply/shared.js';
import { edits, onLive, saysAlready, type LiveEdit } from './live-edits.js';
import { played, stoodBefore, whatStands } from './what-stands.js';
import { keepChoices, putAwayHere, stagesAway } from './put-away.js';
import { pricedRecordBinding } from './apply/priced-record.js';
import {
  OPEN_ITEM_CARRY_IN_DECLARED,
  OPEN_ITEM_ROLE_DECLARED,
} from './open-item-role.js';
import {
  UPGRADE_PATCH_KINDS,
  type EditLocation,
  type ReplayConflict,
  type ReplayDiagnostics,
  type ReplayOrigin,
  type UpgradeFinding,
} from './upgrade-diagnostics.js';

/** Why a change to fit is not taken: it would hold saved values elsewhere. */
export const OTHER_PARTS =
  'What is put in its place must have the same parts in the same order, so that every saved value stays where it belongs.';

type Definition = Record<string, unknown>;
type Member = Record<string, unknown>;
const declarationKeys = {
  entities: 'entityId',
  fields: 'fieldId',
  operations: 'operationId',
  relations: 'relationId',
  surfaces: 'surfaceId',
  queries: 'queryId',
  modules: 'moduleId',
  permissions: 'permissionId',
  documentFields: 'fieldId',
  documentCategories: 'categoryId',
  documentTemplatePointers: 'templateId',
  documentTemplateRevisions: 'revisionId',
  customerLinks: 'definitionId',
  calculatedDisplayFields: 'fieldId',
  formulaRules: 'ruleId',
  workflows: 'workflowId',
  logicBlocks: 'logicBlockId',
  mapPlacements: 'placementId',
  stateMachines: 'machineId',
  outsideViews: 'viewId',
  outsidePages: 'pageId',
  outsideForms: 'formId',
  erasings: 'erasingId',
} as const;
function declarations(def: Definition) {
  const ids = new Map<string, Member>();
  for (const [table, key] of Object.entries(declarationKeys)) {
    for (const member of (def[table] as Member[] | undefined) ?? []) {
      ids.set(String(member[key]), member);
      const list = member.list as Member | undefined;
      const fieldType = member.fieldType as Member | undefined;
      for (const [rows, idKey] of [
        [list?.views, 'viewId'],
        [member.states, 'stateId'],
        [list?.columns, 'columnId'],
        [fieldType?.options, 'optionId'],
        [(member.launcher as Member | undefined)?.metrics, 'metricId'],
      ] as const) {
        if (Array.isArray(rows))
          for (const row of rows as Member[])
            if (typeof row[idKey] === 'string') ids.set(row[idKey], row);
      }
    }
  }
  return ids;
}

const proseKeys = ['label', 'message', 'text', 'value', 'bodyDigest'];
// SANDBOXED-LOGIC-1/2: a logic block's prose and sample values are skipped
// for that patch kind only; every other kind keeps the narrower list, so a
// `description` or `examples` key elsewhere still counts for conflicts.
// CODE-READ-1: nor what a program that gives way reads (`company-code.ts`,
// promise 8). One that an upgrade leaves without its field goes idle alone.
// CODE-SCREEN-1: nor the columns a drawing's change holds for its list. One that
// decides (`uses`) never gives way, whatever else it has.
const logicBlockProseKeys = [...proseKeys, 'description', 'examples'];
const givesWayKeys = [...logicBlockProseKeys, ...GIVES_WAY_PARTS, 'arranged'];
const workflowProseKeys = [...proseKeys, ...WORKFLOW_GIVES_WAY_PARTS];

function referencedIds(
  value: unknown,
  out = new Set<string>(),
  skipped: readonly string[] = proseKeys,
) {
  if (typeof value === 'string') {
    if (/^[\w.]+:[\w.-]+$|^tenant-section\//u.test(value)) out.add(value);
  } else if (Array.isArray(value)) {
    for (const child of value) referencedIds(child, out, skipped);
  } else if (value && typeof value === 'object') {
    // FIRST-PAGE-1, OUTSIDE-1: a part of a page names what it shows in one word.
    if (
      ['declareFirstPage', 'declareOutsidePage'].includes(
        String((value as { kind?: unknown }).kind),
      )
    )
      for (const part of (value as { parts: readonly string[] }).parts)
        referencedIds(part.split(/ (?:view=|sum=)?/u), out, skipped);
    // MENU-COUNT-1: what is counted is named in the same one word.
    if ((value as { kind?: unknown }).kind === 'declareMenuCount')
      referencedIds(
        (value as { counts?: string }).counts?.split(/ (?:view=)?/u),
        out,
        skipped,
      );
    const { kind } = value as { kind?: unknown };
    // OUTSIDE-1: a field of a linked record is one word too, `link>field`.
    if (kind === 'declareOutsideView') {
      const { fields, lines = [] } = value as Record<string, string[]>;
      for (const place of [...fields!, ...lines])
        referencedIds(place.split('>'), out, skipped);
    }
    // OUTSIDE-1-C6: a link of a line and the view it is chosen from.
    if (kind === 'declareOutsideForm')
      for (const place of (value as { from?: string[] }).from ?? [])
        referencedIds(place.split('>'), out, skipped);
    // OUTSIDE-1, E: what goes, after what, each in one word: `line link>field`.
    if (kind === 'declareErasing') {
      const { parts, after = '' } = value as {
        parts: readonly string[];
        after?: string;
      };
      for (const word of [...parts, after])
        referencedIds(word.split(/[ >]/u), out, skipped);
    }
    // ARRANGE-MENU-1: what the menu names and is gone is passed over.
    if (kind === 'declareMenu') return out;
    // BUTTON-ACTS-1: a button whose act rests on something that went is idle,
    // and a brought one whose page went is left out: neither stops an upgrade.
    if (kind === 'engineAction') return out;
    const keys =
      kind === 'saveLogicBlock'
        ? givesWay((value as { block?: object }).block ?? {})
          ? givesWayKeys
          : logicBlockProseKeys
        : kind === 'saveWorkflow'
          ? workflowProseKeys
          : typeof kind === 'string' && bringsButtons(kind)
            ? [...skipped, 'buttons']
            : skipped;
    for (const [key, child] of Object.entries(value))
      if (!keys.includes(key)) referencedIds(child, out, keys);
  }
  return out;
}
/**
 * UPGRADE-REPAIR-1: a change that stands in the place of a recorded one makes
 * its parts under new IDs where a word makes the ID. They get the IDs of the
 * parts they replace, one by one in the order they are made, so that saved
 * values, lists and links still find them. Other parts than before: the ID of
 * the first that has no counterpart, and nothing is taken.
 */
function keepIdentities(
  trial: Definition,
  stood: Definition,
  earlier: Definition,
  original: Definition,
  /** What stands somewhere else than before, by its ID then and now. */
  moved: Map<string, string>,
): string | null {
  // What stands on one of the two versions anyway, as the menu that the first
  // record type makes for all of them, is no part of this change.
  const made = without(newParts(stood, trial), earlier);
  const recorded = without(newParts(earlier, original), stood);
  const renamed = new Map<string, string>();
  // Where a field or a link stands is told once its record type has its ID back.
  const sorts = [
    ...new Set([...made, ...recorded].map((one) => one.sort)),
  ].sort(
    (left, right) => Number(left in STORED_IN) - Number(right in STORED_IN),
  );
  const back = (id: string) => renamed.get(`entity ${id}`) ?? id;
  for (const sort of sorts) {
    const now = made.filter((one) => one.sort === sort);
    const then = recorded.filter((one) => one.sort === sort);
    if (now.length !== then.length)
      return (
        then.find(({ id }) => !now.some((one) => one.id === id)) ??
        now[0] ??
        then[0]!
      ).id;
    // CHANGE-1: one that is called the same in both is the same. Only the others
    // are taken one by one: two designs need not hold them in one order.
    const both = new Set(now.map(({ id }) => id));
    const shared = new Set(
      then.flatMap(({ id }) => (both.has(id) ? [id] : [])),
    );
    const others = then.filter(({ id }) => !shared.has(id));
    now.forEach(({ id }) => {
      const was = shared.has(id) ? id : others.shift()!.id;
      const row = storedRow(trial, sort, id);
      if (
        row &&
        storedAt(row, back) !== storedAt(storedRow(original, sort, was)!)
      ) {
        // On another record type, or a link to another one: its column holds
        // none of the values of before. It is another part, the old one is put
        // away, and nothing can be a must in a type that has records.
        const own =
          id === was
            ? `${id}_${targetOf(row.targetEntity)
                .split('.')
                .at(-1)!
                .replace(/^custom_/u, '')}`
            : id;
        if (own !== id) renamed.set(`${sort} ${id}`, own);
        moved.set(was, own);
        if (row.required === true) row.required = false;
        if (row.presence === 'required')
          Object.assign(row, {
            presence: 'optional',
            defaultSemantics: 'nullable',
          });
      } else if (id !== was) renamed.set(`${sort} ${id}`, was);
    });
  }
  if (!renamed.size) return null;
  const names = [...renamed.keys()]
    .map((key) => key.slice(key.indexOf(' ') + 1))
    .filter((id) => PART.test(id))
    .sort((left, right) => right.length - left.length)
    .map((id) => id.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`));
  const inWords =
    names.length && new RegExp(`(?:${names.join('|')})(?![\\w-])`, 'gu');
  const again = (value: unknown, key: string): unknown => {
    if (typeof value === 'string')
      return (
        renamed.get(`${key} ${value}`) ??
        (inWords
          ? value.replaceAll(inWords, (id) =>
              renamed.get(`${sortOf(id)} ${id}`)!,
            )
          : value)
      );
    if (Array.isArray(value)) return value.map((one) => again(one, key));
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(
      Object.entries(value).map(([name, one]) => [
        again(name, ''),
        again(one, name),
      ]),
    );
  };
  for (const key of Object.keys(trial)) trial[key] = again(trial[key], key);
  // An arranged page binds its fields by a digest of what each of them is.
  const layouts = trial as unknown as LayoutDefinition;
  for (const surface of layouts.surfaces)
    if (surface.layouts) reseatAdoptedLayouts(layouts, surface);
  return null;
}

/** Where parts of a change stood by an answer before the last one, by their ID
 * of the recorded change: in the design that was live then the old one is put
 * away, and another stands there as that answer says it. */
function partsOf(
  stage: SingleCustomizationPatch,
  made: readonly string[],
  lived: Definition,
): ReadonlyMap<string, string> {
  const said = JSON.stringify(stage);
  const says = (value: unknown) => said.includes(JSON.stringify(value));
  const moved = new Map<string, string>();
  for (const [table, key] of Object.values(STORED_IN)) {
    const rows = ((lived as Row)[table!] ?? []) as Row[];
    for (const was of rows) {
      if (was.lifecycle !== 'retired' || !made.includes(String(was[key])))
        continue;
      const now = rows.filter(
        (row) =>
          row.lifecycle !== 'retired' &&
          isTenantId(String(row[key])) &&
          // A link stands in the design without its name.
          (row.label === undefined || says(row.label)) &&
          [row.entity, row.sourceEntity, row.targetEntity].every(
            (one) => one === undefined || says(targetOf(one)),
          ),
      );
      const own =
        now.length === 1
          ? now[0]
          : now.find((row) => String(row[key]).startsWith(`${was[key]}_`));
      if (own) moved.set(String(was[key]), String(own[key]));
    }
  }
  return moved;
}

type Row = Record<string, unknown>;
const targetOf = (reference: unknown): string =>
  String((reference as { readonly targetId?: unknown } | undefined)?.targetId);
const STORED_IN: Readonly<Record<string, readonly [string, string]>> = {
  field: ['fields', 'fieldId'],
  relation: ['relations', 'relationId'],
};
/** A field or a link of a design, where its values are saved. */
const storedRow = (
  design: Definition,
  sort: string,
  id: string,
): Row | undefined => {
  const [table, key] = STORED_IN[sort] ?? [];
  return table === undefined
    ? undefined
    : (
        (design as unknown as Record<string, Row[] | undefined>)[table] ?? []
      ).find((row) => row[key!] === id);
};
const storedAt = (row: Row, back = (id: string) => id): string =>
  [row.entity, row.sourceEntity, row.targetEntity]
    .map((one) => back(targetOf(one)))
    .join(' ');

function staysOf(
  change: SingleCustomizationPatch,
): SingleCustomizationPatch | null {
  const { stays } = takenOffOf(change.kind) as {
    readonly stays?: (patch: never) => SingleCustomizationPatch | null;
  };
  return stays?.(change as never) ?? null;
}

/** What a design names, by its ID: `<namespace>:<sort>.<name>`; or a short name
 * of its own under a key that holds one. */
interface Part {
  readonly sort: string;
  readonly id: string;
}
const PART = /^[a-z][a-z0-9_.-]*:[a-z][\w-]*\.[\w./:-]+$/u;
const sortOf = (id: string) => /^[^:]*:([^.]+)\./u.exec(id)![1]!;
const OWN_NAME = /(?:^id|Id|^address)$/u;
/** Every ID that stands anywhere in a design, in the order it is found. */
function parts(design: Definition): Map<string, Part> {
  const found = new Map<string, Part>();
  const walk = (value: unknown, key: string): void => {
    if (typeof value === 'string') {
      const sort = PART.test(value)
        ? sortOf(value)
        : OWN_NAME.test(key) && !UUID.test(value)
          ? key
          : null;
      if (sort !== null) found.set(`${sort} ${value}`, { sort, id: value });
    } else if (value && typeof value === 'object')
      for (const [name, one] of Object.entries(value))
        walk(one, Array.isArray(value) ? key : name);
  };
  for (const [name, one] of Object.entries(design)) walk(one, name);
  return found;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/u;
const newParts = (before: Definition, after: Definition): Part[] => {
  const stood = parts(before);
  return [...parts(after)].flatMap(([key, one]) =>
    stood.has(key) ? [] : [one],
  );
};
/** The IDs a replayed change binds, for upgrade conflict detection. */
export function replayReferencedIds(patch: unknown): Set<string> {
  return referencedIds(patch);
}

function bindings(
  patch: unknown,
  before: Map<string, Member>,
  after: Map<string, Member>,
): ReplayConflict[] {
  const conflicts: ReplayConflict[] = [];
  for (const subject of referencedIds(patch)) {
    const old = before.get(subject);
    if (!old) continue;
    const next = after.get(subject);
    if (!next || next.lifecycle === 'retired') {
      conflicts.push({
        code: 'RETIRED_TARGET',
        subject,
        expected: subject,
        observed: next ? 'retired' : null,
      });
      continue;
    }
    for (const prop of [
      'fieldType',
      'entity',
      'legalEntityScope',
      'companyOwnership',
      'classification',
    ] as const) {
      if (
        prop === 'fieldType'
          ? compatibleFieldType(old[prop], next[prop])
          : canonicalize(old[prop] ?? null) === canonicalize(next[prop] ?? null)
      )
        continue;
      conflicts.push({
        code: prop === 'fieldType' ? 'INCOMPATIBLE_TYPE' : 'INCOMPATIBLE_SCOPE',
        subject,
        expected: old[prop] ?? null,
        observed: next[prop] ?? null,
      });
      break;
    }
  }
  return conflicts;
}
/** Final check over the compiled source and candidate, also covering formula
 * declarations inherited from the platform rather than introduced by a patch. */
export function finalFormulaConflict(
  source: VersionedNormalizedApplicationPackage,
  target: VersionedNormalizedApplicationPackage,
  inheritedFrom: VersionedNormalizedApplicationPackage | undefined,
  changes: readonly CustomizationPatch[],
  origins: readonly { patchId: string }[],
): UpgradeFinding | undefined {
  if (source.languageVersion !== 'v6') return;
  const subject =
    retypedFormulaRule(source, target, inheritedFrom) ??
    retypedCalculatedDisplayField(source, target, inheritedFrom);
  if (!subject) return;
  const declaration =
    source.formulaRules?.find((r) => r.ruleId === subject) ??
    source.calculatedDisplayFields?.find((f) => f.fieldId === subject);
  const after = declarations(target);
  const conflict = bindings(
    declaration,
    declarations(inheritedFrom ?? source),
    after,
  )[0] ?? {
    code: 'INCOMPATIBLE_TYPE' as const,
    subject,
    expected: declaration,
    observed: after.get(subject) ?? null,
  };
  for (const [patchIndex, change] of changes.entries()) {
    if (
      (change.kind === 'addValidation' && change.rule.ruleId === subject) ||
      (change.kind === 'declareTakenLimit' &&
        takenRuleOf(source, change)?.ruleId === subject) ||
      (change.kind === 'addCalculatedDisplayField' &&
        change.field.fieldId === subject)
    ) {
      return {
        ...conflict,
        patchIndex,
        memberIndex: 0,
        editIndex: 0,
        patchKind: change.kind,
        ...(origins[patchIndex] && { patchId: origins[patchIndex].patchId }),
      };
    }
  }
  return conflict;
}

/** The limit that a change sets, in the design it leads to. */
const takenRuleOf = (
  {
    formulaRules,
  }: Extract<VersionedNormalizedApplicationPackage, { languageVersion: 'v6' }>,
  change: { readonly entity: string; readonly total: string },
) =>
  formulaRules?.find(
    (rule) =>
      rule.targetId === change.entity &&
      takenLimitSides(rule)?.total === change.total,
  );

function formulaConflicts(
  patch: SingleCustomizationPatch,
  original: Definition,
  trial: Definition,
  base: Definition,
  /** It stands in the place of the recorded one, and may be about another
   * field: what the recorded one was about says nothing of it. */
  another: boolean,
): ReplayConflict[] {
  if (
    patch.kind !== 'addValidation' &&
    patch.kind !== 'addCalculatedDisplayField' &&
    patch.kind !== 'declareTakenLimit'
  )
    return [];
  const before = normalizeApplicationPackage(
    original,
  ) as VersionedNormalizedApplicationPackage;
  const after = normalizeApplicationPackage(
    trial,
  ) as VersionedNormalizedApplicationPackage;
  if (before.languageVersion !== 'v6' || after.languageVersion !== 'v6')
    return [];
  if (another && patch.kind !== 'addValidation') return [];
  if (patch.kind === 'addCalculatedDisplayField') {
    if (
      retypedCalculatedDisplayField(
        { ...before, calculatedDisplayFields: [patch.field] },
        after,
      )
    )
      return [
        {
          code: 'INCOMPATIBLE_TYPE',
          subject: patch.field.fieldId,
          expected: patch.field.expression,
          observed: 'The destination binds a different operand contract.',
        },
      ];
    return [];
  }
  if (patch.kind === 'declareTakenLimit') {
    // TOTALS-RULE-1: asked of both sides; it has no example of its own.
    const rule = takenRuleOf(after, patch);
    return rule &&
      retypedFormulaRule({ ...before, formulaRules: [rule] }, after)
      ? [
          {
            code: 'INCOMPATIBLE_TYPE',
            subject: rule.ruleId,
            expected: rule.fieldAnchors,
            observed: 'The destination binds a different total or number.',
          },
        ]
      : [];
  }
  if (
    !another &&
    retypedFormulaRule({ ...before, formulaRules: [patch.rule] }, after)
  )
    return [
      {
        code: 'INCOMPATIBLE_TYPE',
        subject: patch.rule.ruleId,
        expected: patch.rule.fieldAnchors,
        observed:
          'The destination binds a different validation operand or action.',
      },
    ];
  const proof = compileLiteralFormulaRules(after);
  if (
    proof.status !== 'refused' ||
    !proof.message.includes('satisfying and violating')
  )
    return [];
  const constraints = (base.formulaRules as typeof after.formulaRules) ?? [];
  const alone = compileLiteralFormulaRules({
    ...after,
    formulaRules: [patch.rule],
  });
  const blockers = constraints
    .filter((rule) => {
      if (rule.targetId !== patch.rule.targetId) return false;
      const pair = compileLiteralFormulaRules({
        ...after,
        formulaRules: [rule, patch.rule],
      });
      return pair.status === 'refused' && alone.status === 'compiled';
    })
    .map((rule) => rule.ruleId);
  return [
    {
      code: 'UNSATISFIABLE_RULE',
      subject: patch.rule.ruleId,
      expected: {
        ruleId: patch.rule.ruleId,
        witness: 'satisfying and independently violating inputs',
      },
      observed: {
        constraints: blockers,
        subject: proof.subjectId,
        reason: proof.message,
      },
    },
  ];
}

function applyRefusal(
  patch: SingleCustomizationPatch,
  target: Definition,
  outcome: NonNullable<ReturnType<typeof applyOne>>,
): ReplayConflict {
  const ids = declarations(target);
  if (patch.kind === 'addRatePlanVersion')
    return {
      code: 'ID_COLLISION',
      subject: patch.ratePlan.id,
      expected: { id: patch.ratePlan.id, version: patch.ratePlan.version },
      observed: outcome.message,
    };
  if (patch.kind === 'arrangeLayout' && !ids.has(patch.surface))
    return {
      code: 'RETIRED_TARGET',
      subject: patch.surface,
      expected: patch.surface,
      observed: null,
    };
  if (patch.kind === 'addPresentationRevision') {
    const problem = presentationReplayProblem(
      normalizeApplicationPackage(target) as unknown as Parameters<
        typeof presentationReplayProblem
      >[0],
      patch,
    );
    if (problem)
      return {
        code: 'RETIRED_TARGET',
        subject: problem.subject,
        expected: patch.surface,
        observed: problem.message,
      };
  }
  // A button of a catalogue's entry is idle where the entry went or changed; it
  // never stops an upgrade.
  if (
    patch.kind === 'addPopupActionRevision' &&
    patch.target.kind !== 'engineAction'
  ) {
    const model = normalizeApplicationPackage(
      target,
    ) as unknown as LayoutDefinition;
    const surface = model.surfaces.find((s) => s.surfaceId === patch.surface);
    // TICK-ACT-1: such a button whose action went is idle, and stops nothing;
    // refused is only one that has no list to stand under.
    if (patch.target.kind === 'tickedRows')
      return {
        code: 'RETIRED_TARGET',
        subject: patch.surface,
        expected: patch.surface,
        observed: outcome.message,
      };
    const option =
      surface && boundPopupOption(popupOptions(model, surface), patch);
    if (
      !option ||
      option.target.contractVersion !== patch.target.contractVersion
    )
      return {
        code: option ? 'INCOMPATIBLE_TYPE' : 'RETIRED_TARGET',
        subject: patch.target.operationId,
        expected: patch.target.contractVersion,
        observed: option?.target.contractVersion ?? null,
      };
  }
  if (patch.kind === 'addRecordType') {
    const module = (target.modules as Member[]).find(
      (m) => String(m.label).toLowerCase() === patch.label.toLowerCase(),
    );
    if (module)
      return {
        code: 'ID_COLLISION',
        subject: String(module.moduleId),
        expected: { kind: patch.kind, label: patch.label },
        observed: { moduleId: module.moduleId, label: module.label },
      };
  }
  if (patch.kind === 'addDateTimeField') {
    const entity = patch.target.recordTypeId;
    const collision = (target.fields as Member[]).find(
      (f) =>
        f.fieldId === patch.fieldId ||
        ((f.entity as Member)?.targetId === entity &&
          String(f.label).toLowerCase() === patch.label.toLowerCase()),
    );
    if (collision)
      return {
        code: 'FIELD_COLLISION',
        subject: String(collision.fieldId),
        expected: { fieldId: patch.fieldId, label: patch.label },
        observed: { fieldId: collision.fieldId, label: collision.label },
      };
  }
  // POSTING-RULES-1: a retired type, or one the destination already posts.
  if (patch.kind === 'addPostingRule' || patch.kind === 'endPostingRule')
    return {
      code:
        ids.has(patch.entity) && ids.get(patch.entity)!.lifecycle !== 'retired'
          ? 'INCOMPATIBLE_TYPE'
          : 'RETIRED_TARGET',
      subject: patch.entity,
      expected: { kind: patch.kind, entity: patch.entity },
      observed: outcome.message,
    };
  if (patch.kind === 'declareOpenItemPosting') {
    const entity = ids.get(patch.entity);
    const collision =
      patch.shape?.lineRoleFieldId &&
      (target.fields as Member[]).find(
        (f) =>
          f.fieldId === patch.shape?.lineRoleFieldId ||
          ((f.entity as Member)?.targetId === patch.shape?.lineEntityId &&
            f.label === 'Posting role'),
      );
    return {
      code: collision
        ? 'FIELD_COLLISION'
        : entity
          ? 'INCOMPATIBLE_TYPE'
          : 'RETIRED_TARGET',
      subject: collision ? String(collision.fieldId) : patch.entity,
      expected: patch.shape,
      observed: outcome.message,
    };
  }
  // BILLING-BINDINGS 1a: the recorded IDs replay verbatim; a retired billed
  // or invoice type is absent, a recorded ID taken on the destination is a
  // collision, and anything else the apply refused is a changed contract.
  if (patch.kind === 'bindRatePlan') {
    const live = (entityId: string) =>
      (target.entities as Member[]).some(
        (e) => e.entityId === entityId && e.lifecycle !== 'retired',
      );
    const retired = [
      patch.billedType,
      ...(patch.drafts ? [patch.drafts.documentType] : []),
    ].find((entityId) => !live(entityId));
    if (retired)
      return {
        code: 'RETIRED_TARGET',
        subject: retired,
        expected: { kind: patch.kind, entity: retired },
        observed: outcome.message,
      };
    const recorded = patch.ids ? Object.entries(patch.ids) : [];
    const taken =
      'code' in outcome && outcome.code === 'CUSTOMIZE_DUPLICATE_LABEL'
        ? recorded.find(
            ([key, value]) =>
              key !== 'stem' &&
              key !== 'termsFieldId' &&
              value !== undefined &&
              ids.has(value),
          )
        : undefined;
    if (taken)
      return {
        code: 'ID_COLLISION',
        subject: String(taken[1]),
        expected: patch.ids,
        observed: outcome.message,
      };
    return {
      code: 'INCOMPATIBLE_TYPE',
      subject: patch.billedType,
      expected: { plan: patch.plan, billedType: patch.billedType },
      observed: outcome.message,
    };
  }
  // BOM-5: a flow names a record type and its lines; a retired one is
  // absent, and anything else the apply refused is a changed contract.
  if (patch.kind === 'declareItemFlow') {
    const live = (entityId: string) =>
      (target.entities as Member[]).some(
        (e) => e.entityId === entityId && e.lifecycle !== 'retired',
      );
    if (!live(patch.recordType))
      return {
        code: 'RETIRED_TARGET',
        subject: patch.recordType,
        expected: { kind: patch.kind, entity: patch.recordType },
        observed: outcome.message,
      };
    return {
      code: 'INCOMPATIBLE_TYPE',
      subject: patch.recordType,
      expected: {
        label: patch.label,
        direction: patch.direction,
        lines: patch.lines,
      },
      observed: outcome.message,
    };
  }
  // PARTS-FROM-STOCK slice 1: the recorded IDs replay verbatim; a retired
  // record type is absent, a recorded ID taken on the destination is a
  // collision, and anything else the apply refused is a changed contract.
  if (patch.kind === 'declareLineStock') {
    const live = (entityId: string) =>
      (target.entities as Member[]).some(
        (e) => e.entityId === entityId && e.lifecycle !== 'retired',
      );
    if (!live(patch.recordType))
      return {
        code: 'RETIRED_TARGET',
        subject: patch.recordType,
        expected: { kind: patch.kind, entity: patch.recordType },
        observed: outcome.message,
      };
    const recorded = patch.ids
      ? Object.entries(patch.ids).flatMap(([key, value]) =>
          key === 'stem' ? [] : Array.isArray(value) ? value : [value],
        )
      : [];
    const taken =
      'code' in outcome && outcome.code === 'CUSTOMIZE_DUPLICATE_LABEL'
        ? recorded.find((value) => value !== undefined && ids.has(value))
        : undefined;
    if (taken)
      return {
        code: 'ID_COLLISION',
        subject: String(taken),
        expected: patch.ids,
        observed: outcome.message,
      };
    return {
      code: 'INCOMPATIBLE_TYPE',
      subject: patch.recordType,
      expected: { recordType: patch.recordType, lines: patch.lines },
      observed: outcome.message,
    };
  }
  // BOM-1: the recorded fill ID replays verbatim; a retired record type, or
  // the record type its link names (resolved on the target), is absent, and
  // anything else the apply refused is a changed contract (its link, lines,
  // fields or states).
  if (patch.kind === 'declareLineFill') {
    const link = (target.relations as Member[]).find(
      (r) => r.relationId === patch.sourceLink,
    );
    const linked = (link?.targetEntity as { targetId?: unknown } | undefined)
      ?.targetId;
    const retired = [
      patch.recordType,
      ...(typeof linked === 'string' ? [linked] : []),
    ].find(
      (entityId) =>
        !(target.entities as Member[]).some(
          (e) => e.entityId === entityId && e.lifecycle !== 'retired',
        ),
    );
    if (retired)
      return {
        code: 'RETIRED_TARGET',
        subject: retired,
        expected: { kind: patch.kind, entity: retired },
        observed: outcome.message,
      };
    return {
      code: 'INCOMPATIBLE_TYPE',
      subject: patch.ids?.fillId ?? patch.sourceLink,
      expected: { recordType: patch.recordType, sourceLink: patch.sourceLink },
      observed: outcome.message,
    };
  }
  // BOM-3a: the member replays verbatim; a retired record type is absent,
  // and anything else the apply refused is a changed contract.
  if (patch.kind === 'declareStructure') {
    if (
      !(target.entities as Member[]).some(
        (e) => e.entityId === patch.recordType && e.lifecycle !== 'retired',
      )
    )
      return {
        code: 'RETIRED_TARGET',
        subject: patch.recordType,
        expected: { kind: patch.kind, entity: patch.recordType },
        observed: outcome.message,
      };
    return {
      code: 'INCOMPATIBLE_TYPE',
      subject: patch.recordType,
      expected: { recordType: patch.recordType, child: patch.child },
      observed: outcome.message,
    };
  }
  // TIME-CLOCK slice 1: the recorded IDs replay verbatim; a retired record
  // type is absent, and anything else the apply refused is a changed
  // contract (its block, or the rules this member supersedes).
  if (patch.kind === 'addTimeEntries' || patch.kind === 'setTimeClockRules') {
    if (
      patch.kind === 'addTimeEntries' &&
      !(target.entities as Member[]).some(
        (e) => e.entityId === patch.entityId && e.lifecycle !== 'retired',
      )
    )
      return {
        code: 'RETIRED_TARGET',
        subject: patch.entityId,
        expected: { kind: patch.kind, entity: patch.entityId },
        observed: outcome.message,
      };
    return {
      code: 'INCOMPATIBLE_TYPE',
      subject: patch.kind === 'addTimeEntries' ? patch.blockId : patch.revision,
      expected: patch.revision,
      observed: outcome.message,
    };
  }
  // WORK-LOG slice 1: the recorded block replays verbatim; a retired record
  // type is absent, and anything else the apply refused is a changed contract.
  if (patch.kind === 'addWorkLog') {
    if (
      !(target.entities as Member[]).some(
        (e) => e.entityId === patch.entityId && e.lifecycle !== 'retired',
      )
    )
      return {
        code: 'RETIRED_TARGET',
        subject: patch.entityId,
        expected: { kind: patch.kind, entity: patch.entityId },
        observed: outcome.message,
      };
    return {
      code: 'INCOMPATIBLE_TYPE',
      subject: patch.blockId,
      expected: patch.revision,
      observed: outcome.message,
    };
  }
  // X5-DOCGEN: the recorded IDs replay verbatim; a retired source or target
  // is absent, a recorded ID taken on the destination is a collision, and
  // anything else the apply refused is a changed contract.
  if (patch.kind === 'declareDocumentGeneration') {
    const live = (entityId: string) =>
      (target.entities as Member[]).some(
        (e) => e.entityId === entityId && e.lifecycle !== 'retired',
      );
    const to =
      patch.target.kind === 'create'
        ? [patch.target.entity]
        : patch.target.kind === 'credit' || patch.target.kind === 'unusedTime'
          ? [patch.target.document]
          : patch.target.kind === 'bill'
            ? [
                patch.target.document,
                // HOURS-TO-BILL-1: a retired rate table refuses the replay too.
                ...(patch.target.lines.kind === 'time' &&
                'table' in patch.target.lines.rate
                  ? [patch.target.lines.rate.table]
                  : []),
              ]
            : patch.target.kind === 'words' ||
                patch.target.kind === 'ready' ||
                patch.target.kind === 'dated' ||
                patch.target.kind === 'condition' ||
                patch.target.kind === 'answers' ||
                patch.target.kind === 'files' ||
                patch.target.kind === 'takeBack' ||
                patch.target.kind === 'moveLines' ||
                patch.target.kind === 'rules'
              ? []
              : patch.target.sources.flatMap((src) => [
                  src.entity,
                  // RATED-SOURCES-1: a retired looked-up table refuses the replay too.
                  ...('lookups' in src.price
                    ? (src.price.lookups ?? []).map((l) => l.table)
                    : []),
                ]);
    const retired = [patch.source, ...to].find((entityId) => !live(entityId));
    if (retired)
      return {
        code: 'RETIRED_TARGET',
        subject: retired,
        expected: { kind: patch.kind, entity: retired },
        observed: outcome.message,
      };
    const taken =
      'code' in outcome && outcome.code === 'CUSTOMIZE_DUPLICATE_LABEL'
        ? [patch.ids?.operationId, patch.ids?.permissionId].find(
            (value) => value !== undefined && ids.has(value),
          )
        : undefined;
    if (taken)
      return {
        code: 'ID_COLLISION',
        subject: taken,
        expected: patch.ids,
        observed: outcome.message,
      };
    return {
      code: 'INCOMPATIBLE_TYPE',
      subject: patch.source,
      expected: { label: patch.label, source: patch.source, target: to },
      observed: outcome.message,
    };
  }
  // CHANGE-KIND-SCAFFOLD-1: a descriptor kind whose plain sentence ends
  // with the blocking ID, as BOOKING-SLOT below.
  const blocking = changeKindDescriptor(patch.kind)?.replayBlockingId;
  if (blocking) {
    const subject = /\(([^()]+)\)$/u.exec(outcome.message)?.[1] ?? patch.kind;
    return {
      code: ids.has(subject) ? 'INCOMPATIBLE_TYPE' : 'RETIRED_TARGET',
      subject,
      expected: blocking.expected(patch as never),
      observed: outcome.message,
    };
  }
  if (
    patch.kind === 'declareBookableResource' ||
    patch.kind === 'declareBookingSlot' ||
    patch.kind === 'addBookingSlotTasks' ||
    patch.kind === 'limitBookingStates'
  ) {
    // BOOKING-SLOT: the plain sentence ends with the blocking ID.
    const subject = /\(([^()]+)\)$/u.exec(outcome.message)?.[1] ?? patch.kind;
    return {
      code: ids.has(subject) ? 'INCOMPATIBLE_TYPE' : 'RETIRED_TARGET',
      subject,
      expected:
        patch.kind === 'declareBookingSlot'
          ? patch.slotRevision
          : patch.kind === 'addBookingSlotTasks' ||
              patch.kind === 'limitBookingStates'
            ? patch.revision
            : patch.declarationRevision,
      observed: outcome.message,
    };
  }
  if (patch.kind === 'declareBookingClass' || isBookingRule(patch)) {
    // BOOKING-SLOT-2 class bridge: a plain sentence ends with the blocking ID.
    const subject =
      /\(([^()]+)\)$/u.exec(outcome.message)?.[1] ?? outcome.message;
    return {
      code: ids.has(subject) ? 'INCOMPATIBLE_TYPE' : 'RETIRED_TARGET',
      subject,
      expected: patch.declarationRevision,
      observed: ids.get(subject) ?? null,
    };
  }
  // TAX-2: a destination field occupying one of the generated tax fields.
  if (patch.kind === 'declareDocumentTax') {
    const collision = (target.fields as Member[]).find(
      (f) =>
        (f.entity as Member)?.targetId === patch.entity &&
        [
          'tax',
          'tax point',
          'tax as printed',
          ...(patch.rules ? ['place'] : []),
        ].includes(String(f.label).toLowerCase()),
    );
    if (collision)
      return {
        code: 'FIELD_COLLISION',
        subject: String(collision.fieldId),
        expected: { entity: patch.entity },
        observed: { fieldId: collision.fieldId, label: collision.label },
      };
    return {
      code: 'RETIRED_TARGET',
      subject: patch.entity,
      expected: { kind: patch.kind, entity: patch.entity },
      observed: outcome.message,
    };
  }
  // P2P-1: the destination retired the matched type, dropped its issuing
  // role, or already declares a match rule on it.
  if (patch.kind === 'declareDocumentMatch')
    return {
      code:
        outcome.status === 'refused' &&
        outcome.code === 'CUSTOMIZE_DUPLICATE_LABEL'
          ? 'ID_COLLISION'
          : 'RETIRED_TARGET',
      subject: patch.entity,
      expected: { kind: patch.kind, entity: patch.entity },
      observed: outcome.message,
    };
  if (patch.kind === 'addField' || patch.kind === 'addAddressField') {
    const label = patch.kind === 'addField' ? patch.field.label : patch.label;
    const collision = (target.fields as Member[]).find(
      (f) =>
        (f.entity as Member)?.targetId === patch.entity &&
        String(f.label).toLowerCase() === label.toLowerCase(),
    );
    if (collision)
      return {
        code: 'FIELD_COLLISION',
        subject: String(collision.fieldId),
        expected:
          patch.kind === 'addField'
            ? patch.field
            : { fieldId: patch.fieldId, label },
        observed: { fieldId: collision.fieldId, label: collision.label },
      };
  }
  // OPEN-ITEM-1 s3: the destination already declares the role of the type
  // (a collision), or lacks a field, state or action the role names.
  if (
    patch.kind === 'declareOpenItem' ||
    patch.kind === 'declareOpenItemApplication' ||
    patch.kind === 'declareOpenItemCarryIn'
  )
    return {
      code:
        outcome.message === OPEN_ITEM_ROLE_DECLARED ||
        outcome.message === OPEN_ITEM_CARRY_IN_DECLARED
          ? 'ID_COLLISION'
          : 'RETIRED_TARGET',
      subject: patch.entity,
      expected: { kind: patch.kind, entity: patch.entity },
      observed: outcome.message,
    };
  // CROSS-RECORD-RULES S1: a guardMove replays by labels; a retired record
  // type or linked type is absent, anything else is a changed contract.
  if (patch.kind === 'guardMove') {
    const { requires } = patch;
    // SIGNED-MOVE-1: the slot it waits for is gone or retired, or the
    // record type is; anything else is a changed contract.
    if (requires.kind === 'signed') {
      const live = (target.entities as Member[]).some(
        (e) => e.entityId === patch.entity && e.lifecycle !== 'retired',
      );
      const slot = (target.documentFields as Member[] | undefined)?.some(
        (field) =>
          field.fieldId === requires.field && field.lifecycle !== 'retired',
      );
      return {
        code: live && slot ? 'INCOMPATIBLE_TYPE' : 'RETIRED_TARGET',
        subject: live ? requires.field : patch.entity,
        expected: { action: patch.action, requires },
        observed: outcome.message,
      };
    }
    // OUTSIDE-1-A3: with no link of its own, the one of what has to name it.
    const link =
      'link' in requires && requires.link !== undefined
        ? requires.link
        : requires.kind === 'linkedHas'
          ? requires.named
          : undefined;
    const relation = (target.relations as Member[] | undefined)?.find(
      (r) => link !== undefined && r.relationId === link,
    );
    const linked = relation
      ? String(
          (
            relation[
              requires.kind === 'linkedHereIn' ||
              (requires.kind === 'linkedHas' && link === requires.named)
                ? 'sourceEntity'
                : 'targetEntity'
            ] as Member
          ).targetId,
        )
      : undefined;
    const retired = [patch.entity, linked].find(
      (entityId) =>
        entityId !== undefined &&
        !(target.entities as Member[]).some(
          (e) => e.entityId === entityId && e.lifecycle !== 'retired',
        ),
    );
    return {
      code:
        retired || (link && !relation) ? 'RETIRED_TARGET' : 'INCOMPATIBLE_TYPE',
      subject: retired ?? link ?? patch.entity,
      expected: { action: patch.action, requires },
      observed: outcome.message,
    };
  }
  if (patch.kind === 'narrowPermission' || patch.kind === 'unNarrowPermission')
    return {
      code:
        outcome.status === 'refused' &&
        outcome.code === 'CUSTOMIZE_DUPLICATE_LABEL'
          ? 'ID_COLLISION'
          : 'RETIRED_TARGET',
      subject: patch.target.id,
      expected: { roleKey: patch.roleKey, operationId: patch.target.id },
      observed: outcome.message,
    };
  // CODE-FLOW-1: the workflow it takes off is not there.
  if (patch.kind === 'saveWorkflow' && 'takenOff' in patch.workflow)
    return {
      code: 'RETIRED_TARGET',
      subject: patch.workflow.workflowId,
      expected: { workflow: patch.workflow.workflowId },
      observed: outcome.message,
    };
  // COMPANY-RULES-1: the rule, or CODE-READ-1 the query, it takes off is not there.
  if (patch.kind === 'removeCompanyRule')
    return {
      code: 'RETIRED_TARGET',
      subject: patch.logicBlockId,
      expected: { companyRule: patch.logicBlockId },
      observed: outcome.message,
    };
  // LABOUR-COST-1: the permission a "given by name" mark names.
  if (patch.kind === 'declarePermissionByName')
    return {
      code: 'RETIRED_TARGET',
      subject: patch.permission,
      expected: { permission: patch.permission, mark: patch.mark },
      observed: outcome.message,
    };
  // ROLE-PUBLISH-SIGNED-1: a destination that retired a selected permission
  // names it; another role holding the label is a collision.
  if (patch.kind === 'saveStaffRole') {
    const undeclared = Array.isArray(target.permissions)
      ? undeclaredStaffRolePermission(
          target.permissions as Member[],
          patch.role.applicationPermissions,
        )
      : null;
    return {
      code:
        outcome.status === 'refused' &&
        outcome.code === 'CUSTOMIZE_DUPLICATE_LABEL'
          ? 'ID_COLLISION'
          : 'RETIRED_TARGET',
      subject: undeclared ?? patch.role.roleKey,
      expected: patch.role,
      observed: outcome.message,
    };
  }
  // BOOKS-PARTS-1: a part that was never drafted here, on a page that has it.
  if (patch.kind === 'declareEnginePart')
    return {
      code: 'ID_COLLISION',
      subject: patch.page ?? patch.part,
      expected: { part: patch.part, show: patch.show },
      observed: outcome.message,
    };
  // BOOKS-START-1: it names no record type, only itself.
  if (patch.kind === 'declareReadySet')
    return {
      code: 'ID_COLLISION',
      subject: patch.set?.setId ?? patch.setId ?? patch.kind,
      expected: patch,
      observed: outcome.message,
    };
  // CHANGE-KIND-SCAFFOLD-1: a descriptor kind that names one record type.
  const replayEntity = changeKindDescriptor(patch.kind)?.replayEntity;
  if (replayEntity) {
    const entityId = replayEntity(patch as never);
    const live = (target.entities as Member[]).some(
      (e) => e.entityId === entityId && e.lifecycle !== 'retired',
    );
    return {
      code: live ? 'INCOMPATIBLE_TYPE' : 'RETIRED_TARGET',
      subject: entityId,
      expected: { kind: patch.kind, entity: entityId },
      observed: outcome.message,
    };
  }
  const subject =
    patch.kind === 'addPopupActionRevision'
      ? patch.actionId
      : String((target.package as Member).packageId);
  return {
    code: 'WHOLE_PACKAGE_FAILURE',
    subject,
    expected: patch.kind,
    observed: outcome.message,
  };
}

export interface ReplayFailure extends ReplayDiagnostics {
  status: 'replayConflict';
}
const without = (made: readonly Part[], standing: Definition): Part[] => {
  const there = parts(standing);
  return made.filter(({ sort, id }) => !there.has(`${sort} ${id}`));
};
interface Moves {
  readonly until: number;
  readonly moved: ReadonlyMap<string, string>;
}
/** A change that was made before the answer names a part by its ID of then. */
function follows(
  patch: SingleCustomizationPatch,
  index: number,
  moves: readonly Moves[],
): SingleCustomizationPatch {
  let text = JSON.stringify(patch);
  const before = text;
  for (const { until, moved } of moves)
    if (index < until)
      for (const [was, now] of moved)
        text = text.replaceAll(JSON.stringify(was), JSON.stringify(now));
  return text === before
    ? patch
    : (JSON.parse(text) as SingleCustomizationPatch);
}

/** What a change wrote where it was made, turned round; and the design of then,
 * without it and with it, for the IDs that its parts have. */
interface Wrote {
  readonly minus: readonly LiveEdit[];
  readonly earlier: Definition;
  readonly original: Definition;
}
/** Both forms are made on the design without the change, and only their
 * difference is written: what later changes wrote on it stands. */
function inOtherForm(
  design: Definition,
  { stood, form }: SaidLater,
  wrote: Wrote | undefined,
  applied: readonly SingleCustomizationPatch[],
): { readonly design: Definition } | { readonly message: string } {
  const without = wrote ? onLive(design, wrote.minus, true)! : design;
  const made = [stood, form].map((one) => {
    if (!one) return { design: without };
    const trial = structuredClone(without);
    const refused = applyOne(trial, one, applied);
    if (refused) return { message: refused.message };
    settleApplied(trial);
    const kept =
      wrote &&
      keepIdentities(trial, without, wrote.earlier, wrote.original, new Map());
    return kept ? { message: OTHER_PARTS } : { design: trial };
  });
  const [was, is] = made;
  if ('message' in was!) return { message: was.message! };
  if ('message' in is!) return { message: is.message! };
  return {
    design: onLive(design, edits(was!.design, is!.design), true)!,
  };
}

/** UPGRADE-REPAIR-1: the answers a replay is made with. */
export interface ReplayAnswers {
  /** Those of the design that is live: it stands as they say. */
  readonly live: readonly UpgradeAnswer[];
  /** With the ones given now, which hold where both speak of one place. */
  readonly all: readonly UpgradeAnswer[];
  /** CHANGE-1: the last change is an ending that is not live yet. */
  readonly ending?: boolean;
  /** CHANGE-1: something ended in what is played, and is left out already. */
  readonly over?: true;
}
/** CHANGE-1: another form of a change that names what came later cannot be made
 * at the place of the change. It is made where it was said. */
interface SaidLater {
  readonly at: number;
  readonly stood: SingleCustomizationPatch | null;
  readonly form: SingleCustomizationPatch;
}
export function replayCustomizationPatches(
  base: Definition,
  recordedChain: readonly CustomizationPatch[],
  origins: readonly ReplayOrigin[] = [],
  activeRoleKeys?: readonly string[],
  answers?: ReplayAnswers,
  /** CHANGE-1: how many of the changes `base` holds already. They are not made
   * again: they are only what later changes may ask about. */
  held = 0,
): AppliedCustomization | ReplayFailure {
  const later = new Map<string, SaidLater>();
  for (;;) {
    const made = replayOnce(
      base,
      recordedChain,
      origins,
      activeRoleKeys,
      answers,
      held,
      later,
    );
    if (made.status !== 'saidLater') return made;
    later.set(made.place, made.said);
  }
}
/** With what was said later left as it was until then. */
const untilSaid = (
  answers: readonly UpgradeAnswer[],
  later: ReadonlyMap<string, SaidLater>,
  recorded: (place: UpgradeAnswer) => SingleCustomizationPatch,
): readonly UpgradeAnswer[] =>
  later.size
    ? answers.flatMap((one): UpgradeAnswer[] => {
        const said = one.edit === undefined && later.get(placeKey(one));
        if (!said) return [one];
        const { earlier: _earlier, ...plain } = one;
        void _earlier;
        return said.stood === recorded(one)
          ? []
          : [
              {
                ...plain,
                answer: said.stood
                  ? { do: 'change', to: said.stood as unknown as Member }
                  : { do: 'leaveOut', with: [] },
              },
            ];
      })
    : answers;

function replayOnce(
  base: Definition,
  recordedChain: readonly CustomizationPatch[],
  origins: readonly ReplayOrigin[],
  activeRoleKeys: readonly string[] | undefined,
  answers: ReplayAnswers | undefined,
  held: number,
  later: ReadonlyMap<string, SaidLater>,
):
  | AppliedCustomization
  | ReplayFailure
  | {
      readonly status: 'saidLater';
      readonly place: string;
      readonly said: SaidLater;
    } {
  let authored = structuredClone(base);
  // CHANGE-1: what ended on the live design is left out, and what has another
  // form since stands in it, like what is answered to a version of ours.
  const patchIds = recordedChain.map((_, index) => origins[index]?.patchId);
  const stands = whatStands(recordedChain, patchIds, answers?.all);
  const live = answers?.ending
    ? whatStands(recordedChain.slice(0, -1), patchIds, answers.live)
    : whatStands(recordedChain, patchIds, answers?.live);
  const chain = played(recordedChain, stands);
  const recordedAt = ({ patchId, member }: UpgradeAnswer) =>
    membersOf(recordedChain[patchIds.indexOf(patchId)]!)[member]!;
  const given = answered(untilSaid(stands.answers, later, recordedAt));
  // The chain as it is made on this base: without what is left out, and with
  // what stands in the place of another. Without answers it is the chain.
  const madeHere = given.any
    ? answeredMembers(chain, patchIds, given)
    : undefined;
  const chainHere = madeHere ? asChain(madeHere) : chain;
  /** The chain as it stands today. */
  const stoodAs = live.answers.length
    ? answeredMembers(
        chain,
        patchIds,
        answered(untilSaid(live.answers, later, recordedAt)),
      )
    : undefined;
  /** What each of them wrote where it was made, by its place. */
  const wrote = new Map<string, Wrote>();
  /** Parts that stand elsewhere by an answer, for the changes made before it. */
  const moves: Moves[] = [];
  const knownFrom = new Set([
    ...(answers?.live ?? []).flatMap((one) => [
      one.changes,
      ...(one.earlier ?? []).map(({ changes }) => changes),
    ]),
    ...[...stands.endings.keys()].map((index) => index + 1),
  ]);
  let original: Definition | undefined;
  const report: ReplayFailure = {
    status: 'replayConflict',
    findings: [],
    blocked: [],
  };
  const failedIds = new Map<string, EditLocation>();
  const failedLayouts = new Map<string, EditLocation>();
  const applied: SingleCustomizationPatch[] = [];
  const historical: SingleCustomizationPatch[] = [];
  const superseded: Partial<Record<string, ReadonlySet<string>>> = {
    ...describedBoardSupersession(() => supersededBoardRevisions(chainHere)),
    addMapViewRevision: supersededBoardRevisions(chainHere),
    addRecordTemplateBindingRevision: supersededBoardRevisions(
      chainHere,
      'addRecordTemplateBindingRevision',
    ),
  };
  const pastReports = supersededReports(chainHere);
  const pastPresentations = supersededPresentations(chainHere);
  /** Whether a later change of a chain takes a booking declaration off. */
  const takenOffIn = (of: readonly CustomizationPatch[]) => {
    const rules = retiredBookingRules(of);
    const classes = retiredBookingClasses(of);
    const resources = retiredBookableResources(of);
    return (patch: SingleCustomizationPatch) =>
      (patch.kind === 'declareBookingClass' &&
        (classes.has(patch) || !patch.choices)) ||
      (isBookingRule(patch) && (rules.has(patch) || !patch.choices)) ||
      (patch.kind === 'declareBookableResource' &&
        (resources.has(patch) || !patch.choices));
  };
  const takenOffRecorded = takenOffIn(chain);
  const takenOffHere = given.any ? takenOffIn(chainHere) : takenOffRecorded;
  if (held) {
    for (const of of madeHere?.slice(0, held) ?? [])
      applied.push(...of.filter((one) => one !== null));
    if (!madeHere)
      applied.push(
        ...chain
          .slice(0, held)
          .flatMap((one) => (one.kind === 'changeSet' ? one.patches : [one])),
      );
    historical.push(
      ...stoodBefore(held, recordedChain, patchIds, answers?.live ?? []),
    );
  }
  for (const [patchIndex, change] of chain.entries()) {
    if (patchIndex < held) continue;
    const origin = origins[patchIndex];
    if (origin?.parent) original = structuredClone(origin.parent);
    // What was made after an answered upgrade knows the chain as answered then.
    if (knownFrom.has(patchIndex))
      historical.splice(
        0,
        historical.length,
        ...stoodBefore(
          patchIndex,
          recordedChain,
          patchIds,
          answers?.live ?? [],
        ),
      );
    for (const [place, said] of later) {
      if (said.at !== patchIndex) continue;
      const swapped = inOtherForm(authored, said, wrote.get(place), applied);
      if ('design' in swapped) {
        authored = swapped.design;
        applied.push(said.form);
        continue;
      }
      const [patchId, member] = place.split('/') as [string, string];
      report.findings.push({
        patchIndex: patchIds.indexOf(patchId),
        memberIndex: Number(member),
        editIndex: 0,
        patchId,
        patchKind: said.form.kind,
        code: 'INCOMPATIBLE_TYPE',
        subject: said.form.kind,
        expected: said.form.kind,
        observed: swapped.message,
      });
    }
    const members = change.kind === 'changeSet' ? change.patches : [change];
    const here = madeHere?.[patchIndex] ?? members;
    for (const [memberIndex, recorded] of members.entries()) {
      /** What is made on this base; the recorded one also where it is left out. */
      const answeredAs = here[memberIndex] ?? recorded;
      const patch = follows(answeredAs, patchIndex, moves);
      const leftOut = here[memberIndex] === null;
      const stoodHere = authored;
      const at: EditLocation = {
        patchIndex,
        memberIndex,
        editIndex: 0,
        patchKind: recorded.kind,
        ...(origin && { patchId: origin.patchId }),
      };
      const before = original && declarations(original);
      const layoutKey =
        patch.kind === 'addLayoutRevision'
          ? patch.surface + '/' + patch.mode
          : undefined;
      const layout =
        original && patch.kind === 'addLayoutRevision' && origin?.differentBase
          ? historicalLayout(original as unknown as LayoutDefinition, patch)
          : undefined;
      if (layout) layout.leftOut = given.edits(origin?.patchId, memberIndex);
      const admission = [change.kind, patch.kind].find(
        (kind) => !UPGRADE_PATCH_KINDS.has(kind),
      );
      const earlier = original;
      original = original && structuredClone(original);
      // Made as recorded, or passed over where that is no longer possible
      // (`madeAsRecorded`): here it only never is a conflict.
      const retiredBooking = takenOffHere(patch);
      const invalid =
        original &&
        applyOne(
          original,
          recorded,
          historical,
          undefined,
          undefined,
          takenOffRecorded(recorded),
          members.slice(0, memberIndex),
        );
      historical.push(recorded);
      if (invalid) {
        report.findings.push({
          ...at,
          code: 'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
          subject: recorded.kind,
          expected: origin?.patchId,
          observed: invalid.message,
        });
        return report;
      }
      if (original) settleApplied(original);
      const created =
        before && original
          ? [...declarations(original).keys()].filter((id) => !before.has(id))
          : [];
      const place =
        origin?.patchId !== undefined
          ? placeKey({ patchId: origin.patchId, member: memberIndex })
          : undefined;
      if (leftOut && place && later.has(place) && earlier && original)
        wrote.set(place, {
          minus: [],
          earlier,
          original: structuredClone(original),
        });
      if (leftOut) {
        // Answered: it is not made. Only a choice, or a stage with its way on,
        // stays where it was, for records can stand there. What names anything
        // else of it is told as resting on it: nothing goes along in silence.
        const stood =
          stoodAs?.[patchIndex]?.[memberIndex] ??
          given.stood(origin?.patchId, memberIndex) ??
          recorded;
        const less = staysOf(stood);
        if (less) {
          const trial = structuredClone(authored);
          if (applyOne(trial, less, applied) === null) {
            settleApplied(trial);
            const first = stood !== recorded && staysOf(recorded);
            const then = first && earlier && structuredClone(earlier);
            if (then && applyOne(then, first, historical.slice(0, -1)) === null)
              keepIdentities(trial, authored, earlier!, then, new Map());
            authored = trial;
          }
        }
        // Under its name of today, and still the same choice or stage.
        let today = original;
        if (stood !== recorded && earlier && original) {
          const made = structuredClone(earlier);
          if (
            applyOne(made, stood, historical.slice(0, -1)) === null &&
            !keepIdentities(made, earlier, earlier, original, new Map())
          ) {
            keepChoices(authored, made);
            today = made;
          }
        }
        if (original) keepChoices(authored, original);
        const stays = new Set(
          [...parts(authored).values()].map(({ id }) => id),
        );
        // CHANGE-1: what holds values is put away where it was made, so that
        // what was made after it has the place it has in the live design.
        if (today && earlier && place && stands.ended.has(place))
          putAwayHere(authored, today, earlier);
        // Out of the design that is live already it stops nothing: what rested
        // on it went with it then, and what came later was made without it. A
        // page that comes back can so be arranged again (`failedLayouts`).
        if (stoodAs?.[patchIndex]?.[memberIndex] === null) continue;
        for (const id of created) if (!stays.has(id)) failedIds.set(id, at);
        if (layoutKey) failedLayouts.set(layoutKey, at);
        continue;
      }
      if (layout) layout.externalFailures = failedIds;
      const refs =
        layout && patch.kind === 'addLayoutRevision'
          ? [patch.surface]
          : referencedIds(patch);
      const blockedBy =
        (layoutKey && failedLayouts.get(layoutKey)) ||
        [...refs].map((id) => failedIds.get(id)).find((v) => !!v);
      const conflicts: ReplayConflict[] = [];
      if (blockedBy) report.blocked.push({ ...at, blockedBy });
      else if (admission)
        conflicts.push({
          code: 'KIND_NOT_ADMITTED',
          subject: admission,
          expected: 'admitted',
          observed: null,
        });
      else {
        const target = declarations(authored);
        if (
          patch.kind === 'narrowPermission' &&
          activeRoleKeys &&
          !activeRoleKeys.includes(patch.roleKey) &&
          !chain
            .slice(patchIndex + 1)
            .some(
              (p) =>
                p.kind === 'unNarrowPermission' &&
                p.roleKey === patch.roleKey &&
                p.target.id === patch.target.id,
            )
        )
          conflicts.push({
            code: 'RETIRED_TARGET',
            subject: patch.roleKey,
            expected: { roleKey: patch.roleKey, active: true },
            observed: null,
          });
        // A Board checks its own bindings by stable ID, and only on the last
        // revision of each Board surface (ADR-0086 items 4 and 5).
        const board =
          isDescribedBoardRevision(patch) ||
          patch.kind === 'addRecordTemplateBindingRevision' ||
          patch.kind === 'addMapViewRevision'
            ? {
                check: (superseded[patch.kind]?.has(patch.revisionId)
                  ? 'identity'
                  : origin?.differentBase === false
                    ? 'authoring'
                    : 'structural') as BoardCheck,
                problem: undefined as BoardApplyProblem | undefined,
              }
            : undefined;
        // A superseded Report or presentation revision is checked by
        // identity only; the last revision of each is checked in full. A
        // retired presentation is carried, never validated, so it too is
        // checked by identity only: the old rules it carries never refuse.
        const identityOnly =
          retiredBooking ||
          ((patch.kind === 'addReportRevision' ||
            patch.kind === 'addMeasureRevision') &&
            pastReports.has(patch.revisionId)) ||
          (patch.kind === 'addPresentationRevision' &&
            (pastPresentations.has(patch.revisionId) ||
              patch.status === 'retired'));
        if (
          before &&
          !layout &&
          !board &&
          patch.kind !== 'addReportRevision' &&
          patch.kind !== 'addMeasureRevision' &&
          !identityOnly
        )
          conflicts.push(...bindings(patch, before, target));
        if (patch.kind === 'addMapPlacement' && !conflicts.length) {
          const surface = target.get(patch.surfaceId);
          const layout =
            surface &&
            currentLayout(
              authored as unknown as LayoutDefinition,
              surface,
              'detail',
            );
          if (
            !layout?.body.sections.some(
              (section) => section.id === patch.sectionId,
            )
          )
            conflicts.push({
              code: 'RETIRED_TARGET',
              subject: patch.sectionId,
              expected: { surface: patch.surfaceId, section: patch.sectionId },
              observed: null,
            });
        }
        for (const id of created) {
          // One taken off later is passed over where its place is taken.
          if (
            !retiredBooking &&
            target.has(id) &&
            !(
              patch.kind === 'addRecordType' &&
              id.endsWith(':module.custom_record-types')
            ) &&
            // CODE-SCREEN-1: a list that has its columns by now keeps them.
            !(
              patch.kind === 'saveLogicBlock' &&
              patch.arranged?.columns.some(({ columnId }) => columnId === id)
            )
          )
            conflicts.push({
              code: id.includes(':field.') ? 'FIELD_COLLISION' : 'ID_COLLISION',
              subject: id,
              expected: declarations(original!).get(id),
              observed: target.get(id),
            });
        }
        if (!conflicts.length) {
          const trial = structuredClone(authored);
          const stages =
            given.any && earlier ? stagesAway(trial, earlier) : null;
          const destinationPatch = origin?.differentBase
            ? rebindArchivedPopup(authored, patch)
            : patch;
          const outcome = applyOne(
            trial,
            destinationPatch,
            applied,
            layout,
            board,
            identityOnly,
            here.slice(0, memberIndex).filter((one) => one !== null),
          );
          // CHANGE-1: without what ended it says what stands there already: it
          // set that back once, and now there is nothing to set back.
          if (
            outcome &&
            (stands.endings.size > 0 || answers?.over) &&
            earlier &&
            original &&
            saysAlready(authored, edits(earlier, original))
          ) {
            applied.push(destinationPatch);
          } else if (outcome) {
            const subject =
              ('subject' in outcome && outcome.subject) || outcome.message;
            if (board?.problem?.conflicts.length)
              conflicts.push(...board.problem.conflicts);
            else if (
              patch.kind === 'addReportRevision' ||
              patch.kind === 'addMeasureRevision'
            )
              conflicts.push({
                code: target.has(subject)
                  ? 'INCOMPATIBLE_TYPE'
                  : 'RETIRED_TARGET',
                subject,
                expected:
                  patch.kind === 'addReportRevision'
                    ? patch.reportId
                    : patch.measureId,
                observed: target.get(subject) ?? null,
              });
            else if (
              layout &&
              (layout.findings.length || layout.blocked.length)
            ) {
              conflicts.push(...layout.findings);
              report.blocked.push(
                ...layout.blocked.map((b) => ({
                  ...at,
                  editIndex: b.editIndex,
                  blockedBy:
                    typeof b.blockedBy === 'number'
                      ? { ...at, editIndex: b.blockedBy }
                      : b.blockedBy,
                })),
              );
            } else conflicts.push(applyRefusal(patch, authored, outcome));
          } else {
            settleApplied(trial);
            stages?.();
            // What stands in the place of another keeps its identities. What
            // only follows a part to its new place has parts of its own there.
            const moved = new Map<string, string>();
            const kept =
              answeredAs === recorded || !earlier || !original
                ? null
                : keepIdentities(trial, authored, earlier, original, moved);
            const before = given.instead(origin?.patchId, memberIndex)?.stages;
            for (const { from, patch: stage } of before?.slice(0, -1) ?? []) {
              const lived = origins.find(
                ({ parent }, index) => index >= from && parent,
              )?.parent;
              if (kept || !lived) continue;
              for (const [was, then] of partsOf(stage, created, lived))
                if (then !== (moved.get(was) ?? was))
                  moved.set(then, moved.get(was) ?? was);
            }
            if (moved.size)
              moves.push({ until: before?.at(-1)?.from ?? Infinity, moved });
            if (kept)
              conflicts.push({
                code: 'INCOMPATIBLE_TYPE',
                subject: kept,
                expected: recorded.kind,
                observed: OTHER_PARTS,
              });
            if (
              original &&
              patch.kind === 'addRecordType' &&
              patch.pricedLines &&
              recorded.kind === 'addRecordType'
            ) {
              const expected = pricedRecordBinding(original, recorded.label);
              const observed = pricedRecordBinding(trial, patch.label);
              if (
                !expected ||
                !observed ||
                canonicalize(expected) !== canonicalize(observed)
              )
                conflicts.push({
                  code: 'INCOMPATIBLE_TYPE',
                  subject: expected?.rule.fieldId ?? patch.label,
                  expected,
                  observed,
                });
            }
            if (original)
              conflicts.push(
                ...formulaConflicts(
                  patch,
                  original,
                  trial,
                  base,
                  given.instead(origin?.patchId, memberIndex) !== undefined,
                ),
              );
            if (!conflicts.length) {
              // What is made again under its old name is there again.
              if (failedIds.size) {
                const stood = parts(authored);
                for (const [key, { id }] of parts(trial))
                  if (!stood.has(key)) failedIds.delete(id);
              }
              authored = trial;
              applied.push(destinationPatch);
            }
          }
        }
      }
      if (place !== undefined && stands.forms.has(place)) {
        const { at: saidAt, stood } = stands.forms.get(place)!;
        // It may name something that came after the change it is a form of.
        if (
          (conflicts.length || blockedBy) &&
          !later.has(place) &&
          saidAt > patchIndex
        )
          return {
            status: 'saidLater',
            place,
            said: { at: saidAt, stood, form: patch },
          };
        if (later.has(place) && earlier && original)
          wrote.set(place, {
            minus: edits(authored, stoodHere),
            earlier,
            original: structuredClone(original),
          });
      }
      if (conflicts.length || blockedBy || layout?.blocked.length) {
        const blockedOrigin = layout?.blocked[0]?.blockedBy;
        const cause =
          blockedBy ||
          (typeof blockedOrigin === 'object' && !layout?.findings.length
            ? blockedOrigin
            : {
                ...at,
                editIndex:
                  layout?.findings[0]?.editIndex ??
                  (typeof blockedOrigin === 'number' ? blockedOrigin : 0),
              });
        for (const id of created) failedIds.set(id, cause);
        if (layoutKey) failedLayouts.set(layoutKey, cause);
        if (patch.kind === 'arrangeLayout')
          for (const id of [...(patch.order ?? []), ...(patch.upFront ?? [])])
            failedIds.set(id, cause);
        if (patch.kind === 'addLayoutRevision') {
          for (const [editIndex, edit] of patch.edits.entries()) {
            if (edit.kind === 'rename') continue;
            const from = layout?.blocked.find(
              (b) => b.editIndex === editIndex,
            )?.blockedBy;
            if (from !== undefined)
              failedIds.set(
                edit.id,
                typeof from === 'number' ? { ...at, editIndex: from } : from,
              );
            else if (
              !layout ||
              blockedBy ||
              layout.findings.some((f) => f.editIndex === editIndex)
            )
              failedIds.set(edit.id, blockedBy || { ...at, editIndex });
          }
        }
        report.findings.push(...conflicts.map((c) => ({ ...at, ...c })));
      }
    }
  }
  // With answers, what rests on something that was left out is asked as well.
  if (report.findings.length || (given.any && report.blocked.length)) {
    report.findings.sort(
      (a, b) =>
        (a.patchIndex ?? Infinity) - (b.patchIndex ?? Infinity) ||
        (a.memberIndex ?? Infinity) - (b.memberIndex ?? Infinity) ||
        (a.editIndex ?? Infinity) - (b.editIndex ?? Infinity) ||
        a.subject.localeCompare(b.subject, 'en'),
    );
    return report;
  }
  authored.package = {
    ...(authored.package as Member),
    provenance: 'tenantAuthored',
  };
  return {
    status: 'applied',
    authored,
    permissionBindings: customPermissionBindings(authored),
  };
}
