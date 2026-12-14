-- Bind the installation to its sole existing editor. Never accept a client-supplied identity.
create table elio_private.founder_account (
 singleton boolean primary key default true check(singleton),
 user_id uuid not null unique references auth.users(id) on delete cascade
);
alter table elio_private.founder_account enable row level security;
revoke all on elio_private.founder_account from public, anon, authenticated;
grant select on elio_private.founder_account to service_role;
do $$
declare account uuid;
begin
 select user_id into strict account from elio_private.editors;
 insert into elio_private.founder_account(user_id) values(account);
end $$;

CREATE OR REPLACE FUNCTION public.elio_revision(actor uuid, expected bigint DEFAULT NULL::bigint, replacement jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
  return jsonb_build_object('editor',editor,'founder',editor and exists(select 1 from elio_private.founder_account where user_id=actor),'revision',latest.revision,'settings',latest.settings,
    'previous',case when editor then (select settings from elio_private.releases where revision<latest.revision order by revision desc limit 1) end);
end $function$
;
