import { neededByCode } from './code-ring.js';
import { mustBeGiven } from './older-may-lack.js';
import { askableActs, gateIds } from './app-alone.js';
import { compiledApprovalAmount } from './approval-amount.js';
import { askedWhenWords } from './asked-when.js';
import { DOCUMENT_PERMISSIONS, documentAttachPermission } from './documents.js';
import { doneByOwnStep } from './move-condition.js';
import type { MoveConditionDefinition } from './move-condition-schema.js';
import type { Condition } from './condition.js';
import { relationLinkLabel } from './link-label.js';
import { allSettableFields } from './linked-step.js';
import { recordNumberFieldIds } from './linked-names.js';
import { costsAndWhatTellsThem } from './outside-costs.js';
import type {
  OutsideForm,
  OutsideFormField,
  OutsideFormLines,
} from './outside-form-schema.js';
import { outsideViewsOf } from './outside-view.js';
import { active, rows, target, type Json } from './record-fact.js';
import { recordReadQuery } from './record-read-query.js';
import { fieldLabels } from './role-reads.js';
import {
  startingEvidence,
  startingValueFields,
  startingValues,
  type StartingValueDeclaration,
} from './starting-value-schema.js';
import {
  broughtByOutside,
  guardNeedKind,
  type BroughtByOutside,
  type NeedKind,
  type StepNeed,
} from './step-needs.js';

/**
 * OUTSIDE-1-C6, "Ask outside": what people who are no members may fill in, for
 * any record type a company keeps. One optional v6 key, `outsideForms`. Like a
 * view it is a choice and no grant: no site opens by it, nothing is saved by it,
 * and it does no action. What is sent one day is one new record, in its first
 * stage, which a person of the company takes further.
 *
 * Somebody outside never answers what a person has to answer. No field an
 * action, a button, an approval or a rule of another record looks at stands on
 * a form (`gateIds`), and nothing that is an amount. The one exception is what
 * the named step asks for and a stranger can say or bring; a field that anything
 * else looks at as well stays off even then.
 */
export * from './outside-form-schema.js';

export const outsideFormsOf = (def: unknown): readonly OutsideForm[] =>
  rows(def, 'outsideForms') as unknown as readonly OutsideForm[];
export const declaresOutsideForms = (def: unknown): boolean =>
  outsideFormsOf(def).length > 0;

/** An older reader would show a page with a hole in it, or refuse its part.
 * Provisional: renumbered at merge. */
export const OUTSIDE_FORM_SURFACE_READER = 414;

/** How something is filled in; `file`: a place for files. */
export type OutsideBox =
  | 'text'
  | 'number'
  | 'date'
  | 'moment'
  | 'time'
  | 'choice'
  | 'yesNo'
  | 'address'
  | 'file';
export interface OutsideFormChoice {
  readonly id: string;
  readonly label: string;
}
export interface OutsideFormBox extends OutsideFormChoice {
  readonly box: OutsideBox;
  readonly options?: readonly OutsideFormChoice[];
}
export interface OutsideFormTable {
  readonly relationId: string;
  readonly label: string;
  readonly entityId: string;
  readonly fields: readonly OutsideFormBox[];
  /** Whole numbers and quantities: how many. */
  readonly many: readonly OutsideFormChoice[];
  /** A link of the line and a view for everyone that shows what it names. */
  readonly chosen: readonly (OutsideFormChoice & {
    readonly relationId: string;
    readonly viewId: string;
  })[];
}
/** A record type a form can make, and what may be chosen of it. */
export interface OutsideFormType {
  readonly entityId: string;
  readonly label: string;
  readonly fields: readonly OutsideFormBox[];
  readonly lines: readonly OutsideFormTable[];
  /** The actions a new record can take, by their operation. */
  readonly steps: readonly OutsideFormChoice[];
  /** Where a price that was said can be kept, and the moment. */
  readonly amounts: readonly OutsideFormChoice[];
  readonly moments: readonly OutsideFormChoice[];
}

const own = (def: unknown, section: string, entityId: string): Json[] =>
  rows(def, section).filter(
    (one) =>
      active(one) &&
      (one.entity ? target(one.entity) : String(one.entityId)) === entityId,
  );
const kindOf = (field: Json): string =>
  String((field.fieldType as Json | undefined)?.kind);

const BOXES: Readonly<Record<string, OutsideBox>> = {
  textFieldType: 'text',
  integerFieldType: 'number',
  quantityFieldType: 'number',
  dateFieldType: 'date',
  dateTimeFieldType: 'moment',
  timeFieldType: 'time',
  enumFieldType: 'choice',
  booleanFieldType: 'yesNo',
  addressFieldType: 'address',
};

/** What of a type a person fills in as it is, by the kind of the field alone.
 * Never an amount, for a number with decimals can be a price; never what says
 * what an amount is in, how it is taxed or where it is booked; never what the
 * platform or the design writes. */
function boxesIn(
  def: unknown,
): (entityId: string) => readonly OutsideFormBox[] {
  const settable = new Set(
    allSettableFields(def).map(
      ({ entityId, field }) => `${entityId} ${field.fieldId}`,
    ),
  );
  const kept = new Set<unknown>([
    ...costsAndWhatTellsThem(def),
    ...recordNumberFieldIds({
      fields: rows(def, 'fields'),
      surfaces: rows(def, 'surfaces'),
    } as unknown as Parameters<typeof recordNumberFieldIds>[0]),
    ...['derivedDecimals', 'derivedTotals', 'rollups'].flatMap((section) =>
      rows(def, section).map(({ fieldId }) => fieldId),
    ),
    ...writtenByRules(def),
    ...rows(def, 'stateMachines').map(
      (one) => (one.stateField as Json | undefined)?.fieldId,
    ),
    // One of a closed list the platform keeps, such as a currency.
    ...rows(def, 'logicalFields').flatMap((one) =>
      one.allowedValues === undefined ? [] : [one.fieldId],
    ),
  ]);
  const others = JSON.stringify([
    rows(def, 'fields').map(({ fieldType }) => fieldType),
    rows(def, 'entities').map(({ reportSource }) => reportSource ?? null),
  ]);
  const options = (field: Json) =>
    rows(field.fieldType, 'options').map((one) => ({
      id: String(one.optionId),
      label: String(one.label),
    }));
  return (entityId) => [
    ...own(def, 'fields', entityId).flatMap((field): OutsideFormBox[] => {
      const id = String(field.fieldId);
      const box = BOXES[kindOf(field)];
      if (
        !box ||
        field.numbering !== undefined ||
        id.endsWith('_line_number') ||
        kept.has(id) ||
        // In what another field is counted or paid.
        others.includes(`"${id}"`) ||
        (['text', 'date', 'choice', 'yesNo'].includes(box) &&
          !settable.has(`${entityId} ${id}`))
      )
        return [];
      return [
        {
          id,
          label: String(field.label ?? id),
          box,
          ...(box === 'choice' && { options: options(field) }),
        },
      ];
    }),
    ...rows(def, 'documentFields')
      .filter(
        (one) =>
          active(one) && one.entityId === entityId && one.type === 'files',
      )
      .map((one) => ({
        id: String(one.fieldId),
        label: String(one.label),
        box: 'file' as const,
      })),
  ];
}

/** What a rule that finds a value reads of what a person typed. */
const TYPED: ReadonlySet<string> = new Set([
  'headerDateFieldId',
  'headerFieldId',
  'quantityFieldId',
  'referenceFieldId',
]);
/** What a rule of the design writes beside or instead of a person: the proof
 * of a value that was found, never the value itself, which a person may change. */
function writtenByRules(def: unknown): readonly string[] {
  const all = rows(def, 'resolvedValues');
  const starts = startingValues(all as unknown as StartingValueDeclaration[]);
  const beside = starts.flatMap((rule) => startingEvidence(rule));
  const found: string[] = [];
  const walk = (value: unknown, key: string): void => {
    if (typeof value === 'string') {
      if (key.endsWith('FieldId') && !TYPED.has(key)) found.push(value);
    } else if (Array.isArray(value)) for (const one of value) walk(one, key);
    else if (typeof value === 'object' && value !== null)
      for (const [below, one] of Object.entries(value)) walk(one, below);
  };
  walk(
    all.filter((one) => !(starts as readonly unknown[]).includes(one)),
    '',
  );
  return [...beside, ...found];
}

/** What a design fills in by itself when nobody does; with `by`, only what it
 * can fill in while no other link than these is given. */
const startsByItself = (
  def: unknown,
  by?: readonly string[],
): ReadonlySet<string> =>
  new Set(
    startingValues(
      rows(def, 'resolvedValues') as unknown as StartingValueDeclaration[],
    ).flatMap((rule) =>
      by &&
      (JSON.stringify(rule).match(/[\w.]+:relation\.[\w.-]+/gu) ?? []).some(
        (id) => !by.includes(id),
      )
        ? []
        : startingValueFields(rule),
    ),
  );

/** Every ID that something waits for before it lets a record go on; approvals
 * too, which ask by an amount, by lines or by conditions of their own. */
function gatesOf(def: unknown): ReadonlySet<string> {
  const machines = rows(def, 'stateMachines').map((machine) => ({
    ...machine,
    transitions: rows(machine, 'transitions').map((move) => {
      const approval = move.approval as Json | undefined;
      if (!approval) return move;
      const { amount, lines, inOrder } = approval;
      // Without a field of its own it goes by the total the order page shows.
      const by =
        amount &&
        compiledApprovalAmount(
          def as Parameters<typeof compiledApprovalAmount>[0],
          target(machine.entity),
          amount,
        );
      return { ...move, approvalConditions: [amount, by, lines, inOrder] };
    }),
  }));
  // Whoever says yes here puts the record on a page for people outside; looked
  // for like any other gate, so that what such a yes starts from counts too.
  const shows = outsideViewsOf(def).flatMap(({ only }) =>
    only ? [only.fieldId] : [],
  );
  return gateIds({
    ...(def as object),
    stateMachines: machines,
    operations: [...rows(def, 'operations'), { showsConditions: shows }],
  });
}

/** One thing the named step asks. */
export interface OutsideAsk {
  /** As the step's own reader names it: the rule, or its place among the
   * conditions of the action (`thingsAsked` of the provider). */
  readonly key: string;
  readonly kind: NeedKind;
  /** What somebody outside brings of it on this form; null: the company
   * answers it, and they read nothing of what it is. */
  readonly brought: BroughtByOutside | null;
  /** The field, the place for files, the list of lines or the words. */
  readonly about?: string;
  /** Of words: what is agreed to. */
  readonly words?: { readonly title: string; readonly text: string };
  /** Asked only of some, and by what: in words, and each field that says it. */
  readonly only?: { readonly words: string; readonly by: readonly string[] };
}
interface Asked extends OutsideAsk {
  readonly at: { readonly condition: number } | { readonly rule: string };
}

/** Every field and link that stands somewhere in a condition. */
function namesIn(value: unknown): readonly string[] {
  const found = new Set<string>();
  const walk = (one: unknown, key: string): void => {
    if (typeof one === 'string') {
      if (/^(?:fieldId|relationIds?|throughRelationId)$/u.test(key))
        found.add(one);
    } else if (Array.isArray(one)) for (const each of one) walk(each, key);
    else if (typeof one === 'object' && one !== null)
      for (const [below, each] of Object.entries(one)) walk(each, below);
  };
  walk(value, '');
  return [...found].sort();
}

const moveOf = (def: unknown, form: OutsideForm) => {
  const operation = rows(def, 'operations').find(
    (one) => active(one) && one.operationId === form.step,
  );
  const id = target((operation?.effect as Json | undefined)?.transition);
  const machine = own(def, 'stateMachines', form.entityId)[0];
  const move = rows(machine, 'transitions').find(
    (one) => one.transitionId === id,
  );
  return operation && machine && move ? { operation, machine, move } : null;
};

/** What the named step asks, by the kind each thing has for the action itself
 * (`step-needs.ts`), before it is said who brings it. */
function askedBy(def: unknown, form: OutsideForm): readonly Asked[] {
  const at = moveOf(def, form);
  if (!at) return [];
  const labels = fieldLabels(def);
  const places = new Map(
    rows(def, 'documentFields').map((one) => [String(one.fieldId), one]),
  );
  /** What says of which records it is asked: "asked only when", and the "when"
   * of a rule. Both count where both stand. */
  const only = (
    askedWhen: unknown,
    when?: unknown,
  ): Pick<OutsideAsk, 'only'> => {
    const names = namesIn(when);
    const words = [
      ...(askedWhen
        ? [askedWhenWords(def, form.entityId, askedWhen as Condition)]
        : []),
      ...(names.length
        ? [
            `“${names.map((id) => labels.get(id) ?? relationLinkLabel(def as Json, id)).join('”, “')}” says of which`,
          ]
        : []),
    ];
    return words.length
      ? {
          only: {
            words: words.join(', and '),
            by: [...new Set([...namesIn(askedWhen), ...names])].sort(),
          },
        }
      : {};
  };
  // One that the action's own step brings about is not asked, and has no place.
  const judgedHere = rows(at.move, 'conditions').filter(
    (one) =>
      !doneByOwnStep(def, at.move, one as unknown as MoveConditionDefinition),
  );
  return [
    ...rows(at.move, 'conditions').flatMap((one, index): Asked[] => {
      const place = judgedHere.indexOf(one);
      if (one.otherwise !== 'refuse' || place < 0) return [];
      const kind = one.kind as NeedKind;
      const consent = one.consent as
        { consentId: string; title: string; text: string } | undefined;
      const about = consent?.consentId ?? one.fieldId ?? one.relationId;
      return [
        {
          key: String(place),
          kind,
          brought: broughtByOutside(kind),
          ...(about !== undefined && { about: String(about) }),
          ...(consent && {
            words: { title: consent.title, text: consent.text },
          }),
          ...only(one.askedWhen),
          at: { condition: index },
        },
      ];
    }),
    ...rows(def, 'formulaRules').flatMap((rule): Asked[] => {
      if (
        !active(rule) ||
        !((rule.boundOperationIds ?? []) as readonly unknown[]).includes(
          form.step,
        )
      )
        return [];
      const names = namesIn(rule.predicate);
      const evidence = names.flatMap((id) => {
        const place = places.get(id);
        return place
          ? [
              place.type === 'signature'
                ? { fieldId: id, kind: 'signature' }
                : { fieldId: id },
            ]
          : [];
      });
      const kind = guardNeedKind({
        rule: rule as never,
        ...(evidence.length > 0 && { evidence }),
      });
      const [about] = (rule.fieldAnchors ?? []) as readonly string[];
      const thing = evidence[0]?.fieldId ?? about;
      const others = names.filter((id) => id !== thing);
      return [
        {
          key: String(rule.ruleId),
          kind,
          brought: broughtByOutside(kind),
          ...(thing !== undefined && { about: thing }),
          ...only(
            rule.askedWhen,
            kind === 'filledWhen' && others.length > 0
              ? (rule.predicate as { terms: unknown[] }).terms[0]
              : undefined,
          ),
          at: { rule: String(rule.ruleId) },
        },
      ];
    }),
  ];
}

/** The design without these things the step asks, so that what is left says
 * what else looks at them. */
function without(def: unknown, form: OutsideForm, some: readonly Asked[]) {
  const conditions = new Set(
    some.flatMap(({ at }) => ('condition' in at ? [at.condition] : [])),
  );
  const ruled = new Set(
    some.flatMap(({ at }) => ('rule' in at ? [at.rule] : [])),
  );
  const move = moveOf(def, form)?.move;
  return {
    ...(def as object),
    stateMachines: rows(def, 'stateMachines').map((machine) => ({
      ...machine,
      transitions: rows(machine, 'transitions').map((one) =>
        one === move
          ? {
              ...one,
              conditions: rows(one, 'conditions').filter(
                (_, index) => !conditions.has(index),
              ),
            }
          : one,
      ),
    })),
    formulaRules: rows(def, 'formulaRules').flatMap((rule) => {
      if (!ruled.has(String(rule.ruleId))) return [rule];
      const left = (rule.boundOperationIds as readonly string[]).filter(
        (id) => id !== form.step,
      );
      return left.length ? [{ ...rule, boundOperationIds: left }] : [];
    }),
  };
}

interface Judged {
  readonly asks: readonly OutsideAsk[];
  /** What something looks at, but for what this step asks a stranger for. */
  readonly gates: ReadonlySet<string>;
  /** What this step asks a stranger for. */
  readonly brings: ReadonlySet<string>;
}
function judged(
  def: unknown,
  form: OutsideForm,
  boxesOf = boxesIn(def),
): Judged {
  const boxes = new Map(boxesOf(form.entityId).map((one) => [one.id, one.box]));
  const asked = askedBy(def, form);
  let mine = asked.filter(({ brought, about }) => {
    const box = boxes.get(about ?? '');
    return brought === 'filledIn'
      ? box !== undefined && box !== 'file'
      : brought === 'file'
        ? box === 'file'
        : brought === 'line'
          ? form.lines?.relationId === about
          : brought === 'words';
  });
  // One that something else looks at is the company's; and what is asked by it
  // looks at the record again.
  for (;;) {
    const gates = gatesOf(without(def, form, mine));
    const left = mine.filter(
      ({ brought, about }) =>
        (brought !== 'filledIn' && brought !== 'file') || !gates.has(about!),
    );
    if (left.length === mine.length) {
      const brings = new Set(mine.map(({ about }) => about!));
      return {
        gates,
        brings,
        asks: asked.map(({ at, ...one }) => {
          void at;
          return mine.some((some) => some.at === at)
            ? one
            : { ...one, brought: null };
        }),
      };
    }
    mine = left;
  }
}

/** What the step this form names asks, and who brings each of it. One answer,
 * for the check of the design, the preview, the owner's terms and the sending. */
export const outsideAsks = (
  def: unknown,
  form: OutsideForm,
): readonly OutsideAsk[] => judged(def, form).asks;

/** What people read of all that only the company can answer, whatever it is and
 * however it stands: else a limit or a check would be told by its absence. */
export const COMPANY_LOOKS = 'The company looks at this.';

/**
 * What somebody outside reads of one record they are making, out of what the
 * step's own reader says of it (`step-needs.ts` of the provider): what is still
 * missing of what they bring, and whether the company looks at anything. The
 * last is told by the design alone, so the page is the same whether such a
 * thing is met or not. `unsure`: something they bring could not be judged, or
 * the reader says nothing of it though it is asked of every record. Nothing may
 * be sent while anything is `missing` or `unsure`.
 */
export function outsideStanding(
  asks: readonly OutsideAsk[],
  needs: readonly Pick<StepNeed, 'key' | 'asked' | 'state'>[],
): {
  readonly missing: readonly OutsideAsk[];
  readonly company: boolean;
  readonly unsure: boolean;
} {
  const standing = asks.flatMap((ask) => {
    if (ask.brought === null) return [];
    const need = needs.find(({ key }) => key === ask.key);
    // What the reader leaves out is plainly not asked of this record.
    if (!need) return [{ ask, state: ask.only ? 'met' : 'unread' }];
    // CHANGE-ACT: what the action asks for with its press stands on this form,
    // and whoever fills in the form is asked for it here.
    const state = need.state === 'press' ? 'missing' : need.state;
    return [{ ask, state: need.asked === 'yes' ? state : 'unread' }];
  });
  return {
    missing: standing.flatMap(({ ask, state }) =>
      state === 'missing' ? [ask] : [],
    ),
    company: asks.some(({ brought }) => brought === null),
    unsure: standing.some(
      ({ state }) => state === 'unread' || state === 'looked',
    ),
  };
}

/** Every record type a form can make, and what can be chosen of it. */
export function outsideFormTypes(
  def: unknown,
  /** Only these types. */
  wanted?: ReadonlySet<string>,
): readonly OutsideFormType[] {
  const boxesOf = boxesIn(def);
  const written = writtenByDesign(def);
  const makes = askableActs(def);
  const made = new Set(
    rows(def, 'operations').flatMap((one) => {
      const effect = one.effect as Json | undefined;
      return effect?.kind === 'createRecordEffect' &&
        makes.has(target(one.permission))
        ? [target(effect.entity)]
        : [];
    }),
  );
  const relations = rows(def, 'relations').filter(active);
  const lineTypes = new Set(
    relations
      .filter(({ ownership }) => ownership === 'parentScopedChild')
      .map(({ sourceEntity }) => target(sourceEntity)),
  );
  const types = new Map(
    rows(def, 'entities')
      .filter(active)
      .map((one) => [String(one.entityId), one]),
  );
  const labels = fieldLabels(def);
  const gates = gatesOf(def);
  const moves = new Map(
    rows(def, 'operations').flatMap((one) => {
      const effect = one.effect as Json | undefined;
      return active(one) && effect?.kind === 'transitionStateEffect'
        ? [[target(effect.transition), String(one.operationId)] as const]
        : [];
    }),
  );
  const views = outsideViewsOf(def).filter(
    ({ audience }) => audience.kind === 'everyone',
  );
  return [...types].flatMap(([entityId, type]) => {
    if (
      (wanted && !wanted.has(entityId)) ||
      lineTypes.has(entityId) ||
      !made.has(entityId) ||
      type.companyOwnership !== 'entityOwned' ||
      !recordReadQuery(def as object, entityId)
    )
      return [];
    const machines = own(def, 'stateMachines', entityId);
    if (machines.length > 1) return [];
    const [machine] = machines;
    const steps = rows(machine, 'transitions').flatMap((move) => {
      const operationId = moves.get(String(move.transitionId));
      return operationId !== undefined &&
        target(move.fromState) === target(machine!.initialState)
        ? [{ id: operationId, label: String(move.label) }]
        : [];
    });
    // Asked by one of its first actions: the check says with which one.
    const asked = new Set(
      steps.flatMap(({ id }) =>
        askedBy(def, { entityId, step: id } as OutsideForm).flatMap((one) =>
          one.brought && one.about ? [one.about] : [],
        ),
      ),
    );
    const free = <T extends OutsideFormChoice>(all: readonly T[]) =>
      all.filter(({ id }) => !gates.has(id) || asked.has(id));
    const named = (all: readonly Json[]) =>
      all
        .map(({ fieldId }) => String(fieldId))
        .filter((id) => !gates.has(id))
        .map((id) => ({ id, label: labels.get(id) ?? id }));
    const plain = own(def, 'fields', entityId);
    return [
      {
        entityId,
        label: String(type.label),
        fields: free(boxesOf(entityId)),
        lines: relations.flatMap((link) => {
          const line = target(link.sourceEntity);
          if (
            link.ownership !== 'parentScopedChild' ||
            target(link.targetEntity) !== entityId ||
            !made.has(line) ||
            !types.has(line)
          )
            return [];
          const all = boxesOf(line).filter(
            ({ id, box }) => box !== 'file' && !gates.has(id),
          );
          return [
            {
              relationId: String(link.relationId),
              label: String(types.get(line)!.label),
              entityId: line,
              fields: all,
              many: all
                .filter(({ box }) => box === 'number')
                .map(({ id, label }) => ({ id, label })),
              chosen: relations.flatMap((one) => {
                const relationId = String(one.relationId);
                return one.ownership === 'reference' &&
                  target(one.sourceEntity) === line &&
                  !gates.has(relationId)
                  ? views
                      .filter(
                        (view) => view.entityId === target(one.targetEntity),
                      )
                      .map(({ viewId, title }) => ({
                        id: `${relationId}>${viewId}`,
                        label: `“${title}”, as its ${relationLinkLabel(def as Json, relationId)}`,
                        relationId,
                        viewId,
                      }))
                  : [];
              }),
            },
          ];
        }),
        steps,
        amounts: named(
          plain.filter(
            (one) =>
              (kindOf(one) === 'moneyFieldType' ||
                // An amount a company made, by what it is counted in.
                rows(type.reportSource, 'amounts').some(
                  ({ fieldId }) => fieldId === one.fieldId,
                )) &&
              !written(one),
          ),
        ),
        moments: named(
          plain.filter(
            (one) => kindOf(one) === 'dateTimeFieldType' && !written(one),
          ),
        ),
      },
    ];
  });
}
/** Whether the design writes a field itself. */
function writtenByDesign(def: unknown): (field: Json) => boolean {
  const ids = new Set<unknown>([
    ...['derivedDecimals', 'derivedTotals', 'rollups'].flatMap((section) =>
      rows(def, section).map(({ fieldId }) => fieldId),
    ),
    ...writtenByRules(def),
    ...startsByItself(def),
  ]);
  return ({ fieldId, numbering }) =>
    numbering !== undefined || ids.has(fieldId);
}

export interface OutsideFormProblem {
  readonly subject: string;
  readonly rule: string;
}

/** The one check of the block; Customize apply and the compiler call it. */
export function outsideFormProblem(def: unknown): OutsideFormProblem | null {
  const forms = outsideFormsOf(def);
  if (!forms.length) return null;
  const boxesOf = boxesIn(def);
  const types = new Map(
    outsideFormTypes(def, new Set(forms.map(({ entityId }) => entityId))).map(
      (one) => [one.entityId, one],
    ),
  );
  const costs = costsAndWhatTellsThem(def);
  const labels = fieldLabels(def);
  // RING-1: a box that a program of the company has to have is asked too.
  const neededBoxes = neededByCode(def, 'create');
  for (const form of forms) {
    const no = (subject: string, rule: string) => ({
      subject,
      rule: `The form “${form.title}”: ${rule}`,
    });
    const type = types.get(form.entityId);
    if (!type)
      return no(
        form.entityId,
        'no form can make a record of this type. It makes one of a type that belongs to one company, with a page of its own and a plain way to add one.',
      );
    const { gates, asks, brings } = judged(def, form, boxesOf);
    const nameOf = (id: string) => `“${labels.get(id) ?? id}”`;
    /** Why this field is not one a stranger fills in. */
    const wrong = (
      { fieldId }: OutsideFormField,
      boxes: readonly OutsideFormBox[],
    ): string | null =>
      gates.has(fieldId) && !brings.has(fieldId)
        ? `${nameOf(fieldId)} is looked at by an action, an approval or a rule, so a person of the company answers it. Take it off the form${form.step ? '' : ', or name the action that asks for it'}.`
        : boxes.some(({ id }) => id === fieldId)
          ? null
          : `${nameOf(fieldId)} is an amount, or something the application or the company fills in. Nobody outside can say it.`;
    /** What must be there on every such record, and what brings it. */
    const unfilled = (
      entityId: string,
      filled: ReadonlySet<string>,
      links: readonly string[],
      state?: string,
    ): string | undefined => {
      const started = startsByItself(def, links);
      return [
        ...own(def, 'fields', entityId).filter(
          (one) =>
            (mustBeGiven(one) || neededBoxes.has(String(one.fieldId))) &&
            one.numbering === undefined &&
            one.defaultValue === undefined &&
            !String(one.fieldId).endsWith('_line_number'),
        ),
        ...rows(def, 'relations').filter(
          (one) =>
            active(one) &&
            mustBeGiven(one) &&
            one.ownership !== 'parentScopedChild' &&
            target(one.sourceEntity) === entityId,
        ),
      ]
        .map((one) => String(one.fieldId ?? one.relationId))
        .find((id) => id !== state && !filled.has(id) && !started.has(id));
    };
    const needed = (id: string, what: string) =>
      no(
        id,
        `every ${what} needs ${labels.has(id) ? nameOf(id) : `the link “${relationLinkLabel(def as Json, id)}”`}, and the form does not ask it. Put it on the form, or let the ${what} be saved without it.`,
      );
    const boxes = boxesOf(form.entityId);
    for (const field of form.fields) {
      const rule = wrong(field, boxes);
      if (rule) return no(field.fieldId, rule);
    }
    if (form.step && !type.steps.some(({ id }) => id === form.step))
      return no(
        form.step,
        'choose an action that a new record can take, from its first stage.',
      );
    // What a stranger wrote never stands before everyone unread.
    const first = target(
      own(def, 'stateMachines', form.entityId)[0]?.initialState,
    );
    const open = outsideViewsOf(def).find(
      ({ audience, entityId, only, stateIds }) =>
        audience.kind === 'everyone' &&
        entityId === form.entityId &&
        !only &&
        stateIds?.includes(first),
    );
    if (open)
      return no(
        open.viewId,
        `“${open.title}” shows everyone these records from their first stage on, so what a stranger sends would stand there unread. Leave that stage out of the view, or show only records that say yes in a field.`,
      );
    // Nor by a yes that the design itself fills in on a new record.
    const yes = outsideViewsOf(def).find(
      ({ audience, entityId, only }) =>
        audience.kind === 'everyone' &&
        entityId === form.entityId &&
        only !== undefined &&
        (startsByItself(def).has(only.fieldId) ||
          own(def, 'fields', entityId).some(
            ({ fieldId, defaultValue }) =>
              fieldId === only.fieldId && defaultValue !== undefined,
          )),
    );
    if (yes)
      return no(
        yes.viewId,
        `“${yes.title}” shows everyone the records that say yes in ${nameOf(yes.only!.fieldId)}, and the application may fill that in by itself. Then what a stranger sends could stand there unread. Let a person say it.`,
      );
    const missing = unfilled(
      form.entityId,
      new Set([
        ...form.fields.map(({ fieldId }) => fieldId),
        ...asks.flatMap(({ brought, about, only }) =>
          brought && about && !only ? [about] : [],
        ),
      ]),
      [],
      String(
        (
          own(def, 'stateMachines', form.entityId)[0]?.stateField as
            Json | undefined
        )?.fieldId,
      ),
    );
    if (missing) return needed(missing, type.label);
    const { lines } = form;
    if (lines) {
      const table = type.lines.find(
        ({ relationId }) => relationId === lines.relationId,
      );
      if (!table)
        return no(lines.relationId, 'choose one listed kind of its lines.');
      for (const field of lines.fields) {
        const rule = wrong(field, table.fields);
        if (rule) return no(field.fieldId, rule);
      }
      const { chosen, manyField } = lines;
      const gone = chosen?.viewIds.find(
        (viewId) =>
          !table.chosen.some(
            (one) =>
              one.viewId === viewId && one.relationId === chosen.relationId,
          ),
      );
      if (gone !== undefined)
        return no(
          gone,
          'a line is chosen from a view of “Show outside” for everyone, by a link of the line to what it shows that no action, approval or rule looks at.',
        );
      if (
        manyField !== undefined &&
        !table.many.some(({ id }) => id === manyField)
      )
        return no(
          manyField,
          `${nameOf(manyField)} cannot say how many: choose a whole number or a quantity of the line that nothing else looks at.`,
        );
      if (!chosen && lines.fields.length === 0)
        return no(
          lines.relationId,
          'say from which view a line is chosen, or what is filled in on it.',
        );
      const empty = unfilled(
        table.entityId,
        new Set([
          ...lines.fields.map(({ fieldId }) => fieldId),
          ...(chosen ? [chosen.relationId] : []),
          ...(manyField ? [manyField] : []),
        ]),
        [lines.relationId, ...(chosen ? [chosen.relationId] : [])],
      );
      if (empty) return needed(empty, table.label);
    }
    if (form.dates) {
      const { from, until } = form.dates;
      const boxOf = (id: string) =>
        form.fields.some(({ fieldId }) => fieldId === id)
          ? boxes.find((one) => one.id === id)?.box
          : undefined;
      const kind = boxOf(from);
      if (
        from === until ||
        kind !== boxOf(until) ||
        (kind !== 'date' && kind !== 'moment')
      )
        return no(
          from,
          'from and until are two dates that stand on the form, both with a time or both without.',
        );
    }
    if (form.said) {
      const { amountField, atField } = form.said;
      if (gates.has(amountField) || gates.has(atField))
        return no(
          amountField,
          `an action, an approval or a rule goes by ${nameOf(gates.has(amountField) ? amountField : atField)}. What was said outside decides nothing: keep it in a field that nothing goes by.`,
        );
      if (
        !type.amounts.some(({ id }) => id === amountField) ||
        !type.moments.some(({ id }) => id === atField) ||
        form.fields.some(({ fieldId }) => fieldId === atField)
      )
        return no(
          amountField,
          'the price that was said is kept in an amount, and its moment in a date with a time, that nobody and nothing else fills in.',
        );
    }
    for (const { brought, only } of asks) {
      const cost = brought && only?.by.find((id) => costs.has(id));
      if (cost)
        return no(
          cost,
          `${moveOf(def, form)!.move.label as string} asks something only of some records, by ${nameOf(cost)}, which tells what an item costs. Whether it is asked would tell a stranger. Ask it by something else, or name another action.`,
        );
    }
  }
  return null;
}

/** What an ask is, for the company's own people alone. */
const NEED_WORDS: Readonly<Record<NeedKind, string>> = {
  textGiven: 'something is filled in',
  filledWhen: 'something is filled in',
  filesGiven: 'a file is there',
  hasLine: 'there is a line',
  wordsAgreed: 'somebody agreed to words',
  linkedIn: 'a linked record is in a stage',
  linkedStage: 'a linked record is in a stage',
  notBooked: 'it is not booked',
  linesIn: 'its lines have certain answers',
  partsTaken: 'its parts were taken from stock',
  clocksStopped: 'nobody is clocked in',
  partsBack: 'its parts are back',
  partsBilled: 'its parts are billed',
  linkedHereIn: 'the records that name it are in a stage',
  countedInFull: 'nothing is left to count',
  linkedActive: 'a linked record is still there',
  planHolds: 'the work plan at its place holds',
  linksAgree: 'two links agree',
  noOther: 'no other record says the same',
  creditLimit: 'a credit limit holds',
  billsPaid: 'its bills are paid',
  bankMatched: 'the bank showed its money',
  unchangedFor: 'something was not changed lately',
  linkedHas: 'another record names it',
  signed: 'a document is signed',
  whenThen: 'something has a certain answer',
};

export interface BoundOutsideBox extends OutsideFormBox {
  /** Nothing is sent without it. */
  readonly must?: true;
  /** The step asks it only of some records, in words for staff. */
  readonly only?: string;
}
/** A form with all a page needs to draw it, resolved once. */
export interface BoundOutsideForm {
  readonly formId: string;
  readonly entityId: string;
  readonly title: string;
  readonly intro?: string;
  readonly typeLabel: string;
  /** Its own fields, then what the step asks beside them. */
  readonly fields: readonly BoundOutsideBox[];
  readonly dates?: { readonly from: string; readonly until: string };
  readonly lines?: {
    readonly label: string;
    readonly fields: readonly BoundOutsideBox[];
    readonly chosen: readonly {
      readonly viewId: string;
      readonly title: string;
    }[];
    readonly many?: string;
    readonly must?: true;
  };
  readonly words: readonly {
    readonly id: string;
    readonly title: string;
    readonly text: string;
    readonly only?: string;
  }[];
  readonly after: string;
  /** For staff alone: what only the company answers, and what asks it. */
  readonly step?: { readonly label: string; readonly looks: readonly string[] };
  readonly said?: string;
  readonly keepDays: number;
}

/** Only for a design `outsideFormProblem` has nothing against. */
export function bindOutsideForms(def: unknown): readonly BoundOutsideForm[] {
  const labels = fieldLabels(def);
  const views = new Map(
    outsideViewsOf(def).map(({ viewId, title }) => [viewId, title]),
  );
  const boxesOf = boxesIn(def);
  const types = new Map(
    outsideFormTypes(
      def,
      new Set(outsideFormsOf(def).map(({ entityId }) => entityId)),
    ).map((one) => [one.entityId, one]),
  );
  const neededBoxes = neededByCode(def, 'create');
  return outsideFormsOf(def).map((form): BoundOutsideForm => {
    const type = types.get(form.entityId)!;
    const { asks } = judged(def, form, boxesOf);
    const boxes = boxesOf(form.entityId);
    const bound = (
      fields: readonly OutsideFormField[],
      from: readonly OutsideFormBox[],
      asked: readonly OutsideAsk[] = [],
    ): BoundOutsideBox[] =>
      fields.map(({ fieldId, must }) => {
        const mine = asked.filter(({ about }) => about === fieldId);
        // Asked of every record by one thing, it is asked, whatever another says.
        const always =
          must === true ||
          neededBoxes.has(fieldId) ||
          mine.some(({ only }) => !only);
        const some = [
          ...new Set(mine.flatMap(({ only }) => (only ? [only.words] : []))),
        ].join('; or ');
        return {
          ...from.find(({ id }) => id === fieldId)!,
          ...(always && { must: true as const }),
          ...(!always && some && { only: some }),
        };
      });
    const own = new Set(form.fields.map(({ fieldId }) => fieldId));
    const brought = asks.filter(
      ({ brought }) => brought === 'filledIn' || brought === 'file',
    );
    const lines: OutsideFormLines | undefined = form.lines;
    const table = type.lines.find(
      ({ relationId }) => relationId === lines?.relationId,
    );
    const step = form.step && type.steps.find(({ id }) => id === form.step);
    return {
      formId: form.formId,
      entityId: form.entityId,
      title: form.title,
      ...(form.intro && { intro: form.intro }),
      typeLabel: type.label,
      fields: bound(
        [
          ...form.fields,
          ...[...new Set(brought.map(({ about }) => about!))]
            .filter((id) => !own.has(id))
            .map((fieldId) => ({ fieldId })),
        ],
        boxes,
        brought,
      ),
      ...(form.dates && { dates: form.dates }),
      ...(lines &&
        table && {
          lines: {
            label: table.label,
            fields: bound(lines.fields, table.fields),
            chosen: (lines.chosen?.viewIds ?? []).map((viewId) => ({
              viewId,
              title: views.get(viewId) ?? viewId,
            })),
            ...(lines.manyField && {
              many: labels.get(lines.manyField) ?? lines.manyField,
            }),
            ...((lines.must ||
              asks.some(
                ({ brought, only }) => brought === 'line' && !only,
              )) && {
              must: true as const,
            }),
          },
        }),
      words: asks.flatMap(({ about, brought, words, only }) =>
        brought === 'words' && words
          ? [{ id: about!, ...words, ...(only && { only: only.words }) }]
          : [],
      ),
      after: form.after,
      ...(step && {
        step: {
          label: step.label,
          looks: asks.flatMap(({ brought, kind, about }) =>
            brought === null
              ? [
                  `${NEED_WORDS[kind]}${about !== undefined && labels.has(about) ? ` (“${labels.get(about)!}”)` : ''}`,
                ]
              : [],
          ),
        },
      }),
      ...(form.said && {
        said: labels.get(form.said.amountField) ?? form.said.amountField,
      }),
      keepDays: form.keepDays,
    };
  });
}
export const boundOutsideForms = (surfacePayload: unknown) =>
  rows(
    surfacePayload,
    'outsideForms',
  ) as unknown as readonly BoundOutsideForm[];

const list = (all: readonly string[]) => all.join(', ');
/**
 * What a form asks and does, whole, for whoever approves it and for the owner
 * who signs it with a passkey: the same sentences.
 */
export function outsideFormSays(def: unknown, form: OutsideForm): string {
  const [one] = bindOutsideForms({
    ...(def as object),
    outsideForms: [form],
  });
  const { fields, lines, words, step } = one!;
  const said = (all: readonly BoundOutsideBox[]) =>
    list(
      all.map(
        ({ label, options, must, only }) =>
          `${label}${options ? ` (${list(options.map((each) => each.label))})` : ''}${must ? ', which must be there' : only ? `, asked only of some: ${only}` : ''}`,
      ),
    );
  const labels = fieldLabels(def);
  // A question that comes and goes tells something of what it goes by.
  const shown = new Set([
    ...fields.map(({ id }) => id),
    ...JSON.stringify(
      outsideViewsOf(def).filter(
        ({ audience }) => audience.kind === 'everyone',
      ),
    ).split('"'),
  ]);
  const told = [
    ...new Set(
      outsideAsks(def, form).flatMap(({ brought, only }) =>
        brought && only
          ? only.by.filter((id) => labels.has(id) && !shown.has(id))
          : [],
      ),
    ),
  ].map((id) => `“${labels.get(id)!}”`);
  const mine = new Set(fields.map(({ id }) => id));
  const theirs = [
    ...new Set(
      outsideAsks(def, form).flatMap(({ brought, only }) =>
        brought && only ? only.by.filter((id) => mine.has(id)) : [],
      ),
    ),
  ].map((id) => `“${labels.get(id)!}”`);
  const first = own(def, 'stateMachines', form.entityId)[0];
  const stage = rows(first, 'states').find(
    ({ stateId }) => stateId === target(first!.initialState),
  );
  return [
    `“${one!.title}” lets people nobody knows send one new ${one!.typeLabel}${stage ? `, in the stage “${String(stage.label)}”` : ''}`,
    ...(one!.intro ? [`Above it stands “${one!.intro}”`] : []),
    `They fill in: ${said(fields) || 'nothing of the record itself'}`,
    ...(lines
      ? [
          `Of its lines, “${lines.label}”${lines.must ? ', at least one' : ''}: ${list(
            [
              ...lines.chosen.map(({ title }) => `chosen from “${title}”`),
              ...(lines.many ? [`how many (${lines.many})`] : []),
              ...(lines.fields.length ? [said(lines.fields)] : []),
            ],
          )}`,
        ]
      : []),
    ...words.map(
      ({ title, text, only }) =>
        `They agree to “${title}”${only ? `, asked only of some: ${only}` : ''}, which says “${text}”`,
    ),
    ...(step
      ? [
          `It asks what “${step.label}” asks, and does not do it: a person of the company does${step.looks.length ? `. Of ${step.looks.length === 1 ? 'one thing' : `${String(step.looks.length)} things`} it asks they read only “${COMPANY_LOOKS}”: ${list(step.looks)}` : ''}`,
        ]
      : []),
    ...(told.length
      ? [
          `Whether something is asked goes by ${list(told)}, which is not shown outside, so they can guess at it`,
        ]
      : []),
    ...(theirs.length
      ? [
          `They say themselves whether something is asked of them, by ${list(theirs)}`,
        ]
      : []),
    ...(one!.said
      ? [
          `The price they were told is written into “${one!.said}”, by nobody’s hand`,
        ]
      : []),
    `What was sent is meant to be kept ${String(one!.keepDays)} days when nothing comes of it`,
    `Then they read “${one!.after}”`,
  ].join('. ');
}

/** What an owner signs of one form: all that says what is asked and of whom. A
 * change of any of it closes the form until a new yes; and so does a change
 * that makes something look at one of its fields. */
export function outsideFormSigned(
  def: unknown,
  form: OutsideForm,
): {
  readonly signs: readonly unknown[];
  readonly fieldIds: readonly string[];
} {
  const at = moveOf(def, form);
  const [type] = outsideFormTypes(def, new Set([form.entityId]));
  const { gates, asks } = judged(def, form);
  const fieldIds = [
    ...new Set([
      ...form.fields.map(({ fieldId }) => fieldId),
      ...(form.lines?.fields.map(({ fieldId }) => fieldId) ?? []),
      ...(form.lines?.manyField ? [form.lines.manyField] : []),
      ...(form.lines ? [form.lines.relationId] : []),
      ...(form.lines?.chosen ? [form.lines.chosen.relationId] : []),
      ...(form.said ? Object.values(form.said) : []),
      ...asks.flatMap(({ brought, about }) =>
        brought && about ? [about] : [],
      ),
    ]),
  ].sort();
  // And what the "when" of something they bring goes by: made in another way it
  // asks other people.
  const by = asks.flatMap(({ brought, only }) =>
    brought && only ? only.by : [],
  );
  return {
    fieldIds: [...new Set([...fieldIds, ...by])].sort(),
    signs: [
      form,
      outsideFormSays(def, form),
      type!.label,
      own(def, 'stateMachines', form.entityId).map(({ initialState }) =>
        target(initialState),
      ),
      // The step whole: its words, where it leads and every need with its “when”.
      at && [
        at.move.label,
        target(at.move.fromState),
        target(at.move.toState),
        at.move.conditions ?? null,
        rows(def, 'formulaRules').filter(
          (rule) =>
            active(rule) &&
            ((rule.boundOperationIds ?? []) as readonly unknown[]).includes(
              form.step,
            ),
        ),
      ],
      asks,
      fieldIds.filter((id) => gates.has(id)),
    ],
  };
}

/** The rights an owner needs who opens a form: to make such a record, and such
 * a line, themselves. Nobody opens to strangers what they may not do. */
export function outsideFormNeeds(
  def: unknown,
  form: OutsideForm,
): readonly (readonly [string, string])[] {
  const line =
    form.lines &&
    rows(def, 'relations').find(
      ({ relationId }) => relationId === form.lines!.relationId,
    );
  const resources = new Map(
    rows(def, 'permissions').map((one) => [
      String(one.permissionId),
      target(one.resource),
    ]),
  );
  const makes = [
    form.entityId,
    ...(line ? [target(line.sourceEntity)] : []),
  ].map((entityId) => {
    const right = target(
      rows(def, 'operations').find((one) => {
        const effect = one.effect as Json | undefined;
        return (
          active(one) &&
          effect?.kind === 'createRecordEffect' &&
          target(effect.entity) === entityId
        );
      })?.permission,
    );
    const about = resources.get(right);
    if (about === undefined)
      throw new Error(`The right to make a “${entityId}” is not known.`);
    return [right, about] as const;
  });
  // Whoever opens a place for files may attach one there themselves.
  const places = new Set(
    rows(def, 'documentFields').map(({ fieldId }) => fieldId),
  );
  const files =
    form.fields.some(({ fieldId }) => places.has(fieldId)) ||
    outsideAsks(def, form).some(({ brought }) => brought === 'file');
  return files
    ? [
        ...makes,
        [
          DOCUMENT_PERMISSIONS.upload,
          'northstar.documents:resource.attachments',
        ],
        [documentAttachPermission(form.entityId), form.entityId],
      ]
    : makes;
}
