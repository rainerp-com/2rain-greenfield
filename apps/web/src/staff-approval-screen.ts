import {
  CanonicalIdSchema,
  type Condition,
  type ConditionValue,
} from '@north-star/canonical-model';
import { conditionNames, typedCondition } from './customize-condition.js';

/**
 * APPROVAL-FORM-1: the approval of a move, on the signed-in Customize page.
 * The provider rebuilds and checks the change on every request; this file
 * carries only the person's choice, what the provider shows of it and its
 * save token. The component registry renders it.
 */

/** What a staff member submits. Never a change, grant or actor. */
export interface StaffApprovalChoice {
  readonly entity: string;
  readonly action: string;
  readonly required: boolean;
  /** Absent: anyone who may approve. */
  readonly roleKey?: string;
  readonly requesterMayDecide: boolean;
  /** APPROVE-BY-AMOUNT-1: who approves from which amount, in this order. */
  readonly byAmount?: StaffApprovalByAmount;
  /** BILL-CONTROL-1: how far its lines may be above, and who lets one through. */
  readonly byLines?: StaffApprovalByLines;
  /** APPROVAL-STEPS-1: steps by any condition, in place of all of these. */
  readonly inOrder?: StaffApprovalInOrder;
  /** PAIRS-FIX-1: where Take works, asked when the record takes stock. */
  readonly stock?: {
    readonly takeIn: readonly string[];
    /** Those of them that may take before the approval. */
    readonly early: readonly string[];
  };
}

export interface StaffApprovalByAmount {
  readonly of: string;
  readonly fieldId?: string;
  readonly currencyCode?: string;
  readonly steps: readonly {
    readonly above: string;
    readonly approver:
      | { readonly kind: 'role'; readonly roleKey: string }
      | { readonly kind: 'owner' };
  }[];
}

/** The rows of a condition as they were typed; the provider reads them. */
export interface TypedCondition {
  readonly match: 'all' | 'any';
  readonly rows: readonly {
    readonly of: string;
    readonly is: string;
    readonly a: string;
    readonly b: string;
    readonly currency: string;
  }[];
  /** One that no rows say, as it stood: it stays while the rows are empty. */
  readonly kept?: string;
}
export interface StaffApprovalInOrder {
  /** The record type the steps were drawn for. */
  readonly of: string;
  readonly steps: readonly {
    readonly approver: StaffApprover;
    readonly when?: Condition | undefined;
    readonly said?: TypedCondition | undefined;
    readonly onlyWhatItReads?: true | undefined;
    readonly withPrevious?: true | undefined;
  }[];
  readonly severalByOne?: true | undefined;
  /** How many steps were asked for, where they are not drawn yet. */
  readonly open?: number;
}

type StaffApprover = StaffApprovalByAmount['steps'][number]['approver'];
export interface StaffApprovalByLines {
  readonly of: string;
  readonly relationId: string;
  readonly checks: readonly {
    readonly fieldId: string;
    /** Changed by nobody; the shared model writes it as a plain list. */
    readonly through: string[];
    readonly againstFieldId: string;
    readonly percent?: string | undefined;
    readonly amount?: string | undefined;
    readonly together?: true | undefined;
    readonly whenNone?: 'ask' | undefined;
    readonly unitFieldId?: string | undefined;
    readonly againstUnitFieldId?: string | undefined;
  }[];
  /** The checks whose counting nobody said; the provider says it. */
  readonly asUsual?: readonly number[];
  readonly approver: StaffApprover;
}

export interface StaffApprovalOffer {
  readonly types: readonly {
    readonly entity: string;
    readonly label: string;
    readonly moves: readonly {
      readonly action: string;
      readonly approval?: {
        readonly roleKey?: string;
        readonly requesterMayDecide: boolean;
        readonly byAmount?: true;
        readonly byLines?: true;
        readonly inOrder?: true;
      };
    }[];
    /** BILL-CONTROL-1: offered only where it was opened. */
    readonly lines?: readonly {
      readonly relationId: string;
      readonly label: string;
      readonly figures: readonly {
        readonly fieldId: string;
        readonly label: string;
      }[];
      readonly units: readonly {
        readonly fieldId: string;
        readonly label: string;
      }[];
      readonly against: readonly {
        readonly through: readonly string[];
        readonly fieldId: string;
        readonly label: string;
      }[];
      readonly againstUnits: readonly {
        readonly through: readonly string[];
        readonly fieldId: string;
        readonly label: string;
      }[];
    }[];
    /** APPROVE-BY-AMOUNT-1: offered only where it was opened. */
    readonly amounts?: readonly {
      readonly fieldId?: string;
      readonly label: string;
      readonly currencyCode?: string;
      readonly asksCurrency?: true;
    }[];
  }[];
  readonly roles: readonly {
    readonly roleKey: string;
    readonly label: string;
  }[];
  /** READ-RIGHT-1: live roles that may approve what they may not read. */
  readonly blind?: readonly string[];
  /** APPROVAL-STEPS-1: offered only where it was opened. */
  readonly stepsOpen?: true;
  /** What the steps of the chosen record type can be asked by. */
  readonly stepValues?: {
    readonly of: string;
    readonly label: string;
    readonly values: readonly ConditionValue[];
    readonly ofCompany: boolean;
  };
  /** PAIRS-FIX-1: the stages to answer for, when the approval asks. */
  readonly stockQuestion?: {
    readonly label: string;
    readonly stages: readonly {
      readonly label: string;
      readonly approved: boolean;
    }[];
  };
}

/** Nothing was saved or sent; the page says why. */
interface NotSent {
  readonly status: 'notSent';
  readonly message: string;
}

export type StaffApprovalResult = StaffApprovalOffer &
  (
    | { readonly status: 'ready'; readonly saved?: StaffApprovalChoice }
    | {
        readonly status: 'invalid';
        readonly refusal: {
          readonly field: 'move' | 'approver';
          readonly message: string;
        };
      }
    | {
        readonly status: 'preview';
        /** The settings the change stores, read back from the change. */
        readonly stored: StaffApprovalChoice;
        readonly sentences: readonly string[];
        readonly draft: {
          readonly token: string;
          save(token: string): Promise<
            | 'stale'
            | 'refused'
            | 'saved'
            | 'reused'
            | {
                readonly status: 'saved' | 'reused';
                readonly reviewToken: string;
              }
            | {
                readonly status: 'saved' | 'reused';
                readonly withheld: string;
              }
            | NotSent
          >;
          submit?(
            token: string,
          ): Promise<'submitted' | 'stale' | 'refused' | NotSent>;
        };
      }
  );

/** What the Builder renders. */
export interface StaffApprovalScreen extends StaffApprovalOffer {
  readonly request?: StaffApprovalChoice;
  /** The author's newest saved approval draft: prefill only. */
  readonly saved?: StaffApprovalChoice;
  readonly refusal?: {
    readonly field: 'move' | 'approver';
    readonly message: string;
  };
  readonly sentences?: readonly string[];
  readonly offer?: string;
}

/** One answer for each stage of a lifecycle (at most twelve). */
export const STAFF_APPROVAL_STAGES = [
  'previewApprovalTake1',
  'previewApprovalTake2',
  'previewApprovalTake3',
  'previewApprovalTake4',
  'previewApprovalTake5',
  'previewApprovalTake6',
  'previewApprovalTake7',
  'previewApprovalTake8',
  'previewApprovalTake9',
  'previewApprovalTake10',
  'previewApprovalTake11',
  'previewApprovalTake12',
] as const;

/** APPROVE-BY-AMOUNT-1: the amount, its currency and three limits. */
export const STAFF_APPROVAL_LIMITS = [
  ['previewApprovalAbove1', 'previewApprovalBy1'],
  ['previewApprovalAbove2', 'previewApprovalBy2'],
  ['previewApprovalAbove3', 'previewApprovalBy3'],
] as const;
/** BILL-CONTROL-1: the comparisons of the lines, and who lets one through. */
export const STAFF_APPROVAL_LINES = [1, 2, 3, 4].map((at) => ({
  figure: `previewApprovalFigure${String(at)}`,
  against: `previewApprovalAgainst${String(at)}`,
  percent: `previewApprovalPercent${String(at)}`,
  amount: `previewApprovalMore${String(at)}`,
  together: `previewApprovalTogether${String(at)}`,
  none: `previewApprovalNone${String(at)}`,
  unit: `previewApprovalUnit${String(at)}`,
  unitThere: `previewApprovalUnitThere${String(at)}`,
}));
/** APPROVAL-STEPS-1: what each step is posted under. */
export const STAFF_APPROVAL_STEPS = [1, 2, 3, 4, 5].map((at) => ({
  by: `previewApprovalStep${String(at)}By`,
  beside: `previewApprovalStep${String(at)}With`,
  stays: `previewApprovalStep${String(at)}Stays`,
  prefix: `previewApprovalStep${String(at)}`,
}));
/** The owner's seat in "who approves"; no staff role has this key. */
export const STAFF_APPROVAL_OWNER = '@owner';
export const STAFF_APPROVAL_CURRENCIES = ['CAD', 'USD'] as const;

/** The form's own controls, beside previewBase and previewLabel. */
export const STAFF_APPROVAL_CONTROLS = [
  'previewApprovalMove',
  'previewApprovalNeed',
  'previewApprovalRole',
  'previewApprovalAsker',
  'previewApprovalAmount',
  'previewApprovalCurrency',
  ...STAFF_APPROVAL_LIMITS.flat(),
  'previewApprovalThrough',
  ...STAFF_APPROVAL_LINES.flatMap((names) => Object.values(names)),
  'previewApprovalSteps',
  'previewApprovalStepsOf',
  'previewApprovalSeveral',
  ...STAFF_APPROVAL_STEPS.flatMap(({ by, beside, stays, prefix }) => [
    by,
    beside,
    stays,
    ...conditionNames(prefix),
  ]),
  ...STAFF_APPROVAL_STAGES,
] as const;

/** `no|Draft`, `yes|Agreed`, `early|Draft`: undefined when none is posted. */
function stageAnswers(
  form: Readonly<Record<string, string>>,
): StaffApprovalChoice['stock'] | null | undefined {
  const posted = STAFF_APPROVAL_STAGES.flatMap((name) => form[name] ?? []);
  if (!posted.length) return undefined;
  const answers = posted.map((value) => {
    const at = value.indexOf('|');
    return { how: value.slice(0, at), stage: value.slice(at + 1) };
  });
  if (
    answers.some(
      ({ how, stage }) =>
        !['no', 'yes', 'early'].includes(how) ||
        !stage.trim() ||
        stage.length > 200,
    )
  )
    return null;
  const of = (...hows: readonly string[]) =>
    answers.flatMap(({ how, stage }) => (hows.includes(how) ? [stage] : []));
  return { takeIn: of('yes', 'early'), early: of('early') };
}

/** `1,000`, `1000.5` and `1,000.00` are one spelling; anything else stays as
 * it was typed and is refused in words. */
export function typedLimit(typed: string): string {
  const match = /^(\d{1,15}|\d{1,3}(?:,\d{3}){1,4})(?:\.(\d{1,2}))?$/u.exec(
    typed.trim(),
  );
  if (!match) return typed.trim();
  const whole = match[1]!.replaceAll(',', '').replace(/^0+(?=\d)/u, '');
  return `${whole}.${(match[2] ?? '').padEnd(2, '0')}`;
}

/** Undefined: one approver for every amount. Null: not this page's form. */
function amountAnswers(
  form: Readonly<Record<string, string>>,
): StaffApprovalByAmount | null | undefined {
  const amount = form.previewApprovalAmount ?? '';
  const currency = form.previewApprovalCurrency ?? '';
  const rows = STAFF_APPROVAL_LIMITS.map(([above, by]) => ({
    above: form[above] ?? '',
    by: form[by] ?? '',
  }));
  if (
    amount.length > 400 ||
    (currency !== '' &&
      !(STAFF_APPROVAL_CURRENCIES as readonly string[]).includes(currency)) ||
    rows.some(({ above, by }) => above.length > 30 || by.length > 64)
  )
    return null;
  if (amount === '') return undefined;
  const at = amount.indexOf('|');
  const of = amount.slice(0, at);
  const fieldId = amount.slice(at + 1);
  if (
    at < 1 ||
    !CanonicalIdSchema.safeParse(of).success ||
    (fieldId !== '' && !CanonicalIdSchema.safeParse(fieldId).success)
  )
    return null;
  return {
    of,
    ...(fieldId && { fieldId }),
    ...(currency && { currencyCode: currency }),
    steps: rows
      .filter(({ above, by }) => above.trim() !== '' || by !== '')
      .map(({ above, by }) => ({
        above: typedLimit(above),
        approver:
          by === STAFF_APPROVAL_OWNER
            ? { kind: 'owner' as const }
            : { kind: 'role' as const, roleKey: by },
      })),
  };
}

const approverOf = (by: string): StaffApprover =>
  by === STAFF_APPROVAL_OWNER
    ? { kind: 'owner' }
    : { kind: 'role', roleKey: by };

/** Undefined: no line is looked at. Null: not this page's form. */
function lineAnswers(
  form: Readonly<Record<string, string>>,
): StaffApprovalByLines | null | undefined {
  const rows = STAFF_APPROVAL_LINES.map((names) => ({
    figure: form[names.figure] ?? '',
    against: form[names.against] ?? '',
    percent: (form[names.percent] ?? '').trim(),
    amount: (form[names.amount] ?? '').trim(),
    together: form[names.together] ?? '',
    none: form[names.none],
    unit: form[names.unit] ?? '',
    unitThere: form[names.unitThere] ?? '',
  }));
  const by = form.previewApprovalThrough ?? '';
  if (
    by.length > 64 ||
    rows.some(
      (row) =>
        row.figure.length > 600 ||
        row.against.length > 800 ||
        row.unit.length > 200 ||
        row.unitThere.length > 800 ||
        row.percent.length > 30 ||
        row.amount.length > 30 ||
        !['', 'each', 'together'].includes(row.together) ||
        (row.none !== undefined && row.none !== 'yes'),
    )
  )
    return null;
  const used = rows.filter((row) => row.figure !== '');
  if (!used.length) return undefined;
  const parsed = used.map((row) => {
    const [of = '', relationId = '', fieldId = ''] = row.figure.split('|');
    const ids = row.against.split('|').filter(Boolean);
    return {
      of,
      relationId,
      check: {
        fieldId,
        through: ids.slice(0, -1),
        againstFieldId: ids.at(-1) ?? '',
        // `5.0` is `5`; anything that is no number is refused in words.
        ...(row.percent && { percent: plainNumber(row.percent) }),
        ...(row.amount && { amount: plainNumber(row.amount) }),
        ...(row.together === 'together' && { together: true as const }),
        ...(row.none && { whenNone: 'ask' as const }),
        ...(row.unit && { unitFieldId: row.unit }),
        ...(row.unitThere && {
          againstUnitFieldId: row.unitThere.split('|').at(-1)!,
        }),
      },
    };
  });
  const { of, relationId } = parsed[0]!;
  const known = (id: string) => CanonicalIdSchema.safeParse(id).success;
  if (
    !parsed.every(
      (one) =>
        one.of === of &&
        one.relationId === relationId &&
        known(one.check.fieldId) &&
        one.check.through.length <= 2 &&
        [
          ...one.check.through,
          one.check.againstFieldId,
          one.check.unitFieldId ?? '',
          one.check.againstUnitFieldId ?? '',
        ].every((id) => id === '' || known(id)),
    ) ||
    !known(of) ||
    !known(relationId)
  )
    return null;
  return {
    of,
    relationId,
    checks: parsed.map(({ check }) => check),
    ...(used.some((row) => row.together === '') && {
      asUsual: used.flatMap((row, at) => (row.together === '' ? [at] : [])),
    }),
    approver: approverOf(by),
  };
}

/** Undefined: no steps. Null: not this page's form. */
function stepAnswers(
  form: Readonly<Record<string, string>>,
  entity: string,
): StaffApprovalInOrder | null | undefined {
  const count = form.previewApprovalSteps ?? '0';
  if (!/^[0-5]$/u.test(count)) return null;
  if (count === '0') return undefined;
  const [drawnOf = '', drawn = ''] = (form.previewApprovalStepsOf ?? '').split(
    '|',
  );
  const several =
    form.previewApprovalSeveral === 'yes'
      ? { severalByOne: true as const }
      : {};
  const names = STAFF_APPROVAL_STEPS.slice(
    0,
    drawnOf === entity ? Math.min(Number(drawn), Number(count)) : 0,
  );
  const steps = names.map(({ by, beside, stays, prefix }) => ({
    approver: approverOf(form[by] ?? ''),
    said: typedCondition(form, prefix),
    ...(form[beside] === 'yes' && { withPrevious: true as const }),
    ...(form[stays] === 'yes' && { onlyWhatItReads: true as const }),
  }));
  if (
    names.some(({ by }) => (form[by] ?? '').length > 64) ||
    steps.some(
      ({ said }) =>
        (said.kept?.length ?? 0) > 20_000 ||
        said.rows.some(
          (row) =>
            row.of.length > 600 ||
            [row.is, row.a, row.b, row.currency].some((v) => v.length > 240),
        ),
    )
  )
    return null;
  return {
    of: entity,
    steps,
    ...several,
    ...(steps.length < Number(count) && { open: Number(count) }),
  };
}

/** `1,000.50` is `1000.5`; what is no number stays as it was typed. */
function plainNumber(typed: string): string {
  const match = /^(\d{1,15}|\d{1,3}(?:,\d{3}){1,4})(?:\.(\d{1,6}))?$/u.exec(
    typed,
  );
  if (!match) return typed;
  const whole = match[1]!.replaceAll(',', '').replace(/^0+(?=\d)/u, '');
  const part = (match[2] ?? '').replace(/0+$/u, '');
  return part ? `${whole}.${part}` : whole;
}

/** Undefined: another form. Null: not a form this page renders. */
export function previewApproval(
  form: Readonly<Record<string, string>>,
): StaffApprovalChoice | null | undefined {
  if (!STAFF_APPROVAL_CONTROLS.some((name) => Object.hasOwn(form, name)))
    return undefined;
  const move = form.previewApprovalMove ?? '';
  const at = move.indexOf('|');
  const entity = move.slice(0, at);
  const action = move.slice(at + 1);
  const need = form.previewApprovalNeed;
  const roleKey = form.previewApprovalRole;
  const asker = form.previewApprovalAsker;
  if (
    at < 1 ||
    !entity.includes(':entity.') ||
    !CanonicalIdSchema.safeParse(entity).success ||
    !action.trim() ||
    action.length > 200 ||
    (need !== 'yes' && need !== 'no') ||
    roleKey === undefined ||
    roleKey.length > 64 ||
    (asker !== undefined && asker !== 'yes')
  )
    return null;
  // Who approves says nothing about a move that needs no approval.
  const required = need === 'yes';
  const stock = stageAnswers(form);
  const byAmount = amountAnswers(form);
  const byLines = lineAnswers(form);
  const steps = stepAnswers(form, entity);
  if (stock === null || byAmount === null || byLines === null || steps === null)
    return null;
  return {
    entity,
    action,
    required,
    ...(required && roleKey && { roleKey }),
    requesterMayDecide: required && asker === 'yes',
    ...(required && byAmount && { byAmount }),
    ...(required && byLines && { byLines }),
    ...(required && steps && { inOrder: steps }),
    ...(required && stock && { stock }),
  };
}

const amountKey = ({ byAmount }: StaffApprovalChoice) =>
  JSON.stringify(
    byAmount && [
      byAmount.of,
      byAmount.fieldId ?? '',
      byAmount.currencyCode ?? '',
      byAmount.steps.map(({ above, approver }) => [
        above,
        approver.kind === 'owner' ? STAFF_APPROVAL_OWNER : approver.roleKey,
      ]),
    ],
  );

/** `open`: the checks whose counting one of the two left to the provider. */
const linesKey = ({ byLines }: StaffApprovalChoice, open: readonly number[]) =>
  JSON.stringify(
    byLines && [
      byLines.of,
      byLines.relationId,
      byLines.checks.map((check, at) => [
        check.fieldId,
        check.through,
        check.againstFieldId,
        check.percent ?? '',
        check.amount ?? '',
        open.includes(at) || check.together === true,
        check.whenNone ?? '',
        check.unitFieldId ?? '',
        check.againstUnitFieldId ?? '',
      ]),
      byLines.approver.kind === 'owner'
        ? STAFF_APPROVAL_OWNER
        : byLines.approver.roleKey,
    ],
  );

/** The provider gives back what was typed only with the condition it stores. */
const stepsKey = ({ inOrder }: StaffApprovalChoice) =>
  JSON.stringify(
    inOrder && [
      inOrder.of,
      inOrder.severalByOne === true,
      inOrder.open ?? 0,
      inOrder.steps.map((step) => [
        step.approver.kind === 'owner'
          ? STAFF_APPROVAL_OWNER
          : step.approver.roleKey,
        step.withPrevious === true,
        step.onlyWhatItReads === true,
        step.said?.match,
        step.said?.rows.map((row) => [
          row.of,
          row.is,
          row.a,
          row.b,
          row.currency,
        ]),
        step.said?.kept ?? '',
      ]),
    ],
  );

export function sameApproval(
  a: StaffApprovalChoice,
  b: StaffApprovalChoice,
): boolean {
  const open = [...(a.byLines?.asUsual ?? []), ...(b.byLines?.asUsual ?? [])];
  return (
    a.entity === b.entity &&
    a.action === b.action &&
    a.required === b.required &&
    a.roleKey === b.roleKey &&
    a.requesterMayDecide === b.requesterMayDecide &&
    amountKey(a) === amountKey(b) &&
    linesKey(a, open) === linesKey(b, open) &&
    stepsKey(a) === stepsKey(b) &&
    JSON.stringify([a.stock?.takeIn, a.stock?.early]) ===
      JSON.stringify([b.stock?.takeIn, b.stock?.early])
  );
}
