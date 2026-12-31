/**
 * CHECK-MACHINE-1, the walk: what people can do in a small world
 * (`config-machine-make.ts`), pressed in the real program on PostgreSQL at the
 * gateway where a page presses. It starts with nothing there, does every act in
 * every state it comes to, in many orders, and draws the map of it: which act led
 * from where to where, and what was refused with which words. A state is each
 * record there with its stage, the values that something asks about, and what it
 * links to. It reads the records themselves, never the check.
 */
import { randomUUID } from 'node:crypto';

import { physicalNameFor } from '../../packages/compiler/src/index.js';
import { stateFieldIdOf } from '../../packages/canonical-model/src/record-fact.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { id, operation } from './config-made-up.js';
import {
  ANSWERS,
  isLines,
  linesOf,
  moveName,
  namesOf,
  type Box,
  type Move,
  type Names,
  type Part,
  type World,
} from './config-machine-make.js';
import type { ConfigDriver, ConfigWorld, Run } from './config-world.js';

type Of<K extends Part['part']> = Extract<Part, { part: K }>;
export const partsOf = <K extends Part['part']>(world: World, kind: K) =>
  world.parts.filter((one): one is Of<K> => one.part === kind);

/** What somebody does; records go by the letter of their type and a number. */
export type Does =
  | {
      readonly do: 'make';
      readonly type: string;
      readonly boxes: Readonly<Record<string, string>>;
      readonly links: Readonly<Record<string, string>>;
    }
  | {
      readonly do: 'edit';
      readonly on: string;
      readonly boxes: Readonly<Record<string, string | null>>;
    }
  | { readonly do: 'move'; readonly on: string; readonly move: Move }
  | {
      readonly do: 'link';
      readonly on: string;
      readonly link: string;
      readonly to: string;
    }
  | { readonly do: 'button'; readonly on: string; readonly makes: string }
  | { readonly do: 'archive'; readonly on: string };
export interface Pressed {
  readonly from: string;
  readonly does: Does;
  readonly who: string;
  readonly said: string;
  /** The state it led to; absent: it was refused. */
  readonly to?: string;
}
export interface Stands {
  readonly name: string;
  readonly type: string;
  readonly stage: string | null;
  readonly archived: boolean;
  readonly boxes: Readonly<Record<string, string | null>>;
  readonly links: Readonly<Record<string, string | null>>;
}
export interface Map_ {
  readonly states: ReadonlyMap<string, readonly Stands[]>;
  readonly pressed: readonly Pressed[];
  /** States in which something was left untried. */
  readonly open: ReadonlySet<string>;
  readonly presses: number;
}
export const NOTHING = '';
export const typeOf = (name: string) => name.replace(/\d+$/u, '');
/** The act as the design names it. */
export const actOf = (n: Names, does: Does): string => {
  switch (does.do) {
    case 'make':
      return operation(`${n.local(does.type)}_create`);
    case 'edit':
      return operation(`${n.local(typeOf(does.on))}_update`);
    case 'move':
      return operation(n.move(typeOf(does.on), does.move));
    case 'link':
      return operation(n.sets(typeOf(does.on), does.link));
    case 'button':
      return operation(n.makes(typeOf(does.on), does.makes));
    case 'archive':
      return operation(`${n.local(typeOf(does.on))}_archive`);
  }
};
/** The same without a name of this world. */
export const plainAct = (does: Does): string => {
  switch (does.do) {
    case 'make':
      return `${does.type} make`;
    case 'move':
      return `${typeOf(does.on)} ${does.move.join('>')}`;
    case 'link':
      return `${typeOf(does.on)} link ${does.link}`;
    case 'button':
      return `${typeOf(does.on)} makes ${does.makes}`;
    default:
      return `${typeOf(does.on)} ${does.do}`;
  }
};

const SOME: Readonly<Record<Box['kind'], string>> = {
  text: 'Some',
  number: '3',
  decimal: '3',
  choice: 'Left',
  yesNo: 'true',
  date: '2026-01-05',
};
/** Boxes that something asks about, with the values worth trying there. */
export function valuesOf(world: World): ReadonlyMap<string, readonly string[]> {
  const values = new Map<string, Set<string>>();
  const add = (one: string, box: string, ...some: string[]) => {
    const key = `${one}.${box}`;
    values.set(key, new Set([...(values.get(key) ?? []), ...some]));
  };
  const around = (by: number) => [String(by + 1), String(by - 1)];
  const to = (link: string, one: string) =>
    link === 'parent' ? one.replace(/_lines$/u, '') : link;
  for (const part of world.parts) {
    if (part.part === 'check') {
      const { test, type } = part;
      if (test.test === 'number')
        add(type, test.box, ...around(test.by), String(test.by));
      else if (test.test === 'answer') add(type, test.box, ...ANSWERS);
      else if (test.test === 'answerOr') {
        add(type, test.box, ...ANSWERS);
        add(type, test.or, SOME.text);
      } else if (test.test === 'ifThen') {
        add(type, test.box, SOME.date);
        add(type, test.then, SOME.text);
      } else if (test.test === 'order') {
        add(type, test.box, '3', '7');
        add(type, test.below, '4', '1');
      } else if (test.test === 'linkedNumber')
        add(to(test.link, type), test.box, ...around(test.by));
    }
    if (part.part === 'waits') {
      const { asks, type } = part;
      if (asks.ask === 'textGiven' || asks.ask === 'noOther')
        add(type, asks.box, SOME.text);
      if (asks.ask === 'numberGiven') add(type, asks.box, SOME.number);
      if (asks.ask === 'linesIn') add(linesOf(type), asks.box, ...ANSWERS);
      if (asks.ask === 'linkedActive' && asks.box)
        add(linesOf(asks.link), asks.box, ...ANSWERS);
      if (asks.ask === 'whenThen') {
        add(
          type,
          asks.box,
          asks.answer,
          ANSWERS.find((one) => one !== asks.answer)!,
        );
        if (asks.then.is === 'box') add(type, asks.then.box);
      }
    }
    if (part.part === 'worked')
      add(
        part.type,
        part.from,
        ...(part.how === 'answer' ? ['6', '4'] : [SOME.text]),
      );
    if (part.part === 'step' && part.does.does === 'set')
      add(part.link, part.does.box);
    if (part.part === 'once') add(part.type, part.box);
    if (part.part === 'yes' && part.aboveOnly)
      add(part.type, part.aboveOnly[0], ...around(part.aboveOnly[1]));
    if (part.part === 'button') {
      if (part.marks) add(part.to, part.marks[0]);
      for (const [from, into] of part.copies) {
        add(part.to, into);
        // What the new record is asked is tried where it is copied from.
        add(part.from, from, ...(values.get(`${part.to}.${into}`) ?? []));
      }
      if (part.lines)
        for (const { type, boxes } of partsOf(world, 'lines'))
          if (type === part.from)
            for (const box of boxes) add(linesOf(type), box.name);
    }
  }
  const made = new Map<string, readonly string[]>();
  for (const part of world.parts)
    if (part.part === 'type' || part.part === 'lines')
      for (const box of part.boxes) {
        const key = `${part.part === 'lines' ? linesOf(part.type) : part.type}.${box.name}`;
        const some = values.get(key);
        if (some)
          made.set(key, some.size ? [...some].sort() : [SOME[box.kind]]);
      }
  return made;
}

interface Going {
  readonly ids: Map<string, string>;
  at: string;
}
interface State {
  readonly stands: readonly Stands[];
  readonly left: { does: Does; who: string; weight: number }[];
}
export interface Limits {
  readonly presses: number;
  readonly milliseconds: number;
  /** Records of one type at most: 1, or 2 where another one could matter. */
  readonly more: 1 | 2;
}

export class Walk {
  readonly #n: Names;
  readonly #types: readonly string[];
  readonly #boxes: ReadonlyMap<string, readonly Box[]>;
  readonly #values: ReadonlyMap<string, readonly string[]>;
  readonly #worked: ReadonlySet<string>;
  readonly #once: ReadonlySet<string>;
  readonly #most: ReadonlyMap<string, number>;
  readonly #states = new Map<string, State>();
  readonly #pressed: Pressed[] = [];
  readonly #ways = new Map<string, Pressed[]>();
  readonly #going: Going[] = [];
  readonly #known = new Set<string>();
  readonly #did = new Set<string>();
  readonly #byRole = new Set<string>();
  #line = 0;
  #presses = 0;
  constructor(
    readonly world: World,
    readonly tag: string,
    readonly at: ConfigWorld,
    readonly driver: ConfigDriver,
    readonly limits: Limits,
  ) {
    this.#n = namesOf(tag);
    this.#values = valuesOf(world);
    const lineTypes = partsOf(world, 'lines');
    this.#boxes = new Map([
      ...partsOf(world, 'type').map((one) => [one.type, one.boxes] as const),
      ...lineTypes.map((one) => [linesOf(one.type), one.boxes] as const),
    ]);
    this.#types = [...this.#boxes.keys()];
    this.#worked = new Set(
      partsOf(world, 'worked').map((one) => `${one.type}.${one.box}`),
    );
    this.#once = new Set(
      partsOf(world, 'once').map((one) => `${one.type}.${one.box}`),
    );
    this.#most = new Map(
      this.#types.map((one) => [one, this.#second(one) ? limits.more : 1]),
    );
  }
  /** Whether a second record of the type can matter to anybody. */
  #second(one: string): boolean {
    return this.world.parts.some(
      (part) =>
        (part.part === 'later' && part.link === one) ||
        (part.part === 'waits' &&
          ((part.asks.ask === 'noOther' && part.type === one) ||
            (part.asks.ask === 'linksAgree' && one !== 'c') ||
            (part.asks.ask === 'linkedHereIn' && part.asks.from === one) ||
            (part.asks.ask === 'linesIn' && linesOf(part.type) === one))) ||
        (part.part === 'count' && part.over === one) ||
        // Its actions move a record that another one may hold.
        (part.part === 'step' && part.type === one),
    );
  }

  // ------------------------------------------------------------- the acts

  #targets(one: string): readonly { to: string; must: boolean }[] {
    return isLines(one)
      ? [{ to: 'parent', must: true }]
      : partsOf(this.world, 'link').flatMap((link) =>
          link.type === one ? [{ to: link.to, must: link.must === true }] : [],
        );
  }
  /** The least, all there is, and each other value in its turn. */
  #makes(one: string, stands: readonly Stands[]): Does[] {
    const there = (to: string) =>
      stands.filter(
        (other) =>
          !other.archived &&
          other.type === (to === 'parent' ? one.replace(/_lines$/u, '') : to),
      );
    const targets = this.#targets(one);
    if (targets.some(({ to, must }) => must && !there(to).length)) return [];
    const boxes = (this.#boxes.get(one) ?? []).filter(
      (box) => !this.#worked.has(`${one}.${box.name}`),
    );
    const first = (box: Box) =>
      this.#values.get(`${one}.${box.name}`)?.[0] ?? SOME[box.kind];
    const filled = (some: readonly Box[]) =>
      Object.fromEntries(some.map((box) => [box.name, first(box)]));
    const least = filled(boxes.filter((box) => box.must));
    const full = filled(boxes);
    const links = (all: boolean, pick: (to: string) => string | undefined) =>
      Object.fromEntries(
        targets.flatMap(({ to, must }) => {
          const other = must || all ? pick(to) : undefined;
          return other ? [[to, other]] : [];
        }),
      );
    const made: Does[] = [];
    const add = (values: Record<string, string>, to: Record<string, string>) =>
      made.push({ do: 'make', type: one, boxes: values, links: to });
    const firstOf = (to: string) => there(to)[0]?.name;
    add(least, links(false, firstOf));
    add(full, links(true, firstOf));
    for (const box of boxes)
      for (const value of this.#values.get(`${one}.${box.name}`) ?? []) {
        if (value !== first(box)) {
          add({ ...full, [box.name]: value }, links(true, firstOf));
          if (box.must)
            add({ ...least, [box.name]: value }, links(false, firstOf));
        }
      }
    for (const { to } of targets)
      for (const other of there(to).slice(1))
        add(full, { ...links(true, firstOf), [to]: other.name });
    const seen = new Set<string>();
    return made.filter((does) => {
      const key = JSON.stringify(does);
      return !seen.has(key) && seen.add(key);
    });
  }
  /** Everything that can be tried where these records stand. */
  #acts(stands: readonly Stands[]): readonly { does: Does; weight: number }[] {
    const acts: { does: Does; weight: number }[] = [];
    const many = (one: string) =>
      stands.filter(({ type }) => type === one).length;
    for (const one of this.#types) {
      const count = many(one);
      if (count < this.#most.get(one)!)
        for (const does of this.#makes(one, stands))
          acts.push({ does, weight: 2 + count * 20 });
    }
    for (const { name, type, archived, stage, boxes, links } of stands) {
      if (archived) continue;
      for (const { moves } of partsOf(this.world, 'stages').filter(
        (part) => part.type === type,
      ))
        for (const move of moves)
          if (move[0] === stage)
            acts.push({ does: { do: 'move', on: name, move }, weight: 0 });
      for (const made of partsOf(this.world, 'button'))
        if (made.from === type && many(made.to) <= this.#most.get(made.to)!)
          acts.push({
            does: { do: 'button', on: name, makes: made.to },
            weight: 1 + many(made.to) * 20,
          });
      for (const later of partsOf(this.world, 'later'))
        if (later.type === type)
          for (const other of stands)
            if (
              other.type === later.link &&
              !other.archived &&
              other.name !== links[later.link]
            )
              acts.push({
                does: {
                  do: 'link',
                  on: name,
                  link: later.link,
                  to: other.name,
                },
                weight: 1,
              });
      let edits = 0;
      for (const box of this.#boxes.get(type) ?? []) {
        const key = `${type}.${box.name}`;
        if (this.#worked.has(key) || this.#once.has(key)) continue;
        for (const value of this.#values.get(key) ?? []) {
          if (value === boxes[box.name]) continue;
          edits += 1;
          acts.push({
            does: { do: 'edit', on: name, boxes: { [box.name]: value } },
            weight: 3,
          });
        }
        if (!box.must && boxes[box.name]) {
          edits += 1;
          acts.push({
            does: { do: 'edit', on: name, boxes: { [box.name]: null } },
            weight: 5,
          });
        }
      }
      if (!edits)
        acts.push({
          does: {
            do: 'edit',
            on: name,
            boxes: { [isLines(type) ? 'Item' : 'Name']: 'Other' },
          },
          weight: 4,
        });
      acts.push({ does: { do: 'archive', on: name }, weight: 6 });
    }
    return acts;
  }
  /** Who presses it: whoever may, and where nobody may the first one there. */
  #who(does: Does): readonly string[] {
    const roles = partsOf(this.world, 'role');
    const type = does.do === 'make' ? does.type : typeOf(does.on);
    const right =
      does.do === 'make'
        ? `${type} create`
        : does.do === 'move'
          ? `${type} ${does.move.join('>')}`
          : does.do === 'button'
            ? `${type} makes ${does.makes}`
            : does.do === 'archive'
              ? `${type} archive`
              : `${type} update`;
    const may = roles
      .filter(({ takes }) => takes.includes(right))
      .map(({ role }) => role);
    if (!this.world.staff) return ['owner', ...may];
    const there = this.world.staff.filter((one) => may.includes(one));
    return there.length ? there : this.world.staff.slice(0, 1);
  }

  // --------------------------------------------------------- the pressing

  #run(who: string, second = false): Run {
    const words = `somebody with the role “${this.#n.roleLabel(who)}”`;
    return who === 'owner'
      ? this.driver.owner()
      : (second ? this.at.second : this.at.people).get(words)!;
  }
  #value(one: string, box: Box | undefined, value: string): ImmutableJsonValue {
    if (box?.kind === 'choice') return this.#n.answer(one, box.name, value);
    if (box?.kind === 'yesNo') return value === 'true';
    return value;
  }
  #values_(one: string, boxes: Readonly<Record<string, string | null>>) {
    return Object.fromEntries(
      Object.entries(boxes).map(([name, value]) => [
        this.#n.box(one, name),
        value === null
          ? null
          : this.#value(
              one,
              this.#boxes.get(one)?.find((box) => box.name === name),
              value,
            ),
      ]),
    );
  }
  async #revision(one: string, recordId: string): Promise<number> {
    const table = physicalNameFor('table', this.#n.entity(one));
    const { rows } = await this.at.pool.query<{ revision: number }>(
      `SELECT revision FROM north_star_module."${table}" WHERE record_id = $1`,
      [recordId],
    );
    return Number(rows[0]?.revision);
  }
  async #press(going: Going, does: Does, who: string): Promise<string> {
    const { driver } = this;
    const n = this.#n;
    const run = this.#run(who);
    if (does.do === 'make') {
      const { type } = does;
      const name = isLines(type)
        ? { [n.box(type, 'line_number')]: String((this.#line += 1)) }
        : { [n.box(type, 'Name')]: 'A name' };
      return driver.invoke(
        run,
        actOf(n, does),
        {
          recordId: randomUUID(),
          legalEntityId: COMPANY,
          values: { ...name, ...this.#values_(type, does.boxes) },
          relations: Object.fromEntries(
            Object.entries(does.links).map(([to, other]) => [
              n.link(type, to),
              going.ids.get(other)!,
            ]),
          ),
        },
        false,
      );
    }
    const type = typeOf(does.on);
    const recordId = going.ids.get(does.on)!;
    if (does.do === 'link')
      return driver.setLink(
        run,
        n.entity(type),
        n.link(type, does.link),
        recordId,
        going.ids.get(does.to)!,
      );
    const input = async () => ({
      recordId,
      expectedRevision: await this.#revision(type, recordId),
    });
    if (does.do === 'edit')
      return driver.invoke(
        run,
        actOf(n, does),
        { ...(await input()), patch: this.#values_(type, does.boxes) },
        false,
      );
    const act = actOf(n, does);
    if (does.do !== 'move')
      return driver.invoke(run, act, await input(), false);
    const same = (other: Move | undefined) =>
      other !== undefined && moveName(other) === moveName(does.move);
    const reviewed =
      partsOf(this.world, 'step').some(
        (one) => one.type === type && same(one.move),
      ) ||
      partsOf(this.world, 'button').some(
        (one) => one.from === type && same(one.by),
      );
    const yes = partsOf(this.world, 'yes').find(
      (one) =>
        one.type === type && Array.isArray(one.on) && same(one.on as Move),
    );
    const said = await driver.invoke(run, act, await input(), reviewed);
    if (!yes || said === 'succeeded') return said;
    const answers = await this.#yes(yes, act, recordId, await input(), who);
    const again = await driver.invoke(run, act, await input(), false);
    return again === 'succeeded' ? again : `${again} (yes: ${answers})`;
  }
  /** The yes of whoever has to give it, step by step. */
  async #yes(
    yes: Of<'yes'>,
    act: string,
    recordId: string,
    input: { recordId: string; expectedRevision: number },
    who: string,
  ): Promise<string> {
    const { recordApprovals } = this.at.runtime;
    const words = (error: unknown) => String((error as Error).message);
    const asked = await this.#run(who)((view) =>
      recordApprovals.submit(view, act, input, COMPANY),
    ).catch(words);
    if (typeof asked !== 'string') return 'not asked';
    const said: string[] = [];
    const { staff } = this.world;
    // In a company of these people there is one of each, else there are two.
    const givers: Run[] = [
      ...(who === yes.role ? [] : [this.#run(yes.role)]),
      ...(staff ? [] : [this.#run(yes.role, true)]),
    ].filter(() => !staff || staff.includes(yes.role));
    let waiting: string | undefined = asked;
    for (let step = 0; waiting && step < 4; step += 1) {
      let answer = 'nobody may';
      for (const giver of [...givers.slice(step), ...givers.slice(0, step)]) {
        answer = await giver((view) =>
          recordApprovals.decide(
            view,
            waiting as never,
            'APPROVED',
            'I looked at it',
          ),
        ).then(String, words);
        if (answer === 'decided' || answer === 'nextStep') break;
      }
      said.push(answer);
      if (answer !== 'nextStep') break;
      const { rows } = await this.at.pool.query<{ id: string }>(
        `SELECT approval_id::text AS id FROM platform.record_move_approvals
          WHERE record_id = $1 AND status = 'PENDING' AND withdrawn_at IS NULL`,
        [recordId],
      );
      waiting = rows[0]?.id;
    }
    return said.join(', ');
  }

  // ---------------------------------------------------------- the reading

  /** What stands there now, read from the records themselves. */
  async #look(going: Going): Promise<void> {
    const n = this.#n;
    const stands: Stands[] = [];
    const found = await Promise.all(
      this.#types.map(async (one) => {
        const table = physicalNameFor('table', n.entity(one));
        const { rows } = await this.at.pool.query<{
          row: Record<string, unknown>;
        }>(
          `SELECT to_jsonb(r) AS row FROM north_star_module."${table}" r
            WHERE record_id = ANY($1::uuid[]) OR NOT record_id = ANY($2::uuid[])
            ORDER BY record_id`,
          [[...going.ids.values()], [...this.#known]],
        );
        return [one, rows.map(({ row }) => row)] as const;
      }),
    );
    const names = new Map([...going.ids].map(([name, one]) => [one, name]));
    for (const [one, rows] of found) {
      let count = [...going.ids.keys()].filter(
        (name) => typeOf(name) === one,
      ).length;
      for (const row of rows) {
        const recordId = String(row.record_id);
        this.#known.add(recordId);
        if (names.has(recordId)) continue;
        const name = `${one}${String(count)}`;
        count += 1;
        names.set(recordId, name);
        going.ids.set(name, recordId);
      }
    }
    const machine = (one: string) =>
      stateFieldIdOf({ machineId: id(`machine.custom_${n.local(one)}`) });
    for (const [one, rows] of found)
      for (const row of rows) {
        const column = (canonical: string) =>
          row[physicalNameFor('column', canonical)] as unknown;
        const stage = column(machine(one));
        stands.push({
          name: names.get(String(row.record_id))!,
          type: one,
          stage: stage ? this.#plain(String(stage), n.stage(one, '')) : null,
          archived: row.archived_at !== null,
          boxes: Object.fromEntries(
            (this.#boxes.get(one) ?? []).flatMap((box) => {
              const key = `${one}.${box.name}`;
              if (!this.#values.has(key) && !this.#worked.has(key)) return [];
              const value = column(n.box(one, box.name));
              return [
                [
                  box.name,
                  value === null || value === undefined
                    ? null
                    : box.kind === 'choice'
                      ? this.#plain(String(value), n.answer(one, box.name, ''))
                      : box.kind === 'number' || box.kind === 'decimal'
                        ? String(Number(value))
                        : String(value),
                ],
              ];
            }),
          ),
          links: Object.fromEntries(
            this.#targets(one).map(({ to }) => {
              const value = column(`${n.link(one, to)}/target-record-id`);
              return [to, value ? (names.get(String(value)) ?? '?') : null];
            }),
          ),
        });
      }
    stands.sort((left, right) => (left.name < right.name ? -1 : 1));
    going.at = this.#stateOf(stands);
  }
  #plain(value: string, prefix: string): string {
    const word = value.startsWith(prefix) ? value.slice(prefix.length) : value;
    return word.charAt(0).toUpperCase() + word.slice(1);
  }
  #stateOf(stands: readonly Stands[]): string {
    const key = stands
      .map(
        ({ name, stage, archived, boxes, links }) =>
          `${name}${stage ? ` ${stage}` : ''}${archived ? ' archived' : ''}${Object.entries(
            { ...links, ...boxes },
          )
            .map(([box, value]) => ` ${box}=${String(value)}`)
            .join('')}`,
      )
      .join('; ');
    if (!this.#states.has(key)) {
      const left: State['left'] = [];
      // With an archived one that stands alone nothing more is learned.
      const over = stands.some(
        ({ name, archived, links }) =>
          archived &&
          !stands.some(
            (other) =>
              !other.archived &&
              (Object.values(other.links).includes(name) ||
                Object.values(links).includes(other.name)),
          ),
      );
      for (const { does, weight } of over ? [] : this.#acts(stands)) {
        const [first, ...others] = this.#who(does);
        left.push({ does, who: first!, weight });
        for (const who of others) left.push({ does, who, weight: weight + 7 });
      }
      this.#states.set(key, { stands, left });
    }
    return key;
  }

  // ---------------------------------------------------------- the walking

  async #do(going: Going, does: Does, who: string): Promise<boolean> {
    const from = going.at;
    this.#presses += 1;
    let said: string;
    try {
      said = await this.#press(going, does, who);
    } catch (error) {
      said = `THROWN ${(error as Error).message}`;
    }
    const ok = said === 'succeeded';
    if (ok) {
      await this.#look(going);
      this.#did.add(plainAct(does));
    }
    const one: Pressed = {
      ...{ from, does, who, said: said.slice(0, 700) },
      ...(ok ? { to: going.at } : {}),
    };
    this.#pressed.push(one);
    if (ok) this.#ways.set(from, [...(this.#ways.get(from) ?? []), one]);
    return ok;
  }
  /** What is worth most in a state: what was never done yet, before the rest. */
  #best(key: string): { at: number; worth: number } | null {
    const { left } = this.#states.get(key)!;
    let best: { at: number; worth: number } | null = null;
    left.forEach(({ does, weight }, at) => {
      const worth = weight + (this.#did.has(plainAct(does)) ? 4 : 0);
      if (!best || worth < best.worth) best = { at, worth };
    });
    return best;
  }
  /** The shortest known way from a state to one where something is left. */
  #wayOn(from: string, most: number): Pressed[] | null {
    const came = new Map<string, Pressed | null>([[from, null]]);
    let found: string | null = null;
    let worth = most;
    for (const [at] of came) {
      const best = this.#best(at);
      if (best && best.worth < worth) {
        found = at;
        worth = best.worth;
      }
      for (const one of this.#ways.get(at) ?? [])
        if (!came.has(one.to!)) came.set(one.to!, one);
    }
    if (found === null) return null;
    const way: Pressed[] = [];
    for (let at = found; at !== from;) {
      const one = came.get(at)!;
      way.unshift(one);
      at = one.from;
    }
    return way;
  }
  async run(): Promise<Map_> {
    const until = performance.now() + this.limits.milliseconds;
    // The release was tried out when it went live: those records are not ours.
    await this.#look({ ids: new Map(), at: NOTHING });
    this.#states.clear();
    this.#stateOf([]);
    const enough = () =>
      this.#presses >= this.limits.presses || performance.now() > until;
    let going: Going = { ids: new Map(), at: NOTHING };
    while (!enough()) {
      const best = this.#best(going.at);
      const here = best?.worth ?? Infinity;
      // Something new is better than one more of what is known.
      if (!best || here >= 7) {
        const others = [...this.#going, going].flatMap((one) => {
          const way = this.#wayOn(one.at, Infinity);
          return way ? [{ one, way }] : [];
        });
        const start = this.#wayOn(NOTHING, Infinity);
        if (!best && !others.length && !start) break;
        const worthOf = (at: string, way: Pressed[]) =>
          this.#best(way.at(-1)?.to ?? at)!.worth + way.length;
        const choices = [
          ...others.map(({ one, way }) => ({
            going: one,
            way,
            worth: worthOf(one.at, way),
          })),
          ...(start
            ? [{ going: null, way: start, worth: worthOf(NOTHING, start) }]
            : []),
        ].sort((left, right) => left.worth - right.worth);
        const next = choices[0]!;
        if (next.going !== going) {
          if (going.ids.size && !this.#going.includes(going))
            this.#going.push(going);
          going = next.going ?? { ids: new Map(), at: NOTHING };
          const at = this.#going.indexOf(going);
          if (at >= 0) this.#going.splice(at, 1);
        }
        let there = true;
        for (const step of next.way) {
          if (enough() || !there) break;
          there =
            (await this.#do(going, step.does, step.who)) &&
            going.at === step.to;
        }
        if (enough()) break;
        // What went once and not again hangs on something no state says.
        if (!there) {
          this.#strange += 1;
          if (this.#strange > 20) break;
          continue;
        }
      }
      const now = this.#best(going.at);
      if (!now) continue;
      const state = this.#states.get(going.at)!;
      const [{ does, who }] = state.left.splice(now.at, 1) as [
        State['left'][number],
      ];
      // A role is tried once at each action and stage, beside the owner.
      const first = this.#who(does)[0];
      if (who !== first) {
        const stage =
          'on' in does
            ? state.stands.find(({ name }) => name === does.on)?.stage
            : null;
        const key = `${who} ${plainAct(does)} ${String(stage)}`;
        if (!this.world.staff && this.#byRole.has(key)) continue;
        this.#byRole.add(key);
      }
      await this.#do(going, does, who);
    }
    return {
      states: new Map([...this.#states].map(([key, one]) => [key, one.stands])),
      pressed: this.#pressed,
      open: new Set(
        [...this.#states].flatMap(([key, { left }]) =>
          left.some(({ weight }) => weight < 7 || weight >= 20) ? [key] : [],
        ),
      ),
      presses: this.#presses,
    };
  }
  #strange = 0;
}
