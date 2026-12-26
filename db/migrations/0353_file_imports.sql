-- IMPORT-FILE-1 (docs/execution/packets/IMPORT-FILE-1.md): a list takes a file of records.
--
-- 1. platform.file_imports, one row for each file that was brought in: its name, the record type, the
--    company (none for a type every company shares), who and when. file_import_records: which record each
--    row became, by the change document the ordinary create left. file_import_returns: what "Take this
--    import back" archived, by the change document of that archive. Rows are only ever added.
-- 2. record_file_import and return_file_import write them, inside the one transaction that creates or
--    archives the records (0105). Neither takes the caller's word: each record must have its change
--    document from this very person in this very transaction.
-- 3. file_import_list, file_import_rows and file_import_of answer only a person who holds the record
--    type's own read right, for the company named; a name of a person is asked of record_change_people
--    (0298), which knows whom the reader may see named. file_rows_returned tells which of a file's rows
--    were taken back, so that they may be brought in again; file_import_worked_on, with which something
--    has happened since, and which therefore stay.
-- No role, permission or table grant. Seven EXECUTE grants, for the serving login.

CREATE TABLE platform.file_imports (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, import_id uuid NOT NULL,
  entity_id text NOT NULL, company_id uuid, principal_id uuid NOT NULL,
  file_name text NOT NULL CHECK (btrim(file_name)<>'' AND length(file_name)<=200),
  file_sha256 text NOT NULL CHECK (file_sha256 ~ '^[a-f0-9]{64}$'),
  imported_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,import_id),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE INDEX file_imports_of_type ON platform.file_imports(tenant_id,environment_id,entity_id,imported_at DESC);
CREATE TABLE platform.file_import_records (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, import_id uuid NOT NULL,
  entity_id text NOT NULL, record_id uuid NOT NULL,
  -- The row of the file, its headings being row 1. A customer's role stands beside the customer's row.
  file_row integer NOT NULL CHECK (file_row>1),
  change_document_id uuid NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,entity_id,record_id),
  FOREIGN KEY (tenant_id,environment_id,import_id) REFERENCES platform.file_imports,
  FOREIGN KEY (tenant_id,environment_id,change_document_id) REFERENCES platform.trust_business_change_documents
);
CREATE INDEX file_import_records_of_import ON platform.file_import_records(tenant_id,environment_id,import_id,file_row);
CREATE TABLE platform.file_import_returns (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  entity_id text NOT NULL, record_id uuid NOT NULL, change_document_id uuid NOT NULL,
  returned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,entity_id,record_id,change_document_id),
  FOREIGN KEY (tenant_id,environment_id,entity_id,record_id) REFERENCES platform.file_import_records,
  FOREIGN KEY (tenant_id,environment_id,change_document_id) REFERENCES platform.trust_business_change_documents
);
CREATE FUNCTION north_star_internal.file_import_row_kept() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'import.kept' USING ERRCODE='55000'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.file_import_row_kept() FROM PUBLIC;
DO $$ DECLARE one text; BEGIN
  FOREACH one IN ARRAY ARRAY['file_imports','file_import_records','file_import_returns'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY',one);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY',one);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC,north_star_runtime',one);
    EXECUTE format('CREATE TRIGGER row_kept BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.%I
      FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.file_import_row_kept()',one); END LOOP; END $$;

-- The change document this person's own press left on a record, in this transaction; NULL when there is none.
CREATE FUNCTION north_star_internal.file_import_press(entity text,record uuid,by_channel text) RETURNS uuid
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT d.change_document_id FROM platform.record_writer_attempts m
    JOIN platform.trust_business_change_documents d ON (d.tenant_id,d.environment_id)=(m.tenant_id,m.environment_id)
    JOIN platform.trust_action_invocations i ON (i.tenant_id,i.environment_id,i.invocation_id)=(d.tenant_id,d.environment_id,d.invocation_id)
    WHERE m.transaction_id=pg_current_xact_id() AND m.mode='commit'
      AND (m.tenant_id,m.environment_id,m.principal_id)=(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(),nullif(current_setting('north_star.principal_id',true),'')::uuid)
      AND d.record_type=entity AND d.record_id=record::text AND d.execution_principal_id=m.principal_id
      AND i.channel=by_channel AND d.recorded_at>=transaction_timestamp()
    ORDER BY d.stored_order DESC LIMIT 1
$$;
REVOKE ALL ON FUNCTION north_star_internal.file_import_press(text,uuid,text) FROM PUBLIC;

-- Whether the asking person holds the type's read right in this company (none: in any, for shared records).
CREATE FUNCTION north_star_internal.file_import_reader(permission text,entity text,company uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.current_policy_memberships m
    JOIN platform.current_policy_roles ro USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    WHERE (m.tenant_id,m.environment_id,m.principal_id)=(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(),nullif(current_setting('north_star.principal_id',true),'')::uuid)
      AND m.revoked_at IS NULL AND ro.revoked_at IS NULL AND g.revoked_at IS NULL
      AND (company IS NULL OR m.legal_entity_id IS NULL OR m.legal_entity_id=company)
      AND (g.permission_id,g.resource_id)=(permission,entity))
$$;
REVOKE ALL ON FUNCTION north_star_internal.file_import_reader(text,text,uuid) FROM PUBLIC;

-- `records`: [{e: record type, r: record, n: row of the file}], all made in this transaction.
CREATE FUNCTION platform.record_file_import(import uuid,entity text,company uuid,file text,digest text,records jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id(); kept integer; BEGIN
  IF jsonb_typeof(records) IS DISTINCT FROM 'array' OR jsonb_array_length(records) NOT BETWEEN 1 AND 400 THEN
    RAISE EXCEPTION 'import.reviewChanged'; END IF;
  INSERT INTO platform.file_imports(tenant_id,environment_id,import_id,entity_id,company_id,principal_id,file_name,file_sha256)
    VALUES(tn,en,import,entity,company,nullif(current_setting('north_star.principal_id',true),'')::uuid,file,digest);
  INSERT INTO platform.file_import_records(tenant_id,environment_id,import_id,entity_id,record_id,file_row,change_document_id)
    SELECT tn,en,import,x.e,x.r,x.n,p.id FROM jsonb_to_recordset(records) x(e text,r uuid,n integer)
      CROSS JOIN LATERAL (SELECT north_star_internal.file_import_press(x.e,x.r,'IMPORT') AS id) p WHERE p.id IS NOT NULL;
  GET DIAGNOSTICS kept=ROW_COUNT;
  IF kept<>jsonb_array_length(records) THEN RAISE EXCEPTION 'import.reviewChanged'; END IF; END $$;

-- `records`: [{e, r}] of this import, all archived in this transaction by this person.
CREATE FUNCTION platform.return_file_import(import uuid,records jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id(); kept integer; BEGIN
  INSERT INTO platform.file_import_returns(tenant_id,environment_id,entity_id,record_id,change_document_id)
    SELECT tn,en,f.entity_id,f.record_id,p.id FROM jsonb_to_recordset(records) x(e text,r uuid)
      JOIN platform.file_import_records f ON (f.tenant_id,f.environment_id,f.entity_id,f.record_id,f.import_id)=(tn,en,x.e,x.r,import)
      CROSS JOIN LATERAL (SELECT north_star_internal.file_import_press(x.e,x.r,'UI') AS id) p WHERE p.id IS NOT NULL;
  GET DIAGNOSTICS kept=ROW_COUNT;
  IF kept IS DISTINCT FROM jsonb_array_length(records) THEN RAISE EXCEPTION 'import.reviewChanged'; END IF; END $$;

-- The last imports of a type, for this company or for the records all companies share.
CREATE FUNCTION platform.file_import_list(permission text,entity text,company uuid)
RETURNS TABLE(import_id uuid,file_name text,imported_at timestamptz,document_id uuid,records integer,returned integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT f.import_id,f.file_name,f.imported_at,n.document_id,n.records,n.returned FROM platform.file_imports f
    CROSS JOIN LATERAL (SELECT (array_agg(r.change_document_id ORDER BY r.file_row))[1] AS document_id,count(*)::integer AS records,
        (count(*) FILTER (WHERE EXISTS (SELECT FROM platform.file_import_returns b
          WHERE (b.tenant_id,b.environment_id,b.entity_id,b.record_id)=(r.tenant_id,r.environment_id,r.entity_id,r.record_id))))::integer AS returned
      FROM platform.file_import_records r
      WHERE (r.tenant_id,r.environment_id,r.import_id,r.entity_id)=(f.tenant_id,f.environment_id,f.import_id,f.entity_id)) n
    WHERE (f.tenant_id,f.environment_id,f.entity_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity)
      AND f.company_id IS NOT DISTINCT FROM company AND north_star_internal.file_import_reader(permission,entity,company)
    ORDER BY f.imported_at DESC,f.import_id LIMIT 20
$$;
CREATE FUNCTION platform.file_import_rows(permission text,entity text,company uuid,import uuid)
RETURNS TABLE(entity_id text,record_id uuid,file_row integer,returned boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT r.entity_id,r.record_id,r.file_row,EXISTS (SELECT FROM platform.file_import_returns b
      WHERE (b.tenant_id,b.environment_id,b.entity_id,b.record_id)=(r.tenant_id,r.environment_id,r.entity_id,r.record_id))
    FROM platform.file_imports f JOIN platform.file_import_records r USING (tenant_id,environment_id,import_id)
    WHERE (f.tenant_id,f.environment_id,f.import_id,f.entity_id)=(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(),import,entity)
      AND f.company_id IS NOT DISTINCT FROM company AND north_star_internal.file_import_reader(permission,entity,company)
    ORDER BY r.file_row,r.entity_id
$$;
-- Where one record came from, and when its import was last taken back. The caller has just read the record as
-- the asking person; the company is asked again here.
CREATE FUNCTION platform.file_import_of(permission text,entity text,company uuid,record uuid)
RETURNS TABLE(file_name text,file_row integer,imported_at timestamptz,document_id uuid,returned_at timestamptz,returned_document uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT f.file_name,r.file_row,f.imported_at,r.change_document_id,b.returned_at,b.change_document_id
    FROM platform.file_import_records r JOIN platform.file_imports f USING (tenant_id,environment_id,import_id)
    LEFT JOIN LATERAL (SELECT x.returned_at,x.change_document_id FROM platform.file_import_returns x
      WHERE (x.tenant_id,x.environment_id,x.entity_id,x.record_id)=(r.tenant_id,r.environment_id,r.entity_id,r.record_id)
      ORDER BY x.returned_at DESC LIMIT 1) b ON true
    WHERE (r.tenant_id,r.environment_id,r.entity_id,r.record_id)=(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(),entity,record)
      AND (f.company_id IS NULL OR f.company_id=company) AND north_star_internal.file_import_reader(permission,entity,f.company_id)
$$;
-- Which of these records an import made and somebody took back.
CREATE FUNCTION platform.file_rows_returned(permission text,entity text,company uuid,records uuid[]) RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT DISTINCT b.record_id FROM platform.file_import_returns b
    JOIN platform.file_import_records r USING (tenant_id,environment_id,entity_id,record_id)
    JOIN platform.file_imports f USING (tenant_id,environment_id,import_id)
    WHERE (b.tenant_id,b.environment_id,b.entity_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity)
      AND b.record_id=ANY(records) AND f.company_id IS NOT DISTINCT FROM company
      AND north_star_internal.file_import_reader(permission,entity,company)
$$;
-- What has happened with the records of this import since it made them, asked of every table that names a record
-- (press_touched, 0340): time, a file, a booking, stock, a bill, a message, another step. A changed field alone
-- is no use of a record. `working`: the company the person works in, where every company shares the records.
CREATE FUNCTION platform.file_import_worked_on(permission text,entity text,company uuid,import uuid,working uuid) RETURNS TABLE(record_id uuid,what text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT p.record,min(p.what) FROM (SELECT d.writer_xid::text AS press,array_agg(r.entity_id) AS entities,array_agg(r.record_id) AS records
      FROM platform.file_imports f JOIN platform.file_import_records r USING (tenant_id,environment_id,import_id)
      JOIN platform.trust_business_change_documents d USING (tenant_id,environment_id,change_document_id)
      WHERE (f.tenant_id,f.environment_id,f.import_id,f.entity_id,r.entity_id)=(north_star_internal.trusted_tenant_id(),
          north_star_internal.trusted_environment_id(),import,entity,entity)
        AND f.company_id IS NOT DISTINCT FROM company AND north_star_internal.file_import_reader(permission,entity,company)
      GROUP BY d.writer_xid) made
    CROSS JOIN LATERAL platform.press_touched(coalesce(company,working),made.press,made.entities,made.records) p
    WHERE p.what<>'changed' GROUP BY p.record
$$;
REVOKE ALL ON FUNCTION platform.record_file_import(uuid,text,uuid,text,text,jsonb),platform.return_file_import(uuid,jsonb),
  platform.file_import_list(text,text,uuid),platform.file_import_rows(text,text,uuid,uuid),
  platform.file_import_of(text,text,uuid,uuid),platform.file_import_worked_on(text,text,uuid,uuid,uuid),platform.file_rows_returned(text,text,uuid,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.record_file_import(uuid,text,uuid,text,text,jsonb),platform.return_file_import(uuid,jsonb),
  platform.file_import_list(text,text,uuid),platform.file_import_rows(text,text,uuid,uuid),
  platform.file_import_of(text,text,uuid,uuid),platform.file_import_worked_on(text,text,uuid,uuid,uuid),platform.file_rows_returned(text,text,uuid,uuid[]) TO north_star_runtime;
