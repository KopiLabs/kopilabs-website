-- Trial follow-up: off unless the business turned it on; the permission is saved once per trial with the hash of its
-- words and can change until the message has gone; a follow-up is handed out once, only when every condition holds
-- (each "don't send" case below), and again only after a release; answers, a second tap, a typed "stop", and stop for
-- every trial of that parent; another business can't read, claim, release or answer; erase_customer removes the rows;
-- browser roles can't read the table or call the functions. Rolls back; "PASS" = all held.
begin;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner-a@test.invalid');
insert into public.workspaces(id, name, settings) values
  ('10000000-0000-0000-0000-00000000000a', 'A', '{"trial_followup": true}'),
  ('10000000-0000-0000-0000-00000000000b', 'B', '{"trial_followup": true}');
insert into public.members(workspace_id, user_id, role) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner');
insert into public.channels(id, workspace_id, type, external_id, webhook_secret, status) values
  ('20000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'telegram', 'bot-a', 'x', 'active'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-00000000000a', 'telegram', 'bot-a2', 'x', 'active'),
  ('20000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000b', 'telegram', 'bot-b', 'x', 'active');
insert into public.services(id, workspace_id, name, duration_min, is_trial) values
  ('60000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'Trial lesson', 60, true),
  ('60000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-00000000000a', 'Maths group', 60, false),
  ('60000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000b', 'Trial lesson', 60, true);
insert into public.contacts(id, workspace_id, kind, name, consent_at, channel, chat_id) values
  ('30000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'parent', 'Lee', now(), 'telegram', 'chat-lee'),
  ('30000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-00000000000a', 'parent', 'Nora', now(), 'telegram', 'chat-nora'),
  ('30000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-00000000000a', 'parent', 'No consent', null, 'telegram', 'chat-none'),
  ('30000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000b', 'parent', 'Lee', now(), 'telegram', 'chat-lee');
insert into public.contacts(id, workspace_id, kind, name, parent_id) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'student', 'Ben', '30000000-0000-0000-0000-0000000000a1'),
  ('40000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-00000000000a', 'student', 'Amy', '30000000-0000-0000-0000-0000000000a1'),
  ('40000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-00000000000a', 'student', 'nora', '30000000-0000-0000-0000-0000000000a2'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000b', 'student', 'Ben', '30000000-0000-0000-0000-0000000000b1');
-- Lee used two bots of A: the one used last gets the message.
insert into public.chat_links(channel_id, chat_id, workspace_id, role, last_used_at) values
  ('20000000-0000-0000-0000-0000000000a2', 'chat-lee', '10000000-0000-0000-0000-00000000000a', 'parent', now() - interval '9 days'),
  ('20000000-0000-0000-0000-00000000000a', 'chat-lee', '10000000-0000-0000-0000-00000000000a', 'parent', now()),
  ('20000000-0000-0000-0000-00000000000a', 'chat-nora', '10000000-0000-0000-0000-00000000000a', 'parent', now()),
  ('20000000-0000-0000-0000-00000000000b', 'chat-lee', '10000000-0000-0000-0000-00000000000b', 'parent', now());
-- Trials on Mon 1 Mar 2027, 4pm (Singapore). A regular lesson of Ben's as a booking that isn't a trial.
insert into public.bookings(id, workspace_id, service_id, parent_contact_id, student_contact_id, student_name, status, start_at, end_at, exclusive) values
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', '60000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a1', '40000000-0000-0000-0000-0000000000a1', 'Ben', 'confirmed', '2027-03-01 16:00+08', '2027-03-01 17:00+08', false),
  ('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-00000000000a', '60000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a1', '40000000-0000-0000-0000-0000000000a2', 'Amy', 'confirmed', '2027-03-01 17:00+08', '2027-03-01 18:00+08', false),
  ('50000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-00000000000a', '60000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a2', '40000000-0000-0000-0000-0000000000a3', 'nora', 'confirmed', '2027-03-01 18:00+08', '2027-03-01 19:00+08', false),
  ('50000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-00000000000a', '60000000-0000-0000-0000-0000000000a2', '30000000-0000-0000-0000-0000000000a1', '40000000-0000-0000-0000-0000000000a1', 'Ben', 'confirmed', '2027-02-01 16:00+08', '2027-02-01 17:00+08', false),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000b', '60000000-0000-0000-0000-0000000000b1', '30000000-0000-0000-0000-0000000000b1', '40000000-0000-0000-0000-0000000000b1', 'Ben', 'confirmed', '2027-03-01 16:00+08', '2027-03-01 17:00+08', false);

-- What a claim at p_now would hand out, undone again: the trial ids, soonest first.
create function pg_temp.due(p_now timestamptz) returns text language plpgsql as $$
declare got text;
begin
  begin
    select string_agg(right(c.booking_id::text, 2), ',' order by c.start_at, c.booking_id) into got from public.bot_claim_trial_followups(null, p_now) c;
    raise exception using errcode = 'KH001';
  exception when sqlstate 'KH001' then null; end;
  return coalesce(got, '');
end $$;

set local role service_role;
select set_config('request.jwt.claims', '', true);

-- Permission
do $$
declare wa uuid := '10000000-0000-0000-0000-00000000000a'; wb uuid := '10000000-0000-0000-0000-00000000000b';
        lee uuid := '30000000-0000-0000-0000-0000000000a1'; nora uuid := '30000000-0000-0000-0000-0000000000a2';
        leeb uuid := '30000000-0000-0000-0000-0000000000b1';
        ben uuid := '50000000-0000-0000-0000-0000000000a1'; amy uuid := '50000000-0000-0000-0000-0000000000a2';
        group_lesson uuid := '50000000-0000-0000-0000-0000000000a4'; benb uuid := '50000000-0000-0000-0000-0000000000b1';
        h text := repeat('a', 64); h2 text := repeat('b', 64);
begin
  -- Off (missing, false, or the text "true"): nothing is saved.
  update workspaces set settings = '{}' where id = wa;
  if public.bot_save_followup_permission(wa, lee, ben, true, h) <> 'off' then raise exception 'FAIL: saved with no setting'; end if;
  update workspaces set settings = '{"trial_followup": "true"}' where id = wa;
  if public.bot_save_followup_permission(wa, lee, ben, true, h) <> 'off' then raise exception 'FAIL: the text "true" turned it on'; end if;
  update workspaces set settings = '{"trial_followup": false}' where id = wa;
  if public.bot_save_followup_permission(wa, lee, ben, null) <> 'off' then raise exception 'FAIL: may ask while off'; end if;
  if exists (select 1 from trial_followups) then raise exception 'FAIL: a row while off'; end if;
  update workspaces set settings = '{"trial_followup": true}' where id = wa;
  -- May I ask? Saves nothing.
  if public.bot_save_followup_permission(wa, lee, ben, null) <> 'ask' then raise exception 'FAIL: may not ask'; end if;
  if exists (select 1 from trial_followups) then raise exception 'FAIL: asking saved a row'; end if;
  -- Not this parent's trial: someone else's, another business's (both ways), a regular lesson, unknown.
  if public.bot_save_followup_permission(wa, nora, ben, true, h) <> 'not_found' then raise exception 'FAIL: another parent''s trial'; end if;
  if public.bot_save_followup_permission(wb, lee, ben, true, h) <> 'not_found' then raise exception 'FAIL: A''s parent and trial via B'; end if;
  if public.bot_save_followup_permission(wa, lee, benb, true, h) <> 'not_found' then raise exception 'FAIL: B''s trial via A'; end if;
  if public.bot_save_followup_permission(wb, leeb, ben, true, h) <> 'not_found' then raise exception 'FAIL: A''s trial via B'; end if;
  if public.bot_save_followup_permission(wa, lee, group_lesson, true, h) <> 'not_found' then raise exception 'FAIL: a regular lesson'; end if;
  if public.bot_save_followup_permission(wa, lee, null, true, h) <> 'not_found' then raise exception 'FAIL: no booking'; end if;
  -- No consent, no or bad hash.
  begin perform public.bot_save_followup_permission(wa, '30000000-0000-0000-0000-0000000000a3', ben, true, h); raise exception 'FAIL: no consent';
  exception when raise_exception then if sqlerrm <> 'Consent is required' then raise; end if; end;
  begin perform public.bot_save_followup_permission(wa, lee, ben, true); raise exception 'FAIL: no hash';
  exception when raise_exception then if sqlerrm <> 'Text hash is required' then raise; end if; end;
  begin perform public.bot_save_followup_permission(wa, lee, ben, true, 'Can we message you?'); raise exception 'FAIL: words instead of a hash';
  exception when raise_exception then if sqlerrm <> 'Text hash is required' then raise; end if; end;
  if exists (select 1 from trial_followups) then raise exception 'FAIL: a refused call saved a row'; end if;
  -- No, then changed to yes: one row, the latest words.
  if public.bot_save_followup_permission(wa, lee, ben, false, h) <> 'saved' then raise exception 'FAIL: no not saved'; end if;
  if public.bot_save_followup_permission(wa, lee, ben, true, h2) <> 'saved' then raise exception 'FAIL: yes not saved'; end if;
  if (select array_agg(permission::text || permission_hash) from trial_followups) <> array['true' || h2] then raise exception 'FAIL: not one row with the latest'; end if;
  if public.bot_save_followup_permission(wa, lee, ben, null) <> 'kept' then raise exception 'FAIL: asks twice for one trial'; end if;
  perform public.bot_save_followup_permission(wa, lee, amy, true, h);
  perform public.bot_save_followup_permission(wa, nora, '50000000-0000-0000-0000-0000000000a3', true, h);
  perform public.bot_save_followup_permission(wb, leeb, benb, true, h);
  -- Nothing was sent, so there is nothing to answer.
  if (select a.result from public.bot_answer_trial_followup(wa, lee, ben, 'sign_up') a) <> 'not_found' then raise exception 'FAIL: answered before it was sent'; end if;
end $$;

-- Who is due, and every "don't send" case. Only Ben's trial in A is marked attended to begin with.
do $$
declare wa uuid := '10000000-0000-0000-0000-00000000000a'; lee uuid := '30000000-0000-0000-0000-0000000000a1';
        ben uuid := '50000000-0000-0000-0000-0000000000a1'; noon timestamptz := '2027-03-02 12:00+08'; st text;
begin
  if pg_temp.due(noon) <> '' then raise exception 'FAIL: due without being marked attended: %', pg_temp.due(noon); end if;
  update bookings set status = 'attended' where id = ben;
  if pg_temp.due(noon) <> 'a1' then raise exception 'FAIL: Ben''s isn''t due: "%"', pg_temp.due(noon); end if;
  if pg_temp.due(noon) <> 'a1' then raise exception 'FAIL: the check itself claimed it'; end if;
  foreach st in array array['confirmed', 'cancelled', 'no_show', 'late_cancelled'] loop
    update bookings set status = st where id = ben;
    if pg_temp.due(noon) <> '' then raise exception 'FAIL: due when %', st; end if;
  end loop;
  update bookings set status = 'attended' where id = ben;
  -- 11am to 8pm, 1 to 5 days after (the business's own clock).
  if pg_temp.due('2027-03-02 10:59+08') <> '' then raise exception 'FAIL: before 11am'; end if;
  if pg_temp.due('2027-03-02 11:00+08') <> 'a1' then raise exception 'FAIL: not at 11am'; end if;
  if pg_temp.due('2027-03-02 19:59+08') <> 'a1' then raise exception 'FAIL: not at 7:59pm'; end if;
  if pg_temp.due('2027-03-02 20:00+08') <> '' then raise exception 'FAIL: at 8pm'; end if;
  if pg_temp.due('2027-03-01 19:00+08') <> '' then raise exception 'FAIL: the same day'; end if;
  if pg_temp.due('2027-03-06 12:00+08') <> 'a1' then raise exception 'FAIL: not on day 5'; end if;
  if pg_temp.due('2027-03-07 12:00+08') <> '' then raise exception 'FAIL: on day 6'; end if;
  -- Switched off since.
  update workspaces set settings = '{"trial_followup": false}' where id = wa;
  if pg_temp.due(noon) <> '' then raise exception 'FAIL: due while off'; end if;
  update workspaces set settings = '{"trial_followup": true}' where id = wa;
  -- They said no.
  update trial_followups set permission = false where booking_id = ben;
  if pg_temp.due(noon) <> '' then raise exception 'FAIL: due after a no'; end if;
  update trial_followups set permission = true where booking_id = ben;
  -- Talking to staff; then not.
  perform public.bot_open_thread(wa, lee, 'button');
  if pg_temp.due(noon) <> '' then raise exception 'FAIL: due while with staff'; end if;
  perform public.bot_close_thread(wa, lee);
  if pg_temp.due(noon) <> 'a1' then raise exception 'FAIL: not due after staff finished'; end if;
  -- A regular lesson since (the older one in February never counts); cancelled, it doesn't.
  update bookings set start_at = '2027-03-08 16:00+08', end_at = '2027-03-08 17:00+08' where id = '50000000-0000-0000-0000-0000000000a4';
  if pg_temp.due(noon) <> '' then raise exception 'FAIL: due with a regular lesson booked'; end if;
  update bookings set status = 'cancelled' where id = '50000000-0000-0000-0000-0000000000a4';
  if pg_temp.due(noon) <> 'a1' then raise exception 'FAIL: a cancelled lesson counts'; end if;
  -- Left the business, no consent, not on Telegram, the chat gone, the child erased.
  update contacts set status = 'left' where id = lee;
  if pg_temp.due(noon) <> '' then raise exception 'FAIL: due for a customer who left'; end if;
  update contacts set status = 'active', consent_at = null where id = lee;
  if pg_temp.due(noon) <> '' then raise exception 'FAIL: due without consent'; end if;
  update contacts set consent_at = now() where id = lee;
  update channels set type = 'whatsapp' where workspace_id = wa;
  update contacts set channel = 'whatsapp' where id = lee;
  if pg_temp.due(noon) <> '' then raise exception 'FAIL: due on WhatsApp'; end if;
  update channels set type = 'telegram' where workspace_id = wa;
  update contacts set channel = 'telegram' where id = lee;
  update channels set status = 'disabled' where workspace_id = wa;
  if pg_temp.due(noon) <> '' then raise exception 'FAIL: due on a bot that is off'; end if;
  update channels set status = 'active' where workspace_id = wa;
  update bookings set student_contact_id = null where id = ben;
  if pg_temp.due(noon) <> '' then raise exception 'FAIL: due for an erased child'; end if;
  update bookings set student_contact_id = '40000000-0000-0000-0000-0000000000a1' where id = ben;
  if pg_temp.due(noon) <> 'a1' then raise exception 'FAIL: not due again'; end if;
end $$;

-- Claimed once, released, answered, stopped.
do $$
declare wa uuid := '10000000-0000-0000-0000-00000000000a'; wb uuid := '10000000-0000-0000-0000-00000000000b';
        lee uuid := '30000000-0000-0000-0000-0000000000a1'; nora uuid := '30000000-0000-0000-0000-0000000000a2';
        leeb uuid := '30000000-0000-0000-0000-0000000000b1';
        ben uuid := '50000000-0000-0000-0000-0000000000a1'; amy uuid := '50000000-0000-0000-0000-0000000000a2';
        noras uuid := '50000000-0000-0000-0000-0000000000a3'; benb uuid := '50000000-0000-0000-0000-0000000000b1';
        noon timestamptz := '2027-03-02 12:00+08'; r record; n int; h text := repeat('a', 64);
begin
  -- Another server's bots: left alone (bot-a2 is Lee's older chat, not the one used last).
  select count(*) into n from public.bot_claim_trial_followups(array['bot-a2', 'bot-b9'], noon);
  if n <> 0 then raise exception 'FAIL: claimed for a bot the caller does not run'; end if;
  select * into r from public.bot_claim_trial_followups(array['bot-x', 'bot-a'], noon);
  if (r.booking_id, r.workspace_id, r.contact_id, r.channel_id, r.channel_type, r.chat_id, r.service_name, r.student_name, r.for_self)
     is distinct from (ben, wa, lee, '20000000-0000-0000-0000-00000000000a'::uuid, 'telegram'::text, 'chat-lee'::text, 'Trial lesson'::text, 'Ben'::text, false)
    then raise exception 'FAIL: the row is %', r; end if;
  -- A second server gets nothing, and the yes can't change any more.
  select count(*) into n from public.bot_claim_trial_followups(null, noon);
  if n <> 0 then raise exception 'FAIL: handed out twice'; end if;
  if public.bot_save_followup_permission(wa, lee, ben, false, h) <> 'kept' then raise exception 'FAIL: changed after sending'; end if;
  -- Released by its own business only; due again after 5 minutes, not at once.
  if public.bot_release_trial_followup(wb, ben) then raise exception 'FAIL: B released A''s'; end if;
  if not public.bot_release_trial_followup(wa, ben) then raise exception 'FAIL: not released'; end if;
  if public.bot_release_trial_followup(wa, ben) then raise exception 'FAIL: released twice'; end if;
  if pg_temp.due(noon) <> '' then raise exception 'FAIL: due again at once'; end if;
  update trial_followups set released_at = now() - interval '6 minutes' where booking_id = ben;
  select count(*) into n from public.bot_claim_trial_followups(null, noon);
  if n <> 1 then raise exception 'FAIL: not due after a release'; end if;
  -- Answers: only this parent, in this business; the latest tap; the same tap again is 'same'.
  if (select a.result from public.bot_answer_trial_followup(wa, nora, ben, 'sign_up') a) <> 'not_found' then raise exception 'FAIL: another parent answered'; end if;
  if (select a.result from public.bot_answer_trial_followup(wb, lee, ben, 'sign_up') a) <> 'not_found' then raise exception 'FAIL: answered through B'; end if;
  if (select a.result from public.bot_answer_trial_followup(wb, leeb, ben, 'sign_up') a) <> 'not_found' then raise exception 'FAIL: B''s parent answered A''s'; end if;
  if (select answer from trial_followups where booking_id = ben) is not null then raise exception 'FAIL: a refused answer was saved'; end if;
  if (select a.result from public.bot_answer_trial_followup(wa, lee, ben, 'not_now') a) <> 'saved' then raise exception 'FAIL: not_now not saved'; end if;
  if (select a.result from public.bot_answer_trial_followup(wa, lee, ben, 'not_now') a) <> 'same' then raise exception 'FAIL: second tap'; end if;
  if public.bot_release_trial_followup(wa, ben) then raise exception 'FAIL: released after an answer'; end if;
  -- With the answer: which trial, for the staff alert; nothing for anyone else's.
  select * into r from public.bot_answer_trial_followup(wa, lee, ben, 'not_now');
  if (r.service_name, r.student_name, r.start_at) is distinct from ('Trial lesson'::text, 'Ben'::text, '2027-03-01 16:00+08'::timestamptz)
    then raise exception 'FAIL: the trial is %', r; end if;
  select * into r from public.bot_answer_trial_followup(wb, leeb, ben, 'sign_up');
  if coalesce(r.service_name, r.student_name, r.start_at::text) is not null then raise exception 'FAIL: a refused answer named the trial'; end if;
  if (select a.result from public.bot_answer_trial_followup(wa, lee, ben, 'sign_up') a) <> 'saved' then raise exception 'FAIL: a late change of mind'; end if;
  -- Typed "stop": not after a sign-up; for a named trial or nothing else.
  if (select a.result from public.bot_answer_trial_followup(wa, lee, null, 'stop') a) <> 'not_found' then raise exception 'FAIL: typed stop after a sign-up'; end if;
  if (select a.result from public.bot_answer_trial_followup(wa, nora, null, 'stop') a) <> 'not_found' then raise exception 'FAIL: typed stop with no follow-up'; end if;
  begin perform public.bot_answer_trial_followup(wa, lee, null, 'sign_up'); raise exception 'FAIL: sign-up without a trial';
  exception when raise_exception then if sqlerrm <> 'Which trial?' then raise; end if; end;
  begin perform public.bot_answer_trial_followup(wa, lee, ben, 'maybe'); raise exception 'FAIL: unknown answer';
  exception when raise_exception then if sqlerrm <> 'Unknown answer' then raise; end if; end;
  update trial_followups set answer = 'not_now', sent_at = now() - interval '8 days' where booking_id = ben;
  if (select a.result from public.bot_answer_trial_followup(wa, lee, null, 'stop') a) <> 'not_found' then raise exception 'FAIL: typed stop 8 days later'; end if;
  -- Amy's is due until Lee stops Ben's: stop covers every trial of this parent, here only.
  update bookings set status = 'attended' where id in (amy, noras, benb);
  if pg_temp.due(noon) <> 'b1,a2,a3' then raise exception 'FAIL: the others aren''t due: "%"', pg_temp.due(noon); end if;
  update trial_followups set answer = null, sent_at = now() - interval '1 day' where booking_id = ben;
  if (select a.result from public.bot_answer_trial_followup(wa, lee, null, 'stop') a) <> 'saved' then raise exception 'FAIL: typed stop'; end if;
  if (select a.result from public.bot_answer_trial_followup(wa, lee, null, 'stop') a) <> 'same' then raise exception 'FAIL: typed stop twice'; end if;
  if pg_temp.due(noon) <> 'b1,a3' then raise exception 'FAIL: stop didn''t cover the second child, or went further: "%"', pg_temp.due(noon); end if;
  if public.bot_save_followup_permission(wa, lee, amy, null) <> 'stopped' then raise exception 'FAIL: asks after a stop'; end if;
  if public.bot_save_followup_permission(wa, lee, amy, true, h) <> 'stopped' then raise exception 'FAIL: a yes after a stop'; end if;
  -- A later "sign up" on the old message is saved; the stop stays.
  if (select a.result from public.bot_answer_trial_followup(wa, lee, ben, 'sign_up') a) <> 'saved' then raise exception 'FAIL: sign-up after a stop'; end if;
  if pg_temp.due(noon) <> 'b1,a3' then raise exception 'FAIL: another button undid the stop'; end if;
  -- The trial's booking deleted: the stop is kept.
  delete from bookings where id = ben;
  if pg_temp.due(noon) <> 'b1,a3' then raise exception 'FAIL: deleting a booking undid the stop'; end if;
  -- An adult who booked for themselves; both businesses at once, each with its own row.
  if (select array_agg(c.workspace_id::text || c.for_self::text order by c.for_self) from public.bot_claim_trial_followups(null, noon) c)
     <> array[wb::text || 'false', wa::text || 'true'] then raise exception 'FAIL: for_self or business'; end if;
end $$;
reset role;

-- Deleting the customer in the dashboard deletes their rows, and nobody else's.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';
do $$ begin
  begin perform 1 from public.trial_followups; raise exception 'FAIL: signed-in user read the table';
  exception when insufficient_privilege then null; end;
  begin perform public.bot_save_followup_permission('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a2', null);
        raise exception 'FAIL: signed-in user called bot_save_followup_permission';
  exception when insufficient_privilege then null; end;
  begin perform public.bot_claim_trial_followups(); raise exception 'FAIL: signed-in user called bot_claim_trial_followups';
  exception when insufficient_privilege then null; end;
  begin perform public.bot_release_trial_followup('10000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-0000000000a2');
        raise exception 'FAIL: signed-in user called bot_release_trial_followup';
  exception when insufficient_privilege then null; end;
  begin perform public.bot_answer_trial_followup('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a2', 'stop');
        raise exception 'FAIL: signed-in user called bot_answer_trial_followup';
  exception when insufficient_privilege then null; end;
  perform public.erase_customer('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-0000000000a1');
end $$;
reset role;
do $$ begin
  if exists (select 1 from public.trial_followups where contact_id = '30000000-0000-0000-0000-0000000000a1') then raise exception 'FAIL: rows left after erasing the customer'; end if;
  if (select count(*) from public.trial_followups) <> 2 then raise exception 'FAIL: erasing one customer touched another''s rows'; end if;
end $$;
set local role anon;
do $$ begin
  begin perform 1 from public.trial_followups; raise exception 'FAIL: anon read the table';
  exception when insufficient_privilege then null; end;
  begin perform public.bot_claim_trial_followups(); raise exception 'FAIL: anon called bot_claim_trial_followups';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

select 'PASS' as result;
rollback;
