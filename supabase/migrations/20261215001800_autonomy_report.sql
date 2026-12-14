-- Count each automatic project job once, including resumed attempts. No prompts or raw logs.
create function elio_private.autonomy_stats(recipient uuid, from_time timestamptz, until_time timestamptz)
returns jsonb language sql stable set search_path=pg_catalog as $$
 with jobs as (
  select b.id,b.status,b.commit_id,b.diagnostic,b.retried,a.resumed_at,
   b.status='published' and coalesce(b.commit_id ~ '^[0-9a-f]{40}$',false) verified
  from elio_private.builds b join elio_private.audit_runs a on a.build_id=b.id
  where a.area is not null and b.owner=recipient and b.kind='code'
   and b.created>=from_time and b.created<until_time
 ), totals as (
  select count(*) total,count(*) filter(where status not in ('running','queued')) finished,
   count(*) filter(where verified) published,
   count(*) filter(where status='proposed') proposed,
   count(*) filter(where status in ('failed','expired')) failed,
   count(*) filter(where status='blocked') blocked,
   count(*) filter(where status='unchanged') unchanged,
   count(*) filter(where status in ('reverted','revert_pending')) reverted,
   count(*) filter(where status='committed' or (status='published' and not verified)) unconfirmed,
   count(*) filter(where retried or resumed_at is not null) retried,
   count(*) filter(where verified and (retried or resumed_at is not null)) recovered,
   count(*) filter(where status='failed' and diagnostic like 'generation:%') generation_failures
  from jobs
 )
 select to_jsonb(totals)||jsonb_build_object('rate',round(100.0*published/nullif(finished,0),1),
 'commits',coalesce((select jsonb_agg(distinct left(commit_id,12)) from jobs where verified),'[]'::jsonb))
 from totals
$$;
revoke all on function elio_private.autonomy_stats(uuid,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function elio_private.autonomy_stats(uuid,timestamptz,timestamptz) to service_role;

create function public.elio_autonomy_report(actor uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if not exists(select 1 from elio_private.founder_account f join elio_private.editors e using(user_id)
  where f.user_id=actor) then raise insufficient_privilege;end if;
 return elio_private.autonomy_stats(actor,now()-interval '30 days',now());
end $$;
revoke all on function public.elio_autonomy_report(uuid) from public,anon,authenticated;
grant execute on function public.elio_autonomy_report(uuid) to service_role;

CREATE OR REPLACE FUNCTION elio_private.morning_chat(at_time timestamp with time zone DEFAULT now())
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
declare
 local_time timestamp:=at_time at time zone 'Europe/Prague';
 d date:=local_time::date;
 cutoff timestamptz:=(d+time '08:00') at time zone 'Europe/Prague';
 since_time timestamptz:=((d-1)+time '08:00') at time zone 'Europe/Prague';
 stats jsonb; priority jsonb; recipient uuid; thread uuid; body text; releases text; work text; checks int; problems int; sample text;
begin
 if local_time::time<time '08:00' or local_time::time>=time '12:00' then return false;end if;
 select r.owner into recipient from elio_private.morning_recipient r join elio_private.editors e on e.user_id=r.owner join elio_private.founder_account f on f.user_id=r.owner;
 if recipient is null then return false;end if;
 insert into elio_private.morning_sent values(recipient,d) on conflict do nothing;
 if not found then return false;end if;

 select count(*),count(*) filter(where not ok) into checks,problems
 from elio_private.health where checked>=since_time and checked<cutoff;
 select substring(detail from 'prošlo sad testů: [0-9]+') into sample
 from elio_private.health where checked>=since_time and checked<cutoff order by checked desc limit 1;

 select string_agg('• '||impact,E'\n' order by confirmed) into releases
 from elio_private.release_notes where confirmed>=since_time and confirmed<cutoff;
 select string_agg(line,E'\n' order by event_time desc) into work from (
  select coalesce(b.started,b.created) event_time,
   '• '||to_char(coalesce(b.started,b.created) at time zone 'Europe/Prague','DD.MM. HH24:MI')||
   case when a.build_id is null then ' · Na zadání' else ' · Automatický audit' end||
   case when a.resumed_at is not null then ' (obnovený)' else '' end||
   ' · '||case b.status
    when 'published' then case when b.commit_id ~ '^[0-9a-f]{40}$' then 'Nasazeno · '||left(b.commit_id,12) else 'Chybí identifikátor změny' end
    when 'proposed' then 'Pouze návrh, bez nasazení'
    when 'analyzed' then 'Analýza bez změny kódu'
    when 'failed' then 'Neúspěšný pokus'
    when 'blocked' then 'Zastaveno kontrolou'
    when 'committed' then 'Zapsáno do kódu, nasazení neověřeno'
    when 'reverted' then 'Změna vrácena'
    when 'unchanged' then 'Beze změny'
    when 'queued' then 'Ve frontě'
    when 'running' then 'Probíhá'
    when 'cancelled' then 'Zrušeno'
    else 'Výsledek neověřen' end||
   case when a.area is not null then ' · '||coalesce((array['chat a rozpoznávání dotazů','vyhledávání','hlas','paměť a poznámky','offline režim','Studio','soukromí','rozhraní','testy','automatizace'])[a.area+1],'aplikace') else '' end||
   case when b.status in ('published','analyzed') and b.report is not null
     then E'\nPopis modelu: '||left(regexp_replace(b.report,'[[:space:]]+',' ','g'),260)
     else '' end line
  from elio_private.builds b left join elio_private.audit_runs a on a.build_id=b.id
  where b.owner=recipient and coalesce(b.started,b.created)>=since_time and coalesce(b.started,b.created)<cutoff
  order by event_time desc limit 12
 ) recent;

 stats:=elio_private.autonomy_stats(recipient,since_time,cutoff);
 priority:=elio_private.next_audits()->0;
 body:='Dobré ráno!'||E'\nPřehled od '||to_char(d-1,'DD.MM.')||' 08:00 do '||to_char(d,'DD.MM.')||' 08:00'||' (Praha).'||
  E'\n\nAutomatický vývoj · úlohy zahájené v tomto období\n'||
  case when stats->>'total'='0' then 'Bez nových automatických úloh.'
   else format('Ověřená nasazení: %s. Dokončené úlohy: %s z %s. Pouze návrh: %s. Neúspěšné: %s. Zastavené kontrolou: %s.',
    stats->>'published',stats->>'finished',stats->>'total',stats->>'proposed',stats->>'failed',stats->>'blocked')||
    case when stats->>'generation_failures'<>'0' then E'\nSelhání při generování návrhu: '||(stats->>'generation_failures')||'.' else '' end||
    case when stats->>'retried'<>'0' then E'\nOpakované úlohy: '||(stats->>'retried')||'. Z nich nasazeno: '||(stats->>'recovered')||'.' else '' end
   end||
  case when priority is null then '' else E'\n\nDalší priorita · '||(priority->>'label')||E'\n'||coalesce(priority->>'reason','')||E'\n'||coalesce(priority->>'goal','') end||
  E'\n\nVývoj · posledních 12 úloh\n'||coalesce(work,'Žádná zaznamenaná vývojová úloha.')||
  case when releases is null then '' else E'\n\nDalší ověřené změny\n'||releases end||
  E'\n\nProvoz\n'||case when checks=0 then 'Kontroly nejsou k dispozici.' else
    format('Úspěšné kontroly: %s z %s. Počet problémů: %s.',checks-problems,checks,problems) end||
  coalesce(E'\nPoslední kontrola · '||sample||'.','');
 insert into public.conversations(user_id,title,created_at,updated_at)
 values(recipient,'E.L.IO. – ranní přehled '||to_char(d,'DD.MM.YYYY'),at_time,at_time) returning id into thread;
 insert into public.messages(user_id,conversation_id,role,content,created_at)
 values(recipient,thread,'assistant',body,at_time);
 return true;
end $function$
;
