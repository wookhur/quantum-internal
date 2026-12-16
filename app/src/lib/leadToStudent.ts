/**
 * 리드 → 학생정보 빈칸 채우기.
 *
 * 세일즈가 리드에 적어 둔 학교·학년·연락처를 서비스팀이 학생정보에 또 적고 있다.
 * 같은 내용을 두 번 적으니 한쪽만 고쳐지고 서로 안 맞게 된다. 계약을 쓰면서
 * 「이 리드가 맞다」 고 짚은 순간에는 둘이 같은 사람임이 확실하므로, 그때 옮긴다.
 *
 * 규칙은 하나다 — **빈칸만 채운다.**
 * 학생정보에 이미 적힌 값은 서비스팀이 더 최근에 확인한 것일 수 있다. 리드가
 * 덮어쓰면 그 확인이 조용히 지워진다. 그래서 덮어쓰지 않는다. 바꿔야 하면
 * 학생정보에서 직접 고치는 게 맞다.
 */

export interface LeadLike {
  id?: string
  parentName?: string
  phone?: string
  email?: string
  currentSchool?: string
  grade?: string
  region?: string
  /** 거주도시 — 리드에는 주소 칸이 없어 이게 주소에 가장 가깝다 */
  residenceCity?: string
}

export interface StudentLike {
  school?: string
  grade?: string
  address?: string
  region?: string
  parentPhone?: string
  parentName?: string
  parentEmail?: string
  leadId?: string
}

/** 학생정보에 쓸 수 있는 칸만. */
export type StudentFillKey =
  | 'school' | 'grade' | 'address' | 'region'
  | 'parentPhone' | 'parentName' | 'parentEmail' | 'leadId'

export type StudentFillPatch = Partial<Record<StudentFillKey, string>>

export interface FillField {
  key: StudentFillKey
  /** 화면에 적을 칸 이름 */
  label: string
  value: string
}

const blank = (v?: string) => !(v || '').trim()
const clean = (v?: string) => (v || '').trim()

/**
 * 옮길 칸 목록. 순서는 화면에 보이는 순서다 — 자주 쓰는 것부터.
 * `leadId`(리드 연결)는 보이는 칸이 아니지만, 이게 있어야 나중에 어느 리드에서
 * 온 학생인지 되짚을 수 있어 같이 넣는다.
 */
export function leadFillPlan(lead: LeadLike, student: StudentLike): FillField[] {
  const pairs: [StudentFillKey, string, string | undefined, string | undefined][] = [
    // [학생 칸, 보이는 이름, 리드 값, 학생의 지금 값]
    ['school',      '학교',          lead.currentSchool, student.school],
    ['address',     '주소',          lead.residenceCity, student.address],
    ['grade',       '학년',          lead.grade,         student.grade],
    ['parentPhone', '학부모 연락처', lead.phone,         student.parentPhone],
    ['parentName',  '학부모 이름',   lead.parentName,    student.parentName],
    ['parentEmail', '학부모 이메일', lead.email,         student.parentEmail],
    ['region',      '지역',          lead.region,        student.region],
    ['leadId',      '리드 연결',     lead.id,            student.leadId],
  ]
  const out: FillField[] = []
  for (const [key, label, from, current] of pairs) {
    if (blank(from)) continue      // 리드에도 없으면 옮길 게 없다
    if (!blank(current)) continue  // 학생정보에 이미 있으면 건드리지 않는다
    out.push({ key, label, value: clean(from) })
  }
  return out
}

/** 옮길 목록을 그대로 저장용 패치로. 빈 목록이면 빈 객체 — 저장을 부르지 않으면 된다. */
export function leadFillPatch(fields: FillField[]): StudentFillPatch {
  const patch: StudentFillPatch = {}
  for (const f of fields) patch[f.key] = f.value
  return patch
}

/** 「학교 · 학년 · 학부모 연락처」 처럼 한 줄로. 화면에 무엇이 채워지는지 적을 때 쓴다. */
export function fillSummary(fields: FillField[]): string {
  return fields.map(f => f.label).join(' · ')
}
