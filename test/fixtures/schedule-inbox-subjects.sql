-- The subject owners' side of the schedule channel (SCHED-4a). A consumer
-- (SCHED-4b notice, RB-10 delivery, RECUR-1 record) installs its own reader;
-- this fixture stands in for all three with one table of who may read what.
CREATE TABLE public.fixture_schedule_subjects (
  tenant_id uuid, environment_id uuid, company_id uuid, kind text, subject_id uuid,
  visible_to uuid[] NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,company_id,kind,subject_id)
);
CREATE FUNCTION north_star_internal.schedule_notice_readable_v1(t uuid,e uuid,c uuid,subject uuid,person uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM public.fixture_schedule_subjects s WHERE
    (s.tenant_id,s.environment_id,s.company_id,s.kind,s.subject_id)=(t,e,c,'notice',subject) AND person=ANY(s.visible_to))
$$;
CREATE FUNCTION north_star_internal.schedule_delivery_readable_v1(t uuid,e uuid,c uuid,subject uuid,person uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM public.fixture_schedule_subjects s WHERE
    (s.tenant_id,s.environment_id,s.company_id,s.kind,s.subject_id)=(t,e,c,'delivery',subject) AND person=ANY(s.visible_to))
$$;
CREATE FUNCTION north_star_internal.schedule_record_readable_v1(t uuid,e uuid,c uuid,subject uuid,person uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM public.fixture_schedule_subjects s WHERE
    (s.tenant_id,s.environment_id,s.company_id,s.kind,s.subject_id)=(t,e,c,'record',subject) AND person=ANY(s.visible_to))
$$;
REVOKE ALL ON FUNCTION north_star_internal.schedule_notice_readable_v1(uuid,uuid,uuid,uuid,uuid),
  north_star_internal.schedule_delivery_readable_v1(uuid,uuid,uuid,uuid,uuid),
  north_star_internal.schedule_record_readable_v1(uuid,uuid,uuid,uuid,uuid) FROM PUBLIC;
