-- One bucket per backend revision and hour. No message content, account IDs or IPs.
create table elio_private.release_hours(
 revision text not null check (revision ~ '^[0-9a-f]{40}$'),
 bucket timestamptz not null,
 first_at timestamptz not null default now(),
 requests bigint not null, failures bigint not null, success_ms bigint not null,
 primary key(revision,bucket)
);
alter table elio_private.release_hours enable row level security;
revoke all on elio_private.release_hours from public,anon,authenticated;
create index release_hours_recent on elio_private.release_hours(bucket);

create function public.elio_track_release(rev text, duration_ms integer, http_status integer)
returns void language plpgsql security definer set search_path=pg_catalog as $$
begin
 perform public.elio_measure(duration_ms,http_status>=400);
 if http_status between 400 and 499 then return; end if;
 begin
  insert into elio_private.release_hours as h(revision,bucket,requests,failures,success_ms)
  values(rev,date_trunc('hour',now()),1,(http_status>=500)::int,
         case when http_status<400 then greatest(0,duration_ms) else 0 end)
  on conflict(revision,bucket) do update set requests=h.requests+1,
   failures=h.failures+excluded.failures,success_ms=h.success_ms+excluded.success_ms;
  delete from elio_private.release_hours where bucket<now()-interval '30 days';
 exception when check_violation then null;
 end;
end $$;
revoke execute on function public.elio_track_release(text,integer,integer) from public,anon,authenticated;
grant execute on function public.elio_track_release(text,integer,integer) to service_role;

create function elio_private.release_signal(n bigint,f bigint,ms numeric,pn bigint,pf bigint,pms numeric)
returns text language sql immutable set search_path=pg_catalog as $$
 select case
  when coalesce(n,0)<20 or coalesce(pn,0)<20 then 'insufficient'
  when f>=2 and f::numeric/n-pf::numeric/pn>=0.05 then 'errors'
  when n-f>=20 and pn-pf>=20 and ms>=pms*1.2 and ms-pms>=1000 then 'slower'
  when pf>=2 and pf::numeric/pn-f::numeric/n>=0.05 then 'fewer_errors'
  when n-f>=20 and pn-pf>=20 and ms<=pms*0.8 and pms-ms>=1000 then 'faster'
  else 'no_signal' end
$$;
revoke execute on function elio_private.release_signal(bigint,bigint,numeric,bigint,bigint,numeric) from public,anon,authenticated;
grant execute on function elio_private.release_signal(bigint,bigint,numeric,bigint,bigint,numeric) to service_role;

create function public.elio_release_report()
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 with versions as (
  select revision, sum(requests)::bigint n,sum(failures)::bigint f,
   round(sum(success_ms)/nullif(sum(requests-failures),0)) ms,
   row_number() over(order by min(first_at) desc,revision) pos
  from elio_private.release_hours where bucket>=now()-interval '30 days'
  group by revision
 ), pair as (
  select c.n,c.f,c.ms,b.n pn,b.f pf,b.ms pms
  from versions c left join versions b on b.pos=2 where c.pos=1
 )
 select jsonb_build_object('signal',coalesce((select elio_private.release_signal(n,f,ms,pn,pf,pms) from pair),'insufficient'),
 'versions',coalesce((select jsonb_agg(jsonb_build_object('sha',left(revision,12),'requests',n,'errors',f,'ms',ms) order by pos)
 from versions where pos<=2),'[]'::jsonb))
$$;
revoke execute on function public.elio_release_report() from public,anon,authenticated;
grant execute on function public.elio_release_report() to service_role;

CREATE OR REPLACE FUNCTION elio_private.next_audits()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog'
AS $function$
with clock as (select (now() at time zone 'Europe/Prague')::date as today),
signals as (
 select (select count(*) from elio_private.health where not ok and checked>now()-interval '24 hours') incidents,
 public.elio_release_report() impact,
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
 select area,label,day,status,coalesce(today-day,10) age,impact,
 case
  when day is not null and today-day>=14 then 5
  when area=8 and incidents>=2 then 4
  when area=1 and impact->>'signal' in ('errors','slower') then 3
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
  when 3 then case impact->>'signal'
    when 'errors' then 'Poslední měřená verze má nejméně o 5 procentních bodů vyšší podíl chyb serveru.'
    when 'slower' then 'Průměrná odezva úspěšných odpovědí vzrostla alespoň o 20 % a 1 sekundu.'
    else 'Nejméně dvě chyby chatu a chybovost alespoň 10 % za 24 hodin.' end
  when 2 then 'Průměrná odpověď přesahuje 12 sekund.'
  when 1 then 'Minulý pokus se nezdařil nebo byl vrácen.'
  else case when day is null then 'První plánovaná kontrola oblasti.' else 'Pravidelná kontrola podle doby od posledního auditu.' end
 end reason from ranked order by priority desc,age desc,area limit 3
)
select coalesce(jsonb_agg(jsonb_build_object('area',area,'label',label,'reason',reason,'last',day,'outcome',status,'impact',impact,'goal',(array[
  'Zvýšit počet správně rozpoznaných záměrů bez ztráty dosavadních shod.',
  'Ověřit změnu chybovosti a doby odpovědi na srovnatelných požadavcích.',
  'Ověřit dokončení hlasového cyklu a bezpečné zastavení mikrofonu.',
  'Ověřit vybavení správné položky i vypnutí paměti bez úniku dat mezi účty.',
  'Ověřit načtení po aktualizaci a při výpadku připojení.',
  'Prokázat nový výsledek na testovacím vstupu bez duplicitních nástrojů.',
  'Ověřit oddělení účtů a zamítnutí neoprávněného požadavku.',
  'Ověřit ovladatelnost na mobilu a klávesnicí bez překrytých prvků.',
  'Ověřit zachycení vadné změny a shodu nasazené verze.',
  'Ověřit zastavení duplicity a dokončení oprávněné nové úlohy.'
  ])[area+1])
 order by priority desc,age desc,area),'[]'::jsonb) from shortlist
$function$
;
