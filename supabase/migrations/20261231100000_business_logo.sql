-- A business's own logo, for its booking page (/<slug>). Owner and admin upload, change or remove it.
-- The files are in a PUBLIC bucket (the first one): the booking page is open to everyone, so anyone with a logo's link can see it. Logos only.
--   Path: <workspace id>/<random uuid>.png|jpg|webp. A new logo is a new file (no overwriting), so browsers never show an old copy.
--   No SVG: it can carry code. At most 2 MB.
-- Which file is in use is workspaces.branding.logo. Only the owner may update workspaces, so admins go through set_business_logo,
-- which changes that one value and nothing else.
-- Add only: one bucket, three storage policies, two functions. No existing table, column, policy or function changes.

create function public.is_logo_path(p text) returns boolean
language sql immutable set search_path = public as $$
  select coalesce(p ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$', false)
$$;
revoke execute on function public.is_logo_path(text) from public, anon;
grant execute on function public.is_logo_path(text) to authenticated, service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('business-logos', 'business-logos', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

-- Listing is for the business's own owner and admin; visitors only open a file by its full link. No update policy: files are never overwritten.
create policy business_logos_read on storage.objects for select to authenticated
  using (bucket_id = 'business-logos' and public.is_staff_path(name));
create policy business_logos_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'business-logos' and public.is_logo_path(name) and public.is_staff_path(name));
-- The logo in use can't be deleted by mistake: set the new one (or none) first, then remove the old file.
create policy business_logos_remove_unused on storage.objects for delete to authenticated
  using (bucket_id = 'business-logos' and public.is_staff_path(name)
         and not exists (select 1 from public.workspaces w where w.branding->>'logo' = storage.objects.name));

-- Sets (a path that was uploaded) or removes (null) the logo. Returns the previous path, so the caller can delete that file; null = there was none.
create function public.set_business_logo(p_workspace uuid, p_path text) returns text
language plpgsql security definer set search_path = public as $$
declare old text;
begin
  if not public.is_staff(p_workspace) then raise exception 'Only the owner or an admin can change the logo' using hint = 'not_allowed'; end if;
  if p_path is not null then
    if not public.is_logo_path(p_path) or split_part(p_path, '/', 1) <> p_workspace::text then
      raise exception 'That is not a logo of this business' using hint = 'bad_path'; end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'business-logos' and o.name = p_path) then
      raise exception 'Upload the logo first' using hint = 'not_uploaded'; end if;
  end if;
  select w.branding->>'logo' into old from workspaces w where w.id = p_workspace for update;
  update workspaces w
     set branding = case when p_path is null then coalesce(w.branding, '{}'::jsonb) - 'logo'
                         else coalesce(w.branding, '{}'::jsonb) || jsonb_build_object('logo', p_path) end
   where w.id = p_workspace;
  return nullif(old, p_path);
end $$;
revoke execute on function public.set_business_logo(uuid, text) from public, anon;
grant execute on function public.set_business_logo(uuid, text) to authenticated, service_role;
