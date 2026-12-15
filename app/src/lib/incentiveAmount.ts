/**
 * 계약 인센티브 — 한 회차에 얼마가 걸리는가.
 *
 * 돈이 실제로 나가는 계산이라 데이터 계층에서 떼어 둔다. 섞어 두면 숫자 하나
 * 확인하는 데 DB 가 필요해지고, 그러면 아무도 확인하지 않는다.
 *
 * 두 가지 방식이 있다.
 *  - 정률: 회차 수금액(부가세 제외) × %. 기존 모든 건이 이것이다.
 *  - 금액 지정: "이 건 팔았으니 얼마" 로 약속한 건(원서서비스처럼 요율표가 없는 경우).
 *    회차마다 되풀이되면 한 건에 여러 번 나가므로 기준 회차 하나에만 건다.
 */

export interface IncentiveRule {
  percentage: number
  /** 적혀 있으면 정률 대신 이 금액. 없거나 0 이하면 정률. */
  fixedAmount?: number | null
  /** 특정 회차에만 거는 인센티브(추가입금 등). 없으면 base 회차 전체가 대상. */
  installmentId?: string | null
  /** 회차별 요율 오버라이드 { installmentId: percent } */
  installmentOverrides?: Record<string, number> | null
}

export interface InstallmentRef {
  id: string
  /** 'base' 면 본 계약 회차, 그 밖은 추가입금 등 */
  category: string
  installmentOrder: number
}

export function hasFixedAmount(rule: IncentiveRule): boolean {
  return rule.fixedAmount != null && rule.fixedAmount > 0
}

/**
 * 금액 지정이 걸릴 기준 회차 — 계약 전체에 건 경우의 '첫 base 회차'.
 *
 * 첫 회차를 기준으로 삼는 이유: 수금이 시작되면 지급하는 것이 이 시스템의
 * 일관된 기준이고(정률도 회차 수금 시 지급), 마지막 회차로 미루면 잔금이
 * 늦어질 때 세일즈가 몇 달을 기다리게 된다.
 */
export function fixedAnchorInstallmentId(insts: InstallmentRef[]): string | undefined {
  return insts
    .filter(i => i.category === 'base')
    .sort((a, b) => a.installmentOrder - b.installmentOrder)[0]?.id
}

/**
 * 이 인센티브가 이 회차에 걸리는가.
 *
 * `anchorId` 는 fixedAnchorInstallmentId 의 값. 금액 지정이 아니면 안 쓴다.
 */
export function appliesToInstallment(
  rule: IncentiveRule,
  inst: InstallmentRef,
  anchorId: string | undefined,
): boolean {
  if (rule.installmentId) return inst.id === rule.installmentId
  if (inst.category !== 'base') return false
  // 금액 지정은 첫 회차에만 — 나머지 회차에는 줄 자체를 만들지 않는다
  if (hasFixedAmount(rule) && inst.id !== anchorId) return false
  return true
}

export interface IncentiveShare {
  amount: number
  /** 표기용 요율. 금액 지정이면 0 (요율이 없다). */
  percentage: number
  isFixed: boolean
}

/**
 * 이 회차에 걸리는 인센티브 금액.
 *
 * `amountExVat` 는 부가세를 뺀 회차 금액(수금됐으면 수금액, 아니면 예정액).
 * 금액 지정은 수금액과 무관하게 약속한 금액 그대로다 — 할인이 있어도 세일즈가
 * 받기로 한 돈은 그대로라는 뜻이고, 그게 '금액으로 약속했다'의 의미다.
 */
export function installmentIncentive(
  rule: IncentiveRule,
  amountExVat: number,
  installmentId: string,
): IncentiveShare {
  if (hasFixedAmount(rule)) {
    return { amount: Math.round(rule.fixedAmount as number), percentage: 0, isFixed: true }
  }
  const pct = rule.installmentOverrides?.[installmentId] ?? rule.percentage
  return { amount: Math.round(amountExVat * pct / 100), percentage: pct, isFixed: false }
}
