/**
 * SETUP-CHECK-2: which keys a function reads of a design, by watching it. A walk
 * over every key of an object (a copy, a search, `Object.values`) is no reading
 * of any one of them.
 */
import {
  keyIn,
  kindOf,
  kindsOf,
  type KeyNode,
} from '../../packages/canonical-model/src/config-keys.js';

type Json = Record<string, unknown>;
export interface Reading {
  /** By the node of the tree, or by the place where there is none. */
  readonly nodes: Set<KeyNode>;
  readonly unnamed: Set<string>;
}
export function watched(design: unknown, tree: KeyNode) {
  const reading: Reading = { nodes: new Set(), unnamed: new Set() };
  const proxies = new WeakMap<object, unknown>();
  const watch = (
    value: unknown,
    node: KeyNode | undefined,
    place: string,
  ): unknown => {
    if (!value || typeof value !== 'object') return value;
    const known = proxies.get(value);
    if (known) return known;
    const swept = new Set<PropertyKey>();
    const made: unknown = new Proxy(value, {
      getOwnPropertyDescriptor(of, key) {
        swept.add(key);
        return Reflect.getOwnPropertyDescriptor(of, key);
      },
      get(of, key, self) {
        const is: unknown = Reflect.get(of, key, self);
        if (typeof key === 'symbol' || typeof is === 'function') return is;
        if (Array.isArray(of))
          return /^\d+$/u.test(key) ? watch(is, node, place) : is;
        const kind = kindOf(of as Json);
        const next = node && keyIn(node, key, kind);
        // What is said to be not known as a whole is no key to name.
        const shut = node === undefined;
        if (!swept.delete(key) && !shut) {
          if (next) reading.nodes.add(next);
          else if (is !== undefined) reading.unnamed.add(`${place}.${key}`);
        }
        const own = node && kindsOf(node).has(String(kind));
        const inner =
          next && kindsOf(next).get(String(kindOf((is ?? {}) as Json)));
        return watch(
          is,
          [next, inner].some((one) => one?.stands === 'open')
            ? undefined
            : next,
          `${place}${own ? `:${String(kind)}` : ''}.${key}`,
        );
      },
    });
    proxies.set(value, made);
    return made;
  };
  return { design: watch(design, tree, ''), reading };
}

/** Every key a block says it reads, with its place. */
export function namedBy(
  tree: KeyNode,
  block: string,
): ReadonlyMap<string, KeyNode> {
  const found = new Map<string, KeyNode>();
  const visit = (node: KeyNode, place: string) => {
    for (const [key, next] of node.keys) {
      if (key === '@' || next.stands === 'open') continue;
      const at = `${place}.${key}`;
      if (next.by.has(block)) found.set(at, next);
      visit(next, at);
      for (const [kind, own] of next.kinds) visit(own, `${at}:${kind}`);
    }
  };
  visit(tree, '');
  return found;
}
