-- 금액으로 약속한 인센티브
--
-- 지금까지 계약 인센티브는 전부 정률이었다 — 회차 수금액(부가세 제외) × %.
-- 그런데 원서서비스처럼 계약서도 요율표도 없이 구두로 잇는 건은 "이 건 팔았으니
-- 얼마" 로 정해진다. 그걸 %로 바꿔 적으려면 매번 손으로 나눠야 하고, 수금액이
-- 바뀌면 약속한 금액과 어긋난다.
--
-- fixed_amount 가 적혀 있으면 percentage 대신 그 금액을 쓴다. 회차마다 되풀이되면
-- 한 건에 여러 번 나가므로 기준 회차(계약의 첫 회차) 하나에만 걸리고, 그 회차가
-- 수금되면 지급 대상이 된다.
--
-- 비어 있는 기존 모든 줄은 종전과 똑같이 정률로 계산된다. 이미 지급된 건은
-- 아무것도 바뀌지 않는다.

alter table contract_incentives
  add column if not exists fixed_amount numeric;

-- 확인 — 지금은 전부 0건이어야 한다
select count(*) filter (where fixed_amount is not null) as 금액지정,
       count(*) filter (where fixed_amount is null) as 정률,
       count(*) as 전체
from contract_incentives;
