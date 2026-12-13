-- Only aggregate model performance. No message bodies, identities or conversation IDs.
create table elio_private.model_perf(
 model text not null, task text not null, samples bigint not null default 0,
 success real not null default 1, elapsed real not null default 0,
 cooldown timestamptz, updated timestamptz not null default now(), primary key(model,task)
);
alter table elio_private.model_perf enable row level security;
revoke all on elio_private.model_perf from public,anon,authenticated;
grant select,insert,update on elio_private.model_perf to service_role;
create function public.elio_model_perf(category text, observation jsonb default null)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$
declare m text:=observation->>'model'; outcome text:=observation->>'outcome';
begin
 if category not in ('short','text','analysis','code','context') or category is null then raise exception 'invalid category';end if;
 if observation is not null then
  if m is null or m !~ '^[a-zA-Z0-9._-]{1,100}$' or outcome is null or outcome not in ('ok','limited','unavailable','error','invalid') then raise exception 'invalid observation';end if;
  insert into elio_private.model_perf as p(model,task,samples,success,elapsed,cooldown)
  values(m,category,1,case when outcome='ok' then 1 else 0 end,
   greatest(0,least(60000,(observation->>'ms')::int)),
   case outcome when 'limited' then now()+interval '2 minutes' when 'unavailable' then now()+interval '30 minutes'
    when 'error' then now()+interval '40 seconds' when 'invalid' then now()+interval '90 seconds' end)
  on conflict(model,task) do update set
    samples=p.samples+1,success=case when p.updated<now()-interval '24 hours' then excluded.success else 0.75*p.success+0.25*excluded.success end,
    elapsed=case when p.updated<now()-interval '24 hours' then excluded.elapsed else 0.75*p.elapsed+0.25*excluded.elapsed end,
    cooldown=excluded.cooldown,updated=now();
  return '{}'::jsonb;
 end if;
 return coalesce((select jsonb_object_agg(model,jsonb_build_object('ok',success,'ms',elapsed,'n',samples,'paused',coalesce(cooldown>now(),false)))
  from elio_private.model_perf where task=category and updated>now()-interval '24 hours'),'{}'::jsonb);
end $$;
revoke all on function public.elio_model_perf(text,jsonb) from public,anon,authenticated;
grant execute on function public.elio_model_perf(text,jsonb) to service_role;
