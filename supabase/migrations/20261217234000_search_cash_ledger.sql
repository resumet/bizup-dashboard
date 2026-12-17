-- Only the caller's ordinary, RLS-filtered ledger rows enter this search.
-- The pure text projection can reuse private redaction without exposing that schema.
create function ledger_private.search_label(value text) returns text
language sql immutable parallel safe security definer set search_path='' as $$
  select btrim(regexp_replace(
    regexp_replace(search_private.webinar_search_text(value),'[0-9]{2,6}(-[0-9]{2,8}){2,}|[0-9]{9,}',' ','g'),
    '[[:space:]]+',' ','g'));
$$;
revoke all on function ledger_private.search_label(text) from public,anon;
grant execute on function ledger_private.search_label(text) to authenticated;

create function public.search_cash_ledger_entries(p_workspace uuid,p_query text,p_limit int)
returns table(source_type text,source_id text,title text,snippet text,url text,score int)
language plpgsql stable security invoker set search_path='' set plan_cache_mode='force_custom_plan' as $$
declare phrase text; terms text[]; compact_phrase text;
begin
  if auth.uid() is null or p_workspace is null or p_limit is null or p_limit not between 1 and 100
     or p_query is null or char_length(btrim(p_query)) not between 1 and 150 then return; end if;
  phrase:=lower(btrim(normalize(p_query,NFKC)));
  phrase:=regexp_replace(phrase,'([0-9])\s+원(\s|$)','\1원\2','g');
  phrase:=regexp_replace(phrase,'(^|\s)([0-9]{4})\s*[년./-]\s*([0-9]{1,2})\s*[월./-]\s*([0-9]{1,2})[일.]?(\s|$)','\1\2-\3-\4\5','g');
  select array_agg(case when t ~ '^[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}$' then
    split_part(t,'-',1)||'-'||lpad(split_part(t,'-',2),2,'0')||'-'||lpad(split_part(t,'-',3),2,'0') else t end)
    into terms from regexp_split_to_table(phrase,'[[:space:]]+') as t;
  compact_phrase:=regexp_replace(phrase,'[[:space:]]+','','g');
  return query
  with data as materialized (
    select e.id,e.entry_number,e.amount,e.entry_date,
      case e.kind when 'income' then '입금' else '지출' end category,
      ledger_private.search_label(e.title) heading,ledger_private.search_label(e.note) note_text,
      ledger_private.search_label(p.name) party,ledger_private.search_label(c.name) course,
      ledger_private.search_label(c.instructor_name) instructor
    from public.cash_ledger_entries e
    join public.cash_ledger_parties p on p.id=e.party_id and p.workspace_id=e.workspace_id
    left join public.courses c on c.id=e.course_id and c.workspace_id=e.workspace_id
    where e.workspace_id=p_workspace
  ), matches as (
    select d.*,case when lower(btrim(heading))=phrase then 110
      when lower(regexp_replace(heading,'[[:space:]]+','','g'))=compact_phrase then 105
      when strpos(lower(regexp_replace(heading,'[[:space:]]+','','g')),compact_phrase)>0 then 85 else 65 end priority
    from data d
    cross join lateral (select lower(regexp_replace(concat_ws(chr(31),'입출금장부',category,
      case category when '입금' then '수입' else '출금' end,heading,note_text,party,course,instructor),'[[:space:]]+','','g')) body) k
    where not exists(select from unnest(terms) t where not (
      case when t ~ '^([0-9]+|[0-9]{1,3}(,[0-9]{3})+)원?$' then replace(rtrim(t,'원'),',','')=d.amount::text
        when t ~ '^#[0-9]+$' then substr(t,2)=d.entry_number::text
        when t ~ '^[0-9]+번$' then rtrim(t,'번')=d.entry_number::text
        when t ~ '^[0-9]{4}-[0-9]{2}(-[0-9]{2})?$' then starts_with(d.entry_date::text,t)
        else strpos(k.body,t)>0 end))
  )
  select 'ledger'::text,'ledger:'||m.id,coalesce(nullif(m.heading,''),'입출금 내역'),
    concat_ws(' · ',m.entry_date::text,m.category,to_char(m.amount,'FM999,999,999,999,990')||'원',nullif(m.party,''),nullif(m.course,'')),
    '/services/cash-ledger?entry='||m.id,m.priority
  from matches m order by m.priority desc,m.entry_date desc,m.entry_number desc,m.id limit p_limit;
end;
$$;
revoke all on function public.search_cash_ledger_entries(uuid,text,int) from public,anon,service_role;
grant execute on function public.search_cash_ledger_entries(uuid,text,int) to authenticated;
notify pgrst,'reload schema';
