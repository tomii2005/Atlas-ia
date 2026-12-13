alter table elio_private.audit_runs add column area smallint check (area between 0 and 9);
create index elio_audit_area_day on elio_private.audit_runs(area,day desc);

-- Read aggregate counters and outcome codes only. No chat or user content.
create function elio_private.next_audits() returns jsonb
language sql stable security invoker set search_path=pg_catalog as $plan$
with clock as (select (now() at time zone 'Europe/Prague')::date as today),
signals as (
 select (select count(*) from elio_private.health where not ok and checked>now()-interval '24 hours') incidents,
 sum(total) requests,sum(errors) errors,sum(elapsed)/nullif(sum(total),0) latency
 from elio_private.chat_stats where hour>=date_trunc('hour',now())-interval '23 hours'
), latest as (
 select distinct on (a.area) a.area,a.day,b.status
 from elio_private.audit_runs a join elio_private.builds b on b.id=a.build_id
 where a.area is not null order by a.area,a.day desc
), topics as (
 select (ordinality-1)::int area,label from unnest(array[
 'Chat a porozumění','Server a vyhledávání','Hlas','Paměť, úkoly a poznámky',
 'Instalace a offline režim','Studio a navigace','Účet a soukromí',
 'Rozhraní a přístupnost','Testy a nasazení','Automatizace vývoje'
 ]) with ordinality t(label,ordinality)
), ranked as (
 select area,label,day,status,coalesce(today-day,10) age,
 case
  when day is not null and today-day>=14 then 5
  when area=8 and incidents>=2 then 4
  when area=1 and errors>=2 and errors>=requests*0.10 then 3
  when area=1 and requests>=5 and latency>12000 then 2
  when status in ('failed','expired','reverted','blocked') and today-day<=10 then 1
  else 0 end priority
 from topics left join latest using(area) cross join clock cross join signals
 where day is null or today-day>=case when status in ('proposed','committed','revert_pending') then 10 else 2 end
), shortlist as (
 select *,case priority
  when 5 then 'Oblast čeká na kontrolu nejméně 14 dní.'
  when 4 then 'Nejméně dvě neúspěšné provozní kontroly za 24 hodin.'
  when 3 then 'Nejméně dvě chyby chatu a chybovost alespoň 10 % za 24 hodin.'
  when 2 then 'Průměrná odpověď přesahuje 12 sekund.'
  when 1 then 'Minulý pokus se nezdařil nebo byl vrácen.'
  else case when day is null then 'První plánovaná kontrola oblasti.' else 'Pravidelná kontrola podle doby od posledního auditu.' end
 end reason from ranked order by priority desc,age desc,area limit 3
)
select coalesce(jsonb_agg(jsonb_build_object('area',area,'label',label,'reason',reason,'last',day,'outcome',status)
 order by priority desc,age desc,area),'[]'::jsonb) from shortlist
$plan$;
revoke all on function elio_private.next_audits() from public,anon,authenticated;
grant execute on function elio_private.next_audits() to service_role;

do $migration$
declare
 h text:=pg_get_functiondef('public.elio_health(uuid,jsonb)'::regprocedure);
 b text:=pg_get_functiondef('public.elio_build(text,uuid,jsonb)'::regprocedure);
 hm text:='return coalesce((select to_jsonb(h) from elio_private.health';
 bm text:=$f$if payload->>'diagnostic'='audit:project-v1' then$f$;
 ins text:=$f$insert into elio_private.audit_runs values((now() at time zone 'Europe/Prague')::date,'project-'||b.id::text,b.id);$f$;
begin
 if strpos(h,hm)=0 or strpos(b,bm)=0 or strpos(b,ins)=0 then raise exception 'Unexpected audit definition';end if;
 execute replace(h,hm,$f$return jsonb_build_object('plan',elio_private.next_audits()) || coalesce((select to_jsonb(h) from elio_private.health$f$);
 b:=replace(b,bm,$f$if payload->>'diagnostic'='audit:project-v1' or payload->>'diagnostic' ~ '^audit:project-v2:[0-9]$' then
      if payload->>'diagnostic' like 'audit:project-v2:%' and
        (elio_private.next_audits() #>> '{0,area}') is distinct from right(payload->>'diagnostic',1)
        then return '{"empty":true}';end if;$f$);
 b:=replace(b,ins,$f$
      if payload->>'diagnostic' like 'audit:project-v2:%' then
        update elio_private.builds set request='Automatická kontrola · '||(elio_private.next_audits() #>> '{0,label}')||' · '||(elio_private.next_audits() #>> '{0,reason}')
          where id=b.id returning * into b;
        insert into elio_private.audit_runs values((now() at time zone 'Europe/Prague')::date,'project-'||b.id::text,b.id,right(payload->>'diagnostic',1)::smallint);
      else
        $f$||ins||$f$
      end if;$f$);
 execute b;
end
$migration$;
