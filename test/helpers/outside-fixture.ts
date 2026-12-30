/**
 * OUTSIDE-1: two views on the made-up shop: machines for everyone, and the
 * jobs of one party for that party. Test words only.
 */
import {
  outsideTypes,
  outsideViewsOf,
} from '../../packages/canonical-model/src/outside-view.js';
import { entity, field, JOB, MACHINE, relation } from './role-reads-fixture.js';

type Json = Record<string, unknown>;
export const SITE = field(`${MACHINE}_show_on_the_site`);
export const onTheSite = {
  kind: 'addField',
  entity: entity(MACHINE),
  field: { label: 'Show on the site', type: 'yesNo' },
};
export const machinesView = {
  kind: 'declareOutsideView',
  entity: entity(MACHINE),
  audience: 'everyone',
  title: 'What we rent',
  onlyWhen: SITE,
  fields: [field(`${MACHINE}_name`), field(`${MACHINE}_sell_price`)],
};
export const jobStage = (authored: Json, label: string) =>
  outsideTypes(authored)
    .find((t) => t.entityId === entity(JOB))!
    .stages.find((s) => s.label === label)!.id;
/** The link a job has to a party; in this shop it is called Technician. */
export const jobsView = (authored: Json) => ({
  kind: 'declareOutsideView',
  entity: entity(JOB),
  audience: 'customer',
  title: 'Your jobs',
  ownBy: relation(`${JOB}_technician`),
  fields: [field(`${JOB}_name`), field(`${JOB}_value`)],
  stages: [jobStage(authored, 'Done')],
});
export const viewIdOf = (design: Json, title: string) =>
  outsideViewsOf(design).find((one) => one.title === title)!.viewId;
