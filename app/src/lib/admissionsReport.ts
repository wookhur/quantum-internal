/**
 * 입시 실적 — 지원한 학교와 그 결과를 한 장으로.
 *
 * 원서 현황 표는 '학생별로 몇 개 썼고 몇 개 붙었나' 를 본다. 실적은 반대 방향이다 —
 * '어느 학교에 썼고, 어디서 붙었나'. 같은 데이터를 학교 쪽에서 세운 것이다.
 *
 * 라운드를 나누는 이유: 얼리 합격과 정시 합격은 같은 한 줄로 두면 안 된다. 얼리는
 * 원서 하나로 받은 결과고 정시는 여러 장 중 하나라, 섞으면 우리가 얼리를 얼마나
 * 잘 썼는지가 안 보인다.
 *
 * 한계 — 라운드는 '지원유형' 으로 가른다. ED 에서 Deferred 된 뒤 정시에서 붙은
 * 원서는 지원유형이 ED 로 남아 있어 얼리 합격으로 잡힌다. 그 구분이 필요하면
 * 결과 라운드를 따로 적는 칸이 있어야 한다. (지금은 그런 칸이 없다.)
 *
 * supabase 와 무관한 순수 계산이라 lib 에 둔다.
 */

import {
  ADMITTED_STATUS, REJECTED_STATUS, WAITLIST_STATUS,
  DEFERRED_STATUS, NOT_APPLYING_STATUS,
} from './applicationTally'

export type Round = 'early' | 'regular' | 'other'

/** 얼리 — 원서 한 장으로 먼저 받는 전형 */
export const EARLY_APP_TYPES = ['ED', 'ED2', 'EA', 'REA'] as const
/** 정시 — UC 는 11월 마감이지만 결과는 정시와 같이 봄에 난다 */
export const REGULAR_APP_TYPES = ['RD', 'UC'] as const

export const ROUND_LABEL: Record<Round, string> = {
  early: 'Early',
  regular: 'Regular',
  other: 'Rolling · 기타',
}

export function roundOf(appType?: string): Round {
  const t = (appType || '').trim()
  if ((EARLY_APP_TYPES as readonly string[]).includes(t)) return 'early'
  if ((REGULAR_APP_TYPES as readonly string[]).includes(t)) return 'regular'
  return 'other'
}

export interface ReportApp {
  university?: string
  status?: string
  appType?: string
  /** 이 원서를 쓴 학생 — 학교 옆에 누가 붙었는지 보여 준다 */
  studentName: string
}

/** 한 학교 묶음. count 는 원서 수, students 는 그 학교에 쓴 사람들. */
export interface SchoolEntry {
  university: string
  count: number
  students: string[]
}

export interface RoundStats {
  round: Round
  /** 실제로 낸 원서 ('지원안함' 제외) */
  applied: number
  admitted: number
  rejected: number
  waitlisted: number
  deferred: number
  /** 아직 결과가 안 난 것 — 준비중·제출완료·상태 미입력 */
  pending: number
}

export interface AdmissionsReport {
  /** 지원한 학교 — 원서 많은 순. '지원안함' 은 안 들어간다. */
  applied: SchoolEntry[]
  admittedEarly: SchoolEntry[]
  admittedRegular: SchoolEntry[]
  admittedOther: SchoolEntry[]
  deferred: SchoolEntry[]
  waitlisted: SchoolEntry[]
  rejected: SchoolEntry[]
  rounds: RoundStats[]
  /** 원서를 한 장이라도 낸 학생 수 */
  studentsApplied: number
  /** 한 군데라도 붙은 학생 수 */
  studentsAdmitted: number
  /** 낸 원서 수 (= applied 의 count 합) */
  totalApps: number
  /** 합격한 학교 수 (얼리·정시·기타 합) */
  totalAdmits: number
}

const EMPTY_REPORT: AdmissionsReport = {
  applied: [], admittedEarly: [], admittedRegular: [], admittedOther: [],
  deferred: [], waitlisted: [], rejected: [],
  rounds: [], studentsApplied: 0, studentsAdmitted: 0, totalApps: 0, totalAdmits: 0,
}

function emptyRound(round: Round): RoundStats {
  return { round, applied: 0, admitted: 0, rejected: 0, waitlisted: 0, deferred: 0, pending: 0 }
}

/** 학교별로 모아 원서 많은 순 → 학교 이름 순. 같은 학생이 두 번 세지 않게 묶는다. */
function group(apps: ReportApp[]): SchoolEntry[] {
  const m = new Map<string, Set<string>>()
  const counts = new Map<string, number>()
  for (const a of apps) {
    const u = (a.university || '').trim()
    if (!u) continue
    counts.set(u, (counts.get(u) || 0) + 1)
    const set = m.get(u) || new Set<string>()
    set.add(a.studentName)
    m.set(u, set)
  }
  return [...counts.entries()]
    .map(([university, count]) => ({
      university,
      count,
      students: [...(m.get(university) || [])].sort((a, b) => a.localeCompare(b, 'ko')),
    }))
    .sort((a, b) => b.count - a.count || a.university.localeCompare(b.university, 'ko'))
}

export function buildAdmissionsReport(apps: ReportApp[]): AdmissionsReport {
  // 대학명이 없는 칸은 실적이 아니다 — 아직 아무도 안 적은 빈 칸이다.
  const named = apps.filter(a => (a.university || '').trim())
  if (named.length === 0) return EMPTY_REPORT

  const is = (a: ReportApp, s: string) => (a.status || '').trim() === s
  // 낸 원서만. '지원안함' 은 쓰려다 만 것이라 실적의 분모가 아니다.
  const sent = named.filter(a => !is(a, NOT_APPLYING_STATUS))

  const admitted = sent.filter(a => is(a, ADMITTED_STATUS))
  const rounds: Round[] = ['early', 'regular', 'other']
  const stats = new Map<Round, RoundStats>(rounds.map(r => [r, emptyRound(r)]))
  for (const a of sent) {
    const st = stats.get(roundOf(a.appType))!
    st.applied += 1
    if (is(a, ADMITTED_STATUS)) st.admitted += 1
    else if (is(a, REJECTED_STATUS)) st.rejected += 1
    else if (is(a, WAITLIST_STATUS)) st.waitlisted += 1
    else if (is(a, DEFERRED_STATUS)) st.deferred += 1
    else st.pending += 1
  }

  const admittedStudents = new Set(admitted.map(a => a.studentName))

  return {
    applied: group(sent),
    admittedEarly: group(admitted.filter(a => roundOf(a.appType) === 'early')),
    admittedRegular: group(admitted.filter(a => roundOf(a.appType) === 'regular')),
    admittedOther: group(admitted.filter(a => roundOf(a.appType) === 'other')),
    deferred: group(sent.filter(a => is(a, DEFERRED_STATUS))),
    waitlisted: group(sent.filter(a => is(a, WAITLIST_STATUS))),
    rejected: group(sent.filter(a => is(a, REJECTED_STATUS))),
    rounds: rounds.map(r => stats.get(r)!).filter(s => s.applied > 0),
    studentsApplied: new Set(sent.map(a => a.studentName)).size,
    studentsAdmitted: admittedStudents.size,
    totalApps: sent.length,
    totalAdmits: admitted.length,
  }
}

/** 결과가 난 원서 수. 합격률의 분모 — Deferred 와 진행중은 아직 결과가 아니다. */
export function decidedOf(s: RoundStats): number {
  return s.admitted + s.rejected + s.waitlisted
}

/**
 * 합격률 — 결과가 난 원서 중 합격 비율. 결과가 하나도 없으면 `undefined`.
 *
 * 분모를 '낸 원서' 로 하면 아직 결과 안 난 것까지 떨어진 셈이 되어 시즌 중에는
 * 실제보다 늘 낮게 나온다. 그래서 결과 난 것만 센다.
 */
export function admitRate(s: RoundStats): number | undefined {
  const d = decidedOf(s)
  return d === 0 ? undefined : Math.round((s.admitted / d) * 100)
}

export function sumRounds(rounds: RoundStats[]): RoundStats {
  const out = emptyRound('other')
  for (const r of rounds) {
    out.applied += r.applied
    out.admitted += r.admitted
    out.rejected += r.rejected
    out.waitlisted += r.waitlisted
    out.deferred += r.deferred
    out.pending += r.pending
  }
  return out
}
