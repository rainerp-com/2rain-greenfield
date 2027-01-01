/**
 * SAY-2-CURE: what the code of the application can refuse an act with, read from
 * the code as it stands: from the functions an act runs, over all that they name,
 * every code they give, every sentence they refuse with, and all that they run and
 * write in the database. It follows names and no conditions, so it finds more than
 * an act meets, and never less by a branch. It does not follow what is only handed
 * in: that is given by name (`also`).
 */
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';

import ts from 'typescript';

const SOURCES = resolve('packages/postgres-provider/src');
interface Module {
  readonly declared: ReadonlyMap<string, ts.Node>;
  /** Of each name that comes from elsewhere: the file, and its name there. */
  readonly brought: ReadonlyMap<string, readonly [file: string, name: string]>;
}
const modules = new Map<string, Module | undefined>();
function moduleOf(file: string): Module | undefined {
  if (modules.has(file)) return modules.get(file);
  modules.set(file, undefined);
  if (!existsSync(file)) return undefined;
  const source = ts.createSourceFile(
    ...([file, readFileSync(file, 'utf8')] as const),
    ...([ts.ScriptTarget.Latest, true] as const),
  );
  const declared = new Map<string, ts.Node>();
  const brought = new Map<string, readonly [string, string]>();
  const bring = (
    from: ts.Expression | undefined,
    names: readonly (ts.ImportSpecifier | ts.ExportSpecifier)[],
  ) => {
    if (!from || !ts.isStringLiteral(from) || !from.text.startsWith('.'))
      return;
    const there = resolve(dirname(file), from.text.replace(/\.js$/u, '.ts'));
    for (const { isTypeOnly, name, propertyName } of names)
      if (!isTypeOnly)
        brought.set(name.text, [there, (propertyName ?? name).text]);
  };
  for (const one of source.statements)
    if (ts.isImportDeclaration(one)) {
      const names = one.importClause?.namedBindings;
      if (names && ts.isNamedImports(names))
        bring(one.moduleSpecifier, [...names.elements]);
    } else if (ts.isExportDeclaration(one)) {
      const names = one.exportClause;
      if (names && ts.isNamedExports(names))
        bring(one.moduleSpecifier, [...names.elements]);
    } else if (ts.isFunctionDeclaration(one) && one.name)
      declared.set(one.name.text, one);
    else if (ts.isVariableStatement(one)) {
      for (const { name, ...rest } of one.declarationList.declarations)
        if (ts.isIdentifier(name)) declared.set(name.text, rest.initializer!);
    } else if (ts.isClassDeclaration(one) && one.name)
      for (const member of one.members)
        if (ts.isConstructorDeclaration(member))
          declared.set(one.name.text, member);
        else if (member.name)
          declared.set(`${one.name.text}.${member.name.getText()}`, member);
  const found = { declared, brought };
  modules.set(file, found);
  return found;
}

/** The words of a literal, with a mark for each value that is put in. */
const wordsOf = (node: ts.Node): string | undefined =>
  ts.isStringLiteralLike(node)
    ? node.text
    : ts.isTemplateExpression(node)
      ? node.head.text +
        node.templateSpans.map(({ literal }) => `…${literal.text}`).join('')
      : undefined;
/** Whether these words are said by a refusal: handed to one, or thrown. A plain
 * `Error` or `TypeError` is a fault of the program, and is said to nobody. */
const REFUSES = /^(?:refuse|refused|problem|withheld|why)$/u;
/** Functions that answer with a refusal in words. */
const ANSWERS = /(?:Problem|Refusal|Sentence)$/u;
function isRefused(node: ts.Node, within: string): boolean {
  for (let one = node; one.parent; one = one.parent) {
    const { parent } = one;
    if (
      ts.isNewExpression(parent) &&
      /^(?:Type|Range)?Error$/u.test(parent.expression.getText())
    )
      return false;
    if (
      ts.isCallExpression(parent) &&
      parent.expression !== one &&
      REFUSES.test(parent.expression.getText())
    )
      return true;
    if (ts.isThrowStatement(parent)) return true;
    if (ts.isPropertyAssignment(parent) && REFUSES.test(parent.name.getText()))
      return true;
    if (ts.isReturnStatement(parent) && ANSWERS.test(within)) return true;
    if (ts.isArrowFunction(parent) && ANSWERS.test(within)) return true;
    if (ts.isStatement(parent) || ts.isFunctionLike(parent)) return false;
  }
  return false;
}

export interface CodeReach {
  /** Each code, and the functions that hold it: `file name`. */
  readonly codes: ReadonlyMap<string, readonly string[]>;
  /** Each sentence of a refusal, and the functions that say it. */
  readonly says: ReadonlyMap<string, readonly string[]>;
  /** All that it asks of the database, as one text: what `reachFrom` reads. */
  readonly runs: string;
  /** Every function it is in. */
  readonly within: ReadonlySet<string>;
}
/** `file name`, or `file Class.method`; `not`: names it does not follow, for
 * whatever asks of it has a branch of its own for them. */
export function codeReach(
  roots: readonly string[],
  not: (name: string) => boolean = () => false,
): CodeReach {
  const [codes, says] = [
    new Map<string, Set<string>>(),
    new Map<string, Set<string>>(),
  ];
  const put = (into: Map<string, Set<string>>, key: string, by: string) =>
    void (into.get(key) ?? into.set(key, new Set()).get(key)!).add(by);
  const runs = new Set<string>();
  const seen = new Set<string>();
  const within = new Set<string>();
  const todo = roots.map((root) => {
    const [file, name] = root.split(' ') as [string, string];
    const at = resolve(SOURCES, `${file}.ts`);
    if (!moduleOf(at)?.declared.has(name))
      throw new Error(`The code has no ${root}`);
    return [at, name] as const;
  });
  for (let one = todo.pop(); one !== undefined; one = todo.pop()) {
    const [file, name] = one;
    const there = moduleOf(file);
    if (!there || seen.has(`${file} ${name}`) || not(name)) continue;
    seen.add(`${file} ${name}`);
    const by = `${basename(file, '.ts')} ${name}`;
    const node = there.declared.get(name);
    if (node) within.add(name);
    if (!node) {
      const from = there.brought.get(name);
      if (from) todo.push(from);
      continue;
    }
    const own = name.includes('.') ? name.split('.')[0]! : undefined;
    // A small function inside it that makes the words of a refusal: what it says
    // is refused as well, wherever it is called.
    const inside = new Map<string, ts.Node>();
    const sayers = new Set<ts.Node>();
    const look = (at: ts.Node): void => {
      if (
        ts.isVariableDeclaration(at) &&
        at.initializer &&
        ts.isArrowFunction(at.initializer) &&
        ts.isIdentifier(at.name)
      )
        inside.set(at.name.text, at.initializer);
      ts.forEachChild(at, look);
    };
    look(node);
    const called = (at: ts.Node): void => {
      if (ts.isCallExpression(at) && ts.isIdentifier(at.expression)) {
        const says = inside.get(at.expression.text);
        if (says && isRefused(at, name)) sayers.add(says);
      }
      ts.forEachChild(at, called);
    };
    called(node);
    const isSaid = (at: ts.Node): boolean => {
      for (let one = at; one !== node && one.parent; one = one.parent)
        if (sayers.has(one)) return true;
      return false;
    };
    const visit = (at: ts.Node): void => {
      if (ts.isTypeNode(at)) return;
      const words = wordsOf(at);
      if (words !== undefined) {
        if (/^[A-Z]+(?:_[A-Z]+)+$/u.test(words)) put(codes, words, by);
        if ((isRefused(at, name) || isSaid(at)) && / /u.test(words))
          put(says, words.replaceAll(/\s+/gu, ' '), by);
        if (/\b(?:north_star_internal|platform)\.\w/u.test(words))
          runs.add(words);
      }
      if (
        ts.isIdentifier(at) &&
        !(ts.isPropertyAccessExpression(at.parent) && at.parent.name === at) &&
        (there.declared.has(at.text) || there.brought.has(at.text))
      )
        todo.push([file, at.text]);
      if (
        own !== undefined &&
        ts.isPropertyAccessExpression(at) &&
        at.expression.kind === ts.SyntaxKind.ThisKeyword
      )
        todo.push([file, `${own}.${at.name.text}`]);
      ts.forEachChild(at, visit);
    };
    visit(node);
  }
  const all = (from: Map<string, Set<string>>) =>
    new Map([...from].sort().map(([key, by]) => [key, [...by].sort()]));
  return {
    ...{ codes: all(codes), says: all(says), within },
    runs: [...runs].map((one) => `${one};`).join('\n'),
  };
}
