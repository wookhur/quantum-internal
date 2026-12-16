-- 학교별 에세이 담당자
--
-- 한 학생의 원서를 여러 에디터가 나눠 맡는 일이 흔한데 적을 데가 없었다.
-- 그래서 대학명 칸에 'Rutgers w/t Evelyn' 처럼 섞여 들어갔고, 그러면
--   ① 학교별 합격 통계가 안 나오고 (같은 학교가 담당자 수만큼 쪼개진다)
--   ② 관리비를 누구에게 얼마나 줘야 하는지가 안 보인다.
--
-- 비워 두면 학생정보의 에세이에디터가 맡은 것으로 본다. 기존 모든 줄은
-- 비어 있으므로 종전과 똑같이 동작한다.

alter table student_applications
  add column if not exists essay_editor text;

-- 확인
select count(*) filter (where essay_editor is not null) as 학교별담당,
       count(*) as 전체원서
from student_applications;

-- 대학명 칸에 담당자가 섞여 들어간 줄 찾기 (정리 대상)
select sa.id, coalesce(ss.korean_name, ss.name) as 학생, sa.university
from student_applications sa
join service_students ss on ss.id = sa.student_id
where sa.university ilike '%w/t%'
   or sa.university ilike '%with %'
order by 학생, sa.sort_order;
