create table if not exists public.sga_app_data (
  id text primary key check (id = 'shared'),
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.sga_app_data enable row level security;

revoke all on public.sga_app_data from anon, public;
grant select, insert, update on public.sga_app_data to authenticated;

drop policy if exists "Authenticated users can read SGA data" on public.sga_app_data;
create policy "Authenticated users can read SGA data"
  on public.sga_app_data
  for select
  to authenticated
  using (true);

drop policy if exists "Authenticated users can create SGA data" on public.sga_app_data;
create policy "Authenticated users can create SGA data"
  on public.sga_app_data
  for insert
  to authenticated
  with check (true);

drop policy if exists "Authenticated users can update SGA data" on public.sga_app_data;
create policy "Authenticated users can update SGA data"
  on public.sga_app_data
  for update
  to authenticated
  using (true)
  with check (true);

alter table public.allievi enable row level security;

revoke all on table public.allievi from anon, public;
grant select, insert, update, delete on table public.allievi to authenticated;

drop policy if exists "Authenticated users can read SGA roster" on public.allievi;
create policy "Authenticated users can read SGA roster"
  on public.allievi
  for select
  to authenticated
  using (true);

drop policy if exists "Authenticated users can add SGA roster entries" on public.allievi;
create policy "Authenticated users can add SGA roster entries"
  on public.allievi
  for insert
  to authenticated
  with check (true);

drop policy if exists "Authenticated users can update SGA roster entries" on public.allievi;
create policy "Authenticated users can update SGA roster entries"
  on public.allievi
  for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "Authenticated users can delete SGA roster entries" on public.allievi;
create policy "Authenticated users can delete SGA roster entries"
  on public.allievi
  for delete
  to authenticated
  using (true);
