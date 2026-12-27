-- ============================================================
-- 기간 분할 지급 — 총액을 몇 달에 걸쳐 나눠 지급
-- ------------------------------------------------------------
-- 컨설턴트는 미팅 횟수로 값이 매겨진다 (연 관리비 ÷ 횟수, 또는 미팅 2회 = 1개월분).
-- 에세이 에디터와 단기 프리랜서는 그렇지 않다 — 맡은 학교 수로 총액이 먼저
-- 정해지고, 그걸 몇 달에 걸쳐 나눠 받는다. 미팅 리포트를 몇 번 올렸는지는
-- 금액과 상관이 없다.
--
-- 여기에 '언제부터 언제까지, 총 얼마' 를 적어 두면 그 기간의 매달
-- 총액 ÷ 개월수가 인보이스 청구 목록에 한 줄씩 저절로 올라온다.
-- 마지막 달이 잔액을 받아, 다 더하면 총액과 1원도 어긋나지 않는다.
--
-- 예) Soomee Park, 2026-09 ~ 2026-12, 400만원, 메모 '원서·에세이 5개교'
--     → 9·10·11·12월에 각 100만원 한 줄씩.
--
-- essay_service_plans 와 계산은 같지만 거는 대상이 다르다 — 그쪽은 학생 한 명의
-- 원서·에세이에 걸리고, 이쪽은 사람에게 걸린다. 학생과 묶이지 않는 단기 건
-- (번역·자료조사 등)도 여기로 들어온다.
--
-- 약정이 걸린 달에는 그 사람의 에세이 에디터 미팅 청구가 뜨지 않는다 — 같은
-- 일을 두 번 청구하게 되기 때문이다. 관리비는 다른 일의 대가라 그대로 둔다.
-- Safe to re-run.
-- ============================================================

create table if not exists public.partner_payment_plans (
  id           uuid primary key default gen_random_uuid(),
  person_key   text not null,               -- consultantNameKey(정규화 이름)
  person_name  text not null,               -- 보여줄 이름
  start_month  text not null,               -- 'YYYY-MM'
  end_month    text not null,               -- 'YYYY-MM' — 총액을 나누는 마지막 달
  total_amount numeric not null default 0,
  currency     text not null default 'KRW', -- 'KRW' | 'USD'
  note         text,                        -- 인보이스 항목명으로 그대로 들어간다
  created_by   uuid,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists partner_payment_plans_person_idx
  on public.partner_payment_plans (person_key);

alter table public.partner_payment_plans enable row level security;

-- 열람: 로그인한 직원 전원 (본인 청구 목록이 이 표에서 나온다)
drop policy if exists partner_payment_plans_read on public.partner_payment_plans;
create policy partner_payment_plans_read on public.partner_payment_plans
  for select to authenticated
  using (true);

-- 입력·수정: 관리자 / C레벨 / 회계 — 인보이스설정 메뉴와 같은 권한.
-- 에디터가 제 지급액을 스스로 정하면 안 된다.
drop policy if exists partner_payment_plans_write on public.partner_payment_plans;
create policy partner_payment_plans_write on public.partner_payment_plans
  for all to authenticated
  using       (exists (select 1 from public.profiles
                        where id = auth.uid() and role = any (array['admin','c_level','account'])))
  with check  (exists (select 1 from public.profiles
                        where id = auth.uid() and role = any (array['admin','c_level','account'])));

comment on table public.partner_payment_plans is
  '기간 분할 지급 약정. 매달 total_amount / (start_month~end_month 개월수)가 청구 목록에 뜬다. 마지막 달이 잔액.';

notify pgrst, 'reload schema';
