/**
 * UPGRADE-REPAIR-1: what Customize says of a newer version of ours that the
 * company does not have yet, and the page on which a person answers what stops
 * it. It names no kind of change, no record type and no field.
 */
import type { UpgradeStands } from '../../../packages/customization/src/upgrade-stands.js';

const KEEPS =
  'Your current version keeps working, and you can go on changing it.';
const answers = (count: number) =>
  `${String(count)} answer${count === 1 ? '' : 's'}`;

/** For a signed-in person: that it is there, and who does the next step. No
 * name stands in it, so everybody who may open Customize may read it. */
export function upgradeNotice(stands: UpgradeStands | undefined): string {
  if (!stands) return '';
  const says = {
    waits: `A new version of the application is ready. ${KEEPS} Whoever may approve it finds it under Decisions.`,
    asks: `A new version of the application needs ${stands.state === 'asks' ? answers(stands.answers) : ''} from your company. ${KEEPS} It cannot be answered on this page yet: tell whoever runs your application.`,
    ours: `A new version of the application could not be prepared. This is a fault of ours, and you need not do anything. ${KEEPS} Tell whoever runs your application.`,
  }[stands.state];
  return `<section class="panel" data-customize-upgrade-stands="${stands.state}"><h2>New version</h2><p>${says}</p></section>`;
}
