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
      };
    }[];
  }[];
  readonly roles: readonly {
    readonly roleKey: string;
    readonly label: string;
  }[];
  /** READ-RIGHT-1: live roles that may approve what they may not read. */
  readonly blind?: readonly string[];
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

/** The form's own controls, beside previewBase and previewLabel. */
export const STAFF_APPROVAL_CONTROLS = [
  'previewApprovalMove',
  'previewApprovalNeed',
  'previewApprovalRole',
  'previewApprovalAsker',
] as const;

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
  return {
    entity,
    action,
    required,
    ...(required && roleKey && { roleKey }),
    requesterMayDecide: required && asker === 'yes',
  };
}

export function sameApproval(
  a: StaffApprovalChoice,
  b: StaffApprovalChoice,
): boolean {
  return (
    a.entity === b.entity &&
    a.action === b.action &&
    a.required === b.required &&
    a.roleKey === b.roleKey &&
    a.requesterMayDecide === b.requesterMayDecide
  );
}
