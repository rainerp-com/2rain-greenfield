-- G19 locking skeleton. Installed only in the disposable BOOKING-1 database.
CREATE SCHEMA booking_class_probe;
REVOKE ALL ON SCHEMA booking_class_probe FROM PUBLIC;

CREATE TABLE booking_class_probe.members (
  class_key uuid NOT NULL REFERENCES platform.booking_resources(resource_key),
  unit_key uuid PRIMARY KEY REFERENCES platform.booking_resources(resource_key),
  CHECK (class_key <> unit_key)
);
CREATE INDEX ON booking_class_probe.members (class_key);

CREATE TABLE booking_class_probe.pins (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, booking_id uuid NOT NULL,
  unit_key uuid NOT NULL REFERENCES booking_class_probe.members(unit_key),
  PRIMARY KEY (tenant_id,environment_id,booking_id,unit_key),
  FOREIGN KEY (tenant_id,environment_id,booking_id)
    REFERENCES platform.booking_commitments(tenant_id,environment_id,booking_id)
);

-- Keep BOOKING-1's kit edges. Its lock routine sorts and re-reads this closure.
CREATE OR REPLACE FUNCTION north_star_internal.booking_diaries(keys uuid[]) RETURNS uuid[]
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH RECURSIVE closure(key) AS (
    SELECT unnest(keys) UNION
    SELECT next_key FROM closure c CROSS JOIN LATERAL (
      SELECT m.resource_key FROM platform.booking_commitments f
        JOIN platform.booking_commitments m USING (tenant_id,environment_id,group_id)
        WHERE f.resource_key=c.key AND f.state='hold' AND m.state='hold'
      UNION ALL SELECT class_key FROM booking_class_probe.members WHERE unit_key=c.key
      UNION ALL SELECT unit_key FROM booking_class_probe.members WHERE class_key=c.key
    ) edges(next_key)
  ) SELECT array_agg(key ORDER BY key) FROM closure
$$;

CREATE FUNCTION booking_class_probe.decision(target uuid) RETURNS timestamptz
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT greatest(north_star_internal.booking_now(), max(decision_floor))
    FROM platform.booking_resources WHERE resource_key=target OR resource_key IN
      (SELECT unit_key FROM booking_class_probe.members WHERE class_key=target)
$$;

CREATE FUNCTION booking_class_probe.live_claims(target uuid, win tstzrange, decision timestamptz)
RETURNS SETOF platform.booking_commitments LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT f.* FROM platform.booking_commitments f WHERE f.resource_key=target
    AND f.state IN ('hold','confirmed','inUse') AND (f.state<>'hold' OR f.deadline>decision)
    AND (f.occupied_interval && win OR (f.state='inUse' AND upper(f.occupied_interval)<=decision
      AND tstzrange(lower(f.occupied_interval),NULL,'[)') && win))
$$;

CREATE FUNCTION booking_class_probe.demand(target uuid, win tstzrange, decision timestamptz)
RETURNS integer LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE amount integer; BEGIN
  IF EXISTS (SELECT FROM booking_class_probe.live_claims(target,win,decision)
      WHERE occupied_interval<>win OR state='inUse' OR quantity<>trunc(quantity)) THEN
    RAISE EXCEPTION 'booking.classWindowOutsideSkeleton'; END IF;
  SELECT coalesce(sum(quantity),0) INTO amount FROM booking_class_probe.live_claims(target,win,decision);
  RETURN amount;
END $$;

CREATE FUNCTION booking_class_probe.free_members(target uuid, win tstzrange, decision timestamptz)
RETURNS SETOF uuid LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT m.unit_key FROM booking_class_probe.members m WHERE m.class_key=target
    AND NOT EXISTS (SELECT FROM booking_class_probe.live_claims(m.unit_key,win,decision))
$$;

-- The released writer has already locked the diary closure. Its savepoint rolls back
-- the proposed fact on refusal. Check every affected promise against its own full window.
CREATE FUNCTION booking_class_probe.check_claims() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE target uuid; win tstzrange; decision timestamptz; physical uuid[]; BEGIN
  SELECT class_key INTO target FROM booking_class_probe.members
    WHERE unit_key=NEW.resource_key OR class_key=NEW.resource_key LIMIT 1;
  IF target IS NULL THEN RETURN NEW; END IF;
  decision:=booking_class_probe.decision(target);
  FOR win IN SELECT DISTINCT occupied_interval FROM booking_class_probe.live_claims(target,'(,)',decision) LOOP
    physical:=ARRAY(SELECT booking_class_probe.free_members(target,win,decision));
    IF booking_class_probe.demand(target,win,decision)>cardinality(physical) OR EXISTS (
      SELECT FROM booking_class_probe.live_claims(target,win,decision) f JOIN booking_class_probe.pins p
        USING (tenant_id,environment_id,booking_id) WHERE NOT (p.unit_key=ANY(physical))
    ) THEN RAISE EXCEPTION 'booking.classCapacityTaken'; END IF;
  END LOOP;
  RETURN NEW;
END $$;
CREATE TRIGGER booking_class_capacity AFTER INSERT OR UPDATE ON platform.booking_commitments
  FOR EACH ROW EXECUTE FUNCTION booking_class_probe.check_claims();

-- Private candidate implementation of the class branch of booking_availability.
-- BOOKING-2 checks the release, both reads and company for the class and all members.
CREATE FUNCTION booking_class_probe.availability(r uuid, fence bigint, qid text, target uuid, win platform.booking_interval)
RETURNS integer LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE d platform.booking_resources; ids uuid[]; answer jsonb; physical integer; BEGIN
  SELECT * INTO STRICT d FROM platform.booking_resources WHERE resource_key=target
    AND tenant_id=north_star_internal.trusted_tenant_id() AND environment_id=north_star_internal.trusted_environment_id();
  SELECT array_agg(u.record_id ORDER BY u.record_id) INTO STRICT ids
    FROM booking_class_probe.members m JOIN platform.booking_resources u ON u.resource_key=m.unit_key
    WHERE m.class_key=target;
  answer:=platform.booking_availability(r,fence,qid,array_prepend(d.record_id,ids),lower(win),upper(win),1);
  SELECT count(*) INTO physical FROM jsonb_array_elements(answer->'resources') a
    WHERE a->>'kind'='unit' AND (a->>'fits')::boolean;
  RETURN physical - booking_class_probe.demand(target,win,(answer->>'asOf')::timestamptz);
END $$;

-- The class writer remains private until the release, approval and receipt contract is reviewed.
CREATE FUNCTION booking_class_probe.assign(claim uuid, expected integer, requested uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE f platform.booking_commitments; target uuid; decision timestamptz; chosen uuid; BEGIN
  PERFORM north_star_internal.booking_require_isolation();
  SELECT resource_key INTO STRICT target FROM platform.booking_commitments WHERE
    (tenant_id,environment_id,booking_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),claim);
  PERFORM north_star_internal.booking_lock_diaries(ARRAY[target]);
  decision:=booking_class_probe.decision(target);
  SELECT * INTO STRICT f FROM platform.booking_commitments WHERE (tenant_id,environment_id,booking_id)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),claim) FOR UPDATE;
  IF f.revision IS DISTINCT FROM expected THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
  IF f.state NOT IN ('hold','confirmed') OR (f.state='hold' AND f.deadline<=decision) OR upper(f.occupied_interval)<=decision
    OR f.quantity<=(SELECT count(*) FROM booking_class_probe.pins p WHERE p.booking_id=claim
      AND (p.tenant_id,p.environment_id)=(f.tenant_id,f.environment_id)) THEN RAISE EXCEPTION 'booking.invalidAssignment'; END IF;
  SELECT u INTO chosen FROM booking_class_probe.free_members(target,f.occupied_interval,decision) u
    WHERE (requested IS NULL OR u=requested) AND NOT EXISTS (
      SELECT FROM booking_class_probe.live_claims(target,f.occupied_interval,decision) other
      JOIN booking_class_probe.pins p USING (tenant_id,environment_id,booking_id) WHERE p.unit_key=u)
    ORDER BY u LIMIT 1;
  IF chosen IS NULL THEN RAISE EXCEPTION 'booking.classUnitTaken'; END IF;
  INSERT INTO booking_class_probe.pins VALUES (f.tenant_id,f.environment_id,claim,chosen);
  UPDATE platform.booking_commitments SET revision=revision+1 WHERE
    (tenant_id,environment_id,booking_id)=(f.tenant_id,f.environment_id,claim);
  RETURN chosen;
END $$;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA booking_class_probe FROM PUBLIC;
