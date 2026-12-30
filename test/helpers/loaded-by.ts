import { readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';

import ts from 'typescript';

/** All that a file loads when it runs, its own files first: every import and
 * `import()` followed from file to file, but for those of types alone. */
export function loadedBy(entry: string): string[] {
  const files = new Set<string>();
  const others = new Set<string>();
  const walk = (file: string) => {
    if (files.has(file)) return;
    files.add(file);
    const load = (from: ts.Node | undefined) => {
      // An address that is worked out is on no list.
      const name =
        from && ts.isStringLiteralLike(from) ? from.text : `? in ${file}`;
      if (name.startsWith('.'))
        walk(resolve(dirname(file), name.replace(/\.js$/u, '.ts')));
      else others.add(name);
    };
    const visit = (node: ts.Node): void => {
      if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly)
        load(node.moduleSpecifier);
      if (
        ts.isExportDeclaration(node) &&
        !node.isTypeOnly &&
        node.moduleSpecifier
      )
        load(node.moduleSpecifier);
      if (
        ts.isCallExpression(node) &&
        (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
          (ts.isIdentifier(node.expression) &&
            node.expression.text === 'require'))
      )
        load(node.arguments[0]);
      ts.forEachChild(node, visit);
    };
    visit(
      ts.createSourceFile(
        file,
        readFileSync(file, 'utf8'),
        ts.ScriptTarget.Latest,
      ),
    );
  };
  walk(resolve(entry));
  return [
    ...[...files].map((file) => relative('.', file).replaceAll('\\', '/')),
    ...others,
  ].sort();
}
