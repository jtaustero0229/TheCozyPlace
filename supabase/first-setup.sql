-- Run once, after the files in migrations and after adding the three people under Authentication > Users.
-- Replace the three email addresses first.
insert into public.members (user_id, name, role)
select u.id, p.name, p.role
from (values
  ('you@example.com',     'Manager 1', 'manager'),
  ('second@example.com',  'Manager 2', 'manager'),
  ('partner@example.com', 'Partner',   'viewer')
) as p (email, name, role)
join auth.users u on lower(u.email) = lower(p.email)
on conflict (user_id) do update set name = excluded.name, role = excluded.role;

-- Four owned rooms and three partner rooms at 40/60, each with utilities at 300 pesos a night.
do $$
declare i int; r uuid;
begin
  if exists (select 1 from public.rooms) then return; end if;
  for i in 1..7 loop
    insert into public.rooms (name, color) values ('Room ' || i, (array['#007f9e','#e07a1f','#b8336a','#4a63d8','#2e9e5b','#8a4fd3','#e3b505'])[i]) returning id into r;
    insert into public.room_terms values (r, '2000-01-01', case when i <= 4 then 'owned' else 'partner' end, case when i <= 4 then 100 else 40 end);
  end loop;
end $$;

-- This should list three people. If one is missing, their email above doesn't match the one under Authentication.
select u.email, m.name, m.role from public.members m join auth.users u on u.id = m.user_id;
