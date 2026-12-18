-- Supply detail pages require personnel access and either ownership or admin access.
-- Only the authenticated application server may supply the verified super-admin flag.
create function public.search_supply_requests(p_user uuid,p_workspace uuid,p_super_admin boolean,p_query text,p_limit int)
returns table(source_type text,source_id text,title text,snippet text,url text,score int)
language plpgsql stable security invoker set search_path='' as $$
declare viewer_role text; phrase text; terms text[];
begin
  if p_limit is null or p_limit not between 1 and 100 or
     p_query is null or length(btrim(p_query)) not between 1 and 150 then return; end if;
  select m.role::text into viewer_role from public.workspace_members m
    where m.workspace_id=p_workspace and m.user_id=p_user;
  if viewer_role is null or viewer_role not in ('super_admin','admin','operator','viewer','user')
    or public.personnel_access(p_workspace,p_user) is not true then return; end if;
  phrase:=lower(btrim(normalize(p_query,NFKC)));
  phrase:=regexp_replace(phrase,'(승인|구매)[[:space:]]+(대기|완료|전)','\1\2','g');
  phrase:=regexp_replace(phrase,'([0-9])[[:space:]]+원(\s|$)','\1원\2','g');
  terms:=regexp_split_to_array(phrase,'[[:space:]]+');
  return query
  with visible as materialized (
    select r.id,r.requested_at,(r.requested_at at time zone 'Asia/Seoul')::date as requested_day,r.price_krw,
      search_private.webinar_search_text(r.item_name) heading,
      search_private.webinar_search_text(concat_ws(' '||chr(31)||' ',r.purpose,r.note,r.requester_name,r.assignee_name)) words,
      r.approval_status,r.purchased
    from public.supply_requests r where r.workspace_id=p_workspace
      and (r.requester_id=p_user or viewer_role in ('admin','super_admin') or p_super_admin is true)
  ), matched as (
    select v.*,case when lower(v.heading)=phrase then 110 when search_private.compact(v.heading)=search_private.compact(phrase) then 105
      when strpos(search_private.compact(v.heading),search_private.compact(phrase))>0 then 85 else 65 end priority
    from visible v
    cross join lateral (select search_private.compact(concat_ws(chr(31),'비품 신청',v.heading,v.words)) body) k
    where not exists(select from unnest(terms) t where not (
      case when t in ('승인대기','대기') then v.approval_status='pending'
        when t in ('승인','승인완료') then v.approval_status='approved'
        when t in ('거부','반려') then v.approval_status='rejected'
        when t='구매완료' then v.purchased
        when t in ('구매대기','구매전','미구매') then not v.purchased
        when t~'^[0-9]{4}-[0-9]{2}(-[0-9]{2})?$' then starts_with(v.requested_day::text,t)
        when t~'^([0-9]+|[0-9]{1,3}(,[0-9]{3})+)원?$' then replace(rtrim(t,'원'),',','')=v.price_krw::text
          or (t~'^[0-9]+$' and strpos(k.body,t)>0)
        else strpos(k.body,t)>0 end))
  )
  select 'supply'::text,'supply:'||m.id,coalesce(nullif(m.heading,''),'비품 신청'),
    concat_ws(' · ',m.requested_day::text,to_char(m.price_krw,'FM999,999,999,999,990')||'원',
      case m.approval_status when 'approved' then '승인' when 'rejected' then '거부' else '승인 대기' end,
      case when m.purchased then '구매 완료' else '미구매' end),
    '/hr/supplies/'||m.id,m.priority
  from matched m order by m.priority desc,m.requested_at desc,m.id limit p_limit;
end;
$$;
revoke all on function public.search_supply_requests(uuid,uuid,boolean,text,int) from public,anon,authenticated;
grant execute on function public.search_supply_requests(uuid,uuid,boolean,text,int) to service_role;
notify pgrst,'reload schema';
