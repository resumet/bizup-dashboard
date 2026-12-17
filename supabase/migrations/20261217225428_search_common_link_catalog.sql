-- A cold server can reuse the masked labels and internal anchors. The storage
-- object remains authoritative; a changed revision is immediately a cache miss.
create table search_private.common_link_catalog (
  singleton boolean primary key default true check(singleton),
  revision text not null,
  entries jsonb not null check(jsonb_typeof(entries)='array' and jsonb_array_length(entries)<=50)
);
alter table search_private.common_link_catalog enable row level security;
revoke all on search_private.common_link_catalog from public,anon,authenticated;
grant select,insert,update on search_private.common_link_catalog to service_role;

create function search_private.common_link_revision() returns text
language sql stable security invoker set search_path='' set timezone='UTC' as $$
  select coalesce((select o.id::text||':'||o.updated_at::text from storage.objects o
    where o.bucket_id='admin-settings' and o.name='common-links.json'), 'default');
$$;
revoke all on function search_private.common_link_revision() from public,anon,authenticated;
grant execute on function search_private.common_link_revision() to service_role;

create function public.save_search_common_link_catalog(p_revision text,p_entries jsonb) returns boolean
language plpgsql volatile security invoker set search_path='' as $$
begin
  if p_revision is null or p_revision='default' or jsonb_typeof(p_entries) is distinct from 'array' then return false; end if;
  if jsonb_array_length(p_entries)>50 or exists(select from jsonb_array_elements(p_entries) e where
    case when jsonb_typeof(e)='object' then
      e-'title'-'anchor'<>'{}'::jsonb or jsonb_typeof(e->'title') is distinct from 'string'
      or char_length(e->>'title') not between 1 and 512 or e->>'title' ~* '(://|www\.)'
      or jsonb_typeof(e->'anchor') is distinct from 'string'
      or e->>'anchor' !~ '^common-link-[0-9a-f]{64}(-([2-9]|[1-9][0-9]+))?$'
    else true end) then return false; end if;
  if exists(select from jsonb_array_elements(p_entries) e group by e->>'anchor' having count(*)>1) then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('dashboard-search-common-link-catalog',0));
  if p_revision is distinct from search_private.common_link_revision() then return false; end if;
  insert into search_private.common_link_catalog(singleton,revision,entries) values(true,p_revision,p_entries)
    on conflict(singleton) do update set revision=excluded.revision,entries=excluded.entries
    where (common_link_catalog.revision,common_link_catalog.entries) is distinct from (excluded.revision,excluded.entries);
  return true;
end;
$$;
revoke all on function public.save_search_common_link_catalog(text,jsonb) from public,anon,authenticated;
grant execute on function public.save_search_common_link_catalog(text,jsonb) to service_role;

create or replace function public.run_dashboard_search(p_user uuid, p_workspace uuid, p_query text, p_types text[], p_limit int, p_links jsonb)
returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
declare ws uuid; viewer_role text; hits jsonb; link_revision text; link_state jsonb:='{}';
begin
  select m.workspace_id,m.role::text into ws,viewer_role
  from public.workspace_members m join public.workspaces w on w.id=m.workspace_id
  where m.user_id=p_user and (case when p_workspace is null then w.is_primary else w.id=p_workspace end);
  if ws is null or viewer_role not in ('user','viewer','operator','admin','super_admin') then
    return jsonb_build_object('status',403);
  end if;
  if length(btrim(p_query))>150 or p_limit not between 1 and 100 then return jsonb_build_object('status',400); end if;
  if nullif(btrim(p_query),'') is null or cardinality(p_types)=0 then hits:='[]';
  else
    if not public.consume_dashboard_search_request(p_user) then return jsonb_build_object('status',429); end if;
    if search_private.compact(p_query) ~ '^환불(자|인원|수강생)?(수)?(가|이)?(가장)?많은강의(순위|목록)?(보여줘|알려줘)?[?？]?$' then
      if p_types is null or 'course'=any(p_types) then hits := search_private.refund_ranking(ws,p_limit);
      else hits := '[]'; end if;
      return jsonb_build_object('status',200,'workspace_id',ws,'role',viewer_role,'results',hits,'result_mode','refund_ranking');
    end if;
    if p_types <@ array['ad']::text[] then
      select coalesce(jsonb_agg(to_jsonb(a)-'ordinality' order by ordinality),'[]') into hits
        from search_private.daily_ad_hits(ws,p_query,p_limit) with ordinality a;
      return jsonb_build_object('status',200,'workspace_id',ws,'role',viewer_role,'results',hits);
    end if;
    with intents as (
      select col,label,subject,cohort
      from jsonb_to_recordset(p_links) i(col text,label text,subject text,cohort text)
      where (p_types is null or 'link'=any(p_types)) and subject is not null
    ), link_rows as (
      select 'link'::text source_type,c.id||':'||i.col source_id,c.name||' · '||l.label title,
        concat_ws(' · ',nullif(c.instructor_name,''),nullif(regexp_replace(c.cohort,'기$',''),'')||'기',
          case when not l.registered then '링크 미등록' end) snippet,
        '/services/course-operations/'||c.id||'#'||l.anchor url,95 score,
        (c.free_webinar_at at time zone 'Asia/Seoul')::date-(now() at time zone 'Asia/Seoul')::date days
      from intents i join public.courses c on c.workspace_id=ws
      join lateral search_private.course_link_fields(c) l on l.col=i.col and l.col not like 'custom:%'
      where (nullif(i.cohort,'') is null or regexp_replace(c.cohort,'기$','')||'기'=i.cohort)
        and ((i.subject='' and l.registered) or (i.subject<>'' and exists(select from unnest(array[c.name,c.instructor_name,c.instructor_nickname]) n
          where strpos(search_private.compact(n),search_private.compact(i.subject))>0)))
    ), combined as (
      select to_jsonb(l)-'days' hit,1 batch,row_number() over(order by
        case when days>=0 then 0 when days<0 then 1 else 2 end,abs(days),source_id) pos from link_rows l
      union all
      select to_jsonb(k)-'ordinality',2,ordinality
      from public.search_dashboard_keywords(p_user,ws,p_query,p_types,p_limit) with ordinality k
      union all
      select to_jsonb(o)-'ordinality',3,ordinality
      from search_private.operational_hits(ws,p_query,p_types,p_limit) with ordinality o
      union all
      select to_jsonb(a)-'ordinality',4,ordinality
      from search_private.daily_ad_hits(ws,p_query,p_limit) with ordinality a
      where p_types is null or 'ad'=any(p_types)
    ), unique_hits as (
      select distinct on (hit->>'source_type',hit->>'source_id') hit,batch,pos
      from combined order by hit->>'source_type',hit->>'source_id',(hit->>'score')::int desc,batch,pos
    ), ranked as (
      select * from unique_hits order by (hit->>'score')::int desc,batch,pos limit p_limit
    )
    select coalesce(jsonb_agg(hit order by (hit->>'score')::int desc,batch,pos),'[]') into hits from ranked;
  end if;
  if nullif(btrim(p_query),'') is not null and (p_types is null or 'link'=any(p_types)) then
    link_revision:=search_private.common_link_revision();
    link_state:=jsonb_build_object('common_link_revision',link_revision)||coalesce((
      select jsonb_build_object('common_link_entries',entries) from search_private.common_link_catalog
      where singleton and revision=link_revision),'{}'::jsonb);
  end if;
  return jsonb_build_object('status',200,'workspace_id',ws,'role',viewer_role,'results',hits)||link_state;
end;
$$;

notify pgrst,'reload schema';
