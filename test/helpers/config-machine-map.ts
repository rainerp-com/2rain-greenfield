/**
 * CHECK-MACHINE-1, the map: what people did in a made-up world, by name, and
 * what follows from it. Nothing here presses anything or stands up a database;
 * the walk that makes a map is `config-machine-walk.ts`.
 */
import { operation } from './config-made-up.js';
import {
  moveName,
  type Move,
  type Names,
  type Part,
  type World,
} from './config-machine-make.js';

export type Of<K extends Part['part']> = Extract<Part, { part: K }>;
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
/** From which states one of these is reached, over presses that count. */
export function leadsTo(
  goals: Iterable<string>,
  pressed: readonly Pressed[],
  counts: (one: Pressed) => boolean,
): ReadonlySet<string> {
  const back = new Map<string, string[]>();
  for (const one of pressed)
    if (one.to !== undefined && counts(one))
      back.set(one.to, [...(back.get(one.to) ?? []), one.from]);
  const good = new Set(goals);
  for (const at of good) for (const from of back.get(at) ?? []) good.add(from);
  return good;
}
export interface Stuck {
  readonly type: string;
  readonly stage: string;
  readonly name: string;
  /** The states in which nothing that is known moves it on. */
  readonly at: readonly string[];
}
/** Records that stand where their stage leads on, and nothing that was done
 * ever moved them from there, but their own archive. */
export function stuckIn(
  world: World,
  states: ReadonlyMap<string, readonly Stands[]>,
  pressed: readonly Pressed[],
): readonly Stuck[] {
  const stuck: Stuck[] = [];
  const stageIn = (at: string, name: string) =>
    states.get(at)?.find((one) => one.name === name)?.stage;
  const no = new Set(
    pressed.flatMap(({ from, does, to }) =>
      to === undefined && does.do === 'move'
        ? [`${from} ${does.on} ${moveName(does.move)}`]
        : [],
    ),
  );
  for (const { type, moves } of partsOf(world, 'stages')) {
    const names = new Set(
      [...states.values()].flatMap((stands) =>
        stands.filter((one) => one.type === type).map(({ name }) => name),
      ),
    );
    for (const name of names) {
      const good = leadsTo(
        pressed
          .filter(
            (one) =>
              one.to !== undefined &&
              one.does.do !== 'archive' &&
              stageIn(one.from, name) !== undefined &&
              stageIn(one.from, name) !== stageIn(one.to, name),
          )
          .map(({ from }) => from),
        pressed,
        (one) => !(one.does.do === 'archive' && one.does.on === name),
      );
      for (const stage of new Set(moves.map(([from]) => from))) {
        const at = [...states].flatMap(([key, stands]) => {
          const one = stands.find((other) => other.name === name);
          return one &&
            !one.archived &&
            one.stage === stage &&
            // Where another one was archived nothing more was tried.
            !stands.some(({ archived }) => archived) &&
            !good.has(key) &&
            // Each action there was pressed, and refused.
            moves.every(
              (move) =>
                move[0] !== stage || no.has(`${key} ${name} ${moveName(move)}`),
            )
            ? [key]
            : [];
        });
        if (at.length) stuck.push({ type, stage, name, at });
      }
    }
  }
  return stuck;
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
