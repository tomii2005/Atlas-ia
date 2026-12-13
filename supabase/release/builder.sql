create table elio_private.builds (
 id uuid primary key default gen_random_uuid(),
 owner uuid not null references auth.users(id) on delete cascade,
 request text not null check(length(request) between 1 and 1500),
 kind text not null check(kind in ('code','analysis','undo')),
 status text not null default 'queued',
 runner text, report text, commit_id text,
 started timestamptz, created timestamptz default now()
);
alter table elio_private.builds enable row level security;
revoke all on elio_private.builds from public,anon,authenticated;
grant select,insert,update on elio_private.builds to service_role;
create unique index elio_one_build on elio_private.builds ((true)) where status in ('queued','running');
create function public.elio_build(op text, actor uuid default null, payload jsonb default '{}')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare b elio_private.builds;
begin
  if op in ('code','analysis','undo','status','cancel') and not exists
    (select from elio_private.editors where user_id=actor) then raise insufficient_privilege; end if;
  update elio_private.builds set status='expired' where (status='running' and started<now()-interval '12 minutes') or (status='queued' and created<now()-interval '24 hours');
  if op in ('code','analysis','undo') then
    insert into elio_private.builds(owner,kind,request) values(actor,op,payload->>'request')
      on conflict do nothing returning * into b;
    if not found then return '{"busy":true}'; end if;
  elsif op='claim' then
    update elio_private.builds set status='running',runner=payload->>'runner',started=now()
      where status='queued' and exists(select from elio_private.editors where user_id=owner) returning * into b;
    if not found then return '{"empty":true}';end if;
    return jsonb_build_object('id',b.id,'kind',b.kind,'request',b.request,'owner',b.owner);
  elsif op='finish' then
    update elio_private.builds set status=payload->>'status',report=left(payload->>'report',2400),commit_id=payload->>'commit'
      where id=(payload->>'id')::uuid and runner=payload->>'runner' and status='running' returning * into b;
    if not found then raise exception 'stale'; end if;
  elsif op='status' then
    select * into b from elio_private.builds where owner=actor order by created desc limit 1;
  elsif op='cancel' then
    update elio_private.builds set status='cancelled' where owner=actor and status='queued' returning * into b;
  else raise insufficient_privilege;end if;
  return jsonb_build_object('status',b.status,'kind',b.kind,'report',b.report,'commit',b.commit_id,'id',b.id);
end $$;
revoke all on function public.elio_build(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.elio_build(text,uuid,jsonb) to service_role;
