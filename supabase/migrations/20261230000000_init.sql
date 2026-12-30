-- HomeStay database. Money is stored in centavos. Access rules live here, not in the web page.
create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;
create schema if not exists private;

-- People: managers record and edit, the viewer (partner) only reads.
create table public.members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  role text not null check (role in ('manager', 'viewer'))
);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 40),
  active boolean not null default true,
  auto_utilities boolean not null default true,
  utility_rate bigint not null default 30000 check (utility_rate >= 0),
  created_at timestamptz not null default now()
);
create unique index rooms_name_key on public.rooms (lower(name));

-- Owned or partner, and our share, from a given month on. Older months keep the older line.
create table public.room_terms (
  room_id uuid not null references public.rooms (id) on delete cascade,
  from_month date not null check (extract(day from from_month) = 1),
  type text not null check (type in ('owned', 'partner')),
  our_share numeric(5, 2) not null check (our_share between 0 and 100),
  primary key (room_id, from_month),
  check (type = 'partner' or our_share = 100)
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete restrict,
  source text not null check (source in ('Airbnb', 'Direct', 'Other site')),
  check_in date not null,
  check_out date not null,
  nights integer generated always as (check_out - check_in) stored,
  payout bigint not null check (payout > 0),
  fee bigint not null default 0 check (fee >= 0),
  utility_rate bigint not null default 0 check (utility_rate >= 0),
  paid_on date not null,
  note text not null default '' check (length(note) <= 80),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (check_out > check_in and check_out - check_in <= 366)
);
-- Check-in is 2 PM and check-out 12 noon, so the check-out day is free for the next guest.
alter table public.bookings add constraint bookings_no_overlap
  exclude using gist (room_id extensions.gist_uuid_ops with =, daterange(check_in, check_out, '[)') with &&);
create index bookings_paid_on on public.bookings (paid_on);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  spent_on date not null,
  category text not null check (length(category) between 1 and 40),
  note text not null default '' check (length(note) <= 80),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
-- Each room's part of a bill. The bill's total is the sum of its parts.
create table public.expense_rooms (
  expense_id uuid not null references public.expenses (id) on delete cascade,
  room_id uuid not null references public.rooms (id) on delete restrict,
  amount bigint not null check (amount >= 0),
  primary key (expense_id, room_id)
);
create index expense_rooms_room on public.expense_rooms (room_id);

-- Helpers for the access rules
create function private.my_role() returns text language sql stable security definer set search_path = '' as
$$ select role from public.members where user_id = auth.uid() $$;

create function private.type_on(p_room uuid, p_date date) returns text language sql stable security definer set search_path = '' as
$$ select type from public.room_terms where room_id = p_room
   order by (from_month <= p_date) desc, case when from_month <= p_date then from_month end desc, from_month limit 1 $$;

create function private.is_partner_room(p_room uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.room_terms where room_id = p_room and type = 'partner') $$;

create function private.partner_part(p_expense uuid, p_room uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.expenses e where e.id = p_expense and private.type_on(p_room, e.spent_on) = 'partner') $$;

create function private.partner_expense(p_expense uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.expense_rooms x where x.expense_id = p_expense and private.partner_part(p_expense, x.room_id)) $$;

-- Access: nothing without a login, everything for managers, reading partner rooms only for the viewer
alter table public.members enable row level security;
alter table public.rooms enable row level security;
alter table public.room_terms enable row level security;
alter table public.bookings enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_rooms enable row level security;

create policy "own row" on public.members for select to authenticated using (user_id = (select auth.uid()));

create policy "managers" on public.rooms for all to authenticated using ((select private.my_role()) = 'manager') with check ((select private.my_role()) = 'manager');
create policy "managers" on public.room_terms for all to authenticated using ((select private.my_role()) = 'manager') with check ((select private.my_role()) = 'manager');
create policy "managers" on public.bookings for all to authenticated using ((select private.my_role()) = 'manager') with check ((select private.my_role()) = 'manager');
create policy "managers" on public.expenses for all to authenticated using ((select private.my_role()) = 'manager') with check ((select private.my_role()) = 'manager');
create policy "managers" on public.expense_rooms for all to authenticated using ((select private.my_role()) = 'manager') with check ((select private.my_role()) = 'manager');

create policy "viewer reads" on public.rooms for select to authenticated using ((select private.my_role()) = 'viewer' and private.is_partner_room(id));
create policy "viewer reads" on public.room_terms for select to authenticated using ((select private.my_role()) = 'viewer' and private.is_partner_room(room_id));
create policy "viewer reads" on public.bookings for select to authenticated using ((select private.my_role()) = 'viewer' and private.type_on(room_id, paid_on) = 'partner');
create policy "viewer reads" on public.expenses for select to authenticated using ((select private.my_role()) = 'viewer' and private.partner_expense(id));
create policy "viewer reads" on public.expense_rooms for select to authenticated using ((select private.my_role()) = 'viewer' and private.partner_part(expense_id, room_id));

revoke all on all tables in schema public from anon, authenticated;
grant select on public.members to authenticated;
grant select, insert, update, delete on public.rooms, public.room_terms, public.bookings, public.expenses, public.expense_rooms to authenticated;
revoke all on all functions in schema private from public;
grant usage on schema private to authenticated;
grant execute on all functions in schema private to authenticated;

-- Saving a bill and its room parts together. The odd centavos go to the first rooms.
create function public.save_expense(p_id uuid, p_spent_on date, p_category text, p_note text, p_amount bigint, p_rooms uuid[])
returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_id uuid := p_id; n int := coalesce(cardinality(p_rooms), 0);
begin
  if n = 0 then raise exception 'Pick at least one room.'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter an amount above zero.'; end if;
  if v_id is null then
    insert into public.expenses (spent_on, category, note) values (p_spent_on, p_category, p_note) returning id into v_id;
  else
    update public.expenses set spent_on = p_spent_on, category = p_category, note = p_note where id = v_id;
    if not found then raise exception 'This expense no longer exists.'; end if;
    delete from public.expense_rooms where expense_id = v_id;
  end if;
  insert into public.expense_rooms (expense_id, room_id, amount)
    select v_id, r, p_amount / n + (case when k <= p_amount % n then 1 else 0 end) from unnest(p_rooms) with ordinality as t (r, k);
  return v_id;
end $$;

-- Saving a room and its tag together. A new tag or split starts from the chosen month.
create function public.save_room(p_id uuid, p_name text, p_active boolean, p_auto boolean, p_rate bigint, p_type text, p_share numeric, p_from date)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_id uuid := p_id; v_share numeric := case when p_type = 'owned' then 100 else p_share end; t record;
begin
  if v_id is null then
    insert into public.rooms (name, active, auto_utilities, utility_rate) values (btrim(p_name), p_active, p_auto, p_rate) returning id into v_id;
    insert into public.room_terms (room_id, from_month, type, our_share) values (v_id, date '2000-01-01', p_type, v_share);
    return v_id;
  end if;
  update public.rooms set name = btrim(p_name), active = p_active, auto_utilities = p_auto, utility_rate = p_rate where id = v_id;
  if not found then raise exception 'This room no longer exists.'; end if;
  select type, our_share into t from public.room_terms where room_id = v_id
    order by (from_month <= p_from) desc, case when from_month <= p_from then from_month end desc, from_month limit 1;
  if t.type is distinct from p_type or t.our_share is distinct from v_share then
    insert into public.room_terms (room_id, from_month, type, our_share) values (v_id, p_from, p_type, v_share)
      on conflict (room_id, from_month) do update set type = excluded.type, our_share = excluded.our_share;
  end if;
  return v_id;
end $$;
revoke all on function public.save_expense(uuid, date, text, text, bigint, uuid[]) from public, anon;
revoke all on function public.save_room(uuid, text, boolean, boolean, bigint, text, numeric, date) from public, anon;
grant execute on function public.save_expense(uuid, date, text, text, bigint, uuid[]) to authenticated;
grant execute on function public.save_room(uuid, text, boolean, boolean, bigint, text, numeric, date) to authenticated;
