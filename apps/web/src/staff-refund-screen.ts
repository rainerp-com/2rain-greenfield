/**
 * BUILDER-REFUND-SCREEN-1: the private staff web types of the customer
 * credit refund in the signed-in Builder. The provider rebuilds the refund
 * from the active release on every request; the web host carries only the
 * person's four choices, the display it returns and its save token.
 */

/** The choices a staff member submits. Never a change, posting or actor. */
export interface StaffRefundChoice {
  readonly credit: string;
  readonly label: string;
  readonly applicationLabel: string;
  readonly prefix: string;
  /** DEPOSIT-HOLD-1: hold the credit for a record of this type; absent pays
   * the customer back in cash. */
  readonly heldFor?: string;
  /** BILL-CONTROL-1: a supplier's payment stands on this account as paid in
   * advance; absent, the supplier pays it back. */
  readonly standsOn?: string;
}

/** DEPOSIT-HOLD-1: a record type money can be held for. */
export interface StaffHeldTarget {
  readonly target: string;
  readonly label: string;
}

/** A published customer credit the actor can read, with its customer. */
export interface StaffRefundCredit {
  readonly credit: string;
  readonly label: string;
  readonly customerLabel: string;
  readonly supplier?: 'paid' | 'credit';
}

/** What the provider shows of a refund: names, the credit and cash out. */
export interface StaffRefundTerms {
  readonly label: string;
  readonly applicationLabel: string;
  readonly prefix: string;
  readonly credit: string;
  readonly creditLabel: string;
  readonly customerLabel: string;
  readonly debitRoleId: string;
  readonly creditRoleId: string;
  readonly heldFor?: string;
  readonly heldForLabel?: string | undefined;
  readonly supplier?: true;
  readonly standsOn?: string;
}

export type StaffRefundSaveOutcome =
  | 'saved'
  | 'reused'
  | 'stale'
  | 'refused'
  | { readonly status: 'saved' | 'reused'; readonly reviewToken: string }
  /** Review r2 R4: storage reviews off for this change; shown, not offered. */
  | { readonly status: 'saved' | 'reused'; readonly withheld: string }
  /** GO-LIVE-WAIT-1: a change is going live; why, and nothing was saved. */
  | { readonly status: 'notSent'; readonly message: string };

/** Review r2 R4: `notSent` carries the refusal's sentence for the page. */
export type StaffRefundSubmitOutcome =
  | 'submitted'
  | 'stale'
  | 'refused'
  | { readonly status: 'notSent'; readonly message: string };

/** The provider's answer for one signed-in Builder request. */
export type StaffRefundResult =
  | {
      readonly status: 'ready' | 'invalid';
      readonly entityLabel: string;
      readonly choices: readonly StaffRefundCredit[];
      readonly heldTargets?: readonly StaffHeldTarget[];
      /** BUILDER-SHARED-REOPEN-1: the author's own saved refund, rebuilt
       * and previewable now; choices to fill in, never a token or patch. */
      readonly saved?: StaffRefundChoice;
    }
  | {
      readonly status: 'preview';
      readonly entityLabel: string;
      readonly choices: readonly StaffRefundCredit[];
      readonly heldTargets?: readonly StaffHeldTarget[];
      readonly refund: StaffRefundTerms;
      readonly draft?: {
        readonly token: string;
        save(token: string): Promise<StaffRefundSaveOutcome>;
        submit?(token: string): Promise<StaffRefundSubmitOutcome>;
      };
    };

/** What the Builder renders: the offered credits, and for a refund request
 * the submitted choices, the previewed terms and a save offer. */
export interface StaffRefundScreen {
  readonly choices: readonly StaffRefundCredit[];
  readonly heldTargets?: readonly StaffHeldTarget[];
  readonly request?: StaffRefundChoice;
  readonly saved?: StaffRefundChoice;
  readonly terms?: StaffRefundTerms;
  readonly offer?: string;
}
