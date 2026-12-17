create schema if not exists extensions;
create extension if not exists vector with schema extensions;

-- This registry carries only source identities. The full texts stay with the
-- source records. A fresh generation invalidates even an in-flight worker.
create table search_private.semantic_sources (
  kind text not null check (kind in ('course','event','note')),
  source_id uuid not null,
  workspace_id uuid not null,
  generation uuid not null unique default gen_random_uuid(),
  primary key (kind,source_id)
);
create index semantic_sources_workspace on search_private.semantic_sources(workspace_id,kind);
create table search_private.semantic_versions (
  generation uuid not null references search_private.semantic_sources(generation) on delete cascade,
  model text not null check (length(btrim(model)) between 1 and 160),
  dimensions integer not null check (dimensions between 1 and 16000),
  primary key (generation,model,dimensions)
);
create table search_private.semantic_vectors (
  generation uuid not null,
  model text not null,
  dimensions integer not null,
  chunk_index integer not null,
  embedding extensions.vector not null,
  primary key (generation,model,dimensions,chunk_index),
  foreign key (generation,model,dimensions) references search_private.semantic_versions on delete cascade,
  check (extensions.vector_dims(embedding)=dimensions and extensions.vector_norm(embedding)>0)
);
alter table search_private.semantic_sources enable row level security;
alter table search_private.semantic_versions enable row level security;
alter table search_private.semantic_vectors enable row level security;
revoke all on search_private.semantic_sources, search_private.semantic_versions, search_private.semantic_vectors from public, anon, authenticated;
grant select,insert,delete on search_private.semantic_sources, search_private.semantic_versions, search_private.semantic_vectors to service_role;
-- SELECT FOR UPDATE requires the UPDATE privilege even though writes replace
-- complete versions atomically.
grant update on search_private.semantic_sources to service_role;
grant usage on schema extensions to service_role;

create function search_private.sync_semantic_source() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'INSERT' then
    delete from search_private.semantic_sources where kind=tg_argv[0] and source_id=old.id;
  end if;
  if tg_op <> 'DELETE' then
    insert into search_private.semantic_sources(kind,source_id,workspace_id) values (tg_argv[0],new.id,new.workspace_id);
  end if;
  return null;
end;
$$;
revoke all on function search_private.sync_semantic_source() from public,anon,authenticated;
do $$
declare s record;
begin
  for s in select * from (values
    ('course','courses','id,workspace_id,name,instructor_name,instructor_nickname,course_differentiation'),
    ('event','shared_calendar_events','id,workspace_id,title,event_date,notes'),
    ('note','workspace_notes','id,workspace_id,summary,search_text,author_name')
  ) as t(kind,tbl,cols) loop
    execute format('create trigger semantic_source_lifecycle after insert or delete on public.%I
      for each row execute function search_private.sync_semantic_source(%L)',s.tbl,s.kind);
    execute format('create trigger semantic_source_change after update of %s on public.%I
      for each row when (row(%s) is distinct from row(%s)) execute function search_private.sync_semantic_source(%L)',
      s.cols,s.tbl,'old.'||replace(s.cols,',',',old.'),'new.'||replace(s.cols,',',',new.'),s.kind);
    execute format('insert into search_private.semantic_sources(kind,source_id,workspace_id)
      select %L,id,workspace_id from public.%I',s.kind,s.tbl);
  end loop;
end;
$$;

create function public.save_search_vectors(p_generation uuid,p_model text,p_dimensions int,p_vectors jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  perform 1 from search_private.semantic_sources where generation=p_generation for update;
  if not found then return false; end if;
  if p_vectors is null or jsonb_typeof(p_vectors)<>'array' then raise exception 'Expected an array of vectors'; end if;
  delete from search_private.semantic_versions where generation=p_generation and model=p_model and dimensions=p_dimensions;
  insert into search_private.semantic_versions values(p_generation,p_model,p_dimensions);
  insert into search_private.semantic_vectors(generation,model,dimensions,chunk_index,embedding)
  select p_generation,p_model,p_dimensions,n-1,v::text::extensions.vector
  from jsonb_array_elements(p_vectors) with ordinality as chunk(v,n);
  return true;
end;
$$;

create function public.match_search(p_user uuid,p_workspace uuid,p_model text,p_dimensions int,
  p_vector extensions.vector,p_types text[],p_limit int,p_min_similarity float8)
returns table(source_type text,source_id text,title text,snippet text,url text,similarity float8)
language sql stable security invoker set search_path='' as $$
  with allowed as (
    select s.* from search_private.semantic_sources s
    where s.workspace_id=p_workspace and exists(select from public.workspace_members m
      where m.workspace_id=p_workspace and m.user_id=p_user and m.role::text in ('user','viewer','operator','admin','super_admin'))
      and (p_types is null or (case s.kind when 'course' then 'course' when 'event' then 'schedule' else 'document' end)=any(p_types))
  ), scores as (
    select s.kind,s.source_id,s.workspace_id,
      max(case when v.dimensions=p_dimensions and extensions.vector_dims(p_vector)=p_dimensions
        and extensions.vector_norm(p_vector)>0 then 1-(v.embedding operator(extensions.<=>) p_vector) end) similarity
    from allowed s join search_private.semantic_vectors v on v.generation=s.generation
    where v.model=p_model and v.dimensions=p_dimensions
    group by s.kind,s.source_id,s.workspace_id
  ), hits as (
    select 'course' as t,c.id::text as id,c.name as heading,concat_ws(' · ',c.instructor_name,nullif(c.cohort,'')||'기') as detail,
      '/services/course-operations/'||c.id as path,s.similarity from scores s join public.courses c
      on s.kind='course' and s.source_id=c.id and s.workspace_id=c.workspace_id
    union all
    select 'schedule',e.id::text,e.title,e.event_date::text,'/calendar?date='||e.event_date,s.similarity
      from scores s join public.shared_calendar_events e on s.kind='event' and s.source_id=e.id and s.workspace_id=e.workspace_id
    union all
    select 'document','note:'||n.id||':0',n.summary,'업무 노트','/services/tools/notes/'||n.id,s.similarity
      from scores s join public.workspace_notes n on s.kind='note' and s.source_id=n.id and s.workspace_id=n.workspace_id
  )
  select t,id,heading,detail,path,h.similarity from hits h
    where p_limit between 1 and 100 and p_min_similarity between -1 and 1 and h.similarity>=p_min_similarity
    order by h.similarity desc,t,id limit least(greatest(p_limit,0),100);
$$;
revoke all on function public.save_search_vectors(uuid,text,int,jsonb), public.match_search(uuid,uuid,text,int,extensions.vector,text[],int,float8) from public,anon,authenticated;
grant execute on function public.save_search_vectors(uuid,text,int,jsonb), public.match_search(uuid,uuid,text,int,extensions.vector,text[],int,float8) to service_role;

-- Completed model versions (including empty documents) are separate from leases.
-- A different model or dimension has its own work queue.
create table search_private.semantic_leases (
  generation uuid not null references search_private.semantic_sources(generation) on delete cascade,
  model text not null, dimensions int not null, token uuid not null,
  attempts int not null, available_at timestamptz not null,
  primary key(generation,model,dimensions)
);
alter table search_private.semantic_leases enable row level security;
revoke all on search_private.semantic_leases from public,anon,authenticated;
grant select,insert,update,delete on search_private.semantic_leases to service_role;

create function public.claim_search_source(p_workspace uuid,p_model text,p_dimensions int)
returns table(generation uuid,token uuid,body text,identifiers text[])
language sql volatile security invoker set search_path='' as $$
  with candidate as materialized (
    select s.* from search_private.semantic_sources s
    where s.workspace_id=p_workspace and length(btrim(p_model)) between 1 and 160 and p_dimensions between 1 and 16000
      and not exists(select from search_private.semantic_versions v where v.generation=s.generation and v.model=p_model and v.dimensions=p_dimensions)
      and not exists(select from search_private.semantic_leases l where l.generation=s.generation and l.model=p_model and l.dimensions=p_dimensions and l.available_at>now())
    order by s.source_id,s.kind limit 1 for update of s skip locked
  ), leased as (
    insert into search_private.semantic_leases as l(generation,model,dimensions,token,attempts,available_at)
      select c.generation,p_model,p_dimensions,gen_random_uuid(),1,now()+interval '10 minutes' from candidate c
    on conflict(generation,model,dimensions) do update set token=excluded.token, attempts=l.attempts+1, available_at=excluded.available_at
      where l.available_at<=now()
    returning l.generation,l.token
  ), contents as (
    select c.generation,concat_ws(chr(10),x.name,x.course_differentiation) body,array[x.instructor_name,x.instructor_nickname] identifiers
      from candidate c join public.courses x on c.kind='course' and c.source_id=x.id and c.workspace_id=x.workspace_id
    union all
    select c.generation,concat_ws(chr(10),x.title,x.event_date,x.notes),array[]::text[]
      from candidate c join public.shared_calendar_events x on c.kind='event' and c.source_id=x.id and c.workspace_id=x.workspace_id
    union all
    select c.generation,x.search_text,array[x.author_name]
      from candidate c join public.workspace_notes x on c.kind='note' and c.source_id=x.id and c.workspace_id=x.workspace_id
  ) select l.generation,l.token,contents.body,contents.identifiers from leased l join contents using(generation);
$$;
create function public.defer_search_source(p_token uuid) returns void
language sql volatile security invoker set search_path='' as $$
  update search_private.semantic_leases set available_at=now()+interval '1 minute'*power(2,least(attempts,10))
    where token=p_token;
$$;
revoke all on function public.claim_search_source(uuid,text,int), public.defer_search_source(uuid) from public,anon,authenticated;
grant execute on function public.claim_search_source(uuid,text,int), public.defer_search_source(uuid) to service_role;

create function public.search_vectors_ready(p_user uuid,p_workspace uuid,p_model text,p_dimensions int,p_types text[])
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(select from public.workspace_members m join search_private.semantic_sources s on s.workspace_id=m.workspace_id
    join search_private.semantic_vectors v on v.generation=s.generation
    where m.user_id=p_user and m.workspace_id=p_workspace and m.role::text in ('user','viewer','operator','admin','super_admin')
      and v.model=p_model and v.dimensions=p_dimensions and (p_types is null or
        (case s.kind when 'course' then 'course' when 'event' then 'schedule' else 'document' end)=any(p_types)));
$$;
revoke all on function public.search_vectors_ready(uuid,uuid,text,int,text[]) from public,anon,authenticated;
grant execute on function public.search_vectors_ready(uuid,uuid,text,int,text[]) to service_role;
