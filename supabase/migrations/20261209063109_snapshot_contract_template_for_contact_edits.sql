alter table public.instructor_contracts
  add column template_snapshot jsonb,
  add column contact_revision integer not null default 0;

-- Existing contracts can keep the source that produced their saved document.
update public.instructor_contracts c
set template_snapshot = t.template
from public.instructor_contract_templates t
where t.id = c.template_id and t.workspace_id = c.workspace_id
  and t.updated_at <= c.created_at;

grant update (contract_values, rendered_content, template_snapshot, contact_revision)
  on public.instructor_contracts to service_role;
