/**
 * ROLE-PUBLISH-SIGNED-1: the private staff web types of the role composer in
 * the signed-in Builder. The provider rebuilds the role from the active
 * release and the author's own live grants on every request; the web host
 * carries only the person's name and selection, the display it returns and
 * its save token.
 */

/** The choices a staff member submits. Never a change, grant or actor. */
export interface StaffRoleChoice {
  readonly label: string;
  readonly permissionIds: readonly string[];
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
  readonly revises?: {
    readonly added: readonly StaffRolePermission[];
    readonly removed: readonly StaffRolePermission[];
  };
}

/** The provider's answer for one signed-in Builder request. */
export type StaffRoleResult =
  | {
      readonly status: 'ready' | 'invalid';
      readonly entityLabel: string;
      readonly choices: readonly StaffRolePermission[];
    }
  | {
      readonly status: 'preview';
      readonly entityLabel: string;
      readonly choices: readonly StaffRolePermission[];
      readonly role: StaffRoleTerms;
      readonly draft?: {
        readonly token: string;
        save(
          token: string,
        ): Promise<
          | 'saved'
          | 'reused'
          | 'stale'
          | 'refused'
          | {
              readonly status: 'saved' | 'reused';
              readonly reviewToken: string;
            }
        >;
        submit?(token: string): Promise<'submitted' | 'stale' | 'refused'>;
      };
    };

/** What the Builder renders: the offered permissions, and for a role
 * request the submitted choices, the previewed terms and a save offer. */
export interface StaffRoleScreen {
  readonly choices: readonly StaffRolePermission[];
  readonly request?: StaffRoleChoice;
  readonly terms?: StaffRoleTerms;
  readonly offer?: string;
}
