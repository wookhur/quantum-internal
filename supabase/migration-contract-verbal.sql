-- 구두 계약 표시
--
-- 원서서비스는 계약서까지 쓰지 않고 구두로 합의하는 일이 많다. 그런 건도 계약관리에
-- 등록해야 매출·수금·미수금에 잡히는데, 등록해 두면 나중에 "계약서 PDF 가 왜 없지" 하고
-- 찾아 헤매게 된다. 그래서 '계약서가 애초에 없는 건' 이라고 표시만 해 둔다.
-- 돈 계산(매출·수금·미수금·인센티브)은 서면 계약과 완전히 똑같다.

alter table contracts
  add column if not exists is_verbal boolean not null default false;

-- 확인
select count(*) filter (where is_verbal) as 구두,
       count(*) filter (where not is_verbal) as 서면,
       count(*) as 전체
from contracts;
