-- Only the existing service-only monitor can confirm a delayed publication.
do $migration$
declare
  fn regprocedure := 'public.elio_health(uuid,jsonb)'::regprocedure;
  src text := pg_get_functiondef(fn);
  marker text := 'if sample is not null then';
begin
  if array_length(string_to_array(src,marker),1) is distinct from 2 or
     strpos(src,'verified_release')>0 or has_function_privilege('anon',fn,'EXECUTE')
     or has_function_privilege('authenticated',fn,'EXECUTE') then
    raise exception 'Unexpected health function definition or permissions';
  end if;
  execute replace(src,marker,marker||$patch$
   -- verified_release
   if actor is null and sample->'ok'='true'::jsonb
      and sample#>>'{confirmed,sha}' ~ '^[0-9a-f]{40}$' then
     update elio_private.builds b
       set status=case when b.status='committed' then 'published' else 'reverted' end,
           diagnostic=case when b.status='committed' then 'Zveřejnění dodatečně ověřeno na webu.'
                       else 'Obnovená verze dodatečně ověřena na webu.' end
       where b.commit_id=sample#>>'{confirmed,sha}'
       and ((b.status='committed' and sample#>>'{confirmed,kind}'='publish'
             and b.id::text=sample#>>'{confirmed,id}')
         or (b.status='revert_pending' and sample#>>'{confirmed,kind}'='restore'));
   end if;
$patch$);
end
$migration$;
