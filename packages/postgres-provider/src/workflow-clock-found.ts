/** START-1: what a clock that looks for records asks, and what it is told. */
import type { WorkflowTrigger } from '../../canonical-model/src/schemas.js';
import type { WorkflowRunPin } from './workflow-execution.js';

export type ClockEach = NonNullable<
  Extract<WorkflowTrigger, { readonly kind: 'clock' }>['each']
>;
/** How many the view found; `why`: it could not be asked, or not whole. */
export type ClockFound =
  { readonly found: number } | { readonly why: 'noRight' | 'viewGone' };
/** Asked with the pins and the rights a run of the workflow would have; `start`
 * is given the records page by page, for as long as the view is. */
export type ClockFinder = (
  run: WorkflowRunPin,
  each: ClockEach,
  start: (recordIds: readonly string[]) => Promise<void>,
) => Promise<ClockFound>;
