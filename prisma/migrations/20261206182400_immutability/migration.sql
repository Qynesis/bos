-- Append-only enforcement (docs/05-finance-ledger.md). The application never updates or deletes these rows;
-- corrections are new rows (reversal / adjustment). These triggers make that a database guarantee.
-- TRUNCATE is intentionally not blocked (test resets run as the owner role).

CREATE OR REPLACE FUNCTION bos_forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'BOS_IMMUTABLE: % on % is not allowed (append-only table)', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'P0001';
END;
$$;

CREATE TRIGGER ledger_entries_append_only BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION bos_forbid_change();
CREATE TRIGGER budget_allocations_append_only BEFORE UPDATE OR DELETE ON budget_allocations
  FOR EACH ROW EXECUTE FUNCTION bos_forbid_change();
CREATE TRIGGER staff_allocations_append_only BEFORE UPDATE OR DELETE ON staff_allocations
  FOR EACH ROW EXECUTE FUNCTION bos_forbid_change();
CREATE TRIGGER compensation_records_append_only BEFORE UPDATE OR DELETE ON compensation_records
  FOR EACH ROW EXECUTE FUNCTION bos_forbid_change();
CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION bos_forbid_change();
CREATE TRIGGER ticket_events_append_only BEFORE UPDATE OR DELETE ON ticket_events
  FOR EACH ROW EXECUTE FUNCTION bos_forbid_change();

-- Issued documents: frozen. Only the rendered file columns may be filled, once.
CREATE OR REPLACE FUNCTION bos_document_issue_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'BOS_IMMUTABLE: DELETE on document_issues is not allowed' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.document_id IS DISTINCT FROM OLD.document_id
     OR NEW.number IS DISTINCT FROM OLD.number OR NEW.revision IS DISTINCT FROM OLD.revision
     OR NEW.model IS DISTINCT FROM OLD.model OR NEW.total_minor IS DISTINCT FROM OLD.total_minor
     OR NEW.currency IS DISTINCT FROM OLD.currency OR NEW.issued_by_id IS DISTINCT FROM OLD.issued_by_id
     OR NEW.issued_at IS DISTINCT FROM OLD.issued_at
     OR (OLD.pdf_key IS NOT NULL AND NEW.pdf_key IS DISTINCT FROM OLD.pdf_key)
     OR (OLD.pdf_sha256 IS NOT NULL AND NEW.pdf_sha256 IS DISTINCT FROM OLD.pdf_sha256)
     OR (OLD.docx_key IS NOT NULL AND NEW.docx_key IS DISTINCT FROM OLD.docx_key) THEN
    RAISE EXCEPTION 'BOS_IMMUTABLE: issued document % rev % cannot be changed', OLD.number, OLD.revision
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER document_issues_guard BEFORE UPDATE OR DELETE ON document_issues
  FOR EACH ROW EXECUTE FUNCTION bos_document_issue_guard();

-- Amount sanity: ledger amounts are strictly positive; direction carries the sign.
ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_amount_positive CHECK (amount_minor > 0);
ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_reason_required
  CHECK (kind NOT IN ('ADJUSTMENT', 'REVERSAL') OR (reason IS NOT NULL AND length(btrim(reason)) > 0));
