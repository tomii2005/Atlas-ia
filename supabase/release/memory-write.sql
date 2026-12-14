-- Review and apply before publishing the matching UI. No historical data changes.
begin;
create or replace function public.elio_memory_write(
 p_action text, p_id text, p_before text, p_category_before text,
 p_content text, p_category text
) returns text language plpgsql security invoker set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  saved public.memories%rowtype;
  canonical text;
begin
  if owner_id is null or p_action is null or p_action not in ('insert','update','delete') then
    return 'error';
  end if;
  -- Serialize writes made through this function for this user only.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner_id::text, 0));
  if p_action <> 'insert' then
    select * into saved from public.memories
      where user_id=owner_id and id::text=p_id for update;
    if not found or saved.content is distinct from p_before or
       saved.category is distinct from p_category_before then
      return 'conflict';
    end if;
  end if;
  if p_action='delete' then
    delete from public.memories where user_id=owner_id and id=saved.id;
    if found then return 'deleted'; end if;
    return 'conflict';
  end if;
  if p_category is null or p_category not in ('general','work','personal','plans') then return 'error'; end if;
  canonical := btrim(regexp_replace(normalize(p_content,NFC),'[[:space:]]+',' ','g'));
  if canonical is null or canonical='' then return 'error'; end if;
  if (p_action='insert' or p_content is distinct from saved.content) and exists (
    select 1 from public.memories m where m.user_id=owner_id and
      m.id is distinct from saved.id and
      btrim(regexp_replace(normalize(m.content,NFC),'[[:space:]]+',' ','g'))=canonical
  ) then return 'duplicate'; end if;
  if p_action='insert' then
    insert into public.memories(user_id,content,category) values(owner_id,p_content,p_category);
  else
    update public.memories set content=p_content,category=p_category
      where user_id=owner_id and id=saved.id;
  end if;
  if found then return 'saved'; end if;
  return 'error';
end;
$$;
revoke all on function public.elio_memory_write(text,text,text,text,text,text) from public, anon;
grant execute on function public.elio_memory_write(text,text,text,text,text,text) to authenticated;
commit;
