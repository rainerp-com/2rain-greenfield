import { boundFirstPages, } from '../../../packages/canonical-model/src/first-page.js';
/**
 * FIRST-PAGE-1: the pages of a person's roles, and the page's address. What
 * stands on one is put together in `surface-runtime.ts`, each part asked with
 * this person's own rights; nothing here is a permission.
 */
export const FIRST_PAGE_PARAMETER = 'home';
/** The pages of the release for these roles, in the order of the names. */
export function firstPagesFor(view, held) {
    const payload = view.projections.surface.payload;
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
const chosen = new Map();
export const rememberFirstPage = (person, roleKey) => {
    chosen.set(person, roleKey);
};
export const rememberedFirstPage = (person) => chosen.get(person);
