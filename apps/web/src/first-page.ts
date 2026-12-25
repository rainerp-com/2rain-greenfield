import type * as RuntimeViewContract from '@north-star/runtime/request-runtime-view';
import {
  boundFirstPages,
  type FirstPage,
} from '../../../packages/canonical-model/src/first-page.js';

/**
 * FIRST-PAGE-1: the pages of a person's roles, and the page's address. What
 * stands on one is put together in `surface-runtime.ts`, each part asked with
 * this person's own rights; nothing here is a permission.
 */
export const FIRST_PAGE_PARAMETER = 'home';

export interface HeldRolesPageGateway {
  read(view: never, company: string | null): Promise<readonly string[]>;
}

type View = RuntimeViewContract.RequestRuntimeView;
/** The pages of the release for these roles, in the order of the names. */
export function firstPagesFor(
  view: View,
  held: readonly string[],
): readonly (FirstPage & { readonly label: string })[] {
  const payload = view.projections.surface.payload as {
    readonly firstPageRoles?: Readonly<Record<string, string>>;
  };
  return boundFirstPages(payload)
    .filter((page) => held.includes(page.roleKey))
    .map((page) => ({
      ...page,
      label: payload.firstPageRoles?.[page.roleKey] ?? page.roleKey,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** The page each person chose last, until the program starts again: with two
 * roles, the one that opens first. It decides nothing else. */
const chosen = new Map<string, string>();
export const rememberFirstPage = (person: string, roleKey: string): void => {
  chosen.set(person, roleKey);
};
export const rememberedFirstPage = (person: string): string | undefined =>
  chosen.get(person);
