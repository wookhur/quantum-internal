/**
 * 기간 분할 지급 — 사람에게 '언제부터 언제까지, 총 얼마' 를 정해 두면 매달
 * 총액 ÷ 개월수가 청구 목록에 한 줄로 뜬다.
 *
 * 왜 따로 두는가. 컨설턴트는 미팅 횟수로 값이 매겨지지만(연 관리비 ÷ 횟수,
 * 또는 미팅 2회 = 1개월분), 에세이 에디터와 단기 프리랜서는 그렇지 않다 —
 * 맡은 학교 수로 총액이 먼저 정해지고 그걸 몇 달에 걸쳐 나눠 받는다. 미팅
 * 리포트를 몇 번 올렸는지는 금액과 상관이 없다.
 *
 * 원서·에세이 플랜(essay_service_plans)과 계산은 같지만 거는 대상이 다르다.
 * 그쪽은 '학생 한 명의 원서·에세이' 에 걸리고, 이쪽은 '사람' 에 걸린다.
 * 학생과 묶이지 않는 단기 건(번역·자료조사 등)도 여기로 들어온다.
 */

export type PlanCurrency = 'KRW' | 'USD'

export interface PaymentPlanTerm {
  startMonth: string      // 'YYYY-MM'
  endMonth: string        // 'YYYY-MM' — 총액을 나누는 마지막 달
  totalAmount: number
  currency?: PlanCurrency
}

/** 'YYYY-MM' → 연속된 달 번호. 해를 넘는 뺄셈은 달 번호만으로는 안 된다. */
export function monthIndex(m: string): number {
  if (!/^\d{4}-\d{2}$/.test(m || '')) return NaN
  const mm = Number(m.slice(5, 7))
  if (mm < 1 || mm > 12) return NaN
  return Number(m.slice(0, 4)) * 12 + mm - 1
}

/** 달 번호 → 'YYYY-MM' */
export function monthFromIndex(i: number): string {
  const y = Math.floor(i / 12)
  const m = (i % 12) + 1
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`
}

export function isMonth(m: string): boolean {
  return Number.isFinite(monthIndex(m))
}

/** 시작월~종료월 개월수. 거꾸로 적혀 있거나 형식이 틀리면 0. */
export function planMonthCount(term: Pick<PaymentPlanTerm, 'startMonth' | 'endMonth'>): number {
  const a = monthIndex(term.startMonth)
  const b = monthIndex(term.endMonth)
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0
  return b < a ? 0 : b - a + 1
}

/** 기간에 들어가는 달 목록 */
export function planMonths(term: Pick<PaymentPlanTerm, 'startMonth' | 'endMonth'>): string[] {
  const n = planMonthCount(term)
  if (!n) return []
  const a = monthIndex(term.startMonth)
  return Array.from({ length: n }, (_, i) => monthFromIndex(a + i))
}

/** 원은 1원, 달러는 1센트까지 나눈다 — 달러를 원처럼 반올림하면 $100.50 이 $101 이 된다. */
function unit(currency?: PlanCurrency): number {
  return currency === 'USD' ? 100 : 1
}

/**
 * 그 달에 나갈 금액.
 *
 * 마지막 달이 잔액을 받는다 — 그래야 매달 금액을 다 더했을 때 총액과 1원도
 * 어긋나지 않는다. 앞선 달을 올림해 버리면 마지막 달에 모자라고, 전부 내림만
 * 하면 총액에 못 미친 채 끝난다.
 */
export function planLineForMonth(
  term: PaymentPlanTerm,
  month: string,
): { amount: number; index: number; count: number } | null {
  const count = planMonthCount(term)
  if (!count) return null
  if (!isMonth(month) || month < term.startMonth || month > term.endMonth) return null
  const index = monthIndex(month) - monthIndex(term.startMonth) + 1

  const u = unit(term.currency)
  const totalMinor = Math.round((term.totalAmount || 0) * u)
  const baseMinor = Math.floor(totalMinor / count)
  const minor = index === count ? totalMinor - baseMinor * (count - 1) : baseMinor
  return { amount: minor / u, index, count }
}

/** 한 번도 안 나간 돈이 남지 않는지 — 화면에서 합계를 보여 줄 때 쓴다. */
export function planTotalPaid(term: PaymentPlanTerm): number {
  return planMonths(term).reduce((sum, m) => sum + (planLineForMonth(term, m)?.amount || 0), 0)
}

/** 설정 화면에서 저장을 막을 이유. 없으면 빈 문자열. */
export function planProblem(term: Partial<PaymentPlanTerm> & { personName?: string }): string {
  if (!(term.personName || '').trim()) return '이름을 고르세요'
  if (!isMonth(term.startMonth || '')) return '시작 년월을 적으세요'
  if (!isMonth(term.endMonth || '')) return '종료 년월을 적으세요'
  if ((term.endMonth || '') < (term.startMonth || '')) return '종료 년월이 시작 년월보다 빠릅니다'
  if (!((term.totalAmount || 0) > 0)) return '총금액을 적으세요'
  return ''
}
