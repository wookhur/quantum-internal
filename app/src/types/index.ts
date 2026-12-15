import type { DiaryTranslations } from '@/lib/diaryTranslation'
import type { ServiceKind } from '@/lib/serviceType'

// ============ USER & AUTH ============
export type UserRole = 'admin' | 'c_level' | 'account' | 'sales_manager' | 'service_manager' | 'marketing_manager' | 'consultant' | 'freelancer' | 'external'
export type Department = 'management' | 'sales' | 'marketing' | 'finance' | 'service'
export type EmploymentType = 'permanent' | 'contract' | 'intern' | 'dispatch' | 'daily' | 'freelancer' | 'commissioned' | 'executive'
export type WorkerType = 'employee' | 'freelancer' | 'business'

export interface User {
  id: string
  email: string
  name: string
  role: UserRole
  department?: Department
  position?: string  // 대표이사, 부대표, 이사, 팀장, etc
  employmentType?: EmploymentType        // 첫 번째 값 (하위 호환)
  employmentTypes?: EmploymentType[]      // 고용형태(복수 가능)
  workerType?: WorkerType
  contractStartDate?: string
  contractEndDate?: string
  hireDate?: string  // 입사일 — 연차 계산 기준
  isExternal: boolean
  isPartner?: boolean
  partnerAcademy?: string  // 파트너 강사 소속학원명
  canApproveOrders?: boolean  // 쿠팡 주문 '주문승인' 권한
  canApproveLeave?: boolean   // '연차·휴가 승인' 권한
  canEditAttendance?: boolean // '근태관리 수정' 권한 (지정된 사용자만)
  isAccount?: boolean         // 재무(account) 화면 접근 권한 — admin과 독립적으로 부여
  isServiceSupervisor?: boolean // 학부모 소통 제안('로드') 열람 권한 — 서비스팀 슈퍼바이저
  workScheduleRequired?: boolean // 주간 출근 스케줄 입력 대상 — 매주 금요일까지 다음 주 기입
  resigned?: boolean          // 퇴사 처리 여부 — 계약종료일 다음날부터 접속 차단
  avatarUrl?: string
  createdAt: string
}

// ============ PIPELINE ============
export type PipelineStage =
  | 'new_lead'
  | 'contact_attempted'
  | 'consultation_scheduled'
  | 'first_consultation'
  | 'second_consultation'
  | 'third_consultation'
  | 'contract_review'
  | 'contracted'
  | 'service_cancelled'
  | 'on_hold'
  | 'no_response'
  | 'rejected'
  | 'paused'
  | 'lost'

// Stage config with label, color (for status pills), and column grouping
export const PIPELINE_STAGES: { key: PipelineStage; label: string; color: string; group: 'active' | 'won' | 'inactive' }[] = [
  { key: 'new_lead', label: '신규 리드', color: 'stage-new-lead', group: 'active' },
  { key: 'contact_attempted', label: '컨택 완료', color: 'stage-contact-attempted', group: 'active' },
  // 보류: 아직 이탈/거절이 확정되지 않은 진행중 리드. 파이프라인·리드관리에서 계속 관리.
  { key: 'on_hold', label: '보류', color: 'stage-on-hold', group: 'active' },
  // 상담은 두 단계뿐이다 — 잡았다(상담 예약) / 진행했다(상담 완료).
  // 몇 차 상담인지는 meetings(상담 일정)가 세므로 단계로 또 나누지 않는다.
  { key: 'consultation_scheduled', label: '상담 예약', color: 'stage-consultation-scheduled', group: 'active' },
  { key: 'first_consultation', label: '상담 완료', color: 'stage-first-consultation', group: 'active' },
  { key: 'contract_review', label: '계약 검토', color: 'stage-contract-review', group: 'active' },
  { key: 'contracted', label: '계약 완료', color: 'stage-contracted', group: 'won' },
  // 계약까지 하고 서비스를 취소한 경우. 계약 전에 떠난 '거절·이탈'과 구분한다
  // (환불·정산 이력이 얽혀 있어 따로 봐야 한다).
  { key: 'service_cancelled', label: '서비스 취소', color: 'stage-service-cancelled', group: 'inactive' },
  // 부재중은 '비활성'이 아니라 콜드콜에서 계속 관리하는 활성 상태 (전화 한 번 안 받았다고 이탈 처리하지 않음)
  { key: 'no_response', label: '부재중', color: 'stage-no-response', group: 'active' },
  { key: 'rejected', label: '거절', color: 'stage-rejected', group: 'inactive' },
  // 연락 불가: 전화번호 오류 등으로 연락 자체가 안 되는 건 → 콜드콜에서 제외해 따로 관리.
  // 번호를 고쳐 해제하면 복귀한다. '보류(on_hold)'와는 다르다 — 그쪽은 나중에 다시
  // 연락할 건이라 보드에 남고, 이쪽은 닿을 방법이 없어 빠진다. 이름이 둘 다 '보류'면
  // 섞이므로 여기는 '연락 불가'로 부른다.
  { key: 'paused', label: '연락 불가', color: 'stage-on-hold', group: 'inactive' },
  { key: 'lost', label: '이탈', color: 'stage-lost', group: 'inactive' },
]

// 폐기한 회차 단계. DB enum 과 기존 행에는 값이 남아 있으므로 타입에서는 빼지 않고,
// 읽을 때만 '상담 완료'로 접어 준다. (PIPELINE_STAGES 에는 없어서 드롭다운·칸반에 안 뜬다)
export const LEGACY_STAGE_ALIAS: Partial<Record<PipelineStage, PipelineStage>> = {
  second_consultation: 'first_consultation',
  third_consultation: 'first_consultation',
}

/** 폐기된 옛 단계 값을 지금 쓰는 단계로 바꾼다. 그 외에는 그대로. */
export function canonicalStage(stage: PipelineStage): PipelineStage {
  return LEGACY_STAGE_ALIAS[stage] ?? stage
}

// Helper to get stage config
export function getStageConfig(stage: PipelineStage) {
  const key = canonicalStage(stage)
  return PIPELINE_STAGES.find(s => s.key === key) || PIPELINE_STAGES[0]
}

// ============ LEADS ============
export interface Lead {
  id: string
  leadDate: string
  parentName: string
  studentName: string
  /** 다른 표기·형제 이름 등 별칭(중복 병합 시 보존). 검색 대상에 포함. */
  nameAliases?: string
  email?: string
  phone: string
  currentSchool: string
  grade: string
  region: string
  /** 거주국가 (해외 리드는 전화번호 국가코드에서 자동 인식) */
  residenceCountry?: string
  /** 거주도시 (수동 입력, 현지 시각 계산에 사용) */
  residenceCity?: string
  interestArea: string
  sourceChannel: string
  /** 알게된 경로 (인스타그램·지인 소개·AI 검색 등). 유입 창구인 sourceChannel 과 다르다 */
  discoverySource?: string
  memo: string
  requiredAction?: string
  pipelineStage: PipelineStage
  leadLevel?: string       // hot | warm | qualified | cold | info_seeker
  leadLevelReason?: string
  assignedTo?: string  // profile id
  assignedUser?: User  // joined
  /** 계약관리에서 계약을 쓰면서 자동 생성된 리드 — 전환율 비교에서 제외한다.
   *  만들어지는 순간 이미 '계약 완료' 라 분모(계약 안 된 건)가 없다. */
  createdFromContract?: boolean
  contactChannel?: string  // 단톡방, 카카오 비즈, 전화
  googleMeetLink?: string
  createdAt: string
  updatedAt: string
  // Computed/joined
  lastActivityAt?: string
  activityCount?: number
}

// Source channels - based on actual data
export const SOURCE_CHANNELS = [
  'Instagram',
  '카카오톡',
  'GIA Seminar',
  '서울 세미나',
  '부산 세미나',
  '제주 세미나',
  '웨비나',
  '4월 서울 세미나',
  '4월 제주 세미나',
  '4월 부산 세미나',
  '4월 미국 온라인 웨비나',
  '소개/추천',
  '국민이주 소개',
  '웹사이트',
  // Student360 에서 삭제하며 리드로 보관한 과거 서비스 학생.
  // 목록에 있어야 리드 수정 화면의 유입채널 드롭다운에서 값이 유지된다.
  '기존 서비스 학생',
  // 리드 없이 바로 계약된 건(계약관리에서 자동 생성). 목록에 있어야 리드 수정
  // 화면의 유입채널 드롭다운에서 값이 지워지지 않는다.
  '외부소개',
  '재계약',
  '대표 직접',
  '기타',
] as const

// Interest areas - based on actual data
export const INTEREST_AREAS = [
  '해외대학 입시 (College Admissions)',
  'EC 대외활동 (Extracurricular)',
  '리서치 프로그램 (Research)',
  '인턴십 (Internship)',
  '보딩스쿨 (Boarding School)',
  '해외대학 편입 (Transfer)',
  '캡스톤 프로젝트 (Capstone)',
  '국제/국내 대회 (Competition)',
  '학업 관리 (Academic)',
] as const

// Regions - based on actual data (global clients)
export const REGIONS = [
  '서울', '부산', '제주', '대구', '인천',
  '미국', '캐나다', '영국', '홍콩', '싱가폴',
  '중국', '두바이', '일본', '멕시코', '발리',
  '기타',
] as const

// Grade values
export const GRADES = [
  'G7', 'G8', 'G9', 'G10', 'G11', 'G12',
  'Y7', 'Y8', 'Y9', 'Y10', 'Y11', 'Y12', 'Y13',
  '중1', '중2', '중3', '고1', '고2', '고3',
  '대학생', '기타',
] as const

// ============ LEAD ACTIVITIES ============
export type ActivityType = 'note' | 'call' | 'sms' | 'katalk' | 'email' | 'meeting' | 'consultation' | 'stage_change' | 'assignment_change' | 'system'
export type ConsultationMethod = 'zoom' | 'in_person' | 'phone' | 'katalk'

export interface LeadActivity {
  id: string
  leadId: string
  activityType: ActivityType
  title: string
  content?: string
  consultationNumber?: number
  consultationMethod?: ConsultationMethod
  meetingDate?: string
  googleMeetLink?: string
  metadata?: Record<string, unknown>
  createdBy?: string
  createdByUser?: User  // joined
  createdAt: string
}

// ============ CONTRACTS ============
export type ContractStatus = 'active' | 'expiring_soon' | 'expired' | 'cancelled' | 'terminated'

export interface Contract {
  id: string
  leadId?: string
  contractorName: string  // parent name with (모)/(부) suffix
  studentName: string
  schoolName: string
  gradeAtContract?: string
  address?: string
  /**
   * 학생·학부모가 실제로 사는 나라. 사람이 직접 지정한 값이라 지역·주소보다
   * 먼저 쓴다 — 주소에 본가가 적혀 있거나 아무 단서가 없는 건을 여기서 바로잡는다.
   */
  residenceCountry?: string
  /**
   * 구두 계약 — 실물 계약서 없이 말로만 합의한 건. 원서서비스처럼 계약서까지
   * 쓰지 않는 경우에 쓴다. 매출·수금·미수금은 똑같이 잡히고, 계약서 PDF 를
   * 찾아 헤매지 않도록 표시만 다르다.
   */
  isVerbal?: boolean
  phone?: string
  /**
   * 계약서 PDF 에서 읽은 보조 정보. 사람이 적은 계약 칸과 섞지 않는다 —
   * 360 자동 채움에서 '계약에 없는 항목'을 메우는 데만 쓴다.
   */
  pdfExtract?: {
    fields?: Record<string, string>
    sourceUrl?: string
    extractedAt?: string
    model?: string
  }
  /** 학생 영문 이름 (studentName 은 한글 이름) */
  studentNameEn?: string
  /** 학생 본인 연락처 — 계약서에 학생·학부모 번호가 따로 적힌 경우 */
  studentPhone?: string
  /** 학부모 연락처. 비어 있으면 phone 을 갈음해 쓴다. */
  parentPhone?: string
  /** 계약서에 적힌 이메일 — 360 학생정보 자동 채움에 쓴다 */
  studentEmail?: string
  parentEmail?: string
  contractDate: string
  expiryDate: string
  serviceStartDate?: string
  serviceEndDate?: string
  totalAmount: number
  currency: 'KRW' | 'USD'
  paymentAccount: 'KR' | 'US'
  salesRep?: string  // profile id
  serviceRep?: string  // profile id
  salesRepUser?: User  // joined
  serviceRepUser?: User  // joined
  partnerId?: string  // profile id of partner (e.g. 해리스컨셉)
  partnerFeeRate?: number  // e.g. 0.20 = 20%
  applicationCount?: number
  additionalServices?: string
  contractType?: string       // 계약유형 (예: A (Platinum)) — 계약관리에서 입력
  contractPdfUrl?: string      // 실물 계약서 PDF
  status: ContractStatus
  notes?: string
  /** 계약 취소(중도해지) 시 환불한 금액·일자 */
  refundAmount?: number
  refundDate?: string
  createdAt: string
  updatedAt: string
  // Joined
  installments?: PaymentInstallment[]
  paidAmount?: number
  outstandingAmount?: number
  paymentProgress?: number
}

// ============ PAYMENT INSTALLMENTS ============
export type InstallmentStatus = 'pending' | 'paid' | 'overdue' | 'partial'
export type PaymentMethod = 'bank_transfer' | 'card' | 'us_wire'

export type InstallmentCategory = 'base' | 'extra'

export interface PaymentInstallment {
  id: string
  contractId: string
  installmentOrder: number
  label: string  // 계약금, 중도금, 잔금
  amount: number
  dueDate?: string
  paidDate?: string
  paidAmount: number
  status: InstallmentStatus
  currency: 'KRW' | 'USD'
  category: InstallmentCategory
  paymentMethod?: PaymentMethod
  notes?: string
  // 환불(중도해지 등) — 건별 처리
  refundStatus?: RefundStatus
  refundAmount?: number
  refundDate?: string
  refundAccount?: string   // 환불 계좌
  refundReason?: string    // 환불 사유/메모
  createdAt: string
  updatedAt: string
  // Joined
  contract?: Contract
  revenueShares?: RevenueShare[]
}

/** 환불 진행 상태: requested=환불신청, completed=환불완료 */
export type RefundStatus = 'requested' | 'completed'

/**
 * 서비스입금관리의 수금상태.
 * - pending   미수금 — 들어와야 하는데 입금 확인이 안 된 건
 * - paid      수금 완료 — 입금금액·입금일이 적혀 자동으로 잡힌 건. 인센티브가 발생한다.
 * - cancelled 발생취소 — 인센티브가 발생해야 하나 취소된 건(원가 진행·수익쉐어 없음 등).
 *             돈은 들어왔을 수 있어 입금 기록은 지우지 않고, 인센티브만 잡히지 않는다.
 */
export type CollectionStatus = 'pending' | 'paid' | 'cancelled'

export interface RevenueShare {
  id: string
  installmentId: string
  recipientName: string
  recipientProfileId?: string
  amount: number
  percentage?: number
  role?: string
  notes?: string
  isPaid: boolean
  paidDate?: string
  createdAt: string
  updatedAt: string
}

// ============ PROJECTS (formerly TODOS) ============
export type TodoStatus = 'todo' | 'in_progress' | 'done'
export type TodoPriority = 'low' | 'medium' | 'high'
export type ProjectTeam = 'management' | 'sales' | 'marketing' | 'finance' | 'service'

export interface Todo {
  id: string
  title: string
  description?: string
  team?: ProjectTeam
  ownerId?: string         // 책임자 1명
  assignees?: string[]     // 담당자 여러명
  assignedTo: string       // legacy - 하위호환
  assignedUser?: User
  status: TodoStatus
  priority: TodoPriority
  dueDate?: string
  linkedEntityType?: 'lead' | 'contract' | 'event' | 'video'
  linkedEntityId?: string
  linkedTaskId?: string    // linked task board item
  createdBy: string
  createdAt: string
  updatedAt: string
}

// ============ SALES EVENTS (Funnel) ============
export interface SalesEvent {
  id: string
  month: string
  eventName: string
  applicants: number
  attendees: number
  phoneConsultations: number
  zoomBookings: number
  inPersonBookings: number
  totalMeetings: number
  contracts: number
  contractRate: number
  createdAt: string
}

// ============ MARKETING ============
export interface MarketingMetric {
  id: string
  year: number
  month: number
  week?: number
  channel: string
  metric: string
  annualTarget?: number
  value: number
  createdAt: string
}

export type AdPlatform = 'meta' | 'kakao'

export interface AdCampaign {
  id: string
  platform: AdPlatform
  eventName: string
  impressions: number
  reach: number
  clicks: number
  cost: number
  ctr: number
  cpc: number
  comments?: number
  commentRate?: number
  costPerComment?: number
  friendsBefore?: number
  friendsAfter?: number
  note?: string
  createdAt: string
}

// ============ EVENTS ============
export interface Event {
  id: string
  month: string
  week?: number
  eventName: string
  eventDate?: string
  eventDatetime?: string
  venue?: string
  speakers?: string[]
  speakerConfirmed: boolean
  venueConfirmed: boolean
  copyWritten: boolean
  designCompleted: boolean
  pptCompleted: boolean
  uploaded: boolean
  notes?: string
  checklistDetails?: Record<string, string>
  createdAt: string
}

// ============ MONTHLY PERFORMANCE ============
export interface MonthlyPerformance {
  id: string
  year: number
  month: number
  region: 'KR' | 'US'
  target: number
  actual: number
  achievementRate: number
  expenses?: number
  profit?: number
  consultationCount?: number
  newContracts?: number
  conversionRate?: number
  currency: 'KRW' | 'USD'
}

// ============ VIDEO PROJECTS ============
export type VideoStatus = 'idea' | 'approved' | 'filming' | 'editing' | 'review' | 'uploaded'

export interface VideoProject {
  id: string
  title: string
  category?: string
  status: VideoStatus
  assignedTo?: string
  dueDate?: string
  platform?: 'youtube' | 'instagram_reels' | 'both'
  views?: number
  likes?: number
  comments?: number
  shares?: number
  publishedUrl?: string
  checklist?: Record<string, boolean>
  notes?: string
  createdAt: string
  updatedAt: string
}

// ============ MEETINGS (legacy, may be merged into activities) ============
export type MeetingMethod = 'phone' | 'zoom' | 'in_person'

export const MEETING_METHODS: { value: MeetingMethod; label: string }[] = [
  { value: 'phone', label: '전화상담' },
  { value: 'zoom', label: 'Zoom' },
  { value: 'in_person', label: '대면' },
]

export interface Meeting {
  id: string
  leadId?: string
  meetingDate: string
  meetingNumber: number
  meetingMethod?: MeetingMethod
  parentName: string
  studentName?: string
  phone?: string
  currentSchool?: string
  grade?: string
  region?: string
  interestArea?: string
  sourceChannel?: string
  memo?: string
  noteDelivered: boolean
  nextMeetingDate?: string
  requiredAction?: string
  notePdfUrl?: string
  googleCalendarEventId?: string
  createdBy?: string
  createdAt: string
}

// ============ GOOGLE CALENDAR ============
export interface GoogleCalendarEvent {
  id: string
  googleEventId: string
  calendarId: string
  summary: string
  description?: string
  startTime: string
  endTime: string
  isAllDay: boolean
  location?: string
  creatorEmail?: string
  status: string
  conferenceUrl?: string
  syncedAt: string
}

// ============ NAVIGATION ============
export interface NavItem {
  title: string
  url: string
  icon: string
  roles: UserRole[]
  children?: NavItem[]
}

// ============ STUDENT 360 (SERVICE) ============
export type ServiceReportStatus = 'none' | 'pending' | 'submitted'

/** 계약사항 체크리스트 (별첨1 형식): 서비스 티어 + 세부 서비스 체크/수량 */
export interface ContractDetails {
  tier?: string | null                                     // 선택된 티어 id (하나)
  services?: Record<string, { checked?: boolean; qty?: number | null; memo?: string }>
  otherChecked?: boolean
  otherText?: string
  /** 연간 미팅 목표 횟수(기본 26). 학생별로 다를 때만 지정. */
  annualMeetingTarget?: number
}

export interface ServiceStudent {
  id: string
  name: string                 // Student Name (English/roman)
  koreanName?: string
  email?: string
  parentEmail?: string
  nationality?: string
  /** 학부모 성함. 예전에는 칸이 없어 '번호 이름' 을 함께 적었다 — 지금은 이름만 둔다. */
  parentName?: string
  /** 학부모 연락처 */
  parentPhone?: string
  /** 학생 연락처 */
  contact?: string
  region?: string
  grade?: string
  school?: string
  assignedConsultant?: string
  essayEditor?: string
  partners?: string
  /** 이 학생이 어느 리드에서 왔는지. 계약 전 콜드콜 상담 기록을 360에서 이어 보기 위한 연결. */
  leadId?: string
  majors?: string
  /** 전공 계열 (1단계, majorTaxonomy의 track key) */
  majorTrack?: string
  /** 세부전공 (2단계, 영어). 'Other' 선택 시 자유 입력값이 여기에 저장됨 */
  majorDetail?: string
  contractType?: string
  /** 담당 컨설턴트 변경 이력 (from→to, 변경일). 현재 담당자는 assignedConsultant 유지. */
  consultantHistory?: { from?: string; to: string; date: string }[]
  /** 에세이 에디터 교체 이력. 현재 에디터는 essayEditor 유지 — 컨설턴트와 같은 방식. */
  essayEditorHistory?: { from?: string; to: string; date: string }[]
  applicationCount?: number
  additionalServices?: string
  contractDetails?: ContractDetails
  communicationPlatform?: string
  preferredLanguage?: string
  birthDate?: string
  startDate?: string
  endDate?: string
  status?: string
  /** 장학생 — 서비스는 제공하지만 무료로 진행하는 학생.
   *  계약관리에 계약 내역이 없는 것이 정상이므로, 누락으로 오해하지 않도록 표시한다. */
  scholarship?: boolean
  /**
   * 무슨 서비스를 받는가 — 컨설팅(기본) / 원서서비스만.
   *
   * `scholarship`(유료냐 무료냐)과는 **다른 축**이다. 장학생이면서 원서만 하는
   * 학생이 실제로 있어서, 둘을 한 칸에 모으면 그런 학생을 적을 수가 없다.
   */
  serviceType?: ServiceKind
  paused?: boolean          // 휴면(여행·휴가 등 일시 부재) — 2회 미팅 요건·관리비 청구 제외
  pauseReason?: string
  pauseReturnDate?: string   // 복귀예정일(안내용)
  contractLocked?: boolean   // 계약사항 섹션 잠금(실수 수정 방지)
  essayLocked?: boolean      // 원서·에세이 섹션 잠금
  contractPdfUrl?: string    // 실물 계약서 PDF (Supabase Storage)
  notes?: string
  acceptedUni?: string
  address?: string
  regularMeetingSchedule?: string
  createdBy?: string
  createdAt: string
  updatedAt: string
}

export type MeetingStatus = 'scheduled' | 'held' | 'cancelled' | 'no_show' | 'rescheduled'
export type MeetingCancelledBy = 'client' | 'consultant' | 'other'

export interface ServiceMeeting {
  id: string
  studentId: string
  meetingDate?: string
  meetingType?: string
  /** 진행 형식: 'online' | 'in_person' */
  meetingMode?: string
  consultantId?: string
  consultantUser?: User
  summary?: string
  prepUrl?: string
  reportStatus: ServiceReportStatus
  reportUrl?: string
  reportDate?: string
  /** 올린 리포트를 통째로 옮긴 번역문. 원문(reportUrl)은 그대로 둔다. */
  reportTranslation?: {
    en?: {
      text: string
      /** 번역할 때의 리포트 링크 — 링크가 바뀌면 번역이 뒤처진 것이다. */
      sourceUrl?: string
      translatedAt?: string
      model?: string
      /** 원문이 길어 뒷부분이 잘렸나 */
      truncated?: boolean
    }
  }
  /** 다음 미팅 일정 (리포트 작성 시 입력). 다이어리가 아니라 리포트가 원천. */
  nextMeetingDate?: string
  /** Attendance lifecycle for QC reporting. */
  status: MeetingStatus
  cancellationReason?: string
  cancelledBy?: MeetingCancelledBy
  rescheduledTo?: string
  createdBy?: string
  createdAt: string
  updatedAt: string
}

export type ServiceReportCategory =
  | 'strength_result'
  | 'strength_report'
  | 'grade_report'
  | 'grade_analysis'
  | 'other'

export interface ServiceReport {
  id: string
  studentId: string
  category: ServiceReportCategory
  grade?: string
  label?: string
  url: string
  createdBy?: string
  createdAt: string
  updatedAt: string
}

export interface ServiceFollowup {
  id: string
  studentId: string
  diaryId?: string
  /** Which diary field this checklist item belongs to: 'followup' | 'assignment'. */
  category: string
  text: string
  done: boolean
  doneAt?: string
  dueDate?: string
  createdBy?: string
  createdAt: string
  updatedAt: string
}

export interface ServiceDiaryEntry {
  id: string
  studentId: string
  entryDate?: string
  prepUrl?: string
  summaryUrl?: string
  agendaItems?: string
  meetingSummary?: string
  extracurricularNotes?: string
  identityNarrativeNotes?: string
  questionsConcerns?: string
  nextMeetingAgenda?: string
  /** 다음 미팅 예정일 (YYYY-MM-DD). 관리지수 ⑤ 산정 기준. */
  nextMeetingDate?: string
  followUpCommitments?: string
  assignments?: string
  criticalDates?: string
  criticalIssue?: string
  /** 언어별 번역본 (원문은 건드리지 않는다). lib/diaryTranslation 참고. */
  translations?: DiaryTranslations
  authorId?: string
  createdBy?: string
  createdAt: string
  updatedAt: string
}

// ============ SERVICE DASHBOARD ============
export type MilestoneType = 'strategy' | 'essay' | 'application' | 'competition' | 'decision' | 'ec_activity'
export type MilestoneStatus = 'on_track' | 'behind' | 'urgent' | 'completed' | 'upcoming'

export interface StudentMilestone {
  id: string
  studentId: string
  type: MilestoneType
  title: string
  date: string
  status: MilestoneStatus
  notes?: string
  createdBy?: string
  createdAt: string
  updatedAt: string
}

// ============ FORMATTING HELPERS ============
export function formatCurrency(amount: number, currency: 'KRW' | 'USD' = 'KRW'): string {
  if (currency === 'USD') {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount)
  }
  return new Intl.NumberFormat('ko-KR').format(amount) + ' 원'
}

export function formatPhone(phone: string): string {
  if (!phone) return ''
  // Korean mobile: 010-xxxx-xxxx
  const cleaned = phone.replace(/[^\d+]/g, '')
  if (cleaned.startsWith('010') && cleaned.length === 11) {
    return `${cleaned.slice(0, 3)}-${cleaned.slice(3, 7)}-${cleaned.slice(7)}`
  }
  return phone // return as-is for international numbers
}

// ============ TASKS ============
export type TaskStatus = 'requested' | 'in_progress' | 'on_hold' | 'completed' | 'cancelled'
export type TaskPriority = 'urgent' | 'normal' | 'low'

export interface Task {
  id: string
  title: string
  description?: string
  status: TaskStatus
  priority: TaskPriority
  requesterId: string
  assigneeId?: string
  department?: string
  dueDate?: string
  completedAt?: string
  parentTaskId?: string
  isRecurring: boolean
  recurrenceRule?: string
  tags?: string[]
  createdAt: string
  updatedAt: string
  // Joined
  requester?: { id: string; name: string }
  assignee?: { id: string; name: string }
  subtasks?: Task[]
  commentCount?: number
  attachmentCount?: number
}

export interface TaskComment {
  id: string
  taskId: string
  authorId: string
  content: string
  createdAt: string
  // Joined
  author?: { id: string; name: string }
}

export interface TaskAttachment {
  id: string
  taskId: string
  fileName: string
  fileUrl: string
  fileSize?: number
  uploadedBy: string
  createdAt: string
  // Joined
  uploader?: { id: string; name: string }
}
