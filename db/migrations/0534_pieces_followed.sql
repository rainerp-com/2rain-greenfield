-- PARTS-2 (docs/execution/packets/PARTS-2-JOIN-1.md, all three found by the reader of FOLLOWED): three places that
-- still went by the number of a piece when its company had begun, or ended, to follow the item since (0512, 0515).
-- 1. own_equipment_plan: a piece that became own equipment comes back into stock under the number it left with, so
--    it could not come back at all. Across such a day it takes the number that its own record has now, or none, as a
--    booked piece does; on every other day what it was.
-- 2. booking_kind_unstocked and 3. stock_units_gone: a unit whose number lies nowhere is not in stock. After an end no
--    piece has a number, so every one of them was "gone" and nobody could book it. Where the company says that it only
--    counts the item, the pieces are counted. Where nobody ever said so, each answer is what it was.
DO $$ DECLARE one record; said text; BEGIN
  FOR one IN SELECT * FROM (VALUES
    ('north_star_internal.own_equipment_plan(uuid,text,text,jsonb,timestamptz)','''number'',was.own_number,',
     '''number'',CASE WHEN EXISTS (SELECT FROM north_star_internal.item_followed(c,ARRAY[goes_as],''infinity'') f
        WHERE isfinite(f.since) AND f.since>=was.effective_at) THEN CASE WHEN u.followed THEN nullif(btrim(u.own),'''') END ELSE was.own_number END,'),
    ('north_star_internal.booking_kind_unstocked(uuid,uuid,uuid[],uuid[],uuid[],uuid,uuid,numeric,jsonb)','AND %9$s) AS numbered',
     'AND %9$s) AND NOT EXISTS (SELECT FROM north_star_internal.item_followed(a.c,ARRAY[a.i::uuid],''''infinity'''') f WHERE f.answer=''''none'''') AS numbered'),
    ('north_star_internal.stock_units_gone(uuid,uuid,uuid,text,uuid[])','AND k.number<>'''''''' AND NOT',
     'AND k.number<>'''''''' AND NOT EXISTS (SELECT FROM north_star_internal.item_followed(u.legal_entity_id,ARRAY[u.%2$I::uuid],''''infinity'''') f WHERE f.answer=''''none'''') AND NOT')
  ) v(routine,was,becomes) LOOP
    said:=pg_get_functiondef(one.routine::regprocedure);
    IF length(said)-length(replace(said,one.was,''))<>length(one.was) THEN RAISE EXCEPTION 'followed: % no longer says this here',one.routine; END IF;
    EXECUTE replace(said,one.was,one.becomes); END LOOP; END $$;
