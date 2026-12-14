-- Allow the model probe summary and the test suite summary in the same record.
do $migration$
declare
 source text:=pg_get_functiondef('public.elio_health(uuid,jsonb)'::regprocedure);
 old_limit text:=$f$left(sample->>'detail',320)$f$;
begin
 if strpos(source,old_limit)=0 then raise exception 'Unexpected health definition';end if;
 execute replace(source,old_limit,$f$left(sample->>'detail',768)$f$);
end
$migration$;

