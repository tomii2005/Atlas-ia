-- Run only against an empty disposable PostgreSQL database via psql -f.
-- CREATE SCHEMA and CREATE ROLE are intentionally non-idempotent.
\set ON_ERROR_STOP on
begin;
create schema auth;
create role anon;
create role authenticated;
create function auth.uid() returns uuid language sql stable as
  'select current_setting(''fixture.uid'')::uuid';
create table public.memories(
  id bigint generated always as identity primary key,
  user_id uuid not null, content text not null, category text
);
grant usage on schema auth to authenticated;
grant select,insert,update,delete on public.memories to authenticated;
commit;
\ir ../supabase/release/memory-write.sql
begin;
set local role authenticated;
set local fixture.uid='00000000-0000-0000-0000-000000000001';
do $$
begin
  assert public.elio_memory_write('insert',null,null,null,'Úkol 1','work')='saved';
  assert public.elio_memory_write('insert',null,null,null,'Úkol   1','plans')='duplicate';
  assert public.elio_memory_write('update','1','Úkol 1','plans','Changed','work')='conflict';
  assert public.elio_memory_write('update','1','Úkol 1','work','Changed','plans')='saved';
  assert public.elio_memory_write('delete','1','Úkol 1','work',null,null)='conflict';
  perform set_config('fixture.uid','00000000-0000-0000-0000-000000000002',true);
  assert public.elio_memory_write('delete','1','Changed','plans',null,null)='conflict';
  assert public.elio_memory_write('insert',null,null,null,'Changed','plans')='saved';
  perform set_config('fixture.uid','00000000-0000-0000-0000-000000000001',true);
  assert public.elio_memory_write('delete','1','Changed','plans',null,null)='deleted';
  assert (select count(*)=1 from public.memories);
end;
$$;
rollback;

begin;
alter table public.memories add column created_at timestamptz not null default now();
alter table public.memories enable row level security;
create policy read_own_fixture on public.memories for select to authenticated using(user_id=auth.uid());
insert into public.memories(user_id,content,created_at)
 select ('00000000-0000-0000-0000-00000000000'||u)::uuid,
 case when i=151 then 'Schůzka skupiny '||u else 'Jiný text '||i end,
 now()-i*interval '1 minute'
 from generate_series(1,151) i cross join generate_series(1,2) u;
\ir ../supabase/release/memory-matches.sql
set local role authenticated;
set local fixture.uid='00000000-0000-0000-0000-000000000001';
do $$
begin
 assert not has_function_privilege('anon','public.elio_memory_matches(text[])','execute');
 assert (select count(*)=1 and min(content)='Schůzka skupiny 1' from public.elio_memory_matches(array['schuzka']));
 assert not exists(select from public.elio_memory_matches(array['jiny','%','.*']));
 perform set_config('fixture.uid','00000000-0000-0000-0000-000000000002',true);
 assert (select count(*)=1 and min(content)='Schůzka skupiny 2' from public.elio_memory_matches(array['schuz']));
end $$;
rollback;
