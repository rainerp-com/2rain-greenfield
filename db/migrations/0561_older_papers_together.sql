-- BATCH-314: why an older paper cannot come in, asked of all of them together.
--
-- open_item_adopt_whys (0522) walked every use of money once for every paper: 1,250 uses for 5,000 papers
-- took 3.0 s of the 5 s that a list may take, and on a slow machine the list was refused. Now the uses
-- are added up once, and joined. The questions, their order and their words stay as they are, and so does
-- open_item_adopt_check (0506): it asks them again of the whole list before it keeps a yes, as slowly as
-- before, and of each group before that group is written.
DO $$ DECLARE said text; pair text[]; BEGIN
  said := pg_catalog.pg_get_functiondef('north_star_internal.open_item_adopt_whys(uuid,uuid,date,jsonb)'::regprocedure);
  FOREACH pair SLICE 1 IN ARRAY ARRAY[
      ['      UNION ALL SELECT u.use_id, u.target_entity, u.target_id, u.source_entity, u.source_id, u.amount FROM uses u)
', '      UNION ALL SELECT u.use_id, u.target_entity, u.target_id, u.source_entity, u.source_id, u.amount FROM uses u),
    sums AS (SELECT x.entity, x.record, sum(x.amount) AS used FROM ends x GROUP BY x.entity, x.record),
    -- Of each paper in its group: does a use lead to one that is not in the same group?
    outside AS (SELECT DISTINCT i.entity, i.record, i."group" FROM listed i JOIN ends x ON (x.entity, x.record) = (i.entity, i.record)
      LEFT JOIN listed o ON (o.entity, o.record, o."group") = (x.other_entity, x.other, i."group") WHERE o.record IS NULL)
'],
      ['CASE WHEN EXISTS (SELECT FROM ends x WHERE (x.entity, x.record) = (l.entity, l.record) AND NOT EXISTS (SELECT FROM listed o
          WHERE (o.entity, o.record, o."group") = (x.other_entity, x.other, l."group"))) THEN', 'CASE WHEN w.record IS NOT NULL THEN'],
      ['IS DISTINCT FROM (s.used, s.used) THEN', 'IS DISTINCT FROM (coalesce(s.used, 0), coalesce(s.used, 0)) THEN'],
      ['    CROSS JOIN LATERAL (SELECT coalesce(sum(x.amount), 0) AS used FROM ends x WHERE (x.entity, x.record) = (l.entity, l.record)) s) q
', '    LEFT JOIN sums s ON (s.entity, s.record) = (l.entity, l.record)
    LEFT JOIN outside w ON (w.entity, w.record) = (l.entity, l.record) AND w."group" IS NOT DISTINCT FROM l."group") q
']] LOOP
    IF length(said) - length(replace(said, pair[1], '')) IS DISTINCT FROM length(pair[1]) THEN
      RAISE EXCEPTION 'older papers: the reasons no longer ask "%"', pair[1]; END IF;
    said := replace(said, pair[1], pair[2]); END LOOP;
  EXECUTE said; END $$;
-- As its neighbors, which read all of a company at once (0522): no row is looked up by itself.
ALTER FUNCTION north_star_internal.open_item_adopt_whys(uuid, uuid, date, jsonb) SET enable_nestloop = off;
ALTER FUNCTION north_star_internal.open_item_adopt_whys(uuid, uuid, date, jsonb) SET jit = off;
