-- 원서별 지망 전공 1·2·3
--
-- 같은 학생도 학교마다 다른 전공을 쓴다 — A 대학엔 CS, B 대학엔 Applied Math.
-- 학생정보에 한 벌만 적어 두면 어느 학교에 뭘 썼는지 되짚을 수 없어 원서 줄마다 둔다.
alter table student_applications
  add column if not exists major1 text,
  add column if not exists major2 text,
  add column if not exists major3 text;

-- 확인
select
  count(*) as 전체_원서,
  count(major1) as 전공_적힌_원서
from student_applications;
