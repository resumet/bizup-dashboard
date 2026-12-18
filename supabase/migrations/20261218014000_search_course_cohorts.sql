create or replace function public.run_dashboard_search(p_user uuid, p_workspace uuid, p_query text, p_types text[], p_limit int, p_links jsonb)
returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
declare ws uuid; viewer_role text; hits jsonb; link_revision text; link_state jsonb:='{}'; cohort_query text[];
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
    -- An explicit course edition resolves to course details before fuzzy topic matching.
    if p_types is null or 'course'=any(p_types) then
      cohort_query := regexp_match(btrim(normalize(p_query,NFKC)), '^(.*?)([0-9]+)[[:space:]]*기$');
      if cohort_query is not null then
        with subjects as materialized (
          select c.id,c.name,c.instructor_name,c.cohort,
            (c.free_webinar_at at time zone 'Asia/Seoul')::date - (now() at time zone 'Asia/Seoul')::date days
          from public.courses c where c.workspace_id=ws and not exists (
            select from regexp_split_to_table(btrim(cohort_query[1]),'[[:space:]]+') word
            where strpos(search_private.compact(concat_ws(' ',c.instructor_name,c.instructor_nickname,c.name)),search_private.compact(word))=0
          )
        ), editions as (
          select s.*
          from subjects s where regexp_replace(search_private.compact(s.cohort),'기$','')=cohort_query[2]
          order by case when days>=0 then 0 when days<0 then 1 else 2 end,abs(days),s.name,s.id limit p_limit
        )
        select case when exists(select from subjects) then coalesce(jsonb_agg(jsonb_build_object(
          'source_type','course','source_id',id,'title',name,'snippet',concat_ws(' · ',nullif(instructor_name,''),cohort_query[2]||'기'),
          'url','/services/course-operations/'||id,'score',110)
          order by case when days>=0 then 0 when days<0 then 1 else 2 end,abs(days),name,id),'[]') end into hits from editions;
        if hits is not null then
          return jsonb_build_object('status',200,'workspace_id',ws,'role',viewer_role,'results',hits,'result_mode','course_cohort');
        end if;
      end if;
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
      select to_jsonb(s)-'ordinality',5,ordinality
      from search_private.student_roster_hits(ws,p_query,p_limit) with ordinality s
      where p_types is null or 'student'=any(p_types)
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

-- Only the search projections are retired. The ledger and reporting tables retain their normal access policies.
drop function public.search_cash_ledger_entries(uuid,text,integer);
drop function search_private.daily_ad_hits(uuid,text,integer);
