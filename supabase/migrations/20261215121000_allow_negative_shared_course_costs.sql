alter table public.course_costs
  drop constraint if exists course_costs_check,
  drop constraint if exists course_costs_check2,
  drop constraint if exists course_costs_gross_amount_check;

alter table public.course_costs
  add constraint course_costs_check check (gross_amount = supply_amount + vat_amount),
  add constraint course_costs_check2 check ((company_share_amount + instructor_share_amount) = 0 or (company_share_amount + instructor_share_amount) = gross_amount);
