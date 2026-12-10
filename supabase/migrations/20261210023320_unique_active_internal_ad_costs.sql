create unique index course_costs_active_internal_ad_key
  on public.course_costs (course_id, category_code)
  where deleted_at is null and status <> 'CANCELED'
    and calculation_details->>'kind' = 'INTERNAL_AD';
