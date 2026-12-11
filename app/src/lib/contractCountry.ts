/**
 * 계약자 거주국가별 계약금액.
 *
 * 묻는 것은 **학생과 학부모가 실제로 사는 나라**다. 국적도, 학생 혼자 있는
 * 곳도 아니다.
 *
 * 그래서 1순위는 '어디 사는지' 를 직접 적는 **「지역」 칸**이다. 주소를 위에
 * 두면 안 된다 — 해외에 사는 가정도 계약서·학생정보의 주소 칸에는 한국 본가
 * 주소를 적는 일이 흔해서, 베이징에 사는 가족이 한국으로 잡힌다.
 *
 * 「지역」이 비어 있을 때 **주소**를 본다(계약서 → Student 360 순). 주소는
 * 한 줄 문장이라(서울특별시 강남구 … / 123 Main St, Palo Alto, CA 94301)
 * 사전으로는 못 읽는다 — lookupText 는 '정확히 일치하는 이름' 만 찾는다.
 * 그래서 문장 안을 훑어 국가 표시·한국 행정구역·미국 주/우편번호를 찾는다.
 *
 * 여기까지가 **사람이 적은 값**이다. 그래도 모르면 학교 소재지·전화 국가번호로
 * **추정**한다 — 이건 짐작이라 표에서 따로 센다. 끝내 모르면 '미입력' 으로
 * 모아 둔다. 조용히 빼면 합계가 총 계약금액과 안 맞아 숫자를 믿을 수 없게 된다.
 *
 * 달러 계약을 원화와 섞어 더하지 않는다. $47,500 이 47,500원으로 합산되면
 * 국가별 비교가 통째로 뒤집힌다 — 화면의 다른 집계와 같은 규칙이다.
 */
import { resolveInstant, lookupText } from '@/lib/leadLocation'
import { nameKeys } from '@/lib/leadMatchForContract'

export const UNKNOWN_COUNTRY = '미입력'

/**
 * 어디를 보고 정했는지. 표에서 근거를 나눠 보여 주려고 남긴다.
 *
 *  manual        계약서에 사람이 직접 지정한 거주국가
 *  region        거주 '지역' 칸 (Student 360 → 리드)
 *  address       계약서의 계약자 주소지
 *  studentAddress  Student 360 학생정보 주소
 *  contact       학교 소재지·전화 국가번호로 **추정**
 *  none          끝내 모름
 */
export type CountrySource = 'manual' | 'region' | 'address' | 'studentAddress' | 'contact' | 'none'

/** 사람이 적은 값으로 정한 것인가 — 추정과 가르는 선이다. */
export function isEnteredSource(s: CountrySource): boolean {
  return s === 'manual' || s === 'region' || s === 'address' || s === 'studentAddress'
}

/**
 * 손으로 적은 거주국가를 집계에서 쓰는 이름으로 맞춘다.
 *
 * 'China' · '중국' · 'Beijing, China' 를 모두 '중국' 으로 모은다. 사전에 없는
 * 나라를 적었으면 적은 그대로 쓴다 — 아는 나라만 받으면 적을 길이 없어진다.
 */
export function normalizeCountryInput(raw?: string | null): string {
  const v = (raw || '').trim()
  if (!v) return ''
  return countryFromAddress(v) || v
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
  /** 사람이 계약서에 직접 지정한 거주국가 — 적혀 있으면 이것이 최우선이다 */
  residenceCountry?: string
  /** 계약서의 계약자 주소지 */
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

/** 거주국가를 손으로 적을 때 고르기 쉽게 — 아는 나라 목록. 여기 없는 나라도 적을 수 있다. */
export const KNOWN_COUNTRIES: string[] = COUNTRY_TOKENS.map(c => c.country)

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
 * '지역' 칸에 적힌 글에서 나라를 읽는다.
 *
 * 'Beijing, China' · '서울' · '미국' · '뉴욕' 처럼 꼴이 제각각이라 주소 읽는
 * 함수를 그대로 쓴다 — 국가 표시·한국 행정구역·도시 사전을 모두 훑는다.
 * '그 외 지역' 같은 분류 딱지는 아무 데도 안 걸려 빈 값이 된다(그게 맞다).
 */
function countryFromRegionText(...texts: (string | undefined | null)[]): string {
  for (const t of texts) {
    const c = countryFromAddress(t)
    if (c) return c
  }
  return ''
}

/**
 * 계약 한 건의 거주국가와, 그것을 어디서 읽었는지.
 *
 * 지역 칸 → 계약서 주소지 → 학생정보 주소 → 학교·전화 추정 순.
 * 왜 주소보다 지역이 먼저인지는 파일 맨 위에 적어 두었다.
 */
export function resolveContractCountry(
  contract: CountryContract,
  lead?: CountryLead | null,
  student?: CountryStudent | null,
): { country: string; source: CountrySource } {
  // 0) 사람이 이 계약에 대고 직접 지정한 나라 — 어떤 짐작보다 확실하다
  const manual = normalizeCountryInput(contract.residenceCountry)
  if (manual) return { country: manual, source: 'manual' }

  // 1) 사람이 '어디 사는지' 칸에 직접 적은 값
  const byRegion = countryFromRegionText(
    student?.region,
    lead?.residenceCountry,
    lead?.residenceCity,
    lead?.region,
  )
  if (byRegion) return { country: byRegion, source: 'region' }

  // 2) 주소 — 계약서가 먼저, 비면 학생정보
  const byAddress = countryFromAddress(contract.address)
  if (byAddress) return { country: byAddress, source: 'address' }

  const byStudentAddress = countryFromAddress(student?.address)
  if (byStudentAddress) return { country: byStudentAddress, source: 'studentAddress' }

  // 3) 여기부터는 짐작이다 — 학교 소재지·전화 국가번호
  const school = contract.schoolName || student?.school || lead?.currentSchool
  const guess = resolveInstant({
    school,
    phone: contract.parentPhone || contract.phone || student?.parentPhone || student?.contact || lead?.phone,
  })
  const name = (guess?.country || '').trim()
  if (name) return { country: name, source: 'contact' }

  // 학교 사전에 없는 이름이라도 'Dulwich College **Beijing**' 처럼 지명이
  // 박혀 있는 일이 많다. 어차피 추정 칸이니 글자를 훑어서라도 건진다.
  const bySchoolText = countryFromAddress(school)
  if (bySchoolText) return { country: bySchoolText, source: 'contact' }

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
  /** 계약서에 직접 지정한 건수 */
  byManual: number
  /** 지역 칸으로 정한 건수 */
  byRegion: number
  /** 주소(계약서 또는 학생정보)로 정한 건수 */
  byAddress: number
  /** 학교·전화로 **추정**한 건수. 이 숫자가 크면 그만큼 덜 믿어야 한다. */
  byGuess: number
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
      v = { country: k, count: 0, amount: zero(), paid: zero(), outstanding: zero(), cancelled: 0, byManual: 0, byRegion: 0, byAddress: 0, byGuess: 0 }
      acc.set(k, v)
    }
    return v
  }

  for (const c of input.contracts) {
    const { country, source } = resolve(c)
    const cur: keyof ByCurrency = c.currency === 'USD' ? 'USD' : 'KRW'
    const v = bump(country)
    v.count += 1
    if (source === 'manual') v.byManual += 1
    else if (source === 'region') v.byRegion += 1
    else if (source === 'address' || source === 'studentAddress') v.byAddress += 1
    else if (source === 'contact') v.byGuess += 1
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
      byManual: s.byManual + r.byManual,
      byRegion: s.byRegion + r.byRegion,
      byAddress: s.byAddress + r.byAddress,
      byGuess: s.byGuess + r.byGuess,
    }),
    { country: '전체', count: 0, amount: zero(), paid: zero(), outstanding: zero(), cancelled: 0, byManual: 0, byRegion: 0, byAddress: 0, byGuess: 0 },
  )

  return { rows, total }
}
