-- These helpers are also used by existing indexes. Keep the canonical form
-- identical for source writes, backfills and live query terms.
create or replace function search_private.compact(value text) returns text
language plpgsql immutable parallel safe set search_path='' as $$
declare result text := coalesce(value,'');
begin
  -- Precomposed Hangul syllables have no case, whitespace or compatibility mappings.
  if result collate "C" ~ '^[가-힣]+$' then
    return result;
  end if;
  if not (result is nfkc normalized) then
    result := normalize(result,NFKC);
  end if;
  result := replace(lower(result),' ','');
  if result ~ '[[:space:]]' then
    result := regexp_replace(result,'[[:space:]]+','','g');
  end if;
  return result;
end;
$$;

create or replace function search_private.plain(value text) returns text
language sql immutable parallel safe set search_path='' as $$
  select case when strpos(value,'<')=0 and strpos(value,'.')=0 and strpos(value,'://')=0 then value
    else regexp_replace(regexp_replace(coalesce(value,''),'<[^>]*>',' ','g'),
      '(https?://|www\.)[^[:space:]"<>]+',' ','gi') end;
$$;
