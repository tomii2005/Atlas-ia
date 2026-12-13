create table elio_private.chat_stats(hour timestamptz primary key, total bigint not null, errors bigint not null, elapsed bigint not null);
alter table elio_private.chat_stats enable row level security;
revoke all on elio_private.chat_stats from public,anon,authenticated;
grant select,insert,update,delete on elio_private.chat_stats to service_role;
create function public.elio_measure(ms integer, failed boolean) returns void language sql security invoker set search_path='' as $$
 insert into elio_private.chat_stats as t values(date_trunc('hour',now()),1,failed::int,ms)
 on conflict(hour) do update set total=t.total+1, errors=t.errors+excluded.errors,elapsed=t.elapsed+excluded.elapsed;
$$;
revoke all on function public.elio_measure(integer,boolean) from public,anon,authenticated;
grant execute on function public.elio_measure(integer,boolean) to service_role;
create table elio_private.health (
  checked timestamptz primary key default clock_timestamp(), ok boolean not null,
  ms integer not null check(ms>=0), detail text not null
);
alter table elio_private.health enable row level security;
revoke all on elio_private.health from public,anon,authenticated;
grant select,insert,delete on elio_private.health to service_role;
create function public.elio_health(actor uuid default null, sample jsonb default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if sample is not null then
   insert into elio_private.health(ok,ms,detail) values((sample->>'ok')::boolean,(sample->>'ms')::integer,left(sample->>'detail',320));
   delete from elio_private.chat_stats where hour<now()-interval '30 days';
   delete from elio_private.health where checked<now()-interval '30 days';
 elsif not exists(select from elio_private.editors where user_id=actor) then raise insufficient_privilege;
 end if;
 return coalesce((select to_jsonb(h) from elio_private.health h order by checked desc limit 1),'{}'::jsonb) ||
  (select jsonb_build_object('samples',count(*),'failures',count(*) filter(where not ok)) from elio_private.health where checked>now()-interval '24 hours') ||
  (select jsonb_build_object('requests',sum(total),'errors',sum(errors),'latency',round(sum(elapsed)/nullif(sum(total),0))) from elio_private.chat_stats where hour>=date_trunc('hour',now())-interval '23 hours');
end $$;
revoke all on function public.elio_health(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.elio_health(uuid,jsonb) to service_role;