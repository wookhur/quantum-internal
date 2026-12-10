/**
 * 계약자 거주국가별 계약금액.
 *
 * 계약에는 거주국가 칸이 없다. 리드에만 있고(residence_country), 그것도 비어 있는
 * 경우가 많아 도시·전화·학교·지역에서 되짚는 해석기(resolveInstant)를 쓴다.
 * 계약의 98% 가 리드와 이어져 있으므로 이어진 리드를 먼저 보고, 없으면 계약에
 * 적힌 학교·연락처로 한 번 더 시도한다. 그래도 모르면 '미입력' 으로 모아 둔다 —
 * 조용히 빼면 합계가 총 계약금액과 안 맞아 숫자를 믿을 수 없게 된다.
 *
 * 달러 계약을 원화와 섞어 더하지 않는다. $47,500 이 47,500원으로 합산되면
 * 국가별 비교가 통째로 뒤집힌다 — 화면의 다른 집계와 같은 규칙이다.
 */
import { resolveInstant } from '@/lib/leadLocation'

export const UNKNOWN_COUNTRY = '미입력'

export interface CountryLead {
  id: string
  residenceCountry?: string
  residenceCity?: string
  currentSchool?: string
  region?: string
  phone?: string
}

export interface CountryContract {
  id: string
  leadId?: string
  totalAmount: number
  paidAmount?: number
  outstandingAmount?: number
  currency?: 'KRW' | 'USD'
  status?: string
  /** 리드가 없을 때 되짚을 거리 */
  schoolName?: string
  phone?: string
  parentPhone?: string
}

/** 통화별 금액. 섞어 더하지 않는다. */
export interface ByCurrency {
  KRW: number
  USD: number
}

export interface CountryStat {
  country: string
  count: number
  /** 계약 금액 합 */
  amount: ByCurrency
  /** 수금액 합 */
  paid: ByCurrency
  /** 미수금 합 — 취소·해지 계약은 뺀다(더 이상 받을 돈이 아니다) */
  outstanding: ByCurrency
  /** 취소·해지 건수 */
  cancelled: number
}

const zero = (): ByCurrency => ({ KRW: 0, USD: 0 })

function isDead(status?: string): boolean {
  return status === 'cancelled' || status === 'terminated'
}

/**
 * 계약 한 건의 거주국가(한글명).
 *
 * 이어진 리드 → 계약에 적힌 학교·연락처 순. 둘 다 모르면 '미입력'.
 */
export function contractCountryName(
  contract: CountryContract,
  lead?: CountryLead | null,
): string {
  if (lead) {
    const resolved = resolveInstant({
      city: lead.residenceCity,
      school: lead.currentSchool,
      region: lead.region,
      phone: lead.phone,
    })
    const name = (resolved?.country || lead.residenceCountry || '').trim()
    if (name) return name
  }
  // 리드가 없거나 리드로도 모를 때 — 계약서에 적힌 것으로 한 번 더
  const fallback = resolveInstant({
    school: contract.schoolName,
    phone: contract.parentPhone || contract.phone,
  })
  return (fallback?.country || '').trim() || UNKNOWN_COUNTRY
}

/**
 * 거주국가별로 묶은 집계. 금액이 큰 나라부터.
 *
 * 정렬은 원화 계약금액 → 달러 계약금액 → 건수 순이다. 원화가 주력이라 원화를
 * 앞에 두되, 달러만 있는 나라가 맨 뒤로 밀리지 않게 달러도 본다.
 */
export function summarizeByCountry(input: {
  contracts: CountryContract[]
  leads: CountryLead[]
}): { rows: CountryStat[]; total: CountryStat } {
  const leadById = new Map(input.leads.map(l => [l.id, l]))
  const acc = new Map<string, CountryStat>()

  const bump = (k: string): CountryStat => {
    let v = acc.get(k)
    if (!v) {
      v = { country: k, count: 0, amount: zero(), paid: zero(), outstanding: zero(), cancelled: 0 }
      acc.set(k, v)
    }
    return v
  }

  for (const c of input.contracts) {
    const country = contractCountryName(c, c.leadId ? leadById.get(c.leadId) : null)
    const cur: keyof ByCurrency = c.currency === 'USD' ? 'USD' : 'KRW'
    const v = bump(country)
    v.count += 1
    v.amount[cur] += c.totalAmount || 0
    v.paid[cur] += c.paidAmount || 0
    if (isDead(c.status)) v.cancelled += 1
    else v.outstanding[cur] += c.outstandingAmount || 0
  }

  const rows = [...acc.values()].sort(
    (a, b) =>
      (b.amount.KRW - a.amount.KRW) ||
      (b.amount.USD - a.amount.USD) ||
      (b.count - a.count) ||
      a.country.localeCompare(b.country, 'ko'),
  )

  const total = rows.reduce<CountryStat>(
    (s, r) => ({
      country: '전체',
      count: s.count + r.count,
      amount: { KRW: s.amount.KRW + r.amount.KRW, USD: s.amount.USD + r.amount.USD },
      paid: { KRW: s.paid.KRW + r.paid.KRW, USD: s.paid.USD + r.paid.USD },
      outstanding: {
        KRW: s.outstanding.KRW + r.outstanding.KRW,
        USD: s.outstanding.USD + r.outstanding.USD,
      },
      cancelled: s.cancelled + r.cancelled,
    }),
    { country: '전체', count: 0, amount: zero(), paid: zero(), outstanding: zero(), cancelled: 0 },
  )

  return { rows, total }
}
