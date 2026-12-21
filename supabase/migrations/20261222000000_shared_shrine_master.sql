-- 寺社を「全員共通の寺社マスタ」に変える
--
-- これまで寺社はユーザーが自分で登録するものだった。これからは全国の神社・寺院を
-- 最初からデータとして持ち（user_id が null の行）、ユーザーはそこにメモ・参拝記録・
-- 御朱印を追加する。ユーザーが自分で登録した寺社（user_id あり）もそのまま残す。
--
-- 寺社マスタは scripts/shrine-data/ の取り込みスクリプトが service_role で書き込む。
-- 出典: 国税庁法人番号公表サイト（宗教法人の名称・所在地）、
--       国土交通省 位置参照情報（所在地からの位置）、OpenStreetMap（位置・名称など、ODbL）

create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------------
-- 寺社マスタ用の列
-- ---------------------------------------------------------------------------

alter table public.shrines
  alter column user_id drop not null,
  add column source text not null default 'user'
    check (source in ('user', 'dataset')),
  -- 国税庁の法人番号（13桁）。宗教法人として登録されている寺社にだけある
  add column corporate_number text unique
    check (corporate_number ~ '^[0-9]{13}$'),
  -- OpenStreetMap の要素（例: node/123, way/456）
  add column osm_ref text unique
    check (osm_ref ~ '^(node|way|relation)/[0-9]+$'),
  add column name_kana text,
  add column city text,
  add column denomination text,
  add column wikipedia text,
  add column wikidata text,
  -- 位置の精度: exact=OSMや手入力の正確な位置, block=街区（番地）, town=町丁目・大字, city=市区町村
  add column location_precision text
    check (location_precision in ('exact', 'block', 'town', 'city')),
  -- 寺社マスタの行には持ち主がいない。ユーザーが登録した行には必ず持ち主がいる
  add constraint shrines_owner_matches_source check ((source = 'user') = (user_id is not null));

update public.shrines
set location_precision = 'exact'
where latitude is not null;

create index shrines_location_idx on public.shrines (latitude, longitude)
  where latitude is not null;
create index shrines_name_trgm_idx on public.shrines using gin (name extensions.gin_trgm_ops);
create index shrines_name_kana_trgm_idx on public.shrines using gin (name_kana extensions.gin_trgm_ops);

-- 寺社マスタは全員が読める。書き換えられるのは自分で登録した寺社だけ（既存のポリシーのまま）
drop policy "shrines: owner can select" on public.shrines;
create policy "shrines: master or owner can select" on public.shrines
  for select to authenticated
  using (user_id is null or user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 寺社ごとの自分のメモ（寺社マスタにも自分で登録した寺社にも付けられる）
-- ---------------------------------------------------------------------------

create table public.shrine_notes (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  shrine_id   uuid not null references public.shrines (id) on delete cascade,
  notes       text not null check (char_length(btrim(notes)) between 1 and 10000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, shrine_id)
);

create index shrine_notes_shrine_id_idx on public.shrine_notes (shrine_id);

create trigger shrine_notes_set_updated_at
  before update on public.shrine_notes
  for each row execute function public.set_updated_at();

alter table public.shrine_notes enable row level security;

create policy "shrine_notes: owner can select" on public.shrine_notes
  for select to authenticated using (user_id = (select auth.uid()));
create policy "shrine_notes: owner can insert" on public.shrine_notes
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.shrines s
      where s.id = shrine_id and (s.user_id is null or s.user_id = (select auth.uid()))
    )
  );
create policy "shrine_notes: owner can update" on public.shrine_notes
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.shrines s
      where s.id = shrine_id and (s.user_id is null or s.user_id = (select auth.uid()))
    )
  );
create policy "shrine_notes: owner can delete" on public.shrine_notes
  for delete to authenticated using (user_id = (select auth.uid()));

-- これまで寺社に直接書いていたメモを移す
insert into public.shrine_notes (user_id, shrine_id, notes, created_at, updated_at)
select user_id, id, btrim(notes), created_at, updated_at
from public.shrines
where user_id is not null and notes is not null and btrim(notes) <> '';

alter table public.shrines drop column notes;

-- ---------------------------------------------------------------------------
-- 参拝記録・御朱印は寺社マスタにも紐づけられるようにする
-- ---------------------------------------------------------------------------

drop policy "visits: owner can insert" on public.visits;
drop policy "visits: owner can update" on public.visits;

create policy "visits: owner can insert" on public.visits
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.shrines s
      where s.id = shrine_id and (s.user_id is null or s.user_id = (select auth.uid()))
    )
  );
create policy "visits: owner can update" on public.visits
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.shrines s
      where s.id = shrine_id and (s.user_id is null or s.user_id = (select auth.uid()))
    )
  );

drop policy "goshuin: owner can insert" on public.goshuin;
drop policy "goshuin: owner can update" on public.goshuin;

create policy "goshuin: owner can insert" on public.goshuin
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.shrines s
      where s.id = shrine_id and (s.user_id is null or s.user_id = (select auth.uid()))
    )
    and (
      visit_id is null
      or exists (
        select 1 from public.visits v
        where v.id = visit_id and v.shrine_id = goshuin.shrine_id and v.user_id = (select auth.uid())
      )
    )
  );
create policy "goshuin: owner can update" on public.goshuin
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.shrines s
      where s.id = shrine_id and (s.user_id is null or s.user_id = (select auth.uid()))
    )
    and (
      visit_id is null
      or exists (
        select 1 from public.visits v
        where v.id = visit_id and v.shrine_id = goshuin.shrine_id and v.user_id = (select auth.uid())
      )
    )
  );

-- ---------------------------------------------------------------------------
-- 地図用: 表示範囲内の寺社と、自分が参拝・御朱印を記録したかどうか
-- ---------------------------------------------------------------------------

create function public.shrines_in_bounds(
  south double precision,
  west double precision,
  north double precision,
  east double precision,
  kinds public.shrine_kind[] default null,
  only_mine boolean default false,
  max_rows integer default 2000
)
returns table (
  id uuid,
  name text,
  kind public.shrine_kind,
  latitude double precision,
  longitude double precision,
  location_precision text,
  visited boolean,
  has_goshuin boolean,
  from_osm boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  with mine as (
    select s.id, s.name, s.kind, s.latitude, s.longitude, s.location_precision,
           s.osm_ref is not null as from_osm,
           exists (select 1 from public.visits v
                   where v.shrine_id = s.id and v.user_id = (select auth.uid())) as visited,
           exists (select 1 from public.goshuin g
                   where g.shrine_id = s.id and g.user_id = (select auth.uid())) as has_goshuin
    from public.shrines s
    where s.latitude between south and north
      and s.longitude between west and east
      and (kinds is null or s.kind = any (kinds))
  )
  select m.id, m.name, m.kind, m.latitude, m.longitude, m.location_precision,
         m.visited, m.has_goshuin, m.from_osm
  from mine m
  where not only_mine or m.visited or m.has_goshuin
  -- 件数が多いときも、自分が参拝した寺社は必ず含める
  order by (m.visited or m.has_goshuin) desc, m.id
  limit least(greatest(max_rows, 1), 5000);
$$;
