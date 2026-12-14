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
