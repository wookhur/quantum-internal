import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { User, UserRole, Department, EmploymentType, WorkerType } from '@/types'

function mapProfile(row: Record<string, unknown>): User {
  return {
    id: row.id as string,
    email: row.email as string,
    name: row.name as string,
    role: row.role as UserRole,
    department: (row.department as Department) || undefined,
    position: (row.position as string) || undefined,
    employmentType: (row.employment_type as EmploymentType) || undefined,
    employmentTypes: (() => {
      const arr = row.employment_types as EmploymentType[] | null
      if (arr && arr.length) return arr
      return row.employment_type ? [row.employment_type as EmploymentType] : []
    })(),
    contractStartDate: (row.contract_start_date as string) || undefined,
    contractEndDate: (row.contract_end_date as string) || undefined,
    hireDate: (row.hire_date as string) || undefined,
    isExternal: (row.is_external as boolean) || false,
    isPartner: (row.is_partner as boolean) || false,
    partnerAcademy: (row.partner_academy as string) || undefined,
    canApproveOrders: (row.can_approve_orders as boolean) || false,
    canApproveLeave: (row.can_approve_leave as boolean) || false,
    canEditAttendance: (row.can_edit_attendance as boolean) || false,
    isAccount: (row.is_account as boolean) || false,
    isServiceSupervisor: (row.is_service_supervisor as boolean) || false,
    workScheduleRequired: (row.work_schedule_required as boolean) || false,
    workerType: (row.worker_type as WorkerType) || undefined,
    resigned: (row.resigned as boolean) || false,
    avatarUrl: (row.avatar_url as string) || undefined,
    createdAt: row.created_at as string,
  }
}

/** Fetch all user profiles */
export function useProfiles() {
  return useQuery({
    queryKey: ['profiles'],
    // Always refetch on mount so newly-added employees show up promptly
    refetchOnMount: 'always',
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .order('name', { ascending: true })
      if (error) throw error
      return (data || []).map((r) => mapProfile(r as Record<string, unknown>))
    },
  })
}

/** Update a user's profile (role, department, position, etc.) */
export function useUpdateProfile() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...updates }: {
      id: string
      role?: UserRole
      department?: Department | null
      position?: string | null
      employmentType?: EmploymentType | null
      employmentTypes?: EmploymentType[] | null
      workerType?: WorkerType | null
      contractStartDate?: string | null
      contractEndDate?: string | null
      hireDate?: string | null
      name?: string
      isExternal?: boolean
      isPartner?: boolean
      partnerAcademy?: string | null
      canApproveOrders?: boolean
      canApproveLeave?: boolean
      canEditAttendance?: boolean
      isAccount?: boolean
      isServiceSupervisor?: boolean
      workScheduleRequired?: boolean
      resigned?: boolean
      resignedAt?: string | null
    }) => {
      const row: Record<string, unknown> = { updated_at: new Date().toISOString() }
      if (updates.role !== undefined) row.role = updates.role
      if (updates.department !== undefined) row.department = updates.department
      if (updates.position !== undefined) row.position = updates.position
      if (updates.employmentType !== undefined) row.employment_type = updates.employmentType
      if (updates.employmentTypes !== undefined) {
        row.employment_types = updates.employmentTypes
        // keep single column in sync (first value) for backward compat
        row.employment_type = updates.employmentTypes?.[0] ?? null
      }
      if (updates.workerType !== undefined) row.worker_type = updates.workerType
      if (updates.contractStartDate !== undefined) row.contract_start_date = updates.contractStartDate
      if (updates.contractEndDate !== undefined) row.contract_end_date = updates.contractEndDate
      if (updates.hireDate !== undefined) row.hire_date = updates.hireDate
      if (updates.name !== undefined) row.name = updates.name
      if (updates.isExternal !== undefined) row.is_external = updates.isExternal
      if (updates.isPartner !== undefined) row.is_partner = updates.isPartner
      if (updates.partnerAcademy !== undefined) row.partner_academy = updates.partnerAcademy
      if (updates.canApproveOrders !== undefined) row.can_approve_orders = updates.canApproveOrders
      if (updates.canApproveLeave !== undefined) row.can_approve_leave = updates.canApproveLeave
      if (updates.canEditAttendance !== undefined) row.can_edit_attendance = updates.canEditAttendance
      if (updates.isAccount !== undefined) row.is_account = updates.isAccount
      if (updates.isServiceSupervisor !== undefined) row.is_service_supervisor = updates.isServiceSupervisor
      if (updates.workScheduleRequired !== undefined) row.work_schedule_required = updates.workScheduleRequired
      if (updates.resigned !== undefined) row.resigned = updates.resigned
      if (updates.resignedAt !== undefined) row.resigned_at = updates.resignedAt

      const { data, error } = await supabase
        .from('profiles')
        .update(row)
        .eq('id', id)
        .select()
        .single()
      if (error) throw error
      return mapProfile(data as Record<string, unknown>)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['profiles'] })
    },
  })
}

// ============ FEATURE ACCESS ============

export type FeatureModule =
  | 'dashboard'
  | 'sales'
  | 'marketing'
  | 'finance'
  | 'invoice'
  | 'service'
  | 'planning'
  | 'hr'
  | 'partner'
  | 'game'
  | 'my_incentive'

/** Every navigable route and which module (package) it belongs to */
export interface NavRouteDef {
  path: string
  labelKey: string
  module: FeatureModule
  /** True = 라우트는 살아있지만 현재 사이드바 메뉴에는 없는 페이지(직접 링크/리다이렉트로만 접근).
   *  접근 권한은 그대로 적용되지만 설정 UI에서는 '숨김'으로 구분 표시한다. */
  hidden?: boolean
}

export const NAV_ROUTE_DEFS: NavRouteDef[] = [
  // ── Common (dashboard package) ──
  { path: '/dashboard', labelKey: 'nav.dashboard', module: 'dashboard' },
  { path: '/calendar', labelKey: 'nav.calendar', module: 'dashboard', hidden: true },
  { path: '/tasks', labelKey: 'nav.taskBoard', module: 'dashboard' },
  { path: '/daily-tasks', labelKey: 'nav.dailyTask', module: 'dashboard' },
  { path: '/my-todos', labelKey: 'nav.myTodo', module: 'dashboard' },
  { path: '/messages', labelKey: 'nav.messages', module: 'dashboard' },
  { path: '/person', labelKey: 'nav.personProfile', module: 'dashboard', hidden: true },
  { path: '/common/meeting-agenda', labelKey: 'nav.meetingAgenda', module: 'dashboard' },
  { path: '/common/expense-requests', labelKey: 'nav.expenseRequests', module: 'dashboard' },
  { path: '/common/coupang-orders', labelKey: 'nav.coupangOrders', module: 'dashboard' },
  { path: '/common/archive', labelKey: 'nav.archive', module: 'dashboard' },
  // ── Sales ──
  { path: '/sales/leads', labelKey: 'nav.leadManagement', module: 'sales' },
  { path: '/sales/cold-call', labelKey: 'nav.coldCall', module: 'sales' },
  { path: '/sales/pipeline', labelKey: 'nav.pipeline', module: 'sales' },
  { path: '/sales/meetings', labelKey: 'nav.meetingRecords', module: 'sales' },
  { path: '/sales/funnel', labelKey: 'nav.salesFunnel', module: 'sales' },
  { path: '/sales/performance', labelKey: 'nav.salesPerformance', module: 'sales' },
  // ── Marketing ──
  { path: '/marketing/metrics', labelKey: 'nav.marketingMetrics', module: 'marketing' },
  { path: '/marketing/ads', labelKey: 'nav.adPerformance', module: 'marketing' },
  { path: '/marketing/events', labelKey: 'nav.eventManagement', module: 'marketing', hidden: true },
  { path: '/marketing/videos', labelKey: 'nav.videoContent', module: 'marketing', hidden: true },
  { path: '/marketing/seminars', labelKey: 'nav.seminars', module: 'marketing' },
  { path: '/marketing/qna', labelKey: 'nav.homepageQna', module: 'marketing' },
  { path: '/marketing/weekly-report', labelKey: 'nav.marketingWeeklyReport', module: 'marketing' },
  // ── Service ──
  { path: '/service/dashboard', labelKey: 'nav.serviceDashboard', module: 'service' },
  { path: '/service/student-360', labelKey: 'nav.student360', module: 'service' },
  { path: '/service/applications', labelKey: 'nav.applicationStatus', module: 'service' },
  { path: '/service/weekly-report', labelKey: 'nav.weeklyReport', module: 'service' },
  { path: '/service/external-fees', labelKey: 'nav.externalFees', module: 'finance' },
  // ── Finance ──
  { path: '/finance/dashboard', labelKey: 'nav.financeDashboard', module: 'finance', hidden: true },
  { path: '/consulting/clients', labelKey: 'nav.contractManagement', module: 'finance' },
  { path: '/consulting/collections', labelKey: 'nav.monthlyCollection', module: 'finance' },
  { path: '/finance/receivables', labelKey: 'nav.receivables', module: 'finance' },
  { path: '/finance/invoices', labelKey: 'nav.invoices', module: 'finance' },
  { path: '/finance/receipts', labelKey: 'nav.receipts', module: 'finance' },
  { path: '/finance/wire-invoice', labelKey: 'nav.wireInvoice', module: 'finance' },
  { path: '/finance/incentives/by-contract', labelKey: 'nav.incentives', module: 'finance', hidden: true },
  { path: '/finance/incentives/by-person', labelKey: 'nav.incentives', module: 'finance', hidden: true },

  // 3분류: 개인 파트너 / 사업자 파트너 / 세일즈 인센티브.
  // 권한 보존을 위해 기존 경로를 재사용한다(freelancer-individual=개인, partner-business=사업자).
  { path: '/invoices/freelancer-individual', labelKey: 'nav.invoiceIndividualPartner', module: 'invoice' },
  { path: '/invoices/partner-business', labelKey: 'nav.invoiceBusinessPartner', module: 'invoice' },
  { path: '/invoices/sales-incentive', labelKey: 'nav.invoiceSalesIncentive', module: 'invoice' },
  { path: '/invoices/settings', labelKey: 'nav.invoiceSettings', module: 'invoice' },
  // ── Planning ──
  { path: '/planning/overview', labelKey: 'nav.overview', module: 'planning' },
  { path: '/planning/projection', labelKey: 'nav.revenueProjection', module: 'planning' },
  { path: '/planning/employees', labelKey: 'nav.employeePerformance', module: 'planning', hidden: true },
  { path: '/planning/cashflow', labelKey: 'nav.cashflow', module: 'planning' },
  // ── HR ──
  { path: '/hr/attendance', labelKey: 'nav.attendance', module: 'hr' },
  { path: '/hr/leave', labelKey: 'nav.leaveManagement', module: 'hr' },
  { path: '/hr/kpi-targets', labelKey: 'nav.kpiTargets', module: 'hr' },
  { path: '/hr/employees', labelKey: 'nav.accessControl', module: 'hr' },
  { path: '/hr/personal-info', labelKey: 'nav.personalInfo', module: 'hr' },
  // ── Partner ──
  { path: '/partner/students', labelKey: 'nav.partnerStudents', module: 'partner' },
  { path: '/partner/instructors', labelKey: 'nav.partnerInstructors', module: 'partner' },
  { path: '/partner/tutors', labelKey: 'nav.partnerTutors', module: 'partner' },
  { path: '/partner/mentors', labelKey: 'nav.mentors', module: 'partner' },
  { path: '/finance/dashboard', labelKey: 'nav.financeDashboard', module: 'finance' },
  { path: '/partner/companies', labelKey: 'nav.partnerCompanies', module: 'partner' },
  { path: '/partner/programs', labelKey: 'nav.partnerPrograms', module: 'partner' },
  { path: '/partner/price-guide', labelKey: 'nav.salesPriceGuide', module: 'partner' },
  { path: '/partner/contracts', labelKey: 'nav.partnerContracts', module: 'partner' },
  { path: '/partner/calendar', labelKey: 'nav.calendar', module: 'partner', hidden: true },
  // ── Game ──
  { path: '/game', labelKey: 'nav.trexRunner', module: 'game' },
]

/** Module (package) definitions for display */
export const FEATURE_MODULES: { key: FeatureModule; labelKey: string; descriptionKey: string }[] = [
  { key: 'dashboard', labelKey: 'access.pkg.dashboard', descriptionKey: 'access.pkg.dashboardDesc' },
  { key: 'sales', labelKey: 'access.pkg.sales', descriptionKey: 'access.pkg.salesDesc' },
  { key: 'marketing', labelKey: 'access.pkg.marketing', descriptionKey: 'access.pkg.marketingDesc' },
  { key: 'service', labelKey: 'access.pkg.service', descriptionKey: 'access.pkg.serviceDesc' },
  { key: 'finance', labelKey: 'access.pkg.finance', descriptionKey: 'access.pkg.financeDesc' },
  { key: 'invoice', labelKey: 'access.pkg.invoice', descriptionKey: 'access.pkg.invoiceDesc' },
  { key: 'planning', labelKey: 'access.pkg.planning', descriptionKey: 'access.pkg.planningDesc' },
  { key: 'hr', labelKey: 'access.pkg.hr', descriptionKey: 'access.pkg.hrDesc' },
  { key: 'partner', labelKey: 'access.pkg.partner', descriptionKey: 'access.pkg.partnerDesc' },
  { key: 'game', labelKey: 'access.pkg.game', descriptionKey: 'access.pkg.gameDesc' },
  { key: 'my_incentive', labelKey: 'access.pkg.myIncentive', descriptionKey: 'access.pkg.myIncentiveDesc' },
]

/**
 * 퇴사자인가.
 *
 * 퇴사 처리된 사람의 권한은 전부 죽어야 한다. 예전에는 '퇴사 플래그 + 계약종료일이
 * 지남' 일 때만 로그인을 막았는데, 계약종료일을 안 적어 두면 아무것도 안 막혔다.
 * 실제로 퇴사한 컨설턴트와 서비스 팀장의 권한이 그대로 살아 있었다.
 *
 * 그래서 플래그 하나로 끊는다. 다만 계약종료일이 아직 안 지났으면 재직 중으로
 * 본다 — 퇴사 예정자를 미리 등록해 두는 쓰임이 있기 때문이다.
 */
export function isResigned(
  user: { resigned?: boolean; contractEndDate?: string } | null | undefined,
  today?: string,
): boolean {
  if (!user?.resigned) return false
  const end = (user.contractEndDate || '').slice(0, 10)
  if (!end) return true
  const now = today || new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' })
  return now > end
}

/** Routes that require admin role — non-admins are always blocked */
export const ADMIN_ONLY_ROUTES: string[] = ['/hr/employees', '/hr/personal-info', '/partner/instructors', '/partner/mentors']

/** 서비스입금관리: 관리자(admin)만 열람/편집 */
export const SERVICE_FINANCE_ROUTES: string[] = ['/service/external-fees']

/** True for 관리자(admin)·재무담당(account) — 서비스입금관리 열람 및 수수료 수정 권한자. */
export function canManageServiceFinance(
  user: { role?: string; email?: string; resigned?: boolean; contractEndDate?: string } | null | undefined,
): boolean {
  if (!user || isResigned(user)) return false
  return user.role === 'admin' || user.role === 'account'
}

/** 인보이스설정 — 연 관리비처럼 '얼마를 받을지'를 정하는 값이 모여 있다. */
export const INVOICE_SETTINGS_ROUTES: string[] = ['/invoices/settings']

/**
 * 인보이스설정 권한 — 관리자(대표·부대표)와 재무담당(재무이사)만.
 *
 * 컨설턴트가 제 연 관리비를 스스로 정할 수 있으면 안 된다. 그래서 역할 기본값이나
 * 접근권한 관리에서 인보이스 게시판을 열어 준 사람에게도 이 메뉴는 따로 막는다.
 */
export function canManageInvoiceSettings(
  user: {
    role?: string; email?: string; isAccount?: boolean
    resigned?: boolean; contractEndDate?: string
  } | null | undefined,
): boolean {
  if (!user || isResigned(user)) return false
  return user.role === 'admin' || canAccessAccount(user)
}

/**
 * 학부모 소통 제안('로드') 열람 권한 — 서비스팀 총괄(슈퍼바이저) 전용.
 *
 * 이 화면은 컨설턴트가 올린 미팅 기록을 읽고 '이 담당자가 지금 무엇을 놓치고 있는지'를
 * 짚는 슈퍼바이징 도구다. 컨설턴트 본인이 자기 평가를 미리 보는 자리가 아니고, 서비스
 * 게시판을 열람하는 전 직원이 남의 담당 학생 사정을 들여다볼 자리도 아니다. 그래서
 * 역할 기본값이나 접근권한 관리에서 서비스 게시판을 열어 준 사람에게도 따로 막는다.
 *
 * 기준은 profiles.is_service_supervisor 플래그 하나다. 역할(admin·c_level·
 * service_manager)로 묶지 않은 것은 의도다 — 역할로 묶으면 그 역할을 받은 사람이
 * 늘어날 때마다 이 화면이 조용히 따라 열린다. 누가 보는지를 사람이 직접 정한다.
 *
 * 권한을 주고 뺄 때는 SQL 한 줄:
 *   update profiles set is_service_supervisor = true  where name = '홍길동';
 *   update profiles set is_service_supervisor = false where name = '홍길동';
 */
export function canSuperviseService(
  user: { isServiceSupervisor?: boolean; resigned?: boolean; contractEndDate?: string } | null | undefined,
): boolean {
  if (isResigned(user)) return false
  return user?.isServiceSupervisor === true
}

/**
 * 주간 출근 스케줄을 적어야 하는 사람인가 — profiles.work_schedule_required.
 *
 * 역할(role)로는 가를 수 없다는 것이 확인됐다. 이준형·양은영·Danny Kim 은 계정이
 * freelancer 지만 실제로 학생을 담당하는 컨설턴트고(consultants.ts 의 레거시 명부),
 * 반대로 external 계정 중에도 서비스 대시보드가 열린 사람이 있다. 그래서 사람이
 * 직접 정한 플래그 하나만 본다.
 *
 *   update profiles set work_schedule_required = true where email = '...';
 */
export function mustEnterWorkSchedule(
  user: { workScheduleRequired?: boolean; resigned?: boolean; contractEndDate?: string } | null | undefined,
): boolean {
  if (isResigned(user)) return false
  return user?.workScheduleRequired === true
}

/**
 * 직원 근무표를 '볼' 수 있는가 — 적는 것과는 다른 문제다.
 *
 * 적는 사람은 당연히 보고, 그 밖에는 내부 직원만 본다. 외부·프리랜서 계정에까지
 * 전 직원 근무 일정을 펼쳐 둘 이유는 없다. (접근권한 관리에서 서비스 대시보드를
 * 열어 준 외부 계정이 실제로 있다.)
 */
export function canViewWorkSchedule(
  user: {
    role?: string; isExternal?: boolean; workScheduleRequired?: boolean
    resigned?: boolean; contractEndDate?: string
  } | null | undefined,
): boolean {
  if (!user || isResigned(user)) return false
  if (mustEnterWorkSchedule(user)) return true
  const outsider = user.role === 'freelancer' || user.role === 'external' || user.isExternal === true
  return !outsider
}

/** 전체 게시판 접근 등급(admin·account). account(재무담당)는 재무만이 아니라 전사 게시판을 봄. */
export function isFullAccessRole(
  user: { role?: string; resigned?: boolean; contractEndDate?: string } | null | undefined,
): boolean {
  if (isResigned(user)) return false
  return user?.role === 'admin' || user?.role === 'account'
}

/** 재무(account) 화면 접근 권한 — admin과 독립. 재정대시보드·인보이스 승인/수령 게이팅에 사용.
 *  account 등급 · is_account 플래그 · (호환)회계 공용 이메일 중 하나면 허용. */
export function canAccessAccount(
  user: {
    role?: string; email?: string; isAccount?: boolean
    resigned?: boolean; contractEndDate?: string
  } | null | undefined,
): boolean {
  if (!user || isResigned(user)) return false
  return user.role === 'account'
    || user.isAccount === true
    || (user.email || '').toLowerCase() === 'accounting@quantumadmissions.com'
}

/** 재무 권한자만 열람 가능한 라우트(재정대시보드). admin이라도 account 없으면 차단. */
export const ACCOUNT_ONLY_ROUTES: string[] = ['/finance/dashboard']
// 내부직원(내부 스태프) 전용 — 외부/프리랜서/외부표시 계정은 기본 제외 (명시 부여 시 허용)
export const INTERNAL_ONLY_ROUTES: string[] = ['/common/archive', '/common/meeting-agenda', '/common/expense-requests']

/** 파트너 게시판 3종 — 서비스팀(department='service') 소속에게 열람 허용 */
export const PARTNER_BOARD_ROUTES: string[] = ['/partner/students', '/partner/companies', '/partner/contracts']

/** 전 직원에게 열람·편집 오픈되는 게시판(역할·모듈·커스텀 설정과 무관하게 항상 허용) */
export const OPEN_TO_ALL_ROUTES: string[] = ['/partner/tutors', '/common/meeting-agenda', '/common/expense-requests']

/**
 * 딸림 게시판 — 원본과 같은 자료를 다르게 보여 줄 뿐인 화면.
 *
 * 게시판이 새로 생기면 권한을 한 사람씩 다시 줘야 하는데, 원본에서 이미 볼 수
 * 있는 것만 모아 보여 주는 화면까지 그러면 '자물쇠 걸린 새 메뉴'가 남는다.
 * 여기 적은 짝은 원본을 보는 사람이 같이 본다.
 *
 * 원본보다 더 많은 것이 보이는 화면은 여기 넣으면 안 된다.
 */
export const COMPANION_ROUTES: Record<string, string[]> = {
  // 원서 현황 = Student 360 에 있던 원서서비스 학생이 옮겨 간 곳. 같은 service_students 를
  // 나눠 본 것일 뿐, 전에 Student 360 에서 보이던 것보다 늘어나지 않는다. 자동으로 같이
  // 열어 주지 않으면 Student 360 만 받은 사람이 원서서비스 학생을 통째로 못 보게 된다.
  '/service/student-360': ['/service/applications'],
}

/** Get all route paths for a module */
export function getRoutesForModule(mod: FeatureModule): string[] {
  return NAV_ROUTE_DEFS.filter(r => r.module === mod).map(r => r.path)
}

/** Get all route paths for a list of modules */
function expandModulesToRoutes(modules: FeatureModule[]): string[] {
  return NAV_ROUTE_DEFS.filter(r => modules.includes(r.module)).map(r => r.path)
}

/** Default feature access per role (module-level) */
export const ROLE_DEFAULT_ACCESS: Record<UserRole, FeatureModule[]> = {
  admin: ['dashboard', 'sales', 'marketing', 'finance', 'invoice', 'service', 'planning', 'hr', 'partner', 'game', 'my_incentive'],
  c_level: ['dashboard', 'sales', 'marketing', 'finance', 'invoice', 'service', 'planning', 'hr', 'partner', 'game', 'my_incentive'],
  // 재무 전담: 재정·인보이스 중심 (영업/기획/인사 등 비재무 화면 제외)
  account: ['dashboard', 'finance', 'invoice', 'game', 'my_incentive'],
  sales_manager: ['dashboard', 'sales', 'marketing', 'service', 'finance', 'invoice', 'planning', 'hr', 'partner', 'game', 'my_incentive'],
  service_manager: ['dashboard', 'sales', 'marketing', 'service', 'finance', 'hr', 'game'],
  marketing_manager: ['dashboard', 'marketing', 'game'],
  consultant: ['dashboard', 'sales', 'marketing', 'service', 'finance', 'invoice', 'hr', 'game', 'my_incentive'],
  freelancer: ['dashboard', 'service', 'finance', 'invoice', 'game', 'my_incentive'],
  external: ['dashboard', 'game'],
}

export interface FeatureAccessRecord {
  id: string
  userId: string
  enabledModules: FeatureModule[]
  /** Per-route overrides. If non-empty, used instead of module expansion. */
  enabledRoutes: string[]
  /** 편집(수정) 가능 라우트. `undefined` = 레거시(설정된 적 없음) → 열람 가능한 모든 게시판 편집 허용.
   *  배열이면 명시적 설정: 여기 포함된 게시판만 편집, 나머지는 뷰어(읽기전용). */
  editRoutes?: string[]
  updatedAt: string
}

/** Fetch feature access for all users */
export function useFeatureAccess() {
  return useQuery({
    queryKey: ['feature-access'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('feature_access')
        .select('*')
      if (error) {
        console.warn('feature_access table not found, using role defaults:', error.message)
        return [] as FeatureAccessRecord[]
      }
      return (data || []).map((r: Record<string, unknown>) => ({
        id: r.id as string,
        userId: r.user_id as string,
        enabledModules: (r.enabled_modules as FeatureModule[]) || [],
        enabledRoutes: (r.enabled_routes as string[]) || [],
        // null/컬럼없음 → undefined(레거시, 전체 편집 허용). 배열이면 명시적 설정.
        editRoutes: (r.edit_routes as string[] | null) ?? undefined,
        updatedAt: r.updated_at as string,
      }))
    },
  })
}

/** Upsert feature access for a user */
export function useUpdateFeatureAccess() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ userId, enabledModules, enabledRoutes, editRoutes }: {
      userId: string
      enabledModules: FeatureModule[]
      enabledRoutes: string[]
      editRoutes?: string[]
    }) => {
      const row: Record<string, unknown> = {
        user_id: userId,
        enabled_modules: enabledModules,
        enabled_routes: enabledRoutes,
        updated_at: new Date().toISOString(),
      }
      if (editRoutes !== undefined) row.edit_routes = editRoutes
      const { data, error } = await supabase
        .from('feature_access')
        .upsert(row, { onConflict: 'user_id' })
        .select()
        .single()
      if (error) throw error
      return data
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['feature-access'] })
    },
  })
}

/**
 * Get the set of enabled route paths for a user.
 * Admin always gets ALL routes (never blocked by stale custom records).
 * Others: custom enabledRoutes > custom enabledModules (expand) > role defaults (expand).
 */
export function getEffectiveRoutes(
  user: User,
  featureAccessRecords: FeatureAccessRecord[],
): string[] {
  // 퇴사자는 어떤 게시판도 열리지 않는다 — 역할이 admin 이어도 마찬가지다
  if (isResigned(user)) return []
  // 전체 접근(admin·account): 모든 라우트. (단, 아래 재정대시보드 필터는 이들에게도 적용됨)
  const isAdmin = isFullAccessRole(user)
  const custom = featureAccessRecords.find(r => r.userId === user.id)
  let routes: string[]
  if (isAdmin) {
    routes = NAV_ROUTE_DEFS.map(r => r.path)
  } else {
    if (custom) {
      // enabledRoutes(있으면)는 게시판별로 명시 저장된 권위 있는 목록이다.
      // 모듈 확장과 병합하면 '없음'으로 끈 게시판이 모듈 확장으로 되살아나므로(뷰어로 복원되는 버그)
      // 병합하지 않고 enabledRoutes를 그대로 사용한다. (없을 때만 모듈 확장으로 폴백)
      if (custom.enabledRoutes.length > 0) {
        routes = custom.enabledRoutes
      } else {
        routes = expandModulesToRoutes(custom.enabledModules)
      }
    } else {
      // Role defaults
      const defaultModules = ROLE_DEFAULT_ACCESS[user.role] || ROLE_DEFAULT_ACCESS.external
      routes = expandModulesToRoutes(defaultModules)
    }
  }
  // 관리자전용 라우트는 역할 기본값에서는 비-admin에게 제외하되,
  // 접근권한 관리에서 '명시적으로' 부여한 경우(custom.enabledRoutes에 존재)는 관리자의 의도대로 허용.
  const hasExplicitRoutes = !!custom && custom.enabledRoutes.length > 0
  let result = (isAdmin || hasExplicitRoutes) ? routes : routes.filter(r => !ADMIN_ONLY_ROUTES.includes(r))
  // 서비스입금관리는 재무 권한자(대표·부대표·재무이사)만 열람
  if (!canManageServiceFinance(user)) {
    result = result.filter(r => !SERVICE_FINANCE_ROUTES.includes(r))
  }
  // 재정대시보드는 account(재무) 권한자만 — admin이라도 account 없으면 제외
  if (!canAccessAccount(user)) {
    result = result.filter(r => !ACCOUNT_ONLY_ROUTES.includes(r))
  }
  // 인보이스설정은 대표·부대표·재무이사만 — 명시 부여로도 열리지 않는다.
  // 컨설턴트가 제 연 관리비를 고칠 수 있게 되면 안 되기 때문이다.
  if (!canManageInvoiceSettings(user)) {
    result = result.filter(r => !INVOICE_SETTINGS_ROUTES.includes(r))
  }
  // 내부직원 전용(Archive 등): 외부/프리랜서/외부표시 계정은 기본 제외(명시 부여 시 허용)
  const isExternalUser = user.role === 'external' || user.role === 'freelancer' || user.isExternal === true
  if (isExternalUser && !hasExplicitRoutes) {
    result = result.filter(r => !INTERNAL_ONLY_ROUTES.includes(r))
  }
  // 서비스팀(department='service') 소속은 파트너 게시판 3종을 열람
  if (user.department === 'service') {
    const set = new Set(result)
    for (const r of PARTNER_BOARD_ROUTES) set.add(r)
    result = [...set]
  }
  // 전 직원 오픈 게시판은 항상 추가(잠금 해제)
  {
    const set = new Set(result)
    for (const r of OPEN_TO_ALL_ROUTES) set.add(r)
    result = [...set]
  }
  // 딸림 게시판 — 원본 게시판을 보는 사람은 같이 본다
  {
    const set = new Set(result)
    for (const [source, companions] of Object.entries(COMPANION_ROUTES)) {
      if (!set.has(source)) continue
      for (const c of companions) set.add(c)
    }
    result = [...set]
  }
  return result
}

/**
 * 편집(수정) 가능한 라우트 집합.
 * - admin: 모든 라우트 편집 가능.
 * - 커스텀 접근 기록의 editRoutes가 배열이면 그 목록만 편집(열람 가능 범위 내로 제한).
 * - editRoutes가 없거나(레거시) 커스텀 기록이 없으면 → 열람 가능한 모든 라우트를 편집 허용
 *   (기존 동작 보존: 보이는 게시판은 수정 가능).
 */
export function getEffectiveEditRoutes(
  user: User,
  featureAccessRecords: FeatureAccessRecord[],
): string[] {
  if (isFullAccessRole(user)) {
    // 재정대시보드는 account 없으면 편집도 불가(열람과 동일 기준)
    const all = NAV_ROUTE_DEFS.map(r => r.path)
    const ok = canAccessAccount(user) ? all : all.filter(r => !ACCOUNT_ONLY_ROUTES.includes(r))
    return canManageInvoiceSettings(user) ? ok : ok.filter(r => !INVOICE_SETTINGS_ROUTES.includes(r))
  }
  const viewable = getEffectiveRoutes(user, featureAccessRecords)
  const custom = featureAccessRecords.find(r => r.userId === user.id)
  if (custom && custom.editRoutes !== undefined) {
    const editable = new Set(custom.editRoutes)
    // 전 직원 오픈 게시판은 편집도 항상 허용
    for (const r of OPEN_TO_ALL_ROUTES) editable.add(r)
    // 딸림 게시판은 원본과 같은 권한 — 원본을 고칠 수 있으면 여기서도 고친다.
    // (열람과 기준이 다르면 '보이는데 아무것도 안 되는' 화면이 된다)
    for (const [source, companions] of Object.entries(COMPANION_ROUTES)) {
      if (!editable.has(source)) continue
      for (const c of companions) editable.add(c)
    }
    return viewable.filter(r => editable.has(r))
  }
  // 레거시/기본: 보이는 게시판 전부 편집 허용
  return viewable
}

/**
 * Get enabled modules (for sidebar section-level visibility).
 * Kept for backward compatibility.
 */
export function getEffectiveModules(
  user: User,
  featureAccessRecords: FeatureAccessRecord[],
): FeatureModule[] {
  const routes = getEffectiveRoutes(user, featureAccessRecords)
  // Derive modules from routes
  const modules = new Set<FeatureModule>()
  for (const r of routes) {
    const def = NAV_ROUTE_DEFS.find(d => d.path === r)
    if (def) modules.add(def.module)
  }
  return [...modules]
}
