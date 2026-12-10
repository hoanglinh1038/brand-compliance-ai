-- English notification texts for databases created before 0001/0003 were translated.
-- Same function bodies as 0001_init.sql / 0003_campaign_rpcs.sql; safe to run on a fresh database too.

create or replace function public.submit_review(
  p_version uuid, p_action public.review_action, p_comment text default null,
  p_check_result uuid default null, p_override_verdict public.verdict default null, p_override_score int default null
) returns public.review_decisions language plpgsql security definer set search_path = public as $$
declare
  v public.asset_versions;
  d public.review_decisions;
begin
  select * into v from asset_versions where id = p_version for update;
  if not found then raise exception 'version not found' using errcode = 'P0002'; end if;
  perform require_role(v.campaign_id, array['checker']::app_role[]);

  insert into review_decisions (version_id, reviewer_id, action, check_result_id, override_verdict, override_score, comment)
  values (p_version, auth.uid(), p_action, p_check_result, p_override_verdict, p_override_score, p_comment)
  returning * into d;   -- guard_review blocks self-review and versions that are not in_review

  if p_action = 'approve' then
    update asset_versions set status = 'approved' where id = p_version;
  elsif p_action = 'reject' then
    update asset_versions set status = 'rejected' where id = p_version;
    insert into notifications (user_id, campaign_id, version_id, type, message)
    values (v.uploaded_by, v.campaign_id, p_version, 'rejected',
            'Version ' || v.version_no || ' of "' || (select name from assets where id = v.asset_id) || '" was rejected: ' || p_comment);
  end if;

  perform log_event('review.' || p_action::text, 'review_decision', d.id, v.campaign_id, p_version,
                    jsonb_build_object('check_result_id', p_check_result, 'override_verdict', p_override_verdict,
                                       'override_score', p_override_score, 'comment', p_comment));
  return d;
end $$;

create or replace function public.release_version(p_version uuid, p_note text default null)
returns public.releases language plpgsql security definer set search_path = public as $$
declare
  v public.asset_versions;
  r public.releases;
  c public.campaigns;
begin
  select * into v from asset_versions where id = p_version for update;
  if not found then raise exception 'version not found' using errcode = 'P0002'; end if;
  perform require_role(v.campaign_id, array['admin']::app_role[]);
  if v.status <> 'approved' then
    raise exception 'only approved versions can be released (current: %)', v.status using errcode = '22023';
  end if;

  insert into releases (version_id, released_by, file_sha256, note)
  values (p_version, auth.uid(), v.sha256, p_note) returning * into r;
  update asset_versions set status = 'released' where id = p_version;

  select * into c from campaigns where id = v.campaign_id;
  insert into notifications (user_id, campaign_id, version_id, type, message)
  values (c.owner_id, c.id, p_version, 'released',
          'Version ' || v.version_no || ' of "' || (select name from assets where id = v.asset_id) || '" was released for print.');

  perform log_event('version.released', 'release', r.id, v.campaign_id, p_version,
                    jsonb_build_object('sha256', v.sha256, 'note', p_note));
  return r;
end $$;

create or replace function public.add_member(p_campaign uuid, p_email text, p_role public.app_role)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
  v_name text;
begin
  perform require_role(p_campaign, array['admin']::app_role[]);

  select id into v_user from users where lower(email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'no account with email %', p_email using errcode = 'P0002';
  end if;

  insert into campaign_members (campaign_id, user_id, role, added_by)
  values (p_campaign, v_user, p_role, auth.uid())
  on conflict do nothing;

  if found then
    select name into v_name from campaigns where id = p_campaign;
    insert into notifications (user_id, campaign_id, type, message)
    values (v_user, p_campaign, 'member_added', 'You were added to campaign "' || v_name || '" as ' || p_role);
    perform log_event('member.added', 'campaign_member', v_user, p_campaign, null,
                      jsonb_build_object('email', lower(trim(p_email)), 'role', p_role));
  end if;
  return v_user;
end $$;
