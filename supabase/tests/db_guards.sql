-- Kiểm tra các chốt chặn trong database (tiêu chí hoàn thành của 4.2, 4.5; kịch bản #3, #5, #10, #14).
-- Chạy:  supabase db reset  &&  psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/tests/db_guards.sql
-- Mọi thứ chạy trong một transaction và ROLLBACK ở cuối, nên không để lại dữ liệu.
-- Mỗi khối DO in "PASS ..." nếu bị chặn đúng như mong đợi, hoặc ném lỗi "FAIL ..." nếu lọt.

begin;

-- Dữ liệu tạm: 2 người dùng, 1 campaign, 1 version đang in_review
insert into auth.users (id, email, instance_id, aud, role)
values ('00000000-0000-0000-0000-0000000000a1', 'maker@test.local',   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
       ('00000000-0000-0000-0000-0000000000a2', 'checker@test.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

insert into public.campaigns (id, code, name, owner_id, created_by)
values ('00000000-0000-0000-0000-0000000000c1', 'TEST', 'Test campaign',
        '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1');
insert into public.assets (id, campaign_id, name, created_by)
values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'A04', '00000000-0000-0000-0000-0000000000a1');
insert into public.asset_versions (id, asset_id, campaign_id, version_no, file_path, file_name, mime_type, size_bytes, sha256, uploaded_by)
values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1',
        1, 'x/y/a04.png', 'a04.png', 'image/png', 1000, repeat('a', 64), '00000000-0000-0000-0000-0000000000a1');
update public.asset_versions set status = 'scoring'   where id = '00000000-0000-0000-0000-0000000000e1';
update public.asset_versions set status = 'in_review' where id = '00000000-0000-0000-0000-0000000000e1';

-- 1. Chuyển trạng thái nhảy cóc in_review → released
do $$ begin
  update public.asset_versions set status = 'released' where id = '00000000-0000-0000-0000-0000000000e1';
  raise exception 'FAIL: in_review -> released was allowed';
exception when sqlstate '22023' then raise notice 'PASS invalid transition blocked';
end $$;

-- 2. Đổi file của version đã có
do $$ begin
  update public.asset_versions set file_path = 'hack.png' where id = '00000000-0000-0000-0000-0000000000e1';
  raise exception 'FAIL: file_path was changed';
exception when sqlstate '42501' then raise notice 'PASS file is immutable';
end $$;

-- 3. Người upload tự duyệt
do $$ begin
  insert into public.review_decisions (version_id, reviewer_id, action)
  values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', 'approve');
  raise exception 'FAIL: self-review was allowed';
exception when sqlstate '42501' then raise notice 'PASS self-review blocked';
end $$;

-- 4. Reject không có comment
do $$ begin
  insert into public.review_decisions (version_id, reviewer_id, action)
  values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a2', 'reject');
  raise exception 'FAIL: reject without comment was allowed';
exception when check_violation then raise notice 'PASS reject needs comment';
end $$;

-- 5. Sửa và xoá audit log (đã có dòng do trigger chuyển trạng thái ghi ở trên)
do $$ begin
  update public.audit_logs set action = 'tampered';
  raise exception 'FAIL: audit log UPDATE was allowed';
exception when sqlstate '42501' then raise notice 'PASS audit UPDATE blocked';
end $$;
do $$ begin
  delete from public.audit_logs;
  raise exception 'FAIL: audit log DELETE was allowed';
exception when sqlstate '42501' then raise notice 'PASS audit DELETE blocked';
end $$;

-- 6. Version đã release bị khoá
update public.asset_versions set status = 'approved' where id = '00000000-0000-0000-0000-0000000000e1';
update public.asset_versions set status = 'released' where id = '00000000-0000-0000-0000-0000000000e1';
do $$ begin
  update public.asset_versions set status = 'rejected' where id = '00000000-0000-0000-0000-0000000000e1';
  raise exception 'FAIL: released version was changed';
exception when sqlstate '42501' then raise notice 'PASS released version locked';
end $$;

-- 7. Đánh Trượt mà không có trích dẫn đã xác minh
insert into public.scoring_jobs (id, version_id, status) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000e1', 'succeeded');
do $$ begin
  insert into public.check_results (version_id, job_id, check_type, score, verdict, reason, model_version, prompt_version, raw_response)
  values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1', 'mas', 10, 'fail', 'x', 'm', 'v1', '{}');
  raise exception 'FAIL: fail verdict without verified quote was allowed';
exception when check_violation then raise notice 'PASS fail needs verified quote';
end $$;

select count(*) as audit_rows_written from public.audit_logs;

rollback;
