-- '합의로 지급 안 함' 을 적을 자리.
--
-- 돈이 나간 적이 없는 줄을 치우려고 '지급완료' 로 찍으면 지급 원장이 거짓이 되고,
-- 왜 안 줬는지도 남지 않는다. 실제로 강윤영·박여은 2026-10 원서·에세이를 두고
-- 그런 상황이 있었다 — 버그로 줄이 숨어 있던 것을 합의대로 처리된 것으로
-- 착각할 뻔했다. 지급 여부(received)와 따로 둔다.
--
-- 여러 번 실행해도 안전하다.

alter table incentive_status
  add column if not exists waived boolean not null default false,
  add column if not exists waived_reason text;

-- 확인
select column_name, data_type
from information_schema.columns
where table_name = 'incentive_status'
order by ordinal_position;
