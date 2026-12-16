begin;
revoke select on public.brands, public.engine_types, public.body_types, public.transmission_types, public.cars, public.catalog_vehicles from public, anon;
revoke execute on function public.catalog_snapshot() from public, anon;
do $$
declare rel text;
begin
  foreach rel in array array['brands','engine_types','body_types','transmission_types','cars'] loop
    execute format($policy$alter policy read_catalog on public.%I to authenticated using (((select auth.jwt()) -> 'app_metadata' -> 'catalog_editor') in ('true'::jsonb, 'false'::jsonb))$policy$, rel);
  end loop;
end $$;
commit;
