/**
 * 학생 분류 — 서비스 종류와 비용, **두 축**.
 *
 * 처음에는 한 칸('컨설팅 / 장학 / 원서')으로 묶으려 했는데 안 된다.
 * 장학생이면서 원서만 하는 학생이 실제로 있어서, 한 칸에 모으면 그 학생을
 * 적을 자리가 없다. 실제로 지금 장학생은 김채원 한 명 빼고 전부 원서만 한다.
 *
 *   축1 · 서비스 종류 : 컨설팅(consulting) / 원서서비스(application)
 *   축2 · 비용        : 서비스(유상) / 장학(scholarship)
 *
 * 그래서 화면에는 두 축을 가로세로로 깐 2×2 로 보여 준다. 세 칸짜리 탭으로
 * 만들면 '장학이면서 원서' 인 학생이 두 탭에 동시에 들어가, 탭 숫자를 더해도
 * 전체 인원이 안 나온다 — 그러면 그 숫자를 아무도 못 믿는다.
 */

/** 무슨 서비스를 받는가. 값이 없으면 컨설팅으로 본다(기존 학생 전부). */
export type ServiceKind = 'consulting' | 'application'

export const SERVICE_KIND_LABEL: Record<ServiceKind, string> = {
  consulting: '컨설팅',
  application: '원서서비스',
}

/** 목록 카드·배지에 쓰는 짧은 표기. */
export const SERVICE_KIND_BADGE: Record<ServiceKind, string> = {
  consulting: '컨설팅',
  application: '📝 원서',
}

export interface ClassifiableStudent {
  serviceType?: string | null
  scholarship?: boolean
}

/** 그 학생의 서비스 종류. 빈 값·모르는 값은 컨설팅이다. */
export function serviceKindOf(s: ClassifiableStudent | undefined | null): ServiceKind {
  return (s?.serviceType || '').trim() === 'application' ? 'application' : 'consulting'
}

/** 원서서비스만 받는 학생인가 — 정기 미팅·관리지수가 없는 쪽이다. */
export function isApplicationOnly(s: ClassifiableStudent | undefined | null): boolean {
  return serviceKindOf(s) === 'application'
}

/** 유료인가 — 장학생의 반대. */
export function isPaidStudent(s: ClassifiableStudent | undefined | null): boolean {
  return !s?.scholarship
}

/** 2×2 의 한 칸. */
export type ServiceCellKey = 'consulting-paid' | 'consulting-scholarship' | 'application-paid' | 'application-scholarship'

export function cellKeyOf(s: ClassifiableStudent): ServiceCellKey {
  const kind = serviceKindOf(s)
  return `${kind}-${s.scholarship ? 'scholarship' : 'paid'}` as ServiceCellKey
}

export interface ServiceBreakdown {
  /** 칸별 인원 */
  cells: Record<ServiceCellKey, number>
  /** 줄 합계 — 서비스 종류별 */
  byKind: Record<ServiceKind, number>
  /** 칸 합계 — 비용별 */
  paid: number
  scholarship: number
  total: number
}

/**
 * 분류별 인원.
 *
 * 합계가 늘 맞아야 한다 — 칸을 더하면 줄 합계가 되고, 줄을 더하면 전체가 된다.
 * 어딘가 빠지면 '내 학생이 어디 갔지' 가 되고, 그 순간 이 표를 아무도 안 본다.
 */
export function summarizeServiceTypes(students: ClassifiableStudent[]): ServiceBreakdown {
  const cells: Record<ServiceCellKey, number> = {
    'consulting-paid': 0,
    'consulting-scholarship': 0,
    'application-paid': 0,
    'application-scholarship': 0,
  }
  for (const s of students) cells[cellKeyOf(s)] += 1

  return {
    cells,
    byKind: {
      consulting: cells['consulting-paid'] + cells['consulting-scholarship'],
      application: cells['application-paid'] + cells['application-scholarship'],
    },
    paid: cells['consulting-paid'] + cells['application-paid'],
    scholarship: cells['consulting-scholarship'] + cells['application-scholarship'],
    total: students.length,
  }
}

/** 목록 필터 — 'all' 은 그 축을 안 거른다. */
export interface ServiceFilter {
  kind: ServiceKind | 'all'
  cost: 'all' | 'paid' | 'scholarship'
}

export const NO_SERVICE_FILTER: ServiceFilter = { kind: 'all', cost: 'all' }

export function matchesServiceFilter(s: ClassifiableStudent, f: ServiceFilter): boolean {
  if (f.kind !== 'all' && serviceKindOf(s) !== f.kind) return false
  if (f.cost === 'paid' && s.scholarship) return false
  if (f.cost === 'scholarship' && !s.scholarship) return false
  return true
}

export function isFiltering(f: ServiceFilter): boolean {
  return f.kind !== 'all' || f.cost !== 'all'
}

/** 지금 걸린 필터를 사람이 읽는 한 줄로. 칩에 적어 '무엇만 보고 있는지' 를 남긴다. */
export function serviceFilterLabel(f: ServiceFilter): string {
  if (!isFiltering(f)) return '전체'
  const parts: string[] = []
  if (f.kind !== 'all') parts.push(SERVICE_KIND_LABEL[f.kind])
  if (f.cost === 'scholarship') parts.push('장학')
  if (f.cost === 'paid') parts.push('서비스')
  return parts.join(' · ')
}
