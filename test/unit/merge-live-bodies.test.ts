/**
 * MERGE-RECORDS-1, round 4: a migration that states a whole function again
 * silently takes away whatever a later migration had added to it. Every
 * function 0257 and 0258 replace is compared, line by line, with the last body
 * that was live before them: the lines that are gone are exactly the ones
 * named here, and each of them stands again with the merge beside it.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';

const FILES = globSync('db/migrations/*.sql').sort();
const MINE = FILES.filter((f) => /\/025[78]_merged_/u.test(f));
const number = (file: string) => Number(/\/(\d{4})_/u.exec(file)![1]);

/** Each function a file creates or replaces, whole. */
function bodies(file: string) {
  const text = readFileSync(file, 'utf8');
  return [
    ...text.matchAll(
      /CREATE (OR REPLACE )?FUNCTION\s+(\w+\.\w+)\s*\([\s\S]*?AS (\$\w*\$)[\s\S]*?\3/gu,
    ),
  ].map((m) => ({ replaces: !!m[1], name: m[2]!, body: m[0] }));
}
/** 0250 gave two functions a new name and put a wrapper before each. */
const RENAMED: Readonly<Record<string, { was: string; before: number }>> = {
  'north_star_internal.inventory_reviewed_movements_v7': {
    was: 'north_star_internal.inventory_reviewed_movements',
    before: 250,
  },
  'north_star_internal.stock_book_document_v7': {
    was: 'north_star_internal.stock_book_document',
    before: 250,
  },
};
function lastBefore(name: string, file: string) {
  const { was, before } = RENAMED[name] ?? { was: name, before: number(file) };
  return FILES.filter((f) => number(f) < before)
    .flatMap((f) => bodies(f).map((one) => ({ ...one, file: f })))
    .filter((one) => one.name === was)
    .at(-1);
}
const lines = (body: string) =>
  body
    .split('\n')
    .slice(1)
    .map((line) => line.replace(/\s+/gu, ' ').trim())
    .filter(Boolean);

/** The lines that changed, by function, each beside the one that stands for it
 * now: what it said, and the merge's own effect or mark. Anything else gone is
 * a clause that was lost. */
const CHANGED: Readonly<
  Record<string, readonly (readonly [string, string])[]>
> = {
  'north_star_internal.require_record_archivable': [
    [
      'LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN',
      'LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$',
    ],
    [
      "THEN RAISE EXCEPTION 'booking.classMemberActive'; END IF; END $$",
      "THEN RAISE EXCEPTION 'booking.classMemberActive'; END IF;",
    ],
  ],
  'north_star_internal.inventory_reviewed_movements_v7': [],
  'platform.inventory_finish_document': [
    [
      "(x.effective_at,x.recorded_at,tx,x.source_line_id,(CASE WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END) COLLATE \"C\",x.movement_id))",
      "(x.effective_at,x.recorded_at,tx,x.source_line_id,(CASE WHEN a.reviewed ? 'merge' THEN 'mergeIn' WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END) COLLATE \"C\",x.movement_id))",
    ],
    [
      "CASE WHEN a.reviewed ? 'custody' THEN CASE WHEN x.quantity_delta<0 THEN 'transferOut' ELSE 'transferIn' END",
      "WHEN a.reviewed ? 'custody' THEN CASE WHEN x.quantity_delta<0 THEN 'transferOut' ELSE 'transferIn' END",
    ],
    [
      "WHERE a.reviewed ? 'custody' OR (x.cost_object_entity_id IS NOT NULL AND x.cost_object_record_id IS NOT NULL);",
      "WHERE a.reviewed ?| ARRAY['custody','merge'] OR (x.cost_object_entity_id IS NOT NULL AND x.cost_object_record_id IS NOT NULL);",
    ],
  ],
  'platform.inventory_document_matches': [
    [
      "CASE WHEN a.reviewed ? 'custody' THEN CASE WHEN x.quantity_delta<0 THEN 'transferOut' ELSE 'transferIn' END",
      "WHEN a.reviewed ? 'custody' THEN CASE WHEN x.quantity_delta<0 THEN 'transferOut' ELSE 'transferIn' END",
    ],
    [
      "AND (a.reviewed ? 'custody' OR x.cost_object_record_id IS NOT NULL)",
      "AND (a.reviewed ?| ARRAY['custody','merge'] OR x.cost_object_record_id IS NOT NULL)",
    ],
  ],
  'north_star_internal.inventory_document_receipt': [
    [
      "AND d.record_type=NEW.source_entity_id AND d.record_id=NEW.source_record_id::text AND d.revision=NEW.source_revision+CASE WHEN NEW.reviewed ? 'custody' THEN 0 ELSE 1 END",
      "AND d.record_type=NEW.source_entity_id AND d.record_id=NEW.source_record_id::text AND d.revision=NEW.source_revision+CASE WHEN NEW.reviewed ?| ARRAY['custody','merge'] THEN 0 ELSE 1 END",
    ],
    [
      "AND CASE WHEN NEW.reviewed ? 'custody' THEN EXISTS (SELECT FROM platform.booking_history h WHERE",
      "WHEN NEW.reviewed ? 'custody' THEN EXISTS (SELECT FROM platform.booking_history h WHERE",
    ],
  ],
  'north_star_internal.inventory_book_history': [],
  'north_star_internal.inventory_value_costs': [
    [
      'enrolled boolean; readable text[]; damaged boolean; facts jsonb; withheld jsonb; BEGIN',
      'enrolled boolean; every_action boolean; readable text[]; damaged boolean; facts jsonb; withheld jsonb; BEGIN',
    ],
    [
      "m.effect NOT IN ('receive','issue','return') OR m.operation_id=ANY(readable) AS allowed,",
      "ELSE m.effect NOT IN ('receive','issue','return') OR m.operation_id=ANY(readable) END AS allowed,",
    ],
  ],
  'north_star_internal.stock_check_document': [],
  'north_star_internal.stock_book_document_v7': [],
  'north_star_internal.stock_movement_complete': [
    [
      "AND ((m.effect IN ('issue','return','receive') AND m.disposition='complete'",
      "OR (m.effect IN ('issue','return','receive') AND m.disposition='complete'",
    ],
  ],
  'north_star_internal.stock_ship_relief': [
    [
      "ELSE m.effect IN ('receipt','shipment','issue','return','receive') AND m.disposition='complete'",
      "ELSE m.effect IN ('receipt','shipment','issue','return','receive','mergeOut','mergeIn') AND m.disposition='complete'",
    ],
    [
      "AND (o.disposition='posted' OR (o.disposition='zeroValue' AND k.minor_delta=0)",
      "AND (o.disposition='posted' OR (o.disposition='zeroValue' AND (k.minor_delta=0 OR m.effect IN ('mergeOut','mergeIn')))",
    ],
    [
      "(CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('issue','return','receive') THEN 'documentStock' ELSE m.effect END) COLLATE \"C\",",
      "(CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN 'documentStock' ELSE m.effect END) COLLATE \"C\",",
    ],
    [
      "(CASE WHEN m.effect IN ('issue','return','receive') THEN m.transaction_id ELSE m.source_record_id END),m.source_line_id,m.effect COLLATE \"C\",m.movement_id)",
      "(CASE WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN m.transaction_id ELSE m.source_record_id END),m.source_line_id,m.effect COLLATE \"C\",m.movement_id)",
    ],
  ],
  'north_star_internal.stock_require_append': [
    [
      "(CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('issue','return','receive') THEN 'documentStock' ELSE m.effect END) COLLATE \"C\",",
      "(CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN 'documentStock' ELSE m.effect END) COLLATE \"C\",",
    ],
    [
      "(CASE WHEN m.effect IN ('issue','return','receive') THEN m.transaction_id ELSE m.source_record_id END),m.source_line_id,m.effect COLLATE \"C\",m.movement_id)>",
      "(CASE WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN m.transaction_id ELSE m.source_record_id END),m.source_line_id,m.effect COLLATE \"C\",m.movement_id)>",
    ],
    [
      "(CASE WHEN x.effect='receipt' THEN 'goodsReceipt' WHEN x.effect IN ('issue','return','receive') THEN 'documentStock' ELSE x.effect END) COLLATE \"C\",",
      "(CASE WHEN x.effect='receipt' THEN 'goodsReceipt' WHEN x.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN 'documentStock' ELSE x.effect END) COLLATE \"C\",",
    ],
    [
      "(CASE WHEN x.effect IN ('issue','return','receive') THEN x.transaction_id ELSE x.source_record_id END),x.source_line_id,x.effect COLLATE \"C\",x.movement_id))",
      "(CASE WHEN x.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN x.transaction_id ELSE x.source_record_id END),x.source_line_id,x.effect COLLATE \"C\",x.movement_id))",
    ],
    [
      "AND (x.effect IN ('shipment','issue') OR x.reversal_of_movement_id IS NOT NULL)",
      "AND (x.effect IN ('shipment','issue','mergeOut') OR x.reversal_of_movement_id IS NOT NULL)",
    ],
  ],
  'north_star_internal.stock_require_receipt_returnable': [
    [
      "OR (m.effect IN ('shipment','issue') AND m.reversal_of_movement_id IS NULL",
      "OR (m.effect IN ('shipment','issue','mergeOut') AND m.reversal_of_movement_id IS NULL",
    ],
    [
      "(CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('issue','return') THEN 'documentStock' ELSE m.effect END) COLLATE \"C\",",
      "(CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('issue','return','mergeOut','mergeIn') THEN 'documentStock' ELSE m.effect END) COLLATE \"C\",",
    ],
    [
      "(CASE WHEN m.effect IN ('issue','return') THEN m.transaction_id ELSE m.source_record_id END),m.source_line_id,m.effect COLLATE \"C\",m.movement_id)>",
      "(CASE WHEN m.effect IN ('issue','return','mergeOut','mergeIn') THEN m.transaction_id ELSE m.source_record_id END),m.source_line_id,m.effect COLLATE \"C\",m.movement_id)>",
    ],
    [
      "(CASE WHEN x.effect='receipt' THEN 'goodsReceipt' WHEN x.effect IN ('issue','return') THEN 'documentStock' ELSE x.effect END) COLLATE \"C\",",
      "(CASE WHEN x.effect='receipt' THEN 'goodsReceipt' WHEN x.effect IN ('issue','return','mergeOut','mergeIn') THEN 'documentStock' ELSE x.effect END) COLLATE \"C\",",
    ],
    [
      "(CASE WHEN x.effect IN ('issue','return') THEN x.transaction_id ELSE x.source_record_id END),x.source_line_id,x.effect COLLATE \"C\",x.movement_id)",
      "(CASE WHEN x.effect IN ('issue','return','mergeOut','mergeIn') THEN x.transaction_id ELSE x.source_record_id END),x.source_line_id,x.effect COLLATE \"C\",x.movement_id)",
    ],
  ],
  'north_star_internal.stock_books_reconcile': [
    [
      "FROM facts f WHERE f.effect='shipment' OR EXISTS (SELECT FROM north_star_internal.stock_sent_back(c) s WHERE s.movement_id=f.movement_id)",
      "FROM facts f WHERE f.effect IN ('shipment','mergeOut','mergeIn') OR EXISTS (SELECT FROM north_star_internal.stock_sent_back(c) s WHERE s.movement_id=f.movement_id)",
    ],
  ],
};

test('what the merge states again keeps every clause of the last live body', () => {
  assert.equal(MINE.length, 2);
  const seen: Record<string, (readonly [string, string | null])[]> = {};
  for (const file of MINE)
    for (const { replaces, name, body } of bodies(file)) {
      if (!replaces) continue;
      const live = lastBefore(name, file);
      assert.ok(live, `${name} replaces nothing`);
      const now = lines(body);
      const known = new Map(CHANGED[name]);
      seen[name] = lines(live.body)
        .filter((line) => !now.includes(line))
        .map((line) => {
          const stands = known.get(line);
          return [line, stands && now.includes(stands) ? stands : null];
        });
    }
  assert.deepEqual(seen, CHANGED);
});

test('booked stock is still kept back where every movement passes', () => {
  const [stock] = MINE.slice(-1).map((f) => readFileSync(f, 'utf8'));
  assert.match(
    stock!,
    /PERFORM north_star_internal\.booking_stock_keep\(to_jsonb\(NEW\),coalesce\(pg_partition_root\(TG_RELID\),TG_RELID\)\);/u,
  );
});

test('the kinds of movement the last rule allows are 0250’s and the merge’s', () => {
  const rule = (file: string) =>
    /ADD CHECK \(\(effect='issue'[\s\S]*?;/u
      .exec(readFileSync(file, 'utf8'))![0]
      .replace(/\s+/gu, ' ');
  const before = rule(
    FILES.find((f) => f.endsWith('0250_document_send_back.sql'))!,
  );
  const after = rule(MINE.at(-1)!);
  assert.equal(
    after.replace(
      / OR \(effect IN \('mergeOut','mergeIn'\)[\s\S]*?quantity_delta<>0\)(?= OR \(effect IN \('adjustment')/u,
      '',
    ),
    before,
  );
});

/** BOOKING-EDGES-1 states two functions again: the merge's guard, which also
 * asks what a record has, and the customer's answer, which also tells it. */
const LATER: Readonly<Record<string, readonly (readonly [string, string])[]>> =
  {
    'platform.contact_decide': [],
    'north_star_internal.require_record_archivable': [
      [
        ") SELECT jsonb_agg(jsonb_build_object('r',h.r,'why',(ARRAY['out','booked','clock','link','time','credit'])[h.rank]))",
        ") SELECT jsonb_agg(jsonb_build_object('r',h.r,'why',(ARRAY['out','booked','clock','link','time','credit','held'])[h.rank]))",
      ],
      [
        "THEN RAISE EXCEPTION 'merge.fixedAsset'; END IF; END $$",
        "THEN RAISE EXCEPTION 'merge.fixedAsset'; END IF;",
      ],
    ],
  };
test('what record holds state again keeps every clause of the merge and of the customer’s answer', () => {
  const file = FILES.find((f) => f.endsWith('_record_holds.sql'))!;
  const seen = Object.fromEntries(
    bodies(file)
      .filter((one) => one.replaces)
      .map(({ name, body }) => {
        const now = lines(body);
        return [
          name,
          lines(lastBefore(name, file)!.body)
            .filter((line) => !now.includes(line))
            .map((line) => [
              line,
              LATER[name]?.find(
                ([was, stands]) => was === line && now.includes(stands),
              )?.[1] ?? null,
            ]),
        ];
      }),
  );
  assert.deepEqual(seen, LATER);
});
