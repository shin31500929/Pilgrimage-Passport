-- 御朱印の元の写真
-- image_path は表示する画像。切り抜いてスキャン風にしたときは、元の写真を original_path に残し、
-- 後から切り抜きをやり直したり元に戻したりできるようにする（null なら image_path が写真そのもの）
alter table public.goshuin
  add column original_path text unique,
  add constraint goshuin_original_in_user_folder check (
    original_path is null or split_part(original_path, '/', 1) = user_id::text
  );
