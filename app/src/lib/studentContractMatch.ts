/**
 * Student 360 학생 ↔ 계약관리 계약 연결.
 *
 * 둘을 잇는 외래키가 없다. 계약은 세일즈가, 학생정보는 서비스팀이 따로 만들고
 * 이름만 겹친다. 그래서 이름으로 찾되, 계약서 학생명이 "김은서 Amy Kim" 처럼
 * 한글·영문이 합쳐져 적히는 일이 많아 부분 일치까지 본다.
 *
 * 화면 두 곳(360 상세·원서 현황)에서 같은 답이 나와야 해서 여기 한 벌만 둔다.
 */

export interface MatchableStudent {
  name?: string
  koreanName?: string
}

export interface MatchableContract {
  studentName?: string
  status?: string
  contractDate?: string
}

const norm = (v?: string) => (v || '').replace(/\s+/g, '').toLowerCase()

/**
 * 취소가 아닌 건이 먼저, 그다음 계약일 최신. 해지된 옛 계약 때문에 현재 계약이
 * 안 보이면 안 되기 때문이다.
 */
export function matchContractForStudent<C extends MatchableContract>(
  student: MatchableStudent,
  contracts: C[],
): C | undefined {
  const nm = norm(student.name)
  const kn = norm(student.koreanName)
  if (!nm && !kn) return undefined
  // 정확 일치(공백·대소문자 무시) + 합쳐진 형태("김은서 Amy Kim") 대응
  const forms = new Set([nm, kn, nm + kn, kn + nm].filter(Boolean))
  const cands = contracts.filter(c => {
    const sn = norm(c.studentName)
    if (!sn) return false
    if (forms.has(sn)) return true
    // 계약 학생명이 학생의 (한글/영문) 전체 이름을 포함하면 매칭.
    // 한글 2자·영문 3자 미만은 안 본다 — '김' 하나로 아무나 걸리면 안 된다.
    if (kn && kn.length >= 2 && sn.includes(kn)) return true
    if (nm && nm.length >= 3 && sn.includes(nm)) return true
    return false
  })
  if (cands.length === 0) return undefined
  return [...cands].sort((a, b) => {
    const ac = a.status === 'cancelled' ? 1 : 0
    const bc = b.status === 'cancelled' ? 1 : 0
    if (ac !== bc) return ac - bc
    return (b.contractDate || '').localeCompare(a.contractDate || '')
  })[0]
}
