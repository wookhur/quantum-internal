/**
 * 통화별 합계.
 *
 * 원화와 달러를 더하면 원화처럼 보이는 엉뚱한 수가 나온다. $500 짜리 한 건이
 * 섞이는 순간 「총 매출 ₩3,200,500」 이 되고, 그 숫자를 보고 판단하면 틀린다.
 * `monthlyReceivables` · `overdueCarryover` 와 같은 규칙이다 — 섞지 않는다.
 *
 * 합계는 통화마다 따로 내고, 화면에는 **실제로 금액이 있는 통화만** 적는다.
 * 전부 원화인 지금은 「₩…」 한 줄만 나오므로 쓰던 화면이 달라지지 않는다.
 */

export type Currency = 'KRW' | 'USD'

export interface ByCurrency {
  KRW: number
  USD: number
}

export const ZERO_BY_CURRENCY: ByCurrency = { KRW: 0, USD: 0 }

/** 적히지 않았거나 모르는 값은 원화다 — 기존 데이터 전부가 그렇다. */
export function currencyOf(row: { currency?: string | null }): Currency {
  return (row.currency || '').trim().toUpperCase() === 'USD' ? 'USD' : 'KRW'
}

/** 통화별로 나눠 더한다. 금액이 없거나 숫자가 아니면 0으로 본다. */
export function sumByCurrency<T extends { currency?: string | null }>(
  rows: T[],
  amountOf: (row: T) => number | null | undefined,
): ByCurrency {
  const out: ByCurrency = { KRW: 0, USD: 0 }
  for (const r of rows) {
    const n = Number(amountOf(r) ?? 0)
    if (!Number.isFinite(n) || n === 0) continue
    out[currencyOf(r)] += n
  }
  return out
}

/**
 * 화면에 적을 통화 — 금액이 있는 것만, 원화 먼저.
 *
 * 전부 0이면 `['KRW']` 를 돌려준다. 아무것도 안 적으면 칸이 비어 '고장 났나' 싶으므로
 * 「0 원」 한 줄은 남긴다.
 */
export function presentCurrencies(b: ByCurrency): Currency[] {
  const out: Currency[] = []
  if (b.KRW !== 0) out.push('KRW')
  if (b.USD !== 0) out.push('USD')
  return out.length > 0 ? out : ['KRW']
}

/** 통화가 둘 이상 섞여 있는가 — 섞였을 때만 화면에 줄을 늘린다. */
export function isMixedCurrency(b: ByCurrency): boolean {
  return b.KRW !== 0 && b.USD !== 0
}
