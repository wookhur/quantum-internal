-- 학생 분류 — 받는 서비스(컨설팅 / 원서서비스).
--
-- 장학 여부(scholarship)와는 다른 축이다. 장학생이면서 원서만 하는 학생이 있어서
-- 한 칸에 모으면 그 학생을 적을 자리가 없다. scholarship 칸은 그대로 둔다.
--
-- 실행: Supabase 대시보드 → SQL Editor

-- 1) 칸 추가. 기존 학생은 전부 컨설팅으로 시작한다.
alter table service_students
  add column if not exists service_type text not null default 'consulting';

-- 2) 장학생 중 김채원만 컨설팅으로 남기고, 나머지 장학생은 원서서비스로 옮긴다.
update service_students
set service_type = 'application'
where scholarship = true
  and coalesce(korean_name, '') <> '김채원'
  and coalesce(name, '') <> '김채원';

-- 3) 확인 — 분류별 인원. 네 줄의 합이 활성 학생 수와 같아야 한다.
select
  service_type,
  scholarship,
  count(*) as 인원
from service_students
where coalesce(status, 'active') not in ('finished', 'canceled', '완료', '취소')
group by service_type, scholarship
order by service_type, scholarship;

-- 4) 옮겨진 학생이 누구인지 — 이름이 다르게 적혀 있으면 여기서 확인하고 고친다.
select name, korean_name, scholarship, service_type
from service_students
where scholarship = true
order by korean_name nulls last, name;
