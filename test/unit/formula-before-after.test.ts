import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import ts from 'typescript';

import {
  childrenOf,
  evaluateDerivedField,
  termOperandKeys,
  type DerivedTerm,
} from '../../packages/canonical-model/src/line-totals.js';
import { termUsesFunctions } from '../../packages/canonical-model/src/derived-calculation.js';
import { placeDerivedTerm } from '../../packages/customization/src/apply/derived-value.js';
import {
  DerivedValueTermSchema,
  type DerivedValueTerm,
} from '../../packages/customization/src/derived-value.js';
import { evaluateBefore } from '../helpers/formula-evaluator-before.js';

/**
 * FORMULAS-1: every formula that stands gives the same value to the last
 * digit. Every formula written down in the repository (designs, fixtures,
 * tests) is read out of its source, a name that is only known when the program
 * runs standing for a field, and worked out by the evaluator of before and the
 * one of now over the same rows: numbers with many places, below nothing,
 * nothing, very large, empty; dates, and the same date twice.
 */
const KINDS = new Set([
  'arithmetic',
  'least',
  'greatest',
  'round',
  'conditional',
  'duration',
  'shift',
  'dayCount',
  'calendarCount',
]);
const HOLDS_ONE =
  /kind: '(?:arithmetic|least|greatest|round|conditional|duration|shift|dayCount|calendarCount)'/u;

function sources(directory: string, out: string[] = []): string[] {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) sources(path, out);
    else if (/\.tsx?$/u.test(path) && !path.endsWith('.d.ts')) out.push(path);
  }
  return out;
}

const NUMBERS = new Set(['scale']);
/** A written term; what is only known at run time is a field of that name. */
function read(
  node: ts.Expression,
  names: ReadonlyMap<string, ts.Expression>,
  key: string,
  depth = 0,
): unknown {
  const inner =
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isParenthesizedExpression(node)
      ? node.expression
      : node;
  if (inner !== node) return read(inner, names, key, depth);
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (ts.isArrayLiteralExpression(node))
    return node.elements.map((one) => read(one, names, 'term', depth + 1));
  if (ts.isIdentifier(node) && names.has(node.text) && depth < 12)
    return read(names.get(node.text)!, names, key, depth + 1);
  if (ts.isObjectLiteralExpression(node)) {
    const found: Record<string, unknown> = {};
    for (const property of node.properties) {
      if (ts.isPropertyAssignment(property)) {
        const name = property.name.getText().replaceAll(/['"]/gu, '');
        found[name] = read(property.initializer, names, name, depth + 1);
      } else if (ts.isShorthandPropertyAssignment(property))
        found[property.name.text] = read(
          names.get(property.name.text) ?? property.name,
          names,
          property.name.text,
          depth + 1,
        );
    }
    return found.kind === 'value' && typeof found.label === 'string'
      ? field(found.label)
      : found;
  }
  if (NUMBERS.has(key)) return 2;
  if (key === 'fieldId') return field(node.getText()).fieldId;
  if (key === 'relationIds') return ['demo.read:relation.link'];
  return field(node.getText());
}
const field = (name: string) => ({
  kind: 'field',
  fieldId: `demo.read:field.f${[...name].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)!) % 1_000_003, 7).toString()}`,
});

/** Field IDs as the schema wants them, whatever they were written as. */
function named(term: unknown): unknown {
  if (Array.isArray(term)) return term.map(named);
  if (typeof term !== 'object' || term === null) return term;
  const of = term as Record<string, unknown>;
  const out = Object.fromEntries(
    Object.entries(of).map(([key, value]) => [key, named(value)]),
  );
  if (of.kind === 'field' || of.kind === 'path')
    out.fieldId = field(String(of.fieldId)).fieldId;
  if (of.kind === 'path') out.relationIds = ['demo.read:relation.link'];
  if (of.kind === 'arithmetic' && of.operator === 'divide') delete out.rounding;
  return out;
}

function written(): readonly { where: string; term: DerivedValueTerm }[] {
  const found: { where: string; term: DerivedValueTerm }[] = [];
  const own = /formula-(?:before-after|evaluator-before|table|functions)/u;
  for (const path of ['test', 'apps', 'packages'].flatMap((at) =>
    sources(at),
  )) {
    const text = own.test(path) ? '' : readFileSync(path, 'utf8');
    if (!HOLDS_ONE.test(text)) continue;
    const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
    const names = new Map<string, ts.Expression>();
    const each = (node: ts.Node, visit: (one: ts.Node) => void): void => {
      visit(node);
      ts.forEachChild(node, (child) => {
        each(child, visit);
      });
    };
    each(file, (node) => {
      if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.initializer
      )
        names.set(node.name.text, node.initializer);
    });
    each(file, (node) => {
      if (!ts.isObjectLiteralExpression(node)) return;
      const kind = node.properties.find(
        (one): one is ts.PropertyAssignment =>
          ts.isPropertyAssignment(one) && one.name.getText() === 'kind',
      )?.initializer;
      if (!kind || !ts.isStringLiteralLike(kind) || !KINDS.has(kind.text))
        return;
      const parsed = DerivedValueTermSchema.safeParse(
        named(read(node, names, 'term')),
      );
      // What says something new never stood before.
      if (parsed.success && !termUsesFunctions(parsed.data))
        found.push({
          where: `${path}:${String(file.getLineAndCharacterOfPosition(node.getStart()).line + 1)}`,
          term: parsed.data,
        });
    });
  }
  return found;
}

const NUMBER_VALUES = [
  '0',
  '1',
  '-1',
  '0.005',
  '-0.125',
  '2.345',
  '7.5',
  '100',
  '365',
  '1234567.891',
  '-99999999.99',
  '0.000001',
  null,
];
const DATE_VALUES = [
  '2026-01-31',
  '2026-02-28',
  '2024-02-29',
  '2025-12-27',
  '2026-01-31',
  null,
];

test('every formula of the repository gives what it gave, to the last digit', () => {
  const terms = written();
  // Read before this test was written: well over a hundred stand.
  assert.ok(terms.length > 100, String(terms.length));
  let worked = 0;
  let given = 0;
  let turn = 1;
  const pick = <T>(from: readonly T[]): T => {
    turn = (turn * 48_271) % 2_147_483_647;
    return from[turn % from.length]!;
  };
  for (const { where, term } of terms) {
    const expression = placeDerivedTerm(term, 2)
      .expression as unknown as DerivedTerm;
    const dates = new Set<string>();
    const look = (one: DerivedTerm, date: boolean): void => {
      if (date && childrenOf(one).length === 0)
        for (const key of termOperandKeys(one)) dates.add(key);
      for (const [at, child] of childrenOf(one).entries())
        look(
          child,
          one.kind === 'duration' ||
            one.kind === 'dayCount' ||
            one.kind === 'calendarCount' ||
            (one.kind === 'shift' && at === 0),
        );
    };
    look(expression, false);
    for (let time = 0; time < 40; time += 1) {
      const values = Object.fromEntries(
        [...termOperandKeys(expression)].map((key) => [
          key,
          pick<string | null>(dates.has(key) ? DATE_VALUES : NUMBER_VALUES),
        ]),
      );
      const target = {
        expression,
        precision: 38,
        scale: 2,
        ...(expression.kind === 'shift' ? { valueType: 'date' as const } : {}),
      };
      const answer = (work: typeof evaluateDerivedField): string => {
        try {
          const outcome = work(target, values);
          // What went wrong is new; that it is empty is not.
          return outcome.kind === 'value'
            ? `${String(outcome.value)} ${String(outcome.coefficient)}`
            : outcome.kind;
        } catch (error) {
          return `throws ${String(error)}`;
        }
      };
      const before = answer(evaluateBefore);
      assert.equal(
        answer(evaluateDerivedField),
        before,
        `${where} over ${JSON.stringify(values)}`,
      );
      worked += 1;
      if (!before.startsWith('throws') && before !== 'absent') given += 1;
    }
  }
  // Most rows really give a value, so the two were compared on figures.
  assert.ok(given > worked / 3, `${String(given)} of ${String(worked)}`);
});
