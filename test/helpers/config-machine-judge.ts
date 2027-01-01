/**
 * CHECK-MACHINE-1, the comparing: what the check says of a small world beside
 * the map of what people could do in it (`config-machine-walk.ts`). A find is a
 * place where the two do not say the same. Where something was left untried
 * that could still change it, it is “to look at” and not “found”.
 */
import type {
  CheckInput,
  ConfigReport,
} from '../../packages/canonical-model/src/config-check.js';
import type { Row } from './company-rule-fixture.js';
import {
  isLines,
  linesOf,
  namesOf,
  type Part,
  type World,
} from './config-machine-make.js';
import {
  actOf,
  leadsTo,
  NOTHING,
  partsOf,
  plainAct,
  stuckIn,
  typeOf,
  type Does,
  type Map_,
  type Pressed,
} from './config-machine-walk.js';

export type Checker = (design: Row, more?: CheckInput) => ConfigReport;
export interface Find {
  /** `never`, `stuck`, `untold`: the check found nothing. `alarm`: it tells a
   * fault, and people get through. */
  readonly kind: 'never' | 'stuck' | 'untold' | 'alarm';
  readonly sure: boolean;
  readonly type: string;
  /** The act without a name of this world; for `stuck`, the stage. */
  readonly of: string;
  /** What the program or the check said. */
  readonly said: string;
  /** For `alarm`: filled in there and then, or only after other acts. */
  readonly how?: 'at once' | 'later';
  /** The presses that show it, the last one refused. */
  readonly way: readonly Pressed[];
}

const typesOf = (world: World) => [
  ...partsOf(world, 'type').map(({ type }) => type),
  ...partsOf(world, 'lines').map(({ type }) => linesOf(type)),
];
/** Every act that the world offers, by its plain name and a press of it. */
export function offered(world: World): ReadonlyMap<string, Does> {
  const acts: Does[] = [
    ...typesOf(world).flatMap((type): Does[] => [
      { do: 'make', type, boxes: {}, links: {} },
      { do: 'edit', on: `${type}0`, boxes: {} },
    ]),
    ...partsOf(world, 'stages').flatMap(({ type, moves }) =>
      moves.map((move): Does => ({ do: 'move', on: `${type}0`, move })),
    ),
    ...partsOf(world, 'button').map(({ from, to }): Does => ({
      do: 'button',
      on: `${from}0`,
      makes: to,
    })),
    ...partsOf(world, 'later').map(({ type, link }): Does => ({
      do: 'link',
      on: `${type}0`,
      link,
      to: '',
    })),
  ];
  return new Map(acts.map((does) => [plainAct(does), does]));
}
const subjectOf = (does: Does) =>
  does.do === 'make' ? does.type : typeOf(does.on);

/** Shortest ways from nothing, over what succeeded. */
export function waysFrom(map: Map_): ReadonlyMap<string, readonly Pressed[]> {
  const on = new Map<string, Pressed[]>();
  for (const one of map.pressed)
    if (one.to !== undefined)
      on.set(one.from, [...(on.get(one.from) ?? []), one]);
  const ways = new Map<string, readonly Pressed[]>([[NOTHING, []]]);
  for (const [at, way] of ways)
    for (const one of on.get(at) ?? [])
      if (!ways.has(one.to!)) ways.set(one.to!, [...way, one]);
  return ways;
}

export function judged(
  world: World,
  tag: string,
  map: Map_,
  report: ConfigReport,
): readonly Find[] {
  const n = namesOf(tag);
  const finds: Find[] = [];
  const ways = waysFrom(map);
  const acts = offered(world);
  const verdict = (type: string) => report.types.get(n.entity(type));
  const hintsOn = (does: Does) =>
    (report.hints ?? []).filter(({ subject }) => subject === actOf(n, does));
  // A yes for changes is asked for on a page of its own, which is not walked.
  const changes = partsOf(world, 'yes').filter(({ on }) => !Array.isArray(on));
  const notWalked = (type: string) =>
    changes.some((one) => one.type === type || linesOf(one.type) === type);
  const wayTo = (at: string, last?: Pressed): readonly Pressed[] => [
    ...(ways.get(at) ?? []),
    ...(last ? [last] : []),
  ];
  const shortest = (some: readonly Pressed[]) =>
    [...some].sort(
      (left, right) =>
        (ways.get(left.from)?.length ?? 99) -
        (ways.get(right.from)?.length ?? 99),
    )[0];
  const done = new Set(
    map.pressed
      .filter((one) => one.to !== undefined)
      .map((one) => plainAct(one.does)),
  );
  const refusals = map.pressed.filter((one) => one.to === undefined);
  const complete = map.open.size === 0;
  /** The check calls it possible: there, and by whoever pressed it. */
  const says = ({ from, does, who }: Pressed): boolean => {
    const can = report.can.find(({ act }) => act.actId === actOf(n, does));
    if (!can) return false;
    const label = n.roleLabel(who);
    const by = [
      ...(who === 'owner' ? ['the owner'] : []),
      ...(world.staff ? [label] : [`somebody with the role “${label}”`]),
    ];
    const stage = 'on' in does ? stageOf(map, from, does.on) : null;
    return (
      can.by.some((one) => by.includes(one)) &&
      (stage === null ||
        can.stages.some(
          (one) =>
            one === null ||
            one === '*' ||
            one === n.stage(subjectOf(does), stage),
        ))
    );
  };

  for (const [plain, does] of acts) {
    const type = subjectOf(does);
    if (verdict(type) !== 'holds') continue;
    const no = refusals.filter((one) => plainAct(one.does) === plain);
    if (!done.has(plain)) {
      const last = shortest(no);
      // Another value might have passed: that is about what was typed.
      if (does.do === 'edit' && /^MODULE_VALIDATION/u.test(last?.said ?? ''))
        continue;
      finds.push({
        kind: 'never',
        sure: complete && !changes.length,
        type,
        of: plain,
        said: last?.said ?? 'nobody ever stood before it',
        way: last ? wayTo(last.from, last) : [],
      });
      continue;
    }
    // The first form of the check had no hints of an act.
    if (!report.hints || hintsOn(does).length) continue;
    if (does.do === 'edit' && notWalked(type)) continue;
    // It never said that this one can do it at this stage: then it is told.
    const last = shortest(
      no.filter(
        (one) =>
          says(one) &&
          // A button that makes one record shows that record afterwards.
          !/already raised one/u.test(one.said),
      ),
    );
    if (!last) continue;
    finds.push({
      kind: 'untold',
      sure: true,
      type,
      of: plain,
      said: last.said,
      way: wayTo(last.from, last),
    });
  }

  // A record that stands where its stage leads on, and nothing ever moves it.
  const seen = stuckIn(world, map.states, map.pressed);
  for (const { type, moves } of partsOf(world, 'stages')) {
    if (verdict(type) !== 'holds') continue;
    for (const stage of new Set(moves.map(([from]) => from))) {
      const stuck = seen
        .filter((one) => one.type === type && one.stage === stage)
        .flatMap(({ name, at }) => {
          const unsure = leadsTo(
            map.open,
            map.pressed,
            (one) => !(one.does.do === 'archive' && one.does.on === name),
          );
          return at.flatMap((key) =>
            ways.has(key) ? [{ at: key, sure: !unsure.has(key) }] : [],
          );
        });
      if (!stuck.length) continue;
      const told = moves
        .filter(([from]) => from === stage)
        .some((move) =>
          hintsOn({ do: 'move', on: `${type}0`, move }).some(({ story }) =>
            /only Archive is left/u.test(story),
          ),
        );
      if (told) continue;
      const first = stuck.sort(
        (left, right) =>
          Number(right.sure) - Number(left.sure) ||
          ways.get(left.at)!.length - ways.get(right.at)!.length,
      )[0]!;
      const last = refusals.find(
        (one) =>
          one.from === first.at &&
          one.does.do === 'move' &&
          typeOf(one.does.on) === type,
      );
      finds.push({
        kind: 'stuck',
        sure: first.sure && !changes.length,
        type,
        of: `${type} at ${stage}`,
        said: last?.said ?? 'nothing leads on',
        way: wayTo(first.at, last),
      });
    }
  }

  for (const [plain, does] of acts) {
    const subject = actOf(n, does);
    const fault = report.findings.find(
      (one) => one.answer === 'doesNotHold' && one.subject === subject,
    );
    if (!fault || !done.has(plain)) continue;
    const type = subjectOf(does);
    const went = map.pressed.filter(
      (one) => one.to !== undefined && plainAct(one.does) === plain,
    );
    const no = refusals.filter((one) => plainAct(one.does) === plain);
    const onOf = (one: Pressed) => ('on' in one.does ? one.does.on : '');
    let how: Find['how'] = 'at once';
    let through = true;
    for (const name of new Set([...went, ...no].map(onOf))) {
      const goals = new Set(
        went.filter((one) => onOf(one) === name).map(({ from }) => from),
      );
      const here = leadsTo(
        goals,
        map.pressed,
        (one) =>
          (one.does.do === 'edit' || one.does.do === 'link') &&
          one.does.on === name,
      );
      const later = leadsTo(
        goals,
        map.pressed,
        (one) => !(one.does.do === 'archive' && one.does.on === name),
      );
      // Of what the program offers at that stage, whoever tried it.
      for (const one of no.filter((other) => onOf(other) === name)) {
        if (here.has(one.from)) continue;
        how = 'later';
        if (!later.has(one.from)) through = false;
      }
    }
    if (does.do === 'make' || does.do === 'edit')
      through = no.every((one) => went.some(({ from }) => from === one.from));
    if (!through) continue;
    // Whoever stands in the stage before it always gets there.
    const example = shortest(no) ?? shortest(went)!;
    finds.push({
      kind: 'alarm',
      sure: complete && !changes.length,
      type,
      of: plain,
      how,
      said: `${fault.question}: ${fault.story}`,
      way: wayTo(example.from, example),
    });
  }
  // What nobody ever stood before follows from what stopped them earlier.
  // And where the walk was cut off, it says nothing at all.
  const own = finds.filter(({ way }) => way.length);
  return own.length ? own : finds.filter(({ sure }) => sure);
}
const stageOf = (map: Map_, at: string, name: string) =>
  map.states.get(at)?.find((one) => one.name === name)?.stage ?? null;

/** What stops it was done by an earlier act of the record itself: nobody
 * pressed anything on another record on the way. */
export const byItself = ({ kind, type: mine, way }: Find): boolean =>
  kind !== 'alarm' &&
  way
    .slice(0, -1)
    .some(({ does }) => does.do === 'move' && typeOf(does.on) === mine) &&
  !way.some(
    ({ does }) =>
      does.do !== 'make' && 'on' in does && typeOf(does.on) !== mine,
  );
/** How a part stands to the act of a find, without a name: what finds of one
 * cause have in common. */
export function shapeOf(world: World, find: Find): string {
  const mine = find.type;
  const move = />/u.test(find.of) ? find.of.split(' ')[1] : undefined;
  const from = / at /u.test(find.of) ? find.of.split(' at ')[1] : undefined;
  const side = (type: string) =>
    type === mine
      ? 'own'
      : isLines(type) && type === linesOf(mine)
        ? 'lines'
        : 'other';
  // A rule of an action holds for each one that leads to the same stage.
  const leads = new Set(
    partsOf(world, 'stages')
      .filter(({ type }) => type === mine)
      .flatMap(({ moves }) => moves)
      .filter((one) => one.join('>') === move || one[0] === from)
      .map(([, to]) => to),
  );
  const at = (type: string, one: unknown, rule = false) =>
    !Array.isArray(one)
      ? ''
      : type !== mine
        ? ' act'
        : one.join('>') === move ||
            one[0] === from ||
            (rule && leads.has(one[1] as never))
          ? ' this act'
          : ' another act';
  const told = (part: Part): string | null => {
    switch (part.part) {
      case 'type':
      case 'link':
      case 'role':
        return null;
      case 'lines':
        return `${side(part.type)} has lines`;
      case 'stages':
        return part.locked.length ? `${side(part.type)} locks` : null;
      case 'waits':
        return `${side(part.type)}${at(part.type, part.move, true)} waits ${part.asks.ask}`;
      case 'check':
        return `${side(part.type)}${at(part.type, part.at, true)}${part.at === 'save' ? ' save' : ''} check ${part.test.test}`;
      case 'step':
        return `${side(part.type)}${at(part.type, part.move)} step ${part.does.does}`;
      case 'button':
        return `button from ${side(part.from)}${part.at ? ' at a stage' : ''}${part.lines ? ' with lines' : ''}${part.by ? ' by an act' : ''}`;
      case 'yes':
        return `${side(part.type)} yes${part.steps ? ' in steps' : ''}`;
      default:
        return `${'type' in part ? side(part.type) : ''} ${part.part}`;
    }
  };
  return [
    // Never done, stuck or not told: three looks of one and the same thing.
    `${find.kind === 'alarm' ? `alarm ${String(find.how)}` : 'nothing found'} ${find.of
      .replace(/^\S+ /u, '')
      .replace(
        /^\S+>\S+$|^at \S+$/u,
        'move',
      )}${byItself(find) ? ' after its own act' : ''}`,
    ...world.parts.flatMap((part) => told(part) ?? []).sort(),
    ...(world.staff ? ['only these people'] : []),
  ].join(' | ');
}

/** What the program answered, short: the review of an action says of each step
 * on another record why it would not go. */
export function plainSaid(said: string): string {
  if (!said.startsWith('review: ')) return said;
  const one = (key: string) =>
    new RegExp(`"${key}":"([^"]+)"`, 'u').exec(said)?.[1];
  const stage = (key: string) => one(key)?.replace(/^.*_/u, '');
  const outcome = /"outcome":"(?!(?:move|run|alreadyMoved)")(\w+)"/u.exec(
    said,
  )?.[1];
  const code = /"refusal":\{"code":"(\w+)"/u.exec(said)?.[1];
  const step = one('operationId')?.replace(/^.*\.custom_/u, '');
  return `the review says no: its step ${String(step)} answers ${outcome ?? 'no, further on'}${
    stage('currentStateId')
      ? ` (it begins at “${String(stage('fromStateId'))}”, the record stands at “${String(stage('currentStateId'))}”)`
      : ''
  }${code ? `, ${code}` : ''}`;
}

const plainBoxes = (boxes: Readonly<Record<string, string | null>>) =>
  Object.entries(boxes)
    .map(([box, value]) => `${box} ${value ?? 'emptied'}`)
    .join(', ');
/** A press in words. */
export function sayPress({ does, who, said, to }: Pressed): string {
  const by = who === 'owner' ? '' : `${who}: `;
  const act =
    does.do === 'make'
      ? `make ${does.type}${plainBoxes(does.boxes) ? ` (${plainBoxes(does.boxes)})` : ''}${Object.values(does.links).length ? ` on ${Object.values(does.links).join(' and ')}` : ''}`
      : does.do === 'edit'
        ? `edit ${does.on}: ${plainBoxes(does.boxes)}`
        : does.do === 'move'
          ? `${does.on} “${does.move[0]} to ${does.move[1].toLowerCase()}”`
          : does.do === 'link'
            ? `${does.on} links to ${does.to}`
            : does.do === 'button'
              ? `${does.on} “Make ${does.makes}”`
              : `archive ${does.on}`;
  return `${by}${act}${to === undefined ? ` — REFUSED ${plainSaid(said)}` : ''}`;
}
