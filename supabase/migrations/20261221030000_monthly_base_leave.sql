-- Serialize requests with the existing personnel leave guard, including batch inserts.
create or replace function personnel_private.check_monthly_leave()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  yr integer := extract(year from new.leave_date);
  mo integer := extract(month from new.leave_date);
  granted numeric;
  extra numeric;
  consumed numeric;
  in_month numeric;
  allowance numeric;
  requested numeric := case when new.unit = 'full' then 1 else 0.5 end;
begin
  if new.status not in ('pending','approved') then return new; end if;
  perform 1 from public.workspaces where id = new.workspace_id for update;
  select granted_days into granted from public.hr_annual_leave_grants
    where workspace_id=new.workspace_id and user_id=new.user_id and grant_year=yr;
  if granted is null and new.status='pending' and yr=extract(year from now() at time zone 'Asia/Seoul')+1
    and exists(select from public.hr_annual_leave_grants where workspace_id=new.workspace_id
      and user_id=new.user_id and grant_year=yr-1 and granted_days>0) then
    granted := 12;
  end if;
  granted := coalesce(granted,0);
  allowance := case when mo > 12-granted then 1 else 0 end;
  select coalesce(sum(earned_days),0) into extra from public.hr_leave_support_records
    where workspace_id=new.workspace_id and user_id=new.user_id and status='approved'
      and support_date >= make_date(yr,1,1) and support_date < make_date(yr+1,1,1);
  select coalesce(sum(greatest(0, d - case when m > 12-granted then 1 else 0 end)),0),
         coalesce(sum(d) filter(where m=mo),0)
    into consumed,in_month
    from (
      select extract(month from leave_date) m,sum(days) d from public.hr_leave_requests
      where workspace_id=new.workspace_id and user_id=new.user_id and id<>new.id
        and (status='approved' or (new.status='pending' and status='pending'))
        and leave_date >= make_date(yr,1,1) and leave_date < make_date(yr+1,1,1)
      group by 1
    ) usage_by_month;
  if requested > greatest(0,allowance-in_month) + greatest(0,extra-consumed) then
    raise sqlstate 'PT409' using message = mo || '월 기본휴가와 사용 가능한 추가휴가가 부족합니다. 기본휴가는 월 1일이며 이월되지 않습니다.';
  end if;
  return new;
end;
$$;
revoke all on function personnel_private.check_monthly_leave() from public, anon, authenticated;
create trigger validate_monthly_leave before insert or update of status,unit,leave_date
on public.hr_leave_requests for each row execute function personnel_private.check_monthly_leave();
