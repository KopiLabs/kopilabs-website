-- Fake data for showing the product on a LOCAL database. Not a migration and never run by the tests.
-- Every person, number and booking is made up. Customers get the tag 'demo'; running it again replaces them.
--   docker exec -i supabase_db_kopilabs psql -U postgres -d postgres -v ws="'<workspace id>'" < supabase/demo_data.sql
\set ON_ERROR_STOP on
begin;
select set_config('demo.ws', :ws, true);
set local session_replication_role = replica; -- no bot notifications or audit entries for made-up bookings
select setseed(0.42);
delete from bookings where workspace_id = current_setting('demo.ws')::uuid
  and parent_contact_id in (select id from contacts where workspace_id = current_setting('demo.ws')::uuid and 'demo' = any(tags));
delete from contacts where workspace_id = current_setting('demo.ws')::uuid
  and (parent_id in (select id from contacts where workspace_id = current_setting('demo.ws')::uuid and 'demo' = any(tags)));
delete from contacts where workspace_id = current_setting('demo.ws')::uuid and 'demo' = any(tags);

do $$
declare
  w uuid := current_setting('demo.ws')::uuid;
  sur text[] := array['Tan','Lim','Lee','Ng','Ong','Wong','Goh','Chua','Teo','Koh','Rahman','Ismail','Kumar','Nair','Yeo','Sim'];
  kid text[] := array['Ava','Ryan','Chloe','Aiden','Sofia','Lucas','Mia','Ethan','Hana','Irfan','Priya','Jayden','Zoe','Nadia','Arjun','Kai'];
  families uuid[] := '{}'; students uuid[] := '{}'; names text[] := '{}';
  p uuid; s uuid; i int; d date; prov record; h int; n int; svc record; st text; kname text;
begin
  for i in 1..48 loop
    insert into contacts(workspace_id, kind, name, phone, phone_key, tags, channel, source, created_at)
    values (w, 'parent', (array['Mrs ','Mr ','Mdm '])[1 + i % 3] || sur[1 + (i * 7) % 16] || case when i > 16 then ' ' || chr(64 + i % 26 + 1) else '' end,
            '8000 ' || lpad((1000 + i)::text, 4, '0'), public.phone_key('8000 ' || lpad((1000 + i)::text, 4, '0')), array['demo'], 'crm',
            (array['walk_in','phone','referral','web'])[1 + i % 4], now() - make_interval(days => (random() * 200)::int))
    returning id into p;
    kname := kid[1 + (i * 5) % 16];
    insert into contacts(workspace_id, kind, name, parent_id, level) values (w, 'student', kname, p, (array['P3','P4','P5','P6','Sec 1','Sec 2'])[1 + i % 6]) returning id into s;
    families := families || p; students := students || s; names := names || kname;
  end loop;

  for d in select generate_series(current_date - 180, current_date + 14, interval '1 day')::date loop
    for prov in select id from providers where workspace_id = w and active loop
      foreach h in array array[10, 11, 14, 15, 16, 17, 18, 19] loop
        -- weekends and late afternoons are busier; business grows over the months
        continue when random() > (case when extract(isodow from d) >= 6 then 0.42 else 0.16 end)
                               * (case when h between 16 and 18 then 1.5 else 0.8 end)
                               * (0.7 + 0.5 * (d - (current_date - 180)) / 180.0);
        -- families 37 to 48 stopped coming a while ago
        n := 1 + floor(random() * case when d < current_date - 45 then 48 else 36 end)::int;
        select id, duration_min into svc from services where workspace_id = w and active and duration_min = 60 order by (name like 'Trial%') = (random() < 0.06) desc, random() limit 1; -- trials are rare
        st := case when d >= current_date then 'confirmed' when random() < 0.06 then 'no_show' when random() < 0.08 then 'cancelled' else 'attended' end;
        insert into bookings(workspace_id, student_contact_id, parent_contact_id, student_name, status, service_id, provider_id, start_at, end_at, created_at)
        values (w, students[n], families[n], names[n], st, svc.id, prov.id,
                (d + make_time(h, 0, 0)) at time zone 'Asia/Singapore', (d + make_time(h + 1, 0, 0)) at time zone 'Asia/Singapore',
                (d - 5) + time '09:00')
        on conflict do nothing; -- skips a time that is already taken
      end loop;
    end loop;
  end loop;
end $$;
update services set price_cents = case duration_min when 60 then 4500 when 90 then 6500 else 8500 end
  where workspace_id = current_setting('demo.ws')::uuid and price_cents = 0 and name like '%lesson';
commit;
