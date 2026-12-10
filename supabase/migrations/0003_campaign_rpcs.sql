-- Giai đoạn 5: tạo campaign, quản lý thành viên, gắn tài liệu đi qua RPC để luôn ghi audit log.
-- Bỏ các policy INSERT/DELETE trực tiếp cho campaigns và campaign_members: client không ghi thẳng được nữa.

drop policy if exists campaigns_insert on public.campaigns;
drop policy if exists members_insert on public.campaign_members;
drop policy if exists members_delete on public.campaign_members;
drop policy if exists docs_insert on public.campaign_documents;

-- 5.1 Tạo campaign (chỉ org admin). Người tạo tự thành admin của campaign (trigger add_creator_as_admin).
create or replace function public.create_campaign(
  p_code text, p_name text, p_description text default null, p_deadline date default null
) returns public.campaigns language plpgsql security definer set search_path = public as $$
declare
  c public.campaigns;
begin
  if auth.uid() is null or not exists (select 1 from users where id = auth.uid() and is_org_admin) then
    raise exception 'forbidden: only org admins can create campaigns' using errcode = '42501';
  end if;

  insert into campaigns (code, name, description, deadline, owner_id, created_by)
  values (upper(trim(p_code)), trim(p_name), nullif(trim(p_description), ''), p_deadline, auth.uid(), auth.uid())
  returning * into c;

  perform log_event('campaign.created', 'campaign', c.id, c.id, null,
                    jsonb_build_object('code', c.code, 'name', c.name, 'deadline', c.deadline));
  return c;
end $$;

-- 5.3 Thêm thành viên bằng email (chỉ admin của campaign). Người đó phải đã có tài khoản.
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

create or replace function public.remove_member(p_campaign uuid, p_user uuid, p_role public.app_role)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform require_role(p_campaign, array['admin']::app_role[]);

  if p_role = 'admin' and (select count(*) from campaign_members where campaign_id = p_campaign and role = 'admin') <= 1 then
    raise exception 'cannot remove the last admin of a campaign' using errcode = '22023';
  end if;

  delete from campaign_members where campaign_id = p_campaign and user_id = p_user and role = p_role;
  if found then
    perform log_event('member.removed', 'campaign_member', p_user, p_campaign, null, jsonb_build_object('role', p_role));
  end if;
end $$;

-- 5.2 Ghi bản ghi tài liệu sau khi server đã lưu file và trích text.
create or replace function public.add_campaign_document(
  p_campaign uuid, p_kind public.document_kind, p_file_path text, p_file_name text,
  p_sha256 text, p_extracted_text text, p_page_count int
) returns public.campaign_documents language plpgsql security definer set search_path = public as $$
declare
  d public.campaign_documents;
begin
  perform require_role(p_campaign, array['admin']::app_role[]);

  insert into campaign_documents (campaign_id, kind, file_path, file_name, sha256, extracted_text, uploaded_by)
  values (p_campaign, p_kind, p_file_path, p_file_name, p_sha256, p_extracted_text, auth.uid())
  returning * into d;

  perform log_event('document.added', 'campaign_document', d.id, p_campaign, null,
                    jsonb_build_object('file_name', p_file_name, 'kind', p_kind, 'sha256', p_sha256,
                                       'pages', p_page_count, 'chars', length(coalesce(p_extracted_text, ''))));
  return d;
end $$;

-- Admin cần thấy email của người mình vừa thêm; policy users_select đã cho thấy người cùng campaign.
-- Liệt kê thành viên kèm email trong một lần gọi.
create or replace function public.list_members(p_campaign uuid)
returns table (user_id uuid, email text, full_name text, role public.app_role, added_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_campaign) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select m.user_id, u.email, u.full_name, m.role, m.created_at
      from campaign_members m join users u on u.id = m.user_id
     where m.campaign_id = p_campaign
     order by u.email, m.role;
end $$;
