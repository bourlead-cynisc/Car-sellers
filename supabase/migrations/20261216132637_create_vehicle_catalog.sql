create table public.brands (
  id integer generated always as identity primary key,
  name text not null check (char_length(btrim(name)) between 1 and 120)
);
create table public.engine_types (like public.brands including all);
create table public.body_types (like public.brands including all);
create table public.transmission_types (like public.brands including all);
create table public.cars (
  id integer generated always as identity primary key,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  brand_id integer not null references public.brands(id) on delete restrict,
  engine_type_id integer not null references public.engine_types(id) on delete restrict,
  transmission_type_id integer not null references public.transmission_types(id) on delete restrict,
  body_type_id integer not null references public.body_types(id) on delete restrict,
  year integer check (year between 1886 and 2100),
  price numeric(14,2) check (price between 0 and 999999999999.99),
  volume numeric(5,2) check (volume between 0.01 and 999.99)
);
create index cars_brand_idx on public.cars(brand_id);
create index cars_engine_idx on public.cars(engine_type_id);
create index cars_transmission_idx on public.cars(transmission_type_id);
create index cars_body_idx on public.cars(body_type_id);

do $setup$
declare
  rel text;
  allowed constant text := $rule$ ((select auth.jwt()) -> 'app_metadata' -> 'catalog_editor') = 'true'::jsonb $rule$;
begin
  foreach rel in array array['brands','engine_types','body_types','transmission_types','cars'] loop
    if rel <> 'cars' then
      execute format('create unique index on public.%I (lower(btrim(name)))', rel);
    end if;
    execute format('alter table public.%I enable row level security', rel);
    execute format('revoke all on public.%I from public, anon, authenticated', rel);
    execute format('grant select on public.%I to anon, authenticated', rel);
    execute format('grant insert, delete on public.%I to authenticated', rel);
    execute format('create policy read_catalog on public.%I for select to anon, authenticated using (true)', rel);
    execute format('create policy insert_catalog on public.%I for insert to authenticated with check (%s)', rel, allowed);
    execute format('create policy delete_catalog on public.%I for delete to authenticated using (%s)', rel, allowed);
  end loop;
end
$setup$;

-- A stable API name keeps clients working after an SQL table rename.
create view public.catalog_vehicles with (security_invoker = true) as select * from public.cars;
revoke all on public.catalog_vehicles from public, anon, authenticated;
grant select on public.catalog_vehicles to anon, authenticated;
grant insert, delete on public.catalog_vehicles to authenticated;

-- One consistent snapshot for all five relations.
create function public.catalog_snapshot() returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'brands', coalesce((select jsonb_agg(b order by id) from public.brands b), '[]'),
    'engine_types', coalesce((select jsonb_agg(e order by id) from public.engine_types e), '[]'),
    'transmission_types', coalesce((select jsonb_agg(t order by id) from public.transmission_types t), '[]'),
    'body_types', coalesce((select jsonb_agg(y order by id) from public.body_types y), '[]'),
    'cars', coalesce((select jsonb_agg(c order by id) from public.catalog_vehicles c), '[]')
  );
$$;
revoke execute on function public.catalog_snapshot() from public;
grant execute on function public.catalog_snapshot() to anon, authenticated;
