-- PARTS-2, TRIAL, NOT TO SHIP (docs/execution/packets/PARTS-2-design.md). One table: whether a company has a part, or
-- follows one thing by it, and from which day. Rows are only added; the newest counts. No row is not there.
CREATE TABLE platform.part_rows (
  change_no bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  part text NOT NULL CHECK (char_length(part) BETWEEN 5 AND 180), thing_id uuid,
  state text NOT NULL CHECK (state IN ('chosen','begun','ending')),
  from_day date NOT NULL,
  -- What a part of one thing answers: 'stock.followed' is 'batch'. The engine asks the question, never the part.
  question text, answer text, CHECK ((question IS NULL)=(answer IS NULL)),
  principal_id uuid NOT NULL, changed_at timestamptz NOT NULL,
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE INDEX part_rows_newest ON platform.part_rows(tenant_id,environment_id,company_id,part,thing_id,change_no DESC);
CREATE INDEX part_rows_thing ON platform.part_rows(tenant_id,environment_id,company_id,question,thing_id,change_no DESC) WHERE question IS NOT NULL;
ALTER TABLE platform.part_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.part_rows FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.part_rows FROM PUBLIC,north_star_runtime;
CREATE TRIGGER row_kept BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.part_rows
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.stock_part_row_kept();

-- Every fresh write shares the row of the live version to its end (0111). Whoever changes a part takes that row alone,
-- as a go-live does: there is no second lock. He takes nothing after it, so nobody waits in a circle.
CREATE FUNCTION platform.part_alone() RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE before text:=current_setting('lock_timeout'); BEGIN
  IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'part.requiresReadCommitted'; END IF;
  PERFORM set_config('lock_timeout','2000ms',true); BEGIN
    PERFORM FROM platform.active_release_pointers p
      WHERE (p.tenant_id,p.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id()) FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'part.notLive'; END IF;
  EXCEPTION WHEN lock_not_available THEN RAISE EXCEPTION 'part.busy'; END;
  PERFORM set_config('lock_timeout',before,true); END $$;

-- The one question. `seen` is the number of the newest change of these companies: a press that was read before compares it.
CREATE FUNCTION platform.part_state(companies uuid[],parts text[],thing uuid)
RETURNS TABLE(company uuid,part text,state text,seen bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT c.id,p.id,CASE n.state WHEN 'begun' THEN 'there' WHEN 'ending' THEN 'ending' ELSE 'away' END,coalesce(n.change_no,0)
    FROM unnest(companies) c(id) CROSS JOIN unnest(parts) p(id) LEFT JOIN LATERAL (
      SELECT r.state,r.change_no FROM platform.part_rows r WHERE (r.tenant_id,r.environment_id,r.company_id,r.part)=
          (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c.id,p.id)
        AND r.thing_id IS NOT DISTINCT FROM thing ORDER BY r.change_no DESC LIMIT 1) n ON true
$$;

-- What a company answers of its things on a day: the newest row that had begun by then.
CREATE FUNCTION north_star_internal.thing_answers(c uuid,asked text,things uuid[],on_day date)
RETURNS TABLE(thing uuid,answer text,from_day date,first_day date,since timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT i.id,n.answer,n.from_day,f.from_day,n.changed_at FROM unnest(things) i(id)
    JOIN LATERAL (SELECT r.from_day FROM platform.part_rows r WHERE (r.tenant_id,r.environment_id,r.company_id,r.question,r.thing_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,asked,i.id) AND r.state='begun' ORDER BY r.change_no DESC LIMIT 1) f ON true
    LEFT JOIN LATERAL (SELECT r.answer,r.from_day,r.changed_at FROM platform.part_rows r WHERE (r.tenant_id,r.environment_id,r.company_id,r.question,r.thing_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,asked,i.id) AND r.state<>'chosen' AND r.from_day<=on_day
      ORDER BY r.change_no DESC LIMIT 1) n ON true
$$;

-- The one writer. No new right: the owner seat, as 0244 and 0306 ask it. The caller took the row of the live version alone.
CREATE FUNCTION platform.part_row_add(c uuid,named text,thing uuid,becomes text,day date,asked text,answers text,after timestamptz)
RETURNS bigint LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE n bigint; stands text; BEGIN
  IF NOT platform.stock_tracking_owner() THEN RAISE EXCEPTION 'part.denied' USING ERRCODE='42501'; END IF;
  IF NOT north_star_internal.tax_company_live(c,false) THEN RAISE EXCEPTION 'part.companyUnknown'; END IF;
  SELECT s.state INTO stands FROM platform.part_state(ARRAY[c],ARRAY[named],thing) s;
  IF becomes='ending' AND stands<>'there' THEN RAISE EXCEPTION 'part.notThere'; END IF;
  IF becomes='begun' AND stands='there' THEN RAISE EXCEPTION 'part.thereAlready'; END IF;
  IF asked IS NOT NULL AND becomes='begun' AND EXISTS (SELECT FROM (SELECT DISTINCT ON (r.part) r.* FROM platform.part_rows r
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.question,r.thing_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,asked,thing)
      ORDER BY r.part,r.change_no DESC) x WHERE x.state='begun' AND x.part<>named) THEN RAISE EXCEPTION 'part.oneAnswer'; END IF;
  INSERT INTO platform.part_rows(tenant_id,environment_id,company_id,part,thing_id,state,from_day,question,answer,principal_id,changed_at)
    VALUES(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,named,thing,becomes,day,asked,answers,
      nullif(current_setting('north_star.principal_id',true),'')::uuid,greatest(clock_timestamp(),after)) RETURNING change_no INTO n;
  RETURN n; END $$;

REVOKE ALL ON FUNCTION platform.part_alone(),platform.part_state(uuid[],text[],uuid),north_star_internal.thing_answers(uuid,text,uuid[],date),
  platform.part_row_add(uuid,text,uuid,text,date,text,text,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.part_alone(),platform.part_state(uuid[],text[],uuid),
  platform.part_row_add(uuid,text,uuid,text,date,text,text,timestamptz) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.thing_answers(uuid,text,uuid[],date) TO north_star_module_runtime,north_star_runtime;
