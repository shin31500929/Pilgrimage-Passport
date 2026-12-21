-- 御朱印（写真と記録）
-- 写真は非公開バケット goshuin の「<user_id>/<goshuin_id>.jpg」に保存し、
-- このテーブルには保存場所と御朱印の情報を記録する

create table public.goshuin (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  shrine_id        uuid not null references public.shrines (id) on delete cascade,
  -- 参拝記録との紐付けは任意。参拝記録を消しても御朱印は残す
  visit_id         uuid references public.visits (id) on delete set null,
  received_on      date,
  notes            text,
  image_path       text not null unique,
  thumbnail_path   text not null unique,
  image_width      integer check (image_width > 0),
  image_height     integer check (image_height > 0),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  -- 写真は本人のフォルダにしか置けない
  constraint goshuin_image_in_user_folder check (
    split_part(image_path, '/', 1) = user_id::text
    and split_part(thumbnail_path, '/', 1) = user_id::text
  )
);

create index goshuin_user_id_received_on_idx on public.goshuin (user_id, received_on desc nulls last, created_at desc);
create index goshuin_shrine_id_idx on public.goshuin (shrine_id);
create index goshuin_visit_id_idx on public.goshuin (visit_id);

create trigger goshuin_set_updated_at
  before update on public.goshuin
  for each row execute function public.set_updated_at();

alter table public.goshuin enable row level security;

create policy "goshuin: owner can select" on public.goshuin
  for select to authenticated using (user_id = (select auth.uid()));
-- 自分の寺社にだけ紐づけられ、参拝記録を選ぶ場合は同じ寺社の自分の記録に限る
create policy "goshuin: owner can insert" on public.goshuin
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.shrines s
      where s.id = shrine_id and s.user_id = (select auth.uid())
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
      where s.id = shrine_id and s.user_id = (select auth.uid())
    )
    and (
      visit_id is null
      or exists (
        select 1 from public.visits v
        where v.id = visit_id and v.shrine_id = goshuin.shrine_id and v.user_id = (select auth.uid())
      )
    )
  );
create policy "goshuin: owner can delete" on public.goshuin
  for delete to authenticated using (user_id = (select auth.uid()));

-- 写真用の非公開バケット（1ファイル5MBまで、画像のみ）
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('goshuin', 'goshuin', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- バケット内では自分のフォルダ（先頭がユーザーID）だけを読み書きできる
create policy "goshuin images: owner can select" on storage.objects
  for select to authenticated using (
    bucket_id = 'goshuin' and (storage.foldername(name))[1] = (select auth.uid())::text
  );
create policy "goshuin images: owner can insert" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'goshuin' and (storage.foldername(name))[1] = (select auth.uid())::text
  );
create policy "goshuin images: owner can update" on storage.objects
  for update to authenticated
  using (bucket_id = 'goshuin' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'goshuin' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "goshuin images: owner can delete" on storage.objects
  for delete to authenticated using (
    bucket_id = 'goshuin' and (storage.foldername(name))[1] = (select auth.uid())::text
  );
