/**
 * MERGE-RECORDS-1, round 4: a migration that states a whole function again
 * silently takes away whatever a later migration had added to it. Every
 * function 0254 and 0255 replace is compared, line by line, with the last body
 * that was live before them: the lines that are gone are exactly the ones
 * named here, and each of them stands again with the merge beside it.
 */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';

const FILES = globSync('db/migrations/*.sql').sort();
const MINE = FILES.filter((f) => /\/025[45]_merged_/u.test(f));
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

/** The lines that are gone, by function: each was read, and stands again with
 * the merge's own effect or mark beside what it said. */
const GONE: Readonly<Record<string, readonly string[]>> = {
  'north_star_internal.require_record_archivable': [
    'LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN',
    "THEN RAISE EXCEPTION 'booking.classMemberActive'; END IF; END $$",
  ],
  'north_star_internal.inventory_reviewed_movements_v7': [],
  'platform.inventory_finish_document': [
    "(x.effective_at,x.recorded_at,tx,x.source_line_id,(CASE WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END) COLLATE \"C\",x.movement_id))",
    "CASE WHEN a.reviewed ? 'custody' THEN CASE WHEN x.quantity_delta<0 THEN 'transferOut' ELSE 'transferIn' END",
    "WHERE a.reviewed ? 'custody' OR (x.cost_object_entity_id IS NOT NULL AND x.cost_object_record_id IS NOT NULL);",
  ],
  'platform.inventory_document_matches': [
    "CASE WHEN a.reviewed ? 'custody' THEN CASE WHEN x.quantity_delta<0 THEN 'transferOut' ELSE 'transferIn' END",
    "AND (a.reviewed ? 'custody' OR x.cost_object_record_id IS NOT NULL)",
  ],
  'north_star_internal.inventory_document_receipt': [
    "AND d.record_type=NEW.source_entity_id AND d.record_id=NEW.source_record_id::text AND d.revision=NEW.source_revision+CASE WHEN NEW.reviewed ? 'custody' THEN 0 ELSE 1 END",
    "AND CASE WHEN NEW.reviewed ? 'custody' THEN EXISTS (SELECT FROM platform.booking_history h WHERE",
  ],
  'north_star_internal.inventory_book_history': [],
  'north_star_internal.inventory_value_costs': [
    'enrolled boolean; readable text[]; damaged boolean; facts jsonb; withheld jsonb; BEGIN',
    "m.effect NOT IN ('receive','issue','return') OR m.operation_id=ANY(readable) AS allowed,",
  ],
  'north_star_internal.stock_check_document': [],
  'north_star_internal.stock_book_document_v7': [],
  'north_star_internal.stock_movement_complete': [
    "AND ((m.effect IN ('issue','return','receive') AND m.disposition='complete'",
  ],
  'north_star_internal.stock_ship_relief': [
    "ELSE m.effect IN ('receipt','shipment','issue','return','receive') AND m.disposition='complete'",
    "AND (o.disposition='posted' OR (o.disposition='zeroValue' AND k.minor_delta=0)",
    "(CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('issue','return','receive') THEN 'documentStock' ELSE m.effect END) COLLATE \"C\",",
    "(CASE WHEN m.effect IN ('issue','return','receive') THEN m.transaction_id ELSE m.source_record_id END),m.source_line_id,m.effect COLLATE \"C\",m.movement_id)",
  ],
  'north_star_internal.stock_require_append': [
    "(CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('issue','return','receive') THEN 'documentStock' ELSE m.effect END) COLLATE \"C\",",
    "(CASE WHEN m.effect IN ('issue','return','receive') THEN m.transaction_id ELSE m.source_record_id END),m.source_line_id,m.effect COLLATE \"C\",m.movement_id)>",
    "(CASE WHEN x.effect='receipt' THEN 'goodsReceipt' WHEN x.effect IN ('issue','return','receive') THEN 'documentStock' ELSE x.effect END) COLLATE \"C\",",
    "(CASE WHEN x.effect IN ('issue','return','receive') THEN x.transaction_id ELSE x.source_record_id END),x.source_line_id,x.effect COLLATE \"C\",x.movement_id))",
    "AND (x.effect IN ('shipment','issue') OR x.reversal_of_movement_id IS NOT NULL)",
  ],
  'north_star_internal.stock_require_receipt_returnable': [
    "OR (m.effect IN ('shipment','issue') AND m.reversal_of_movement_id IS NULL",
    "(CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('issue','return') THEN 'documentStock' ELSE m.effect END) COLLATE \"C\",",
    "(CASE WHEN m.effect IN ('issue','return') THEN m.transaction_id ELSE m.source_record_id END),m.source_line_id,m.effect COLLATE \"C\",m.movement_id)>",
    "(CASE WHEN x.effect='receipt' THEN 'goodsReceipt' WHEN x.effect IN ('issue','return') THEN 'documentStock' ELSE x.effect END) COLLATE \"C\",",
    "(CASE WHEN x.effect IN ('issue','return') THEN x.transaction_id ELSE x.source_record_id END),x.source_line_id,x.effect COLLATE \"C\",x.movement_id)",
  ],
  'north_star_internal.stock_books_reconcile': [
    "FROM facts f WHERE f.effect='shipment' OR EXISTS (SELECT FROM north_star_internal.stock_sent_back(c) s WHERE s.movement_id=f.movement_id)",
  ],
};

test('what the merge states again keeps every clause of the last live body', () => {
  assert.equal(MINE.length, 2);
  const seen: Record<string, readonly string[]> = {};
  for (const file of MINE)
    for (const { replaces, name, body } of bodies(file)) {
      if (!replaces) continue;
      const live = lastBefore(name, file);
      assert.ok(live, `${name} replaces nothing`);
      const now = lines(body);
      seen[name] = lines(live.body).filter((line) => !now.includes(line));
    }
  assert.deepEqual(seen, GONE);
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
