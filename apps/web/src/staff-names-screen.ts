/**
 * STAFF-PICKERS-1. The Staff and Decisions pages may read no contact and no
 * company. This ERP page lists them through the ordinary List query, under the
 * signed-in person's own permissions and field rules, and hands the one chosen
 * back with a name the identity service vouched for (staff-names.ts in the
 * API). It changes nothing: the choice is reviewed and signed over there.
 */
export type StaffNameKind = 'contact' | 'company';
export interface StaffNameRow {
  readonly id: string;
  readonly name: string;
  readonly detail: string;
  readonly state: string | null;
}
export interface StaffTransport {
  readonly csrf: string;
  readonly identityOrigin: string;
  readonly sealNames?: (
    names: readonly {
      kind: StaffNameKind;
      id: string;
      name: string;
      detail: string;
    }[],
  ) => Promise<readonly string[]>;
}
export interface StaffNameList {
  readonly kind: StaffNameKind;
  readonly search: string;
  readonly rows: readonly StaffNameRow[];
  readonly more: boolean;
}
