-- 계약자 거주국가 — 사람이 직접 지정하는 칸.
--
-- 거주국가는 「지역」 칸 → 주소 → 학교·전화 추정 순으로 읽는데, 셋 다 비어 있거나
-- 주소에 본가가 적혀 있으면 바로잡을 길이 없었다. 이 칸이 있으면 계약 수정 화면에서
-- 바로 지정할 수 있고, 지정한 값은 어떤 추정보다 먼저 쓰인다.
--
-- 실행: Supabase 대시보드 → SQL Editor
alter table contracts
  add column if not exists residence_country text;
