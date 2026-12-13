create schema if not exists elio_private;
create table elio_private.editors (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table elio_private.releases (
  revision bigint generated always as identity primary key,
  settings jsonb not null check(jsonb_typeof(settings)='object' and octet_length(settings::text)<=10000),
  published_at timestamptz not null default now()
);
insert into elio_private.releases(settings) values ('{}');
alter table elio_private.editors enable row level security;
alter table elio_private.releases enable row level security;
revoke all on elio_private.editors,elio_private.releases from public,anon,authenticated;
grant usage on schema elio_private to service_role;
grant select on elio_private.editors,elio_private.releases to service_role;
grant insert(settings) on elio_private.releases to service_role;

create function public.elio_revision(actor uuid, expected bigint default null, replacement jsonb default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare editor boolean; latest elio_private.releases;
begin
  select exists(select from elio_private.editors where user_id=actor) into editor;
  if replacement is not null then
    if not editor then raise insufficient_privilege; end if;
    perform pg_advisory_xact_lock(74317721);
  end if;
  select * into latest from elio_private.releases order by revision desc limit 1;
  if replacement is not null then
    if latest.revision is distinct from expected then return '{"conflict":true}'; end if;
    insert into elio_private.releases(settings) values(replacement) returning * into latest;
  end if;
  return jsonb_build_object('editor',editor,'revision',latest.revision,'settings',latest.settings,
    'previous',case when editor then (select settings from elio_private.releases where revision<latest.revision order by revision desc limit 1) end);
end $$;
revoke all on function public.elio_revision(uuid,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.elio_revision(uuid,bigint,jsonb) to service_role;
