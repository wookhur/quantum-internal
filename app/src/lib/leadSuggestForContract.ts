/**
 * 계약을 쓰는 중에, 지금 적고 있는 사람이 리드관리에 이미 있는지 찾는다.
 *
 * leadMatchForContract 와 목적이 다르다. 그쪽은 저장이 끝난 계약을 리드와 이어
 * 붙이는 것이라 확신이 없으면 아예 안 고른다(후보가 둘이면 포기). 여기는 아직
 * 타이핑하는 중에 "혹시 이분인가요" 하고 보여 주는 것이라 반대로 느슨하게 본다 —
 * 이름을 두 글자만 쳐도 후보가 떠야 쓸모가 있고, 고르는 건 사람이 하니 여러 개를
 * 보여 줘도 위험하지 않다. 대신 고른 뒤에 무엇이 채워졌는지 화면에서 보여야 한다.
 */

import { phoneKey, emailKey, type LeadLite } from './leadMatchForContract'
import { cleanParentName } from './contractAutofill'

export { phoneKey, emailKey }

/** 리드에서 계약으로 옮겨 올 수 있는 칸들. useLeads 의 Lead 중 쓰는 것만 추렸다. */
export interface SuggestLead extends LeadLite {
  /** 다른 표기·형제 이름. 이름 검색에 같이 넣는다 — 「에스더 권」/「에스델권」 */
  nameAliases?: string
  currentSchool?: string
  grade?: string
  residenceCountry?: string
  leadDate?: string
}

/** 왜 이 리드를 보여 주는가 — 화면에 근거로 적는다 */
export type SuggestReason = 'phone' | 'email' | 'bothNames' | 'studentName' | 'parentName'

export const SUGGEST_REASON_LABEL: Record<SuggestReason, string> = {
  phone: '연락처가 같습니다',
  email: '이메일이 같습니다',
  bothNames: '학생·학부모 이름이 같습니다',
  studentName: '학생 이름이 같습니다',
  parentName: '학부모 이름이 같습니다',
}

export interface LeadSuggestion<T extends SuggestLead = SuggestLead> {
  lead: T
  reason: SuggestReason
}

/** 지금 폼에 적혀 있는 것 중 사람을 가리키는 칸들 */
export interface TypedPerson {
  studentName?: string
  contractorName?: string
  parentPhone?: string
  studentPhone?: string
  parentEmail?: string
  studentEmail?: string
}

/** 이름 비교용 — 공백을 없애고 소문자로. 「에스더 권」과 「에스더권」을 같게 본다. */
export function nameNorm(raw?: string | null): string {
  return (raw || '').replace(/\s+/g, '').toLowerCase()
}

/** 한 칸에 여러 표기가 섞인 이름을 조각으로 — 「김은서 | Amy」, 「백승수 (Jason)」 */
function nameParts(raw?: string | null): string[] {
  const s = (raw || '').trim()
    if (!s) return []
  return Array.from(
    new Set(
      s
        .split(/[|/·,()[\]、，]+/)
        .map(nameNorm)
        .filter(p => p.length >= 2),
    ),
  )
}

/** 리드 쪽 이름 후보 전부 — 학생명·학부모명·별칭 */
function leadNames(lead: SuggestLead): { student: string[]; parent: string[]; any: string[] } {
  const student = nameParts(lead.studentName)
  const parent = nameParts(lead.parentName)
  const alias = nameParts(lead.nameAliases)
  return { student: [...student, ...alias], parent: [...parent, ...alias], any: [...student, ...parent, ...alias] }
}

/**
 * 친 글자가 후보 이름에 들어 있거나 그 반대. 「이승」을 치면 「이승빈」이 뜨고,
 * 「이승빈 (Ben)」 처럼 길게 적어 놔도 「이승빈」 리드가 잡힌다.
 */
function touches(q: string, cands: string[]): boolean {
  if (q.length < 2) return false
  return cands.some(c => c.length >= 2 && (c.includes(q) || q.includes(c)))
}

/**
 * 지금 적고 있는 내용으로 리드 후보를 찾는다. 확신이 센 근거부터 담고,
 * 같은 리드는 한 번만 담는다. 아무 단서도 없으면 빈 배열.
 */
export function suggestLeadsForContract<T extends SuggestLead>(
  typed: TypedPerson,
  leads: T[],
  limit = 5,
): LeadSuggestion<T>[] {
  const phones = [typed.parentPhone, typed.studentPhone].map(phoneKey).filter(Boolean)
  const emails = [typed.parentEmail, typed.studentEmail].map(emailKey).filter(Boolean)
  const qStudents = nameParts(typed.studentName)
  const qParents = nameParts(typed.contractorName)
  if (!phones.length && !emails.length && !qStudents.length && !qParents.length) return []

  const out: LeadSuggestion<T>[] = []
  const seen = new Set<string>()
  const take = (hits: T[], reason: SuggestReason) => {
    for (const lead of hits) {
      if (seen.has(lead.id) || out.length >= limit) continue
      seen.add(lead.id)
      out.push({ lead, reason })
    }
  }

  // ① 연락처 — 가장 확실하다
  if (phones.length) take(leads.filter(l => phones.includes(phoneKey(l.phone))), 'phone')
  // ② 이메일
  if (emails.length) take(leads.filter(l => emails.includes(emailKey(l.email))), 'email')
  // ③ 학생·학부모 이름이 둘 다
  if (qStudents.length && qParents.length) {
    take(
      leads.filter(l => {
        const n = leadNames(l)
        return qStudents.some(q => touches(q, n.student)) && qParents.some(q => touches(q, n.parent))
      }),
      'bothNames',
    )
  }
  // ④ 학생 이름만 — 별칭과 학부모 칸까지 본다. 리드에 둘이 뒤바뀌어 들어간 것도 많다.
  if (qStudents.length) {
    take(leads.filter(l => qStudents.some(q => touches(q, leadNames(l).any))), 'studentName')
  }
  // ⑤ 학부모 이름만
  if (qParents.length) {
    take(leads.filter(l => qParents.some(q => touches(q, leadNames(l).any))), 'parentName')
  }
  return out
}

/** 리드에서 계약 폼으로 옮길 값. 빈 칸은 안 넣는다 — 적어 둔 걸 지우면 안 된다. */
export interface LeadContractPatch {
  contractorName?: string
  studentName?: string
  parentPhone?: string
  parentEmail?: string
  schoolName?: string
  gradeAtContract?: string
  residenceCountry?: string
}

/**
 * 리드 → 계약 폼. CreateContractFromLeadDialog 와 같은 규칙이다.
 * 리드의 연락처·이메일은 학부모 것이다 — 학부모 칸으로 넣는다.
 */
export function leadToContractPatch(lead: SuggestLead): LeadContractPatch {
  const patch: LeadContractPatch = {}
  const put = <K extends keyof LeadContractPatch>(k: K, v?: string) => {
    const s = (v || '').trim()
    if (s) patch[k] = s
  }
  put('contractorName', cleanParentName(lead.parentName))
  put('studentName', lead.studentName)
  put('parentPhone', lead.phone)
  put('parentEmail', lead.email)
  put('schoolName', lead.currentSchool)
  put('gradeAtContract', lead.grade)
  put('residenceCountry', lead.residenceCountry)
  return patch
}

/** 가져오면 실제로 바뀌는 칸만. 「무엇이 채워졌는지」 를 보여 주는 데 쓴다. */
export function changedFields(patch: LeadContractPatch, current: Record<string, unknown>): (keyof LeadContractPatch)[] {
  return (Object.keys(patch) as (keyof LeadContractPatch)[]).filter(k => {
    const now = String(current[k] ?? '').trim()
    return now !== (patch[k] || '')
  })
}

export const PATCH_FIELD_LABEL: Record<keyof LeadContractPatch, string> = {
  contractorName: '학부모 성명',
  studentName: '학생 이름',
  parentPhone: '학부모 연락처',
  parentEmail: '학부모 이메일',
  schoolName: '학교명',
  gradeAtContract: '학년',
  residenceCountry: '거주국가',
}
