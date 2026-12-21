-- 寺社（神社・寺院）と参拝記録のテーブル
-- 各ユーザーは自分のデータだけを読み書きできる（Row Level Security）

create type public.shrine_kind as enum ('shrine', 'temple', 'other');

create table public.shrines (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 200),
  kind        public.shrine_kind not null default 'shrine',
  prefecture  text,
  address     text,
  latitude    double precision check (latitude between -90 and 90),
  longitude   double precision check (longitude between -180 and 180),
  website     text,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- 緯度と経度はどちらも入力するか、どちらも空にする
  constraint shrines_coordinates_pair check ((latitude is null) = (longitude is null))
);

create index shrines_user_id_name_idx on public.shrines (user_id, name);

create table public.visits (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  shrine_id   uuid not null references public.shrines (id) on delete cascade,
  visited_on  date not null,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index visits_user_id_visited_on_idx on public.visits (user_id, visited_on desc);
create index visits_shrine_id_visited_on_idx on public.visits (shrine_id, visited_on desc);

-- updated_at を自動更新
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger shrines_set_updated_at
  before update on public.shrines
  for each row execute function public.set_updated_at();

create trigger visits_set_updated_at
  before update on public.visits
  for each row execute function public.set_updated_at();

-- Row Level Security
alter table public.shrines enable row level security;
alter table public.visits enable row level security;

create policy "shrines: owner can select" on public.shrines
  for select to authenticated using (user_id = (select auth.uid()));
create policy "shrines: owner can insert" on public.shrines
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "shrines: owner can update" on public.shrines
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "shrines: owner can delete" on public.shrines
  for delete to authenticated using (user_id = (select auth.uid()));

-- 参拝記録は自分の寺社にだけ紐づけられる
create policy "visits: owner can select" on public.visits
  for select to authenticated using (user_id = (select auth.uid()));
create policy "visits: owner can insert" on public.visits
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.shrines s
      where s.id = shrine_id and s.user_id = (select auth.uid())
    )
  );
create policy "visits: owner can update" on public.visits
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.shrines s
      where s.id = shrine_id and s.user_id = (select auth.uid())
    )
  );
create policy "visits: owner can delete" on public.visits
  for delete to authenticated using (user_id = (select auth.uid()));
