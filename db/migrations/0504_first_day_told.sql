-- BOOKS-WORDS-1: has this company a first day of its books, and may this person set up the books? A company
-- without books reads nothing about books, so whoever words a page, a review or a refusal has to know it, also
-- for a person who may not read the books. One answer of three yes or no: no day, no account and no amount. It
-- answers a person of that company, about that company, and nobody else. It lets nobody do anything.
CREATE FUNCTION platform.books_first_day(company uuid) RETURNS TABLE (begun boolean, sets_up boolean, reads boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id,c.environment_id,c.company_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),$1) AND c.books_start IS NOT NULL),
      coalesce(north_star_internal.ledger_may($1,'northstar.ledger:permission.books_configure','northstar.ledger:capability.books'),false),
      coalesce(north_star_internal.ledger_may_read($1),false)
    WHERE EXISTS (SELECT FROM platform.current_policy_memberships m WHERE (m.tenant_id,m.environment_id,m.principal_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),nullif(current_setting('north_star.principal_id',true),'')::uuid)
      AND m.revoked_at IS NULL AND (m.legal_entity_id IS NULL OR m.legal_entity_id=$1))
    -- A company the ledger never saw is one all the same; what is no company is told nothing.
    AND CASE WHEN EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id,c.environment_id,c.company_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),$1)) THEN true
      ELSE north_star_internal.ledger_company_live($1,false) IS NOT NULL END
$$;

-- The same of the company a stored record belongs to. Where every company has its first day there is nothing to
-- word otherwise: no row, and no design is opened for it.
CREATE FUNCTION platform.books_first_day_of(released uuid,entity text,record uuid) RETURNS TABLE (begun boolean, sets_up boolean, reads boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); held text; owner uuid; BEGIN
  IF NOT EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id,c.environment_id)=(t,e) AND c.books_start IS NULL) THEN RETURN; END IF;
  SELECT h->>'physicalTableName' INTO held FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.storage-target')->'entities') h WHERE h->>'entityId'=entity AND h ? 'legalEntity';
  IF held IS NULL THEN RETURN; END IF;
  EXECUTE format('SELECT h.legal_entity_id FROM north_star_module.%I h WHERE (h.tenant_id,h.environment_id,h.record_id)=($1,$2,$3)',held)
    INTO owner USING t,e,record;
  RETURN QUERY SELECT f.begun,f.sets_up,f.reads FROM platform.books_first_day(owner) f; END $$;

REVOKE ALL ON FUNCTION platform.books_first_day(uuid),platform.books_first_day_of(uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.books_first_day(uuid),platform.books_first_day_of(uuid,text,uuid) TO north_star_runtime;
