alter table search_private.semantic_sources drop constraint semantic_sources_kind_check,
  add constraint semantic_sources_kind_check check (kind in ('course','event','note','guide','document'));

-- A soft deletion is a deletion for search. Restoring the original creates a
-- new generation so that an old worker cannot reintroduce obsolete chunks.
create function search_private.sync_semantic_document() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op <> 'INSERT' then
    delete from search_private.semantic_sources where kind=tg_argv[0] and source_id=old.id;
  end if;
  if tg_op <> 'DELETE' then
    if tg_argv[0]='document' then
      if new.deleted_at is not null then return null; end if;
    end if;
    insert into search_private.semantic_sources(kind,source_id,workspace_id) values(tg_argv[0],new.id,new.workspace_id);
  end if;
  return null;
end;
$$;
revoke all on function search_private.sync_semantic_document() from public,anon,authenticated;
create trigger semantic_document_lifecycle after insert or delete on public.course_documents
  for each row execute function search_private.sync_semantic_document('document');
create trigger semantic_document_change after update of id,workspace_id,course_id,title,content,instructor_name,deleted_at on public.course_documents
  for each row when (row(old.id,old.workspace_id,old.course_id,old.title,old.content,old.instructor_name,old.deleted_at)
    is distinct from row(new.id,new.workspace_id,new.course_id,new.title,new.content,new.instructor_name,new.deleted_at))
  execute function search_private.sync_semantic_document('document');
create trigger semantic_guide_lifecycle after insert or delete on public.workspace_guide_pages
  for each row execute function search_private.sync_semantic_document('guide');
create trigger semantic_guide_change after update of id,workspace_id,title,content,editor_mode,html_source,created_by_name,updated_by_name on public.workspace_guide_pages
  for each row when (row(old.id,old.workspace_id,old.title,old.content,old.editor_mode,old.html_source,old.created_by_name,old.updated_by_name)
    is distinct from row(new.id,new.workspace_id,new.title,new.content,new.editor_mode,new.html_source,new.created_by_name,new.updated_by_name))
  execute function search_private.sync_semantic_document('guide');
insert into search_private.semantic_sources(kind,source_id,workspace_id)
  select 'document',id,workspace_id from public.course_documents where deleted_at is null
  union all select 'guide',id,workspace_id from public.workspace_guide_pages;

-- Use the same live sources and policy for readiness checks and result lookup.
create function search_private.visible_semantic_sources(p_user uuid,p_workspace uuid,p_types text[])
returns table(generation uuid,source_type text,source_id text,title text,snippet text,url text)
language sql stable security invoker set search_path='' as $$
  with allowed as materialized (
    select s.* from search_private.semantic_sources s
    where s.workspace_id=p_workspace and exists(select from public.workspace_members m
      where m.workspace_id=p_workspace and m.user_id=p_user and m.role::text in ('user','viewer','operator','admin','super_admin'))
      and (p_types is null or (case s.kind when 'course' then 'course' when 'event' then 'schedule' else 'document' end)=any(p_types))
      and (s.kind<>'guide' or (select public.personnel_access(p_workspace,p_user)))
  )
  select s.generation,'course',c.id::text,c.name,concat_ws(' · ',c.instructor_name,nullif(c.cohort,'')||'기'),'/services/course-operations/'||c.id
    from allowed s join public.courses c on s.kind='course' and s.source_id=c.id and s.workspace_id=c.workspace_id
  union all select s.generation,'schedule',e.id::text,e.title,e.event_date::text,'/calendar?date='||e.event_date
    from allowed s join public.shared_calendar_events e on s.kind='event' and s.source_id=e.id and s.workspace_id=e.workspace_id
  union all select s.generation,'document','note:'||n.id||':0',n.summary,'업무 노트','/services/tools/notes/'||n.id
    from allowed s join public.workspace_notes n on s.kind='note' and s.source_id=n.id and s.workspace_id=n.workspace_id
  union all select s.generation,'document','guide:'||g.id||':0',g.title,'안내 페이지','/services/guide-pages/'||g.id
    from allowed s join public.workspace_guide_pages g on s.kind='guide' and s.source_id=g.id and s.workspace_id=g.workspace_id
  union all select s.generation,'document','document:'||d.id||':0',d.title,'강의 문서','/services/instagram-management/documents/'||d.id
    from allowed s join public.course_documents d on s.kind='document' and s.source_id=d.id and s.workspace_id=d.workspace_id
    join public.courses c on c.id=d.course_id and c.workspace_id=d.workspace_id where d.deleted_at is null;
$$;

create or replace function public.match_search(p_user uuid,p_workspace uuid,p_model text,p_dimensions int,
  p_vector extensions.vector,p_types text[],p_limit int,p_min_similarity float8)
returns table(source_type text,source_id text,title text,snippet text,url text,similarity float8)
language sql stable security invoker set search_path='' as $$
  select s.source_type,s.source_id,s.title,s.snippet,s.url,score.similarity
    from search_private.visible_semantic_sources(p_user,p_workspace,p_types) s
    cross join lateral (select max(case when v.dimensions=p_dimensions and extensions.vector_dims(p_vector)=p_dimensions
      and extensions.vector_norm(p_vector)>0 then 1-(v.embedding operator(extensions.<=>) p_vector) end) similarity
      from search_private.semantic_vectors v where v.generation=s.generation and v.model=p_model and v.dimensions=p_dimensions) score
    where p_limit between 1 and 100 and p_min_similarity between -1 and 1 and score.similarity>=p_min_similarity
    order by score.similarity desc,s.source_type,s.source_id limit least(greatest(p_limit,0),100);
$$;
create or replace function public.search_vectors_ready(p_user uuid,p_workspace uuid,p_model text,p_dimensions int,p_types text[])
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(select from search_private.visible_semantic_sources(p_user,p_workspace,p_types) s
    join search_private.semantic_vectors v on v.generation=s.generation where v.model=p_model and v.dimensions=p_dimensions);
$$;

-- Preserve inline adjacency across formatting marks so identifiers split by
-- bold or italic markup can still be masked on the worker.
create function search_private.editor_text(node jsonb) returns text
language plpgsql immutable parallel safe set search_path='' as $$
declare children jsonb; separator text;
begin
  case jsonb_typeof(node)
    when 'string' then return node #>> '{}';
    when 'array' then children:=node; separator:=chr(10);
    when 'object' then
      case node->>'type'
        when 'text' then return node->>'text';
        when 'hardBreak' then return chr(10);
        when 'image' then return coalesce(node->>'alt',node#>>'{attrs,alt}','');
        when 'link','cta' then return node->>'label';
        when 'buttonLink' then return node#>>'{attrs,label}';
        when 'linkPreview' then return concat_ws(chr(10),node#>>'{attrs,title}',node#>>'{attrs,description}');
        when 'ordered_list','unordered_list' then return search_private.editor_text(node->'items');
        else
          children:=node->'content';
          if jsonb_typeof(children) is distinct from 'array' then return search_private.editor_text(children); end if;
          separator:=case when node->>'type' in ('paragraph','heading') then '' else chr(10) end;
      end case;
    else return '';
  end case;
  return (select string_agg(search_private.editor_text(child),separator order by pos)
    from jsonb_array_elements(children) with ordinality blocks(child,pos));
end;
$$;
revoke all on function search_private.editor_text(jsonb) from public,anon,authenticated;
grant execute on function search_private.editor_text(jsonb) to service_role;

-- Return original input only to the server worker. Rich editor attributes,
-- image paths and link destinations are excluded by the visible-text walker.
create function search_private.semantic_input(p_generation uuid)
returns table(body text,identifiers text[],format text,title text)
language sql stable security invoker set search_path='' as $$
  with target as materialized (select * from search_private.semantic_sources where generation=p_generation)
  select concat_ws(chr(10),x.name,x.course_differentiation),array[x.instructor_name,x.instructor_nickname],'text',''
    from target s join public.courses x on s.kind='course' and x.id=s.source_id and x.workspace_id=s.workspace_id
  union all select concat_ws(chr(10),x.title,x.event_date,x.notes),array[]::text[],'text',''
    from target s join public.shared_calendar_events x on s.kind='event' and x.id=s.source_id and x.workspace_id=s.workspace_id
  union all select x.search_text,array[x.author_name],'text',''
    from target s join public.workspace_notes x on s.kind='note' and x.id=s.source_id and x.workspace_id=s.workspace_id
  union all select case when g.editor_mode='html' then g.html_source else search_private.editor_text(g.content) end,
    array[g.created_by_name,g.updated_by_name],case when g.editor_mode='html' then 'html' else 'text' end,g.title
    from target s join public.workspace_guide_pages g on s.kind='guide' and g.id=s.source_id and g.workspace_id=s.workspace_id
  union all select search_private.editor_text(d.content),array[d.instructor_name], 'text',d.title
    from target s join public.course_documents d on s.kind='document' and d.id=s.source_id and d.workspace_id=s.workspace_id
    join public.courses c on c.id=d.course_id and c.workspace_id=d.workspace_id where d.deleted_at is null;
$$;
revoke all on function search_private.visible_semantic_sources(uuid,uuid,text[]), search_private.semantic_input(uuid) from public,anon,authenticated;
grant execute on function search_private.visible_semantic_sources(uuid,uuid,text[]), search_private.semantic_input(uuid) to service_role;

create function search_private.claim_semantic_generation(p_workspace uuid,p_model text,p_dimensions int,p_kinds text[])
returns table(generation uuid,token uuid)
language sql volatile security invoker set search_path='' as $$
  with candidate as materialized (
    select s.* from search_private.semantic_sources s
    where s.workspace_id=p_workspace and s.kind=any(p_kinds)
      and (s.kind<>'document' or exists(select from public.course_documents d join public.courses c
        on c.id=d.course_id and c.workspace_id=d.workspace_id where d.id=s.source_id and d.workspace_id=s.workspace_id and d.deleted_at is null))
      and length(btrim(p_model)) between 1 and 160 and p_dimensions between 1 and 16000
      and not exists(select from search_private.semantic_versions v where v.generation=s.generation and v.model=p_model and v.dimensions=p_dimensions)
      and not exists(select from search_private.semantic_leases l where l.generation=s.generation and l.model=p_model and l.dimensions=p_dimensions and l.available_at>now())
    order by s.source_id,s.kind limit 1 for update of s skip locked
  ), leased as (
    insert into search_private.semantic_leases as l(generation,model,dimensions,token,attempts,available_at)
      select c.generation,p_model,p_dimensions,gen_random_uuid(),1,now()+interval '10 minutes' from candidate c
    on conflict(generation,model,dimensions) do update set token=excluded.token, attempts=l.attempts+1, available_at=excluded.available_at
      where l.available_at<=now()
    returning l.generation,l.token

  ) select l.generation,l.token from leased l;
$$;
revoke all on function search_private.claim_semantic_generation(uuid,text,int,text[]) from public,anon,authenticated;
grant execute on function search_private.claim_semantic_generation(uuid,text,int,text[]) to service_role;

-- During a rolling deployment an older worker can only claim plain-text sources.
create or replace function public.claim_search_source(p_workspace uuid,p_model text,p_dimensions int)
returns table(generation uuid,token uuid,body text,identifiers text[])
language sql volatile security invoker set search_path='' as $$
  select c.generation,c.token,i.body,i.identifiers
  from search_private.claim_semantic_generation(p_workspace,p_model,p_dimensions,array['course','event','note']) c
  cross join lateral search_private.semantic_input(c.generation) i;
$$;
create function public.claim_search_source_v2(p_workspace uuid,p_model text,p_dimensions int)
returns table(generation uuid,token uuid,body text,identifiers text[],format text,title text)
language sql volatile security invoker set search_path='' as $$
  select c.generation,c.token,i.body,i.identifiers,i.format,i.title
  from search_private.claim_semantic_generation(p_workspace,p_model,p_dimensions,array['course','event','note','guide','document']) c
  cross join lateral search_private.semantic_input(c.generation) i;
$$;
-- A paginated read-only estimate uses the exact same source projection as the
-- worker and does not claim work or touch retry schedules.
create function public.read_search_source_batch(p_workspace uuid,p_after uuid,p_limit int)
returns table(generation uuid,kind text,body text,identifiers text[],format text,title text)
language sql stable security invoker set search_path='' as $$
  select s.generation,s.kind,i.body,i.identifiers,i.format,i.title
  from search_private.semantic_sources s cross join lateral search_private.semantic_input(s.generation) i
  where s.workspace_id=p_workspace and (p_after is null or s.generation>p_after) and p_limit between 1 and 100
  order by s.generation limit least(greatest(p_limit,0),100);
$$;
revoke all on function public.claim_search_source_v2(uuid,text,int), public.read_search_source_batch(uuid,uuid,int) from public,anon,authenticated;
grant execute on function public.claim_search_source_v2(uuid,text,int), public.read_search_source_batch(uuid,uuid,int) to service_role;
