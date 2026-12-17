-- Index visible contract text. Documents may contain inline links and image
-- attributes. Only descend through content nodes, never through attributes.
create function search_private.contract_text(node jsonb) returns text
language plpgsql immutable parallel safe set search_path = '' as $$
begin
  case jsonb_typeof(node)
    when 'array' then
      return (select string_agg(search_private.contract_text(child),' ' order by pos)
              from jsonb_array_elements(node) with ordinality x(child,pos));
    when 'string' then return node #>> '{}';
    when 'object' then
      case node->>'type'
        when 'text' then return node->>'text';
        when 'ordered_list','unordered_list' then return search_private.contract_text(node->'items');
        when 'link','cta' then return node->>'label';
        when 'image' then return node->>'alt';
        else return search_private.contract_text(node->'content');
      end case;
    else return '';
  end case;
end $$;
revoke all on function search_private.contract_text(jsonb) from public, anon, authenticated;

alter table search_private.chunks drop constraint chunks_kind_check,
  add constraint chunks_kind_check check(kind in ('guide','document','note','free','contract','trip'));

create or replace function search_private.source_chunks(k text, parent uuid) returns setof search_private.chunks
language plpgsql stable security invoker set search_path = '' as $$
declare w uuid; heading text; body text;
begin
  if k='free' then
    return query
    select c.workspace_id,k,c.id,n::integer,0,search_private.plain(a->>'username'),
      search_private.compact(search_private.plain(concat_ws(' ',a->>'username',a->>'email',
        regexp_replace(a->>'phone','[^0-9]','','g'))))
    from public.course_free_students f join public.courses c on c.id=f.course_id
      cross join lateral jsonb_array_elements(f.rows) with ordinality as applicant(a,n)
    where f.course_id=parent;
    return;
  elsif k='guide' then
    select workspace_id,title,case when editor_mode='html' then html_source else content::text end
      into w,heading,body from public.workspace_guide_pages where id=parent;
  elsif k='document' then
    select workspace_id,title,content::text into w,heading,body
      from public.course_documents where id=parent and deleted_at is null;
  elsif k='contract' then
    select d.workspace_id,d.title,concat_ws(' ','계약서',d.instructor_name,d.lecture_name,d.template_name,
      search_private.contract_text(d.rendered_content)) into w,heading,body
    from public.instructor_contracts d where d.id=parent;
  elsif k='trip' then
    select d.workspace_id,d.title,concat_ws(' ','출장보고서',d.author_name,d.final_cost::text,
      d.document->>'name',d.document->>'destination',d.document->>'from',d.document->>'until',
      d.document->>'writtenOn',d.document->>'companions',d.document->>'instructor',
      d.document->>'purpose',d.document->>'otherPurpose',
      case when d.payment_completed then '지급완료' else '미지급' end,
      (select string_agg(r->>'label',' ') from jsonb_array_elements(d.document->'receipts') r))
      into w,heading,body from public.business_trip_reports d where d.id=parent;
  elsif k='note' then
    select workspace_id,summary,search_text into w,heading,body from public.workspace_notes where id=parent;
  end if;
  if w is null then return; end if;
  heading := search_private.plain(heading);
  body := search_private.compact(search_private.plain(body));
  return query
  select w,k,parent,0,n,heading,search_private.compact(heading) || ' ' || substr(body,1+n*1024,1174)
  from generate_series(0,greatest(0,(length(body)-1)/1024)) n;
end;
$$;

create trigger search_contract after insert or update or delete on public.instructor_contracts
  for each row execute function search_private.sync_source('contract','id');
create trigger search_trip after insert or update or delete on public.business_trip_reports
  for each row execute function search_private.sync_source('trip','id');
do $$ declare r record; begin
  for r in select 'contract' k,id from public.instructor_contracts
    union all select 'trip',id from public.business_trip_reports
  loop perform search_private.refresh_source(r.k,r.id); end loop;
end $$;

create or replace function search_private.reconcile() returns void
language plpgsql security definer set search_path = '' as $$
declare src record; r record; good boolean;
begin
  for src in select * from (values
    ('free','course_free_students','course_id'),('document','course_documents','id'),
    ('guide','workspace_guide_pages','id'),('note','workspace_notes','id'),
    ('contract','instructor_contracts','id'),('trip','business_trip_reports','id')
  ) sources(kind,tbl,col) loop
    for r in execute format('select %I id from public.%I order by 1 for share skip locked',src.col,src.tbl) loop
      with expected as materialized (select * from search_private.source_chunks(src.kind,r.id)),
        actual as materialized (select * from search_private.chunks where kind=src.kind and parent_id=r.id)
      select not exists((select * from expected except select * from actual)
                union all (select * from actual except select * from expected)) into good;
      if not good then perform search_private.refresh_source(src.kind,r.id); end if;
    end loop;
    execute format('delete from search_private.chunks k where kind=$1 and not exists
      (select from public.%I s where s.%I=k.parent_id)',src.tbl,src.col) using src.kind;
  end loop;
end;
$$;

create function search_private.operational_hits(ws uuid, query text, types text[], max_hits integer)
returns table(source_type text, source_id text, title text, snippet text, url text, score integer)
language sql stable security invoker set search_path = '' as $$
  with q as (
    select case when query ~ '^[0-9]{1,3}(,[0-9]{3})+원?$' then regexp_replace(query,'[^0-9]','','g')
      else search_private.compact(query) end term
  ), operations(t,id,heading,detail,path,keywords) as (
    select 'schedule','draft:'||d.id,d.topic,
      concat_ws(' · ','예비 강의',nullif(d.instructor_name,''),d.scheduled_date),
      '/services/course-schedule-planner?draft='||d.id,
      search_private.compact(search_private.plain(concat_ws(' ','예비 강의',d.topic,d.instructor_name,d.memo,d.scheduled_date)))
    from public.course_schedule_drafts d where d.workspace_id=ws and (types is null or 'schedule'=any(types))
    union all
    select 'course_info','wbs:'||w.course_id||':'||(case when a->>'id' ~ '^[A-Za-z0-9_-]{1,120}$' then a->>'id' else '#'||n end),a->>'title',
      concat_ws(' · ',c.name,nullif(a->>'owner',''),nullif(a->>'dueDate','')),
      '/services/course-wbs?courseId='||c.id||(case when a->>'id' ~ '^[A-Za-z0-9_-]{1,120}$' then '&task='||(a->>'id') else '' end),
      search_private.compact(search_private.plain(concat_ws(' ','WBS',a->>'title',a->>'owner',a->>'stakeholders',
        a->>'description',a->>'startDate',a->>'dueDate',c.name,c.instructor_name)))
    from public.course_wbs w join public.courses c on c.id=w.course_id and c.workspace_id=w.workspace_id
      cross join lateral jsonb_array_elements(w.items) with ordinality x(a,n)
    where w.workspace_id=ws and nullif(a->>'title','') is not null and (types is null or 'course_info'=any(types))
    union all
    select 'document',k.kind||':'||k.parent_id,k.title,
      case k.kind when 'trip' then concat_ws(' · ','출장보고서',t.author_name)
        else concat_ws(' · ','계약서',d.instructor_name) end,
      case k.kind when 'trip' then '/services/business-trip-reports/'||k.parent_id else '/services/contracts/'||k.parent_id end,
      k.keywords
    from search_private.chunks k
      left join public.business_trip_reports t on k.kind='trip' and t.id=k.parent_id and t.workspace_id=ws
      left join public.instructor_contracts d on k.kind='contract' and d.id=k.parent_id and d.workspace_id=ws
    where k.workspace_id=ws and k.kind in ('contract','trip') and (t.id is not null or d.id is not null)
      and (types is null or 'document'=any(types))
  ), hits as (
    select t,id,heading,detail,path,case when lower(btrim(heading))=lower(btrim(query)) then 110
      when search_private.compact(heading)=term then 105 when strpos(search_private.compact(heading),term)>0 then 85 else 65 end priority
    from operations cross join q where term<>'' and keywords like search_private.like_fragment(term)
  )
  select distinct t,id,heading,detail,path,priority from hits order by priority desc,heading,id limit max_hits
$$;
revoke all on function search_private.operational_hits(uuid,text,text[],integer) from public,anon,authenticated;
grant execute on function search_private.operational_hits(uuid,text,text[],integer) to service_role;

create or replace function public.run_dashboard_search(p_user uuid, p_workspace uuid, p_query text, p_types text[], p_limit int, p_links jsonb)
returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
declare ws uuid; viewer_role text; hits jsonb;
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
    with intents as (
      select col,label,subject,cohort
      from jsonb_to_recordset(p_links) i(col text,label text,subject text,cohort text)
      where (p_types is null or 'link'=any(p_types)) and nullif(subject,'') is not null and
        col in ('free_kakao_room_1_link','free_kakao_room_2_link','basic_payment_page_link','payment_link',
        'landing_page_link','communication_room_link','course_viewing_link','free_gift_link','pre_question_form_link',
        'inquiry_link','course_canva_link','course_materials_link','free_gift_folder_link','paid_kakao_room_link')
    ), link_rows as (
      select 'link'::text source_type,c.id||':'||i.col source_id,c.name||' · '||i.label title,
        concat_ws(' · ',nullif(c.instructor_name,''),nullif(regexp_replace(c.cohort,'기$',''),'')||'기',
          case when nullif(trim(to_jsonb(c)->>i.col),'') is null then '링크 미등록' end) snippet,
        '/services/course-operations/'||c.id||'#course-links' url,95 score,
        (c.free_webinar_at at time zone 'Asia/Seoul')::date-(now() at time zone 'Asia/Seoul')::date days
      from intents i join public.courses c on c.workspace_id=ws
      where (nullif(i.cohort,'') is null or regexp_replace(c.cohort,'기$','')||'기'=i.cohort)
        and exists(select from unnest(array[c.name,c.instructor_name,c.instructor_nickname]) n
          where strpos(search_private.compact(n),search_private.compact(i.subject))>0)
    ), combined as (
      select to_jsonb(l)-'days' hit,1 batch,row_number() over(order by
        case when days>=0 then 0 when days<0 then 1 else 2 end,abs(days),source_id) pos from link_rows l
      union all
      select to_jsonb(k)-'ordinality',2,ordinality
      from public.search_dashboard_keywords(p_user,ws,p_query,p_types,p_limit) with ordinality k
      union all
      select to_jsonb(o)-'ordinality',3,ordinality
      from search_private.operational_hits(ws,p_query,p_types,p_limit) with ordinality o
    ), unique_hits as (
      select distinct on (hit->>'source_type',hit->>'source_id') hit,batch,pos
      from combined order by hit->>'source_type',hit->>'source_id',(hit->>'score')::int desc,batch,pos
    ), ranked as (
      select * from unique_hits order by (hit->>'score')::int desc,batch,pos limit p_limit
    )
    select coalesce(jsonb_agg(hit order by (hit->>'score')::int desc,batch,pos),'[]') into hits from ranked;
  end if;
  return jsonb_build_object('status',200,'workspace_id',ws,'role',viewer_role,'results',hits);
end;
$$;
