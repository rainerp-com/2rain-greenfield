/**
 * ROLE-PUBLISH-SIGNED-1: the private staff web types of the role composer in
 * the signed-in Builder. The provider rebuilds the role from the active
 * release and the author's own live grants on every request; the web host
 * carries only the person's name and selection, the display it returns and
 * its save token.
 */

import type { RoleChoice } from '@north-star/canonical-model';

/** The choices a staff member submits. Never a change, grant or actor. */
export interface StaffRoleChoice {
  readonly label: string;
  readonly permissionIds: readonly string[];
  /** SHARED-NAMES-1: sees the names every company shares. */
  readonly sharedNames?: boolean;
  /** ROLE-CHOICES-1: the boxes ticked. */
  readonly ticks?: readonly RoleChoice[];
}

/** A declared permission the author holds and may put in a role. */
export interface StaffRolePermission {
  readonly permissionId: string;
  readonly label: string;
}

/** What the provider shows of a role: its name and exact permissions. */
export interface StaffRoleTerms {
  readonly roleKey: string;
  readonly label: string;
  readonly permissions: readonly StaffRolePermission[];
  /** SHARED-NAMES-1: what the box opens, or that it is off and matters. */
  readonly sharedNames?: { readonly on: boolean; readonly sentence: string };
  readonly ticks?: readonly {
    readonly tick: RoleChoice;
    readonly sentence: string;
  }[];
  /** ROLE-SHARED-1: rights that do nothing for a role of one company. */
  readonly idle?: readonly StaffRolePermission[];
  readonly revises?: {
    /** The existing role this changes, by its current name. */
    readonly priorLabel: string;
    readonly added: readonly StaffRolePermission[];
    readonly removed: readonly StaffRolePermission[];
    readonly sharedNames?: 'added' | 'removed';
    readonly ticks?: {
      readonly added: readonly RoleChoice[];
      readonly removed: readonly RoleChoice[];
    };
  };
  /**
   * Narrowing ruling: who loses what when this version goes live. Present for
   * a changed role; null when the count could not be read (review fix S1).
   */
  readonly losses?: {
    readonly people: number;
    readonly lost: readonly (StaffRolePermission & {
      readonly people: number;
    })[];
  } | null;
}

/** The provider's answer for one signed-in Builder request. */
export type StaffRoleResult =
  | {
      readonly status: 'ready' | 'invalid';
      readonly entityLabel: string;
      readonly choices: readonly StaffRolePermission[];
      /** A saved role (Builder or AI drafter) the form reopens with. */
      readonly saved?: StaffRoleChoice;
      readonly unread?: readonly StaffRoleUnread[];
      readonly ticksOpen?: boolean;
      readonly ticksOffered?: readonly RoleChoice[];
      readonly anyTicked?: boolean;
      readonly ownFields?: string | null;
      readonly waiting?: readonly StaffRoleWaiting[];
      readonly ready?: readonly StaffReadyRole[];
    }
  | {
      readonly status: 'preview';
      readonly entityLabel: string;
      readonly choices: readonly StaffRolePermission[];
      readonly role: StaffRoleTerms;
      readonly unread?: readonly StaffRoleUnread[];
      readonly ticksOpen?: boolean;
      readonly ticksOffered?: readonly RoleChoice[];
      readonly anyTicked?: boolean;
      readonly ownFields?: string | null;
      readonly waiting?: readonly StaffRoleWaiting[];
      readonly ready?: readonly StaffReadyRole[];
      readonly draft?: {
        readonly token: string;
        save(token: string): Promise<
          | 'saved'
          | 'reused'
          | 'stale'
          | 'refused'
          | {
              readonly status: 'saved' | 'reused';
              readonly reviewToken: string;
            }
          | { readonly status: 'saved' | 'reused'; readonly withheld: string }
          | { readonly status: 'notSent'; readonly message: string }
        >;
        submit?(
          token: string,
        ): Promise<
          | 'submitted'
          | 'stale'
          | 'refused'
          | { readonly status: 'notSent'; readonly message: string }
        >;
      };
    };

/** What the Builder renders: the offered permissions, and for a role
 * request the submitted choices, the previewed terms and a save offer. */
export interface StaffRoleScreen {
  readonly choices: readonly StaffRolePermission[];
  readonly request?: StaffRoleChoice;
  /** The newest saved role the form reopens with, choices only. */
  readonly saved?: StaffRoleChoice;
  readonly terms?: StaffRoleTerms;
  readonly offer?: string;
  /** BATCH-250A fix: existing roles that may write a record but not view it. */
  readonly unread?: readonly StaffRoleUnread[];
  /** ROLE-CHOICES-1: whether the boxes were opened here. */
  readonly ticksOpen?: boolean;
  /** The boxes this company can use; none named: all. */
  readonly ticksOffered?: readonly RoleChoice[];
  /** Whether a role of the company has a box ticked already. */
  readonly anyTicked?: boolean;
  /** The company's own fields that no box shows, in words. */
  readonly ownFields?: string | null;
  readonly waiting?: readonly StaffRoleWaiting[];
  readonly ready?: readonly StaffReadyRole[];
}

/** LOOK-ONLY-1: a role that is ready to be given: this form, filled in. */
export interface StaffReadyRole extends StaffRoleChoice {
  readonly id: string;
  readonly about: string;
  /** Of its permissions, what is no part of what it is for, only named by it. */
  readonly reached: readonly string[];
  /** Boxes that are not open here. */
  readonly leftOut: readonly RoleChoice[];
}

/** People who hold a role but were not given its newer version yet. */
export interface StaffRoleWaiting {
  readonly roleLabel: string;
  readonly people: readonly string[];
}

/** An existing role that may add or change a record it cannot view. */
export interface StaffRoleUnread {
  readonly roleLabel: string;
  readonly writeLabel: string;
  readonly readLabel: string;
  readonly readId: string;
}
