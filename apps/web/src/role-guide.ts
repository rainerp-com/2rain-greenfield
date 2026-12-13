/**
 * LEARN-1 S1: the role guide page at `/?guide` and `/?guide=<roleKey>`.
 *
 * The page's link and result shape. Its markup is SurfaceRuntime's
 * (`renderRoleGuidePage` in `surface-runtime.ts`), the way the approvals page
 * is: a pure render of the guide document `openRoleGuide` decided on
 * (`packages/customization/src/learn-guide.ts`): read-only, no form, no
 * script. Generic blocks only -- a role list, a "What changed" list, a places
 * list, one block per record type and one numbered list per task -- built the
 * same way for every module. The digest footer names the exact bytes.
 */

export const ROLE_GUIDE_HREF = '/?guide';

export interface RoleGuidePage {
  readonly html: string;
  readonly statusCode: number;
}
