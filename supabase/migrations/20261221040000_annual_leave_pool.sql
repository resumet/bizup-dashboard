drop trigger validate_monthly_leave on public.hr_leave_requests;
drop function personnel_private.check_monthly_leave();

-- Keep the workspace lock so simultaneous submissions cannot overdraw the annual pool.
create function personnel_private.check_annual_leave()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  yr integer := extract(year from new.leave_date);
  granted numeric;
  extra numeric;
  reserved numeric;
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
  select coalesce(sum(earned_days),0) into extra from public.hr_leave_support_records
    where workspace_id=new.workspace_id and user_id=new.user_id and status='approved'
      and support_date >= make_date(yr,1,1) and support_date < make_date(yr+1,1,1);
  select coalesce(sum(days),0) into reserved from public.hr_leave_requests
    where workspace_id=new.workspace_id and user_id=new.user_id and id<>new.id
      and status in ('approved','pending')
      and leave_date >= make_date(yr,1,1) and leave_date < make_date(yr+1,1,1);
  if requested + reserved > coalesce(granted,0) + extra then
    raise sqlstate 'PT409' using message = yr || '년 신청 가능한 휴가가 부족합니다. 승인 대기 신청도 차감해 계산합니다.';
  end if;
  return new;
end;
$$;
revoke all on function personnel_private.check_annual_leave() from public, anon, authenticated;
create trigger validate_annual_leave before insert or update of status,unit,leave_date
on public.hr_leave_requests for each row execute function personnel_private.check_annual_leave();
