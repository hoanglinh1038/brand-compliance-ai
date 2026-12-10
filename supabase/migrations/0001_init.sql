-- Brand Compliance AI — schema ban đầu (công việc 3.2, dùng lại ở 4.2, 4.4, 4.5)
-- Chạy trên Supabase (PostgreSQL 15+). CHƯA chạy thử: chạy `supabase db reset` để kiểm tra.
--
-- Cách phân quyền:
--   * Web/API gọi database bằng JWT của người dùng → RLS có hiệu lực.
--   * Mọi thay đổi trạng thái đi qua các hàm RPC SECURITY DEFINER bên dưới; các hàm này tự kiểm tra role.
--   * Worker dùng service role (bỏ qua RLS) nhưng vẫn bị các trigger chặn chuyển trạng thái sai.
--   * File nằm trong bucket private; chỉ server (service role) đọc/ghi và trả signed URL 10 phút.

create extension if not exists pgcrypto;

-- ───────────────────────── Kiểu dữ liệu ─────────────────────────
create type public.app_role       as enum ('maker', 'checker', 'admin');
create type public.version_status as enum ('draft', 'scoring', 'scoring_failed', 'in_review', 'approved', 'rejected', 'released');
create type public.check_type     as enum ('logo', 'brand', 'mas');
create type public.verdict        as enum ('pass', 'needs_review', 'fail');
create type public.job_status     as enum ('pending', 'running', 'succeeded', 'failed');
create type public.review_action  as enum ('approve', 'reject', 'override');
create type public.document_kind  as enum ('brand_guideline', 'regulation', 'other');

-- ───────────────────────── Bảng ─────────────────────────
create table public.users (
  id            uuid primary key references auth.users (id) on delete cascade,
  email         text not null unique,
  full_name     text,
  is_org_admin  boolean not null default false,   -- được tạo campaign mới
  created_at    timestamptz not null default now()
);

create table public.campaigns (
  id             uuid primary key default gen_random_uuid(),
  code           text not null unique check (code ~ '^[A-Z0-9-]{2,20}$'),  -- dùng trong tên file bản in
  name           text not null,
  description    text,
  owner_id       uuid not null references public.users (id),
  deadline       date,
  allowed_logos  text[] not null default '{}',     -- logo đối tác được duyệt thêm cho campaign này
  created_by     uuid not null references public.users (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- Role theo từng campaign. Một người có thể vừa maker vừa checker (để test luật chặn tự duyệt).
create table public.campaign_members (
  campaign_id  uuid not null references public.campaigns (id) on delete cascade,
  user_id      uuid not null references public.users (id) on delete cascade,
  role         public.app_role not null,
  added_by     uuid not null references public.users (id),
  created_at   timestamptz not null default now(),
  primary key (campaign_id, user_id, role)
);
create index on public.campaign_members (user_id);

create table public.campaign_documents (
  id              uuid primary key default gen_random_uuid(),
  campaign_id     uuid not null references public.campaigns (id) on delete cascade,
  kind            public.document_kind not null,
  file_path       text not null,
  file_name       text not null,
  sha256          text not null,
  extracted_text  text,                 -- text trích bằng pdf-parse, dùng cho check 02
  uploaded_by     uuid not null references public.users (id),
  created_at      timestamptz not null default now()
);

create table public.assets (
  id           uuid primary key default gen_random_uuid(),
  campaign_id  uuid not null references public.campaigns (id) on delete cascade,
  name         text not null,
  created_by   uuid not null references public.users (id),
  created_at   timestamptz not null default now()
);
create index on public.assets (campaign_id);

create table public.asset_versions (
  id           uuid primary key default gen_random_uuid(),
  asset_id     uuid not null references public.assets (id),
  campaign_id  uuid not null references public.campaigns (id),   -- lặp lại để RLS kiểm tra nhanh
  version_no   int  not null check (version_no >= 1),
  status       public.version_status not null default 'draft',
  file_path    text not null,
  file_name    text not null,
  mime_type    text not null check (mime_type in ('image/png', 'image/jpeg', 'application/pdf')),
  size_bytes   bigint not null check (size_bytes > 0 and size_bytes <= 20 * 1024 * 1024),
  sha256       text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  uploaded_by  uuid not null references public.users (id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  locked_at    timestamptz,                                        -- đặt khi released
  unique (asset_id, version_no)
);
create index on public.asset_versions (campaign_id, status);

create table public.scoring_jobs (
  id            uuid primary key default gen_random_uuid(),
  version_id    uuid not null references public.asset_versions (id),
  status        public.job_status not null default 'pending',
  attempts      int not null default 0,
  max_attempts  int not null default 4,   -- 1 lần đầu + 3 lần thử lại (chờ 10s, 30s, 90s)
  next_run_at   timestamptz not null default now(),
  locked_at     timestamptz,
  locked_by     text,
  last_error    text,
  progress      int not null default 0 check (progress between 0 and 3),  -- đang ở check mấy / 3
  created_at    timestamptz not null default now(),
  finished_at   timestamptz
);
-- Mỗi version chỉ có tối đa 1 job đang chờ hoặc đang chạy.
create unique index scoring_jobs_one_active on public.scoring_jobs (version_id) where status in ('pending', 'running');
create index scoring_jobs_pick on public.scoring_jobs (status, next_run_at);

create table public.check_results (
  id                  uuid primary key default gen_random_uuid(),
  version_id          uuid not null references public.asset_versions (id),
  job_id              uuid not null references public.scoring_jobs (id),
  check_type          public.check_type not null,
  score               int not null check (score between 0 and 100),
  verdict             public.verdict not null,
  reason              text not null,
  rule_id             text,
  quote               text,
  quote_verified      boolean not null default false,
  page                int,
  bbox                jsonb,             -- [x, y, w, h] theo tỉ lệ 0–1
  confidence          numeric(3, 2) check (confidence between 0 and 1),
  logos_found         text[],
  other_findings      jsonb,
  injection_detected  boolean not null default false,
  downgraded_reason   text,              -- vì sao code hạ mức so với model
  model_version       text not null,
  prompt_version      text not null,
  input_tokens        int,
  output_tokens       int,
  latency_ms          int,
  raw_response        jsonb not null,
  created_at          timestamptz not null default now(),
  unique (job_id, check_type),
  check ((verdict = 'pass' and score >= 71) or (verdict = 'needs_review' and score between 31 and 70) or (verdict = 'fail' and score <= 30)),
  check (verdict <> 'fail' or (rule_id is not null and quote is not null and quote_verified))
);
create index on public.check_results (version_id);

create table public.review_decisions (
  id                uuid primary key default gen_random_uuid(),
  version_id        uuid not null references public.asset_versions (id),
  reviewer_id       uuid not null references public.users (id),
  action            public.review_action not null,
  check_result_id   uuid references public.check_results (id),
  override_verdict  public.verdict,
  override_score    int check (override_score between 0 and 100),
  comment           text,
  created_at        timestamptz not null default now(),
  -- coalesce: length(trim(NULL)) là NULL, và CHECK coi NULL là đạt → phải đổi NULL thành chuỗi rỗng
  check (action <> 'override' or (check_result_id is not null and override_verdict is not null and length(trim(coalesce(comment, ''))) > 0)),
  check (action <> 'reject' or length(trim(coalesce(comment, ''))) > 0)
);
create index on public.review_decisions (version_id);

create table public.releases (
  id           uuid primary key default gen_random_uuid(),
  version_id   uuid not null unique references public.asset_versions (id),
  released_by  uuid not null references public.users (id),
  file_sha256  text not null,
  note         text,
  released_at  timestamptz not null default now()
);

create table public.notifications (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.users (id) on delete cascade,
  campaign_id  uuid references public.campaigns (id) on delete cascade,
  version_id   uuid references public.asset_versions (id),
  type         text not null,              -- 'rejected' | 'released' | 'scoring_failed' | ...
  message      text not null,
  read_at      timestamptz,
  created_at   timestamptz not null default now()
);
create index on public.notifications (user_id, read_at);

create table public.audit_logs (
  id           bigint generated always as identity primary key,
  actor_id     uuid references public.users (id),   -- null = hệ thống / worker
  action       text not null,                        -- 'version.uploaded', 'review.override', ...
  entity_type  text not null,
  entity_id    uuid,
  campaign_id  uuid references public.campaigns (id),
  version_id   uuid references public.asset_versions (id),
  details      jsonb not null default '{}',
  created_at   timestamptz not null default now()
);
create index on public.audit_logs (campaign_id, created_at);
create index on public.audit_logs (version_id, created_at);

-- ───────────────────────── Hàm hỗ trợ phân quyền ─────────────────────────
create or replace function public.has_role(p_campaign uuid, p_roles public.app_role[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from campaign_members
    where campaign_id = p_campaign and user_id = auth.uid() and role = any (p_roles)
  );
$$;

create or replace function public.is_member(p_campaign uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from campaign_members where campaign_id = p_campaign and user_id = auth.uid());
$$;

-- Ném lỗi 42501 (insufficient_privilege); API đổi mã này thành HTTP 403.
create or replace function public.require_role(p_campaign uuid, p_roles public.app_role[])
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.has_role(p_campaign, p_roles) then
    raise exception 'forbidden: requires role % on campaign %', p_roles, p_campaign using errcode = '42501';
  end if;
end $$;

-- ───────────────────────── Trigger: chỉ thêm, không sửa/xoá ─────────────────────────
create or replace function public.forbid_mutation()
returns trigger language plpgsql as $$
begin
  raise exception '% on % is not allowed (append-only)', tg_op, tg_table_name using errcode = '42501';
end $$;

create trigger audit_logs_append_only before update or delete on public.audit_logs
  for each row execute function public.forbid_mutation();
create trigger audit_logs_no_truncate before truncate on public.audit_logs
  for each statement execute function public.forbid_mutation();
create trigger check_results_append_only before update or delete on public.check_results
  for each row execute function public.forbid_mutation();
create trigger review_decisions_append_only before update or delete on public.review_decisions
  for each row execute function public.forbid_mutation();
create trigger releases_append_only before update or delete on public.releases
  for each row execute function public.forbid_mutation();
create trigger asset_versions_no_delete before delete on public.asset_versions
  for each row execute function public.forbid_mutation();

-- ───────────────────────── Trigger: máy trạng thái version ─────────────────────────
create or replace function public.guard_version_transition()
returns trigger language plpgsql as $$
declare
  v_step text := old.status::text || '>' || new.status::text;
begin
  if old.status = 'released' then
    raise exception 'version % is released and locked', old.id using errcode = '42501';
  end if;

  if new.file_path is distinct from old.file_path or new.sha256 is distinct from old.sha256
     or new.version_no is distinct from old.version_no or new.asset_id is distinct from old.asset_id
     or new.campaign_id is distinct from old.campaign_id or new.uploaded_by is distinct from old.uploaded_by then
    raise exception 'file and identity columns of a version are immutable' using errcode = '42501';
  end if;

  if new.status is distinct from old.status then
    if v_step <> all (array[
      'draft>scoring', 'scoring>in_review', 'scoring>scoring_failed', 'scoring_failed>scoring',
      'in_review>approved', 'in_review>rejected', 'approved>released'
    ]) then
      raise exception 'invalid status transition %', v_step using errcode = '22023';
    end if;

    insert into public.audit_logs (actor_id, action, entity_type, entity_id, campaign_id, version_id, details)
    values (auth.uid(), 'version.status_changed', 'asset_version', new.id, new.campaign_id, new.id,
            jsonb_build_object('from', old.status, 'to', new.status));
  end if;

  if new.status = 'released' then
    new.locked_at := now();
  end if;
  new.updated_at := now();
  return new;
end $$;

create trigger asset_versions_guard before update on public.asset_versions
  for each row execute function public.guard_version_transition();

-- ───────────────────────── Trigger: luật review ─────────────────────────
create or replace function public.guard_review()
returns trigger language plpgsql as $$
declare
  v public.asset_versions;
begin
  select * into v from public.asset_versions where id = new.version_id;

  if v.uploaded_by = new.reviewer_id then
    raise exception 'uploader cannot review their own version' using errcode = '42501';
  end if;
  if v.status <> 'in_review' then
    raise exception 'version is %, only in_review versions can be reviewed', v.status using errcode = '22023';
  end if;
  if new.check_result_id is not null
     and not exists (select 1 from public.check_results where id = new.check_result_id and version_id = new.version_id) then
    raise exception 'check result does not belong to this version' using errcode = '22023';
  end if;
  return new;
end $$;

create trigger review_decisions_guard before insert on public.review_decisions
  for each row execute function public.guard_review();

-- ───────────────────────── RPC dùng từ API (chạy với JWT người dùng) ─────────────────────────
create or replace function public.log_event(
  p_action text, p_entity_type text, p_entity_id uuid,
  p_campaign uuid default null, p_version uuid default null, p_details jsonb default '{}'
) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_campaign is not null and not public.is_member(p_campaign) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  insert into audit_logs (actor_id, action, entity_type, entity_id, campaign_id, version_id, details)
  values (auth.uid(), p_action, p_entity_type, p_entity_id, p_campaign, p_version, coalesce(p_details, '{}'));
end $$;

-- Gọi sau khi server đã đưa file vào storage. Tạo version n+1 và job chấm điểm trong cùng transaction.
create or replace function public.create_version(
  p_asset uuid, p_file_path text, p_file_name text, p_mime text, p_size bigint, p_sha256 text
) returns public.asset_versions language plpgsql security definer set search_path = public as $$
declare
  a public.assets;
  v public.asset_versions;
  n int;
begin
  select * into a from assets where id = p_asset for update;   -- khoá để version_no không trùng
  if not found then raise exception 'asset not found' using errcode = 'P0002'; end if;
  perform require_role(a.campaign_id, array['maker']::app_role[]);

  select coalesce(max(version_no), 0) + 1 into n from asset_versions where asset_id = p_asset;

  insert into asset_versions (asset_id, campaign_id, version_no, file_path, file_name, mime_type, size_bytes, sha256, uploaded_by)
  values (p_asset, a.campaign_id, n, p_file_path, p_file_name, p_mime, p_size, p_sha256, auth.uid())
  returning * into v;

  perform log_event('version.uploaded', 'asset_version', v.id, a.campaign_id, v.id,
                    jsonb_build_object('version_no', n, 'sha256', p_sha256, 'size_bytes', p_size));

  update asset_versions set status = 'scoring' where id = v.id returning * into v;
  insert into scoring_jobs (version_id) values (v.id);
  return v;
end $$;

create or replace function public.request_rescore(p_version uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v public.asset_versions;
begin
  select * into v from asset_versions where id = p_version for update;
  if not found then raise exception 'version not found' using errcode = 'P0002'; end if;
  perform require_role(v.campaign_id, array['maker', 'admin']::app_role[]);

  update asset_versions set status = 'scoring' where id = p_version;   -- trigger chỉ cho scoring_failed > scoring
  insert into scoring_jobs (version_id) values (p_version);
  perform log_event('version.rescore_requested', 'asset_version', p_version, v.campaign_id, p_version);
end $$;

-- approve | reject | override. Override không đổi trạng thái và không sửa check_results.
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
  returning * into d;   -- trigger guard_review chặn tự duyệt và version không ở in_review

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

-- ───────────────────────── Hàm cho worker (chỉ service role) ─────────────────────────
create or replace function public.claim_scoring_job(p_worker text)
returns setof public.scoring_jobs language sql security definer set search_path = public as $$
  update scoring_jobs
     set status = 'running', locked_at = now(), locked_by = p_worker, attempts = attempts + 1
   where id = (
     select id from scoring_jobs
      where status = 'pending' and next_run_at <= now()
      order by created_at
      for update skip locked
      limit 1)
  returning *;
$$;

-- Job chạy quá 10 phút coi như treo, đưa về pending.
create or replace function public.reap_stuck_jobs()
returns int language sql security definer set search_path = public as $$
  with r as (
    update scoring_jobs set status = 'pending', locked_at = null, locked_by = null,
           last_error = coalesce(last_error, '') || ' [reaped after 10 min]'
     where status = 'running' and locked_at < now() - interval '10 minutes'
    returning 1)
  select count(*)::int from r;
$$;

revoke execute on function public.claim_scoring_job(text) from public, anon, authenticated;
revoke execute on function public.reap_stuck_jobs() from public, anon, authenticated;
grant execute on function public.claim_scoring_job(text) to service_role;
grant execute on function public.reap_stuck_jobs() to service_role;

-- ───────────────────────── Row Level Security ─────────────────────────
alter table public.users              enable row level security;
alter table public.campaigns          enable row level security;
alter table public.campaign_members   enable row level security;
alter table public.campaign_documents enable row level security;
alter table public.assets             enable row level security;
alter table public.asset_versions     enable row level security;
alter table public.scoring_jobs       enable row level security;
alter table public.check_results      enable row level security;
alter table public.review_decisions   enable row level security;
alter table public.releases           enable row level security;
alter table public.notifications      enable row level security;
alter table public.audit_logs         enable row level security;

-- users: thấy chính mình và người cùng campaign
create policy users_select on public.users for select to authenticated using (
  id = auth.uid() or exists (
    select 1 from campaign_members me join campaign_members other on other.campaign_id = me.campaign_id
    where me.user_id = auth.uid() and other.user_id = users.id)
);

-- campaigns
create policy campaigns_select on public.campaigns for select to authenticated using (public.is_member(id));
create policy campaigns_insert on public.campaigns for insert to authenticated with check (
  created_by = auth.uid() and exists (select 1 from users where id = auth.uid() and is_org_admin)
);
create policy campaigns_update on public.campaigns for update to authenticated
  using (public.has_role(id, array['admin']::app_role[])) with check (public.has_role(id, array['admin']::app_role[]));

-- Người tạo campaign tự thành admin của campaign đó
create or replace function public.add_creator_as_admin()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into campaign_members (campaign_id, user_id, role, added_by) values (new.id, new.created_by, 'admin', new.created_by);
  return new;
end $$;
create trigger campaigns_creator_admin after insert on public.campaigns
  for each row execute function public.add_creator_as_admin();

-- campaign_members: chỉ admin của campaign thêm/bớt
create policy members_select on public.campaign_members for select to authenticated using (public.is_member(campaign_id));
create policy members_insert on public.campaign_members for insert to authenticated
  with check (public.has_role(campaign_id, array['admin']::app_role[]) and added_by = auth.uid());
create policy members_delete on public.campaign_members for delete to authenticated
  using (public.has_role(campaign_id, array['admin']::app_role[]));

-- campaign_documents
create policy docs_select on public.campaign_documents for select to authenticated using (public.is_member(campaign_id));
create policy docs_insert on public.campaign_documents for insert to authenticated
  with check (public.has_role(campaign_id, array['admin']::app_role[]) and uploaded_by = auth.uid());

-- assets
create policy assets_select on public.assets for select to authenticated using (public.is_member(campaign_id));
create policy assets_insert on public.assets for insert to authenticated
  with check (public.has_role(campaign_id, array['maker']::app_role[]) and created_by = auth.uid());

-- asset_versions: chỉ đọc trực tiếp; tạo và đổi trạng thái qua RPC
create policy versions_select on public.asset_versions for select to authenticated using (public.is_member(campaign_id));

-- scoring_jobs, check_results, review_decisions, releases: thành viên campaign được đọc
create policy jobs_select on public.scoring_jobs for select to authenticated using (
  exists (select 1 from asset_versions v where v.id = version_id and public.is_member(v.campaign_id)));
create policy results_select on public.check_results for select to authenticated using (
  exists (select 1 from asset_versions v where v.id = version_id and public.is_member(v.campaign_id)));
create policy decisions_select on public.review_decisions for select to authenticated using (
  exists (select 1 from asset_versions v where v.id = version_id and public.is_member(v.campaign_id)));
create policy releases_select on public.releases for select to authenticated using (
  exists (select 1 from asset_versions v where v.id = version_id and public.is_member(v.campaign_id)));

-- notifications: chỉ của mình; chỉ được đánh dấu đã đọc
create policy notif_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notif_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

-- audit_logs: thành viên campaign được đọc; ghi qua log_event hoặc trigger
create policy audit_select on public.audit_logs for select to authenticated using (
  campaign_id is not null and public.is_member(campaign_id));

-- Không tạo policy INSERT/UPDATE/DELETE nào khác → mặc định bị từ chối với anon/authenticated.

-- ───────────────────────── Storage ─────────────────────────
-- Bucket private. Không có policy cho authenticated: chỉ server (service role) upload và tạo signed URL.
insert into storage.buckets (id, name, public) values ('assets', 'assets', false) on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('guidelines', 'guidelines', false) on conflict (id) do nothing;
