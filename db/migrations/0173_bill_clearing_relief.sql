-- Pure relief for one receipt movement. The caller supplies the remaining
-- entitlement and all the matching lines of ONE bill, never a rounded unit cost.
-- The same order and integer division as matchClearingVariance and BC-0.
-- This grants no right to post, reserve or consume an entitlement.
CREATE FUNCTION north_star_internal.bill_clearing_relief(
  open_quantity numeric, open_minor bigint, bill_lines jsonb)
RETURNS TABLE(bill_line_id uuid, clearing_minor bigint, remaining_quantity numeric, remaining_minor bigint)
LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  line record;
  taken numeric;
  previous_id uuid;
BEGIN
  IF open_quantity IS NULL OR open_quantity < 0 OR open_quantity >= 1e20
     OR open_quantity <> trunc(open_quantity,18) OR open_minor IS NULL OR open_minor < 0
     OR (open_quantity = 0 AND open_minor <> 0) THEN
    RAISE EXCEPTION 'billClaim.entitlementInconsistent';
  END IF;
  IF jsonb_typeof(bill_lines) IS DISTINCT FROM 'array' OR bill_lines = '[]'::jsonb THEN
    RAISE EXCEPTION 'billClaim.linesRequired';
  END IF;
  remaining_quantity := open_quantity;
  remaining_minor := open_minor;
  FOR line IN SELECT l.id,l.quantity
              FROM jsonb_to_recordset(bill_lines) AS l(id uuid, quantity text)
              ORDER BY l.id ASC LOOP
    IF line.id IS NULL OR line.id = previous_id THEN
      RAISE EXCEPTION 'billClaim.lineInvalid';
    END IF;
    previous_id := line.id;
    IF line.quantity IS NULL OR line.quantity !~ '^(0|[1-9][0-9]{0,19})([.][0-9]{1,18})?$' THEN
      RAISE EXCEPTION 'billClaim.quantityInvalid';
    END IF;
    taken := line.quantity::numeric;
    IF taken <= 0 THEN RAISE EXCEPTION 'billClaim.quantityInvalid'; END IF;
    IF remaining_quantity = 0 THEN RAISE EXCEPTION 'billClaim.entitlementExhausted'; END IF;
    IF taken > remaining_quantity THEN RAISE EXCEPTION 'billClaim.quantityExceedsRemaining'; END IF;
    bill_line_id := line.id;
    -- floor((2 * Rm * q + Rq) / (2 * Rq)). Cast before doubling to
    -- accommodate a full bigint. Do not round a numeric quotient twice.
    clearing_minor := div(2::numeric * remaining_minor * taken + remaining_quantity,
                          2 * remaining_quantity)::bigint;
    remaining_quantity := remaining_quantity - taken;
    remaining_minor := remaining_minor - clearing_minor;
    RETURN NEXT;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION north_star_internal.bill_clearing_relief(numeric,bigint,jsonb)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;
