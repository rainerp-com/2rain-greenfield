/**
 * SOURCES-MORE-1: which papers we issue and send, asked in one place. Apart from
 * `document-send.ts`, which rests on nothing.
 */
import {
  isHeldMoney,
  isOpenItemIssue,
  isOpenItemTargetIssue,
  type OpenItemOperationBinding,
  type OpenItemTypeBinding,
} from './open-item.js';

/** The type an operation is the own Issue of; a combined extra one is not. */
export function issuedItem(
  binding: OpenItemOperationBinding | undefined,
): OpenItemTypeBinding | null {
  if (!binding) return null;
  if (isOpenItemIssue(binding)) return binding.item;
  if (isOpenItemTargetIssue(binding)) return binding.issue.item;
  return null;
}
/**
 * The paper an Issue issues, where it is one we give to a customer. A supplier's
 * bill is the supplier's own paper and money held for a record is an internal
 * one: nobody sends either, and "Not sent yet" on it would be false. A design may
 * say otherwise, either way (`sending`). The buttons and the rows of papers ask
 * this one question.
 */
export function paperSentByUs(
  binding: OpenItemOperationBinding | undefined,
): OpenItemTypeBinding | null {
  const item = issuedItem(binding);
  return item &&
    (item.sending
      ? item.sending === 'marked'
      : item.direction === 'receivable' && !isHeldMoney(item))
    ? item
    : null;
}
/** Every state of a paper that is issued and stands. */
export const issuedStates = ({ states }: OpenItemTypeBinding) =>
  Object.freeze([states.open, states.partiallySettled, states.settled]);
