/**
 * MAIL-1: the design of document-email-fixture.ts with the four lists of the
 * mail, as one press each in Customize makes them, buttons included. Nothing in
 * it is written by hand: a company gets the same.
 */
import { MAIL_SOURCES } from '../../packages/canonical-model/src/index.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { placeEvery } from './as-saved.js';
import {
  creditEmail,
  emailTypes,
  noteEmail,
  quoteEmail,
} from './document-email-fixture.js';
import { applied } from './line-host-fixture.js';
import {
  applicationFromFixture,
  openItemCustomized,
  type Authored,
} from './open-item-fixture.js';
import { readyList } from './source-lists.js';

const NS = 'northstar.app:';
export const MAIL_LISTS = {
  mailboxes: `${NS}surface.custom_mailboxes_list`,
  sent: `${NS}surface.custom_mail_sent_list`,
  open: `${NS}surface.custom_mail_that_did_not_arrive_list`,
  stops: `${NS}surface.custom_stopped_addresses_list`,
  received: `${NS}surface.custom_mail_received_list`,
} as const;

const fixtureOf = () =>
  openItemCustomized([
    ...emailTypes(),
    noteEmail(),
    creditEmail(),
    quoteEmail(),
  ]);
export function mailedAuthored(fixture = fixtureOf()): Authored {
  const base = fixture.authored as Record<string, unknown>;
  const listed = Object.values(MAIL_SOURCES).reduce<Record<string, unknown>>(
    (design, source) => ({
      ...applied(design, [
        readyList(source)(design) as unknown as CustomizationPatch,
      ]),
      package: base.package,
    }),
    base,
  );
  return listed as Authored;
}
export function mailedApplication() {
  const fixture = fixtureOf();
  const authored = mailedAuthored(fixture);
  placeEvery('emailPaper')(authored as never);
  return applicationFromFixture({ ...fixture, authored });
}
