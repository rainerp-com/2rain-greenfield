-- PAYMENT-EARNED-DATE-1. The date on a supplied line constrains the paper
-- which earned it. An unrelated paper can share its record ID. Keep the
-- original missing and future date checks, and require the same company,
-- line type and parent as the supply check in this transaction.
DO $migration$ DECLARE
  body text := pg_catalog.pg_get_functiondef(
    'north_star_internal.open_item_post(uuid,uuid,text,uuid)'::regprocedure);
  previous text := $old$) THEN
    RAISE EXCEPTION 'openItemPost.unearnedSuppliedLine'; END IF;$old$;
  owned text := $new$
      AND s.legal_entity_id=company
      AND cardinality(north_star_internal.open_item_paper_lines(
        released,item,storage,open_item_post.item_id,company,ARRAY[s.line_id]))>0$new$; BEGIN
  IF length(body) - length(replace(body,previous,'')) IS DISTINCT FROM length(previous) THEN
    RAISE EXCEPTION 'Expected one supplied line date check'; END IF;
  EXECUTE replace(body,previous,owned || previous); END $migration$;
