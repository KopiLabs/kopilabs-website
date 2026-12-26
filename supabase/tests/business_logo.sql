-- A business's logo: owner and admin upload, set, replace and remove it; front desk, tutors, another business and visitors can't. The bucket is
-- public, 2 MB, PNG/JPG/WebP only. Setting it changes branding.logo and nothing else. The logo in use can't be deleted. Rolls back; "PASS" = all held.
begin;
insert into auth.users(id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner-a@test.invalid'), ('00000000-0000-0000-0000-0000000000a2', 'admin-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000a3', 'front-a@test.invalid'), ('00000000-0000-0000-0000-0000000000a4', 'tutor-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner-b@test.invalid');
insert into public.workspaces(id, name, branding, settings) values
  ('10000000-0000-0000-0000-00000000000a', 'A', '{"colour":"#123456"}', '{"levels":["P5"]}'), ('10000000-0000-0000-0000-00000000000b', 'B', '{}', '{}');
insert into public.members(workspace_id, user_id, role) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'admin'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3', 'front_desk'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a4', 'provider'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b1', 'owner');

do $$
declare b record;
begin
  select * into b from storage.buckets where id = 'business-logos';
  if not b.public or b.file_size_limit <> 2097152 or b.allowed_mime_types <> array['image/png', 'image/jpeg', 'image/webp'] then raise exception 'FAIL: bucket %', b; end if;
  if exists (select 1 from storage.buckets where public and id <> 'business-logos') then raise exception 'FAIL: another bucket is public'; end if;
  if has_function_privilege('anon', 'public.set_business_logo(uuid, text)', 'execute') then raise exception 'FAIL: visitors can call set_business_logo'; end if;
end $$;

-- The owner uploads and sets one; bad names, and another business's folder, are refused.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$
declare a text := '10000000-0000-0000-0000-00000000000a/'; f1 text := a || '50000000-0000-0000-0000-000000000001.png'; bad text; hint text;
begin
  insert into storage.objects(bucket_id, name) values ('business-logos', f1);
  foreach bad in array array[a || 'logo.png', a || '50000000-0000-0000-0000-000000000009.svg', a || 'x/50000000-0000-0000-0000-000000000009.png',
                             '10000000-0000-0000-0000-00000000000b/50000000-0000-0000-0000-000000000009.png'] loop
    begin insert into storage.objects(bucket_id, name) values ('business-logos', bad); raise exception 'FAIL: uploaded %', bad;
    exception when insufficient_privilege then null; end;
  end loop;
  if public.set_business_logo('10000000-0000-0000-0000-00000000000a', f1) is not null then raise exception 'FAIL: first logo has a previous one'; end if;
  foreach bad in array array[a || '50000000-0000-0000-0000-000000000008.png', '10000000-0000-0000-0000-00000000000b/50000000-0000-0000-0000-000000000001.png', 'https://evil.test/x.png', ''] loop
    begin perform public.set_business_logo('10000000-0000-0000-0000-00000000000a', bad); raise exception 'FAIL: set %', bad;
    exception when raise_exception then
      get stacked diagnostics hint = pg_exception_hint;
      if sqlerrm like 'FAIL%' or hint not in ('bad_path', 'not_uploaded') then raise; end if; end;
  end loop;
end $$;

-- An admin replaces it: gets the old path back; only branding.logo changed.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2"}';
do $$
declare a text := '10000000-0000-0000-0000-00000000000a/'; f1 text := a || '50000000-0000-0000-0000-000000000001.png'; f2 text := a || '50000000-0000-0000-0000-000000000002.webp'; w record;
begin
  insert into storage.objects(bucket_id, name) values ('business-logos', f2);
  if public.set_business_logo('10000000-0000-0000-0000-00000000000a', f2) is distinct from f1 then raise exception 'FAIL: previous logo not returned'; end if;
  if public.set_business_logo('10000000-0000-0000-0000-00000000000a', f2) is not null then raise exception 'FAIL: same logo again returned itself (it would be deleted)'; end if;
  select name, branding, settings into w from public.workspaces where id = '10000000-0000-0000-0000-00000000000a';
  if w.name <> 'A' or w.settings <> '{"levels":["P5"]}' or w.branding <> jsonb_build_object('colour', '#123456', 'logo', f2) then raise exception 'FAIL: changed more than the logo %', w; end if;
end $$;

-- Deleting: what the delete policy lets each person see is what they can delete.
reset role;
do $$
declare q text;
begin
  select qual into q from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'business_logos_remove_unused' and cmd = 'DELETE';
  if q is null then raise exception 'FAIL: no delete policy'; end if;
  execute 'create function pg_temp.deletable() returns bigint language sql as $f$ select count(*) from storage.objects where ' || q || ' $f$';
  if exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and cmd in ('UPDATE', 'ALL') and coalesce(qual, '') like '%business-logos%') then
    raise exception 'FAIL: a logo can be overwritten'; end if;
end $$;
set local role authenticated;
do $$ begin
  if pg_temp.deletable() <> 1 then raise exception 'FAIL: admin should be able to delete the old logo only, not %', pg_temp.deletable(); end if;
  if public.set_business_logo('10000000-0000-0000-0000-00000000000a', null) is null then raise exception 'FAIL: removing returns the old path'; end if;
  if (select branding from public.workspaces where id = '10000000-0000-0000-0000-00000000000a') <> '{"colour":"#123456"}' then raise exception 'FAIL: removing the logo'; end if;
  if pg_temp.deletable() <> 2 then raise exception 'FAIL: unused logos stay undeletable'; end if;
end $$;

-- Front desk, a tutor, and another business's owner: no list, no upload, no delete, no set.
create function pg_temp.refused(who text) returns void language plpgsql as $$
begin
  if (select count(*) from storage.objects where bucket_id = 'business-logos') <> 0 then raise exception 'FAIL: % lists logos', who; end if;
  if pg_temp.deletable() <> 0 then raise exception 'FAIL: % deletes logos', who; end if;
  begin insert into storage.objects(bucket_id, name) values ('business-logos', '10000000-0000-0000-0000-00000000000a/50000000-0000-0000-0000-000000000003.png'); raise exception 'FAIL: % uploaded', who;
  exception when insufficient_privilege then null; end;
  begin perform public.set_business_logo('10000000-0000-0000-0000-00000000000a', null); raise exception 'FAIL: % changed the logo', who;
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a3"}';
select pg_temp.refused('front desk');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a4"}';
select pg_temp.refused('a tutor');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1"}';
select pg_temp.refused('another business');

-- A visitor can't upload or list.
set local role anon;
set local request.jwt.claims = '{}';
do $$ begin
  begin insert into storage.objects(bucket_id, name) values ('business-logos', '10000000-0000-0000-0000-00000000000a/50000000-0000-0000-0000-000000000004.png'); raise exception 'FAIL: a visitor uploaded';
  exception when insufficient_privilege then null; end;
  begin if (select count(*) from storage.objects) <> 0 then raise exception 'FAIL: a visitor lists files'; end if;
  exception when insufficient_privilege then null; end;
end $$;
select 'PASS';
rollback;
