import { useState, useMemo, useEffect, useRef, useCallback, type ReactNode } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog'
import {
  Search, Plus, Pencil, Trash2, GraduationCap, Phone, Mail, User as UserIcon,
  CalendarDays, FileText, NotebookPen, Link2, Copy, Check, ExternalLink, Power,
  Sparkles, Loader2, ChevronDown, ChevronUp, Hourglass, AlertTriangle, Star, BookOpen,
  Lock, Unlock, MessageSquare, Send, Flag, PhoneCall, Compass, Users,
  PenTool, BookText, FolderArchive, Languages, Download, Upload, ArrowRight, Scissors,
} from 'lucide-react'
import { useSearchParams, useLocation, useNavigate, Link } from 'react-router-dom'
import { useT, useLanguage } from '@/i18n/LanguageContext'
import { useAuth } from '@/contexts/AuthContext'
import { useCanEdit } from '@/hooks/usePermissions'
import { supabase } from '@/lib/supabase'
import { todayKST } from '@/lib/date'
import { isOnPause, isPauseEnded } from '@/lib/studentPause'
import { contractAutofillFields, contractAutofillSkipped, contractAutofillDiffs, autofillPayload, type AutofillKey } from '@/lib/contractAutofill'
import { readTranslation, entryHasKorean } from '@/lib/diaryTranslation'
import { contractYearOf, heldByContractYear, isCompletedMeetingStatus, isNoShowStatus, DEFAULT_ANNUAL_MEETING_TARGET } from '@/lib/meetingProgress'
import {
  useMentors, useStudentCoaching, useUpsertCoaching, useDeleteCoaching,
  useMentorSessions, useAddMentorSession, useDeleteMentorSession, useAllMentorAssignments,
  majorTierAmount, majorTierLabel, COACHING_MONTHLY,
  type StudentCoaching, type Mentor,
} from '@/hooks/useMentors'
import { studentPickerLabel, compareStudentsKo } from '@/lib/studentDisplay'
import { consultantAtDate } from '@/lib/consultantAtDate'
import { useParentOutreach, PRIORITY_LABEL } from '@/hooks/useParentOutreach'
import { MAJOR_TRACKS, MAJOR_TRACK_LABEL, majorsForTrack, ALL_MAJORS, trackOfMajor, canonicalMajor, OTHER_MAJOR, gradeBucket } from '@/lib/majorTaxonomy'
import {
  useEditorMeetings, useCreateEditorMeeting, useUpdateEditorMeeting, useDeleteEditorMeeting,
  type EditorMeeting,
} from '@/hooks/useEditorMeetings'
import {
  useServiceStudents, useCreateServiceStudent, useUpdateServiceStudent,
  useServiceMeetings, useCreateServiceMeeting, useUpdateServiceMeeting, useDeleteServiceMeeting,
  useServiceDiary, useCreateServiceDiary, useUpdateServiceDiary, useDeleteServiceDiary, useTranslateDiary,
  useTranslateMeetingReport,
  useHeldMeetingsByStudent,
} from '@/hooks/useServiceStudents'
import {
  useServiceReports, useCreateServiceReport, useDeleteServiceReport,
} from '@/hooks/useServiceReports'
import {
  useServiceFollowups, useCreateFollowup, useBulkCreateFollowups,
  useToggleFollowup, useUpdateFollowup, useDeleteFollowup, splitFollowupText,
} from '@/hooks/useServiceFollowups'
import {
  usePortalTokens, useCreatePortalToken, useTogglePortalToken, useDeletePortalToken,
} from '@/hooks/usePortalTokens'
import {
  useECActivities, useCreateECActivity, useUpdateECActivity, useDeleteECActivity,
  useAllECPartners,
  type ECActivity,
} from '@/hooks/useECActivities'
import {
  useEssayPlans, useCreateEssayPlan, useUpdateEssayPlan, useDeleteEssayPlan,
  essayEndMonth, essayMonthCount, essayPaidThrough, type EssayPlan,
} from '@/hooks/useEssayPlans'
import { useContracts, useReadContractPdf } from '@/hooks/useContracts'
import { matchContractForStudent } from '@/lib/studentContractMatch'
import { US_COLLEGES, canonicalCollege } from '@/lib/universities'
import {
  useStudentApplications, useUpsertStudentApplication, useDeleteStudentApplication,
  useAllStudentApplications, tallyApplications,
  APPLICATION_STATUSES, APPLICATION_TYPES, type StudentApplication,
} from '@/hooks/useStudentApplications'
import type { Contract, MeetingStatus } from '@/types'
import {
  useAcademicSupport, useCreateAcademicSupport, useUpdateAcademicSupport, useDeleteAcademicSupport,
  type AcademicSupportItem,
} from '@/hooks/useAcademicSupport'
import {
  useIssueReports, useCreateIssueReport, useUpdateIssueReport, useDeleteIssueReport,
  useCreateIssueComment, useDeleteIssueComment, type IssueReport,
} from '@/hooks/useIssueReports'
import {
  usePostContractConsults, usePreContractNotes, useCreatePostContractConsult,
  useUpdatePostContractConsult, useDeletePostContractConsult,
  useSummarizeConsult, uploadTranscript,
  CONSULT_STATUS_LABEL, type ConsultStatus, type PostContractConsult,
} from '@/hooks/usePostContractConsults'
import {
  readTranscript, isTranscriptFile, summaryToContent,
  TRANSCRIPT_ACCEPT, type ConsultSummary,
} from '@/lib/transcriptText'
import type {
  ServiceStudent, ServiceMeeting, ServiceReportStatus, ServiceDiaryEntry,
  ServiceReportCategory,
} from '@/types'
import { formatCurrency } from '@/types'
import { useProfiles, canAccessAccount, canSuperviseService } from '@/hooks/useProfiles'
import { createNotificationsForUsers } from '@/hooks/useUserNotifications'

// Consultant pool + helpers (shared with KPI page)
import { useConsultantPool, useConsultantName, consultantNameKey } from '@/lib/consultants'
import { kpiDotColor, KPI_TIERS, kpiBreakdownText } from '@/lib/kpi'
import {
  summarizeServiceTypes, matchesServiceFilter, isFiltering, serviceFilterLabel,
  serviceKindOf, isApplicationOnly, isPaidStudent, SERVICE_KIND_LABEL,
  NO_SERVICE_FILTER,
  type ServiceFilter, type ServiceBreakdown, type ServiceKind,
} from '@/lib/serviceType'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useStudentKpis, KPI_MAX } from '@/hooks/useConsultantKpis'
import { useStudentStatusFlags } from '@/hooks/useServiceDashboard'

const COMM_PLATFORMS = ['KakaoTalk', 'WhatsApp', 'WeChat', 'Email', 'Etc'] as const

const MEETING_TYPES = ['1st', '2nd', '3rd', '4th', '5th', 'Regular', 'Special', 'Complain'] as const

const WEEK_PATTERNS = [
  { value: '1/3', label: '1/3주차' },
  { value: '2/4', label: '2/4주차' },
] as const

const DAYS_OF_WEEK = ['월', '화', '수', '목', '금', '토', '일'] as const

const TIME_OPTIONS = Array.from({ length: 144 }, (_, i) => {
  const h = Math.floor(i / 6)
  const m = (i % 6) * 10
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
})

function formatRegularSchedule(schedule?: string): string | undefined {
  if (!schedule) return undefined
  const [week, day, time] = schedule.split('|')
  if (!week || !day) return schedule
  return `${week}주차 ${day}요일${time ? ' ' + time : ''}`
}

// ── EC Service constants ──
import { EC_PARTNERS } from '@/lib/ecPartners'
import { classifyStudentRegion, REGION_GROUPS, REGION_GROUP_LABEL, type RegionGroup } from '@/lib/studentRegion'

/** 상세 화면의 '지역' 표시값. 입력한 지역 텍스트와 분류 결과(한국/미국/그 외)를 함께 보여준다.
 *  지역 칸이 비어 있으면 무엇을 근거로 분류했는지 알 수 있게 '(주소·학교 기준)'을 덧붙인다. */
function regionFieldText(student: { region?: string; address?: string; school?: string }): string | undefined {
  const group = classifyStudentRegion(student)
  if (student.region?.trim()) return `${student.region} · ${REGION_GROUP_LABEL[group]}`
  if (group === 'unknown' || group === 'unmatched') return undefined
  return `${REGION_GROUP_LABEL[group]} (주소·학교 기준)`
}
import { DeleteStudentDialog } from '@/components/DeleteStudentDialog'

/**
 * EC 활동의 석세스 담당자 선택지. 목록에 없는 이름은 '직접입력' 으로 적는다.
 *
 * 한 번도 쓰이지 않은 여섯(Aidan Lee · Eva · Isabela · Jisoo · Maryam · Wook)은
 * 뺐다 — 목록만 길어져 고르기 어려웠다.
 *
 * 'Liz'(=유리즈)는 4건 쓰였지만 넣지 않는다 — 퇴직 처리된 분이라 새로 고를 선택지가
 * 아니다(RETIRED_CONSULTANT_KEYS). 옛 기록은 별칭으로 '유리즈' 에 모이므로
 * 인센티브는 제대로 잡히고, 화면에도 '직접입력' 으로 그대로 보인다.
 */
const EC_SALES_PRESETS = [
  'Cindy', 'Sam',        // English (alphabetical)
  '김지현', '남연서',      // Korean (가나다)
] as const

const ACADEMY_PRESETS = [
  '숨마스프렙', '와이즈조인', '이준형코치',  // Korean (alphabetical)
  'CRI', 'IVYPenn Edu', 'Prime', 'tutor Ava', // English (alphabetical)
] as const

const SEASON_OPTIONS = ['방학', '학기중'] as const
const SERVICE_MONTH_OPTIONS = ['1월', '2월', '3월', '4월', '5월', '6월', '7월', '8월', '9월', '10월', '11월', '12월', '여름특강', '겨울특강'] as const

/** Student statuses. finished/canceled = archived (hidden from active list). */
const STUDENT_STATUS_OPTIONS = [
  { value: 'active', labelKey: 'student360.statusActive' },
  { value: 'finished', labelKey: 'student360.statusFinished' },
  { value: 'canceled', labelKey: 'student360.statusCanceled' },
] as const

/** 상태값 표기 편차(active/Active/진행중, finished/완료, canceled/취소 …)를 표준값으로 정규화.
 *  → 언어설정에 따라 진행중/Active 처럼 일관되게 표시되도록 한다. */
export function normalizeStatus(status?: string): string {
  const s = (status || '').trim().toLowerCase()
  if (!s) return ''
  if (['active', '진행중', '진행 중', 'in progress', 'ongoing'].includes(s)) return 'active'
  if (['finished', 'done', 'completed', 'complete', '완료', '서비스 완료', '종료'].includes(s)) return 'finished'
  if (['canceled', 'cancelled', '취소', '서비스 취소', '해지'].includes(s)) return 'canceled'
  return s
}

export function isArchivedStatus(status?: string): boolean {
  const s = normalizeStatus(status)
  return s === 'finished' || s === 'canceled'
}

function statusLabelFor(t: (k: string) => string, status?: string): string {
  const o = STUDENT_STATUS_OPTIONS.find(x => x.value === normalizeStatus(status))
  return o ? t(o.labelKey) : (status || '')
}

function ecSalesSelectVal(stored?: string) {
  if (!stored) return ''
  return (EC_SALES_PRESETS as readonly string[]).includes(stored) ? stored : '직접입력'
}
function ecSalesCustomVal(stored?: string) {
  if (!stored) return ''
  return (EC_SALES_PRESETS as readonly string[]).includes(stored) ? '' : stored
}
/**
 * 드롭다운에서 「비움」을 고르는 값. SelectItem 은 빈 문자열을 값으로 못 받아서
 * 따로 둔다 — 이게 없으면 한 번 고른 담당자를 다시 뺄 방법이 아예 없다.
 */
const NONE_OPTION = '__none__'

/** 비어 있으면 `null` — `undefined` 로 돌려주면 수정 때 '안 건드림' 이 돼 안 지워진다. */
function ecSalesFinal(select: string, custom: string): string | null {
  if (!select) return null
  return select === '직접입력' ? (custom.trim() || null) : select
}

/** 미팅 상태 드롭다운. 자주 쓰는 '진행 완료'와 '노쇼'를 위에 둔다. */
const MEETING_STATUS_OPTIONS: { value: MeetingStatus; labelKey: string }[] = [
  { value: 'held',        labelKey: 'serviceDash.meetingStatusHeld' },
  { value: 'no_show',     labelKey: 'serviceDash.meetingStatusNoShow' },
  { value: 'scheduled',   labelKey: 'serviceDash.meetingStatusScheduled' },
  { value: 'cancelled',   labelKey: 'serviceDash.meetingStatusCancelled' },
  { value: 'rescheduled', labelKey: 'serviceDash.meetingStatusRescheduled' },
]

/** 상세 화면의 '계약 유형' 표시값.
 *  학생정보에 직접 입력한 값을 우선 보여준다 — 예전에는 계약서 값이 항상 이겨서
 *  학생정보에서 고쳐도 화면이 그대로였다. 계약서에 다른 값이 있으면 함께 보여
 *  어느 쪽에서 온 값인지 알 수 있게 한다. */
function contractTypeText(
  student: { contractType?: string; scholarship?: boolean },
  contractValue: string | undefined,
  scholarshipLabel: string,
): string | undefined {
  const own = (student.contractType || '').trim()
  const fromContract = (contractValue || '').trim()
  if (own) return fromContract && fromContract !== own ? `${own} · 계약서 ${fromContract}` : own
  if (fromContract) return fromContract
  return student.scholarship ? scholarshipLabel : undefined
}

const ESSAY_EDITORS = ['Danny Kim', 'Isabela', 'Soomee Park', '남연서', '한상범+양은영'] as const

/**
 * 에디터 고를 목록 = 에세이 에디터 프리셋 + 컨설턴트 풀, 이름 표기를 하나로.
 *
 * 세 군데(학생정보·교체 이력·학교별 담당)에서 같은 목록이 떠야 한다. 표기가
 * 갈리면 인보이스 매칭이 어긋나 돈이 엉뚱한 사람에게 간다.
 */
function useEssayEditorOptions(): string[] {
  const consultantPool = useConsultantPool()
  return useMemo(() => {
    const byKey = new Map<string, string>()
    for (const e of ESSAY_EDITORS) { const k = consultantNameKey(e); if (k && !byKey.has(k)) byKey.set(k, e) }
    for (const c of consultantPool) { const k = consultantNameKey(c.name); if (k && !byKey.has(k)) byKey.set(k, c.name) }
    return Array.from(byKey.values()).sort((a, b) => a.localeCompare(b, 'ko'))
  }, [consultantPool])
}

// KPI dot color legend, expressed as % of KPI_MAX so it always matches kpiDotColor().
const KPI_LEGEND = [
  { color: 'bg-emerald-500', label: `≥${Math.round((KPI_TIERS.green / KPI_MAX) * 100)}%` },
  { color: 'bg-yellow-400', label: `≥${Math.round((KPI_TIERS.yellow / KPI_MAX) * 100)}%` },
  { color: 'bg-red-500', label: `≥${Math.round((KPI_TIERS.red / KPI_MAX) * 100)}%` },
  { color: 'bg-black', label: `<${Math.round((KPI_TIERS.red / KPI_MAX) * 100)}%` },
]

/** Tooltip text for the hourglass: lists which meetings are missing a summary report. */
function missingReportTitle(items: { date?: string; type?: string }[] | undefined, header: string): string {
  if (!items || items.length === 0) return header
  const lines = items
    .slice()
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
    .map(it => {
      const d = it.date ? `${Number(it.date.slice(5, 7))}/${Number(it.date.slice(8, 10))}` : '날짜미상'
      const elapsed = it.date ? Math.max(0, Math.floor((Date.now() - new Date(`${it.date}T00:00:00`).getTime()) / 86400000)) : null
      const ago = elapsed != null ? ` — ${elapsed}일 경과` : ''
      return `· ${d}${it.type ? ` ${it.type}` : ''}${ago}`
    })
  return `${header} (${items.length})\n${lines.join('\n')}`
}

function reportSaveError(e: unknown) {
  const msg = (e as { message?: string })?.message || String(e)
  // Surface the real reason instead of failing silently.
  alert(`저장 실패 / Save failed:\n${msg}`)
}

const REPORT_META: Record<ServiceReportStatus, { labelKey: string; className: string }> = {
  none: { labelKey: 'student360.reportNone', className: 'bg-gray-100 text-gray-600' },
  pending: { labelKey: 'student360.reportPending', className: 'bg-amber-100 text-amber-700' },
  submitted: { labelKey: 'student360.reportSubmitted', className: 'bg-emerald-100 text-emerald-700' },
}

// Meeting-diary columns (from the original Meeting Diary sheet)
// 미팅다이어리 6개 섹션 (자동생성·편집·표시 공통 구조)
//  1 Meeting Summary · 2 QnA · 3 Concerns · 4 Assignments · 5 Follow-up Commitments · 6 Next Meeting Agenda
const DIARY_FIELDS = [
  { key: 'meetingSummary', label: 'Meeting Summary' },
  { key: 'questionsConcerns', label: 'QnA' },
  { key: 'criticalIssue', label: 'Concerns' },
  { key: 'assignments', label: 'Assignments' },
  { key: 'followUpCommitments', label: 'Follow-up Commitments' },
  { key: 'nextMeetingAgenda', label: 'Next Meeting Agenda' },
] as const satisfies ReadonlyArray<{ key: keyof ServiceDiaryEntry; label: string }>

// 미팅다이어리 텍스트 필드들 (AI 추출 JSON 키와 동일)
const DIARY_TEXT_KEYS = [
  'agendaItems', 'meetingSummary', 'extracurricularNotes', 'identityNarrativeNotes',
  'questionsConcerns', 'nextMeetingAgenda', 'followUpCommitments', 'assignments',
  'criticalDates', 'criticalIssue',
] as const

// JSON 문자열 이스케이프 복원
function unescapeJsonStr(s: string): string {
  return s
    .replace(/\\n/g, '\n').replace(/\\r/g, '').replace(/\\t/g, '\t')
    .replace(/\\"/g, '"').replace(/\\\//g, '/').replace(/\\\\/g, '\\')
}

// 한 필드에 AI 요약 JSON(예: ```json {...}```)이 통째로 들어간 경우를 감지해 파싱.
// 완전한 JSON 이면 JSON.parse, 잘린/불완전 JSON 이면 정규식으로 각 키를 최대한 추출.
function tryParseDiaryBlob(v: unknown): Record<string, string> | null {
  if (typeof v !== 'string') return null
  const s = v.trim()
  // 다이어리 JSON 특징 키가 있어야 blob 으로 간주
  if (!s.includes('"meetingSummary"') && !s.includes('"followUpCommitments"')) return null
  const cleaned = s.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '').trim()

  // 1) 완전한 JSON 시도
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start >= 0 && end > start) {
    try {
      const obj = JSON.parse(cleaned.slice(start, end + 1))
      if (obj && typeof obj === 'object') return obj as Record<string, string>
    } catch { /* 아래 정규식 폴백 */ }
  }

  // 2) 잘린/불완전 JSON 폴백 — 각 키를 개별 정규식으로 추출
  const out: Record<string, string> = {}
  let found = 0
  for (const key of DIARY_TEXT_KEYS) {
    const m = cleaned.match(new RegExp('"' + key + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"'))
    if (m) { out[key] = unescapeJsonStr(m[1]); found++ }
  }
  return found > 0 ? out : null
}

// 어느 텍스트 필드에 JSON blob 이 들어갔으면 각 키를 알맞은 필드로 분해(표시용 정규화).
// 비파괴적: 원본은 그대로 두고, 렌더링 시점에만 정리된 사본을 사용.
function normalizeDiaryEntry<T>(entry: T): T {
  const e = entry as unknown as Record<string, unknown>
  for (const key of DIARY_TEXT_KEYS) {
    const parsed = tryParseDiaryBlob(e[key])
    if (!parsed) continue
    const out: Record<string, unknown> = { ...e }
    for (const k of DIARY_TEXT_KEYS) {
      const pv = parsed[k]
      if (typeof pv === 'string' && pv.trim() && (!out[k] || out[k] === e[key])) out[k] = pv
    }
    // blob 이 담겼던 필드에 파싱값이 따로 없으면 비워서 원시 JSON 잔존 방지
    if (out[key] === e[key] && !(typeof parsed[key] === 'string' && (parsed[key] as string).trim())) out[key] = ''
    return out as unknown as T
  }
  return entry
}

/**
 * 이 화면이 어느 학생을 맡는가.
 *
 * 한 명이 Student 360 과 원서 현황에 동시에 나오면 두 화면 인원수를 더했을 때
 * 전체가 안 맞는다. 그러면 그 숫자를 아무도 안 믿는다. 그래서 겹치지 않게 나눈다.
 *
 *   consulting  — 컨설팅(= 컨설팅만 / 컨설팅+원서서비스). Student 360.
 *   application — 원서서비스만 신청한 학생. 원서 현황.
 */
export type StudentScope = 'consulting' | 'application'

export function Student360Page({ scope = 'consulting' }: { scope?: StudentScope } = {}) {
  const t = useT()
  const { user } = useAuth()
  const canEdit = useCanEdit(useLocation().pathname)
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  /** 유료 원서 학생 중 계약관리에 등록이 안 된 사람만 보기 */
  const [noContractOnly, setNoContractOnly] = useState(false)
  const [search, setSearch] = useState('')
  const [consultantFilter, setConsultantFilter] = useState('')
  const [essayEditorFilter, setEssayEditorFilter] = useState('all')
  const [gradeFilter, setGradeFilter] = useState('all')
  const [ecPartnerFilter, setEcPartnerFilter] = useState('all')
  const [regionFilter, setRegionFilter] = useState<'all' | RegionGroup>('all')
  // 희망전공 필터 + 전공순 정렬. 같은 전공 학생을 한눈에 모아 보려고 둔다.
  const [majorFilter, setMajorFilter] = useState('all')
  const [sortByMajor, setSortByMajor] = useState(false)
  const [showArchive, setShowArchive] = useState(false)
  const [pausedOnly, setPausedOnly] = useState(false)
  // 분류 필터는 두 축이다 — 서비스 종류(컨설팅·원서)와 비용(유료·장학).
  // 장학생이면서 원서만 하는 학생이 있어서 한 축으로는 못 거른다.
  const [serviceFilter, setServiceFilter] = useState<ServiceFilter>(NO_SERVICE_FILTER)
  const [selectedId, setSelectedId] = useState<string | null>(searchParams.get('student'))

  // Keep ?student= in the URL in sync so links from the KPI page (and back/forward) work.
  useEffect(() => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev)
      if (selectedId) next.set('student', selectedId)
      else next.delete('student')
      return next
    }, { replace: true })
  }, [selectedId, setSearchParams])

  // Reverse sync: when the URL's ?student= changes (e.g. a notification's "자세히 보기"
  // navigates here while the page is already mounted), open that student's card.
  const studentParam = searchParams.get('student')
  useEffect(() => {
    if (studentParam && studentParam !== selectedId) setSelectedId(studentParam)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentParam])

  const { data: allStudents = [], isLoading } = useServiceStudents()
  /**
   * 이 화면 몫의 학생만 남긴다. 아래 계산(필터 드롭다운·2×2·탭 인원수·선택된 학생)은
   * 전부 이 `students` 하나만 본다 — 여기서 한 번 거르면 나머지는 자동으로 맞는다.
   */
  const students = useMemo(
    () => allStudents.filter(s => isApplicationOnly(s) === (scope === 'application')),
    [allStudents, scope],
  )

  // 다른 화면 몫인 학생을 가리키는 링크(알림 '자세히 보기', KPI 표 등)로 들어오면
  // 빈 화면을 보여주는 대신 그 학생이 사는 화면으로 넘겨준다.
  useEffect(() => {
    if (!studentParam) return
    const s = allStudents.find(x => x.id === studentParam)
    if (!s) return
    const belongs: StudentScope = isApplicationOnly(s) ? 'application' : 'consulting'
    if (belongs === scope) return
    navigate(
      belongs === 'application'
        ? `/service/applications?student=${studentParam}`
        : `/service/student-360?student=${studentParam}`,
      { replace: true },
    )
  }, [studentParam, allStudents, scope, navigate])

  // ── Mentor 계정 게이팅: 멘토관리에 등록된 사람(이메일 매칭)은 Mentor Support 섹션만, 배정된 학생만 열람 ──
  const { data: gateMentors = [] } = useMentors()
  const { data: gateAssignments = [] } = useAllMentorAssignments()
  const mentorUser = useMemo(() => {
    const email = (user?.email || '').trim().toLowerCase()
    if (!email) return null
    return gateMentors.find(m => (m.email || '').trim().toLowerCase() === email) || null
  }, [gateMentors, user?.email])
  const isPrivileged = user?.role === 'admin' || user?.role === 'c_level' || user?.role === 'account'
  const isMentorOnly = !!mentorUser && !isPrivileged
  const mentorStudentIds = useMemo(() => {
    if (!isMentorOnly || !mentorUser) return null
    return new Set(gateAssignments.filter(a => a.mentorId === mentorUser.id).map(a => a.studentId))
  }, [isMentorOnly, mentorUser, gateAssignments])
  const { data: studentKpis = {} } = useStudentKpis()
  const statusFlags = useStudentStatusFlags()
  // 목록 요약용: 전 학생 원서를 한 번에 받아 학생별로 나눠 둔다
  const { data: appsByStudent } = useAllStudentApplications()
  const consultantPool = useConsultantPool()
  const consultantName = useConsultantName()
  const { data: heldByStudent } = useHeldMeetingsByStudent()

  // 학생 카드용: 현재 연차에 완료된 미팅 수 / 목표(기본 24)
  const meetingProgressFor = (s: ServiceStudent) => {
    const target = s.contractDetails?.annualMeetingTarget || DEFAULT_ANNUAL_MEETING_TARGET
    const arr = heldByStudent?.get(s.id) || []
    // 계약연차가 넘어가면 카운트가 0부터 다시 시작하므로, 지난 연차 진행 수를
    // 함께 받아 카드 아래에 남긴다(특히 목표 초과분이 사라지지 않게).
    const { currentYear, current, past } = heldByContractYear(s.startDate, arr, target, todayKST())
    return { completed: current.completed, noShow: current.noShow, target, currentYear, past }
  }

  // 필터 드롭다운에 쓸 컨설턴트 목록 — 담당 학생 수를 함께 센다.
  // 예전에는 '학생이 1명 이상 배정된 사람'만 보여줬는데, 새로 합류한 컨설턴트가
  // 목록에 아예 없어 '빠졌다'고 오해하기 쉬웠다. 전원을 보여주고 학생 수를 적는다.
  // 이름으로 세는 이유: 과거 slug ID('yeonse')와 현재 프로필 UUID 가 같은 사람을 가리킨다.
  const activeConsultants = useMemo(() => {
    const counts = new Map<string, number>()
    for (const s of students) {
      // 목록 상단의 인원수(활성)와 같은 기준으로 센다 —
      // 아카이브(서비스 완료·취소)까지 세면 합이 활성 인원보다 커진다.
      if (isArchivedStatus(s.status)) continue
      if (!s.assignedConsultant) continue
      const n = consultantName(s.assignedConsultant)
      if (n) counts.set(n, (counts.get(n) || 0) + 1)
    }
    return consultantPool.map(c => ({ ...c, students: counts.get(c.name) || 0 }))
  }, [students, consultantPool, consultantName])

  // Selected filter resolves to a canonical name so a pick of 남연서 (live UUID)
  // also matches legacy 'yeonse' rows and vice versa.
  // 실제 배정된 에세이 에디터 목록(필터 드롭다운용)
  const activeEditors = useMemo(() => {
    const set = new Set<string>()
    for (const s of students) if (s.essayEditor) set.add(s.essayEditor)
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ko'))
  }, [students])

  // EC 파트너 필터: 전체 학생의 신청 파트너사 → studentId별 집합 + 옵션 목록 (EC 추가의 Partner 목록과 동일)
  const { data: ecPartners = [] } = useAllECPartners()
  const ecPartnersByStudent = useMemo(() => {
    const m = new Map<string, Set<string>>()
    for (const r of ecPartners) {
      if (!m.has(r.studentId)) m.set(r.studentId, new Set())
      m.get(r.studentId)!.add(r.partner)
    }
    return m
  }, [ecPartners])
  const ecPartnerOptions = useMemo(() => {
    const set = new Set<string>()
    for (const r of ecPartners) set.add(r.partner)
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ko'))
  }, [ecPartners])

  const filterName = consultantFilter ? consultantName(consultantFilter) : ''

  // 지역(한국/미국/그 외) — region·address·school 자유 입력값을 해석해 분류한다.
  const regionByStudent = useMemo(() => {
    const m = new Map<string, RegionGroup>()
    for (const s of students) m.set(s.id, classifyStudentRegion(s))
    return m
  }, [students])

  // Archived = 서비스 완료(finished) / 서비스 취소(canceled). Archived students keep
  // all their data but are hidden from the active list; the 아카이브 tab shows them.
  // 공통 필터(담당자·에세이에디터·학년·검색·멘토·일시중지) — 활성/아카이브 토글만 제외.
  // 탭 카운트와 목록이 항상 같은 기준을 쓰도록 여기서 한 번만 거른다.
  const baseFiltered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const today = todayKST()   // 복귀예정일이 지난 휴면은 자동으로 풀린 것으로 본다
    return students.filter(s => {
      if (mentorStudentIds && !mentorStudentIds.has(s.id)) return false
      if (pausedOnly && !isOnPause(s, today)) return false
      if (!matchesServiceFilter(s, serviceFilter)) return false
      if (filterName && consultantName(s.assignedConsultant) !== filterName) return false
      if (essayEditorFilter !== 'all' && (s.essayEditor || '') !== essayEditorFilter) return false
      if (gradeFilter !== 'all' && gradeBucket(s.grade) !== gradeFilter) return false
      if (ecPartnerFilter !== 'all' && !(ecPartnersByStudent.get(s.id)?.has(ecPartnerFilter))) return false
      if (regionFilter !== 'all' && regionByStudent.get(s.id) !== regionFilter) return false
      // 표기가 흔들려도('psychology'/'Psychology') 같은 전공으로 묶는다
      if (majorFilter !== 'all') {
        const mj = canonicalMajor(s.majorDetail) || '(미입력)'
        if (mj !== majorFilter) return false
      }
      if (!q) return true
      return (
        s.name.toLowerCase().includes(q) ||
        (s.koreanName || '').toLowerCase().includes(q) ||
        (s.school || '').toLowerCase().includes(q) ||
        (s.parentName || '').toLowerCase().includes(q)
      )
    })
  }, [students, search, filterName, consultantName, gradeFilter, essayEditorFilter, ecPartnerFilter, ecPartnersByStudent, regionFilter, regionByStudent, majorFilter, pausedOnly, serviceFilter, mentorStudentIds])
  const archiveCount = useMemo(() => baseFiltered.filter(s => isArchivedStatus(s.status)).length, [baseFiltered])
  const activeCount = baseFiltered.length - archiveCount

  // 학년 필터 옵션: 실제 학생들의 학년을 G12→G6→기타 순으로
  const gradeOptions = useMemo(() => {
    const present = new Set(students.filter(s => !isArchivedStatus(s.status)).map(s => gradeBucket(s.grade)))
    return ['G12', 'G11', 'G10', 'G9', 'G8', 'G7', 'G6', '기타'].filter(g => present.has(g))
  }, [students])

  // 드롭다운에 표시할 지역별 인원(활성 학생 기준) — 분류가 맞는지 바로 눈으로 확인하도록.
  const regionCounts = useMemo(() => {
    const c: Record<RegionGroup, number> = { kr: 0, us: 0, other: 0, unmatched: 0, unknown: 0 }
    for (const s of students) {
      if (isArchivedStatus(s.status)) continue
      c[regionByStudent.get(s.id) || 'unknown']++
    }
    return c
  }, [students, regionByStudent])

  const todayStr = todayKST()
  const pausedCount = useMemo(() => students.filter(s => isOnPause(s, todayStr) && !isArchivedStatus(s.status)).length, [students, todayStr])
  /** 분류 2×2 — 활성 학생만. 아카이브까지 세면 목록 인원수와 합이 안 맞는다. */
  const serviceBreakdown = useMemo(
    () => summarizeServiceTypes(students.filter(s => !isArchivedStatus(s.status))),
    [students],
  )
  // 계약관리 연동: 학생 이름으로 매칭(취소 아님 우선, 계약일 최신) → 계약유형·원서지원수·계약서 자동 표시
  const { data: allContractsForLink = [] } = useContracts()
  // 원서서비스는 계약서를 안 쓰고 구두로 이어지는 일이 많다 — 그러면 에디터에게 나갈 돈만
  // 잡히고 받을 돈이 아무 데도 안 잡힌다. 유료 원서 학생 중 계약이 없는 사람을 세어 둔다.
  const appNoContractIds = useMemo(() => new Set(
    students
      .filter(s => isApplicationOnly(s) && isPaidStudent(s) && !isArchivedStatus(s.status)
        && !matchContractForStudent(s, allContractsForLink))
      .map(s => s.id),
  ), [students, allContractsForLink])

  const filtered = useMemo(() => {
    let rows = baseFiltered.filter(s => showArchive ? isArchivedStatus(s.status) : !isArchivedStatus(s.status))
    if (noContractOnly) rows = rows.filter(s => appNoContractIds.has(s.id))
    if (!sortByMajor) return rows.sort(compareStudentsKo)
    // 전공순: 전공 알파벳순으로 묶고, 전공이 없는 학생은 맨 뒤로. 같은 전공 안에서는 이름순.
    return rows.sort((a, b) => {
      const ma = canonicalMajor(a.majorDetail)
      const mb = canonicalMajor(b.majorDetail)
      if (ma !== mb) {
        if (!ma) return 1
        if (!mb) return -1
        return ma.localeCompare(mb, 'en')
      }
      return compareStudentsKo(a, b)
    })
  }, [baseFiltered, showArchive, sortByMajor, noContractOnly, appNoContractIds])

  /** 희망전공 드롭다운 — 실제로 쓰이는 전공만, 인원수와 함께 알파벳순. */
  const majorOptions = useMemo(() => {
    const count = new Map<string, number>()
    for (const s of students) {
      if (isArchivedStatus(s.status)) continue
      const mj = canonicalMajor(s.majorDetail) || '(미입력)'
      count.set(mj, (count.get(mj) || 0) + 1)
    }
    return [...count.entries()].sort((a, b) => {
      if (a[0] === '(미입력)') return 1
      if (b[0] === '(미입력)') return -1
      return a[0].localeCompare(b[0], 'en')
    })
  }, [students])

  const selected = students.find(s => s.id === selectedId) || null

  const linkedContract = useMemo(
    () => (selected ? matchContractForStudent(selected, allContractsForLink) : undefined),
    [selected, allContractsForLink],
  )
  const statusLabel = (status?: string) => {
    const o = STUDENT_STATUS_OPTIONS.find(x => x.value === normalizeStatus(status))
    return o ? t(o.labelKey) : (status || '')
  }

  return (
    <div className="flex flex-col lg:flex-row gap-4 h-[calc(100vh-3.5rem)] -m-3 md:-m-6 p-3 md:p-6">
      {/* ── Student list ── */}
      <div className="lg:w-80 shrink-0 flex flex-col">
        {/* 한 장으로 보는 현황 표는 같은 주소의 다른 보기다 */}
        {scope === 'application' && (
          <Link
            to="/service/applications?view=table"
            className="mb-1.5 inline-flex w-fit items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground hover:underline"
          >
            원서 현황 표 보기 →
          </Link>
        )}
        <div className="flex items-center justify-between mb-3">
          <h1 className="text-lg font-bold">
            {t(scope === 'application' ? 'nav.applicationStatus' : 'nav.student360')}{' '}
            <span className="text-muted-foreground font-normal">({filtered.length})</span>
          </h1>
          {canEdit && (
            <StudentDialog
              trigger={<Button size="sm"><Plus className="size-4 mr-1" />{t('student360.newStudent')}</Button>}
              onSaved={(s) => setSelectedId(s.id)}
              createdBy={user?.id}
              canEdit={canEdit}
              defaultServiceType={scope === 'application' ? 'application' : 'consulting'}
            />
          )}
        </div>
        <div className="relative mb-2">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder={t('student360.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="grid grid-cols-2 gap-2 mb-3">
          <Select
            value={consultantFilter || '__all__'}
            onValueChange={v => setConsultantFilter(v === '__all__' ? '' : (v ?? ''))}
          >
            <SelectTrigger className="w-full">
              <span className="truncate">
                {consultantFilter ? consultantName(consultantFilter) : t('student360.allConsultants')}
              </span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">{t('student360.allConsultants')}</SelectItem>
              {activeConsultants.map(c => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                  <span className="ml-1.5 text-[11px] text-muted-foreground">{c.students}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={essayEditorFilter} onValueChange={v => setEssayEditorFilter(v ?? 'all')}>
            <SelectTrigger className="w-full">
              <span className="truncate">{essayEditorFilter === 'all' ? '전체 에세이에디터' : essayEditorFilter}</span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">전체 에세이에디터</SelectItem>
              {activeEditors.map(e => <SelectItem key={e} value={e}>{e}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={gradeFilter} onValueChange={v => setGradeFilter(v ?? 'all')}>
            <SelectTrigger className="w-full">
              <span className="truncate">{gradeFilter === 'all' ? t('student360.allGrades') : gradeFilter}</span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('student360.allGrades')}</SelectItem>
              {gradeOptions.map(g => <SelectItem key={g} value={g}>{g}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={ecPartnerFilter} onValueChange={v => setEcPartnerFilter(v ?? 'all')}>
            <SelectTrigger className="w-full">
              <span className="truncate">{ecPartnerFilter === 'all' ? '전체 EC 파트너' : ecPartnerFilter}</span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">전체 EC 파트너</SelectItem>
              {ecPartnerOptions.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={regionFilter} onValueChange={v => setRegionFilter((v as 'all' | RegionGroup) ?? 'all')}>
            <SelectTrigger className="w-full">
              <span className="truncate">{regionFilter === 'all' ? '전체 지역' : REGION_GROUP_LABEL[regionFilter]}</span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">전체 지역</SelectItem>
              {REGION_GROUPS.map(g => (
                <SelectItem key={g} value={g}>{REGION_GROUP_LABEL[g]} ({regionCounts[g]})</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {/* 희망전공 — 실제로 쓰이는 전공만 인원수와 함께 */}
          <Select value={majorFilter} onValueChange={v => setMajorFilter(v ?? 'all')}>
            <SelectTrigger className="w-full">
              <span className="truncate">{majorFilter === 'all' ? '전체 희망전공' : majorFilter}</span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">전체 희망전공</SelectItem>
              {majorOptions.map(([mj, n]) => (
                <SelectItem key={mj} value={mj}>{mj} ({n})</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {/* 전공순 보기 — 같은 전공 학생이 붙어 보인다(전공 없는 학생은 맨 뒤) */}
        <button
          type="button"
          onClick={() => setSortByMajor(v => !v)}
          className={`mb-2 w-full rounded-md border px-2 py-1.5 text-xs transition-colors ${
            sortByMajor ? 'border-blue-300 bg-blue-50 text-blue-700 font-medium' : 'text-muted-foreground hover:bg-muted/50'
          }`}
        >
          {sortByMajor ? '✓ 희망전공순으로 보는 중' : '희망전공순으로 보기'}
        </button>
        {/* Active / Archive toggle */}
        <div className="mb-2 flex rounded-md border overflow-hidden text-xs">
          <button
            onClick={() => { setShowArchive(false); setSelectedId(null) }}
            className={`flex-1 py-1.5 transition-colors ${!showArchive ? 'bg-white text-gray-900 font-semibold ring-1 ring-inset ring-gray-900' : 'text-gray-600 font-medium hover:bg-gray-50'}`}
          >
            {t('student360.activeTab')} ({activeCount})
          </button>
          <button
            onClick={() => { setShowArchive(true); setSelectedId(null) }}
            className={`flex-1 py-1.5 border-l transition-colors ${showArchive ? 'bg-white text-gray-900 font-semibold ring-1 ring-inset ring-gray-900' : 'text-gray-600 font-medium hover:bg-gray-50'}`}
          >
            {t('student360.archiveTab')} ({archiveCount})
          </button>
        </div>
        {/* 분류 2×2 — 서비스 종류(세로) × 비용(가로).
            세 칸짜리 탭으로 만들면 '장학이면서 원서' 인 학생이 두 탭에 겹쳐 들어가
            숫자를 더해도 전체가 안 나온다. 칸을 더하면 줄이, 줄을 더하면 전체가 된다. */}
        {!showArchive && (
          <ServiceTypePanel
            kinds={scope === 'application' ? ['application'] : ['consulting']}
            breakdown={serviceBreakdown}
            filter={serviceFilter}
            onChange={setServiceFilter}
            noContractCount={appNoContractIds.size}
            noContractOnly={noContractOnly}
            onToggleNoContract={() => setNoContractOnly(v => !v)}
          />
        )}
        {/* 휴면 보기 — 활성·비활성 토글과 같은 바탕·글자색으로 통일. */}
        {!showArchive && pausedCount > 0 && (
          <div className="mb-2 flex gap-2 text-xs">
            {pausedCount > 0 && (
              <button
                onClick={() => setPausedOnly(v => !v)}
                className={`flex-1 py-1.5 rounded-md border transition-colors ${pausedOnly ? 'bg-white border-gray-900 text-gray-900 font-semibold' : 'text-gray-600 font-medium hover:bg-gray-50'}`}
              >
                💤 {t('student360.onLeaveOnly')} ({pausedCount}){pausedOnly ? ' ✕' : ''}
              </button>
            )}
          </div>
        )}
        <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[10px] text-muted-foreground">
          <span className="font-medium">KPI</span>
          {KPI_LEGEND.map(l => (
            <span key={l.label} className="flex items-center gap-1">
              <span className={`inline-block size-2 rounded-full ${l.color}`} />{l.label}
            </span>
          ))}
        </div>
        <div className="flex-1 overflow-y-auto space-y-1.5">
          {isLoading && <p className="text-sm text-muted-foreground px-1">{t('common.loading')}</p>}
          {!isLoading && filtered.length === 0 && (
            <p className="text-sm text-muted-foreground px-1">{t('student360.noStudents')}</p>
          )}
          {filtered.map(s => (
            <div
              key={s.id}
              role="button"
              tabIndex={0}
              onClick={() => setSelectedId(s.id)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedId(s.id) } }}
              className={`w-full text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                s.id === selectedId ? 'border-primary bg-primary/5' : 'hover:bg-muted/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-medium text-sm truncate">
                    {studentPickerLabel(s)}
                  </span>
                  {s.scholarship && (
                    <Badge variant="outline" className="text-[9px] h-4 px-1 shrink-0">{t('student360.scholarship')}</Badge>
                  )}
                  {/* 두 축이라 배지도 둘이 함께 붙는다 — 장학이면서 원서인 학생이 있다 */}
                  {isApplicationOnly(s) && (
                    <Badge variant="outline" className="text-[9px] h-4 px-1 shrink-0 bg-sky-50 text-sky-700 border-sky-200">📝 원서</Badge>
                  )}
                  {appNoContractIds.has(s.id) && (
                    <Badge
                      variant="outline"
                      className="text-[9px] h-4 px-1 shrink-0 bg-amber-100 text-amber-800 border-amber-300"
                      title="계약관리에 등록이 없습니다 — 이 학생의 원서서비스 금액이 매출·수금에 안 잡힙니다"
                    >
                      ⚠ 계약 없음
                    </Badge>
                  )}
                  {isOnPause(s, todayStr) && (
                    <Badge variant="outline" className="text-[9px] h-4 px-1 shrink-0 bg-amber-50 text-amber-700 border-amber-200">💤 {t('student360.onLeave')}</Badge>
                  )}
                  {statusFlags.missingReports.has(s.id) && (
                    <span title={missingReportTitle(statusFlags.missingReportDetails.get(s.id), t('student360.missingReportTooltip'))}>
                      <Hourglass className="size-3.5 text-red-500 shrink-0" />
                    </span>
                  )}
                  {statusFlags.pendingFollowups.has(s.id) && (
                    <span title={t('student360.pendingFollowupTooltip')}>
                      <AlertTriangle className="size-3.5 text-red-500 shrink-0" />
                    </span>
                  )}
                  {s.assignedConsultant && (
                    <span className="text-xs text-muted-foreground/70 truncate">
                      {consultantName(s.assignedConsultant)}
                    </span>
                  )}
                  {/* 관리지수는 정기 미팅 수가 기준이라 원서서비스 학생에게는 뜻이 없다.
                      회색 점이라도 늘 떠 있으면 '미달' 로 읽혀 진짜 경고까지 같이 무시된다. */}
                  {!isApplicationOnly(s) && (
                  <Popover>
                    <PopoverTrigger
                      onClick={(e) => e.stopPropagation()}
                      title="관리지수 원인 보기"
                      className="inline-flex items-center justify-center shrink-0 rounded-full p-0.5 -m-0.5 hover:bg-muted"
                    >
                      <span className={`inline-block size-2.5 rounded-full ${kpiDotColor(studentKpis[s.id]?.score)}`} />
                    </PopoverTrigger>
                    <PopoverContent
                      align="end" side="bottom" sideOffset={6}
                      onClick={(e) => e.stopPropagation()}
                      className="w-72 p-3 text-xs"
                    >
                      <div className="font-semibold mb-1.5">관리지수 상세 — 왜 이 점수?</div>
                      <div className="space-y-0.5 whitespace-pre-line leading-relaxed">
                        {kpiBreakdownText(studentKpis[s.id])}
                      </div>
                    </PopoverContent>
                  </Popover>
                  )}
                </div>
                {s.status && (
                  <Badge variant="outline" className={`text-[10px] shrink-0 ${isArchivedStatus(s.status) ? (normalizeStatus(s.status) === 'canceled' ? 'text-red-600 border-red-200' : 'text-gray-500 border-gray-300') : ''}`}>{statusLabel(s.status)}</Badge>
                )}
              </div>
              <div className="text-xs text-muted-foreground mt-1 truncate">
                {[s.school, s.grade].filter(Boolean).join(' · ') || '—'}
                {/* 전공순으로 볼 때 무엇으로 묶였는지가 보여야 한다 */}
                {s.majorDetail && (
                  <span className="ml-1.5 text-blue-600">· {canonicalMajor(s.majorDetail)}</span>
                )}
              </div>
              {/* 원서서비스 학생 카드는 '몇 개 썼고 몇 개 붙었나' 가 핵심이다.
                  컨설팅 학생의 미팅 진행도 자리에 같은 무게로 둔다. */}
              {isApplicationOnly(s) && (() => {
                const tal = tallyApplications(appsByStudent?.get(s.id) || [])
                return (
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px]">
                    <span className="text-sky-700">원서 {tal.filled}개</span>
                    {tal.admitted > 0 && <span className="font-semibold text-emerald-600">합격 {tal.admitted}</span>}
                    {tal.rejected > 0 && <span className="text-gray-400">불합격 {tal.rejected}</span>}
                    {tal.waitlisted > 0 && <span className="text-amber-600">대기 {tal.waitlisted}</span>}
                    {s.essayEditor && <span className="truncate text-muted-foreground">✏️ {s.essayEditor}</span>}
                  </div>
                )
              })()}
              {(() => {
                const { completed, noShow, target, currentYear, past } = meetingProgressFor(s)
                return (
                  <div className="mt-1.5">
                    <div className="flex items-center gap-1.5">
                      {/* 1년차뿐이면 기존 화면 그대로 — 연차 표기는 2년차부터 */}
                      {currentYear > 1 && (
                        <span className="text-[10px] font-medium text-muted-foreground shrink-0">{currentYear}년차</span>
                      )}
                      <MeetingProgressBar completed={completed} target={target} noShow={noShow} />
                      <span className="text-[10px] text-muted-foreground shrink-0 tabular-nums">{completed}/{target}</span>
                      {noShow > 0 && (
                        <span className="text-[10px] text-violet-700 font-medium shrink-0">노쇼 {noShow}</span>
                      )}
                    </div>
                    {past.length > 0 && (
                      <div className="mt-0.5 text-[10px] text-muted-foreground/80 truncate">
                        {past.map(y => `${y.year}년차 ${y.completed}회${y.noShow > 0 ? `(노쇼 ${y.noShow})` : ''}${y.extra > 0 ? ` (+${y.extra})` : ''}`).join(' · ')}
                      </div>
                    )}
                  </div>
                )
              })()}
            </div>
          ))}
        </div>
      </div>

      {/* ── Detail ── */}
      <div className="flex-1 overflow-y-auto">
        {!selected ? (
          <div className="h-full flex items-center justify-center text-muted-foreground text-sm">
            {t('student360.selectHint')}
          </div>
        ) : (
          isMentorOnly ? (
          // 멘토 계정: 개인정보·컨설팅 내용 비공개 — Mentor Support 섹션만 노출
          <div className="space-y-4">
            <CoachingSection studentId={selected.id} createdBy={user?.id} canEdit={false} restrictMentorId={mentorUser?.id} />
          </div>
          ) : (
          <div className="space-y-4">
            {/* 원서서비스는 계약서까지 안 쓰고 구두로 이어지는 일이 많다. 그러면 나갈 돈
                (에디터 지급)만 잡히고 들어올 돈이 안 잡힌다 — 등록이 빠진 건을 여기서 짚는다.
                장학생은 받을 돈이 없으니 제외한다. */}
            {isApplicationOnly(selected) && isPaidStudent(selected)
              && !isArchivedStatus(selected.status) && !linkedContract && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 flex items-start gap-2">
                <AlertTriangle className="size-4 mt-0.5 shrink-0" />
                <div className="space-y-1">
                  <div className="font-medium">계약관리에 등록되지 않았습니다</div>
                  <div className="text-[12px] leading-relaxed">
                    이 학생의 원서서비스 금액이 <b>매출·수금·미수금 어디에도 안 잡힙니다.</b>{' '}
                    계약서를 안 쓰셨다면 계약관리에서 <b>「🗣 구두 계약」</b> 으로 등록해 두시면 됩니다.
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 text-xs mt-1 bg-white"
                    onClick={() => navigate('/consulting/clients')}
                  >
                    계약관리로 가기 <ArrowRight className="size-3" />
                  </Button>
                </div>
              </div>
            )}
            <ProfileSection student={selected} linkedContract={linkedContract} onDeleted={() => setSelectedId(null)} createdBy={user?.id} canEdit={canEdit} />
            {/* 계약 전 콜드콜 기록을 이어 보고 계약 후 상담을 적는 자리.
                리드 연결은 service_students.lead_id 가 먼저, 없으면 연결된 계약의 lead_id 로 되돌아간다. */}
            <ConsultLogSection
              studentId={selected.id} studentName={studentPickerLabel(selected)}
              parentName={selected.parentName}
              leadId={selected.leadId || linkedContract?.leadId}
              userId={user?.id} userName={user?.name}
              isAdmin={user?.role === 'admin' || user?.role === 'c_level'} canEdit={canEdit}
            />
            <EssayServiceSection studentId={selected.id} applicationCount={linkedContract?.applicationCount ?? selected.applicationCount} defaultConsultant={consultantName(selected.assignedConsultant)} defaultEditor={selected.essayEditor} createdBy={user?.id} canEdit={canEdit} locked={!!selected.essayLocked} />
            <ECServicesSection studentId={selected.id} createdBy={user?.id} canEdit={canEdit} />
            <AcademicSupportSection studentId={selected.id} createdBy={user?.id} canEdit={canEdit} />
            <CoachingSection studentId={selected.id} createdBy={user?.id} canEdit={canEdit} />
            <PortalLinksSection studentId={selected.id} studentName={selected.name} createdBy={user?.id} canEdit={canEdit} />
            <IssueReportSection studentId={selected.id} studentName={selected.name} userId={user?.id} userName={user?.name} isAdmin={user?.role === 'admin' || user?.role === 'c_level'} canEdit={canEdit} />
            <MeetingsSection student={selected} createdBy={user?.id} authorName={user?.name} canEdit={canEdit} />
            <DiarySection studentId={selected.id} authorName={user?.name} createdBy={user?.id} canEdit={canEdit} />
            {/* 슈퍼바이징 도구 — 서비스팀 총괄만 본다 */}
            {canSuperviseService(user) && <ParentOutreachSection student={selected} canEdit={canEdit} />}
            <EditorMeetingsSection studentId={selected.id} createdBy={user?.id} defaultEditor={selected.essayEditor} canEdit={canEdit} />
            <ArchiveSection studentId={selected.id} createdBy={user?.id} canEdit={canEdit} />
          </div>
          )
        )}
      </div>
    </div>
  )
}

// ───────────────────── Meeting progress (미팅 진행률) ─────────────────────

interface MeetingYearGroup {
  year: number
  meetings: ServiceMeeting[]   // 해당 연차의 모든 미팅(상태 무관), 최신순
  completed: number            // 진행분 미팅 수 (정상 진행 + 노쇼)
  noShow: number               // 그중 노쇼
  target: number
  isCurrent: boolean
}

/** 계약 시작일 기준으로 미팅을 연차별로 묶고, 연차별 완료 수를 집계한다. */
function groupMeetingsByYear(
  student: ServiceStudent,
  meetings: ServiceMeeting[],
  todayISO: string,
): { years: MeetingYearGroup[]; currentYear: number; target: number } {
  const target = student.contractDetails?.annualMeetingTarget || DEFAULT_ANNUAL_MEETING_TARGET
  const start = student.startDate
  const currentYear = contractYearOf(start, todayISO)
  const map = new Map<number, ServiceMeeting[]>()
  for (const m of meetings) {
    const y = contractYearOf(start, m.meetingDate || m.createdAt)
    if (!map.has(y)) map.set(y, [])
    map.get(y)!.push(m)
  }
  if (!map.has(currentYear)) map.set(currentYear, [])
  const maxYear = Math.max(currentYear, ...map.keys())
  const years: MeetingYearGroup[] = []
  for (let y = 1; y <= maxYear; y++) {
    const ms = map.get(y) || []
    years.push({
      year: y,
      meetings: ms,
      completed: ms.filter(m => isCompletedMeetingStatus(m.status)).length,
      noShow: ms.filter(m => isNoShowStatus(m.status)).length,
      target,
      isCurrent: y === currentYear,
    })
  }
  return { years, currentYear, target }
}

/** 총 target칸의 초록색 가로 막대. 완료 1회당 한 칸씩 채워진다. */
function MeetingProgressBar({ completed, target, noShow = 0 }: { completed: number; target: number; noShow?: number }) {
  const filled = Math.min(completed, target)
  const over = Math.max(0, completed - target)
  // 노쇼는 진행분에 포함하되 빨간 알로 구분한다. 목표 칸이 모자라면(초과 진행)
  // 보이는 칸 안에서 표시할 수 있는 만큼만 빨갛게 칠한다.
  const noShowFilled = Math.min(noShow, filled)
  const doneFilled = filled - noShowFilled
  const label = noShow > 0 ? `${completed} / ${target} (노쇼 ${noShow})` : `${completed} / ${target}`
  return (
    <div className="flex items-center gap-0.5 w-full" role="img" aria-label={label} title={noShow > 0 ? `노쇼 ${noShow}회 포함` : undefined}>
      {/* 진행 알은 연한 보라(violet-400), 노쇼는 진한 보라(violet-700).
          KPI 점(초록·노랑·빨강·검정) 어느 것과도 겹치지 않게 빨강을 쓰지 않는다.
          +N 글자는 같은 톤이면 흐려서 한 단계 진한 violet-500 을 쓴다. */}
      {Array.from({ length: target }).map((_, i) => (
        <div
          key={i}
          className={`flex-1 h-2.5 rounded-sm transition-colors ${
            i < doneFilled ? 'bg-violet-400' : i < filled ? 'bg-violet-700' : 'bg-muted'
          }`}
        />
      ))}
      {over > 0 && <span className="text-[10px] text-violet-500 font-semibold ml-1 shrink-0">+{over}</span>}
    </div>
  )
}

// ────────────────────────── Profile ──────────────────────────
function ProfileSection({ student, linkedContract, onDeleted, createdBy, canEdit }: {
  student: ServiceStudent
  linkedContract?: Contract
  onDeleted: () => void
  createdBy?: string
  canEdit: boolean
}) {
  const t = useT()
  const update = useUpdateServiceStudent()
  const consultantName = useConsultantName()
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [pauseOpen, setPauseOpen] = useState(false)
  const [pReturn, setPReturn] = useState('')
  const [pReason, setPReason] = useState('')
  const applyPause = () => {
    update.mutate({ id: student.id, paused: true, pauseReason: pReason.trim() || undefined, pauseReturnDate: pReturn || undefined }, { onSuccess: () => setPauseOpen(false) })
  }
  const resume = () => {
    if (!confirm(t('student360.resumeConfirm'))) return
    update.mutate({ id: student.id, paused: false, pauseReason: '', pauseReturnDate: '' })
  }
  // 계약서에 적힌 내용 중 학생정보가 '비어 있는' 칸만 추려 둔다. 적힌 값은 건드리지 않는다.
  const fillable = useMemo(
    () => (linkedContract ? contractAutofillFields(student, linkedContract) : []),
    [student, linkedContract],
  )
  // 채울 수 없는 칸과 그 이유도 함께 — '왜 주소 하나뿐이지?' 를 화면에서 바로 알 수 있게.
  const fillSkipped = useMemo(
    () => (linkedContract ? contractAutofillSkipped(student, linkedContract) : []),
    [student, linkedContract],
  )
  // 이미 적혀 있지만 계약서와 값이 다른 칸. 빈 칸만 채우다 보니 계약서에 더 자세한
  // 값이 있어도 보이지 않았다 — 보여는 주되 기본은 선택하지 않는다.
  const fillDiffs = useMemo(
    () => (linkedContract ? contractAutofillDiffs(student, linkedContract) : []),
    [student, linkedContract],
  )
  // 계약서 PDF 읽기 — 계약관리에 적는 항목은 360 이 필요로 하는 것보다 적다.
  // 나머지(이메일·연락처·영문이름)를 계약서에서 읽어 보탠다. 계약 칸은 건드리지 않는다.
  const readPdf = useReadContractPdf()
  const pdfUrl = linkedContract?.contractPdfUrl
  const pdfRead = linkedContract?.pdfExtract
  // 계약서를 다른 파일로 바꿨으면 예전에 읽은 값은 그 파일의 것이 아니다.
  const pdfStale = !!pdfRead?.sourceUrl && !!pdfUrl && pdfRead.sourceUrl !== pdfUrl
  const [pdfError, setPdfError] = useState('')
  const pdfPickRef = useRef<HTMLInputElement>(null)

  const [fillOpen, setFillOpen] = useState(false)
  const [picked, setPicked] = useState<Set<AutofillKey>>(new Set())
  const openFill = () => {
    setPicked(new Set(fillable.map(f => f.key)))   // 빈 칸만 기본 선택, 덮어쓰기는 직접 고른다
    setFillOpen(true)
  }
  const applyFill = () => {
    const payload = autofillPayload([...fillable, ...fillDiffs], picked)
    if (Object.keys(payload).length === 0) { setFillOpen(false); return }
    update.mutate({ id: student.id, ...payload }, { onSuccess: () => setFillOpen(false) })
  }

  // 복귀 예정일이 되면 휴면에서 자동으로 벗어난다(저장된 플래그는 그대로 두고 판정만 날짜로 한다).
  const today = todayKST()
  const onPause = isOnPause(student, today)
  const autoReleased = isPauseEnded(student, today)

  return (
    <Card className={onPause ? 'border-amber-300' : ''}>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2 flex-wrap">
          <UserIcon className="size-5 text-primary" />
          {student.name}
          {student.koreanName && <span className="text-muted-foreground font-normal">· {student.koreanName}</span>}
          {student.status && <Badge variant="outline" className={isArchivedStatus(student.status) ? (normalizeStatus(student.status) === 'canceled' ? 'text-red-600 border-red-200' : 'text-gray-500 border-gray-300') : ''}>{statusLabelFor(t, student.status)}</Badge>}
          {student.scholarship && (
            <Badge variant="outline">
              {t('student360.scholarship')}
            </Badge>
          )}
          {onPause && (
            <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-300">
              💤 {t('student360.onLeave')}{student.pauseReturnDate ? ` · ${t('student360.returnExpected')} ${student.pauseReturnDate}` : ''}
            </Badge>
          )}
        </CardTitle>
        {canEdit && (
          <div className="flex gap-2">
            {onPause ? (
              <Button variant="outline" size="sm" className="text-emerald-700 border-emerald-200 hover:bg-emerald-50" disabled={update.isPending} onClick={resume}>
                <Power className="size-4 mr-1" />{t('student360.resume')}
              </Button>
            ) : (
              <Button variant="outline" size="sm" className="text-amber-700 border-amber-200 hover:bg-amber-50"
                onClick={() => { setPReturn(''); setPReason(''); setPauseOpen(true) }}>
                💤 {t('student360.setOnLeave')}
              </Button>
            )}
            {/* 채울 것이 없어도 열 수 있어야 한다 — 계약서를 읽는 길이 이 창 안에 있다 */}
            {!!linkedContract && (
              <Button variant="outline" size="sm" className="text-blue-700 border-blue-200 hover:bg-blue-50" onClick={openFill}>
                📄 계약서에서 채우기 ({fillable.length}{fillDiffs.length > 0 ? ` · 다름 ${fillDiffs.length}` : ''})
              </Button>
            )}
            <StudentDialog
              student={student}
              createdBy={createdBy}
              canEdit={canEdit}
              trigger={<Button variant="outline" size="sm"><Pencil className="size-4 mr-1" />{t('common.edit')}</Button>}
            />
            <Button
              variant="outline" size="sm"
              onClick={() => { if (canEdit) setDeleteOpen(true) }}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        )}
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
        <Field icon={<Mail className="size-4" />} label={t('student360.email')} value={student.email} />
        <Field icon={<Mail className="size-4" />} label={t('student360.parentEmail')} value={student.parentEmail} />
        <Field icon={<Phone className="size-4" />} label={t('student360.contact')} value={student.contact} />
        <Field icon={<UserIcon className="size-4" />} label={t('student360.parentName')} value={student.parentName} />
        <Field icon={<Phone className="size-4" />} label={t('student360.parentPhone')} value={student.parentPhone} />
        <Field label="받는 서비스" value={`${isApplicationOnly(student) ? '📝 ' : ''}${SERVICE_KIND_LABEL[serviceKindOf(student)]}${student.scholarship ? ' · 장학' : ''}`} />
        <Field label={t('student360.nationality')} value={student.nationality} />
        <Field label={t('student360.region')} value={regionFieldText(student)} />
        <Field label={t('student360.grade')} value={student.grade} />
        <Field icon={<GraduationCap className="size-4" />} label={t('student360.school')} value={student.school} />
        <ConsultantField student={student} canEdit={canEdit} />
        <EssayEditorField student={student} canEdit={canEdit} />
        <Field label={t('student360.contractType')} value={contractTypeText(student, linkedContract?.contractType, t('student360.scholarshipLabel'))} />
        <Field label={t('contracts.applicationCount')} value={(linkedContract?.applicationCount ?? student.applicationCount) != null ? `${linkedContract?.applicationCount ?? student.applicationCount}개` : undefined} />
        <Field label={t('student360.majorTrack')} value={[student.majorTrack ? MAJOR_TRACK_LABEL[student.majorTrack] : '', student.majorDetail].filter(Boolean).join(' · ') || undefined} />
        <Field label={t('student360.majors')} value={student.majors} />
        <Field label={t('student360.status')} value={statusLabelFor(t, student.status)} />
        <Field label={t('student360.acceptedUni')} value={student.acceptedUni} />
        <Field label={t('student360.commPlatform')} value={student.communicationPlatform} />
        <Field label={t('student360.preferredLanguage')} value={student.preferredLanguage} />
        <Field label="생일 (Birthday)" value={student.birthDate} />
        <div className="col-span-2 grid grid-cols-2 gap-x-6 gap-y-3">
          <Field label={t('student360.startDate')} value={student.startDate} />
          <Field label={t('student360.endDate')} value={student.endDate} />
        </div>
        <Field label={t('student360.address')} value={student.address} />
        <Field icon={<CalendarDays className="size-4" />} label={t('student360.regularMeetingSchedule')} value={formatRegularSchedule(student.regularMeetingSchedule)} />
        {student.notes && (
          <div className="col-span-2">
            <p className="text-xs text-muted-foreground mb-1">{t('student360.notes')}</p>
            <p className="whitespace-pre-wrap">{student.notes}</p>
          </div>
        )}
        {onPause && (
          <div className="col-span-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            💤 {t('student360.onLeaveBanner')}
            {student.pauseReturnDate && <> · {t('student360.returnExpected')} <b>{student.pauseReturnDate}</b></>}
            {student.pauseReason && <div className="text-xs text-amber-700 mt-0.5 whitespace-pre-wrap">{t('student360.reasonOptional')}: {student.pauseReason}</div>}
          </div>
        )}
        {autoReleased && (
          <div className="col-span-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            ✅ {t('student360.onLeaveReleased')}
            {student.pauseReturnDate && <> · {t('student360.returnedOn')} <b>{student.pauseReturnDate}</b></>}
          </div>
        )}
      </CardContent>

      {/* 삭제: 완전 삭제 / 리드관리 보관 선택 */}
      <DeleteStudentDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        student={student}
        consultantName={student.assignedConsultant ? consultantName(student.assignedConsultant) : undefined}
        onDeleted={onDeleted}
      />

      {/* 계약서 → 학생정보 빈칸 채우기. 무엇이 채워질지 보여 주고 고른 것만 저장한다. */}
      <Dialog open={fillOpen} onOpenChange={setFillOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>계약서에서 학생정보 채우기</DialogTitle></DialogHeader>
          <p className="text-xs text-muted-foreground">
            계약관리에 적힌 내용 중 <b>지금 비어 있는 칸</b>만 채웁니다. 이미 적혀 있는 값은 덮어쓰지 않습니다.
            {linkedContract?.contractDate && <> · 계약일 {linkedContract.contractDate}</>}
          </p>

          {/* 계약관리에 적지 않는 항목(이메일·연락처 등)은 계약서에서 읽어 보탠다 */}
          <div className="rounded-md border bg-muted/20 p-2.5 text-xs space-y-1.5">
            {readPdf.isPending ? (
              <p className="flex items-center gap-1.5 text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" />
                계약서를 읽는 중입니다. 30초쯤 걸립니다.
              </p>
            ) : (<>
              <p className="text-muted-foreground">
                {pdfRead && !pdfStale
                  ? <>계약서를 읽어 둔 상태입니다{pdfRead.extractedAt && <> · {pdfRead.extractedAt.slice(0, 10)}</>}
                      {' '}· 아래 <span className="rounded bg-violet-100 px-1 text-violet-700">계약서</span> 표시가 그 값입니다.</>
                  : pdfStale
                    ? '계약서 파일이 바뀌었습니다. 다시 읽으면 새 파일에서 찾습니다.'
                    : '계약관리에 적지 않는 이메일·연락처·영문이름을 계약서에서 찾아 보탤 수 있습니다.'}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {pdfUrl && (
                  <Button
                    size="sm" variant="outline" className="h-8"
                    onClick={async () => {
                      setPdfError('')
                      try { await readPdf.mutateAsync({ contract: linkedContract! }) }
                      catch (e) { setPdfError(e instanceof Error ? e.message : '계약서를 읽지 못했습니다.') }
                    }}
                  >
                    <Sparkles className="size-3.5 mr-1" />
                    {pdfRead && !pdfStale ? '붙어 있는 계약서 다시 읽기' : '붙어 있는 계약서에서 찾기'}
                  </Button>
                )}
                <input
                  ref={pdfPickRef}
                  type="file"
                  accept="application/pdf"
                  className="hidden"
                  onChange={async e => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    if (!f || !linkedContract) return
                    setPdfError('')
                    try { await readPdf.mutateAsync({ contract: linkedContract, file: f }) }
                    catch (err) { setPdfError(err instanceof Error ? err.message : '계약서를 읽지 못했습니다.') }
                  }}
                />
                <Button size="sm" variant="outline" className="h-8" onClick={() => pdfPickRef.current?.click()}>
                  <Upload className="size-3.5 mr-1" />계약서 PDF 골라서 읽기
                </Button>
              </div>
              {!pdfUrl && (
                <p className="text-muted-foreground">
                  이 계약에는 붙어 있는 계약서 파일이 없습니다. 골라서 읽으면 계약에도 함께 붙여 둡니다.
                </p>
              )}
            </>)}
            {pdfError && <p className="text-destructive">{pdfError}</p>}
          </div>

          {fillable.length === 0 && (
            <p className="text-sm text-muted-foreground">채울 빈 칸이 없습니다.</p>
          )}
          <div className={fillable.length ? 'divide-y rounded-md border' : 'hidden'}>
            {fillable.map(f => (
              <label key={f.key} className="flex items-start gap-2 px-3 py-2 text-sm cursor-pointer hover:bg-muted/30">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={picked.has(f.key)}
                  onChange={e => setPicked(prev => {
                    const next = new Set(prev)
                    if (e.target.checked) next.add(f.key); else next.delete(f.key)
                    return next
                  })}
                />
                <span className="min-w-0">
                  <span className="text-xs text-muted-foreground">
                    {f.label}
                    {f.source === 'pdf' && (
                      <span className="ml-1 rounded bg-violet-100 px-1 text-[10px] text-violet-700">계약서</span>
                    )}
                  </span>
                  <span className="block break-words">{f.text}</span>
                </span>
              </label>
            ))}
          </div>
          {fillDiffs.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs text-muted-foreground">
                <b>계약서와 값이 다른 칸</b> — 지금 적힌 값을 계약서 값으로 바꿉니다.
                기본은 선택하지 않았습니다. 바꿀 것만 체크하세요.
              </p>
              <div className="divide-y rounded-md border border-amber-200 bg-amber-50/40">
                {fillDiffs.map(f => (
                  <label key={f.key} className="flex items-start gap-2 px-3 py-2 text-sm cursor-pointer hover:bg-amber-50">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={picked.has(f.key)}
                      onChange={e => setPicked(prev => {
                        const next = new Set(prev)
                        if (e.target.checked) next.add(f.key); else next.delete(f.key)
                        return next
                      })}
                    />
                    <span className="min-w-0">
                      <span className="text-xs text-muted-foreground">{f.label}</span>
                      <span className="block break-words text-muted-foreground line-through">{f.current}</span>
                      <span className="block break-words">{f.text}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}
          {fillSkipped.length > 0 && (
            <div className="space-y-1 text-[11px] text-muted-foreground">
              {fillSkipped.some(x => x.reason === 'filled') && fillDiffs.length === 0 && (
                <p>
                  <b>이미 입력되어 있어 건너뜀:</b>{' '}
                  {fillSkipped.filter(x => x.reason === 'filled').map(x => x.label).join(', ')}
                </p>
              )}
              {fillSkipped.some(x => x.reason === 'missing') && (
                <p>
                  <b>계약서에 값이 없음:</b>{' '}
                  {fillSkipped.filter(x => x.reason === 'missing').map(x => x.label).join(', ')}
                  {' '}— 계약관리에서 그 칸을 채우면 여기서도 채울 수 있습니다.
                </p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setFillOpen(false)}>{t('common.cancel')}</Button>
            <Button onClick={applyFill} disabled={update.isPending || picked.size === 0}>
              {picked.size}개 적용
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 휴면(On Leave) 처리 다이얼로그 */}
      <Dialog open={pauseOpen} onOpenChange={setPauseOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>{t('student360.setOnLeave')}</DialogTitle></DialogHeader>
          <p className="text-xs text-muted-foreground">{t('student360.onLeaveDesc')}</p>
          <p className="text-xs text-emerald-700">{t('student360.onLeaveAutoDesc')}</p>
          <div className="space-y-3">
            <div>
              <Label className="text-xs">{t('student360.returnDateOptional')}</Label>
              <Input type="date" value={pReturn} onChange={e => setPReturn(e.target.value)} className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">{t('student360.reasonOptional')}</Label>
              <Input value={pReason} onChange={e => setPReason(e.target.value)} placeholder={t('student360.onLeaveReasonPh')} className="mt-1" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPauseOpen(false)}>{t('common.cancel')}</Button>
            <Button className="bg-amber-600 hover:bg-amber-700" disabled={update.isPending} onClick={applyPause}>{t('student360.setOnLeave')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}

function Field({ icon, label, value }: { icon?: ReactNode; label: string; value?: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground mb-0.5 flex items-center gap-1">{icon}{label}</p>
      <p>{value || '—'}</p>
    </div>
  )
}

// 담당 컨설턴트 + 변경 이력. 현재 담당자는 assignedConsultant(그대로), 변경은 이력에 from→to·날짜로 기록.
function ConsultantField({ student, canEdit }: { student: ServiceStudent; canEdit: boolean }) {
  const t = useT()
  const consultantName = useConsultantName()
  const consultantPool = useConsultantPool()
  const update = useUpdateServiceStudent()
  const today = new Date().toISOString().slice(0, 10)
  const [adding, setAdding] = useState(false)
  const [newC, setNewC] = useState('')
  const [date, setDate] = useState(today)
  // 넘겨준 사람(from). 지난 날짜로 소급해 적을 때는 '지금 담당자'가 아니라 '그때
  // 맡고 있던 사람'이어야 한다 — 그대로 두면 'Isabela → Isabela' 같은 줄이 생긴다.
  const [fromC, setFromC] = useState('')
  const history = student.consultantHistory || []

  /** 그 날짜에 맡고 있던 사람 — [+ 변경] 의 '이전 담당' 기본값. */
  const whoAt = (d: string) => consultantAtDate(student, d) || student.assignedConsultant || ''

  const openAdd = () => {
    setFromC(whoAt(today))
    setDate(today)
    setNewC('')
    setAdding(true)
  }
  // 날짜를 바꾸면 그때 맡고 있던 사람으로 '이전 담당'을 다시 맞춘다(직접 고칠 수도 있다)
  const pickDate = (d: string) => { setDate(d); setFromC(whoAt(d)) }

  const sameBoth = !!newC && newC === fromC

  const saveChange = () => {
    if (!canEdit || !newC || sameBoth) return
    const entry = { from: fromC || undefined, to: newC, date: date || today }
    const next = [...history, entry].sort((a, b) => (a.date || '').localeCompare(b.date || ''))
    // 현재 담당자는 '가장 나중 변경'의 결과다 — 소급해 끼워 넣으면 바뀌지 않는다
    const latest = next[next.length - 1]
    update.mutate({ id: student.id, assignedConsultant: latest.to, consultantHistory: next })
    setAdding(false); setNewC(''); setFromC(''); setDate(today)
  }
  // 이력 삭제(정정용): 가장 최근 변경을 지우면 현재 담당자를 그 전 값으로 되돌린다.
  const removeEntry = (i: number) => {
    const entry = history[i]
    const next = history.filter((_, idx) => idx !== i)
    const data: { id: string; consultantHistory: typeof next; assignedConsultant?: string } = { id: student.id, consultantHistory: next }
    if (i === history.length - 1) data.assignedConsultant = entry.from || undefined
    update.mutate(data)
  }

  return (
    <div>
      <p className="text-xs text-muted-foreground mb-0.5">{t('student360.consultant')}</p>
      <div className="flex items-center gap-2 flex-wrap">
        <span>{consultantName(student.assignedConsultant) || '—'}</span>
        {canEdit && !adding && (
          <Button size="sm" variant="ghost" className="h-6 px-1.5 text-xs gap-0.5" onClick={openAdd}>
            <Plus className="size-3" />{t('student360.consultantChange')}
          </Button>
        )}
      </div>

      {history.length > 0 && (
        <div className="mt-1 space-y-0.5">
          {history.map((h, i) => (
            <div key={i} className="flex items-center gap-1 text-[11px] text-muted-foreground">
              <span className="tabular-nums">{h.date}</span>
              <span>·</span>
              <span>{consultantName(h.from) || '—'} → {consultantName(h.to)}</span>
              {canEdit && (
                <button className="ml-0.5 text-red-400 hover:text-red-600" title={t('common.delete')} onClick={() => removeEntry(i)}>×</button>
              )}
            </div>
          ))}
        </div>
      )}

      {adding && (
        <div className="mt-1.5 space-y-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <input type="date" value={date} onChange={e => pickDate(e.target.value)} className="h-7 rounded border px-1 text-xs bg-background" title="넘긴 날짜 — 이 날부터 새 담당자 몫입니다" />
            {/* 넘겨준 사람도 고른다. 지난 날짜로 소급해 적을 때 '지금 담당자'를
                그대로 쓰면 '남연서 → Isabela' 로 적어야 할 것이 'Isabela → Isabela'
                가 된다. 날짜를 고르면 그때 맡고 있던 사람으로 먼저 채워 둔다. */}
            <select value={fromC} onChange={e => setFromC(e.target.value)} className="h-7 rounded border px-1 text-xs bg-background" title="넘겨준 사람">
              <option value="">—</option>
              {consultantPool.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <span className="text-xs text-muted-foreground">→</span>
            <select value={newC} onChange={e => setNewC(e.target.value)} className="h-7 rounded border px-1 text-xs bg-background" title="넘겨받은 사람">
              <option value="">{t('common.select')}</option>
              {consultantPool.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <Button size="sm" className="h-7 text-xs" onClick={saveChange} disabled={!newC || sameBoth}>{t('common.save')}</Button>
            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setAdding(false); setNewC(''); setFromC('') }}>{t('common.cancel')}</Button>
          </div>
          {sameBoth && (
            <p className="text-[11px] text-amber-700">넘겨준 사람과 넘겨받은 사람이 같습니다 — 바뀐 게 없는 줄은 적지 않습니다.</p>
          )}
        </div>
      )}
    </div>
  )
}


/**
 * 에세이 에디터 — 담당 컨설턴트와 같은 방식으로 교체 이력을 남긴다.
 *
 * 종전에는 읽기 전용 칸이라, 에디터가 바뀌면 학생 정보 수정 창을 열어 덮어썼다.
 * 그러면 누가 언제까지 맡았는지가 사라진다. 원서·에세이 서비스비는 그 사람에게
 * 매월 나가는 돈이라, 교체 시점이 남아야 어느 달까지 누구 몫인지 가릴 수 있다.
 */
function EssayEditorField({ student, canEdit }: { student: ServiceStudent; canEdit: boolean }) {
  const t = useT()
  const update = useUpdateServiceStudent()
  const today = new Date().toISOString().slice(0, 10)
  const [adding, setAdding] = useState(false)
  const [newE, setNewE] = useState('')
  const [date, setDate] = useState(today)
  const history = student.essayEditorHistory || []

  // 에디터 선택지 = 에세이 에디터 프리셋 + 컨설턴트 풀 (이름 표기를 하나로)
  const options = useEssayEditorOptions()

  const saveChange = () => {
    if (!canEdit || !newE) return
    const entry = { from: student.essayEditor || undefined, to: newE, date: date || today }
    update.mutate({ id: student.id, essayEditor: newE, essayEditorHistory: [...history, entry] })
    setAdding(false); setNewE(''); setDate(today)
  }
  // 이력 삭제(정정용): 가장 최근 교체를 지우면 현재 에디터를 그 전 값으로 되돌린다.
  const removeEntry = (i: number) => {
    const entry = history[i]
    const next = history.filter((_, idx) => idx !== i)
    const data: { id: string; essayEditorHistory: typeof next; essayEditor?: string } = { id: student.id, essayEditorHistory: next }
    if (i === history.length - 1) data.essayEditor = entry.from || undefined
    update.mutate(data)
  }

  return (
    <div>
      <p className="text-xs text-muted-foreground mb-0.5">{t('student360.essayEditor')}</p>
      <div className="flex items-center gap-2 flex-wrap">
        <span>{student.essayEditor || '—'}</span>
        {canEdit && !adding && (
          <Button size="sm" variant="ghost" className="h-6 px-1.5 text-xs gap-0.5" onClick={() => setAdding(true)}>
            <Plus className="size-3" />교체
          </Button>
        )}
      </div>

      {history.length > 0 && (
        <div className="mt-1 space-y-0.5">
          {history.map((h, i) => (
            <div key={i} className="flex items-center gap-1 text-[11px] text-muted-foreground">
              <span className="tabular-nums">{h.date}</span>
              <span>·</span>
              <span>{h.from || '—'} → {h.to}</span>
              {canEdit && (
                <button className="ml-0.5 text-red-400 hover:text-red-600" title={t('common.delete')} onClick={() => removeEntry(i)}>×</button>
              )}
            </div>
          ))}
        </div>
      )}

      {adding && (
        <>
          <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
            <select value={newE} onChange={e => setNewE(e.target.value)} className="h-7 rounded border px-1 text-xs bg-background">
              <option value="">{t('common.select')}</option>
              {options.map(n => <option key={n} value={n}>{n}</option>)}
            </select>
            <input type="date" value={date} onChange={e => setDate(e.target.value)} className="h-7 rounded border px-1 text-xs bg-background" />
            <Button size="sm" className="h-7 text-xs" onClick={saveChange} disabled={!newE}>{t('common.save')}</Button>
            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setAdding(false); setNewE('') }}>{t('common.cancel')}</Button>
          </div>
          {/* 교체해도 서비스비는 원래 플랜대로 계속 나간다 — 끊으려면 플랜에서 종료월을 적어야 한다 */}
          <p className="mt-1 text-[11px] text-amber-700">
            교체만으로는 <b>원서·에세이 서비스비가 끊기지 않습니다.</b> 전 담당자에게 더 지급하지 않으려면
            아래 <b>원서·에세이 서비스</b>에서 그 플랜의 <b>지급 종료월</b>을 적어 주세요.
          </p>
        </>
      )}
    </div>
  )
}

// ────────────────────────── EC Services ──────────────────────────
function ECServicesSection({ studentId, createdBy, canEdit }: { studentId: string; createdBy?: string; canEdit: boolean }) {
  const { data: activities = [] } = useECActivities(studentId)
  const del = useDeleteECActivity()
  const t = useT()
  const [expanded, setExpanded] = useState(false)

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between cursor-pointer select-none" onClick={() => setExpanded(v => !v)}>
        <CardTitle className="flex items-center gap-2 text-base">
          <Star className="size-5 text-primary" />
          {t('student360.ecService')}
          <span className="text-muted-foreground font-normal">({activities.length})</span>
        </CardTitle>
        <div className="flex items-center gap-2">
          {canEdit && (
            <span onClick={e => e.stopPropagation()}>
              <ECActivityDialog
                studentId={studentId}
                createdBy={createdBy}
                canEdit={canEdit}
                trigger={<Button size="sm" variant="outline"><Plus className="size-4 mr-1" />{t('common.add')}</Button>}
              />
            </span>
          )}
          {expanded ? <ChevronUp className="size-4 text-muted-foreground" /> : <ChevronDown className="size-4 text-muted-foreground" />}
        </div>
      </CardHeader>
      {expanded && (
      <CardContent className="space-y-3">
        {activities.length === 0 && (
          <p className="text-sm text-muted-foreground">{t('student360.noEcServices')}</p>
        )}
        {activities.map(a => (
          <div key={a.id} className="rounded-lg border p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-medium text-sm">{a.partner || '—'}</span>
                {a.serviceMonth && <Badge variant="outline" className="text-[10px] h-4 bg-purple-50 text-purple-700 border-purple-200">{a.serviceMonth}</Badge>}
                {a.refundStatus && (
                  <Badge variant="outline" className={a.refundStatus === 'completed' ? 'bg-rose-100 text-rose-700 border-rose-200' : 'bg-orange-100 text-orange-700 border-orange-200'}>
                    {a.refundStatus === 'completed' ? '환불완료' : '환불신청중'}{a.refundDate ? ` · ${a.refundStatus === 'completed' ? '완료' : '신청'} ${a.refundDate}` : ''}
                  </Badge>
                )}
              </div>
              {canEdit && (
                <div className="flex gap-1">
                  <ECActivityDialog
                    studentId={studentId}
                    activity={a}
                    createdBy={createdBy}
                    canEdit={canEdit}
                    trigger={<Button size="sm" variant="ghost"><Pencil className="size-3.5" /></Button>}
                  />
                  <Button
                    size="sm" variant="ghost"
                    onClick={() => { if (!canEdit) return; if (confirm(t('student360.confirmDeleteGeneric'))) del.mutate({ id: a.id, studentId }) }}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              )}
            </div>
            <div className="grid grid-cols-3 gap-x-4 gap-y-1 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Period</p>
                <p className="text-xs">{[a.periodStart, a.periodEnd].filter(Boolean).join(' ~ ') || '—'}</p>
              </div>
              <div className="col-span-2">
                <p className="text-xs text-muted-foreground">특이사항</p>
                <p className="whitespace-pre-wrap">{a.program || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">금액</p>
                <p className="text-sm font-medium">{a.billedAmount != null ? formatCurrency(a.billedAmount, a.currency === 'USD' ? 'USD' : 'KRW') : '—'}</p>
              </div>
            </div>
            {(a.salesContributor1 || a.salesContributor2) && (
              <div className="text-sm">
                <p className="text-xs text-muted-foreground">Sales Contributor</p>
                <p>{[a.salesContributor1, a.salesContributor2].filter(Boolean).join(' / ')}</p>
              </div>
            )}
            {a.refundStatus && (a.refundReason || a.refundAmount != null) && (
              <div className={`rounded-md border px-2.5 py-1.5 text-xs ${a.refundStatus === 'completed' ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-orange-200 bg-orange-50 text-orange-700'}`}>
                <span className="font-medium">{a.refundStatus === 'completed' ? '환불완료' : '환불신청중'}</span>
                {a.refundAmount != null && <> · {formatCurrency(a.refundAmount, a.currency === 'USD' ? 'USD' : 'KRW')}</>}
                {a.refundReason && <div className="mt-0.5 whitespace-pre-wrap">사유: {a.refundReason}</div>}
              </div>
            )}
          </div>
        ))}
      </CardContent>
      )}
    </Card>
  )
}

// ── 환불신청 알림 (재무담당자에게) ──
function financeRecipientIds(profiles: { id: string; email?: string; role?: string; isAccount?: boolean }[]): string[] {
  // 환불 등 재무 알림 수신자 = 재무(account) 권한자
  const ids = profiles
    .filter(p => canAccessAccount(p))
    .map(p => p.id)
  return [...new Set(ids)]
}
function notifyRefundRequested(
  profiles: { id: string; email?: string; role?: string }[],
  opts: { label: string; source: 'ec' | 'academic'; feeId: string; studentId: string; excludeId?: string },
) {
  const ids = financeRecipientIds(profiles).filter(id => id !== opts.excludeId)
  if (!ids.length) return
  createNotificationsForUsers(ids, {
    type: 'refund_requested',
    title: '환불 신청',
    message: `${opts.source === 'ec' ? '외부서비스(EC)' : '학습지원'} 환불이 신청되었습니다 · ${opts.label}. 서비스입금관리에서 금액 확인 후 처리해주세요.`,
    link: '/service/external-fees',
    metadata: { source: opts.source, feeId: opts.feeId, studentId: opts.studentId },
  }).catch(() => {})
}

function ECActivityDialog({ studentId, activity, trigger, createdBy, canEdit }: {
  studentId: string
  activity?: ECActivity
  trigger: ReactNode
  createdBy?: string
  canEdit: boolean
}) {
  const [open, setOpen] = useState(false)
  const create = useCreateECActivity()
  const update = useUpdateECActivity()
  const { data: profiles = [] } = useProfiles()
  const t = useT()

  const buildForm = () => ({
    partner: activity?.partner || '',
    serviceMonth: activity?.serviceMonth || '',
    periodStart: activity?.periodStart || '',
    periodEnd: activity?.periodEnd || '',
    program: activity?.program || '',
    billed: activity?.billedAmount != null ? String(activity.billedAmount) : '',
    currency: (activity?.currency === 'USD' ? 'USD' : 'KRW') as 'KRW' | 'USD',
    sc1Select: ecSalesSelectVal(activity?.salesContributor1),
    sc1Custom: ecSalesCustomVal(activity?.salesContributor1),
    sc2Select: ecSalesSelectVal(activity?.salesContributor2),
    sc2Custom: ecSalesCustomVal(activity?.salesContributor2),
    refund: activity?.refundStatus === 'requested' ? 'requested' : 'none',
    refundReason: activity?.refundReason || '',
  })
  const [form, setForm] = useState(buildForm)
  useEffect(() => { if (open) setForm(buildForm()) }, [open])
  const set = (k: keyof typeof form, v: string | null) => setForm(f => ({ ...f, [k]: v ?? '' }))

  // 환불완료는 재무담당자(서비스입금관리)만 처리 — 여기선 읽기전용 표시
  const isRefundCompleted = activity?.refundStatus === 'completed'

  const submit = () => {
    if (!canEdit) return
    // 환불: 완료 상태면 손대지 않음(재무 담당 영역), 아니면 신청/해제만
    const refundPatch = isRefundCompleted
      ? {}
      : form.refund === 'requested'
        ? { refundStatus: 'requested' as const, refundDate: activity?.refundDate || todayKST(), refundReason: form.refundReason || null }
        : { refundStatus: null, refundAmount: null, refundDate: null, refundReason: null }
    // 빈 칸은 null 로 보낸다. undefined 로 보내면 수정 때 '안 건드림' 이 돼
    // 지운 값이 되살아난다 — 기여자 2 를 비워도 예전 이름이 남던 건이 이것이다.
    const payload = {
      studentId,
      partner: form.partner || null,
      serviceMonth: form.serviceMonth || null,
      periodStart: form.periodStart || null,
      periodEnd: form.periodEnd || null,
      program: form.program || null,
      billedAmount: form.billed ? Number(form.billed) : null,
      currency: form.currency,
      salesContributor1: ecSalesFinal(form.sc1Select, form.sc1Custom),
      salesContributor2: ecSalesFinal(form.sc2Select, form.sc2Custom),
      createdBy,
    }
    const newlyRequested = !!activity && refundPatch.refundStatus === 'requested' && activity.refundStatus !== 'requested'
    if (activity) {
      update.mutate({ id: activity.id, ...payload, ...refundPatch }, {
        onSuccess: () => {
          setOpen(false)
          if (newlyRequested) notifyRefundRequested(profiles, { label: form.partner || 'EC', source: 'ec', feeId: activity.id, studentId, excludeId: createdBy })
        },
        onError: reportSaveError,
      })
    } else {
      create.mutate(payload, { onSuccess: () => setOpen(false), onError: reportSaveError })
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <span onClick={() => setOpen(true)}>{trigger}</span>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{activity ? t('student360.ecServiceEdit') : t('student360.ecServiceAdd')}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
          {/* Partner */}
          <div>
            <Label className="text-xs">Partner</Label>
            <Select value={form.partner || null} onValueChange={v => set('partner', v)}>
              <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent>
                {[...EC_PARTNERS].sort((a, b) => a.localeCompare(b, 'ko')).map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {/* 교육 월 (교육비 처리 월) */}
          <div>
            <Label className="text-xs">교육 월 <span className="text-muted-foreground font-normal">(서비스입금관리에서 몇월 교육비인지 표시)</span></Label>
            <Select value={form.serviceMonth || null} onValueChange={v => set('serviceMonth', v)}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="선택" /></SelectTrigger>
              <SelectContent>
                {SERVICE_MONTH_OPTIONS.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {/* Period */}
          <div>
            <Label className="text-xs">Period</Label>
            <div className="grid grid-cols-2 gap-2 mt-1">
              <div>
                <Label className="text-[10px] text-muted-foreground">Start</Label>
                <Input type="date" value={form.periodStart} onChange={e => set('periodStart', e.target.value)} />
              </div>
              <div>
                <Label className="text-[10px] text-muted-foreground">End</Label>
                <Input type="date" value={form.periodEnd} onChange={e => set('periodEnd', e.target.value)} />
              </div>
            </div>
          </div>
          {/* 특이사항 */}
          <div>
            <Label className="text-xs">특이사항</Label>
            <Textarea
              className="mt-1"
              placeholder={t('student360.programPlaceholder')}
              value={form.program}
              onChange={e => set('program', e.target.value)}
              rows={3}
            />
          </div>
          {/* 금액 (세일즈 금액) — 달러로 받는 파트너사가 있어 통화를 함께 고른다.
              통화를 안 고르고 저장하면 $500 이 ₩500 으로 잡혀 수금이 안 맞는다. */}
          <div>
            <Label className="text-xs">
              금액 <span className="text-muted-foreground font-normal">({form.currency === 'USD' ? '달러' : '원'})</span>
            </Label>
            <div className="mt-1 flex gap-2">
              <div className="flex shrink-0 overflow-hidden rounded-md border">
                {(['KRW', 'USD'] as const).map(c => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setForm(f => ({ ...f, currency: c }))}
                    className={`px-2.5 text-sm transition-colors ${
                      form.currency === c
                        ? 'bg-white font-semibold text-gray-900 ring-1 ring-inset ring-gray-900'
                        : 'text-gray-500 hover:bg-gray-50'
                    }`}
                  >
                    {c === 'KRW' ? '₩' : '$'}
                  </button>
                ))}
              </div>
              <Input
                type="number"
                min={0}
                placeholder={form.currency === 'USD' ? '예: 500' : '예: 500000'}
                value={form.billed}
                onChange={e => set('billed', e.target.value)}
              />
            </div>
            {form.billed && Number(form.billed) > 0 && (
              <p className="mt-1 text-[11px] font-medium">
                {formatCurrency(Number(form.billed), form.currency)}
              </p>
            )}
            <p className="text-[10px] text-muted-foreground mt-1">세일즈한 서비스 금액. 재무 · 서비스관리에서 수금 처리됩니다.</p>
          </div>
          {/* 환불 (기존 항목만) */}
          {activity && (
            <div>
              <Label className="text-xs">환불</Label>
              {isRefundCompleted ? (
                <div className="mt-1 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                  환불완료
                  {activity.refundAmount != null && <> · <span className="font-mono">{formatCurrency(activity.refundAmount, activity.currency === 'USD' ? 'USD' : 'KRW')}</span></>}
                  {activity.refundDate && <> · {activity.refundDate}</>}
                  {activity.refundReason && <p className="text-xs text-rose-600 mt-1 whitespace-pre-wrap">사유: {activity.refundReason}</p>}
                  <p className="text-[10px] text-rose-400 mt-0.5">재무 담당자가 환불 처리를 완료했습니다.</p>
                </div>
              ) : (
                <>
                  <Select value={form.refund} onValueChange={v => set('refund', v || 'none')}>
                    <SelectTrigger className="mt-1">
                      <span className="text-left">{form.refund === 'requested' ? '환불신청' : '환불 없음'}</span>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">환불 없음</SelectItem>
                      <SelectItem value="requested">환불신청</SelectItem>
                    </SelectContent>
                  </Select>
                  {form.refund === 'requested' && (
                    <Textarea
                      className="mt-2"
                      placeholder="환불 사유·상황을 적어주세요. (재무담당자가 확인합니다) 예: 학부모 개인사정으로 8월 중도 취소 요청, 잔여 2개월분 환불 예정"
                      value={form.refundReason}
                      onChange={e => set('refundReason', e.target.value)}
                      rows={3}
                    />
                  )}
                  <p className="text-[10px] text-muted-foreground mt-1">&lsquo;환불신청&rsquo;으로 저장하면 재무(서비스입금관리)에 전달됩니다. 금액 확인·완료 처리는 재무에서 진행되며, 완료되면 여기에 환불액·완료일이 기록됩니다.</p>
                </>
              )}
            </div>
          )}
          {/* Sales Contributor 1 */}
          <div>
            <Label className="text-xs">Sales Contributor 1</Label>
            <Select
              value={form.sc1Select || null}
              onValueChange={v => set('sc1Select', v === NONE_OPTION ? '' : v)}
            >
              <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_OPTION}>— 없음</SelectItem>
                {EC_SALES_PRESETS.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                <SelectItem value="직접입력">{t('student360.customInput')}</SelectItem>
              </SelectContent>
            </Select>
            {form.sc1Select === '직접입력' && (
              <Input
                className="mt-1"
                placeholder={t('student360.customInputPlaceholder')}
                value={form.sc1Custom}
                onChange={e => set('sc1Custom', e.target.value)}
              />
            )}
          </div>
          {/* Sales Contributor 2 */}
          <div>
            <Label className="text-xs">Sales Contributor 2</Label>
            <Select
              value={form.sc2Select || null}
              onValueChange={v => set('sc2Select', v === NONE_OPTION ? '' : v)}
            >
              <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_OPTION}>— 없음</SelectItem>
                {EC_SALES_PRESETS.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                <SelectItem value="직접입력">{t('student360.customInput')}</SelectItem>
              </SelectContent>
            </Select>
            {form.sc2Select === '직접입력' && (
              <Input
                className="mt-1"
                placeholder={t('student360.customInputPlaceholder')}
                value={form.sc2Custom}
                onChange={e => set('sc2Custom', e.target.value)}
              />
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>{t('common.cancel')}</Button>
          <Button onClick={submit}>{t('common.save')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ── 원서 목록: 계약 원서지원수만큼 칸 자동 생성 (대학명·상태·유형·마감일) ──
const selectCls = 'h-8 rounded-md border border-input bg-transparent px-1.5 text-xs outline-none focus-visible:border-ring disabled:opacity-60'

function ApplicationSlots({ studentId, count, canEdit, defaultEditor }: {
  studentId: string
  count: number
  canEdit: boolean
  /** 학생정보의 에세이에디터 — 학교별로 따로 안 적었을 때의 기본값 */
  defaultEditor?: string
}) {
  const { data: apps = [] } = useStudentApplications(studentId)
  const upsert = useUpsertStudentApplication()
  const editorOptions = useEssayEditorOptions()
  const emptyCount = Math.max(0, count - apps.length)
  const totalSlots = apps.length + emptyCount
  const addSlot = () => upsert.mutate({ studentId, university: '', sortOrder: Math.max(apps.length, count) })
  const row = (key: string, app: StudentApplication | undefined, index: number) => (
    <AppRow
      key={key} studentId={studentId} app={app} index={index} canEdit={canEdit}
      editorOptions={editorOptions} defaultEditor={defaultEditor}
    />
  )
  return (
    <div className="rounded-lg border border-sky-100 bg-sky-50/30 p-3 space-y-2">
      <div className="text-sm font-semibold text-sky-800">원서 목록 <span className="font-normal text-xs text-muted-foreground">· 계약 원서지원수 {count}개</span></div>
      {/* 대학명 제안 목록은 칸마다가 아니라 여기 한 벌만 */}
      <datalist id={COLLEGE_DATALIST_ID}>
        {US_COLLEGES.map(c => <option key={c} value={c} />)}
      </datalist>
      <div className="space-y-1.5">
        {apps.map((a, i) => row(a.id, a, i))}
        {/* 빈 칸 key 는 '몇 번째 빈 칸인가' 가 아니라 '몇 번째 칸인가' 로 적는다.
            한 칸을 저장하면 그 칸이 저장된 줄로 올라가면서 빈 칸이 하나 줄어드는데,
            빈 칸 사이의 번호로 key 를 매기면 번호가 통째로 한 칸씩 당겨진다.
            그러면 React 는 방금 저장한 칸의 컴포넌트를 '그 다음 빈 칸' 으로 알고
            그대로 둔다 — 적어 둔 학교 이름과 방금 받은 id 를 품은 채로. 그 칸에
            다음 학교를 적으면 새로 만드는 대신 **앞 학교를 덮어쓴다**. 5개를 적어도
            같은 이름이 반복되며 되돌아가던 이유다. */}
        {Array.from({ length: emptyCount }).map((_, i) => row(`empty-${apps.length + i}`, undefined, apps.length + i))}
        {totalSlots === 0 && (
          <p className="text-xs text-muted-foreground">학생정보(또는 계약서)의 <b>원서지원수</b>를 입력하면 칸이 자동 생성됩니다. 계약이 없어도 됩니다 — 아래 버튼으로 직접 추가하셔도 좋습니다.</p>
        )}
      </div>
      {canEdit && (
        <button onClick={addSlot} className="flex w-full items-center justify-center gap-1 rounded-lg border border-dashed border-sky-200 py-1.5 text-xs text-sky-700 hover:bg-sky-50">
          <Plus className="size-3.5" /> 원서 추가
        </button>
      )}
      <p className="text-[11px] text-muted-foreground">
        학교마다 <b>담당 에디터</b>를 따로 고를 수 있습니다. 비워 두면 학생 담당 에디터
        {defaultEditor ? <>(<b>{defaultEditor}</b>)</> : ''}가 맡은 것으로 봅니다.
        대학명은 US News 목록에서 고르시면 학교별 합격 통계가 한 줄로 모입니다.
      </p>
    </div>
  )
}

/** 대학명 제안 목록 — 한 벌만 그려 두고 모든 원서 칸이 같이 쓴다(칸마다 172줄씩 그릴 일이 없다). */
const COLLEGE_DATALIST_ID = 'us-college-options'

function AppRow({ studentId, app, index, canEdit, editorOptions, defaultEditor }: {
  studentId: string
  app?: StudentApplication
  index: number
  canEdit: boolean
  editorOptions: string[]
  /** 학생정보의 에세이에디터 — 칸이 비었을 때 '누가 맡은 셈인지' 를 알려 준다 */
  defaultEditor?: string
}) {
  const upsert = useUpsertStudentApplication()
  const del = useDeleteStudentApplication()
  const [university, setUniversity] = useState(app?.university || '')
  const [status, setStatus] = useState(app?.status || '')
  const [appType, setAppType] = useState(app?.appType || '')
  const [deadline, setDeadline] = useState(app?.deadline || '')
  const [essayEditor, setEssayEditor] = useState(app?.essayEditor || '')
  // 지망 전공 1·2·3 — 학교마다 다르게 쓴다
  const [majors, setMajors] = useState<[string, string, string]>([
    app?.major1 || '', app?.major2 || '', app?.major3 || '',
  ])
  const savedId = useRef<string | undefined>(app?.id)
  useEffect(() => {
    if (app) {
      setUniversity(app.university || ''); setStatus(app.status || ''); setAppType(app.appType || '')
      setDeadline(app.deadline || ''); setEssayEditor(app.essayEditor || '')
      setMajors([app.major1 || '', app.major2 || '', app.major3 || ''])
      savedId.current = app.id
    }
  }, [app?.id, app?.university, app?.status, app?.appType, app?.deadline, app?.essayEditor,
      app?.major1, app?.major2, app?.major3])

  const persist = (patch: Partial<StudentApplication>) => {
    if (!canEdit) return
    const next = {
      university, status, appType, deadline, essayEditor,
      major1: majors[0], major2: majors[1], major3: majors[2],
      ...patch,
    }
    // 아직 한 번도 저장 안 된 빈 칸은 건드리지 않는다 — 칸만 만들어 두고 떠난 경우
    const blank = (v?: string) => !(v || '').trim()
    if (
      !savedId.current &&
      blank(next.university) && blank(next.status) && blank(next.appType) &&
      blank(next.deadline) && blank(next.essayEditor) &&
      blank(next.major1) && blank(next.major2) && blank(next.major3)
    ) return
    upsert.mutate(
      { studentId, id: savedId.current, sortOrder: index, ...next },
      { onSuccess: (newId) => { if (newId && !savedId.current) savedId.current = newId as string } },
    )
  }

  // 목록에 없는 이름으로 이미 저장돼 있으면 드롭다운에 그 이름을 얹어 준다 —
  // 안 그러면 고를 수 없는 값이 선택된 것처럼 보이다가 빈칸으로 바뀐다.
  const editorChoices = essayEditor && !editorOptions.includes(essayEditor)
    ? [essayEditor, ...editorOptions]
    : editorOptions

  const setMajor = (i: 0 | 1 | 2, v: string) => setMajors(m => {
    const next = [...m] as [string, string, string]
    next[i] = v
    return next
  })

  // 전공 칸은 학교가 적힌 줄에만 편다 — 15칸이 통째로 두 줄이 되면 눈에 안 들어온다.
  // 이미 적어 둔 전공이 있으면 학교가 비어 있어도 보여 줘야 지워지지 않은 걸 안다.
  const showMajors = !!university.trim() || majors.some(m => m.trim())

  return (
    <div className="rounded-md border bg-white/70 px-2 py-1.5">
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="w-5 shrink-0 text-center text-xs text-muted-foreground tabular-nums">{index + 1}</span>
      <Input
        list={COLLEGE_DATALIST_ID}
        value={university}
        disabled={!canEdit}
        onChange={e => setUniversity(e.target.value)}
        // 고를 때마다 표준 표기로 되돌린다 — 'yale university' 와 'Yale University'
        // 가 갈리면 학교별 합격 통계가 두 줄로 쪼개진다.
        onBlur={() => { const v = canonicalCollege(university); setUniversity(v); persist({ university: v }) }}
        placeholder="대학명 (US News 기준 · 직접 입력도 됩니다)"
        className="h-8 min-w-[160px] flex-1 text-sm"
      />
      {/* 학교별 담당 에디터 — 한 학생의 원서를 여러 사람이 나눠 맡는다 */}
      <select
        value={essayEditor}
        disabled={!canEdit}
        onChange={e => { setEssayEditor(e.target.value); persist({ essayEditor: e.target.value }) }}
        className={`${selectCls} max-w-[140px]`}
        title={essayEditor
          ? `이 학교 에세이 담당: ${essayEditor}`
          : defaultEditor
            ? `비어 있으면 학생 담당 에디터(${defaultEditor})가 맡은 것으로 봅니다`
            : '이 학교 에세이를 맡은 사람'}
      >
        <option value="">{defaultEditor ? `✏️ ${defaultEditor}` : '담당'}</option>
        {editorChoices.map(e => <option key={e} value={e}>{e}</option>)}
      </select>
      <select value={status} disabled={!canEdit} onChange={e => { setStatus(e.target.value); persist({ status: e.target.value }) }} className={selectCls}>
        <option value="">상태</option>
        {APPLICATION_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
      </select>
      <select value={appType} disabled={!canEdit} onChange={e => { setAppType(e.target.value); persist({ appType: e.target.value }) }} className={selectCls}>
        <option value="">유형</option>
        {APPLICATION_TYPES.map(ty => <option key={ty} value={ty}>{ty}</option>)}
      </select>
      <Input type="date" value={deadline} disabled={!canEdit} onChange={e => setDeadline(e.target.value)} onBlur={() => persist({ deadline })} className="h-8 w-36 text-xs" title="마감일" />
      {canEdit && savedId.current && (
        <button onClick={() => { if (confirm('이 원서 칸을 삭제할까요?')) del.mutate({ id: savedId.current!, studentId }) }} className="text-muted-foreground hover:text-red-500">
          <Trash2 className="size-3.5" />
        </button>
      )}
    </div>
    {/* 지망 전공 — 학교 이름 아랫줄. 같은 학생도 학교마다 다르게 쓴다. */}
    {showMajors && (
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 pl-6">
        <span className="shrink-0 text-[11px] text-muted-foreground">전공</span>
        {([0, 1, 2] as const).map(i => (
          <Input
            key={i}
            value={majors[i]}
            disabled={!canEdit}
            onChange={e => setMajor(i, e.target.value)}
            onBlur={() => persist({ [`major${i + 1}`]: majors[i].trim() } as Partial<StudentApplication>)}
            placeholder={`${i + 1}지망`}
            title={`${i + 1}지망 전공`}
            className="h-7 min-w-[110px] flex-1 text-xs"
          />
        ))}
      </div>
    )}
    </div>
  )
}

// ────────────────────────── 계약 후 상담 기록 ──────────────────────────
// 계약 전 통화 내용(학부모 성향·스타일·특이사항)은 콜드콜의 연락 기록에 쌓인다.
// 계약이 되면 담당이 서비스팀으로 넘어가는데, 그 내용을 다시 물어봐야 했다.
// 여기서 계약 전 기록을 읽기 전용으로 그대로 이어 보고, 계약 후 상담을 같은 자리에 이어 적는다.
const CONTACT_TYPE_LABEL: Record<string, string> = {
  call: '전화', sms: '문자', katalk: '카톡', email: '이메일',
  note: '메모', meeting: '미팅', consultation: '상담',
}

function ConsultLogSection({ studentId, studentName, parentName, leadId, userId, userName, isAdmin, canEdit }: {
  studentId: string
  studentName: string
  parentName?: string
  leadId?: string
  userId?: string
  userName?: string
  isAdmin: boolean
  canEdit: boolean
}) {
  const { data: consults = [] } = usePostContractConsults(studentId)
  const { data: preNotes = [] } = usePreContractNotes(leadId)
  const { data: profiles = [] } = useProfiles()
  const create = useCreatePostContractConsult()
  const update = useUpdatePostContractConsult()
  const remove = useDeletePostContractConsult()

  const [expanded, setExpanded] = useState(false)
  const [showPre, setShowPre] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const today = todayKST()
  const blank = {
    date: today, content: '', followUp: '',
    // 상담자는 로그인한 사람으로 미리 찍어 두지 않는다 — 대신 상담한 사람이 적는
    // 경우가 있어, 안 고르고 넘어가면 엉뚱한 사람이 상담자로 남는다.
    status: 'open' as ConsultStatus, consultantId: '', sharedWith: [] as string[],
    transcriptUrl: '', transcriptName: '',
  }
  const [form, setForm] = useState(blank)

  // 공유 대상자·상담자 후보 = 재직 중인 직원 전원
  const staff = useMemo(
    () => profiles.filter(p => !p.resigned).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ko')),
    [profiles],
  )
  const staffName = (id?: string) => staff.find(p => p.id === id)?.name
    || profiles.find(p => p.id === id)?.name
    || ''

  const openCount = consults.filter(c => c.status === 'open').length

  const submit = () => {
    if (!form.content.trim()) return
    create.mutate(
      {
        studentId, studentName,
        consultDate: form.date,
        content: form.content.trim(),
        followUp: form.followUp.trim() || undefined,
        transcriptUrl: form.transcriptUrl || undefined,
        transcriptName: form.transcriptName || undefined,
        status: form.status,
        consultantId: form.consultantId || undefined,
        sharedWith: form.sharedWith,
        createdBy: userId,
        authorName: userName,
      },
      { onSuccess: () => { setForm({ ...blank }); setShowForm(false) } },
    )
  }

  return (
    <Card className="border-sky-200">
      <CardHeader className="py-3 cursor-pointer select-none" onClick={() => setExpanded(v => !v)}>
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <PhoneCall className="size-4 text-sky-600" />
            계약 후 상담 기록
            <span className="text-muted-foreground font-normal text-sm">({consults.length})</span>
            {openCount > 0 && (
              <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200 text-[10px]">
                미처리 {openCount}
              </Badge>
            )}
            {preNotes.length > 0 && (
              <Badge variant="outline" className="text-[10px] text-muted-foreground">
                계약 전 {preNotes.length}
              </Badge>
            )}
          </CardTitle>
          <Button size="sm" variant="ghost" className="size-7" onClick={(e) => { e.stopPropagation(); setExpanded(v => !v) }}>
            {expanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
          </Button>
        </div>
      </CardHeader>
      {expanded && (
        <CardContent className="space-y-3 pt-0">
          {/* ── 계약 전 콜드콜 기록 — 읽기 전용. 콜드콜 원본을 그대로 읽어 온다 ── */}
          {leadId && preNotes.length > 0 && (
            <div className="rounded-md border bg-muted/30">
              <button
                onClick={() => setShowPre(v => !v)}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-left"
              >
                <Phone className="size-3.5 text-muted-foreground" />
                계약 전 상담 기록 (콜드콜)
                <span className="text-muted-foreground font-normal">{preNotes.length}건</span>
                <Badge variant="outline" className="text-[10px] ml-1">읽기 전용</Badge>
                {showPre ? <ChevronUp className="size-3.5 ml-auto" /> : <ChevronDown className="size-3.5 ml-auto" />}
              </button>
              {showPre && (
                <div className="px-3 pb-3 space-y-2">
                  <p className="text-[11px] text-muted-foreground">
                    콜드콜의 원본 기록입니다. 여기서는 고치지 않습니다 — 고치려면 세일즈 &gt; 콜드콜에서 수정하세요.
                  </p>
                  {preNotes.map(n => (
                    <div key={n.id} className="rounded border bg-background p-2">
                      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground mb-0.5">
                        <span>{n.createdAt.slice(0, 10)}</span>
                        <Badge variant="outline" className="text-[10px] h-4 px-1">
                          {CONTACT_TYPE_LABEL[n.activityType] || n.activityType}
                        </Badge>
                        {n.title && <span className="truncate">{n.title}</span>}
                        {n.authorName && <span className="ml-auto shrink-0">{n.authorName}</span>}
                      </div>
                      <p className="text-sm whitespace-pre-wrap break-words">{n.content}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          {!leadId && (
            <p className="text-[11px] text-muted-foreground">
              이 학생과 연결된 리드가 없어 계약 전 콜드콜 기록을 가져오지 못했습니다.
            </p>
          )}

          {/* ── 계약 후 상담 입력 ── */}
          {canEdit && (showForm ? (
            <div className="rounded-md border p-3 space-y-2.5 bg-muted/30">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <Label className="text-xs text-muted-foreground">상담일</Label>
                  <Input
                    type="date" value={form.date} className="h-8 w-36 text-sm"
                    onChange={(e) => setForm(f => ({ ...f, date: e.target.value }))}
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <Label className="text-xs text-muted-foreground">상담자</Label>
                  <Select
                    value={form.consultantId || '__none__'}
                    onValueChange={v => setForm(f => ({ ...f, consultantId: v === '__none__' ? '' : (v ?? '') }))}
                  >
                    <SelectTrigger className="h-8 w-40 text-sm">
                      <span className="truncate">{staffName(form.consultantId) || '선택'}</span>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">선택</SelectItem>
                      {staff.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-1.5">
                  <Label className="text-xs text-muted-foreground">처리상태</Label>
                  <Select value={form.status} onValueChange={v => setForm(f => ({ ...f, status: (v as ConsultStatus) ?? 'open' }))}>
                    <SelectTrigger className="h-8 w-28 text-sm">
                      <span className="truncate">{CONSULT_STATUS_LABEL[form.status]}</span>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="open">{CONSULT_STATUS_LABEL.open}</SelectItem>
                      <SelectItem value="done">{CONSULT_STATUS_LABEL.done}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <TranscriptSummarize
                studentId={studentId} studentName={studentName} parentName={parentName}
                existingText={form.content}
                transcriptName={form.transcriptName}
                transcriptUrl={form.transcriptUrl}
                onSummary={(sum, file) => setForm(f => ({
                  ...f,
                  content: summaryToContent(sum) || f.content,
                  followUp: sum.followUp || f.followUp,
                  transcriptUrl: file?.url ?? f.transcriptUrl,
                  transcriptName: file?.name ?? f.transcriptName,
                }))}
                onClearFile={() => setForm(f => ({ ...f, transcriptUrl: '', transcriptName: '' }))}
              />
              <div>
                <Label className="text-xs text-muted-foreground">상담 내용</Label>
                <Textarea
                  value={form.content} rows={8} className="text-sm mt-1"
                  placeholder="학부모님과 나눈 상담 내용을 적어 주세요. 전사본을 올리면 Point / Concerns / Solutions 로 요약해 여기 채워 둡니다."
                  onChange={(e) => setForm(f => ({ ...f, content: e.target.value }))}
                />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Follow-up commitments (약속한 것)</Label>
                <Textarea
                  value={form.followUp} rows={2} className="text-sm mt-1"
                  placeholder="예: 다음 주까지 원서 목록 정리해 보내기"
                  onChange={(e) => setForm(f => ({ ...f, followUp: e.target.value }))}
                />
              </div>
              <SharePicker
                staff={staff} selected={form.sharedWith}
                onChange={(ids) => setForm(f => ({ ...f, sharedWith: ids }))}
              />
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={() => { setForm({ ...blank }); setShowForm(false) }}>취소</Button>
                <Button size="sm" onClick={submit} disabled={!form.content.trim() || create.isPending}>등록</Button>
              </div>
            </div>
          ) : (
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setShowForm(true)}>
              <Plus className="size-3.5" /> 상담 기록 추가
            </Button>
          ))}

          {consults.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">계약 후 상담 기록이 없습니다.</p>
          ) : (
            <div className="space-y-2">
              {consults.map(c => (
                <ConsultLogItem
                  key={c.id} consult={c}
                  staff={staff} staffName={staffName}
                  canModify={isAdmin || c.createdBy === userId}
                  canEdit={canEdit}
                  onUpdate={(patch) => update.mutate({ id: c.id, studentId, studentName, authorName: userName, previousSharedWith: c.sharedWith, ...patch })}
                  onDelete={() => { if (confirm('이 상담 기록을 삭제할까요?')) remove.mutate({ id: c.id, studentId }) }}
                />
              ))}
            </div>
          )}
        </CardContent>
      )}
    </Card>
  )
}

/**
 * 전사본 올려 자동 요약.
 *
 * 전화 상담은 길고 구어체여서 전사본 그대로는 아무도 다시 읽지 않는다.
 * Point / Concerns / Solutions / Follow-up 으로 줄여 상담 내용 칸에 채운다.
 * 채운 뒤에도 그냥 글이라 화면에서 바로 고칠 수 있다 — 요약을 믿고 쓰는 게 아니라
 * 사람이 손볼 초안으로 쓴다.
 *
 * 올린 파일은 Storage 에 남겨 근거로 둔다. 요약이 이상하면 원문을 열어 본다.
 *
 * 음성 파일은 아직 못 받는다 — Claude 는 음성을 못 읽는다. 전사 서비스 키를 붙이면
 * summarize-consult 앞단에 전사 단계만 더하면 되고, 이 화면은 그대로 쓴다.
 */
function TranscriptSummarize({
  studentId, studentName, parentName, existingText, transcriptName, transcriptUrl,
  onSummary, onClearFile,
}: {
  studentId: string
  studentName: string
  parentName?: string
  existingText: string
  transcriptName?: string
  transcriptUrl?: string
  onSummary: (s: ConsultSummary, file?: { url: string; name: string }) => void
  onClearFile: () => void
}) {
  const summarize = useSummarizeConsult()
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState<'' | 'reading' | 'summarizing'>('')
  const [error, setError] = useState('')
  const [note, setNote] = useState('')

  const run = async (file: File) => {
    setError(''); setNote('')
    if (!isTranscriptFile(file.name)) {
      setError('전사본은 txt · vtt · srt · pdf · md · csv 만 올릴 수 있습니다. 음성 파일은 아직 받지 못합니다.')
      return
    }
    try {
      setBusy('reading')
      const text = await readTranscript(file)
      if (text.trim().length < 40) {
        setError('파일에서 읽어낼 글이 거의 없습니다. 스캔된 PDF 라면 텍스트로 저장해 올려 주세요.')
        return
      }
      setBusy('summarizing')
      // 파일 올리기와 요약을 함께 — 요약이 실패해도 원문은 남는다
      const [url, sum] = await Promise.all([
        uploadTranscript(studentId, file),
        summarize.mutateAsync({ text, studentName, parentName }),
      ])
      onSummary(sum, { url, name: file.name })
      if (!sum.point && !sum.concerns && !sum.solutions && !sum.followUp) {
        setNote('요약할 상담 내용을 찾지 못했습니다. 파일은 올려 두었으니 내용은 직접 적어 주세요.')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '전사본 처리에 실패했습니다.')
    } finally {
      setBusy('')
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const summarizeTyped = async () => {
    setError(''); setNote('')
    if (existingText.trim().length < 40) {
      setError('요약할 내용이 너무 짧습니다. 40자 이상 적어 주세요.')
      return
    }
    try {
      setBusy('summarizing')
      onSummary(await summarize.mutateAsync({ text: existingText, studentName, parentName }))
    } catch (e) {
      setError(e instanceof Error ? e.message : '요약에 실패했습니다.')
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="rounded-md border border-dashed bg-background p-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileRef} type="file" accept={TRANSCRIPT_ACCEPT} className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) run(f) }}
        />
        <Button
          size="sm" variant="outline" className="gap-1.5" disabled={!!busy}
          onClick={() => fileRef.current?.click()}
        >
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
          {busy === 'reading' ? '파일 읽는 중…' : busy === 'summarizing' ? '요약 중…' : '전사본 올려 자동 요약'}
        </Button>
        <Button
          size="sm" variant="ghost" className="gap-1.5" disabled={!!busy || existingText.trim().length < 40}
          title="위에 적은 상담 내용을 Point / Concerns / Solutions / Follow-up 으로 정리합니다"
          onClick={summarizeTyped}
        >
          <Sparkles className="size-3.5" /> 적은 내용 요약
        </Button>
      </div>
      <p className="text-[11px] text-muted-foreground leading-relaxed">
        txt · vtt · srt · pdf · md · csv — 줌·구글미트·팀즈·클로바노트의 자동 전사(.vtt / .srt)를
        그대로 올리시면 화자와 시각이 함께 들어가 요약이 더 정확합니다.
        <br />
        Point / Concerns / Solutions 는 상담 내용 칸에, Follow-up 은 아래 칸에 채워집니다.
        채운 뒤 직접 고치실 수 있습니다.
      </p>
      {transcriptName && (
        <div className="flex items-center gap-2 text-xs">
          <FileText className="size-3.5 text-muted-foreground shrink-0" />
          {transcriptUrl ? (
            <a href={transcriptUrl} target="_blank" rel="noreferrer" className="underline truncate">{transcriptName}</a>
          ) : <span className="truncate">{transcriptName}</span>}
          <Button size="sm" variant="ghost" className="size-5 shrink-0" title="첨부 떼기" onClick={onClearFile}>
            <Trash2 className="size-3 text-red-400" />
          </Button>
        </div>
      )}
      {error && <p className="text-[11px] text-red-600 leading-relaxed">{error}</p>}
      {note && <p className="text-[11px] text-amber-700 leading-relaxed">{note}</p>}
    </div>
  )
}

/** 공유 대상자 다중 선택 — 고르면 그 직원 알림함으로 내용이 간다. */
function SharePicker({ staff, selected, onChange }: {
  staff: { id: string; name: string }[]
  selected: string[]
  onChange: (ids: string[]) => void
}) {
  const [q, setQ] = useState('')
  const shown = useMemo(() => {
    const k = q.trim().toLowerCase()
    return k ? staff.filter(p => (p.name || '').toLowerCase().includes(k)) : staff
  }, [staff, q])
  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter(x => x !== id) : [...selected, id])

  return (
    <div>
      <Label className="text-xs text-muted-foreground flex items-center gap-1">
        <Users className="size-3.5" /> 공유 대상자
        <span className="text-[11px] font-normal">— 고른 직원 알림함으로 이 내용이 갑니다</span>
      </Label>
      <Popover>
        <PopoverTrigger className="mt-1 flex h-8 w-full items-center gap-2 rounded-md border bg-background px-3 text-sm hover:bg-muted/50">
          {selected.length === 0
            ? <span className="text-muted-foreground">공유하지 않음</span>
            : <span className="truncate">{selected.map(id => staff.find(p => p.id === id)?.name || '—').join(', ')}</span>}
          <ChevronDown className="size-3.5 ml-auto shrink-0" />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-2">
          <Input value={q} onChange={e => setQ(e.target.value)} placeholder="이름 검색..." className="h-8 text-sm mb-2" />
          <div className="max-h-60 overflow-y-auto space-y-0.5">
            {shown.length === 0 && <p className="text-xs text-muted-foreground px-1 py-2">해당하는 직원이 없습니다.</p>}
            {shown.map(p => (
              <button
                key={p.id} onClick={() => toggle(p.id)}
                className="w-full flex items-center gap-2 rounded px-2 py-1.5 text-sm text-left hover:bg-muted"
              >
                <span className={`inline-flex size-4 items-center justify-center rounded border shrink-0 ${selected.includes(p.id) ? 'bg-primary border-primary text-primary-foreground' : 'bg-background'}`}>
                  {selected.includes(p.id) && <Check className="size-3" />}
                </span>
                <span className="truncate">{p.name}</span>
              </button>
            ))}
          </div>
          {selected.length > 0 && (
            <Button variant="ghost" size="sm" className="w-full mt-1 h-7 text-xs" onClick={() => onChange([])}>
              전체 해제
            </Button>
          )}
        </PopoverContent>
      </Popover>
    </div>
  )
}

function ConsultLogItem({ consult, staff, staffName, canModify, canEdit, onUpdate, onDelete }: {
  consult: PostContractConsult
  staff: { id: string; name: string }[]
  staffName: (id?: string) => string
  canModify: boolean
  canEdit: boolean
  onUpdate: (patch: {
    consultDate?: string; content?: string; followUp?: string
    status?: ConsultStatus; consultantId?: string; sharedWith?: string[]
  }) => void
  onDelete: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState({
    date: consult.consultDate,
    content: consult.content,
    followUp: consult.followUp || '',
    consultantId: consult.consultantId || '',
    sharedWith: consult.sharedWith,
  })
  const done = consult.status === 'done'

  const save = () => {
    if (!draft.content.trim()) return
    onUpdate({
      consultDate: draft.date,
      content: draft.content.trim(),
      followUp: draft.followUp.trim(),
      consultantId: draft.consultantId,
      sharedWith: draft.sharedWith,
    })
    setEditing(false)
  }

  if (editing) {
    return (
      <div className="rounded-md border p-3 space-y-2.5 bg-muted/30">
        <div className="flex flex-wrap items-center gap-2">
          <Input type="date" value={draft.date} className="h-8 w-36 text-sm" onChange={e => setDraft(d => ({ ...d, date: e.target.value }))} />
          <Select value={draft.consultantId || '__none__'} onValueChange={v => setDraft(d => ({ ...d, consultantId: v === '__none__' ? '' : (v ?? '') }))}>
            <SelectTrigger className="h-8 w-40 text-sm">
              <span className="truncate">{staffName(draft.consultantId) || '상담자 선택'}</span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">상담자 선택</SelectItem>
              {staff.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <Textarea value={draft.content} rows={4} className="text-sm" onChange={e => setDraft(d => ({ ...d, content: e.target.value }))} />
        <Textarea value={draft.followUp} rows={2} className="text-sm" placeholder="Follow-up commitments" onChange={e => setDraft(d => ({ ...d, followUp: e.target.value }))} />
        <SharePicker staff={staff} selected={draft.sharedWith} onChange={ids => setDraft(d => ({ ...d, sharedWith: ids }))} />
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>취소</Button>
          <Button size="sm" onClick={save} disabled={!draft.content.trim()}>저장</Button>
        </div>
      </div>
    )
  }

  return (
    <div className="rounded-md border p-3 space-y-1.5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground mb-1">
            <span className="font-medium text-foreground">{consult.consultDate}</span>
            {consult.consultantId && <span>· 상담자 {staffName(consult.consultantId)}</span>}
            {consult.authorName && <span>· 작성 {consult.authorName}</span>}
            <Badge
              variant="outline"
              className={`text-[10px] ${done ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200'}`}
            >
              {CONSULT_STATUS_LABEL[consult.status]}
            </Badge>
          </div>
          <p className="text-sm whitespace-pre-wrap break-words">{consult.content}</p>
          {consult.followUp && (
            <div className="mt-2 rounded border-l-2 border-sky-300 bg-sky-50/60 px-2 py-1.5">
              <div className="text-[11px] font-medium text-sky-800">Follow-up</div>
              <p className="text-sm whitespace-pre-wrap break-words">{consult.followUp}</p>
            </div>
          )}
          {consult.transcriptUrl && (
            <div className="mt-1.5 flex items-center gap-1 text-[11px] text-muted-foreground">
              <FileText className="size-3 shrink-0" />
              <a href={consult.transcriptUrl} target="_blank" rel="noreferrer" className="underline truncate">
                {consult.transcriptName || '전사본'}
              </a>
              <span className="shrink-0">— 요약의 근거</span>
            </div>
          )}
          {consult.sharedWith.length > 0 && (
            <div className="mt-1.5 flex items-center gap-1 text-[11px] text-muted-foreground">
              <Users className="size-3" />
              공유 {consult.sharedWith.map(id => staffName(id) || '—').join(', ')}
            </div>
          )}
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          {canEdit && (
            <Button
              size="sm" variant="ghost" className="h-6 px-2 text-[11px]"
              title={done ? '미처리로 되돌리기' : '처리완료로 표시'}
              onClick={() => onUpdate({ status: done ? 'open' : 'done' })}
            >
              {done ? '되돌리기' : '처리완료'}
            </Button>
          )}
          {canModify && (
            <>
              <Button size="sm" variant="ghost" className="size-6" onClick={() => { setDraft({ date: consult.consultDate, content: consult.content, followUp: consult.followUp || '', consultantId: consult.consultantId || '', sharedWith: consult.sharedWith }); setEditing(true) }}>
                <Pencil className="size-3.5 text-muted-foreground" />
              </Button>
              <Button size="sm" variant="ghost" className="size-6" onClick={onDelete}>
                <Trash2 className="size-3.5 text-red-400" />
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

// ────────────────────────── 원서·에세이 서비스 (컨설턴트 월 급여) ──────────────────────────
function EssayServiceSection({ studentId, applicationCount, defaultConsultant, defaultEditor, createdBy, canEdit: canEditProp, locked }: { studentId: string; applicationCount?: number; defaultConsultant?: string; defaultEditor?: string; createdBy?: string; canEdit: boolean; locked?: boolean }) {
  const t = useT()
  const { data: plans = [] } = useEssayPlans(studentId)
  const del = useDeleteEssayPlan()
  const update = useUpdateServiceStudent()
  const [expanded, setExpanded] = useState(false)
  const canEdit = canEditProp && !locked   // 잠금 시 편집 불가
  // 금액은 관리자·회계 + 본인(담당 컨설턴트)에게만 노출
  const { user } = useAuth()
  const isManager = user?.role === 'admin' || user?.role === 'c_level' || canAccessAccount(user)
  const myKey = consultantNameKey(user?.name || '')

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between cursor-pointer select-none" onClick={() => setExpanded(v => !v)}>
        <CardTitle className="flex items-center gap-2 text-base">
          <NotebookPen className="size-5 text-primary" />
          원서·에세이 서비스
          <span className="text-muted-foreground font-normal">({plans.length})</span>
          {locked && <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200 gap-1"><Lock className="size-3" />{t('student360.sectionLocked')}</Badge>}
        </CardTitle>
        <div className="flex items-center gap-2">
          {canEdit && (
            <span onClick={e => e.stopPropagation()}>
              <EssayServiceDialog
                studentId={studentId}
                defaultConsultant={defaultConsultant}
                createdBy={createdBy}
                canEdit={canEdit}
                trigger={<Button size="sm" variant="outline"><Plus className="size-4 mr-1" />추가</Button>}
              />
            </span>
          )}
          {canEditProp && (
            <Button size="sm" variant="ghost" className={`size-7 ${locked ? 'text-amber-600' : 'text-muted-foreground'}`}
              title={locked ? t('student360.unlockToEdit') : t('student360.lockToEdit')}
              onClick={e => { e.stopPropagation(); update.mutate({ id: studentId, essayLocked: !locked }) }}>
              {locked ? <Lock className="size-4" /> : <Unlock className="size-4" />}
            </Button>
          )}
          {expanded ? <ChevronUp className="size-4 text-muted-foreground" /> : <ChevronDown className="size-4 text-muted-foreground" />}
        </div>
      </CardHeader>
      {expanded && (
      <CardContent className="space-y-3">
        {/* 원서 목록: 계약 원서지원수(N)만큼 칸 자동 생성 */}
        <ApplicationSlots studentId={studentId} count={applicationCount || 0} canEdit={canEdit} defaultEditor={defaultEditor} />
        {plans.length === 0 && (
          <p className="text-sm text-muted-foreground">등록된 원서·에세이 서비스가 없습니다. 총액과 시작월을 등록하면 인보이스 발행 시 매월 자동 계산됩니다.</p>
        )}
        {plans.map(p => {
          const count = essayMonthCount(p)
          // 중간에 끊었으면 그 달까지만 지급된다 — 카드에서 바로 보여야 한다
          const through = essayPaidThrough(p)
          const stopped = through < essayEndMonth(p)
          return (
            <div key={p.id} className="rounded-lg border p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-medium text-sm">{p.consultantName || '담당 미지정'}</span>
                  {p.packageLabel && <Badge variant="outline" className="text-[10px] h-4 bg-sky-50 text-sky-700 border-sky-200">{p.packageLabel}</Badge>}
                  <Badge variant="outline" className="text-[10px] h-4 bg-indigo-50 text-indigo-700 border-indigo-200">
                    {p.startMonth} ~ {essayEndMonth(p)} · {count}개월
                  </Badge>
                  {stopped && (
                    <Badge variant="outline" className="text-[10px] h-4 bg-amber-50 text-amber-700 border-amber-200">
                      {through} 까지만 지급
                    </Badge>
                  )}
                </div>
                {canEdit && (
                  <div className="flex gap-1">
                    <EssayServiceDialog studentId={studentId} plan={p} defaultConsultant={defaultConsultant} createdBy={createdBy} canEdit={canEdit}
                      trigger={<Button size="sm" variant="ghost"><Pencil className="size-3.5" /></Button>} />
                    <Button size="sm" variant="ghost" onClick={() => { if (!canEdit) return; if (confirm('이 원서·에세이 서비스를 삭제할까요?')) del.mutate({ id: p.id, studentId }) }}>
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                )}
              </div>
              {(() => {
                const canSeeAmount = isManager || (!!p.consultantName && consultantNameKey(p.consultantName) === myKey)
                const monthly = count > 0 ? Math.floor((p.totalAmount || 0) / count) : 0
                // 달러로 약정한 플랜은 달러로 보여야 한다 — 원으로 찍으면 8,000을 8천원으로 읽는다
                const cur: 'KRW' | 'USD' = p.currency === 'USD' ? 'USD' : 'KRW'
                return (
                  <div className="grid grid-cols-3 gap-x-4 gap-y-1 text-sm">
                    {canSeeAmount ? (
                      <>
                        <div>
                          <p className="text-xs text-muted-foreground">총 금액</p>
                          <p className="font-medium">{p.totalAmount > 0 ? formatCurrency(p.totalAmount, cur) : <span className="text-muted-foreground">미입력</span>}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">월 지급액 (÷{count})</p>
                          <p className="font-medium text-indigo-700">{p.totalAmount > 0 ? <>{formatCurrency(monthly, cur)}<span className="text-xs text-muted-foreground">/월</span></> : '—'}</p>
                        </div>
                      </>
                    ) : (
                      <div className="col-span-2">
                        <p className="text-xs text-muted-foreground">금액</p>
                        <p className="text-muted-foreground">비공개</p>
                      </div>
                    )}
                    <div>
                      <p className="text-xs text-muted-foreground">비고</p>
                      <p className="whitespace-pre-wrap">{p.notes || '—'}</p>
                    </div>
                  </div>
                )
              })()}
              <p className="text-[11px] text-muted-foreground">
                인보이스 발행 시 {p.consultantName || '담당 컨설턴트'}의 해당 월 인보이스에 <b>총액÷개월수</b>로{' '}
                {stopped
                  ? <>시작월~<b className="text-amber-700">{through}</b>까지만 자동 추가됩니다. 그 다음 달부터는 올라오지 않습니다.</>
                  : <>시작월~12월 매월 자동 추가됩니다.</>}
              </p>
            </div>
          )
        })}
      </CardContent>
      )}
    </Card>
  )
}

const SERVICE_YEAR = new Date().getFullYear()

function EssayServiceDialog({ studentId, plan, defaultConsultant, createdBy, canEdit, trigger }: {
  studentId: string
  plan?: EssayPlan
  defaultConsultant?: string
  createdBy?: string
  canEdit: boolean
  trigger: ReactNode
}) {
  const { user } = useAuth()
  const isManager = user?.role === 'admin' || user?.role === 'c_level' || canAccessAccount(user)
  const create = useCreateEssayPlan()
  const update = useUpdateEssayPlan()
  // 담당자 드롭다운 = 컨설턴트 풀 + 에세이 에디터 (오타·띄어쓰기 방지 → 인보이스 매칭 정확)
  const consultantOptions = useEssayEditorOptions()
  const [open, setOpen] = useState(false)
  const [consultant, setConsultant] = useState(plan?.consultantName || defaultConsultant || '')
  const [startMonth, setStartMonth] = useState(plan?.startMonth || `${SERVICE_YEAR}-06`)
  // 중간에 끊은 달. 비우면 그해 12월까지 — 끝까지 맡은 보통의 경우다.
  const [endMonth, setEndMonth] = useState(plan?.endMonth || '')
  // 약정 종료월 — 총액을 나누는 마지막 달. 비우면 그해 12월(종전과 같음).
  const [termEndMonth, setTermEndMonth] = useState(plan?.termEndMonth || '')
  const [count, setCount] = useState(() => (plan?.packageLabel || '').match(/\d+/)?.[0] || '')
  const [total, setTotal] = useState(plan?.totalAmount ? String(plan.totalAmount) : '')
  // 달러로 받는 컨설턴트가 있다(예: Isabela). 금액을 원으로만 적게 두면 환산해
  // 적어 넣게 되고, 환율이 바뀌면 얼마를 약속한 건지 아무도 모르게 된다.
  const [currency, setCurrency] = useState<'KRW' | 'USD'>(plan?.currency === 'USD' ? 'USD' : 'KRW')
  const [notes, setNotes] = useState(plan?.notes || '')

  const totalNum = Number(total) || 0
  const term = { startMonth, endMonth, termEndMonth }
  const termEnd = essayEndMonth(term)
  const months = essayMonthCount(term)
  const monthly = months > 0 ? Math.floor(totalNum / months) : 0
  const lastMonthly = months > 0 ? totalNum - monthly * (months - 1) : 0
  // 중간에 끊으면 월액은 그대로이고 지급 달 수만 줄어든다 → 실지급 합계도 줄어든다
  const paidThrough = essayPaidThrough(term)
  // 해를 넘는 약정이 있으므로 달 번호 뺄셈으로는 안 된다
  const mIdx = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7))
  const paidMonths = Math.max(0, mIdx(paidThrough) - mIdx(startMonth) + 1)
  const paidTotal = paidThrough >= termEnd ? totalNum : monthly * paidMonths

  const save = () => {
    if (!canEdit || !consultant.trim() || !startMonth) return
    // 금액은 관리자·회계만 설정 — 비관리자 편집 시 기존 금액 보존
    const base = {
      consultantName: consultant.trim(),
      startMonth,
      endMonth: endMonth || undefined,
      termEndMonth: termEndMonth || undefined,
      packageLabel: count ? `원서 ${count}개` : undefined,
      notes: notes.trim() || undefined,
      ...(isManager ? { totalAmount: totalNum, currency } : {}),
    }
    if (plan) update.mutate({ id: plan.id, studentId, ...base }, { onSuccess: () => setOpen(false) })
    else create.mutate({ studentId, ...base, totalAmount: isManager ? totalNum : 0, currency: isManager ? currency : 'KRW', createdBy }, { onSuccess: () => setOpen(false) })
  }

  return (
    <>
    <span onClick={() => setOpen(true)}>{trigger}</span>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{plan ? '원서·에세이 서비스 수정' : '원서·에세이 서비스 추가'}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="text-xs">담당 컨설턴트 <span className="text-muted-foreground font-normal">(컨설턴트·에세이 에디터)</span></Label>
            <select
              className="mt-1 h-9 w-full rounded-md border border-input bg-white px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              value={consultant}
              onChange={e => setConsultant(e.target.value)}
            >
              <option value="">담당자 선택</option>
              {consultant && !consultantOptions.includes(consultant) && <option value={consultant}>{consultant}</option>}
              {consultantOptions.map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">시작월 (신청월)</Label>
              <Input className="mt-1" type="month" value={startMonth} onChange={e => setStartMonth(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">총 원서 갯수</Label>
              <Input className="mt-1" type="number" min={0} value={count} onChange={e => setCount(e.target.value)} placeholder="예: 10" />
            </div>
          </div>
          <div>
            <Label className="text-xs">
              지급 종료월 <span className="text-muted-foreground font-normal">(중간에 끊을 때만 — 비우면 그해 12월까지)</span>
            </Label>
            <div className="mt-1 flex items-center gap-2">
              <Input type="month" value={endMonth} min={startMonth} max={termEnd}
                onChange={e => setEndMonth(e.target.value)} />
              {endMonth && (
                <Button size="sm" variant="ghost" className="h-9 text-xs text-muted-foreground"
                  onClick={() => setEndMonth('')}>지우기</Button>
              )}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              에디터가 바뀌어 끝까지 못 맡은 경우에 씁니다. 예: 11월에 교체 → <b>{`${SERVICE_YEAR}-10`}</b>.
              월 지급액은 그대로이고 그 다음 달부터 인보이스에 올라오지 않습니다.
              <b> 기간을 늘리려면 이 칸이 아니라 아래 「약정 종료월」입니다.</b>
            </p>
          </div>
          <div>
            <Label className="text-xs">
              약정 종료월 <span className="text-muted-foreground font-normal">(총액을 나눌 마지막 달 — 비우면 그해 12월)</span>
            </Label>
            <div className="mt-1 flex items-center gap-2">
              <Input type="month" value={termEndMonth} min={startMonth}
                onChange={e => setTermEndMonth(e.target.value)} />
              {termEndMonth && (
                <Button size="sm" variant="ghost" className="h-9 text-xs text-muted-foreground"
                  onClick={() => setTermEndMonth('')}>지우기</Button>
              )}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              해를 넘겨 받는 약정에 씁니다. 예: <b>11월 시작 · 이듬해 1월까지 3개월</b>로 나누려면{' '}
              <b>{`${SERVICE_YEAR + 1}-01`}</b>. 비우면 그해 12월까지로 나눕니다.
            </p>
          </div>
          {isManager ? (
            <>
              <div>
                <Label className="text-xs">
                  총 금액 <span className="text-muted-foreground font-normal">· 관리자·회계 전용</span>
                </Label>
                <div className="mt-1 flex items-center gap-2">
                  <Input type="number" min={0} value={total} onChange={e => setTotal(e.target.value)}
                    placeholder={currency === 'USD' ? '예: 8000' : '예: 10000000'} />
                  <select
                    className="h-9 shrink-0 rounded-md border border-input bg-white px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                    value={currency}
                    onChange={e => setCurrency(e.target.value === 'USD' ? 'USD' : 'KRW')}
                  >
                    <option value="KRW">원 (KRW)</option>
                    <option value="USD">달러 (USD)</option>
                  </select>
                </div>
                {currency === 'USD' && (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    달러로 적은 금액은 환산하지 않고 그대로 인보이스에 올라갑니다.
                    받는 분의 <b>인보이스 통화도 달러</b>여야 합니다 (인보이스설정).
                  </p>
                )}
              </div>
              <div className="rounded-md border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-800 space-y-0.5">
                <div>
                  기간: <b>{startMonth}</b> ~ <b>{termEnd}</b>
                  {termEndMonth ? '' : ' (그해 12월 종료)'} · <b>{months}개월</b>
                </div>
                <div>월 지급액(단가): <b>{formatCurrency(monthly, currency)}</b>{months > 1 && <> · 12월 <b>{formatCurrency(lastMonthly, currency)}</b> (잔액 보정)</>}</div>
                {paidThrough < termEnd ? (
                  <div className="text-amber-700">
                    ⚠ <b>{paidThrough}</b> 까지만 지급 · 실지급 <b>{formatCurrency(paidTotal, currency)}</b>
                    {' '}(남은 {formatCurrency(totalNum - paidTotal, currency)}은 지급되지 않습니다)
                  </div>
                ) : (
                  <div className="text-indigo-500">인보이스 발행 시 시작월~12월 매월 자동 추가됩니다.</div>
                )}
              </div>
            </>
          ) : (
            <div className="rounded-md border border-muted bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              금액은 관리자·회계만 입력·조회할 수 있습니다. 담당자·시작월·갯수만 저장됩니다.
            </div>
          )}
          <div>
            <Label className="text-xs">비고</Label>
            <Textarea className="mt-1" rows={2} value={notes} onChange={e => setNotes(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>취소</Button>
          <Button onClick={save} disabled={!consultant.trim() || !startMonth || create.isPending || update.isPending}>
            {(create.isPending || update.isPending) && <Loader2 className="size-4 mr-1 animate-spin" />}저장
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  )
}

// ────────────────────────── Academic Support ──────────────────────────
function AcademicSupportSection({ studentId, createdBy, canEdit }: { studentId: string; createdBy?: string; canEdit: boolean }) {
  const { data: items = [] } = useAcademicSupport(studentId)
  const del = useDeleteAcademicSupport()
  const t = useT()
  const [expanded, setExpanded] = useState(false)

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between cursor-pointer select-none" onClick={() => setExpanded(v => !v)}>
        <CardTitle className="flex items-center gap-2 text-base">
          <BookOpen className="size-5 text-primary" />
          {t('student360.academicSupport')}
          <span className="text-muted-foreground font-normal">({items.length})</span>
        </CardTitle>
        <div className="flex items-center gap-2">
          {canEdit && (
            <span onClick={e => e.stopPropagation()}>
              <AcademicSupportDialog
                studentId={studentId}
                createdBy={createdBy}
                canEdit={canEdit}
                trigger={<Button size="sm" variant="outline"><Plus className="size-4 mr-1" />{t('common.add')}</Button>}
              />
            </span>
          )}
          {expanded ? <ChevronUp className="size-4 text-muted-foreground" /> : <ChevronDown className="size-4 text-muted-foreground" />}
        </div>
      </CardHeader>
      {expanded && (
      <CardContent className="space-y-3">
        {items.length === 0 && (
          <p className="text-sm text-muted-foreground">{t('student360.noAcademicSupport')}</p>
        )}
        {items.map(item => (
          <div key={item.id} className="rounded-lg border p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-medium text-sm">{item.academyName || '—'}</span>
                {item.serviceMonth && <Badge variant="outline" className="text-[10px] h-4 bg-purple-50 text-purple-700 border-purple-200">{item.serviceMonth}</Badge>}
                {item.refundStatus && (
                  <Badge variant="outline" className={item.refundStatus === 'completed' ? 'bg-rose-100 text-rose-700 border-rose-200' : 'bg-orange-100 text-orange-700 border-orange-200'}>
                    {item.refundStatus === 'completed' ? '환불완료' : '환불신청중'}{item.refundDate ? ` · ${item.refundStatus === 'completed' ? '완료' : '신청'} ${item.refundDate}` : ''}
                  </Badge>
                )}
              </div>
              {canEdit && (
                <div className="flex gap-1">
                  <AcademicSupportDialog
                    studentId={studentId}
                    item={item}
                    createdBy={createdBy}
                    canEdit={canEdit}
                    trigger={<Button size="sm" variant="ghost"><Pencil className="size-3.5" /></Button>}
                  />
                  <Button
                    size="sm" variant="ghost"
                    onClick={() => { if (!canEdit) return; if (confirm(t('student360.confirmDeleteGeneric'))) del.mutate({ id: item.id, studentId }) }}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              )}
            </div>
            <div className="grid grid-cols-3 gap-x-4 gap-y-1 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">{t('student360.subject')}</p>
                <p>{item.subject || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{t('student360.seasonPeriod')}</p>
                <p>
                  {item.season && <span className="mr-1.5">{item.season}</span>}
                  <span className="text-xs text-muted-foreground">
                    {[item.periodStart, item.periodEnd].filter(Boolean).join(' ~ ')}
                  </span>
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{t('student360.specialNotes')}</p>
                <p className="whitespace-pre-wrap">{item.notes || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">금액</p>
                <p className="font-medium">{item.billedAmount != null ? formatCurrency(item.billedAmount, item.currency === 'USD' ? 'USD' : 'KRW') : '—'}</p>
              </div>
            </div>
            {(item.salesContributor1 || item.salesContributor2) && (
              <div className="text-sm">
                <p className="text-xs text-muted-foreground">Sales Contributor</p>
                <p>{[item.salesContributor1, item.salesContributor2].filter(Boolean).join(' / ')}</p>
              </div>
            )}
            {item.refundStatus && (item.refundReason || item.refundAmount != null) && (
              <div className={`rounded-md border px-2.5 py-1.5 text-xs ${item.refundStatus === 'completed' ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-orange-200 bg-orange-50 text-orange-700'}`}>
                <span className="font-medium">{item.refundStatus === 'completed' ? '환불완료' : '환불신청중'}</span>
                {item.refundAmount != null && <> · {formatCurrency(item.refundAmount, item.currency === 'USD' ? 'USD' : 'KRW')}</>}
                {item.refundReason && <div className="mt-0.5 whitespace-pre-wrap">사유: {item.refundReason}</div>}
              </div>
            )}
          </div>
        ))}
      </CardContent>
      )}
    </Card>
  )
}

function AcademicSupportDialog({ studentId, item, trigger, createdBy, canEdit }: {
  studentId: string
  item?: AcademicSupportItem
  trigger: ReactNode
  createdBy?: string
  canEdit: boolean
}) {
  const consultantPool = useConsultantPool()
  const [open, setOpen] = useState(false)
  const create = useCreateAcademicSupport()
  const update = useUpdateAcademicSupport()
  const { data: profiles = [] } = useProfiles()
  const t = useT()

  const buildForm = () => ({
    academySelect: item?.academyName && (ACADEMY_PRESETS as readonly string[]).includes(item.academyName)
      ? item.academyName : item?.academyName ? '직접입력' : '',
    academyCustom: item?.academyName && !(ACADEMY_PRESETS as readonly string[]).includes(item.academyName)
      ? item.academyName : '',
    subject: item?.subject || '',
    serviceMonth: item?.serviceMonth || '',
    season: item?.season || '',
    periodStart: item?.periodStart || '',
    periodEnd: item?.periodEnd || '',
    notes: item?.notes || '',
    billed: item?.billedAmount != null ? String(item.billedAmount) : '',
    currency: (item?.currency === 'USD' ? 'USD' : 'KRW') as 'KRW' | 'USD',
    salesContributor1: item?.salesContributor1 || '',
    salesContributor2: item?.salesContributor2 || '',
    refund: item?.refundStatus === 'requested' ? 'requested' : 'none',
    refundReason: item?.refundReason || '',
  })
  const [form, setForm] = useState(buildForm)
  useEffect(() => { if (open) setForm(buildForm()) }, [open])
  const set = (k: keyof typeof form, v: string | null) => setForm(f => ({ ...f, [k]: v ?? '' }))

  // 환불완료는 재무담당자(서비스입금관리)만 처리 — 여기선 읽기전용 표시
  const isRefundCompleted = item?.refundStatus === 'completed'

  const submit = () => {
    if (!canEdit) return
    const resolvedAcademy = form.academySelect === '직접입력'
      ? (form.academyCustom.trim() || null)
      : (form.academySelect || null)
    const refundPatch = isRefundCompleted
      ? {}
      : form.refund === 'requested'
        ? { refundStatus: 'requested' as const, refundDate: item?.refundDate || todayKST(), refundReason: form.refundReason || null }
        : { refundStatus: null, refundAmount: null, refundDate: null, refundReason: null }
    // 빈 칸은 null 로 보낸다 — undefined 는 '안 건드림' 이라 지운 값이 되살아난다.
    const payload = {
      studentId,
      academyName: resolvedAcademy,
      subject: form.subject || null,
      serviceMonth: form.serviceMonth || null,
      season: form.season || null,
      periodStart: form.periodStart || null,
      periodEnd: form.periodEnd || null,
      notes: form.notes || null,
      billedAmount: form.billed ? Number(form.billed) : null,
      currency: form.currency,
      salesContributor1: form.salesContributor1 || null,
      salesContributor2: form.salesContributor2 || null,
      createdBy,
    }
    const newlyRequested = !!item && refundPatch.refundStatus === 'requested' && item.refundStatus !== 'requested'
    if (item) {
      update.mutate({ id: item.id, ...payload, ...refundPatch }, {
        onSuccess: () => {
          setOpen(false)
          if (newlyRequested) notifyRefundRequested(profiles, { label: resolvedAcademy || 'Academic', source: 'academic', feeId: item.id, studentId, excludeId: createdBy })
        },
        onError: reportSaveError,
      })
    } else {
      create.mutate(payload, { onSuccess: () => setOpen(false), onError: reportSaveError })
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <span onClick={() => setOpen(true)}>{trigger}</span>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{item ? t('student360.academicSupportEdit') : t('student360.academicSupportAdd')}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
          {/* 학원명 */}
          <div>
            <Label className="text-xs">{t('student360.academyName')}</Label>
            <Select
              value={form.academySelect || null}
              onValueChange={v => set('academySelect', v === NONE_OPTION ? '' : v)}
            >
              <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_OPTION}>— 없음</SelectItem>
                {ACADEMY_PRESETS.map(a => <SelectItem key={a} value={a}>{a}</SelectItem>)}
                <SelectItem value="직접입력">{t('student360.customInput')}</SelectItem>
              </SelectContent>
            </Select>
            {form.academySelect === '직접입력' && (
              <Input
                className="mt-1"
                placeholder={t('student360.academyNamePlaceholder')}
                value={form.academyCustom}
                onChange={e => set('academyCustom', e.target.value)}
              />
            )}
          </div>
          {/* 과목명 */}
          <div>
            <Label className="text-xs">{t('student360.subjectLabel')}</Label>
            <Input
              placeholder={t('student360.subjectPlaceholder')}
              value={form.subject}
              onChange={e => set('subject', e.target.value)}
            />
          </div>
          {/* 금액 — EC 와 같이 통화를 함께 고른다 */}
          <div>
            <Label className="text-xs">
              금액 <span className="text-muted-foreground font-normal">({form.currency === 'USD' ? '달러' : '원'})</span>
            </Label>
            <div className="mt-1 flex gap-2">
              <div className="flex shrink-0 overflow-hidden rounded-md border">
                {(['KRW', 'USD'] as const).map(c => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setForm(f => ({ ...f, currency: c }))}
                    className={`px-2.5 text-sm transition-colors ${
                      form.currency === c
                        ? 'bg-white font-semibold text-gray-900 ring-1 ring-inset ring-gray-900'
                        : 'text-gray-500 hover:bg-gray-50'
                    }`}
                  >
                    {c === 'KRW' ? '₩' : '$'}
                  </button>
                ))}
              </div>
              <Input
                type="number"
                min={0}
                placeholder={form.currency === 'USD' ? '예: 500' : '예: 500000'}
                value={form.billed}
                onChange={e => set('billed', e.target.value)}
              />
            </div>
            {form.billed && Number(form.billed) > 0 && (
              <p className="mt-1 text-[11px] font-medium">
                {formatCurrency(Number(form.billed), form.currency)}
              </p>
            )}
            <p className="text-[10px] text-muted-foreground mt-1">세일즈한 서비스 금액. 재무 · 서비스관리에서 수금 처리됩니다.</p>
          </div>
          {/* 환불 (기존 항목만) */}
          {item && (
            <div>
              <Label className="text-xs">환불</Label>
              {isRefundCompleted ? (
                <div className="mt-1 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                  환불완료
                  {item.refundAmount != null && <> · <span className="font-mono">{formatCurrency(item.refundAmount, item.currency === 'USD' ? 'USD' : 'KRW')}</span></>}
                  {item.refundDate && <> · {item.refundDate}</>}
                  {item.refundReason && <p className="text-xs text-rose-600 mt-1 whitespace-pre-wrap">사유: {item.refundReason}</p>}
                  <p className="text-[10px] text-rose-400 mt-0.5">재무 담당자가 환불 처리를 완료했습니다.</p>
                </div>
              ) : (
                <>
                  <Select value={form.refund} onValueChange={v => set('refund', v || 'none')}>
                    <SelectTrigger className="mt-1">
                      <span className="text-left">{form.refund === 'requested' ? '환불신청' : '환불 없음'}</span>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">환불 없음</SelectItem>
                      <SelectItem value="requested">환불신청</SelectItem>
                    </SelectContent>
                  </Select>
                  {form.refund === 'requested' && (
                    <Textarea
                      className="mt-2"
                      placeholder="환불 사유·상황을 적어주세요. (재무담당자가 확인합니다) 예: 학부모 개인사정으로 8월 중도 취소 요청, 잔여분 환불 예정"
                      value={form.refundReason}
                      onChange={e => set('refundReason', e.target.value)}
                      rows={3}
                    />
                  )}
                  <p className="text-[10px] text-muted-foreground mt-1">&lsquo;환불신청&rsquo;으로 저장하면 재무(서비스입금관리)에 전달됩니다. 금액 확인·완료 처리는 재무에서 진행되며, 완료되면 여기에 환불액·완료일이 기록됩니다.</p>
                </>
              )}
            </div>
          )}
          {/* 교육 월 + 시기 (같은 라인) */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">교육 월 <span className="text-muted-foreground font-normal">(입금관리 표시)</span></Label>
              <Select value={form.serviceMonth || null} onValueChange={v => set('serviceMonth', v)}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="선택" /></SelectTrigger>
                <SelectContent>
                  {SERVICE_MONTH_OPTIONS.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">{t('student360.season')}</Label>
              <Select
                value={form.season || null}
                onValueChange={v => set('season', v === NONE_OPTION ? '' : v)}
              >
                <SelectTrigger className="mt-1"><SelectValue placeholder="—" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_OPTION}>— 없음</SelectItem>
                  {SEASON_OPTIONS.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label className="text-xs">{t('student360.period')}</Label>
            <div className="grid grid-cols-2 gap-2 mt-1">
              <div>
                <Label className="text-[10px] text-muted-foreground">Start</Label>
                <Input type="date" value={form.periodStart} onChange={e => set('periodStart', e.target.value)} />
              </div>
              <div>
                <Label className="text-[10px] text-muted-foreground">End</Label>
                <Input type="date" value={form.periodEnd} onChange={e => set('periodEnd', e.target.value)} />
              </div>
            </div>
          </div>
          {/* 특이사항 */}
          <div>
            <Label className="text-xs">{t('student360.specialRequestLabel')}</Label>
            <Textarea
              className="mt-1"
              placeholder={t('student360.specialRequestPlaceholder')}
              value={form.notes}
              onChange={e => set('notes', e.target.value)}
              rows={3}
            />
          </div>
          {/* Sales Contributor 1 */}
          <div>
            <Label className="text-xs">Sales Contributor 1</Label>
            <Select
              value={form.salesContributor1 || null}
              onValueChange={v => set('salesContributor1', v === NONE_OPTION ? '' : v)}
            >
              <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_OPTION}>— 없음</SelectItem>
                {consultantPool.map(c => (
                  <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {/* Sales Contributor 2 */}
          <div>
            <Label className="text-xs">Sales Contributor 2</Label>
            <Select
              value={form.salesContributor2 || null}
              onValueChange={v => set('salesContributor2', v === NONE_OPTION ? '' : v)}
            >
              <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_OPTION}>— 없음</SelectItem>
                {consultantPool.map(c => (
                  <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>{t('common.cancel')}</Button>
          <Button onClick={submit}>{t('common.save')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ────────────────────────── Portal Links ──────────────────────────
function PortalLinksSection({ studentId, studentName, createdBy, canEdit }: {
  studentId: string
  studentName: string
  createdBy?: string
  canEdit: boolean
}) {
  const t = useT()
  const { data: tokens = [], isLoading } = usePortalTokens(studentId)
  const createToken = useCreatePortalToken()
  const toggleToken = useTogglePortalToken()
  const deleteToken = useDeletePortalToken()
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const baseUrl = window.location.origin

  const handleCreate = () => {
    if (!canEdit) return
    createToken.mutate({
      studentId,
      label: `${studentName} ${t('portal.parentLink')}`,
      createdBy,
    })
  }

  const handleCopy = (token: string, id: string) => {
    navigator.clipboard.writeText(`${baseUrl}/portal/${token}`)
    setCopiedId(id)
    setTimeout(() => setCopiedId(null), 2000)
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2 text-base">
          <Link2 className="size-5 text-primary" />
          {t('portal.clientLinks')}
          <span className="text-muted-foreground font-normal">({tokens.length})</span>
        </CardTitle>
        {canEdit && (
          <Button
            size="sm" variant="outline"
            onClick={handleCreate}
            disabled={createToken.isPending}
          >
            <Plus className="size-4 mr-1" />
            {t('portal.generateLink')}
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-2">
        {isLoading && <p className="text-sm text-muted-foreground">{t('common.loading')}</p>}
        {!isLoading && tokens.length === 0 && (
          <p className="text-sm text-muted-foreground">{t('portal.noLinks')}</p>
        )}
        {tokens.map((tk) => {
          const url = `${baseUrl}/portal/${tk.token}`
          const isCopied = copiedId === tk.id
          return (
            <div
              key={tk.id}
              className={`rounded-lg border p-3 ${tk.isActive ? '' : 'opacity-50 bg-gray-50'}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    {tk.label && <span className="text-sm font-medium">{tk.label}</span>}
                    <Badge variant="outline" className={tk.isActive ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-gray-100 text-gray-500'}>
                      {tk.isActive ? t('portal.active') : t('portal.inactive')}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <code className="text-xs text-muted-foreground bg-gray-100 px-2 py-0.5 rounded truncate max-w-[300px]">
                      {url}
                    </code>
                  </div>
                  <div className="text-[10px] text-muted-foreground mt-1">
                    {t('portal.createdAt')}: {new Date(tk.createdAt).toLocaleDateString('ko-KR')}
                    {tk.expiresAt && ` · ${t('portal.expiresAt')}: ${new Date(tk.expiresAt).toLocaleDateString('ko-KR')}`}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    size="sm" variant="ghost"
                    onClick={() => handleCopy(tk.token, tk.id)}
                    title={t('portal.copyLink')}
                  >
                    {isCopied ? <Check className="size-4 text-emerald-500" /> : <Copy className="size-4" />}
                  </Button>
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center h-8 w-8 rounded-md hover:bg-gray-100 transition-colors"
                    title={t('portal.openLink')}
                  >
                    <ExternalLink className="size-4 text-muted-foreground" />
                  </a>
                  {canEdit && (
                    <Button
                      size="sm" variant="ghost"
                      onClick={() => { if (!canEdit) return; toggleToken.mutate({ id: tk.id, studentId, isActive: !tk.isActive }) }}
                      title={tk.isActive ? t('portal.deactivate') : t('portal.activate')}
                    >
                      <Power className={`size-4 ${tk.isActive ? 'text-emerald-500' : 'text-gray-400'}`} />
                    </Button>
                  )}
                  {canEdit && (
                    <Button
                      size="sm" variant="ghost"
                      onClick={() => {
                        if (!canEdit) return
                        if (confirm(t('portal.confirmDelete'))) {
                          deleteToken.mutate({ id: tk.id, studentId })
                        }
                      }}
                    >
                      <Trash2 className="size-4 text-red-400" />
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}

// ────────────────────────── Issue Report ──────────────────────────
function IssueReportSection({ studentId, studentName, userId, userName, isAdmin, canEdit }: {
  studentId: string
  studentName: string
  userId?: string
  userName?: string
  isAdmin: boolean
  canEdit: boolean
}) {
  const { data: issues = [] } = useIssueReports(studentId)
  const createIssue = useCreateIssueReport()
  const updateIssue = useUpdateIssueReport()
  const deleteIssue = useDeleteIssueReport()
  const [expanded, setExpanded] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const today = new Date().toISOString().slice(0, 10)
  const [form, setForm] = useState({ date: today, content: '', isPrivate: false })

  const hasPrivate = issues.some((i) => i.isPrivate)

  const submit = () => {
    if (!form.content.trim()) return
    createIssue.mutate(
      { studentId, studentName, reportDate: form.date, content: form.content.trim(), isPrivate: form.isPrivate, createdBy: userId, authorName: userName },
      { onSuccess: () => { setForm({ date: today, content: '', isPrivate: false }); setShowForm(false) } },
    )
  }

  return (
    <Card className="border-rose-200">
      <CardHeader className="py-3 cursor-pointer select-none" onClick={() => setExpanded((v) => !v)}>
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <Flag className="size-4 text-rose-500" />
            Issue Report
            <span className="text-muted-foreground font-normal text-sm">({issues.length})</span>
            {hasPrivate && <Lock className="size-3.5 text-amber-500" />}
          </CardTitle>
          <Button size="sm" variant="ghost" className="size-7" onClick={(e) => { e.stopPropagation(); setExpanded((v) => !v) }}>
            {expanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
          </Button>
        </div>
      </CardHeader>
      {expanded && (
        <CardContent className="space-y-3 pt-0">
          {canEdit && (showForm ? (
            <div className="rounded-md border p-3 space-y-2 bg-muted/30">
              <div className="flex items-center gap-2">
                <input type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} className="h-8 rounded-md border px-2 text-sm bg-background" />
                <label className="flex items-center gap-1.5 text-sm ml-auto cursor-pointer">
                  {form.isPrivate ? <Lock className="size-3.5 text-amber-500" /> : <Unlock className="size-3.5 text-muted-foreground" />}
                  비공개
                  <Switch checked={form.isPrivate} onCheckedChange={(v) => setForm((f) => ({ ...f, isPrivate: v }))} />
                </label>
              </div>
              <Textarea value={form.content} onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))} placeholder="이슈 내용을 입력하세요..." rows={3} className="text-sm" />
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={() => setShowForm(false)}>취소</Button>
                <Button size="sm" onClick={submit} disabled={!form.content.trim() || createIssue.isPending}>등록</Button>
              </div>
            </div>
          ) : (
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setShowForm(true)}>
              <Plus className="size-3.5" /> 이슈 추가
            </Button>
          ))}

          {issues.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">등록된 이슈가 없습니다.</p>
          ) : (
            <div className="space-y-2">
              {issues.map((issue) => (
                <IssueReportItem
                  key={issue.id} issue={issue} studentId={studentId}
                  userId={userId} userName={userName} isAdmin={isAdmin} canEdit={canEdit}
                  onToggleLock={() => updateIssue.mutate({ id: issue.id, studentId, isPrivate: !issue.isPrivate })}
                  onDelete={() => { if (confirm('이 이슈를 삭제할까요?')) deleteIssue.mutate({ id: issue.id, studentId }) }}
                />
              ))}
            </div>
          )}
        </CardContent>
      )}
    </Card>
  )
}

function IssueReportItem({ issue, studentId, userId, userName, isAdmin, canEdit, onToggleLock, onDelete }: {
  issue: IssueReport
  studentId: string
  userId?: string
  userName?: string
  isAdmin: boolean
  canEdit: boolean
  onToggleLock: () => void
  onDelete: () => void
}) {
  const createComment = useCreateIssueComment()
  const deleteComment = useDeleteIssueComment()
  const [comment, setComment] = useState('')
  const canModify = isAdmin || issue.createdBy === userId

  const submitComment = () => {
    if (!comment.trim()) return
    createComment.mutate(
      { issueId: issue.id, studentId, content: comment.trim(), createdBy: userId, authorName: userName },
      { onSuccess: () => setComment('') },
    )
  }

  return (
    <div className="rounded-md border p-3 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
            <span>{issue.reportDate}</span>
            {issue.authorName && <span>· {issue.authorName}</span>}
            {issue.isPrivate && (
              <span className="inline-flex items-center gap-0.5 text-amber-600"><Lock className="size-3" /> 비공개</span>
            )}
          </div>
          <p className="text-sm whitespace-pre-wrap break-words">{issue.content}</p>
        </div>
        {canModify && (
          <div className="flex items-center gap-0.5 shrink-0">
            <Button size="sm" variant="ghost" className="size-6" title={issue.isPrivate ? '공개로 전환' : '비공개로 전환'} onClick={onToggleLock}>
              {issue.isPrivate ? <Lock className="size-3.5 text-amber-500" /> : <Unlock className="size-3.5 text-muted-foreground" />}
            </Button>
            <Button size="sm" variant="ghost" className="size-6" onClick={onDelete}>
              <Trash2 className="size-3.5 text-red-400" />
            </Button>
          </div>
        )}
      </div>

      {issue.comments.length > 0 && (
        <div className="pl-3 border-l-2 border-muted space-y-1.5 mt-2">
          {issue.comments.map((c) => (
            <div key={c.id} className="flex items-start justify-between gap-2 group">
              <div className="text-xs min-w-0">
                <span className="font-medium">{c.authorName || '—'}</span>
                <span className="text-muted-foreground ml-1.5">{new Date(c.createdAt).toLocaleDateString('ko-KR')}</span>
                <p className="text-sm whitespace-pre-wrap break-words mt-0.5">{c.content}</p>
              </div>
              {(isAdmin || c.createdBy === userId) && (
                <Button size="sm" variant="ghost" className="size-5 shrink-0 opacity-0 group-hover:opacity-100" onClick={() => deleteComment.mutate({ id: c.id, studentId })}>
                  <Trash2 className="size-3 text-red-400" />
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      {canEdit && (
        <div className="flex items-center gap-1.5 pt-1">
          <MessageSquare className="size-3.5 text-muted-foreground shrink-0" />
          <Input
            value={comment} onChange={(e) => setComment(e.target.value)} placeholder="피드백/솔루션 댓글..."
            className="h-8 text-sm"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitComment() } }}
          />
          <Button size="sm" variant="ghost" className="size-8 shrink-0" onClick={submitComment} disabled={!comment.trim() || createComment.isPending}>
            <Send className="size-4" />
          </Button>
        </div>
      )}
    </div>
  )
}

// ────────────────────────── 분류 2×2 ──────────────────────────
/**
 * 서비스 종류(세로) × 비용(가로) 네 칸.
 *
 * 칸을 누르면 그 조합만, 줄·칸 머리를 누르면 그 축 전부를 본다. 같은 것을 다시
 * 누르면 풀린다 — 한번 좁히면 못 돌아가는 화면은 결국 안 쓰게 된다.
 */
function ServiceTypePanel({ kinds, breakdown, filter, onChange, noContractCount, noContractOnly, onToggleNoContract }: {
  /**
   * 이 화면에 실제로 있는 서비스 종류. 화면이 한 종류만 맡으면 줄이 하나뿐이라
   * 세로축이 의미가 없어진다 — 그때는 '계' 줄도 빼서 같은 숫자를 두 번 안 적는다.
   */
  kinds: ServiceKind[]
  breakdown: ServiceBreakdown
  filter: ServiceFilter
  onChange: (f: ServiceFilter) => void
  /** 유료 원서 학생 중 계약관리에 등록이 안 된 사람 수 — 받을 돈이 아무 데도 안 잡힌 건 */
  noContractCount: number
  noContractOnly: boolean
  onToggleNoContract: () => void
}) {
  const b = breakdown
  const on = (a: ServiceFilter, want: ServiceFilter) => a.kind === want.kind && a.cost === want.cost
  const cell = (kind: ServiceKind | 'all', cost: ServiceFilter['cost'], n: number, label?: string) => {
    const want: ServiceFilter = { kind, cost }
    const active = on(filter, want)
    return (
      <button
        type="button"
        disabled={n === 0 && !active}
        onClick={() => onChange(active ? NO_SERVICE_FILTER : want)}
        className={`rounded-md border px-1 py-1 text-center transition-colors disabled:opacity-40 ${
          active ? 'border-gray-900 bg-white font-semibold text-gray-900' : 'text-gray-600 hover:bg-gray-50'
        }`}
        title={n === 0 ? '해당 학생 없음' : `${label || ''} ${n}명만 보기`}
      >
        <span className="tabular-nums">{n}</span>
      </button>
    )
  }

  return (
    <div className="mb-2 rounded-lg border p-2 text-[11px]">
      <div className="grid grid-cols-[auto_1fr_1fr_1fr] gap-1">
        <span />
        <span className="text-center font-medium text-gray-500">서비스</span>
        <span className="text-center font-medium text-gray-500">장학</span>
        <span className="text-center font-medium text-gray-500">계</span>

        {kinds.includes('consulting') && (
          <>
            <span className="self-center pr-1 font-medium text-gray-600">컨설팅</span>
            {cell('consulting', 'paid', b.cells['consulting-paid'], '서비스 컨설팅')}
            {cell('consulting', 'scholarship', b.cells['consulting-scholarship'], '장학 컨설팅')}
            {cell('consulting', 'all', b.byKind.consulting, '컨설팅')}
          </>
        )}

        {kinds.includes('application') && (
          <>
            <span className="self-center pr-1 font-medium text-gray-600">📝 원서</span>
            {cell('application', 'paid', b.cells['application-paid'], '서비스 원서서비스')}
            {cell('application', 'scholarship', b.cells['application-scholarship'], '장학 원서서비스')}
            {cell('application', 'all', b.byKind.application, '원서서비스')}
          </>
        )}

        {kinds.length > 1 && (
          <>
            <span className="self-center pr-1 font-medium text-gray-500">계</span>
            {cell('all', 'paid', b.paid, '서비스')}
            {cell('all', 'scholarship', b.scholarship, '장학')}
            <span className="self-center text-center font-semibold tabular-nums text-gray-700">{b.total}</span>
          </>
        )}
      </div>
      {isFiltering(filter) && (
        <button
          type="button"
          onClick={() => onChange(NO_SERVICE_FILTER)}
          className="mt-1.5 w-full rounded-md border border-gray-900 bg-white py-1 font-semibold text-gray-900"
        >
          {serviceFilterLabel(filter)} 만 보는 중 ✕
        </button>
      )}
      {/* 유료 원서 학생인데 계약이 없다 = 에디터에게 나갈 돈만 잡히고 받을 돈이 안 잡힌 건.
          숫자만 보여 주면 누구인지 찾느라 전부 눌러 봐야 하니 바로 걸러 보게 한다. */}
      {(noContractCount > 0 || noContractOnly) && (
        <button
          type="button"
          onClick={onToggleNoContract}
          className={`mt-1.5 w-full rounded-md border py-1 font-medium transition-colors ${
            noContractOnly
              ? 'border-amber-600 bg-white font-semibold text-amber-800'
              : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
          }`}
          title="원서서비스 학생인데 계약관리에 등록이 없습니다 — 매출·수금에 안 잡힙니다"
        >
          ⚠ 계약 미등록 원서 {noContractCount}명{noContractOnly ? ' 만 보는 중 ✕' : ''}
        </button>
      )}
    </div>
  )
}

// ────────────────────────── Student create/edit dialog ──────────────────────────
function StudentDialog({ student, trigger, onSaved, createdBy, canEdit, defaultServiceType }: {
  student?: ServiceStudent
  trigger: ReactNode
  onSaved?: (s: ServiceStudent) => void
  createdBy?: string
  canEdit: boolean
  /**
   * 새 학생의 「받는 서비스」 기본값 — 지금 보고 있는 화면 몫으로 맞춰 둔다.
   * 원서 현황에서 추가한 학생이 컨설팅으로 저장돼 Student 360 으로 사라지면,
   * 방금 적은 사람이 어디 갔는지부터 찾아야 한다.
   */
  defaultServiceType?: ServiceKind
}) {
  const t = useT()
  const consultantPool = useConsultantPool()
  const consultantName = useConsultantName()
  const essayEditorOptions = useEssayEditorOptions()
  const [open, setOpen] = useState(false)
  const create = useCreateServiceStudent()
  const update = useUpdateServiceStudent()
  const buildForm = () => ({
    name: student?.name || '',
    koreanName: student?.koreanName || '',
    email: student?.email || '',
    parentEmail: student?.parentEmail || '',
    nationality: student?.nationality || '',
    parentName: student?.parentName || '',
    parentPhone: student?.parentPhone || '',
    contact: student?.contact || '',
    region: student?.region || '',
    grade: student?.grade || '',
    school: student?.school || '',
    assignedConsultant: student?.assignedConsultant || '',
    essayEditor: student?.essayEditor || '',
    majors: student?.majors || '',
    majorTrack: student?.majorTrack || '',
    majorDetail: student?.majorDetail || '',
    majorIsOther: !!(student?.majorDetail && !majorsForTrack(student?.majorTrack).includes(student.majorDetail)),
    contractType: student?.contractType || '',
    applicationCount: student?.applicationCount ? String(student.applicationCount) : '',
    additionalServices: student?.additionalServices || '',
    communicationPlatform: student?.communicationPlatform || '',
    preferredLanguage: student?.preferredLanguage || '',
    birthDate: student?.birthDate || '',
    startDate: student?.startDate || '',
    endDate: student?.endDate || '',
    status: student?.status || '',
    scholarship: !!student?.scholarship,
    serviceType: (student ? serviceKindOf(student) : defaultServiceType || 'consulting') as ServiceKind,
    notes: student?.notes || '',
    acceptedUni: student?.acceptedUni || '',
    address: student?.address || '',
    scheduleWeek: student?.regularMeetingSchedule?.split('|')[0] || '',
    scheduleDay: student?.regularMeetingSchedule?.split('|')[1] || '',
    scheduleTime: student?.regularMeetingSchedule?.split('|')[2] || '',
  })
  const [form, setForm] = useState(buildForm)

  // Reset to a clean form (or the student's values) every time the dialog opens
  useEffect(() => { if (open) setForm(buildForm()) }, [open])

  const set = (k: keyof typeof form, v: string | null) => setForm(f => ({ ...f, [k]: v ?? '' }))

  const submit = () => {
    if (!canEdit) return
    if (!form.name.trim()) return
    const payload = {
      name: form.name.trim(),
      koreanName: form.koreanName || undefined,
      email: form.email || undefined,
      parentEmail: form.parentEmail || undefined,
      nationality: form.nationality || undefined,
      parentName: form.parentName || undefined,
      parentPhone: form.parentPhone || undefined,
      contact: form.contact || undefined,
      region: form.region || undefined,
      grade: form.grade || undefined,
      school: form.school || undefined,
      assignedConsultant: form.assignedConsultant,
      essayEditor: form.essayEditor || undefined,
      majors: form.majors || undefined,
      majorTrack: form.majorTrack || undefined,
      majorDetail: form.majorDetail || undefined,
      contractType: form.contractType,   // 빈 문자열도 그대로 보낸다 — 지우기가 되게
      applicationCount: form.applicationCount ? Number(form.applicationCount) : undefined,
      serviceType: form.serviceType,
      additionalServices: form.additionalServices || undefined,
      communicationPlatform: form.communicationPlatform || undefined,
      preferredLanguage: form.preferredLanguage || undefined,
      birthDate: form.birthDate || undefined,
      startDate: form.startDate || undefined,
      endDate: form.endDate || undefined,
      status: form.status || undefined,
      scholarship: form.scholarship,
      notes: form.notes || undefined,
      acceptedUni: form.acceptedUni || undefined,
      address: form.address || undefined,
      regularMeetingSchedule: (form.scheduleWeek && form.scheduleDay && form.scheduleTime)
        ? `${form.scheduleWeek}|${form.scheduleDay}|${form.scheduleTime}`
        : undefined,
    }
    if (student) {
      /**
       * 담당 컨설턴트를 이 창에서 바꿔도 변경 이력을 남긴다.
       *
       * 종전에는 [+ 변경] 버튼만 이력을 적었고, 이 창에서 바꾸면 이력의 끝이 옛
       * 담당자에 머물렀다. 관리비는 '지금 담당자'가 아니라 '그 미팅 날짜에 맡고
       * 있던 사람'(consultantAtDate)에게 가므로, 이력이 어긋나면 그 뒤의 모든
       * 미팅이 옛 담당자 앞으로 잡힌다 — 새 담당자의 청구 목록에서는 그 학생이
       * 통째로 사라진다. 조용히 어긋나므로 아무도 모른 채 몇 달이 지난다.
       */
      const changed = (payload.assignedConsultant || '') !== (student.assignedConsultant || '')
      const withHistory = changed
        ? {
            consultantHistory: [
              ...(student.consultantHistory || []),
              {
                from: student.assignedConsultant || undefined,
                to: payload.assignedConsultant,
                date: new Date().toISOString().slice(0, 10),
              },
            ],
          }
        : {}
      update.mutate({ id: student.id, ...payload, ...withHistory }, { onSuccess: () => setOpen(false), onError: reportSaveError })
    } else {
      create.mutate({ ...payload, createdBy }, {
        onSuccess: (s) => { setOpen(false); onSaved?.(s) },
        onError: reportSaveError,
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <span onClick={() => setOpen(true)}>{trigger}</span>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{student ? t('student360.editStudent') : t('student360.newStudent')}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3 max-h-[60vh] overflow-y-auto pr-1">
          {/* 분류를 맨 위에서 고른다 — 아래 칸의 구성이 여기서 갈리므로,
              뒤에 두면 다 적고 난 뒤에 칸이 사라지거나 나타난다. */}
          <div className="col-span-2 rounded-lg border border-input p-2.5">
            <Label className="text-xs font-medium">받는 서비스</Label>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {(['consulting', 'application'] as ServiceKind[]).map(k => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setForm(f => ({ ...f, serviceType: k }))}
                  className={`rounded-md border py-1.5 text-xs transition-colors ${
                    form.serviceType === k
                      ? 'border-gray-900 bg-white font-semibold text-gray-900'
                      : 'text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  {k === 'application' ? '📝 ' : ''}{SERVICE_KIND_LABEL[k]}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">
              {form.serviceType === 'application'
                ? '원서만 맡는 학생입니다. 정기 미팅·관리지수를 쓰지 않으므로 담당 컨설턴트·계약 유형·미팅 일정은 묻지 않습니다. 계약서 없이 추가하셔도 됩니다.'
                : '정기 미팅을 포함한 컨설팅을 받는 학생입니다.'}
            </p>
            <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
              장학생 여부는 아래에서 따로 고릅니다 — <b>장학생이면서 원서만</b> 하는 경우도 있어 둘을 따로 둡니다.
            </p>
          </div>
          <LabeledInput label={`${t('student360.name')} *`} value={form.name} onChange={v => set('name', v)} />
          <LabeledInput label={t('student360.koreanName')} value={form.koreanName} onChange={v => set('koreanName', v)} />
          <LabeledInput label="생일 (Birthday)" value={form.birthDate} onChange={v => set('birthDate', v)} type="date" />
          <LabeledInput label={t('student360.email')} value={form.email} onChange={v => set('email', v)} />
          <LabeledInput label={t('student360.parentEmail')} value={form.parentEmail} onChange={v => set('parentEmail', v)} />
          <LabeledInput label={t('student360.contact')} value={form.contact} onChange={v => set('contact', v)} />
          <LabeledInput label={t('student360.parentName')} value={form.parentName} onChange={v => set('parentName', v)} />
          <LabeledInput label={t('student360.parentPhone')} value={form.parentPhone} onChange={v => set('parentPhone', v)} />
          <LabeledInput label={t('student360.nationality')} value={form.nationality} onChange={v => set('nationality', v)} />
          <LabeledInput label={t('student360.region')} value={form.region} onChange={v => set('region', v)} />
          <LabeledInput label={t('student360.grade')} value={form.grade} onChange={v => set('grade', v)} />
          <LabeledInput label={t('student360.school')} value={form.school} onChange={v => set('school', v)} />
          {form.serviceType !== 'application' && (
          <div>
            <Label className="text-xs">{t('student360.consultant')}</Label>
            <select value={form.assignedConsultant} onChange={e => set('assignedConsultant', e.target.value)}
              className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50">
              <option value="">—</option>
              {consultantPool.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              {form.assignedConsultant && !consultantPool.some(c => c.id === form.assignedConsultant) && (
                <option value={form.assignedConsultant}>{consultantName(form.assignedConsultant)}</option>
              )}
            </select>
          </div>
          )}
          <div>
            <Label className="text-xs">{t('student360.essayEditor')}</Label>
            <select value={form.essayEditor} onChange={e => set('essayEditor', e.target.value)}
              className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50">
              <option value="">{t('student360.unassigned')}</option>
              {essayEditorOptions.map(e => <option key={e} value={e}>{e}</option>)}
            </select>
          </div>
          {/* 희망전공을 먼저 고르면 계열이 따라온다.
              종전에는 계열을 골라야 전공 칸이 열려, 'Psychology 가 사회과학인가
              생명과학인가' 를 알아야 전공을 적을 수 있었다. 그래서 옆의 자유 입력
              칸에 손으로 적는 일이 생겼고(Phsycology 같은 오타), 전공별로 묶이지
              않았다. 이제 전공 목록은 계열과 무관한 알파벳순 한 벌이다. */}
          <div className="col-span-2 grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">{t('student360.majorDetail')}</Label>
              <select
                value={form.majorIsOther ? OTHER_MAJOR : form.majorDetail}
                onChange={e => {
                  const v = e.target.value
                  if (v === OTHER_MAJOR) { setForm(f => ({ ...f, majorIsOther: true, majorDetail: '' })); return }
                  // 전공을 고르면 계열은 저절로 — 사람이 둘을 맞출 일이 없다
                  setForm(f => ({ ...f, majorIsOther: false, majorDetail: v, majorTrack: trackOfMajor(v) || f.majorTrack }))
                }}
                className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50">
                <option value="">—</option>
                {ALL_MAJORS.map(mj => <option key={mj} value={mj}>{mj}</option>)}
                <option value={OTHER_MAJOR}>Other (직접 입력)</option>
              </select>
              {form.majorIsOther && (
                <Input className="h-9 mt-1" placeholder={t('student360.majorDetailOther')} value={form.majorDetail} onChange={e => setForm(f => ({ ...f, majorDetail: e.target.value }))} />
              )}
            </div>
            <div>
              <Label className="text-xs">{t('student360.majorTrack')}</Label>
              <select value={form.majorTrack} onChange={e => setForm(f => ({ ...f, majorTrack: e.target.value }))}
                className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50">
                <option value="">—</option>
                {MAJOR_TRACKS.map(tr => <option key={tr.key} value={tr.key}>{tr.label}</option>)}
              </select>
              <p className="mt-1 text-[11px] text-muted-foreground">전공을 고르면 자동으로 채워집니다</p>
            </div>
          </div>
          <LabeledInput label={t('student360.majors')} value={form.majors} onChange={v => set('majors', v)} />
          {form.serviceType !== 'application' && (
            <LabeledInput label={t('student360.contractType')} value={form.contractType} onChange={v => set('contractType', v)} />
          )}
          <LabeledInput label={t('student360.applicationCount')} value={form.applicationCount} onChange={v => set('applicationCount', v)} />
          <div className="col-span-2">
            <LabeledInput label={t('student360.additionalServices')} value={form.additionalServices} onChange={v => set('additionalServices', v)} />
          </div>
          {/* 장학생: 계약이 없는 것이 정상임을 표시 → 주간보고서 대조에서 '계약 누락'으로 잡히지 않는다 */}
          <div className="col-span-2 rounded-lg border border-input px-3 py-2.5">
            <div className="flex items-center justify-between gap-3">
              <Label className="text-xs font-medium">{t('student360.scholarshipLabel')}</Label>
              <Switch checked={form.scholarship} onCheckedChange={v => setForm(f => ({ ...f, scholarship: v }))} />
            </div>
            <p className="text-[11px] text-muted-foreground mt-1 leading-snug">{t('student360.scholarshipDesc')}</p>
          </div>
          <div>
            <Label className="text-xs">{t('student360.status')}</Label>
            <select value={form.status || 'active'} onChange={e => set('status', e.target.value || 'active')}
              className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50">
              {STUDENT_STATUS_OPTIONS.map(o => (
                <option key={o.value} value={o.value}>{t(o.labelKey)}</option>
              ))}
              {form.status && !STUDENT_STATUS_OPTIONS.some(o => o.value === form.status) && (
                <option value={form.status}>{form.status}</option>
              )}
            </select>
          </div>
          <LabeledInput label={t('student360.acceptedUni')} value={form.acceptedUni} onChange={v => set('acceptedUni', v)} />
          <div>
            <Label className="text-xs">{t('student360.commPlatform')}</Label>
            <Select value={form.communicationPlatform} onValueChange={v => set('communicationPlatform', v)}>
              <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent>
                {COMM_PLATFORMS.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">{t('student360.preferredLanguage')}</Label>
            <Select value={form.preferredLanguage} onValueChange={v => set('preferredLanguage', v)}>
              <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent>
                {(['Korean', 'English', 'Both'] as const).map(l => <SelectItem key={l} value={l}>{l}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="col-span-2 grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">{t('student360.startDate')}</Label>
              <Input type="date" value={form.startDate} onChange={e => set('startDate', e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">{t('student360.endDate')}</Label>
              <Input type="date" value={form.endDate} onChange={e => set('endDate', e.target.value)} />
            </div>
          </div>
          <div className="col-span-2">
            <Label className="text-xs">{t('student360.address')}</Label>
            <Input value={form.address} onChange={e => set('address', e.target.value)} />
          </div>
          {form.serviceType !== 'application' && (
          <div className="col-span-2">
            <Label className="text-xs">{t('student360.regularMeetingSchedule')}</Label>
            <div className="grid grid-cols-3 gap-2 mt-1">
              <Select value={form.scheduleWeek} onValueChange={v => set('scheduleWeek', v)}>
                <SelectTrigger><SelectValue placeholder={t('student360.weekPlaceholder')} /></SelectTrigger>
                <SelectContent>
                  {WEEK_PATTERNS.map(wp => (
                    <SelectItem key={wp.value} value={wp.value}>{wp.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={form.scheduleDay} onValueChange={v => set('scheduleDay', v)}>
                <SelectTrigger><SelectValue placeholder={t('student360.dayPlaceholder')} /></SelectTrigger>
                <SelectContent>
                  {DAYS_OF_WEEK.map(d => (
                    <SelectItem key={d} value={d}>{d}요일</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={form.scheduleTime} onValueChange={v => set('scheduleTime', v)}>
                <SelectTrigger><SelectValue placeholder={t('student360.timePlaceholder')} /></SelectTrigger>
                <SelectContent>
                  {TIME_OPTIONS.map(tm => (
                    <SelectItem key={tm} value={tm}>{tm}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          )}
          <div className="col-span-2">
            <Label className="text-xs">{t('student360.notes')}</Label>
            <Textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={3} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>{t('common.cancel')}</Button>
          <Button onClick={submit} disabled={!form.name.trim()}>{t('common.save')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function LabeledInput({ label, value, onChange, type }: { label: string; value: string; onChange: (v: string) => void; type?: string }) {
  return (
    <div>
      <Label className="text-xs">{label}</Label>
      <Input type={type} value={value} onChange={e => onChange(e.target.value)} />
    </div>
  )
}

// ─────────────────── Mentor Support (학습코칭 + 전공별) ───────────────────
const wonKR = (n: number) => `₩${n.toLocaleString('ko-KR')}`
const mentorFullName = (m?: Pick<Mentor, 'koreanName' | 'englishName'> | null) =>
  m ? ([m.koreanName, m.englishName].filter(Boolean).join(' ') || '멘토') : '—'

function CoachingSection({ studentId, createdBy, canEdit, restrictMentorId }: {
  studentId: string; createdBy?: string; canEdit: boolean; restrictMentorId?: string
}) {
  const { data: mentors = [] } = useMentors()
  const { data: allItems = [] } = useStudentCoaching(studentId)
  const [expanded, setExpanded] = useState(!!restrictMentorId)

  const mentorById = useMemo(() => new Map(mentors.map(m => [m.id, m])), [mentors])
  const typeOf = (c: StudentCoaching) => mentorById.get(c.mentorId || '')?.type || 'coaching'

  let coachingItems = allItems.filter(c => typeOf(c) === 'coaching')
  let majorItems = allItems.filter(c => typeOf(c) === 'major')
  if (restrictMentorId) {
    coachingItems = coachingItems.filter(c => c.mentorId === restrictMentorId)
    majorItems = majorItems.filter(c => c.mentorId === restrictMentorId)
  }
  const count = coachingItems.length + majorItems.length
  const coachingPool = mentors.filter(m => m.type === 'coaching')
  const majorPool = mentors.filter(m => m.type === 'major')
  const showAdd = canEdit && !restrictMentorId   // 멘토 본인 화면에서는 배정 CRUD 숨김

  return (
    <Card className="border-emerald-200">
      <CardHeader className="bg-emerald-50/40 rounded-t-xl py-3 cursor-pointer select-none" onClick={() => setExpanded(v => !v)}>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-base">
            <Compass className="size-5 text-emerald-600" />
            Mentor Support <span className="text-muted-foreground font-normal">({count})</span>
          </CardTitle>
          <Button size="sm" variant="ghost" className="size-7" onClick={(e) => { e.stopPropagation(); setExpanded(v => !v) }}>
            {expanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
          </Button>
        </div>
      </CardHeader>
      {expanded && (
      <CardContent className="space-y-5 pt-0">
        <LearningCoachBlock studentId={studentId} createdBy={createdBy} items={coachingItems} pool={coachingPool} mentorById={mentorById} showAdd={showAdd} />
        <MajorMentorBlock studentId={studentId} createdBy={createdBy} items={majorItems} pool={majorPool} mentorById={mentorById} showAdd={showAdd} canLogSessions={canEdit || !!restrictMentorId} />
      </CardContent>
      )}
    </Card>
  )
}

// ── 학습코칭 멘토 (월 300,000원/학생) ──
function LearningCoachBlock({ studentId, createdBy, items, pool, mentorById, showAdd }: {
  studentId: string; createdBy?: string; items: StudentCoaching[]; pool: Mentor[]; mentorById: Map<string, Mentor>; showAdd: boolean
}) {
  const upsert = useUpsertCoaching()
  const del = useDeleteCoaching()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState({ mentorId: '', startDate: '', schedule: '', fieldNotes: '' })
  const reset = () => { setEditingId(null); setForm({ mentorId: '', startDate: '', schedule: '', fieldNotes: '' }) }
  const startEdit = (c: StudentCoaching) => { setEditingId(c.id); setForm({ mentorId: c.mentorId || '', startDate: c.startDate || '', schedule: c.schedule || '', fieldNotes: c.fieldNotes || '' }) }
  const save = () => {
    if (!form.mentorId && !form.schedule && !form.fieldNotes) return
    upsert.mutate({ id: editingId || undefined, studentId, mentorId: form.mentorId || undefined, startDate: form.startDate || undefined, schedule: form.schedule || undefined, fieldNotes: form.fieldNotes || undefined, createdBy }, { onSuccess: reset })
  }

  return (
    <div className="space-y-2">
      <div className="text-sm font-semibold text-emerald-800">학습코칭 멘토 <span className="font-normal text-xs text-muted-foreground">· 월 {wonKR(COACHING_MONTHLY)}/학생</span></div>
      {items.length === 0 && <p className="text-sm text-muted-foreground">배정된 학습코칭 멘토가 없습니다.</p>}
      {items.map(c => (
        <div key={c.id} className="rounded-lg border border-emerald-100 bg-emerald-50/30 p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-medium flex-wrap">
              <span>{mentorFullName(mentorById.get(c.mentorId || ''))}</span>
              {c.startDate && <Badge variant="outline">시작 {c.startDate}</Badge>}
              {c.schedule && <Badge variant="outline" className="text-emerald-700 border-emerald-200 bg-emerald-50">{c.schedule}</Badge>}
            </div>
            {showAdd && (
              <div className="flex items-center gap-1">
                <Button size="sm" variant="ghost" onClick={() => startEdit(c)}><Pencil className="size-3.5" /></Button>
                <Button size="sm" variant="ghost" onClick={() => { if (confirm('삭제하시겠습니까?')) del.mutate({ id: c.id, studentId }) }}><Trash2 className="size-3.5" /></Button>
              </div>
            )}
          </div>
          {c.fieldNotes && <p className="text-sm mt-2 whitespace-pre-wrap">{c.fieldNotes}</p>}
        </div>
      ))}
      {showAdd && (
        <div className="rounded-lg border border-dashed p-3 space-y-2">
          <div className="text-xs font-medium text-muted-foreground">{editingId ? '코칭 수정' : '코칭 추가'}</div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label className="text-xs">멘토</Label>
              <select value={form.mentorId} onChange={e => setForm(f => ({ ...f, mentorId: e.target.value }))}
                className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50">
                <option value="">멘토 선택</option>
                {pool.map(m => <option key={m.id} value={m.id}>{mentorFullName(m)}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">시작일</Label>
              <Input type="date" value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))} className="h-9" />
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">코칭 스케줄</Label>
            <Input value={form.schedule} onChange={e => setForm(f => ({ ...f, schedule: e.target.value }))} placeholder="예: 주3회, 월/목/토" className="h-9" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">코칭 분야 (메모)</Label>
            <Textarea value={form.fieldNotes} onChange={e => setForm(f => ({ ...f, fieldNotes: e.target.value }))} rows={2} placeholder="예: AP Calculus 단원평가 대비, 주간 학습계획 점검" className="text-sm" />
          </div>
          <div className="flex justify-end gap-2">
            {editingId && <Button size="sm" variant="outline" onClick={reset}>취소</Button>}
            <Button size="sm" onClick={save} disabled={upsert.isPending}><Plus className="size-3.5 mr-1" />{editingId ? '저장' : '추가'}</Button>
          </div>
        </div>
      )}
    </div>
  )
}

// ── 전공별 멘토 (회당 지급 · 세션 로그) ──
function MajorMentorBlock({ studentId, createdBy, items, pool, mentorById, showAdd, canLogSessions }: {
  studentId: string; createdBy?: string; items: StudentCoaching[]; pool: Mentor[]; mentorById: Map<string, Mentor>; showAdd: boolean; canLogSessions: boolean
}) {
  const upsert = useUpsertCoaching()
  const del = useDeleteCoaching()
  const [form, setForm] = useState({ mentorId: '', startDate: '', fieldNotes: '' })
  const reset = () => setForm({ mentorId: '', startDate: '', fieldNotes: '' })
  const save = () => {
    if (!form.mentorId) return
    upsert.mutate({ studentId, mentorId: form.mentorId, startDate: form.startDate || undefined, fieldNotes: form.fieldNotes || undefined, createdBy }, { onSuccess: reset })
  }

  return (
    <div className="space-y-2">
      <div className="text-sm font-semibold text-indigo-800">전공별 멘토 <span className="font-normal text-xs text-muted-foreground">· 회당 지급 (세션 1회 = 등급 단가)</span></div>
      {items.length === 0 && <p className="text-sm text-muted-foreground">배정된 전공별 멘토가 없습니다.</p>}
      {items.map(c => {
        const m = mentorById.get(c.mentorId || '')
        return (
          <div key={c.id} className="rounded-lg border border-indigo-100 bg-indigo-50/30 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-medium flex-wrap">
                <span>{mentorFullName(m)}</span>
                {m?.tier && <Badge variant="outline" className="text-indigo-700 border-indigo-200 bg-indigo-50">{majorTierLabel(m.tier)} · {wonKR(majorTierAmount(m.tier))}/회</Badge>}
                {c.startDate && <Badge variant="outline">코칭일 {c.startDate}</Badge>}
              </div>
              {showAdd && (
                <Button size="sm" variant="ghost" onClick={() => { if (confirm('삭제하시겠습니까? (세션 기록도 함께 삭제됩니다)')) del.mutate({ id: c.id, studentId }) }}><Trash2 className="size-3.5" /></Button>
              )}
            </div>
            {c.fieldNotes && <p className="text-sm whitespace-pre-wrap">{c.fieldNotes}</p>}
            <MajorSessionLog coachingId={c.id} tier={m?.tier} coachingDate={c.startDate} createdBy={createdBy} canLog={canLogSessions} />
          </div>
        )
      })}
      {showAdd && (
        <div className="rounded-lg border border-dashed p-3 space-y-2">
          <div className="text-xs font-medium text-muted-foreground">전공별 멘토 추가</div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label className="text-xs">멘토 (등급·단가)</Label>
              <select value={form.mentorId} onChange={e => setForm(f => ({ ...f, mentorId: e.target.value }))}
                className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50">
                <option value="">멘토 선택</option>
                {pool.map(m => <option key={m.id} value={m.id}>{mentorFullName(m)}{m.tier ? ` — ${majorTierLabel(m.tier)} ${wonKR(majorTierAmount(m.tier))}/회` : ''}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">코칭일 (선택)</Label>
              <Input type="date" value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))} className="h-9" />
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">메모 (선택)</Label>
            <Textarea value={form.fieldNotes} onChange={e => setForm(f => ({ ...f, fieldNotes: e.target.value }))} rows={2} placeholder="예: 리서치 페이퍼 지도 · 전공 심화" className="text-sm" />
          </div>
          <div className="flex justify-end">
            <Button size="sm" onClick={save} disabled={upsert.isPending}><Plus className="size-3.5 mr-1" />추가</Button>
          </div>
        </div>
      )}
    </div>
  )
}

// ── 전공별 멘토 세션 로그 (날짜 + 코멘트 = 1회) ──
function MajorSessionLog({ coachingId, tier, coachingDate, createdBy, canLog }: { coachingId: string; tier?: string; coachingDate?: string; createdBy?: string; canLog: boolean }) {
  const { data: sessions = [] } = useMentorSessions(coachingId)
  const add = useAddMentorSession()
  const del = useDeleteMentorSession()
  const [date, setDate] = useState('')
  const [comment, setComment] = useState('')
  const amount = majorTierAmount(tier)
  const save = () => {
    if (!date) return
    add.mutate({ coachingId, sessionDate: date, comment: comment || undefined, createdBy }, { onSuccess: () => { setDate(''); setComment('') } })
  }
  return (
    <div className="rounded-md border border-indigo-100 bg-white/60 p-2.5 space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-indigo-700">세션 기록 <span className="text-muted-foreground font-normal">({sessions.length}회 · 합계 {wonKR(sessions.length * amount)})</span></span>
      </div>
      {sessions.length === 0 && (
        // 배정만 해 두고 세션을 안 적으면 멘토 인보이스에 아무것도 안 뜬다.
        // 위 '코칭일' 배지는 배정 참고용이라 청구 근거가 아니다 — 그 혼동을 여기서 끊는다.
        <p className="text-xs text-amber-700">
          기록된 세션이 없습니다 — <b>세션을 기록해야 멘토 인보이스에 청구됩니다.</b>
          {coachingDate && ' 위 코칭일은 배정 참고용이라 그것만으로는 청구되지 않습니다.'}
        </p>
      )}
      {sessions.map(s => (
        <div key={s.id} className="flex items-start justify-between gap-2 rounded border border-indigo-50 bg-indigo-50/40 px-2 py-1.5">
          <div className="min-w-0 text-xs">
            <span className="font-medium tabular-nums">{s.sessionDate}</span>
            <span className="ml-2 text-indigo-600 tabular-nums">{wonKR(amount)}</span>
            {s.comment && <div className="mt-0.5 whitespace-pre-wrap text-muted-foreground">{s.comment}</div>}
          </div>
          {canLog && (
            <button onClick={() => { if (confirm('이 세션 기록을 삭제할까요?')) del.mutate({ id: s.id, coachingId }) }} className="shrink-0 text-muted-foreground hover:text-red-500">
              <Trash2 className="size-3.5" />
            </button>
          )}
        </div>
      ))}
      {canLog && (
        <div className="flex flex-col gap-1.5 pt-0.5 sm:flex-row sm:items-end">
          <div className="space-y-0.5">
            <Label className="text-[10px] text-muted-foreground">
              진행 날짜
              {/* 코칭일을 적어 둔 배정이면 한 번에 채운다 — 날짜를 다시 고르느라 안 적고 넘어가지 않게 */}
              {coachingDate && !date && (
                <button type="button" onClick={() => setDate(coachingDate.slice(0, 10))}
                  className="ml-1.5 text-[10px] text-indigo-600 hover:underline">
                  코칭일({coachingDate.slice(0, 10)})로 채우기
                </button>
              )}
            </Label>
            <Input type="date" value={date} onChange={e => setDate(e.target.value)} className="h-8 w-40 text-sm" />
          </div>
          <div className="flex-1 space-y-0.5">
            <Label className="text-[10px] text-muted-foreground">진행 내용 (코멘트)</Label>
            <Input value={comment} onChange={e => setComment(e.target.value)} placeholder="예: 리서치 주제 확정 · 데이터 분석 지도" className="h-8 text-sm" />
          </div>
          <Button size="sm" onClick={save} disabled={add.isPending || !date}><Plus className="size-3.5 mr-1" />세션 추가</Button>
        </div>
      )}
    </div>
  )
}

// ────────────────────────── Meetings ──────────────────────────
// ────────────── 미팅리포트 영어 번역 ──────────────
// 올린 리포트(구글 닥스·드라이브 PDF)를 통째로 영어로 옮겨 보여 주고, PDF 로 내려받게 한다.
// 번역은 눌렀을 때만 만들고 저장해 둔다 — 다음 사람은 기다리지도 비용을 다시 치르지도 않는다.
function ReportTranslationButton({ meeting, studentId, studentName }: {
  meeting: ServiceMeeting
  studentId: string
  studentName?: string
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const translate = useTranslateMeetingReport()

  const saved = meeting.reportTranslation?.en
  // 리포트를 다른 문서로 갈아 끼웠으면 옛 번역은 그 문서의 것이 아니다.
  const stale = !!saved && !!saved.sourceUrl && saved.sourceUrl !== meeting.reportUrl
  const [text, setText] = useState(stale ? '' : (saved?.text || ''))
  const [truncated, setTruncated] = useState(stale ? false : !!saved?.truncated)

  const run = async () => {
    setError('')
    try {
      const result = await translate.mutateAsync({ meeting, studentId })
      setText(result?.text || '')
      setTruncated(!!result?.truncated)
    } catch (e) {
      setError(t(e instanceof Error ? e.message : 'translate.failed'))
    }
  }

  const openAndTranslate = async () => {
    setOpen(true)
    if (!text) await run()
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setError(t('translate.copyFailed'))
    }
  }

  const download = async () => {
    try {
      const { downloadReportPdf } = await import('@/lib/reportTranslationDoc')
      await downloadReportPdf(text, {
        studentName,
        meetingDate: meeting.meetingDate,
        sourceUrl: meeting.reportUrl,
      })
    } catch (e) {
      setError(t(e instanceof Error ? e.message : 'translate.pdfFailed'))
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={openAndTranslate}
        className="inline-flex items-center gap-1 text-xs text-primary underline"
        title={t('translate.reportButtonTitle')}
      >
        <Languages className="size-3" />
        {t('translate.reportButton')}
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-3xl w-[calc(100vw-1.5rem)] max-h-[90vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Languages className="size-5" />
              {t('translate.reportTitle')}
            </DialogTitle>
          </DialogHeader>

          <p className="text-xs text-muted-foreground">
            {[studentName, meeting.meetingDate].filter(Boolean).join(' · ')}
            {` · ${t('translate.fromKorean')}`}
          </p>

          {translate.isPending && (
            <div className="flex items-center gap-2 py-10 justify-center text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              {t('translate.working')}
            </div>
          )}

          {!translate.isPending && error && (
            <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
              <p className="text-destructive">{error}</p>
              <Button size="sm" variant="outline" className="mt-2" onClick={run}>{t('translate.retry')}</Button>
            </div>
          )}

          {!translate.isPending && !error && text && (<>
            {truncated && (
              <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
                {t('translate.truncated')}
              </p>
            )}
            <div className="flex-1 overflow-y-auto rounded-md border bg-muted/20 p-3">
              <p className="text-sm whitespace-pre-wrap leading-relaxed">{text}</p>
            </div>
          </>)}

          <DialogFooter className="gap-2">
            {!!text && !translate.isPending && (<>
              <Button size="sm" variant="ghost" onClick={run}>{t('translate.again')}</Button>
              <Button size="sm" variant="outline" onClick={copy}>
                {copied ? t('translate.copied') : t('translate.copy')}
              </Button>
              <Button size="sm" onClick={download}>
                <Download className="size-4 mr-1" />{t('translate.downloadPdf')}
              </Button>
            </>)}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function MeetingsSection({ student, createdBy, authorName, canEdit }: {
  student: ServiceStudent
  createdBy?: string
  authorName?: string
  canEdit: boolean
}) {
  const studentId = student.id
  const studentName = student.name
  const t = useT()
  const consultantName = useConsultantName()
  const { data: meetings = [] } = useServiceMeetings(studentId)
  const del = useDeleteServiceMeeting()

  const { years } = useMemo(
    () => groupMeetingsByYear(student, meetings, todayKST()),
    [student, meetings],
  )
  const multiYear = years.length > 1
  // 다년 계약이면 현재 연차만 기본 펼침
  const [openYears, setOpenYears] = useState<Record<number, boolean>>({})
  const isOpen = (y: MeetingYearGroup) => openYears[y.year] ?? y.isCurrent
  // 미팅리포트: 섹션 접기(기본 접힘)
  const [expanded, setExpanded] = useState(false)

  const renderMeeting = (m: ServiceMeeting) => (
    <div key={m.id} className="rounded-lg border p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-medium">
          <span>{m.meetingDate || '—'}</span>
          {m.meetingType && <Badge variant="outline">{m.meetingType}</Badge>}
          {m.meetingMode && (
            <Badge variant="outline" className={m.meetingMode === 'online' ? 'text-sky-700 border-sky-200 bg-sky-50' : 'text-emerald-700 border-emerald-200 bg-emerald-50'}>
              {t(m.meetingMode === 'online' ? 'student360.meetingModeOnline' : 'student360.meetingModeInPerson')}
            </Badge>
          )}
          <span className="text-muted-foreground font-normal">{consultantName(m.consultantId)}</span>
          {m.nextMeetingDate ? (
            <Badge variant="outline" className="text-[10px] text-emerald-700 border-emerald-200 bg-emerald-50">
              {t('student360.nextMeetingDate')} {m.nextMeetingDate}
            </Badge>
          ) : (
            <Badge variant="outline" className="text-[10px] text-amber-700 border-amber-200 bg-amber-50">
              {t('student360.nextMeetingDateMissing')}
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Badge className={REPORT_META[m.reportStatus].className}>
            <FileText className="size-3 mr-1" />{t(REPORT_META[m.reportStatus].labelKey)}
          </Badge>
          {canEdit && (
            <AutoDiaryButton studentId={studentId} meeting={m} createdBy={createdBy} authorName={authorName} canEdit={canEdit} />
          )}
          {canEdit && (
            <MeetingDialog
              studentId={studentId} meeting={m} createdBy={createdBy} canEdit={canEdit}
              trigger={<Button size="sm" variant="ghost"><Pencil className="size-3.5" /></Button>}
            />
          )}
          {canEdit && (
            <Button
              size="sm" variant="ghost"
              onClick={() => { if (!canEdit) return; if (confirm(t('student360.confirmDelete'))) del.mutate({ id: m.id, studentId }) }}
            >
              <Trash2 className="size-3.5" />
            </Button>
          )}
        </div>
      </div>
      {m.summary && <p className="text-sm mt-2 whitespace-pre-wrap">{m.summary}</p>}
      {(m.prepUrl || m.reportUrl) && (
        <div className="mt-1 flex flex-wrap gap-3">
          {m.prepUrl && (
            <a href={m.prepUrl} target="_blank" rel="noreferrer" className="text-xs text-primary underline">
              {t('student360.meetingPrepUrl')}
            </a>
          )}
          {m.reportUrl && (
            <a href={m.reportUrl} target="_blank" rel="noreferrer" className="text-xs text-primary underline">
              {t('student360.reportLink')}{m.reportDate ? ` · ${m.reportDate}` : ''}
            </a>
          )}
          {m.reportUrl && (
            <ReportTranslationButton meeting={m} studentId={studentId} studentName={studentName} />
          )}
        </div>
      )}
    </div>
  )

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between cursor-pointer select-none" onClick={() => setExpanded(v => !v)}>
        <CardTitle className="flex items-center gap-2 text-base">
          <CalendarDays className="size-5 text-primary" />
          {t('student360.meetings')} <span className="text-muted-foreground font-normal">({meetings.length})</span>
        </CardTitle>
        <div className="flex items-center gap-2" onClick={e => e.stopPropagation()}>
          {canEdit && (
            <MeetingDialog
              studentId={studentId} createdBy={createdBy} canEdit={canEdit}
              trigger={<Button size="sm" variant="outline"><Plus className="size-4 mr-1" />{t('common.add')}</Button>}
            />
          )}
          <Button size="sm" variant="ghost" className="size-7" onClick={() => setExpanded(v => !v)}>
            {expanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
          </Button>
        </div>
      </CardHeader>
      {expanded && (
      <CardContent className="space-y-3">
        {meetings.length === 0 && <p className="text-sm text-muted-foreground">{t('student360.noMeetings')}</p>}

        {/* 단일 연도 계약: 기존처럼 평면 리스트 */}
        {!multiYear && meetings.map(renderMeeting)}

        {/* 다년 계약: 연차별 접기/펼치기 드롭다운 (연차별 진행률 막대 포함) */}
        {multiYear && years.map(yg => {
          const open = isOpen(yg)
          return (
            <div key={yg.year} className="rounded-lg border">
              <button
                type="button"
                onClick={() => setOpenYears(m => ({ ...m, [yg.year]: !open }))}
                className="w-full flex items-center justify-between gap-3 p-3 hover:bg-muted/30 transition-colors rounded-lg"
              >
                <span className="flex items-center gap-2 text-sm font-semibold shrink-0">
                  {open ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                  {t('student360.contractYear', { n: yg.year })}
                  {yg.isCurrent && <Badge variant="outline" className="text-[10px] text-emerald-700 border-emerald-200 bg-emerald-50">{t('student360.currentYearBadge')}</Badge>}
                </span>
                <span className="flex items-center gap-2 flex-1 min-w-0 justify-end">
                  <span className="text-xs text-muted-foreground whitespace-nowrap">{yg.completed} / {yg.target}</span>
                  <span className="hidden sm:block w-40 max-w-[45%]"><MeetingProgressBar completed={yg.completed} target={yg.target} noShow={yg.noShow} /></span>
                </span>
              </button>
              {open && (
                <div className="border-t p-3 space-y-2">
                  {yg.meetings.length === 0
                    ? <p className="text-sm text-muted-foreground">{t('student360.noMeetings')}</p>
                    : yg.meetings.map(renderMeeting)}
                </div>
              )}
            </div>
          )
        })}
      </CardContent>
      )}
    </Card>
  )
}

// ─── Essay-editor meetings (simple memo, separate from consultant meetings) ───
function EditorMeetingsSection({ studentId, createdBy, defaultEditor, canEdit }: { studentId: string; createdBy?: string; defaultEditor?: string; canEdit: boolean }) {
  const { data: items = [] } = useEditorMeetings(studentId)
  const editorOptions = useEssayEditorOptions()
  const create = useCreateEditorMeeting()
  const update = useUpdateEditorMeeting()
  const del = useDeleteEditorMeeting()

  // 에세이에디터: 섹션 접기(기본 접힘)
  const [expanded, setExpanded] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState({ meetingDate: '', editor: defaultEditor || '', content: '' })
  const reset = () => { setEditingId(null); setForm({ meetingDate: '', editor: defaultEditor || '', content: '' }) }

  const startEdit = (m: EditorMeeting) => {
    if (!canEdit) return
    setEditingId(m.id)
    setForm({ meetingDate: m.meetingDate || '', editor: m.editor || '', content: m.content || '' })
  }

  const save = () => {
    if (!canEdit) return
    if (!form.content.trim() && !form.meetingDate) return
    const payload = { studentId, meetingDate: form.meetingDate || undefined, editor: form.editor || undefined, content: form.content || undefined }
    if (editingId) {
      update.mutate({ id: editingId, ...payload }, { onSuccess: reset })
    } else {
      create.mutate({ ...payload, createdBy }, { onSuccess: reset })
    }
  }

  return (
    <Card className="border-teal-200">
      <CardHeader className="bg-teal-50/40 rounded-t-xl py-3 cursor-pointer select-none" onClick={() => setExpanded(v => !v)}>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-base">
            <PenTool className="size-5 text-teal-600" />
            에세이 에디터 미팅 <span className="text-muted-foreground font-normal">({items.length})</span>
          </CardTitle>
          <Button size="sm" variant="ghost" className="size-7" onClick={(e) => { e.stopPropagation(); setExpanded(v => !v) }}>
            {expanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
          </Button>
        </div>
      </CardHeader>
      {expanded && (
      <CardContent className="space-y-2">
        {items.length === 0 && <p className="text-sm text-muted-foreground">기록이 없습니다.</p>}
        {items.map(m => (
          <div key={m.id} className="rounded-lg border border-teal-100 bg-teal-50/30 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-medium">
                <span>{m.meetingDate || '—'}</span>
                {m.editor && <Badge variant="outline" className="border-teal-300 text-teal-700">{m.editor}</Badge>}
              </div>
              {canEdit && (
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="ghost" onClick={() => startEdit(m)}><Pencil className="size-3.5" /></Button>
                  <Button size="sm" variant="ghost" onClick={() => { if (!canEdit) return; if (confirm('삭제하시겠습니까?')) del.mutate({ id: m.id, studentId }) }}><Trash2 className="size-3.5" /></Button>
                </div>
              )}
            </div>
            {m.content && <p className="text-sm mt-2 whitespace-pre-wrap">{m.content}</p>}
          </div>
        ))}

        {canEdit && (
          <div className="rounded-lg border border-dashed p-3 space-y-2">
            <div className="text-xs font-medium text-muted-foreground">{editingId ? '미팅 수정' : '미팅 추가'}</div>
            <div className="flex gap-2">
              <Input type="date" value={form.meetingDate} onChange={e => setForm(f => ({ ...f, meetingDate: e.target.value }))} className="h-8 text-sm w-40" />
              <Select value={form.editor} onValueChange={v => setForm(f => ({ ...f, editor: v ?? '' }))}>
                <SelectTrigger className="h-8 text-sm flex-1"><SelectValue placeholder="에디터 선택" /></SelectTrigger>
                <SelectContent>{editorOptions.map(e => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <Textarea value={form.content} onChange={e => setForm(f => ({ ...f, content: e.target.value }))} placeholder="미팅 내용 메모..." rows={2} className="text-sm" />
            <div className="flex justify-end gap-2">
              {editingId && <Button size="sm" variant="outline" onClick={reset}>취소</Button>}
              <Button size="sm" onClick={save} disabled={create.isPending || update.isPending || (!form.content.trim() && !form.meetingDate)}>
                <Plus className="size-3.5 mr-1" />{editingId ? '저장' : '추가'}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
      )}
    </Card>
  )
}

function MeetingDialog({ studentId, meeting, trigger, createdBy, canEdit }: {
  studentId: string
  meeting?: ServiceMeeting
  trigger: ReactNode
  createdBy?: string
  canEdit: boolean
}) {
  const t = useT()
  const consultantPool = useConsultantPool()
  const consultantName = useConsultantName()
  const [open, setOpen] = useState(false)
  const create = useCreateServiceMeeting()
  const update = useUpdateServiceMeeting()
  const buildForm = () => ({
    meetingDate: meeting?.meetingDate || '',
    status: (meeting?.status || 'held') as MeetingStatus,
    meetingType: meeting?.meetingType || '',
    meetingMode: meeting?.meetingMode || '',
    consultantId: meeting?.consultantId || '',
    summary: meeting?.summary || '',
    prepUrl: meeting?.prepUrl || '',
    reportStatus: (meeting?.reportStatus || 'none') as string,
    reportUrl: meeting?.reportUrl || '',
    reportDate: meeting?.reportDate || '',
    nextMeetingDate: meeting?.nextMeetingDate || '',
  })
  const [form, setForm] = useState(buildForm)
  useEffect(() => { if (open) setForm(buildForm()) }, [open])
  const set = (k: keyof typeof form, v: string | null) => setForm(f => ({ ...f, [k]: v ?? '' }))

  const submit = () => {
    if (!canEdit) return
    // A report link implies the report is submitted — auto-promote from 'none'.
    const effectiveReportStatus = (form.reportUrl && form.reportStatus === 'none')
      ? 'submitted'
      : (form.reportStatus as ServiceReportStatus)
    const payload = {
      meetingDate: form.meetingDate || undefined,
      status: form.status,
      meetingType: form.meetingType || undefined,
      meetingMode: form.meetingMode || undefined,
      consultantId: form.consultantId || undefined,
      summary: form.summary || undefined,
      prepUrl: form.prepUrl || undefined,
      reportStatus: effectiveReportStatus,
      reportUrl: form.reportUrl || undefined,
      reportDate: form.reportDate || undefined,
      nextMeetingDate: form.nextMeetingDate || undefined,
    }
    if (meeting) {
      update.mutate({ id: meeting.id, studentId, ...payload }, { onSuccess: () => setOpen(false), onError: reportSaveError })
    } else {
      create.mutate({ studentId, ...payload, createdBy }, { onSuccess: () => setOpen(false), onError: reportSaveError })
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <span onClick={() => setOpen(true)}>{trigger}</span>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{meeting ? t('student360.editMeeting') : t('student360.newMeeting')}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          {/* 1줄: 미팅일 / 담당 컨설턴트 */}
          <div>
            <Label className="text-xs">{t('student360.meetingDate')}</Label>
            <Input type="date" value={form.meetingDate} onChange={e => set('meetingDate', e.target.value)} />
          </div>
          <div>
            <Label className="text-xs">{t('student360.consultant')}</Label>
            <select value={form.consultantId} onChange={e => set('consultantId', e.target.value)}
              className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50">
              <option value="">—</option>
              {consultantPool.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              {form.consultantId && !consultantPool.some(c => c.id === form.consultantId) && (
                <option value={form.consultantId}>{consultantName(form.consultantId)}</option>
              )}
            </select>
          </div>
          {/* 2줄: 유형 / 진행 형식 */}
          <div>
            <Label className="text-xs">{t('student360.meetingStatus')}</Label>
            <select
              value={form.status}
              onChange={e => setForm(f => ({ ...f, status: e.target.value as MeetingStatus }))}
              className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50">
              {MEETING_STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{t(o.labelKey)}</option>)}
            </select>
            {/* 노쇼는 학생 사정이라 미팅 일지 없이도 진행분으로 세고 정산에 포함된다 */}
            {form.status === 'no_show' && (
              <p className="text-[11px] text-red-600 mt-1 leading-snug">{t('student360.noShowHint')}</p>
            )}
          </div>
          <div>
            <Label className="text-xs">{t('student360.meetingType')}</Label>
            <Select value={form.meetingType} onValueChange={v => set('meetingType', v)}>
              <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent>
                {/* 옛 값(1st~5th)으로 저장된 미팅은 그 값도 얹어 준다 — 목록에 없으면
                    고를 수 없는 값이 선택된 것처럼 보이다가 빈칸으로 바뀐다. */}
                {(form.meetingType && !MEETING_TYPES.includes(form.meetingType as typeof MEETING_TYPES[number])
                  ? [form.meetingType, ...MEETING_TYPES]
                  : [...MEETING_TYPES]
                ).map(mt => <SelectItem key={mt} value={mt}>{mt}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">{t('student360.meetingMode')}</Label>
            <Select value={form.meetingMode} onValueChange={v => set('meetingMode', v)}>
              <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="online">{t('student360.meetingModeOnline')}</SelectItem>
                <SelectItem value="in_person">{t('student360.meetingModeInPerson')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {/* 3줄: 상담 준비 자료 / 리포트 링크 */}
          <LabeledInput label={t('student360.meetingPrepUrl')} value={form.prepUrl} onChange={v => set('prepUrl', v)} />
          <LabeledInput label={t('student360.reportUrl')} value={form.reportUrl} onChange={v => set('reportUrl', v)} />
          {/* 4줄: 리포트 상태 / 리포트일 */}
          <div>
            <Label className="text-xs">{t('student360.reportStatus')}</Label>
            <Select value={form.reportStatus} onValueChange={v => set('reportStatus', v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t('student360.reportNone')}</SelectItem>
                <SelectItem value="pending">{t('student360.reportPending')}</SelectItem>
                <SelectItem value="submitted">{t('student360.reportSubmitted')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">{t('student360.reportDate')}</Label>
            <Input type="date" value={form.reportDate} onChange={e => set('reportDate', e.target.value)} />
          </div>
          <div className="col-span-2">
            <Label className="text-xs">{t('student360.nextMeetingDate')}</Label>
            <Input type="date" value={form.nextMeetingDate} onChange={e => set('nextMeetingDate', e.target.value)} />
          </div>
          <div className="col-span-2">
            <Label className="text-xs">{t('student360.summary')}</Label>
            <Textarea value={form.summary} onChange={e => set('summary', e.target.value)} rows={4} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>{t('common.cancel')}</Button>
          <Button onClick={submit}>{t('common.save')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ────────────────────────── Diary ──────────────────────────
/**
 * 학부모 선제 소통 제안 ('로드').
 *
 * 미팅 다이어리를 읽고 '이 학부모가 지금 무엇을 궁금해할지'와 먼저 건넬 말을 짚어
 * 준다. 학부모가 먼저 묻기 전에 움직이자는 것이지, 여기서 학부모에게 글이 나가는
 * 것은 아니다 — 초안은 컨설턴트가 고쳐 쓰고 직접 보낸다.
 */
function ParentOutreachSection({ student, canEdit }: { student: ServiceStudent; canEdit: boolean }) {
  const consultantName = useConsultantName()
  const { data: diaries = [] } = useServiceDiary(student.id)
  const { data: meetings = [] } = useServiceMeetings(student.id)
  const { run, loading, error, suggestions, reset } = useParentOutreach()
  const [expanded, setExpanded] = useState(false)
  const [copied, setCopied] = useState(false)

  const held = meetings.filter(m => isCompletedMeetingStatus(m.status)).length
  const noShows = meetings.filter(m => isNoShowStatus(m.status)).length
  const lastMeeting = meetings
    .map(m => m.meetingDate || '')
    .filter(Boolean)
    .sort()
    .pop()

  const ask = () => {
    reset()
    run([{
      id: student.id,
      name: student.name,
      koreanName: student.koreanName,
      grade: student.grade,
      school: student.school,
      majorDetail: student.majorDetail,
      contractType: student.contractType,
      consultantName: consultantName(student.assignedConsultant),
      parentName: student.parentName,
      meetingsDone: held,
      meetingsTarget: DEFAULT_ANNUAL_MEETING_TARGET,
      noShows,
      lastMeetingDate: lastMeeting,
      // 최근 5건이면 흐름을 보기에 충분하다 — 더 보내면 느려지고 비싸진다
      diaries: diaries.slice(0, 5).map(d => ({
        entryDate: d.entryDate,
        agendaItems: d.agendaItems,
        meetingSummary: d.meetingSummary,
        extracurricularNotes: d.extracurricularNotes,
        identityNarrativeNotes: d.identityNarrativeNotes,
        questionsConcerns: d.questionsConcerns,
        nextMeetingAgenda: d.nextMeetingAgenda,
        nextMeetingDate: d.nextMeetingDate,
        followUpCommitments: d.followUpCommitments,
        assignments: d.assignments,
        criticalDates: d.criticalDates,
        criticalIssue: d.criticalIssue,
      })),
    }])
  }

  const s = suggestions[0]

  return (
    <Card>
      <CardContent className="p-4">
        <button className="flex w-full items-center justify-between gap-2" onClick={() => setExpanded(v => !v)}>
          <span className="flex items-center gap-1.5 text-sm font-semibold">
            <Sparkles className="size-4 text-violet-500" />
            학부모 소통 제안
            <span className="text-[11px] font-normal text-muted-foreground">로드</span>
          </span>
          {expanded ? <ChevronUp className="size-4 text-muted-foreground" /> : <ChevronDown className="size-4 text-muted-foreground" />}
        </button>

        {expanded && (
          <div className="mt-3 space-y-3">
            <p className="text-[11px] text-muted-foreground">
              미팅 다이어리 최근 {Math.min(diaries.length, 5)}건을 읽고, 학부모가 먼저 묻기 전에
              건넬 말을 제안합니다. <b>초안은 여기서 발송되지 않습니다</b> — 고쳐서 직접 보내세요.
            </p>

            {diaries.length === 0 ? (
              <p className="text-xs text-muted-foreground">미팅 다이어리가 아직 없습니다. 다이어리를 먼저 기록해 주세요.</p>
            ) : (
              <Button size="sm" variant="outline" className="h-8 gap-1.5" disabled={!canEdit || loading} onClick={ask}>
                {loading ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
                {loading ? '로드가 읽는 중…' : suggestions.length ? '다시 보기' : '제안 받기'}
              </Button>
            )}

            {error && (
              <div className="rounded border border-red-200 bg-red-50 px-2 py-1.5 text-[11px] text-red-700">
                {error}
              </div>
            )}

            {s && (
              <div className={`rounded-md border px-3 py-2.5 space-y-2 ${
                s.priority === 'high' ? 'border-rose-200 bg-rose-50/60'
                  : s.priority === 'medium' ? 'border-amber-200 bg-amber-50/60'
                  : s.priority === 'low' ? 'border-blue-200 bg-blue-50/50'
                  : 'border-border bg-muted/30'
              }`}>
                <div className="flex items-center gap-1.5">
                  <Badge variant="outline" className={`text-[10px] ${
                    s.priority === 'high' ? 'border-rose-300 text-rose-700'
                      : s.priority === 'medium' ? 'border-amber-300 text-amber-700'
                      : s.priority === 'low' ? 'border-blue-300 text-blue-700'
                      : 'text-muted-foreground'
                  }`}>
                    {PRIORITY_LABEL[s.priority]}
                  </Badge>
                </div>
                {s.concern && <p className="text-sm font-medium">{s.concern}</p>}
                {s.basis && <p className="text-xs text-muted-foreground whitespace-pre-wrap">근거 · {s.basis}</p>}
                {s.suggestion && <p className="text-sm whitespace-pre-wrap">{s.suggestion}</p>}
                {s.draftMessage && (
                  <div className="rounded border bg-white px-2.5 py-2">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-[11px] font-medium text-muted-foreground">카톡 초안</span>
                      <button
                        className="text-[11px] text-primary hover:underline"
                        onClick={() => {
                          navigator.clipboard?.writeText(s.draftMessage)
                          setCopied(true)
                          setTimeout(() => setCopied(false), 1500)
                        }}
                      >
                        {copied ? '복사됨' : '복사'}
                      </button>
                    </div>
                    <p className="whitespace-pre-wrap text-sm">{s.draftMessage}</p>
                  </div>
                )}
                <p className="text-[10px] text-muted-foreground">
                  로드의 추측입니다. 기록에 없는 사정은 모르니 보내기 전에 꼭 읽어 보세요.
                </p>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function DiarySection({ studentId, authorName, createdBy, canEdit }: {
  studentId: string
  authorName?: string
  createdBy?: string
  canEdit: boolean
}) {
  const t = useT()
  const { data: entries = [] } = useServiceDiary(studentId)
  const del = useDeleteServiceDiary()
  const [diarySearch, setDiarySearch] = useState('')
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  // 미팅다이어리: 섹션 접기(기본 펼침)
  const [expanded, setExpanded] = useState(true)

  const visibleEntries = useMemo(() => {
    const q = diarySearch.trim().toLowerCase()
    if (!q) return entries
    return entries.filter(d =>
      (d.entryDate || '').toLowerCase().includes(q) ||
      DIARY_FIELDS.some(f => (d[f.key] || '').toLowerCase().includes(q))
    )
  }, [entries, diarySearch])

  const toggleOne = (id: string) =>
    setCollapsed(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })

  // 번역은 눌렀을 때만 만들고, 만든 뒤에는 저장해 두어 다음 사람은 기다리지 않는다.
  // 원문이 수정됐으면 다시 누를 때 새로 번역한다.
  //
  // 앱 언어가 English 면, 이미 번역해 둔 일지는 누르지 않아도 영어로 보인다
  // (비용은 이미 치렀고 저장돼 있다). 아직 번역이 없는 일지는 한국어 그대로 두고
  // EN 버튼을 남긴다 — 화면을 연 것만으로 안 읽을 일지까지 번역되면 안 된다.
  // override 에 값이 있으면 그 일지에 한해 사람이 고른 쪽을 따른다.
  const { language } = useLanguage()
  const [override, setOverride] = useState<Record<string, boolean>>({})
  const [translatingId, setTranslatingId] = useState<string | null>(null)
  const translateDiary = useTranslateDiary()

  /** 손대지 않았을 때 영어로 보일 일지인가 */
  const autoEnglish = useCallback((entry: ServiceDiaryEntry) => {
    if (language !== 'en') return false
    const st = readTranslation(entry.translations, entry as unknown as Record<string, unknown>)
    return !st.missing && !st.stale
  }, [language])

  const showsEnglish = useCallback(
    (entry: ServiceDiaryEntry) => override[entry.id] ?? autoEnglish(entry),
    [override, autoEnglish],
  )

  const toggleEnglish = async (entry: ServiceDiaryEntry) => {
    if (showsEnglish(entry)) {
      setOverride(prev => ({ ...prev, [entry.id]: false }))
      return
    }
    const state = readTranslation(entry.translations, entry as unknown as Record<string, unknown>)
    if (!state.missing && !state.stale) {
      setOverride(prev => ({ ...prev, [entry.id]: true }))
      return
    }
    setTranslatingId(entry.id)
    try {
      await translateDiary.mutateAsync({ entry, studentId })
      setOverride(prev => ({ ...prev, [entry.id]: true }))
    } catch (e) {
      alert(t(e instanceof Error ? e.message : 'translate.failed'))
    } finally {
      setTranslatingId(null)
    }
  }
  const allCollapsed = visibleEntries.length > 0 && visibleEntries.every(d => collapsed.has(d.id))
  const setAll = (collapse: boolean) =>
    setCollapsed(collapse ? new Set(visibleEntries.map(d => d.id)) : new Set())

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between cursor-pointer select-none" onClick={() => setExpanded(v => !v)}>
        <CardTitle className="flex items-center gap-2 text-base">
          <BookText className="size-5 text-primary" />
          {t('student360.diary')} <span className="text-muted-foreground font-normal">({entries.length})</span>
        </CardTitle>
        <div className="flex items-center gap-2" onClick={e => e.stopPropagation()}>
          {expanded && visibleEntries.length > 1 && (
            <Button size="sm" variant="outline" onClick={() => setAll(!allCollapsed)}>
              {allCollapsed
                ? <><ChevronDown className="size-4 mr-1" />{t('student360.expandAll')}</>
                : <><ChevronUp className="size-4 mr-1" />{t('student360.collapseAll')}</>}
            </Button>
          )}
          {canEdit && (
            <DiaryDialog
              studentId={studentId} authorName={authorName} createdBy={createdBy} canEdit={canEdit}
              trigger={<Button size="sm" variant="outline"><Plus className="size-4 mr-1" />{t('common.add')}</Button>}
            />
          )}
          <Button size="sm" variant="ghost" className="size-7" onClick={() => setExpanded(v => !v)}>
            {expanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
          </Button>
        </div>
      </CardHeader>
      {expanded && (
      <CardContent className="space-y-2">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder={t('student360.diarySearchPlaceholder')}
            value={diarySearch}
            onChange={(e) => setDiarySearch(e.target.value)}
          />
        </div>
        {entries.length === 0 && <p className="text-sm text-muted-foreground">{t('student360.noDiary')}</p>}
        {entries.length > 0 && visibleEntries.length === 0 && (
          <p className="text-sm text-muted-foreground">{t('student360.diaryNoMatch')}</p>
        )}
        {visibleEntries.map(rawD => {
          const d = normalizeDiaryEntry(rawD)
          const isCollapsed = collapsed.has(d.id)
          const isTranslating = translatingId === d.id
          const isEnglish = showsEnglish(d)
          // 영어로 볼 때는 번역본을, 아니면 원문을 읽는다. 원문은 어느 쪽이든 그대로 남는다.
          const view = (isEnglish
            ? readTranslation(d.translations, d as unknown as Record<string, unknown>).fields
            : null) || d
          return (
          <div key={d.id} className="rounded-lg border p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-medium">
                <span>{d.entryDate || '—'}</span>
                {d.authorId && <span className="text-muted-foreground font-normal">{d.authorId}</span>}
                {isEnglish && <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground">{t('translate.englishBadge')}</span>}
              </div>
              <div className="flex items-center gap-2">
                {entryHasKorean(d as unknown as Record<string, unknown>) && (
                  <Button
                    size="sm" variant="ghost"
                    disabled={isTranslating}
                    onClick={() => toggleEnglish(d)}
                    title={isEnglish ? t('translate.diaryToKorean') : t('translate.diaryToEnglish')}
                    className="h-7 px-2 text-xs"
                  >
                    {isTranslating
                      ? <><Loader2 className="mr-1 size-3 animate-spin" />{t('translate.diaryWorking')}</>
                      : isEnglish ? '한국어' : 'EN'}
                  </Button>
                )}
                <Button
                  size="sm" variant="ghost"
                  onClick={() => toggleOne(d.id)}
                  title={isCollapsed ? t('student360.expand') : t('student360.collapse')}
                >
                  {isCollapsed ? <ChevronDown className="size-3.5" /> : <ChevronUp className="size-3.5" />}
                </Button>
                {canEdit && (
                  <DiaryDialog
                    studentId={studentId} entry={d} authorName={authorName} createdBy={createdBy} canEdit={canEdit}
                    trigger={<Button size="sm" variant="ghost"><Pencil className="size-3.5" /></Button>}
                  />
                )}
                {canEdit && (
                  <Button
                    size="sm" variant="ghost"
                    onClick={() => { if (!canEdit) return; if (confirm(t('student360.confirmDelete'))) del.mutate({ id: d.id, studentId }) }}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                )}
              </div>
            </div>
            {!isCollapsed && (<>
            {(d.prepUrl || d.summaryUrl) && (
              <div className="mt-2 flex flex-wrap gap-3 text-xs">
                {d.prepUrl && (
                  <a href={d.prepUrl} target="_blank" rel="noreferrer" className="text-primary underline">
                    {t('student360.prepUrl')}
                  </a>
                )}
                {d.summaryUrl && (
                  <a href={d.summaryUrl} target="_blank" rel="noreferrer" className="text-primary underline">
                    {t('student360.summaryUrl')}
                  </a>
                )}
              </div>
            )}
            <div className="mt-2 space-y-2">
              {/* 6개 섹션 순서대로: Meeting Summary · QnA · Concerns · Assignments · Follow-up Commitments · Next Meeting Agenda */}
              {view.meetingSummary && (
                <div><p className="text-xs font-medium text-muted-foreground">Meeting Summary</p><p className="text-sm whitespace-pre-wrap">{view.meetingSummary}</p></div>
              )}
              {view.questionsConcerns && (
                <div><p className="text-xs font-medium text-muted-foreground">QnA</p><p className="text-sm whitespace-pre-wrap">{view.questionsConcerns}</p></div>
              )}
              {view.criticalIssue && (
                <div><p className="text-xs font-medium text-muted-foreground">Concerns</p><p className="text-sm whitespace-pre-wrap">{view.criticalIssue}</p></div>
              )}
              {/* 영어로 볼 때는 체크리스트 대신 번역문을 읽는다 — 체크 상태는 한국어 원문 쪽
                  하나로만 관리해야 두 벌로 갈라지지 않는다. */}
              {isEnglish ? (<>
                {view.assignments && (
                  <div><p className="text-xs font-medium text-muted-foreground">Assignments</p><p className="text-sm whitespace-pre-wrap">{view.assignments}</p></div>
                )}
                {view.followUpCommitments && (
                  <div><p className="text-xs font-medium text-muted-foreground">Follow-up Commitments</p><p className="text-sm whitespace-pre-wrap">{view.followUpCommitments}</p></div>
                )}
              </>) : (<>
                <FollowupChecklist
                  studentId={studentId}
                  diaryId={d.id}
                  category="assignment"
                  label="Assignments"
                  fallbackText={d.assignments}
                  createdBy={createdBy}
                  showToggle={false}
                  canEdit={canEdit}
                />
                <FollowupChecklist
                  studentId={studentId}
                  diaryId={d.id}
                  category="followup"
                  label="Follow-up Commitments"
                  fallbackText={d.followUpCommitments}
                  createdBy={createdBy}
                  canEdit={canEdit}
                />
              </>)}
              {view.nextMeetingAgenda && (
                <div><p className="text-xs font-medium text-muted-foreground">Next Meeting Agenda</p><p className="text-sm whitespace-pre-wrap">{view.nextMeetingAgenda}</p></div>
              )}
            </div>
            </>)}
          </div>
          )
        })}
      </CardContent>
      )}
    </Card>
  )
}

function DiaryDialog({ studentId, entry, trigger, authorName, createdBy, canEdit }: {
  studentId: string
  entry?: ServiceDiaryEntry
  trigger: ReactNode
  authorName?: string
  createdBy?: string
  canEdit: boolean
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const create = useCreateServiceDiary()
  const update = useUpdateServiceDiary()
  const bulkCreateFollowups = useBulkCreateFollowups()
  const buildForm = () => {
    // 편집 시작 시 원시 JSON blob 이 들어간 항목은 필드로 분해해서 보여줌
    const e = entry ? normalizeDiaryEntry(entry) : entry
    return {
    entryDate: e?.entryDate || new Date().toISOString().slice(0, 10),
    prepUrl: e?.prepUrl || '',
    summaryUrl: e?.summaryUrl || '',
    agendaItems: e?.agendaItems || '',
    meetingSummary: e?.meetingSummary || '',
    extracurricularNotes: e?.extracurricularNotes || '',
    identityNarrativeNotes: e?.identityNarrativeNotes || '',
    questionsConcerns: e?.questionsConcerns || '',
    nextMeetingAgenda: e?.nextMeetingAgenda || '',
    nextMeetingDate: e?.nextMeetingDate || '',
    followUpCommitments: e?.followUpCommitments || '',
    assignments: e?.assignments || '',
    criticalDates: e?.criticalDates || '',
    criticalIssue: e?.criticalIssue || '',
    }
  }
  const [form, setForm] = useState(buildForm)
  useEffect(() => { if (open) setForm(buildForm()) }, [open])
  const setField = (k: keyof typeof form, v: string) => setForm(f => ({ ...f, [k]: v }))

  const submit = () => {
    if (!canEdit) return
    // 다이어리는 미팅 뒤에 쓰는 기록이라 미래 날짜는 연도 오타일 가능성이 높다(예: 2026 → 2028).
    // 미래 날짜는 목록 맨 위에 고정돼 최신순 정렬이 깨져 보이므로 저장 전에 확인한다.
    if (form.entryDate && form.entryDate > todayKST() &&
        !confirm(`일자가 미래 날짜(${form.entryDate})입니다. 연도를 확인해 주세요.\n그대로 저장할까요?`)) return
    // 어느 칸에 AI 요약 JSON 을 통째로 붙여넣었으면 저장 전에 각 필드로 분해
    const payload = normalizeDiaryEntry({
      entryDate: form.entryDate || undefined,
      prepUrl: form.prepUrl || undefined,
      summaryUrl: form.summaryUrl || undefined,
      agendaItems: form.agendaItems || undefined,
      meetingSummary: form.meetingSummary || undefined,
      extracurricularNotes: form.extracurricularNotes || undefined,
      identityNarrativeNotes: form.identityNarrativeNotes || undefined,
      questionsConcerns: form.questionsConcerns || undefined,
      nextMeetingAgenda: form.nextMeetingAgenda || undefined,
      followUpCommitments: form.followUpCommitments || undefined,
      assignments: form.assignments || undefined,
      criticalDates: form.criticalDates || undefined,
      criticalIssue: form.criticalIssue || undefined,
    })
    if (entry) {
      update.mutate({ id: entry.id, studentId, ...payload }, { onSuccess: () => setOpen(false), onError: reportSaveError })
    } else {
      create.mutate({ studentId, ...payload, authorId: authorName, createdBy }, {
        onSuccess: (created) => {
          // 미팅에서 만드는 경로와 동작을 맞춘다 — 직접 만든 다이어리도
          // 적어둔 텍스트가 체크 항목으로 만들어져야 추적이 가능하다.
          if (created?.id) {
            const followupItems = splitFollowupText(payload.followUpCommitments || '')
            if (followupItems.length) {
              bulkCreateFollowups.mutate({ studentId, diaryId: created.id, category: 'followup', items: followupItems, createdBy })
            }
            const assignmentItems = splitFollowupText(payload.assignments || '')
            if (assignmentItems.length) {
              bulkCreateFollowups.mutate({ studentId, diaryId: created.id, category: 'assignment', items: assignmentItems, createdBy })
            }
          }
          setOpen(false)
        },
        onError: reportSaveError,
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <span onClick={() => setOpen(true)}>{trigger}</span>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{entry ? t('student360.editDiary') : t('student360.newDiary')}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 max-h-[65vh] overflow-y-auto pr-1">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">{t('student360.entryDate')}</Label>
              <Input type="date" max={todayKST()} value={form.entryDate} onChange={e => setField('entryDate', e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">{t('student360.prepUrl')}</Label>
              <Input placeholder="https://..." value={form.prepUrl} onChange={e => setField('prepUrl', e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">{t('student360.summaryUrl')}</Label>
              <Input placeholder="https://..." value={form.summaryUrl} onChange={e => setField('summaryUrl', e.target.value)} />
            </div>
          </div>
          {DIARY_FIELDS.map(f => (
            <div key={f.key}>
              <Label className="text-xs">{f.label}</Label>
              <Textarea
                value={form[f.key]}
                onChange={e => setField(f.key, e.target.value)}
                rows={3}
              />
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>{t('common.cancel')}</Button>
          <Button onClick={submit}>{t('common.save')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ────────────────────────── Archive ──────────────────────────
type PerGradeCategory = 'strength_result' | 'strength_report' | 'grade_report' | 'grade_analysis'

const ARCHIVE_PER_GRADE: { key: PerGradeCategory; labelKey: string }[] = [
  { key: 'strength_result', labelKey: 'archive.strengthResult' },
  { key: 'strength_report', labelKey: 'archive.strengthReport' },
  { key: 'grade_report',    labelKey: 'archive.gradeReport' },
  { key: 'grade_analysis',  labelKey: 'archive.gradeAnalysis' },
]

function ArchiveSection({ studentId, createdBy, canEdit }: { studentId: string; createdBy?: string; canEdit: boolean }) {
  const t = useT()
  const { data: reports = [] } = useServiceReports(studentId)

  const byCategory = (cat: ServiceReportCategory) => reports.filter(r => r.category === cat)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <FolderArchive className="size-5 text-primary" />
          {t('archive.title')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {ARCHIVE_PER_GRADE.map(g => (
          <PerGradeArchiveBlock
            key={g.key}
            studentId={studentId}
            createdBy={createdBy}
            canEdit={canEdit}
            category={g.key}
            title={t(g.labelKey)}
            rows={byCategory(g.key)}
          />
        ))}
        <OtherArchiveBlock
          studentId={studentId}
          createdBy={createdBy}
          canEdit={canEdit}
          rows={byCategory('other')}
        />
      </CardContent>
    </Card>
  )
}

function PerGradeArchiveBlock({
  studentId, createdBy, category, title, rows, canEdit,
}: {
  studentId: string
  createdBy?: string
  category: PerGradeCategory
  title: string
  rows: { id: string; grade?: string; url: string }[]
  canEdit: boolean
}) {
  const t = useT()
  const create = useCreateServiceReport()
  const del = useDeleteServiceReport()
  const [adding, setAdding] = useState(false)
  const [grade, setGrade] = useState('')
  const [url, setUrl] = useState('')

  const save = () => {
    if (!canEdit) return
    if (!url.trim()) return
    create.mutate(
      { studentId, category, grade: grade || undefined, url: url.trim(), createdBy },
      {
        onError: reportSaveError,
        onSuccess: () => { setGrade(''); setUrl(''); setAdding(false) },
      },
    )
  }

  return (
    <div className="rounded-lg border p-3">
      <div className="flex items-center justify-between mb-2">
        <p className="font-medium text-sm">{title}</p>
        {canEdit && (
          <Button size="sm" variant="ghost" onClick={() => setAdding(v => !v)}>
            <Plus className="size-4" />
          </Button>
        )}
      </div>
      {rows.length === 0 && !adding && (
        <p className="text-xs text-muted-foreground">{t('archive.empty')}</p>
      )}
      <div className="space-y-1.5">
        {rows.map(r => (
          <div key={r.id} className="flex items-center gap-2 text-sm">
            <Badge variant="outline" className="text-[10px] shrink-0">{r.grade || '—'}</Badge>
            <a href={r.url} target="_blank" rel="noreferrer" className="text-primary underline truncate flex-1">
              {r.url}
            </a>
            {canEdit && (
              <Button
                size="sm" variant="ghost"
                onClick={() => { if (!canEdit) return; if (confirm(t('student360.confirmDelete'))) del.mutate({ id: r.id, studentId }) }}
              >
                <Trash2 className="size-3.5" />
              </Button>
            )}
          </div>
        ))}
      </div>
      {adding && (
        <div className="grid grid-cols-[100px_1fr_auto] gap-2 mt-2">
          <Input placeholder={t('archive.gradePlaceholder')} value={grade} onChange={e => setGrade(e.target.value)} />
          <Input placeholder="https://..." value={url} onChange={e => setUrl(e.target.value)} />
          <Button size="sm" onClick={save} disabled={!url.trim()}>{t('common.save')}</Button>
        </div>
      )}
    </div>
  )
}

function OtherArchiveBlock({
  studentId, createdBy, rows, canEdit,
}: {
  studentId: string
  createdBy?: string
  rows: { id: string; label?: string; url: string }[]
  canEdit: boolean
}) {
  const t = useT()
  const create = useCreateServiceReport()
  const del = useDeleteServiceReport()
  const [adding, setAdding] = useState(false)
  const [label, setLabel] = useState('')
  const [url, setUrl] = useState('')

  const save = () => {
    if (!canEdit) return
    if (!url.trim()) return
    create.mutate(
      { studentId, category: 'other', label: label || undefined, url: url.trim(), createdBy },
      { onError: reportSaveError, onSuccess: () => { setLabel(''); setUrl(''); setAdding(false) } },
    )
  }

  return (
    <div className="rounded-lg border p-3">
      <div className="flex items-center justify-between mb-2">
        <p className="font-medium text-sm">{t('archive.other')}</p>
        {canEdit && (
          <Button size="sm" variant="ghost" onClick={() => setAdding(v => !v)}>
            <Plus className="size-4" />
          </Button>
        )}
      </div>
      {rows.length === 0 && !adding && (
        <p className="text-xs text-muted-foreground">{t('archive.empty')}</p>
      )}
      <div className="space-y-1.5">
        {rows.map(r => (
          <div key={r.id} className="flex items-center gap-2 text-sm">
            {r.label && <Badge variant="outline" className="text-[10px] shrink-0">{r.label}</Badge>}
            <a href={r.url} target="_blank" rel="noreferrer" className="text-primary underline truncate flex-1">
              {r.url}
            </a>
            {canEdit && (
              <Button
                size="sm" variant="ghost"
                onClick={() => { if (!canEdit) return; if (confirm(t('student360.confirmDelete'))) del.mutate({ id: r.id, studentId }) }}
              >
                <Trash2 className="size-3.5" />
              </Button>
            )}
          </div>
        ))}
      </div>
      {adding && (
        <div className="grid grid-cols-[140px_1fr_auto] gap-2 mt-2">
          <Input placeholder={t('archive.labelPlaceholder')} value={label} onChange={e => setLabel(e.target.value)} />
          <Input placeholder="https://..." value={url} onChange={e => setUrl(e.target.value)} />
          <Button size="sm" onClick={save} disabled={!url.trim()}>{t('common.save')}</Button>
        </div>
      )}
    </div>
  )
}

// ────────────────────────── Auto-Diary (AI) ──────────────────────────
function AutoDiaryButton({ studentId, meeting, createdBy, authorName, canEdit }: {
  studentId: string
  meeting: ServiceMeeting
  createdBy?: string
  authorName?: string
  canEdit: boolean
}) {
  const t = useT()
  const create = useCreateServiceDiary()
  const bulkCreateFollowups = useBulkCreateFollowups()
  const updateMeeting = useUpdateServiceMeeting()
  const [open, setOpen] = useState(false)
  const [url, setUrl] = useState('')
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setUrl(meeting.reportUrl || '')
      setText('')
      setError(null)
    }
  }, [open, meeting.reportUrl])

  const run = async () => {
    if (!canEdit) return
    // 다이어리 일자는 미팅 일자를 따른다. 미팅 일자가 미래면 연도 오타일 수 있어 먼저 확인한다.
    if (meeting.meetingDate && meeting.meetingDate > todayKST() &&
        !confirm(`미팅 일자가 미래 날짜(${meeting.meetingDate})입니다. 다이어리도 이 날짜로 저장됩니다.\n미팅 일자를 먼저 고치려면 '취소'를 누르세요.`)) return
    setLoading(true)
    setError(null)
    try {
      const { data, error: fnError } = await supabase.functions.invoke('extract-meeting-diary', {
        body: { url: url || undefined, text: text || undefined },
      })
      if (fnError) {
        // The default message ("non-2xx") hides the real reason; read the body.
        let detail = fnError.message || String(fnError)
        const ctx = (fnError as { context?: Response }).context
        if (ctx && typeof ctx.text === 'function') {
          try {
            const raw = await ctx.text()
            try {
              const parsed = JSON.parse(raw) as { error?: string; message?: string }
              detail = parsed.error || parsed.message || raw || detail
            } catch {
              detail = raw || detail
            }
          } catch { /* ignore */ }
        }
        throw new Error(detail)
      }
      if (!data?.ok) throw new Error(data?.error || 'Extraction failed')

      // 혹시 AI가 한 필드에 JSON 을 통째로 담아 보내도 필드로 분해
      const d = normalizeDiaryEntry(data.diary as Record<string, string>)
      create.mutate(
        {
          studentId,
          entryDate: meeting.meetingDate || new Date().toISOString().slice(0, 10),
          agendaItems: d.agendaItems || undefined,
          meetingSummary: d.meetingSummary || undefined,
          extracurricularNotes: d.extracurricularNotes || undefined,
          identityNarrativeNotes: d.identityNarrativeNotes || undefined,
          questionsConcerns: d.questionsConcerns || undefined,
          nextMeetingAgenda: d.nextMeetingAgenda || undefined,
          nextMeetingDate: d.nextMeetingDate || undefined,
          followUpCommitments: d.followUpCommitments || undefined,
          assignments: d.assignments || undefined,
          criticalDates: d.criticalDates || undefined,
          criticalIssue: d.criticalIssue || undefined,
          authorId: authorName,
          createdBy,
        },
        {
          onSuccess: (created) => {
            if (created?.id) {
              const followupItems = splitFollowupText(d.followUpCommitments || '')
              if (followupItems.length) {
                bulkCreateFollowups.mutate({
                  studentId,
                  diaryId: created.id,
                  category: 'followup',
                  items: followupItems,
                  createdBy,
                })
              }
              const assignmentItems = splitFollowupText(d.assignments || '')
              if (assignmentItems.length) {
                bulkCreateFollowups.mutate({
                  studentId,
                  diaryId: created.id,
                  category: 'assignment',
                  items: assignmentItems,
                  createdBy,
                })
              }
            }
            // The meeting diary IS the report — mark the meeting as submitted so
            // dashboards/KPI/invoices stop showing it as 미제출.
            updateMeeting.mutate({
              id: meeting.id,
              studentId,
              reportStatus: 'submitted',
              reportUrl: url || meeting.reportUrl || undefined,
            })
            setOpen(false)
          },
          onError: (e) => setError((e as { message?: string })?.message || String(e)),
        },
      )
    } catch (e) {
      setError((e as { message?: string })?.message || String(e))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <span onClick={() => setOpen(true)}>
        <Button size="sm" variant="ghost" title={t('autoDiary.tooltip')}>
          <Sparkles className="size-3.5" />
        </Button>
      </span>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{t('autoDiary.title')}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">{t('autoDiary.help')}</p>
          <div>
            <Label className="text-xs">{t('autoDiary.urlLabel')}</Label>
            <Input
              placeholder="https://docs.google.com/... or drive.google.com/..."
              value={url}
              onChange={e => setUrl(e.target.value)}
            />
          </div>
          <div>
            <Label className="text-xs">{t('autoDiary.textLabel')}</Label>
            <Textarea
              placeholder={t('autoDiary.textPlaceholder')}
              value={text}
              onChange={e => setText(e.target.value)}
              rows={6}
            />
          </div>
          {error && (
            <p className="text-xs text-red-600 whitespace-pre-wrap">{error}</p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={loading}>
            {t('common.cancel')}
          </Button>
          <Button onClick={run} disabled={loading || (!url && !text)}>
            {loading ? <Loader2 className="size-4 mr-1 animate-spin" /> : <Sparkles className="size-4 mr-1" />}
            {t('autoDiary.generate')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ────────────────────────── Follow-up Checklist ──────────────────────────
function FollowupChecklist({ studentId, diaryId, fallbackText, createdBy, category = 'followup', labelKey = 'student360.followUpCommitments', label, showToggle = true, canEdit }: {
  studentId: string
  diaryId: string
  fallbackText?: string
  createdBy?: string
  category?: string
  labelKey?: string
  label?: string
  showToggle?: boolean
  canEdit: boolean
}) {
  const t = useT()
  const heading = label ?? t(labelKey)
  const { data: all = [] } = useServiceFollowups(studentId)
  const items = useMemo(
    () => all.filter(f => f.diaryId === diaryId && (f.category || 'followup') === category),
    [all, diaryId, category],
  )
  const toggle = useToggleFollowup()
  const create = useCreateFollowup()
  const update = useUpdateFollowup()
  const del = useDeleteFollowup()
  const bulkCreate = useBulkCreateFollowups()
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState('')

  const startEdit = (id: string, text: string) => { if (!canEdit) return; setEditingId(id); setEditDraft(text) }
  const saveEdit = () => {
    if (!canEdit) return
    const v = editDraft.trim()
    if (!editingId || !v) { setEditingId(null); return }
    update.mutate({ id: editingId, studentId, text: v }, { onSuccess: () => setEditingId(null), onError: reportSaveError })
  }

  // Nothing to render: no structured items AND no raw text
  if (!items.length && !fallbackText && !adding) {
    return (
      <div>
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-muted-foreground">{heading}</p>
          {canEdit && (
            <Button size="sm" variant="ghost" onClick={() => setAdding(true)}>
              <Plus className="size-3.5" />
            </Button>
          )}
        </div>
      </div>
    )
  }

  const save = () => {
    if (!canEdit) return
    const v = draft.trim()
    if (!v) { setAdding(false); return }
    create.mutate(
      { studentId, diaryId, category, text: v, createdBy },
      { onSuccess: () => { setDraft(''); setAdding(false) }, onError: reportSaveError },
    )
  }

  const doneCount = items.filter(i => i.done).length

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <p className="text-xs font-medium text-muted-foreground">
          {heading}
          {items.length > 0 && (
            <span className="ml-1 text-muted-foreground/70">
              {showToggle ? `(${doneCount}/${items.length})` : `(${items.length})`}
            </span>
          )}
        </p>
        {canEdit && (
          <Button size="sm" variant="ghost" onClick={() => setAdding(true)}>
            <Plus className="size-3.5" />
          </Button>
        )}
      </div>

      {/* 아직 체크 항목이 없고 텍스트만 있는 경우 — 텍스트를 보여주고,
          한 번의 클릭으로 체크 가능한 항목으로 바꿀 수 있게 한다.
          (예전 다이어리나 텍스트만 수정한 다이어리가 여기에 해당) */}
      {items.length === 0 && fallbackText && (
        <div className="space-y-1.5">
          <p className="text-sm whitespace-pre-wrap text-muted-foreground italic">{fallbackText}</p>
          {canEdit && splitFollowupText(fallbackText).length > 0 && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              disabled={bulkCreate.isPending}
              onClick={() => bulkCreate.mutate(
                { studentId, diaryId, category, items: splitFollowupText(fallbackText), createdBy },
                { onError: reportSaveError },
              )}
            >
              {t('student360.convertToChecklist')}
            </Button>
          )}
        </div>
      )}

      <ul className="space-y-1.5">
        {items.map(f => (
          <li key={f.id} className="flex items-center gap-2 text-sm">
            {showToggle && editingId !== f.id && (
              <Switch
                checked={f.done}
                disabled={!canEdit}
                onCheckedChange={(v) => { if (!canEdit) return; toggle.mutate({ id: f.id, studentId, done: !!v }) }}
                className="data-[state=checked]:bg-emerald-500 data-[state=unchecked]:bg-red-500"
              />
            )}
            {editingId === f.id ? (
              <>
                <Input
                  value={editDraft}
                  onChange={e => setEditDraft(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') saveEdit(); if (e.key === 'Escape') setEditingId(null) }}
                  className="flex-1 h-8"
                  autoFocus
                />
                <Button size="sm" onClick={saveEdit} disabled={!editDraft.trim()}>{t('common.save')}</Button>
                <Button size="sm" variant="outline" onClick={() => setEditingId(null)}>{t('common.cancel')}</Button>
              </>
            ) : (
              <>
                {showToggle && f.done && (
                  <Badge variant="outline" className="shrink-0 text-[10px] px-1.5 py-0 bg-emerald-50 text-emerald-700 border-emerald-200">완료됨</Badge>
                )}
                <span className={`flex-1 ${showToggle && f.done ? 'line-through text-muted-foreground' : ''}`}>
                  {f.text}
                </span>
                {/* 「① … ② …」 처럼 여러 건이 한 줄에 들어가 있는 기존 항목 —
                    쪼개면 건별로 체크할 수 있다. 쪼갠 뒤 원래 항목은 지운다. */}
                {canEdit && !f.done && splitFollowupText(f.text).length > 1 && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 shrink-0 gap-1 border-violet-300 px-2 text-xs text-violet-700 hover:bg-violet-50 hover:text-violet-900"
                    title="한 줄에 몰려 있는 약속을 건별 체크 항목으로 나눕니다"
                    disabled={bulkCreate.isPending || del.isPending}
                    onClick={() => bulkCreate.mutate(
                      { studentId, diaryId, category, items: splitFollowupText(f.text), createdBy },
                      {
                        // 먼저 쪼갠 것을 넣고, 들어간 걸 확인한 뒤에 원본을 지운다
                        onSuccess: () => del.mutate({ id: f.id, studentId }),
                        onError: reportSaveError,
                      },
                    )}
                  >
                    <Scissors className="size-3.5" />
                    {splitFollowupText(f.text).length}건으로 나누기
                  </Button>
                )}
                {canEdit && (
                  <Button size="sm" variant="ghost" className="text-muted-foreground hover:text-primary" onClick={() => startEdit(f.id, f.text)}>
                    <Pencil className="size-3.5" />
                  </Button>
                )}
                {canEdit && (
                  <Button size="sm" variant="ghost" onClick={() => { if (!canEdit) return; del.mutate({ id: f.id, studentId }) }}>
                    <Trash2 className="size-3.5" />
                  </Button>
                )}
              </>
            )}
          </li>
        ))}
      </ul>

      {adding && (
        <div className="flex gap-2 mt-2">
          <Input
            placeholder={t('followup.placeholder')}
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') save() }}
            className="flex-1"
            autoFocus
          />
          <Button size="sm" onClick={save} disabled={!draft.trim()}>
            {t('common.save')}
          </Button>
          <Button size="sm" variant="outline" onClick={() => { setDraft(''); setAdding(false) }}>
            {t('common.cancel')}
          </Button>
        </div>
      )}
    </div>
  )
}
