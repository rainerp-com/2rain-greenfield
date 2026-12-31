-- CHOICE-MEMORY-1: "forget this".
--
-- 1. platform.choice_memory_forgotten, a new table: that somebody said a choice is not to be proposed any
--    more, for one company, field and set of same values, up to which change of the records, when and by
--    whom. The values and the choice stand in it as fingerprints only. No record is changed by it, and a
--    choice made after that change counts again.
-- 2. The serving login (north_star_runtime) may read it and add to it, by tenant, environment and signed-in
--    person. Nobody may change or remove a row. No function, role or right of a person.

CREATE TABLE platform.choice_memory_forgotten (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, forgotten_id uuid NOT NULL,
  -- None: a record type that every company shares.
  legal_entity_id uuid,
  entity_id text NOT NULL CHECK (btrim(entity_id)<>''), field_id text NOT NULL CHECK (btrim(field_id)<>''),
  same_print text NOT NULL CHECK (same_print ~ '^[0-9a-f]{64}$'),
  choice_print text NOT NULL CHECK (choice_print ~ '^[0-9a-f]{64}$'),
  through_order bigint NOT NULL CHECK (through_order>=0),
  forgotten_at timestamptz NOT NULL DEFAULT clock_timestamp(), forgotten_by uuid NOT NULL,
  -- The form that said it: it does its work once.
  form_key uuid NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,forgotten_id),
  UNIQUE (tenant_id,environment_id,forgotten_by,form_key),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE INDEX choice_memory_forgotten_of ON platform.choice_memory_forgotten
  (tenant_id,environment_id,entity_id,field_id,same_print);
ALTER TABLE platform.choice_memory_forgotten ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.choice_memory_forgotten FORCE ROW LEVEL SECURITY;
CREATE POLICY choice_memory_forgotten_read ON platform.choice_memory_forgotten
  AS PERMISSIVE FOR SELECT TO north_star_runtime USING (
    tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid
    AND environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid
    AND nullif(current_setting('north_star.principal_id',true),'')::uuid IS NOT NULL);
CREATE POLICY choice_memory_forgotten_add ON platform.choice_memory_forgotten
  AS PERMISSIVE FOR INSERT TO north_star_runtime WITH CHECK (
    tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid
    AND environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid
    AND forgotten_by = nullif(current_setting('north_star.principal_id',true),'')::uuid);
REVOKE ALL ON platform.choice_memory_forgotten FROM PUBLIC;
GRANT SELECT, INSERT ON platform.choice_memory_forgotten TO north_star_runtime;
