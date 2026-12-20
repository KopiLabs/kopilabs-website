-- Signed-in users and visitors get only the table rights earlier migrations meant to give (website issue #6).
-- The project was created with Supabase's auto-grant on, so every new table got all rights for anon and authenticated.
-- Row level security still applied, except that staff could edit and delete their business's messages.
-- The bot uses service_role and is not affected. No data changes.

-- visitors use functions only, never tables
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon, authenticated;

-- nobody signed in needs these (TRUNCATE ignores row level security)
revoke truncate, references, trigger on all tables in schema public from authenticated;
do $$ begin
  if current_setting('server_version_num')::int >= 170000 then
    execute 'revoke maintain on all tables in schema public from authenticated';
  end if;
end $$;

-- rights beyond what the dashboard uses
revoke update, delete on public.messages from authenticated;
revoke insert, update on public.members from authenticated;
revoke insert, delete on public.workspaces from authenticated;
revoke all on public.bot_kv from authenticated;
revoke delete on public.follow_ups from authenticated;
revoke update on public.contact_files from authenticated;

-- from now on a new table, sequence or function gets nothing until a migration grants it
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;
