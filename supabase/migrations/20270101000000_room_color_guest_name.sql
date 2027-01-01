-- Room colours and guest names. Safe to run on a database with records, and safe to run twice.
begin;

alter table public.rooms add column if not exists color text;
-- Existing rooms each get a different colour. They can be changed in the app.
update public.rooms r set color = (array['#007f9e','#e07a1f','#b8336a','#4a63d8','#2e9e5b','#8a4fd3','#e3b505','#8c5a3c','#d8362a','#5f7480'])[(x.n - 1) % 10 + 1]
  from (select id, row_number() over (order by created_at, name) as n from public.rooms) x
  where x.id = r.id and r.color is null;
alter table public.rooms alter column color set default '#007f9e', alter column color set not null;
alter table public.rooms drop constraint if exists rooms_color_check;
alter table public.rooms add constraint rooms_color_check check (color ~ '^#[0-9a-f]{6}$');

alter table public.bookings add column if not exists guest_name text not null default '';
alter table public.bookings drop constraint if exists bookings_guest_name_check;
alter table public.bookings add constraint bookings_guest_name_check check (length(guest_name) <= 80);

-- p_color is optional, so the previous version of the app keeps working until the new one is live.
drop function if exists public.save_room(uuid, text, boolean, boolean, bigint, text, numeric, date);
create or replace function public.save_room(p_id uuid, p_name text, p_active boolean, p_auto boolean, p_rate bigint, p_type text, p_share numeric, p_from date, p_color text default null)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_id uuid := p_id; v_share numeric := case when p_type = 'owned' then 100 else p_share end; t record;
begin
  if v_id is null then
    insert into public.rooms (name, active, auto_utilities, utility_rate, color) values (btrim(p_name), p_active, p_auto, p_rate, coalesce(lower(p_color), '#007f9e')) returning id into v_id;
    insert into public.room_terms (room_id, from_month, type, our_share) values (v_id, date '2000-01-01', p_type, v_share);
    return v_id;
  end if;
  update public.rooms set name = btrim(p_name), active = p_active, auto_utilities = p_auto, utility_rate = p_rate, color = coalesce(lower(p_color), color) where id = v_id;
  if not found then raise exception 'This room no longer exists.'; end if;
  select type, our_share into t from public.room_terms where room_id = v_id
    order by (from_month <= p_from) desc, case when from_month <= p_from then from_month end desc, from_month limit 1;
  if t.type is distinct from p_type or t.our_share is distinct from v_share then
    insert into public.room_terms (room_id, from_month, type, our_share) values (v_id, p_from, p_type, v_share)
      on conflict (room_id, from_month) do update set type = excluded.type, our_share = excluded.our_share;
  end if;
  return v_id;
end $$;
revoke all on function public.save_room(uuid, text, boolean, boolean, bigint, text, numeric, date, text) from public, anon;
grant execute on function public.save_room(uuid, text, boolean, boolean, bigint, text, numeric, date, text) to authenticated;
notify pgrst, 'reload schema';

commit;

-- This should list every room with its colour.
select name, color from public.rooms order by name;
