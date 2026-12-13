alter table elio_private.audit_runs add column resumed_at timestamptz;
grant update(resumed_at) on elio_private.audit_runs to service_role;
-- One explicitly requested recovery for the legacy failure with no provider detail.
update elio_private.builds set diagnostic='generation:manual legacy'
 where id='7dec032a-d741-4b11-ac1e-faea30f715a3' and status='failed' and diagnostic is null
 and commit_id is null and not retried and report like 'Generování selhalo.%';

create function elio_private.recoverable_audit() returns jsonb
language sql stable security invoker set search_path=pg_catalog as $$
 select jsonb_build_object('id',b.id,'area',a.area,'outcome','failed','reason','Opakování nedokončeného generování.')
 from elio_private.audit_runs a join elio_private.builds b on b.id=a.build_id
 where a.day=(now() at time zone 'Europe/Prague')::date and a.area is not null
 and a.finding='project-'||b.id::text and a.resumed_at is null
 and b.status='failed' and b.kind='code' and b.commit_id is null and not b.retried
 and b.started<now()-interval '10 minutes'
 and (b.diagnostic like 'generation:temporary %' or b.diagnostic='generation:manual legacy')
 and exists(select from elio_private.editors where user_id=b.owner)
 limit 1
$$;
revoke all on function elio_private.recoverable_audit() from public,anon,authenticated;
grant execute on function elio_private.recoverable_audit() to service_role;
do $migration$
declare
 h text:=pg_get_functiondef('public.elio_health(uuid,jsonb)'::regprocedure);
 b text:=pg_get_functiondef('public.elio_build(text,uuid,jsonb)'::regprocedure);
 hm text:=$f$jsonb_build_object('plan',elio_private.next_audits())$f$;
 bm text:=$f$elsif op='claim' and payload->>'diagnostic' like 'audit:%' then$f$;
begin
 if strpos(h,hm)=0 or strpos(b,bm)=0 then raise exception 'Unexpected runner definition';end if;
 execute replace(h,hm,$f$jsonb_build_object('plan',elio_private.next_audits(),'recovery',case when sample is not null then elio_private.recoverable_audit() end)$f$);
 execute replace(b,bm,$f$elsif op='claim' and payload->>'diagnostic' like 'audit:resume:%' then
    if coalesce(payload->>'runner','') !~ '^[0-9]+:[0-9]+$'
       or exists(select from elio_private.builds where status in ('queued','running'))
       or (select count(*) from elio_private.editors)<>1 then return '{"empty":true}';end if;
    update elio_private.builds as j set status='running',runner=payload->>'runner',started=now(),
       diagnostic='Obnovený audit',report='Nový pokus po chybě generování.'
      where j.id=(elio_private.recoverable_audit()->>'id')::uuid and j.status='failed'
       and payload->>'diagnostic'='audit:resume:'||j.id::text and j.runner is distinct from payload->>'runner'
      returning * into b;
    if not found then return '{"empty":true}';end if;
    update elio_private.audit_runs set resumed_at=now() where build_id=b.id and resumed_at is null;
    if not found then raise exception 'Recovery conflict';end if;
    return jsonb_build_object('id',b.id,'kind',b.kind,'owner',b.owner,'request',b.request,'project',true,'resumed',true);
  $f$||bm);
end
$migration$;
