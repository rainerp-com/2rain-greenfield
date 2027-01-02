/**
 * SETUP-CHECK-4: presses a way of the check in the application, step by step, as
 * the people it names, with what it says is filled in and nothing else. It helps
 * with nothing: where the way forgot something, the application refuses here.
 */
import { randomUUID } from 'node:crypto';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { Finding } from '../../packages/canonical-model/src/config-check.js';
import type { Act } from '../../packages/canonical-model/src/config-contract.js';
import type { WayStep } from '../../packages/canonical-model/src/config-walk.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { hireBase, type Row } from './company-rule-fixture.js';
import type { ConfigDriver, ConfigWorld, Run } from './config-world.js';

type Values = Record<string, ImmutableJsonValue>;

/** What was refused first, and at which step; null: every step went. */
export async function pressWay(
  at: ConfigWorld,
  driver: ConfigDriver,
  way: readonly WayStep[],
  /** What an act of an engine takes that stands in no box of its record; nothing:
   * it is pressed like any other. */
  beside?: (
    step: WayStep,
    recordId: string,
    who: Run,
  ) => Promise<string | undefined>,
  /** A record that has to be more than its own form says, such as goods that lie
   * there; nothing: it is made by its form. */
  made?: (step: WayStep) => Promise<string | undefined>,
): Promise<string | null> {
  // Two types may be called the same, such as the lines of two papers.
  const records = new Map<string, string>();
  const key = (type: string | undefined, name: string) =>
    `${String(type)} ${name}`;
  const known = async (entityId: string) =>
    (
      await at.pool.query<{ id: string }>(
        `SELECT record_id::text AS id FROM north_star_module.${physicalNameFor('table', entityId)}`,
      )
    ).rows.map(({ id }) => id);
  for (const [n, step] of way.entries()) {
    const { act, record, entityId, by, links } = step;
    const who = at.people.get(by)!;
    const values: Values = {};
    for (const [id, value] of Object.entries(step.values)) {
      // Of the act alone, and in no box of the record: `beside` gives it.
      if (id.includes(' ')) continue;
      const given = driver.value(id, value === true ? undefined : value);
      if (given !== undefined) values[id] = given;
    }
    const press = async (): Promise<string> => {
      if (act.makes) {
        const other = await made?.(step);
        if (other !== undefined) {
          records.set(key(entityId, record), other);
          return 'succeeded';
        }
        const recordId = randomUUID();
        records.set(key(entityId, record), recordId);
        for (const { value: id, must } of act.shows)
          if (must && !(id in links) && !(id in values))
            values[id] = driver.value(id)!;
        return driver.invoke(
          who,
          act.actId,
          {
            recordId,
            ...(driver.shared(entityId) ? {} : { legalEntityId: COMPANY }),
            values,
            relations: Object.fromEntries(
              Object.entries(links).map(([id, to]) => [
                id,
                records.get(key(driver.linkTo(id), to))!,
              ]),
            ),
          },
          false,
        );
      }
      const recordId = records.get(key(entityId, record))!;
      const before = new Map<string, readonly string[]>();
      for (const one of Object.keys(step.makes ?? {}))
        before.set(one, await known(one));
      /** What a button made is called by the name that the way gives it. */
      const noted = async (said: string) => {
        for (const [one, name] of Object.entries(step.makes ?? {}))
          for (const id of await known(one))
            if (!before.get(one)!.includes(id)) records.set(key(one, name), id);
        return said;
      };
      const apart = await beside?.(step, recordId, who);
      if (apart !== undefined) return noted(apart);
      const [link] = Object.entries(links);
      if (link)
        return driver.setLink(
          who,
          entityId,
          link[0],
          recordId,
          records.get(key(driver.linkTo(link[0]), link[1]))!,
        );
      const input = async (): Promise<Values> => ({
        recordId,
        expectedRevision: (
          await at.world.read(driver.local(entityId), recordId)
        ).revision,
      });
      if (step.yes) {
        // A second person with the same role, where somebody else has to.
        const taken = [by];
        const decide = step.yes.map((one) => {
          const of = taken.includes(one) ? at.second : at.people;
          taken.push(one);
          return of.get(one)!;
        });
        // A change that needs a yes is made by the last yes.
        const change =
          act.to === undefined &&
          act.shows.find(({ value }) => driver.isField(value));
        const patch = change
          ? { patch: { [change.value]: driver.value(change.value)! } }
          : {};
        const given = { ...(await input()), ...patch };
        // Where a yes is asked only in some cases the program says that this is
        // none of them; then it is done directly.
        const said = await driver
          .approve(act, given, by, decide)
          .catch((error: unknown) => {
            if (/needs no approval: do it directly/u.test(String(error)))
              return null;
            throw error;
          });
        return (
          said ??
          (change
            ? 'succeeded'
            : driver.invoke(
                who,
                act.actId,
                await input(),
                act.to !== undefined && act.also !== undefined,
              ))
        );
      }
      if (act.to === undefined && act.shows.length) {
        // An edit that has nothing in mind changes the first box there is.
        const [first] = act.shows.filter(({ value }) => driver.isField(value));
        if (!Object.keys(values).length && first)
          values[first.value] = driver.value(first.value)!;
        return driver.invoke(
          who,
          act.actId,
          { ...(await input()), patch: values },
          false,
        );
      }
      // Lines are added after somebody has read them.
      if (act.block === 'line fill')
        return driver.fillLines(who, act.actId, recordId);
      if (act.block === 'record copy')
        return noted(await driver.copy(who, act.entityId, recordId));
      const said = await driver.invoke(
        who,
        act.actId,
        {
          ...(await input()),
          ...(Object.keys(values).length ? { arguments: values } : {}),
        },
        act.to !== undefined && act.also !== undefined,
      );
      return noted(said);
    };
    const said = await press().catch(
      (error: unknown) => `could not be tried: ${(error as Error).message}`,
    );
    if (said !== 'succeeded')
      return `step ${String(n + 1)} of ${String(way.length)}, “${act.label}” on ${record} by ${by}: ${said.slice(0, 600)}`;
  }
  return null;
}
/** A fault that says where it stops: its way has to go, and the act after it has
 * to be refused. What the application says to that act, and whether it is so. */
export async function pressFault(
  at: ConfigWorld,
  driver: ConfigDriver,
  act: Act,
  { way = [] }: Finding,
): Promise<{ readonly told: boolean; readonly said: string }> {
  const last = (entityId: string | undefined) =>
    way.findLast((one) => one.entityId === entityId)?.record;
  const record = act.makes ? 'the new one' : last(act.entityId)!;
  const links = act.makes ? act.shows.filter(({ must }) => must) : [];
  // Another link: to one more record of that type, made as the first one was.
  const [only] = act.makes || act.to !== undefined ? [] : act.shows;
  const other =
    only &&
    way.find(
      ({ act: one, entityId }) =>
        one.makes && entityId === driver.linkTo(only.value),
    );
  const steps = [
    ...way,
    ...(other ? [{ ...other, record: 'another one' }] : []),
    {
      ...{ act, record, entityId: act.entityId, by: 'the owner' },
      values: Object.fromEntries(
        act.to === undefined
          ? []
          : act.shows.flatMap(({ value, must }) =>
              must ? [[value, true] as const] : [],
            ),
      ),
      links: Object.fromEntries([
        ...(other ? [[only.value, 'another one'] as const] : []),
        ...links.flatMap(({ value }) => {
          const to = last(driver.linkTo(value));
          return to === undefined ? [] : [[value, to] as const];
        }),
      ]),
    },
  ];
  const said = await pressWay(at, driver, steps);
  const count = String(steps.length);
  return {
    told: said?.startsWith(`step ${count} of ${count},`) === true,
    said: said ?? 'it went through',
  };
}
/** What names a row of a section. */
const idOf = (row: Row): string =>
  String(
    row.roleKey ??
      Object.entries(row).find(
        ([key, value]) => /Id$/u.test(key) && typeof value === 'string',
      )?.[1] ??
      JSON.stringify(row),
  );
/**
 * Many designs in one application, each under names of its own, so that one
 * installation serves them all. What each brings beside the base is taken over.
 */
export function sideBySide(designs: readonly Row[]): Row {
  const whole = structuredClone(hireBase()) as Record<string, unknown>;
  const list = (section: string) => (whole[section] ??= []) as Row[];
  for (const [at, design] of designs.entries()) {
    const known = new Set(list('staffRoles').map(idOf));
    const roles = ((design.staffRoles as Row[] | undefined) ?? [])
      .map(idOf)
      .filter((one) => !known.has(one));
    for (const [section, rows] of Object.entries(design)) {
      if (!Array.isArray(rows)) continue;
      const there = new Set(list(section).map(idOf));
      for (const row of rows as Row[]) {
        let text = JSON.stringify(row).replaceAll('custom_', prefixOf(at));
        for (const role of roles)
          text = text.replaceAll(
            `"roleKey":"${role}"`,
            `"roleKey":"${role}-${String(at)}"`,
          );
        text = text.replaceAll(
          /"logicBlockId":"([^"]+)"/gu,
          `"logicBlockId":"$1-${String(at)}"`,
        );
        const made = JSON.parse(text) as Record<string, unknown>;
        if (there.has(idOf(made))) continue;
        if (section === 'modules')
          made.orderKey =
            Math.max(...list(section).map((one) => Number(one.orderKey))) + 10;
        if (section === 'staffRoles')
          made.label = `${String(made.label)} ${String(at)}`;
        list(section).push(made);
      }
    }
  }
  return whole as Row;
}
export const prefixOf = (at: number) => `custom_q${String(at)}_`;
export const sayWay = (way: readonly WayStep[]): string =>
  way.map(({ act, record }) => `${act.label} (${record})`).join(', ');
