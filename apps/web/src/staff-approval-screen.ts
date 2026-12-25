import { CanonicalIdSchema } from '@north-star/canonical-model';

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
      };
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
  if (stock === null || byAmount === null) return null;
  return {
    entity,
    action,
    required,
    ...(required && roleKey && { roleKey }),
    requesterMayDecide: required && asker === 'yes',
    ...(required && byAmount && { byAmount }),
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

export function sameApproval(
  a: StaffApprovalChoice,
  b: StaffApprovalChoice,
): boolean {
  return (
    a.entity === b.entity &&
    a.action === b.action &&
    a.required === b.required &&
    a.roleKey === b.roleKey &&
    a.requesterMayDecide === b.requesterMayDecide &&
    amountKey(a) === amountKey(b) &&
    JSON.stringify([a.stock?.takeIn, a.stock?.early]) ===
      JSON.stringify([b.stock?.takeIn, b.stock?.early])
  );
}
