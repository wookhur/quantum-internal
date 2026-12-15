/**
 * 원서 집계 — 목록 카드의 '원서 n개 · 합격 n' 한 줄.
 *
 * 데이터 계층에서 떼어 둔다. 이 계산은 supabase 와 아무 상관이 없고,
 * 섞어 두면 숫자 하나 확인하는 데 DB 연결이 필요해진다.
 */

export interface TallyableApplication {
  university?: string
  status?: string
}

export const ADMITTED_STATUS = '합격'
export const REJECTED_STATUS = '불합격'
export const WAITLIST_STATUS = '대기(WL)'

export interface AppTally {
  /** 대학명이 적힌 줄 수 — 빈 칸은 아직 안 적은 것이라 안 센다 */
  filled: number
  admitted: number
  rejected: number
  waitlisted: number
}

export function tallyApplications(apps: TallyableApplication[]): AppTally {
  let filled = 0, admitted = 0, rejected = 0, waitlisted = 0
  for (const a of apps) {
    if ((a.university || '').trim()) filled += 1
    if (a.status === ADMITTED_STATUS) admitted += 1
    else if (a.status === REJECTED_STATUS) rejected += 1
    else if (a.status === WAITLIST_STATUS) waitlisted += 1
  }
  return { filled, admitted, rejected, waitlisted }
}
