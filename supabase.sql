-- Lunar Crystaltale: ตารางข้อมูลร้าน สิทธิ์ และที่เก็บรูป
-- สร้างผู้ใช้ (คุณและหุ้นส่วน) ใน Authentication > Users ก่อน แล้ววางไฟล์นี้ทั้งหมดใน SQL Editor และกด Run
-- รันซ้ำได้ ข้อมูลเดิมไม่หาย

-- คนที่เข้าร้านได้ การสมัครบัญชีเฉยๆ ไม่ทำให้เห็นข้อมูล
create table if not exists public.members (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.members enable row level security;
revoke all on public.members from public, anon, authenticated;

-- ครั้งแรกที่รันเท่านั้น: ให้ผู้ใช้ที่มีอยู่แล้วทุกคนเข้าร้านได้
insert into public.members (user_id)
select u.id from auth.users u
where not exists (select 1 from public.members);

create or replace function public.is_member()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.members m where m.user_id = (select auth.uid())) $$;
revoke all on function public.is_member() from public, anon;
grant execute on function public.is_member() to authenticated;

-- ข้อมูลทุกอย่างของร้าน หนึ่งรายการต่อหนึ่งแถว
create table if not exists public.items (
  c text not null check (c in ('settings','products','moves','orders','customers','expenses','plans','log')),
  id text not null check (length(id) between 1 and 80),
  d jsonb not null default '{}'::jsonb check (jsonb_typeof(d) = 'object' and length(d::text) < 300000),
  v bigint not null default 1,
  gone boolean not null default false,
  at timestamptz not null default clock_timestamp(),
  primary key (c, id)
);
create index if not exists items_at on public.items (at);
alter table public.items enable row level security;
revoke all on public.items from public, anon, authenticated;
grant select, insert, update on public.items to authenticated;

drop policy if exists "members read" on public.items;
drop policy if exists "members add" on public.items;
drop policy if exists "members change" on public.items;
create policy "members read" on public.items for select to authenticated using ((select public.is_member()));
create policy "members add" on public.items for insert to authenticated with check ((select public.is_member()));
create policy "members change" on public.items for update to authenticated using ((select public.is_member())) with check ((select public.is_member()));

-- บันทึกเฉพาะช่องที่แก้ เพื่อให้สองคนแก้รายการเดียวกันได้โดยไม่ทับกัน
create or replace function public.save_item(p_c text, p_id text, p_op text, p_d jsonb default '{}'::jsonb)
returns setof public.items language plpgsql security invoker set search_path = ''
as $$
begin
  if p_op = 'set' then
    return query
      insert into public.items as t (c, id, d) values (p_c, p_id, p_d)
      on conflict (c, id) do update set d = excluded.d, gone = false, v = t.v + 1, at = clock_timestamp()
      returning t.*;
  elsif p_op = 'update' then
    return query
      update public.items as t set d = t.d || p_d, v = t.v + 1, at = clock_timestamp()
      where t.c = p_c and t.id = p_id and not t.gone
      returning t.*;
    if not found then raise exception 'missing'; end if;
  elsif p_op = 'delete' then
    return query
      update public.items as t set d = '{}'::jsonb, gone = true, v = t.v + 1, at = clock_timestamp()
      where t.c = p_c and t.id = p_id
      returning t.*;
  else
    raise exception 'bad op';
  end if;
end $$;
revoke all on function public.save_item(text, text, text, jsonb) from public, anon;
grant execute on function public.save_item(text, text, text, jsonb) to authenticated;

-- รูปสินค้า: เปิดดูได้ด้วยลิงก์ของรูป แต่อัปโหลดได้เฉพาะคนในร้าน
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 5242880, array['image/jpeg'])
on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg'];
drop policy if exists "members upload photos" on storage.objects;
create policy "members upload photos" on storage.objects for insert to authenticated
with check (bucket_id = 'photos' and (select public.is_member()));

-- ต้องได้เลขเท่ากับจำนวนคนที่ใช้ร้าน (เช่น 2)
select count(*) as "จำนวนคนที่เข้าร้านได้" from public.members;

-- เพิ่มคนทีหลัง: สร้างผู้ใช้ใน Authentication แล้วรันบรรทัดนี้ โดยเปลี่ยนอีเมลและลบ -- ข้างหน้า
-- insert into public.members select id from auth.users where email = 'partner@example.com' on conflict do nothing;
