/**
 * UPGRADE-REPAIR-1: what Customize says of a newer version of ours that the
 * company does not have yet, and the page on which a person answers what stops
 * it. It names no kind of change, no record type and no field.
 */
import type { UpgradeStands } from '../../../packages/customization/src/upgrade-stands.js';

const KEEPS =
  'Your current version keeps working, and you can go on changing it.';
const WHY = 'Whoever runs your application can see why.';

const SAYS: {
  readonly [State in UpgradeStands['state']]: (
    stands: Extract<UpgradeStands, { state: State }>,
    pressHere: boolean,
  ) => string;
} = {
  preparing: () =>
    `A new version of the application is being prepared. ${KEEPS}`,
  prepared: () =>
    `A new version of the application is ready and will be put up for a decision. ${KEEPS}`,
  waits: () =>
    `A new version of the application is ready. ${KEEPS} Whoever may approve it finds it under Decisions. Whoever made one of your changes cannot approve it, except an owner when nobody else can approve. If nobody finds it there, name another second approver who made none of them.`,
  approved: ({ storage }) =>
    `A new version of the application is approved and not live yet. ${KEEPS}${storage ? ' A change that adds a field or a record type can be sent for review once the new version is live, or after 23 hours.' : ''}`,
  notPutUp: () =>
    `A new version of the application is ready but could not be put up for a decision. ${KEEPS} ${WHY}`,
  unitsOut: () =>
    `A new version of the application is there. It has to wait until every unit that is handed over has come back: press Return on each booking. ${KEEPS}`,
  underWay: () =>
    `A new version of the application is there. It has to wait: somebody is on the clock, or something is booked, that nobody could end in it. ${KEEPS} ${WHY}`,
  asks: ({ answers }) =>
    `A new version of the application needs ${String(answers)} answer${answers === 1 ? '' : 's'} from your company. ${KEEPS} It cannot be answered on this page yet: tell whoever runs your application.`,
  keepButtons: (_stands, pressHere) =>
    `A new version of the application would take away buttons that you have. So that none is lost, they are kept first; the new version can come after that. ${KEEPS} ${pressHere ? 'Press “Keep these buttons” further down on this page.' : 'It cannot be done on this page yet: tell whoever runs your application.'}`,
  ours: () =>
    `A new version of the application could not be prepared. This is a fault of ours, and your company has nothing to answer. ${KEEPS} Tell whoever runs your application, so that we hear of it.`,
  stopped: () =>
    `A new version of the application could not be prepared. ${KEEPS} ${WHY}`,
};

/** For a signed-in person: that it is there, and who does the next step. No
 * name stands in it, so everybody who may open Customize may read it.
 * `pressHere`: the page has the press that keeps the buttons. */
export function upgradeNotice(
  stands: UpgradeStands | undefined,
  pressHere = false,
): string {
  if (!stands) return '';
  const says = SAYS[stands.state] as (
    one: UpgradeStands,
    pressHere: boolean,
  ) => string;
  return `<section class="panel" data-customize-upgrade-stands="${stands.state}"><h2>New version</h2><p>${says(stands, pressHere)}</p></section>`;
}
