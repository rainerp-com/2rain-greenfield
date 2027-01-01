/**
 * KIND-2: what is pressed by hand on the designs of `config-rest.ts`, by the
 * local names of their types: what goes, and what is refused by which code.
 */
import { randomUUID } from 'node:crypto';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import type { Row } from './company-rule-fixture.js';
import { field, operation, relation } from './config-made-up.js';
import type { ConfigDriver, ConfigWorld } from './config-world.js';

export interface Hand {
  readonly make: (
    local: string,
    values?: Row,
    links?: Row,
  ) => Promise<{ readonly recordId: string; readonly said: string }>;
  readonly edit: (
    local: string,
    recordId: string,
    patch: Row,
  ) => Promise<string>;
  /** `does`: an action, with `~` where the prefix of the design stands. */
  readonly press: (
    local: string,
    does: string,
    recordId: string,
    says?: Row,
  ) => Promise<string>;
  readonly link: (
    local: string,
    link: string,
    recordId: string,
    to: string,
  ) => Promise<string>;
  readonly say: (what: string, said: string, expect: RegExp | 'goes') => void;
}
/** The owner's hand on a design whose types stand behind `at`. */
export const handOf = (
  world: ConfigWorld,
  driver: ConfigDriver,
  at: string,
  say: Hand['say'],
): Hand => {
  const values = (local: string, all: Row, of: typeof field) =>
    Object.fromEntries(
      Object.entries(all).map(([key, value]) => [
        of(`${at}${local}_${key}`),
        value as ImmutableJsonValue,
      ]),
    );
  const does = (act: string, input: Record<string, ImmutableJsonValue>) =>
    driver.invoke(driver.owner(), operation(act), input, false);
  const stands = async (local: string, recordId: string) => ({
    recordId,
    expectedRevision: (await world.world.read(`custom_${at}${local}`, recordId))
      .revision,
  });
  return {
    say,
    make: async (local, all = {}, links = {}) => {
      const recordId = randomUUID();
      const said = await does(`${at}${local}_create`, {
        ...{ recordId, legalEntityId: COMPANY },
        values: values(local, all, field),
        relations: values(local, links, relation),
      });
      return { recordId, said };
    },
    edit: async (local, recordId, patch) =>
      does(`${at}${local}_update`, {
        ...(await stands(local, recordId)),
        patch: values(local, patch, field),
      }),
    press: async (local, act, recordId, says = {}) =>
      does(act.replace('~', at), {
        ...(await stands(local, recordId)),
        ...(Object.keys(says).length
          ? { arguments: values(local, says, field) }
          : {}),
      }),
    link: async (local, link, recordId, to) =>
      driver.setLink(
        driver.owner(),
        `northstar.app:entity.custom_${at}${local}`,
        relation(`${at}${local}_${link}`),
        recordId,
        to,
      ),
  };
};
const named = { name: 'A name' };

const TREE = /MODULE_RECORD_TREE_REFUSED|stands in one place|lies under it/u;
const METER = /MODULE_METER_READING_REFUSED/u;
export const PRESSED: Readonly<Record<string, (hand: Hand) => Promise<void>>> =
  {
    'R01 a record stands in one place of a tree (right)': async ({
      make,
      link,
      say,
    }) => {
      const yard = await make('yard', named);
      const shed = await make('shed', named, { yard: yard.recordId });
      const shelf = await make('shelf', named, { shed: shed.recordId });
      say('in a shed', shelf.said, 'goes');
      const both = await make('shelf', named, {
        ...{ shed: shed.recordId, yard: yard.recordId },
      });
      say('in a shed and in a yard', both.said, TREE);
      const [a, b] = [await make('crate', named), await make('crate', named)];
      say(
        'a crate in another',
        await link('crate', 'inside', a.recordId, b.recordId),
        'goes',
      );
      say(
        'that one in the first',
        await link('crate', 'inside', b.recordId, a.recordId),
        TREE,
      );
    },
    'R02 one code of one partner stands for one thing (right)': async ({
      make,
      edit,
      say,
    }) => {
      const [here, there] = [
        await make('harbour', named),
        await make('harbour', named),
      ];
      const [red, green] = [
        await make('lantern', named),
        await make('lantern', named),
      ];
      const word = (code: string, harbour: string, lantern: string) =>
        make('their_word', { ...named, code }, { harbour, lantern });
      const TAKEN = /MODULE_PARTNER_CODE_TAKEN/u;
      say(
        'a code',
        (await word('L-1', here.recordId, red.recordId)).said,
        'goes',
      );
      say(
        'the same for another one',
        (await word('l-1', here.recordId, green.recordId)).said,
        TAKEN,
      );
      say(
        'the same again',
        (await word('L-1', here.recordId, red.recordId)).said,
        'goes',
      );
      say(
        'at another harbour',
        (await word('L-1', there.recordId, green.recordId)).said,
        'goes',
      );
      const two = await word('L-2', here.recordId, green.recordId);
      say('a second', two.said, 'goes');
      say(
        'changed to the first',
        await edit('their_word', two.recordId, { code: 'L-1' }),
        TAKEN,
      );
    },
    'R03 a reading counts from its day (right)': async ({
      make,
      edit,
      press,
      say,
    }) => {
      const bell = await make('bell', named);
      const dive = (values: Row) =>
        make('dive', { ...named, ...values }, { bell: bell.recordId });
      say('no reading at all', (await dive({})).said, 'goes');
      say('without its day', (await dive({ hours: '5' })).said, METER);
      say(
        'with it',
        (await dive({ hours: '5', day: '2026-03-01' })).said,
        'goes',
      );
      say(
        'on a day to come',
        (await dive({ hours: '6', day: '2099-03-01' })).said,
        METER,
      );
      say('lower', (await dive({ hours: '4', day: '2026-03-02' })).said, METER);
      const why = await dive({
        ...{ hours: '4', day: '2026-03-02', reason: 'Read it wrong' },
      });
      say('lower, and why', why.said, 'goes');
      say(
        'the reason taken off',
        await edit('dive', why.recordId, { reason: null }),
        METER,
      );
      const [first, second] = [
        await dive({
          ...{ hours: '1', day: '2026-04-01', new_meter: true },
        }),
        await dive({ hours: '9', day: '2026-04-02' }),
      ];
      say('a new meter', first.said, 'goes');
      say('and on', second.said, 'goes');
      say(
        'the first of the new one put away',
        await press('dive', '~dive_archive', first.recordId),
        'goes',
      );
      const low = await dive({ hours: '7', day: '2026-04-05' });
      say('lower again', low.said, METER);
    },
    'R03 a reading counts from its day (wrong)': async ({
      make,
      press,
      say,
    }) => {
      const bell = await make('bell', { ...named, hours_so_far: '5' });
      say(
        'the button writes no day',
        await press('bell', '~bell_dive_generate', bell.recordId),
        /MODULE_METER_READING_REFUSED|Fill in Day/u,
      );
    },
    'R04 what is due again, and the button for the next one (right)': async ({
      make,
      press,
      say,
    }) => {
      say(
        'done on a day to come',
        (await make('bell', { ...named, first_done: '2099-01-01' })).said,
        METER,
      );
      const bell = await make('bell', { ...named, first_done: '2026-01-01' });
      const plan = () => press('bell', '~bell_dive_generate', bell.recordId);
      say('the next one', await plan(), 'goes');
      say('one more', await plan(), /is not finished yet/u);
    },
    'R05 no more is taken than there is (right)': async ({
      make,
      edit,
      press,
      say,
    }) => {
      const FULL = /MODULE_VALIDATION_REFUSED|TAKEN|above|at most|more than/u;
      const pontoon = await make('pontoon', { ...named, places: '5' });
      const takes = (many: string, at = pontoon) =>
        make('mooring', { ...named, takes: many }, { pontoon: at.recordId });
      const first = await takes('3');
      say('three of five', first.said, 'goes');
      say('three more', (await takes('3')).said, FULL);
      say('two more', (await takes('2')).said, 'goes');
      say(
        'less of it',
        await edit('pontoon', pontoon.recordId, { places: '4' }),
        FULL,
      );
      say(
        'one is put away',
        await press('mooring', '~mooring_archive', first.recordId),
        'goes',
      );
      say(
        'then less goes',
        await edit('pontoon', pontoon.recordId, { places: '4' }),
        'goes',
      );
      const open = await make('pontoon', named);
      say('without a number', (await takes('900', open)).said, 'goes');
    },
    'R06 somebody says that it is right (right)': async ({ make, say }) => {
      say(
        'with the mark alone',
        (await make('said_right', { mark: 'a'.repeat(64) })).said,
        'goes',
      );
    },
    'R06 somebody says that it is right (wrong)': async ({ make, say }) => {
      say(
        'with the mark alone',
        (await make('said_right', { mark: 'b'.repeat(64) })).said,
        /REQUIRED|required/u,
      );
    },
    'R07 what is only read when somebody looks (right)': async ({
      make,
      say,
    }) => {
      const row = () =>
        make('tide_row', {
          ...{ account: '4000', month: '2026-05-01', amount: '900' },
        });
      say('a row of the budget', (await row()).said, 'goes');
      say('the same once more', (await row()).said, 'goes');
      const [a, b] = [await make('bridge', named), await make('bridge', named)];
      for (const one of [a, b])
        say(
          'one name for two',
          (await make('bridge_name', named, { bridge: one.recordId })).said,
          'goes',
        );
    },
  };
