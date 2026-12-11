/**
 * 계약자 거주국가별 계약금액.
 *
 * 기준은 **계약서에 적힌 계약자 주소지**다. 계약마다 한 줄로 적혀 있어서
 * (서울특별시 강남구 … / 123 Main St, Palo Alto, CA 94301) 그대로는 못 읽는다.
 * 사전의 lookupText 는 '정확히 일치하는 이름' 만 찾으므로 주소 문장에는 안 걸린다.
 * 그래서 주소 안을 훑어 국가 표시·한국 행정구역·미국 주/우편번호를 찾는다.
 *
 * 계약서 칸이 비면 **Student 360 학생정보의 주소**를 본다. 서비스팀이 거기에
 * 거주지를 적어 두는데, 계약 레코드와는 다른 표라서 그냥 두면 적어 둔 주소가
 * 집계에 전혀 안 쓰인다. 둘 다 주소이므로 같은 '주소 기준' 으로 센다.
 *
 * 그래도 비어 있거나 읽히지 않으면 이어진 리드, 그다음 계약서·학생정보의
 * 학교·연락처로 되짚는다. 끝내 모르면 '미입력' 으로 모아 둔다 — 조용히 빼면
 * 합계가 총 계약금액과 안 맞아 숫자를 믿을 수 없게 된다.
 *
 * 달러 계약을 원화와 섞어 더하지 않는다. $47,500 이 47,500원으로 합산되면
 * 국가별 비교가 통째로 뒤집힌다 — 화면의 다른 집계와 같은 규칙이다.
 */
import { resolveInstant, lookupText } from '@/lib/leadLocation'
import { nameKeys } from '@/lib/leadMatchForContract'

export const UNKNOWN_COUNTRY = '미입력'

/**
 * 어디를 보고 정했는지. 표에서 '주소로 정한 것' 과 '되짚은 것' 을 구분해 보여 준다.
 * address = 계약서 주소지, studentAddress = Student 360 학생정보 주소.
 */
export type CountrySource = 'address' | 'studentAddress' | 'lead' | 'contact' | 'none'

/** 주소로 정한 것인가 — 둘 다 사람이 적은 주소라 같이 센다. */
export function isAddressSource(s: CountrySource): boolean {
  return s === 'address' || s === 'studentAddress'
}

export interface CountryLead {
  id: string
  residenceCountry?: string
  residenceCity?: string
  currentSchool?: string
  region?: string
  phone?: string
}

/** Student 360 의 학생정보. 계약과는 lead_id 또는 이름으로 이어진다. */
export interface CountryStudent {
  id: string
  leadId?: string
  /** 영문 이름 */
  name?: string
  koreanName?: string
  address?: string
  region?: string
  school?: string
  contact?: string
  parentPhone?: string
}

export interface CountryContract {
  id: string
  leadId?: string
  totalAmount: number
  paidAmount?: number
  outstandingAmount?: number
  currency?: 'KRW' | 'USD'
  status?: string
  /** 계약서의 계약자 주소지 — 이것이 기준이다 */
  address?: string
  /** 학생정보를 이름으로 이어 붙일 때 쓴다 */
  studentName?: string
  studentNameEn?: string
  /** 주소로 모를 때 되짚을 거리 */
  schoolName?: string
  phone?: string
  parentPhone?: string
}

/** 주소 안에서 찾을 국가 표시. 긴 이름을 먼저 둬야 'US' 가 'Austin' 에 걸리지 않는다. */
const COUNTRY_TOKENS: { country: string; patterns: RegExp[] }[] = [
  { country: '대한민국', patterns: [/대한민국/, /\bsouth\s*korea\b/i, /republic of korea/i, /\bkorea\b/i, /(^|[^가-힣])한국([^가-힣]|$)/] },
  { country: '미국', patterns: [/미국/, /united\s*states/i, /\bu\.?s\.?a\.?\b/i] },
  { country: '캐나다', patterns: [/캐나다/, /\bcanada\b/i] },
  { country: '영국', patterns: [/영국/, /united\s*kingdom/i, /\bu\.?k\.?\b/i, /\bengland\b/i, /\bscotland\b/i] },
  { country: '싱가포르', patterns: [/싱가포르/, /\bsingapore\b/i] },
  { country: '홍콩', patterns: [/홍콩/, /\bhong\s*kong\b/i] },
  { country: '중국', patterns: [/중국/, /\bchina\b/i, /\bshanghai\b/i, /\bbeijing\b/i] },
  { country: '일본', patterns: [/일본/, /\bjapan\b/i] },
  { country: '호주', patterns: [/호주/, /\baustralia\b/i] },
  { country: '뉴질랜드', patterns: [/뉴질랜드/, /new\s*zealand/i] },
  { country: '아랍에미리트', patterns: [/아랍에미리트/, /\bu\.?a\.?e\.?\b/i, /united arab emirates/i, /\bdubai\b/i, /두바이/] },
  { country: '베트남', patterns: [/베트남/, /\bvietnam\b/i] },
  { country: '태국', patterns: [/태국/, /\bthailand\b/i] },
  { country: '말레이시아', patterns: [/말레이시아/, /\bmalaysia\b/i] },
  { country: '인도네시아', patterns: [/인도네시아/, /\bindonesia\b/i, /\bjakarta\b/i] },
  { country: '필리핀', patterns: [/필리핀/, /\bphilippines\b/i] },
  { country: '대만', patterns: [/대만/, /\btaiwan\b/i] },
  { country: '인도', patterns: [/\bindia\b/i] },
  { country: '독일', patterns: [/독일/, /\bgermany\b/i] },
  { country: '프랑스', patterns: [/프랑스/, /\bfrance\b/i] },
  { country: '스위스', patterns: [/스위스/, /\bswitzerland\b/i] },
]

/** 한국 행정구역 — 주소에 이게 있으면 국내다. */
const KR_MARKERS = [
  '서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종',
  '경기', '강원', '충북', '충청북도', '충남', '충청남도',
  '전북', '전라북도', '전남', '전라남도', '경북', '경상북도', '경남', '경상남도', '제주',
  '특별시', '광역시', '특별자치', '자치도',
]
/** 번지·도로명·공동주택 표기. 시/도가 생략된 주소를 건진다. */
const KR_SUFFIX = /(\d+\s*(번지|로|길))|(\d+동\s*\d+호)|아파트|(읍|면|리)\s|[가-힣]+구\s|[가-힣]+시\s/

/** 미국 주 약자 + 우편번호 (예: 'Palo Alto, CA 94301') */
const US_STATE_ZIP = /\b(A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY])\b[\s,]*\d{5}(-\d{4})?\b/

/**
 * 계약서 주소지에서 국가(한글명)를 읽는다. 못 읽으면 빈 문자열.
 *
 * 순서가 중요하다. 국가 이름이 적혀 있으면 그것이 가장 확실하고, 없을 때
 * 한국 행정구역·미국 주/우편번호 같은 꼴로 판단한다. 마지막으로 콤마로 끊어
 * 도시·지역 사전을 본다('Palo Alto, CA' 처럼 국가명이 없는 주소).
 */
export function countryFromAddress(address?: string | null): string {
  const a = (address || '').trim()
  if (!a) return ''

  for (const { country, patterns } of COUNTRY_TOKENS) {
    if (patterns.some(p => p.test(a))) return country
  }
  if (KR_MARKERS.some(m => a.includes(m))) return '대한민국'
  if (US_STATE_ZIP.test(a)) return '미국'
  if (KR_SUFFIX.test(a)) return '대한민국'

  // 'Palo Alto, CA' · '뉴욕' 처럼 국가명 없이 도시·지역만 적힌 주소
  const byPlace = lookupText(a)
  if (byPlace?.country) return byPlace.country
  for (const part of a.split(/[,/|]/)) {
    const p = lookupText(part)
    if (p?.country) return p.country
  }
  return ''
}

/**
 * 계약 ↔ 학생정보를 잇는 색인.
 *
 * lead_id 가 있으면 그것이 가장 확실하다. 없을 때를 대비해 이름으로도 찾는데,
 * **같은 이름이 둘 이상이면 아예 안 쓴다** — 엉뚱한 학생의 주소를 끌어다 쓰면
 * 국가가 조용히 틀리고, 틀린 줄도 모르게 된다.
 */
export interface StudentIndex {
  byLead: Map<string, CountryStudent>
  byName: Map<string, CountryStudent | null>
}

export function buildStudentIndex(students: CountryStudent[]): StudentIndex {
  const byLead = new Map<string, CountryStudent>()
  const byName = new Map<string, CountryStudent | null>()

  for (const s of students) {
    if (s.leadId && !byLead.has(s.leadId)) byLead.set(s.leadId, s)
    for (const k of [...nameKeys(s.name), ...nameKeys(s.koreanName)]) {
      // 이미 다른 학생이 쓰는 이름이면 둘 다 못 쓰게 막는다
      if (byName.has(k) && byName.get(k)?.id !== s.id) byName.set(k, null)
      else if (!byName.has(k)) byName.set(k, s)
    }
  }
  return { byLead, byName }
}

export function findStudentForContract(
  contract: CountryContract,
  index: StudentIndex,
): CountryStudent | null {
  if (contract.leadId) {
    const byLead = index.byLead.get(contract.leadId)
    if (byLead) return byLead
  }
  for (const k of [...nameKeys(contract.studentName), ...nameKeys(contract.studentNameEn)]) {
    const hit = index.byName.get(k)
    if (hit) return hit
  }
  return null
}

/**
 * 계약 한 건의 거주국가와, 그것을 어디서 읽었는지.
 *
 * 계약서 주소지 → 학생정보 주소 → 이어진 리드 → 계약서·학생정보의 학교·연락처 순.
 */
export function resolveContractCountry(
  contract: CountryContract,
  lead?: CountryLead | null,
  student?: CountryStudent | null,
): { country: string; source: CountrySource } {
  const byAddress = countryFromAddress(contract.address)
  if (byAddress) return { country: byAddress, source: 'address' }

  const byStudentAddress = countryFromAddress(student?.address)
  if (byStudentAddress) return { country: byStudentAddress, source: 'studentAddress' }

  if (lead) {
    const resolved = resolveInstant({
      city: lead.residenceCity,
      school: lead.currentSchool,
      region: lead.region,
      phone: lead.phone,
    })
    const name = (resolved?.country || lead.residenceCountry || '').trim()
    if (name) return { country: name, source: 'lead' }
  }

  const fallback = resolveInstant({
    school: contract.schoolName || student?.school,
    region: student?.region,
    phone: contract.parentPhone || contract.phone || student?.parentPhone || student?.contact,
  })
  const name = (fallback?.country || '').trim()
  if (name) return { country: name, source: 'contact' }

  return { country: UNKNOWN_COUNTRY, source: 'none' }
}

/** 계약 한 건의 거주국가(한글명). */
export function contractCountryName(
  contract: CountryContract,
  lead?: CountryLead | null,
  student?: CountryStudent | null,
): string {
  return resolveContractCountry(contract, lead, student).country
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
  /** 주소(계약서 또는 학생정보)로 정한 건수. 나머지는 리드·연락처로 되짚은 것이다. */
  fromAddress: number
}

/**
 * 계약 한 건의 거주국가를 매번 같은 규칙으로 읽어 주는 함수를 만든다.
 * 목록·필터·집계가 서로 다른 답을 내지 않도록 한 곳에서 만든다.
 */
export function createCountryResolver(input: {
  leads: CountryLead[]
  students?: CountryStudent[]
}): (contract: CountryContract) => { country: string; source: CountrySource } {
  const leadById = new Map(input.leads.map(l => [l.id, l]))
  const index = buildStudentIndex(input.students || [])
  return (c: CountryContract) =>
    resolveContractCountry(
      c,
      c.leadId ? leadById.get(c.leadId) : null,
      findStudentForContract(c, index),
    )
}

const zero = (): ByCurrency => ({ KRW: 0, USD: 0 })

function isDead(status?: string): boolean {
  return status === 'cancelled' || status === 'terminated'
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
  students?: CountryStudent[]
}): { rows: CountryStat[]; total: CountryStat } {
  const resolve = createCountryResolver({ leads: input.leads, students: input.students })
  const acc = new Map<string, CountryStat>()

  const bump = (k: string): CountryStat => {
    let v = acc.get(k)
    if (!v) {
      v = { country: k, count: 0, amount: zero(), paid: zero(), outstanding: zero(), cancelled: 0, fromAddress: 0 }
      acc.set(k, v)
    }
    return v
  }

  for (const c of input.contracts) {
    const { country, source } = resolve(c)
    const cur: keyof ByCurrency = c.currency === 'USD' ? 'USD' : 'KRW'
    const v = bump(country)
    v.count += 1
    if (isAddressSource(source)) v.fromAddress += 1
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
      fromAddress: s.fromAddress + r.fromAddress,
    }),
    { country: '전체', count: 0, amount: zero(), paid: zero(), outstanding: zero(), cancelled: 0, fromAddress: 0 },
  )

  return { rows, total }
}
