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

/** 담당이 아무 데도 안 적힌 원서 */
export const NO_EDITOR = '(미배정)'

/**
 * 이 원서를 실제로 맡은 사람.
 *
 * 학교별로 적어 둔 담당이 먼저다 — 한 학생의 원서를 여러 에디터가 나눠 맡는 일이
 * 흔하고(종전에는 적을 데가 없어 대학명 칸에 'Rutgers w/t Evelyn' 처럼 섞였다),
 * 관리비도 각자에게 나가야 한다. 안 적었으면 학생 담당 에디터 몫이다.
 */
export function effectiveEditor(
  app: { essayEditor?: string },
  student: { essayEditor?: string },
): string {
  return (app.essayEditor || '').trim() || (student.essayEditor || '').trim() || NO_EDITOR
}

export const PREPARING_STATUS = '준비중'
export const SUBMITTED_STATUS = '제출완료'
export const NOT_APPLYING_STATUS = '지원안함'
/** 얼리에서 정시로 넘어간 것. 아직 결과가 아니다 — decidedCount 에 안 넣는다. */
export const DEFERRED_STATUS = 'Deferred'

/**
 * 상태별 전수 집계 — 현황 표에서 쓴다.
 *
 * AppTally 는 카드 한 줄짜리라 합·불·대기만 센다. 표에서는 '아직 안 낸 게 몇 개'
 * 가 제일 궁금해서 준비중·제출완료까지 나눠야 한다. 상태를 안 적은 칸은 준비중과
 * 다르다 — 준비중은 사람이 적은 것이고 blank 는 아무도 손 안 댄 것이다.
 */
export interface AppStatusCounts {
  /** 대학명이 적힌 줄 수. 아래 숫자들의 합과는 다르다 — 상태가 대학 없이도 적힐 수 있다. */
  filled: number
  preparing: number
  submitted: number
  admitted: number
  rejected: number
  waitlisted: number
  /** 얼리에서 정시로 넘어간 것 — 결과 아님 */
  deferred: number
  notApplying: number
  /** 상태 칸이 비어 있는 줄 */
  blank: number
}

export const EMPTY_STATUS_COUNTS: AppStatusCounts = {
  filled: 0, preparing: 0, submitted: 0, admitted: 0,
  rejected: 0, waitlisted: 0, deferred: 0, notApplying: 0, blank: 0,
}

export function countApplicationStatuses(apps: TallyableApplication[]): AppStatusCounts {
  const c = { ...EMPTY_STATUS_COUNTS }
  for (const a of apps) {
    if ((a.university || '').trim()) c.filled += 1
    const s = (a.status || '').trim()
    if (!s) c.blank += 1
    else if (s === PREPARING_STATUS) c.preparing += 1
    else if (s === SUBMITTED_STATUS) c.submitted += 1
    else if (s === ADMITTED_STATUS) c.admitted += 1
    else if (s === REJECTED_STATUS) c.rejected += 1
    else if (s === WAITLIST_STATUS) c.waitlisted += 1
    else if (s === DEFERRED_STATUS) c.deferred += 1
    else if (s === NOT_APPLYING_STATUS) c.notApplying += 1
    // 옵션에 없는 값을 손으로 적은 경우 — 어디에도 안 세고 filled 에만 남는다
  }
  return c
}

export function addStatusCounts(a: AppStatusCounts, b: AppStatusCounts): AppStatusCounts {
  return {
    filled: a.filled + b.filled,
    preparing: a.preparing + b.preparing,
    submitted: a.submitted + b.submitted,
    admitted: a.admitted + b.admitted,
    rejected: a.rejected + b.rejected,
    waitlisted: a.waitlisted + b.waitlisted,
    deferred: a.deferred + b.deferred,
    notApplying: a.notApplying + b.notApplying,
    blank: a.blank + b.blank,
  }
}

/** 결과가 나온 원서 수 (합·불·대기). 합격률의 분모로 쓴다. */
export function decidedCount(c: AppStatusCounts): number {
  return c.admitted + c.rejected + c.waitlisted
}
