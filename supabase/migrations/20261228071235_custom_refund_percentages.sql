alter table public.job_enrollments alter column refund_fraction set expression as (
  case when normalized_values->>'refundFraction' ~ '^(1/3|2/3|(100([.]0{1,2})?|(0|[1-9][0-9]?)([.][0-9]{1,2})?)%)$'
    then normalized_values->>'refundFraction' end
);
comment on column public.job_enrollments.refund_fraction is '환불 신청 비율 (1/3, 2/3 또는 0~100%, 소수점 둘째 자리까지)';
