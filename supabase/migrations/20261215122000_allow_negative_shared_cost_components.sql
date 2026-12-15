alter table public.course_costs
  drop constraint if exists course_costs_company_share_amount_check,
  drop constraint if exists course_costs_supply_amount_check;
