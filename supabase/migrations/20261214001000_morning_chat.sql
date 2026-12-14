create extension if not exists pg_cron;

-- Pin delivery to the sole current owner. Future editors are not subscribers.
create table elio_private.morning_recipient(
 owner uuid primary key references auth.users(id) on delete cascade
);
insert into elio_private.morning_recipient
 select user_id from elio_private.editors where (select count(*) from elio_private.editors)=1;
do $$ begin
 if not exists(select from elio_private.morning_recipient) then raise exception 'Ambiguous recipient';end if;
end $$;

create table elio_private.morning_sent(
 owner uuid references elio_private.morning_recipient(owner) on delete cascade,
 day date, primary key(owner,day)
);
create table elio_private.release_notes(
 revision text primary key, confirmed timestamptz not null, impact text not null
);
revoke all on elio_private.morning_sent,elio_private.morning_recipient,elio_private.release_notes from public,anon,authenticated,service_role;

create function elio_private.morning_chat(at_time timestamptz default now()) returns boolean
language plpgsql security invoker set search_path=pg_catalog as $$
declare
 local_time timestamp:=at_time at time zone 'Europe/Prague';
 d date:=local_time::date;
 cutoff timestamptz:=(d+time '08:00') at time zone 'Europe/Prague';
 since_time timestamptz:=((d-1)+time '08:00') at time zone 'Europe/Prague';
 recipient uuid; thread uuid; body text; releases text; work text; checks int; problems int; sample text;
begin
 if local_time::time<time '08:00' or local_time::time>=time '12:00' then return false;end if;
 select r.owner into recipient from elio_private.morning_recipient r join elio_private.editors e on e.user_id=r.owner;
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
    when 'published' then 'Nasazeno'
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

 body:='Dobré ráno!'||E'\nPřehled od '||to_char(d-1,'DD.MM.')||' 08:00 do '||to_char(d,'DD.MM.')||' 08:00'||' (Praha).'||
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
end $$;
revoke all on function elio_private.morning_chat(timestamptz) from public,anon,authenticated,service_role;
-- UTC scheduler, local gate handles both daylight saving transitions and retries.
select cron.schedule('elio-morning-chat','0,10,30 6-10 * * *','select elio_private.morning_chat()');
