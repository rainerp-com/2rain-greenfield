import type { ProofWorld } from './proof-world.js';
import {
  BANDS,
  JOBS,
  MATERIALS,
  OWN_PRICE,
  PARTS,
} from './starting-values-fixture.js';

type Json = Record<string, unknown>;
const cents = (value: unknown) =>
  value === null || value === undefined ? null : Number(value).toFixed(2);

/** An amount as a form sends it: 80.00 is written 80. */
export const typed = (values: Json): Json =>
  Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      key,
      typeof value === 'string' && /^\d+\.\d+$/u.test(value)
        ? String(Number(value))
        : value,
    ]),
  );

/** What the tests of starting values press and read, on one world. */
export function startingWorld(w: ProofWorld) {
  let lines = 0;
  const customer = async (name: string, price?: string) => {
    const id = await w.party(name);
    if (price !== undefined) await priceOf(id, price);
    return id;
  };
  const priceOf = async (id: string, price: string | null) =>
    w.press('party_update', {
      ...(await w.onRecord('party', id)),
      patch: typed({ [OWN_PRICE]: price }),
    });
  const job = (values: Json = {}, of?: string) =>
    w.create(
      JOBS,
      { name: 'Job', ...typed(values) },
      of ? { customer: of } : {},
    );
  const part = (parent: string, material?: string, values: Json = {}) => {
    lines += 1;
    return w.create(
      PARTS,
      {
        line_number: String(lines),
        task: 'Fit',
        quantity: '1',
        ...typed(values),
      },
      { parent, ...(material ? { material } : {}) },
    );
  };
  const material = (cost: string | null, list?: string) =>
    w.create(
      MATERIALS,
      typed({
        name: 'Bearing',
        ...(cost === null ? {} : { cost }),
        ...(list === undefined ? {} : { list_price: list }),
      }),
    );
  const band = (percent: string, upTo?: string) =>
    w.create(
      BANDS,
      typed({
        name: 'Band',
        percent,
        ...(upTo === undefined ? {} : { cost_up_to: upTo }),
      }),
    );
  const edit = (type: string, id: string, values: Json) =>
    w.edit(type, id, typed(values));
  /** The amount, what was looked up, and where it came from. */
  const shown = async (type: string, id: string, label: string) => {
    const { values } = await w.world.read(type, id);
    const at = (suffix: string) =>
      values[`northstar.app:field.${type}_${label}${suffix}`];
    return [
      cents(at('')),
      cents(at('_looked_up')),
      (at('_comes_from') ?? null) as string | null,
    ] as const;
  };
  const hourly = (id: string) => shown(JOBS, id, 'hourly_price');
  const selling = (id: string) => shown(PARTS, id, 'selling_price');
  return {
    edit,
    customer,
    priceOf,
    job,
    part,
    material,
    band,
    shown,
    hourly,
    selling,
  };
}
