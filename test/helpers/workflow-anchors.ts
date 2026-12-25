/**
 * A workflow file with its YAML anchors written out (CHECKOUT-RETRY-1): every
 * `*name` is replaced by the block `&name` marks, as GitHub reads it. Tests
 * that pin workflow text read this, so no step hides behind an alias. Only the
 * two shapes the workflows use are known; anything else throws.
 */
export function expandWorkflowAnchors(workflow: string): string {
  const lines = workflow.split('\n');
  const blocks = new Map<string, readonly string[]>();
  const indent = (line: string) => line.length - line.trimStart().length;
  const out: string[] = [];
  const define = (name: string, block: readonly string[]) => {
    if (blocks.has(name)) throw new Error(`anchor ${name} twice`);
    blocks.set(name, block);
  };
  const read = (name: string) => {
    const block = blocks.get(name);
    if (!block) throw new Error(`alias ${name} before its anchor`);
    return block;
  };
  /** The lines from `at` that are blank or deeper than `depth`. */
  const under = (at: number, depth: number) => {
    let end = at;
    while (end < lines.length && (!lines[end] || indent(lines[end]!) > depth))
      end += 1;
    while (end > at && !lines[end - 1]) end -= 1;
    return lines.slice(at, end);
  };
  // `with: &name` and `run: &name |` first, then whole steps.
  const values: string[] = [];
  for (const [at, line] of lines.entries()) {
    const anchor = /^( +(?:with|run):) &([a-z-]+)( \|)?$/u.exec(line);
    const alias = /^( +(?:with|run):) \*([a-z-]+)$/u.exec(line);
    if (anchor) {
      const head = `${anchor[1]}${anchor[3] ?? ''}`;
      define(anchor[2]!, [head, ...under(at + 1, indent(line))]);
      values.push(head);
    } else if (alias) {
      const block = read(alias[2]!);
      if (!block[0]!.startsWith(alias[1]!))
        throw new Error(`alias ${alias[2]} stands at another key or depth`);
      values.push(...block);
    } else values.push(line);
  }
  lines.splice(0, lines.length, ...values);
  for (let at = 0; at < lines.length; at += 1) {
    const line = lines[at]!;
    const anchor = /^ {6}- &([a-z-]+)$/u.exec(line);
    const alias = /^ {6}- \*([a-z-]+)$/u.exec(line);
    if (anchor) {
      const [first, ...rest] = under(at + 1, 6);
      if (!first) throw new Error(`anchor ${anchor[1]} marks nothing`);
      // A comment after the step belongs to the next one.
      while (/^ {6}#/u.test(rest.at(-1) ?? '')) rest.pop();
      define(anchor[1]!, [`      - ${first.trimStart()}`, ...rest]);
      out.push(`      - ${first.trimStart()}`);
      at += 1;
    } else if (alias) out.push(...read(alias[1]!));
    else out.push(line);
  }
  const left = out.find((line) => /^\s*(?:- |[\w-]+: )[&*][a-z]/u.test(line));
  if (left) throw new Error(`unknown anchor shape: ${left.trim()}`);
  return out.join('\n');
}
