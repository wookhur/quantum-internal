-- 원서·에세이 약정이 해를 넘을 수 있게.
--
-- 총액을 나누는 기준이 '시작월 ~ 그해 12월' 로 못박혀 있었다. 입시 일정상
-- 대부분 그렇지만, 11월에 시작해 이듬해 1월까지 가는 약정이 실제로 있다
-- (홍예빈 · Isabela, $4,404 을 11·12·1월 세 달로). 종전에는 12월 너머로 적은
-- 달이 조용히 버려져 2개월로 나뉘었고, 월 지급액이 $2,202 로 부풀었다.
--
-- term_end_month = 약정 종료월(총액을 나눌 마지막 달). 비우면 종전대로 그해 12월.
-- 기존 end_month(지급 종료월 — 중간에 끊을 때)와는 다른 칸이다. 둘을 합치면
-- 중간에 끊었을 때 월액이 올라가, 못 받은 달의 몫이 받은 달로 옮겨 붙는다.
--
-- 기존 행은 전부 null 이므로 계산이 하나도 바뀌지 않는다.
-- 여러 번 실행해도 안전하다.

alter table essay_service_plans
  add column if not exists term_end_month text;

-- 확인
select column_name, data_type
from information_schema.columns
where table_name = 'essay_service_plans'
order by ordinal_position;
