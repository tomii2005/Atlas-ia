-- The normal chat route already has the most recent 150 rows. Rank older
-- candidates under the caller's JWT and RLS. No account identifier is accepted.
create function public.elio_memory_matches(terms text[])
returns table(content text,category text,created_at timestamptz)
language sql stable security invoker set search_path=pg_catalog
set statement_timeout='2s' as $$
 with keys as materialized (
  select distinct word from unnest(terms[1:48]) as u(word)
   where word ~ '^[a-z0-9]{3,48}$'
 ), older as (
  select m.id,m.created_at,left(m.content,3000) as content,m.category
  from public.memories m
  where m.user_id=(select auth.uid()) and exists(select 1 from keys)
  order by m.created_at desc,m.id desc offset 150
 ), hits as (
  select m.*,(
   select count(distinct k.word)
   from regexp_split_to_table(
    regexp_replace(normalize(lower(m.content),NFD),U&'[\0300-\036f]','','g'),
    '[^a-z0-9]+') as t(token)
   join keys k on t.token=k.word or
    (length(k.word)>=5 and starts_with(t.token,k.word))
  ) as score from older m
 )
 select h.content,h.category,h.created_at from hits h where h.score>0
 order by h.score desc,h.created_at desc,h.id desc limit 50
$$;
revoke all on function public.elio_memory_matches(text[]) from public,anon;
grant execute on function public.elio_memory_matches(text[]) to authenticated;
