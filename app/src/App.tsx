import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider } from '@/contexts/AuthContext'
import { LanguageProvider } from '@/i18n/LanguageContext'
import { ProtectedRoute } from '@/components/ProtectedRoute'
import { AppLayout } from '@/components/layout/AppLayout'
import { LoginPage } from '@/pages/auth/LoginPage'
import { DashboardPage } from '@/pages/dashboard/DashboardPage'
import { LeadsPage } from '@/pages/sales/LeadsPage'
import { LeadDetailPage } from '@/pages/sales/LeadDetailPage'
import { PipelinePage } from '@/pages/sales/PipelinePage'
import { SalesPerformancePage } from '@/pages/sales/SalesPerformancePage'
import { MeetingsPage } from '@/pages/sales/MeetingsPage'
import { ColdCallPage } from '@/pages/sales/ColdCallPage'
// TodosPage merged into TaskBoardPage
import { CalendarPage } from '@/pages/common/CalendarPage'
import { GamePage } from '@/pages/common/GamePage'
import { ContractsPage } from '@/pages/consulting/ContractsPage'
import { ContractDetailPage } from '@/pages/consulting/ContractDetailPage'
import { MonthlyCollectionPage } from '@/pages/consulting/MonthlyCollectionPage'
import { ReceivablesPage } from '@/pages/finance/ReceivablesPage'
import { InvoicesPage } from '@/pages/finance/InvoicesPage'
import { ReceiptsPage } from '@/pages/finance/ReceiptsPage'
import { WireInvoicePage } from '@/pages/finance/WireInvoicePage'
import { IncentiveByContractPage } from '@/pages/finance/IncentiveByContractPage'
import { IncentiveByPersonPage } from '@/pages/finance/IncentiveByPersonPage'
import { FinanceDashboardPage } from '@/pages/finance/FinanceDashboardPage'
import { MarketingMetricsPage } from '@/pages/marketing/MarketingMetricsPage'
import { AdCampaignsPage } from '@/pages/marketing/AdCampaignsPage'
// EventsPage merged into CalendarPage
import { VideoProjectsPage } from '@/pages/marketing/VideoProjectsPage'
import { SalesFunnelPage } from '@/pages/sales/SalesFunnelPage'
import { PlanningOverviewPage } from '@/pages/planning/PlanningOverviewPage'
import { RevenueProjectionPage } from '@/pages/planning/RevenueProjectionPage'
import { AccessManagementPage } from '@/pages/planning/AccessManagementPage'
// EmployeePerformancePage merged into KpiTargetsPage
import { KpiTargetsPage } from '@/pages/planning/KpiTargetsPage'
import { CashflowPage } from '@/pages/planning/CashflowPage'
import { AttendancePage } from '@/pages/planning/AttendancePage'
import { LeaveManagementPage } from '@/pages/hr/LeaveManagementPage'
import { AttendanceKioskPage } from '@/pages/planning/AttendanceKioskPage'
import { PersonalInfoPage } from '@/pages/hr/PersonalInfoPage'
import { EmployeeFormPage } from '@/pages/hr/EmployeeFormPage'
import { ServiceDashboardPage } from '@/pages/service/ServiceDashboardPage'
import { Student360Page } from '@/pages/service/Student360Page'
import { WeeklyReportPage } from '@/pages/service/WeeklyReportPage'
import { ApplicationStatusPage } from '@/pages/service/ApplicationStatusPage'
import { MarketingWeeklyReportPage } from '@/pages/marketing/MarketingWeeklyReportPage'
import { ExternalFeesPage } from '@/pages/service/ExternalFeesPage'
import { MessagesPage } from '@/pages/common/MessagesPage'
import { TaskBoardPage } from '@/pages/common/TaskBoardPage'
import { DailyTasksPage } from '@/pages/common/DailyTasksPage'
import { PersonalTodoPage } from '@/pages/common/PersonalTodoPage'
import { PersonProfilePage } from '@/pages/common/PersonProfilePage'
import { StudentPortalPage } from '@/pages/portal/StudentPortalPage'
import { CommissionRatesPage } from '@/pages/partner/CommissionRatesPage'
import { PartnerStudentsPage } from '@/pages/partner/PartnerStudentsPage'
import { PartnerInstructorsPage } from '@/pages/partner/PartnerInstructorsPage'
import { MentorsPage } from '@/pages/partner/MentorsPage'
import { TutorsPage } from '@/pages/partner/TutorsPage'
import { PartnerCompaniesPage } from '@/pages/partner/PartnerCompaniesPage'
import { ProgramsPage } from '@/pages/partner/ProgramsPage'
import { SalesPriceGuidePage } from '@/pages/partner/SalesPriceGuidePage'
import { FreelancerInvoicesPage } from '@/pages/finance/FreelancerInvoicesPage'
import InvoiceSettingsPage from '@/pages/invoices/InvoiceSettingsPage'
import { CoupangOrdersPage } from '@/pages/common/CoupangOrdersPage'
import { ExpenseRequestsPage } from '@/pages/common/ExpenseRequestsPage'
import { ArchivePage } from '@/pages/common/ArchivePage'
import { MeetingAgendaPage } from '@/pages/common/MeetingAgendaPage'
import { SeminarsPage } from '@/pages/marketing/SeminarsPage'
import { QnaPage } from '@/pages/marketing/QnaPage'
import { SeminarRegisterPage } from '@/pages/public/SeminarRegisterPage'
import { ConsultRegisterPage } from '@/pages/public/ConsultRegisterPage'
import { SeminarStripPage } from '@/pages/public/SeminarStripPage'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 1000 * 60 * 5, retry: 1 },
  },
})


export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/portal/:token" element={<StudentPortalPage />} />
            <Route path="/employee-form/:token" element={<EmployeeFormPage />} />
            <Route path="/seminar/:id" element={<SeminarRegisterPage />} />
            <Route path="/consult" element={<ConsultRegisterPage />} />
            <Route path="/seminars-strip" element={<SeminarStripPage />} />

            <Route element={<ProtectedRoute />}>
              {/* Full-screen kiosk (no sidebar) */}
              <Route path="/kiosk" element={<AttendanceKioskPage />} />

              <Route element={<AppLayout />}>
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/calendar" element={<CalendarPage />} />
                <Route path="/todos" element={<Navigate to="/tasks" replace />} />
                <Route path="/messages" element={<MessagesPage />} />
                <Route path="/tasks" element={<TaskBoardPage />} />
                <Route path="/daily-tasks" element={<DailyTasksPage />} />
                <Route path="/my-todos" element={<PersonalTodoPage />} />
                <Route path="/person" element={<PersonProfilePage />} />

                <Route path="/sales/leads" element={<LeadsPage />} />
                <Route path="/sales/leads/:id" element={<LeadDetailPage />} />
                <Route path="/sales/pipeline" element={<PipelinePage />} />
                <Route path="/sales/performance" element={<SalesPerformancePage />} />
                <Route path="/sales/meetings" element={<MeetingsPage />} />
                <Route path="/sales/cold-call" element={<ColdCallPage />} />
                <Route path="/sales/funnel" element={<SalesFunnelPage />} />

                <Route path="/marketing/metrics" element={<MarketingMetricsPage />} />
                <Route path="/marketing/ads" element={<AdCampaignsPage />} />
                <Route path="/marketing/events" element={<Navigate to="/calendar" replace />} />
                <Route path="/marketing/videos" element={<VideoProjectsPage />} />
                <Route path="/marketing/seminars" element={<SeminarsPage />} />
                <Route path="/marketing/qna" element={<QnaPage />} />
                <Route path="/marketing/weekly-report" element={<MarketingWeeklyReportPage />} />

                <Route path="/consulting/clients" element={<ContractsPage />} />
                <Route path="/consulting/clients/:id" element={<ContractDetailPage />} />
                <Route path="/consulting/collections" element={<MonthlyCollectionPage />} />
                <Route path="/finance/receivables" element={<ReceivablesPage />} />
                <Route path="/finance/dashboard" element={<FinanceDashboardPage />} />
                <Route path="/finance/invoices" element={<InvoicesPage />} />
                <Route path="/finance/receipts" element={<ReceiptsPage />} />
                <Route path="/finance/wire-invoice" element={<WireInvoicePage />} />
                <Route path="/finance/incentives/by-contract" element={<IncentiveByContractPage />} />
                <Route path="/finance/incentives/by-person" element={<IncentiveByPersonPage />} />
                {/* Invoice management (consolidated) */}
                {/* 프리랜서 개인·사업자를 한 화면으로 합쳤다. 발행 폼에서 고른다.
                    주소는 그대로 둔다 — 게시판 권한이 경로로 저장돼 있어서
                    경로를 바꾸면 지금까지 준 권한이 전부 풀린다. */}
                {/* 3분류: 개인 파트너 / 사업자 파트너 / 세일즈 인센티브.
                    권한 보존을 위해 기존 경로 재사용(freelancer-individual=개인, partner-business=사업자). */}
                <Route path="/invoices/freelancer-individual" element={<FreelancerInvoicesPage category="individual" />} />
                <Route path="/invoices/partner-business" element={<FreelancerInvoicesPage category="business" />} />
                <Route path="/invoices/sales-incentive" element={<FreelancerInvoicesPage category="sales_incentive" />} />
                <Route path="/invoices/settings" element={<InvoiceSettingsPage />} />
                {/* 통합으로 은퇴한 경로 → 새 게시판으로 리다이렉트 */}
                <Route path="/invoices/freelancer-business" element={<Navigate to="/invoices/partner-business" replace />} />
                <Route path="/invoices/partner-individual" element={<Navigate to="/invoices/freelancer-individual" replace />} />
                {/* Legacy redirects */}
                <Route path="/finance/freelancer-invoices" element={<Navigate to="/invoices/freelancer-individual" replace />} />
                <Route path="/finance/sales-incentive-invoices" element={<Navigate to="/invoices/sales-incentive" replace />} />

                <Route path="/partner/contracts" element={<CommissionRatesPage />} />
                <Route path="/partner/students" element={<PartnerStudentsPage />} />
                <Route path="/partner/instructors" element={<PartnerInstructorsPage />} />
                <Route path="/partner/tutors" element={<TutorsPage />} />
                <Route path="/partner/mentors" element={<MentorsPage />} />
                <Route path="/partner/companies" element={<PartnerCompaniesPage />} />
                <Route path="/partner/programs" element={<ProgramsPage />} />
                <Route path="/partner/price-guide" element={<SalesPriceGuidePage />} />
                <Route path="/partner/calendar" element={<CalendarPage />} />

                <Route path="/service/dashboard" element={<ServiceDashboardPage />} />
                <Route path="/service/student-360" element={<Student360Page />} />
                <Route path="/service/applications" element={<ApplicationStatusPage />} />
                <Route path="/service/weekly-report" element={<WeeklyReportPage />} />
                <Route path="/service/kpi" element={<Navigate to="/hr/kpi-targets" replace />} />
                <Route path="/service/external-fees" element={<ExternalFeesPage />} />

                <Route path="/planning/overview" element={<PlanningOverviewPage />} />
                <Route path="/planning/projection" element={<RevenueProjectionPage />} />
                <Route path="/planning/employees" element={<Navigate to="/hr/kpi-targets" replace />} />
                <Route path="/planning/cashflow" element={<CashflowPage />} />

                <Route path="/hr/attendance" element={<AttendancePage />} />
                <Route path="/hr/leave" element={<LeaveManagementPage />} />
                <Route path="/hr/kpi-targets" element={<KpiTargetsPage />} />
                <Route path="/hr/employees" element={<AccessManagementPage />} />
                <Route path="/hr/personal-info" element={<PersonalInfoPage />} />

                {/* Legacy redirects */}
                <Route path="/planning/attendance" element={<Navigate to="/hr/attendance" replace />} />
                <Route path="/planning/access" element={<Navigate to="/hr/employees" replace />} />
                <Route path="/planning/kpi-targets" element={<Navigate to="/hr/kpi-targets" replace />} />

                <Route path="/common/expense-requests" element={<ExpenseRequestsPage />} />
                <Route path="/common/coupang-orders" element={<CoupangOrdersPage />} />
                <Route path="/common/archive" element={<ArchivePage />} />
                <Route path="/common/meeting-agenda" element={<MeetingAgendaPage />} />
                <Route path="/game" element={<GamePage />} />
              </Route>
            </Route>

            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
      </LanguageProvider>
    </QueryClientProvider>
  )
}
