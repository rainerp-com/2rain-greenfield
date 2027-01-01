// READ-ADOPT-2: the list, its button, the answers and the yes as a browser sends them.
import test from 'node:test';
import { ledgerOf, withHarbour } from '../helpers/read-adopt-2-world.js';
import { INVOICE, PAYMENT } from '../helpers/older-papers-world.js';

test('through the pages', { timeout: 600_000 }, async (t) => {
  await withHarbour('read-adopt-page', async (w) => {
    const l = ledgerOf(t); const ash = await w.supplier('Ash'); const shop = await w.company('PAGE'); const q1 = [INVOICE, await w.paper(shop, INVOICE, ash, '70.5')] as const; const q2 = [PAYMENT, await w.paper(shop, PAYMENT, ash, '20')] as const;
    await w.use(q2, [q1[1], '20']); await w.copies([q1, q2], 99); await w.begin(shop);
    const undo = (x: string) => x.replaceAll('&amp;', '&').replaceAll('&quot;', '"').replaceAll('&#39;', "'");
    /** The form that says these words or has this mark, with what its controls hold. */
    const form = (html: string, mark: RegExp) => { const one = [...html.matchAll(/<form[\s\S]*?<\/form>/gu)].map(([x]) => x).find((x) => mark.test(x)); if (!one) return null;
      const action = / action="([^"]*)"/u.exec(one)?.[1]; const method = / method="([^"]*)"/iu.exec(one)?.[1] ?? 'get'; const fields: Record<string, string> = {};
      for (const [tag] of one.matchAll(/<input [^>]*>/gu)) { const name = / name="([^"]*)"/u.exec(tag)?.[1]; if (name && !(/type="(?:checkbox|radio)"/u.test(tag) && !/ checked/u.test(tag))) fields[undo(name)] = undo(/ value="([^"]*)"/u.exec(tag)?.[1] ?? ''); }
      for (const [, name] of one.matchAll(/<select [^>]*name="([^"]*)"/gu)) fields[undo(name!)] ??= ''; for (const [tag] of one.matchAll(/<button [^>]*>/gu)) { const name = / name="([^"]*)"/u.exec(tag)?.[1]; if (name) fields[undo(name)] = undo(/ value="([^"]*)"/u.exec(tag)?.[1] ?? ''); }
      return { action: action === undefined ? null : undo(action), method, fields, asks: [...one.matchAll(/ name="([^"]*)"[^>]* value="(yes|no)"/gu)].map((m) => [undo(m[1]!), m[2]]), options: [...one.matchAll(/<option value="([^"]*)"/gu)].map((m) => m[1]), html: one }; };
    const first = await w.address(shop); let page = await w.visit(first); const at = page.html.indexOf('Bring them into the books'); l.told('around the button', page.html.slice(Math.max(0, at - 700), at + 60));
    const link = [...page.html.matchAll(/<a [^>]*href="([^"]*)"[^>]*>(?:(?!<\/a>)[\s\S])*Bring them into the books/gu)].at(-1)?.[1]; let here = first;
    const button = form(page.html, /Bring them into the books/u); if (link) { here = new URL(undo(link), first).toString(); page = await w.visit(here); } else if (button) { const to = new URL(button.action ?? first, first); if (button.method.toLowerCase() === 'get') { for (const [k, v] of Object.entries(button.fields)) to.searchParams.set(k, v); here = to.toString(); page = await w.visit(here); } else { here = to.toString(); page = await w.visit(here, button.fields); } }
    let presses = 0; const said: string[] = [];
    for (let n = 0; n < 12; n += 1) { const go = form(page.html, /data-step-go-on/u) ?? form(page.html, /Was sales tax|confirm|digest|requestKey|Bring them into the books/u); said.push(`${String(n)}: ${String(page.status)} ${page.text.slice(0, 420)}`); if (!go) break;
      const fields = { ...go.fields }; for (const [name, value] of go.asks) if (value === 'no') fields[name!] = 'no'; const select = /<select [^>]*name="([^"]*)"/u.exec(go.html)?.[1]; if (select) fields[undo(select)] = go.options.find((x) => /no$/u.test(x!)) ?? ''; 
      if (n < 3) l.told(`form ${String(n)}`, { action: go.action, method: go.method, fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.slice(0, 60)])) }); const to = new URL(go.action || here, first).toString(); page = await w.visit(to, fields); presses += 1; if ((await w.list(shop)).rows.length === 0 && !/data-step-go-on/u.test(page.html)) { said.push(`last: ${page.text.slice(0, 700)}`); break; } }
    l.told('presses', presses); for (const one of said) l.told('read', one); l.same(await w.all(shop, 'receivable'), { papers: 505_000, account: 505_000 }, 'through the pages: a hundred times 70.50 less 20.00'); l.done();
  });
});
