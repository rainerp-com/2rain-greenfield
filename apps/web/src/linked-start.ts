/**
 * RECORD-TREE-3: a new form opened with a link filled in: "Add below" of a
 * tree, or any other way on that says so. It only fills, as an address of a
 * button does (`button-link.ts`): the person sees the box, may change it, and
 * saves with their own right. One they may not choose leaves the box empty, and
 * that is said the same whether there is such a record or not.
 */
import { leftEmpty } from '../../../packages/canonical-model/src/button-link.js';

const LINKED_START = 'fills:';
const RECORD_ID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/u;

/** What stands in the address so that the form opens with these links. */
export const linkedStart = (
  links: Readonly<Record<string, string>>,
): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Object.entries(links).map(([id, recordId]) => [
      LINKED_START + id,
      recordId,
    ]),
  );

/** The record an address fills in for a link; undefined where it says none. */
export function readLinkedStart(
  { searchParams }: URL,
  relationId: string,
): string | undefined {
  const value = searchParams.get(LINKED_START + relationId);
  return value !== null && RECORD_ID.test(value) ? value : undefined;
}
export { leftEmpty };
