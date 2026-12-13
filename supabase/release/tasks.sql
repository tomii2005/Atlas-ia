-- Release prerequisite: run once on production before deploying the new frontend.
begin;
create table public.tasks (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 title text not null check(length(title) between 1 and 250),
 project text not null default '' check(length(project)<=100),
 due date, done boolean not null default false,
 created_at timestamptz not null default now()
);
alter table public.tasks enable row level security;
revoke all on public.tasks from public,anon,authenticated;
grant select,insert,update,delete on public.tasks to authenticated;
create index tasks_owner_idx on public.tasks(user_id);
create policy tasks_select on public.tasks for select to authenticated using ((select auth.uid())=user_id);
create policy tasks_insert on public.tasks for insert to authenticated with check ((select auth.uid())=user_id);
create policy tasks_update on public.tasks for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy tasks_delete on public.tasks for delete to authenticated using ((select auth.uid())=user_id);
commit;