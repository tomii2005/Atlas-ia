-- Reuse the shared limit. A failed second reservation rolls back the first.
create function public.elio_compare_quota(p_user uuid) returns boolean
language plpgsql security invoker set search_path=pg_catalog as $$
begin
 if public.elio_reserve_quota(p_user) is not true then return false; end if;
 if public.elio_reserve_quota(p_user) is not true then
  raise exception using errcode='EC002',message='Not enough units';
 end if;
 return true;
exception when sqlstate 'EC002' then return false;
end $$;
revoke all on function public.elio_compare_quota(uuid) from public,anon,authenticated;
grant execute on function public.elio_compare_quota(uuid) to service_role;
