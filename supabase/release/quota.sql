begin;
create schema if not exists elio_private;
create table if not exists elio_private.daily_quota(day date not null,subject text not null,used integer not null default 0 check(used>=0),primary key(day,subject));
alter table elio_private.daily_quota enable row level security;
revoke all on schema elio_private from public,anon,authenticated;
revoke all on elio_private.daily_quota from public,anon,authenticated;
create or replace function public.elio_reserve_quota(p_user uuid) returns boolean language plpgsql security invoker set search_path='' as $$
declare d date := (now() at time zone 'UTC')::date; g integer;
begin
if p_user is null then return false; end if;
insert into elio_private.daily_quota(day,subject) values(d,'global') on conflict do nothing;
select used into g from elio_private.daily_quota where day=d and subject='global' for update;
if g>=500 then return false; end if;
insert into elio_private.daily_quota(day,subject) values(d,p_user::text) on conflict do nothing;
update elio_private.daily_quota set used=used+1 where day=d and subject in ('global',p_user::text);
return true;
end $$;
revoke all on function public.elio_reserve_quota(uuid) from public,anon,authenticated;
grant usage on schema elio_private to service_role;
grant select,insert,update on elio_private.daily_quota to service_role;
grant execute on function public.elio_reserve_quota(uuid) to service_role;
commit;