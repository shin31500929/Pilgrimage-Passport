-- 地図のフィルター（参拝済み・未参拝、種別、都道府県）と、寺社名・地名での検索

-- ---------------------------------------------------------------------------
-- 検索用の文字列
-- ---------------------------------------------------------------------------

-- 表記ゆれをそろえる: 全角・半角、大文字・小文字、カタカナ・ひらがな、「ヶ」と「ケ」
-- src/lib/search.ts の normalizeSearchText と同じ変換にすること
create function public.normalize_search_text(value text)
returns text
language sql
immutable
strict
parallel safe
set search_path = ''
as $$
  select translate(
    lower(normalize(value, nfkc)),
    'ァアィイゥウェエォオカガキギクグケゲコゴサザシジスズセゼソゾタダチヂッツヅテデトドナニヌネノハバパヒビピフブプヘベペホボポマミムメモャヤュユョヨラリルレロヮワヰヱヲンヴヵヶゕゖ',
    'ぁあぃいぅうぇえぉおかがきぎくぐけげこごさざしじすずせぜそぞただちぢっつづてでとどなにぬねのはばぱひびぴふぶぷへべぺほぼぽまみむめもゃやゅゆょよらりるれろゎわゐゑをんゔかけかけ'
  );
$$;

-- 名称・ふりがな・所在地をまとめた検索用の列（自動で更新される）
alter table public.shrines
  add column search_text text generated always as (
    public.normalize_search_text(
      name || ' ' || coalesce(name_kana, '') || ' '
      || coalesce(prefecture, '') || coalesce(address, '') || ' ' || coalesce(city, '')
    )
  ) stored;

-- ---------------------------------------------------------------------------
-- 寺社の検索: terms（normalizeSearchText 済みの語）をすべて含む寺社
-- ---------------------------------------------------------------------------

create function public.search_shrines(
  terms text[],
  pref text default null,
  max_rows integer default 50
)
returns table (
  id uuid,
  name text,
  kind public.shrine_kind,
  prefecture text,
  address text,
  visit_count bigint,
  last_visited_on date
)
language sql
stable
security invoker
set search_path = ''
as $$
  with matched as (
    select s.id, s.name, s.kind, s.prefecture, s.address, s.wikipedia,
           public.normalize_search_text(s.name) as norm_name
    from public.shrines s
    where s.search_text like all (
        -- LIKE で特別な意味を持つ文字はそのままの文字として探す
        (select array_agg('%' || regexp_replace(t, '([\\%_])', '\\\1', 'g') || '%')
         from unnest(terms) t)::text[]
      )
      and (pref is null or s.prefecture = pref)
  )
  select m.id, m.name, m.kind, m.prefecture, m.address, v.visit_count, v.last_visited_on
  from matched m
  cross join lateral (
    select count(*) as visit_count, max(visits.visited_on) as last_visited_on
    from public.visits
    where visits.shrine_id = m.id and visits.user_id = (select auth.uid())
  ) v
  -- 名称が一致するもの、参拝したもの、Wikipedia に記事があるもの（有名な寺社）の順に並べる
  order by
    case
      when m.norm_name = any (terms) then 0
      when exists (select 1 from unnest(terms) t where starts_with(m.norm_name, t)) then 1
      when exists (select 1 from unnest(terms) t where strpos(m.norm_name, t) > 0) then 2
      else 3
    end,
    v.visit_count > 0 desc,
    m.wikipedia is not null desc,
    m.name,
    m.id
  limit least(greatest(max_rows, 1), 200);
$$;

-- ---------------------------------------------------------------------------
-- 地図: 表示範囲内の寺社をフィルターして返す
-- ---------------------------------------------------------------------------

-- API が返す行数には上限（既定で1000行）があり、超えた分が黙って切り捨てられるため、
-- 行ではなく1つの JSON（該当件数 total と寺社の配列 shrines）で返す
drop function public.shrines_in_bounds(
  double precision, double precision, double precision, double precision,
  public.shrine_kind[], boolean, integer
);

create function public.map_shrines(
  south double precision,
  west double precision,
  north double precision,
  east double precision,
  kinds public.shrine_kind[] default null,
  pref text default null,
  -- null=すべて, true=参拝済み・御朱印あり, false=未参拝
  recorded boolean default null,
  max_rows integer default 3000
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with my_visits as materialized (
    select distinct shrine_id from public.visits where user_id = (select auth.uid())
  ),
  my_goshuin as materialized (
    select distinct shrine_id from public.goshuin where user_id = (select auth.uid())
  ),
  matched as (
    select s.id, s.name, s.kind, s.latitude, s.longitude, s.location_precision,
           s.osm_ref is not null as from_osm,
           s.id in (select shrine_id from my_visits) as visited,
           s.id in (select shrine_id from my_goshuin) as has_goshuin
    from public.shrines s
    where s.latitude between south and north
      and s.longitude between west and east
      and (kinds is null or s.kind = any (kinds))
      and (pref is null or s.prefecture = pref)
  ),
  filtered as (
    select * from matched m
    where recorded is null or (m.visited or m.has_goshuin) = recorded
  ),
  limited as (
    select * from filtered f
    -- 件数が多いときも、自分が参拝した寺社は必ず含める
    order by (f.visited or f.has_goshuin) desc, f.id
    limit least(greatest(max_rows, 1), 5000)
  )
  select jsonb_build_object(
    'total', (select count(*) from filtered),
    'shrines', coalesce((select jsonb_agg(to_jsonb(l)) from limited l), '[]'::jsonb)
  );
$$;
