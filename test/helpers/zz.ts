import { booksAuthored } from './monthly-books-designs.js';
const d = booksAuthored([]) as any;
const by: any = {};
for (const o of d.operations) { const c = o.effect.capability?.targetId; if (!c) continue; (by[c] ??= []).push(o.operationId.split(':')[1] + (o.confirmation === 'humanRequired' ? '' : ' (no yes)')); }
for (const [c, l] of Object.entries(by) as any) console.log(c, l.length, l.slice(0, 6).join(', '));
