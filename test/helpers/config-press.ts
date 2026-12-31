/** SETUP-CHECK-1: presses on made-up types by their local names. */
import { randomUUID } from 'node:crypto';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { entity, field, operation, relation } from './config-made-up.js';
import type { ConfigDriver, ConfigWorld } from './config-world.js';

/** Presses as the owner, of made-up types by their local names. */
export const presses = (at: ConfigWorld, driver: ConfigDriver) => ({
  async make(
    local: string,
    values: Record<string, ImmutableJsonValue> = {},
    links: Record<string, string> = {},
  ) {
    const recordId = randomUUID();
    const named = (
      more: Record<string, ImmutableJsonValue>,
      id: typeof field,
    ) =>
      Object.fromEntries(
        Object.entries(more).map(([key, value]) => [
          id(`${local}_${key}`),
          value,
        ]),
      );
    const said = await driver.invoke(
      driver.owner(),
      operation(`${local}_create`),
      {
        recordId,
        legalEntityId: COMPANY,
        values: named(
          // Lines have no name.
          {
            ...(local.endsWith('_lines') ? {} : { name: 'A name' }),
            ...values,
          },
          field,
        ),
        relations: named(links, relation),
      },
      false,
    );
    return { recordId, said };
  },
  async press(
    local: string,
    does: string,
    recordId: string,
    {
      reviewed = false,
      says = {},
    }: {
      reviewed?: boolean;
      says?: Record<string, ImmutableJsonValue>;
    } = {},
  ) {
    const { revision } = await at.world.read(`custom_${local}`, recordId);
    return driver.invoke(
      driver.owner(),
      operation(does),
      {
        recordId,
        expectedRevision: revision,
        ...(Object.keys(says).length
          ? {
              arguments: Object.fromEntries(
                Object.entries(says).map(([key, value]) => [
                  field(`${local}_${key}`),
                  value,
                ]),
              ),
            }
          : {}),
      },
      reviewed,
    );
  },
  /** The owner asks, and gives the yes too. */
  async yesOfMyOwn(local: string, does: string, recordId: string) {
    const { recordApprovals } = at.runtime;
    const { revision } = await at.world.read(`custom_${local}`, recordId);
    const input = { recordId, expectedRevision: revision };
    const asked = await driver.owner()((view) =>
      recordApprovals.submit(view, operation(does), input, COMPANY),
    );
    return driver.owner()((view) =>
      recordApprovals.decide(view, asked, 'APPROVED', 'I looked at it'),
    );
  },
  setLink: (local: string, link: string, recordId: string, to: string) =>
    driver.setLink(
      driver.owner(),
      entity(local),
      relation(`${local}_${link}`),
      recordId,
      to,
    ),
});
