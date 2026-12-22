import { useState, useMemo, useEffect, useRef, type ReactNode } from 'react'
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import {
  Search, Plus, Loader2, DollarSign, CheckCircle2, AlertTriangle, Clock,
  Upload, Ban, ChevronRight, ChevronDown, Trash2,
  FileText, PlayCircle, Flag, Download, Globe,
} from 'lucide-react'
import { useContractsWithInstallments, useCreateContract, useUpdateContract } from '@/hooks/useContracts'
import { useCanEdit } from '@/hooks/usePermissions'
import { useCreateInstallments } from '@/hooks/useInstallments'
import { useProfiles } from '@/hooks/useProfiles'
import { useAuth } from '@/contexts/AuthContext'
import { IncentivePersonSelect } from '@/pages/consulting/ContractDetailPage'
import { useIncentiveRecipients, useCreateIncentiveRecipient, useCreateIncentive, INCENTIVE_TYPES } from '@/hooks/useIncentives'
import { Textarea } from '@/components/ui/textarea'
import { ContractPdfUploadDialog } from '@/components/ContractPdfUploadDialog'
import { formatCurrency } from '@/types'
import { useT } from '@/i18n/LanguageContext'
import type { PaymentInstallment, InstallmentStatus } from '@/types'
import { useLeads, useUpdateLead, useCreateLead } from '@/hooks/useLeads'
import { summarizeByCountry, createCountryResolver, normalizeCountryInput, KNOWN_COUNTRIES, UNKNOWN_COUNTRY, type CountryStat, type CountrySource } from '@/lib/contractCountry'
import { useServiceStudents, useUpdateServiceStudent } from '@/hooks/useServiceStudents'
import { matchContractForStudent } from '@/lib/studentContractMatch'
import { leadFillPlan, leadFillPatch } from '@/lib/leadToStudent'
import { findLeadForContract, MATCH_REASON_LABEL, type LeadMatch } from '@/lib/leadMatchForContract'
import { cleanParentName } from '@/lib/contractAutofill'
import { ContractPersonFields } from '@/components/ContractPersonFields'
import { LeadSuggestBox } from '@/components/LeadSuggestBox'
import { legacyContractPhone } from '@/lib/contractPerson'

function StatusConfig(t: (key: string) => string): Record<InstallmentStatus, { label: string; color: string }> {
  return {
    paid: { label: t('contracts.status.fullyPaid'), color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    partial: { label: t('contracts.status.partial'), color: 'bg-amber-50 text-amber-700 border-amber-200' },
    overdue: { label: t('contracts.status.overdue'), color: 'bg-red-50 text-red-700 border-red-200' },
    pending: { label: t('contracts.status.pending'), color: 'bg-gray-50 text-gray-600 border-gray-200' },
  }
}

function ProgressBar({ progress }: { progress: number }) {
  const color =
    progress >= 100 ? 'bg-emerald-500'
    : progress >= 50 ? 'bg-blue-500'
    : progress > 0 ? 'bg-amber-500'
    : 'bg-gray-300'

  return (
    <div className="flex items-center gap-2 min-w-[100px]">
      <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${color}`}
          style={{ width: `${Math.min(progress, 100)}%` }}
        />
      </div>
      <span className="text-[11px] font-mono text-muted-foreground w-[32px] text-right">
        {progress}%
      </span>
    </div>
  )
}

function StatCard({ icon, value, label, active, onClick }: {
  icon: ReactNode; value: ReactNode; label: string; active?: boolean; onClick?: () => void
}) {
  return (
    <Card
      className={`${onClick ? 'cursor-pointer hover:shadow-md transition-shadow' : ''} ${active ? 'ring-2 ring-primary' : ''}`}
      onClick={onClick}
    >
      <CardContent className="py-3 flex items-center gap-3">
        {icon}
        <div className="min-w-0">
          <div className="text-lg font-bold whitespace-nowrap">{value}</div>
          <div className="text-xs text-muted-foreground">{label}</div>
        </div>
      </CardContent>
    </Card>
  )
}

function CollectionStatusBadge({ progress, hasOverdue }: { progress: number; hasOverdue: boolean }) {
  const t = useT()
  if (progress >= 100) {
    return <Badge className="bg-emerald-500 text-white text-[10px] h-5">{t('contracts.status.fullyPaid')}</Badge>
  }
  if (hasOverdue) {
    return <Badge className="bg-red-500 text-white text-[10px] h-5">{t('contracts.status.overdue')}</Badge>
  }
  if (progress > 0) {
    return <Badge variant="outline" className="border-blue-500 text-blue-600 bg-blue-50 text-[10px] h-5">{t('contracts.status.inProgress')}</Badge>
  }
  return <Badge className="bg-red-100 text-red-700 border border-red-300 text-[10px] h-5">{t('contracts.status.unpaid')}</Badge>
}

type InstallmentRow = { label: string; amount: string; dueDate: string }

const INITIAL_CONTRACT_FORM = {
  contractorName: '',
  studentName: '',
  studentNameEn: '',
  studentPhone: '',
  studentEmail: '',
  parentPhone: '',
  parentEmail: '',
  schoolName: '',
  gradeAtContract: '',
  contractDate: '',
  expiryDate: '',
  /** 누구 것인지 구분 없던 옛 연락처 칸. 폼에서는 안 묻고 학부모→학생 순으로 채운다. */
  phone: '',
  address: '',
  residenceCountry: '',
  /** 실물 계약서 없이 말로만 합의한 건 (원서서비스 등). 매출·수금은 똑같이 잡힌다. */
  isVerbal: false,
  totalAmount: '',
  currency: 'KRW' as 'KRW' | 'USD',
  paymentAccount: 'KR' as 'KR' | 'US',
  salesRep: '',
  salesRepName: '',
  serviceRep: '',
  notes: '',
}

/** 계약 저장 직후 '리드를 만들까요' 를 물을 때 쓸, 그 시점의 계약 내용 사본. */
type LeadPromptSnapshot = {
  studentName: string
  contractorName: string
  phone?: string
  email?: string
  schoolName: string
  gradeAtContract: string
  contractDate: string
}

function getDefaultInstallments(t: (key: string) => string): InstallmentRow[] {
  return [
    { label: t('contracts.defaultDeposit'), amount: '', dueDate: '' },
    { label: t('contracts.defaultInterim'), amount: '', dueDate: '' },
    { label: t('contracts.defaultBalance'), amount: '', dueDate: '' },
  ]
}

// ─── 수주현황표 엑셀 내보내기 (매출 근거용) ──────────────────────────────
type ContractExportRow = {
  contractorName: string; studentName: string; contractDate?: string
  additionalServices?: string; applicationCount?: number
  totalAmount: number; currency: string; status: string
  installments?: { label: string; amount: number; paidAmount: number; dueDate?: string; category?: string; status?: string }[]
  paidAmount?: number; outstandingAmount?: number; paymentProgress?: number
}

async function exportContractsToExcel(contracts: ContractExportRow[]) {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('수주현황')

  ws.columns = [
    { header: 'No', key: 'no', width: 5 },
    { header: '계약자', key: 'contractor', width: 14 },
    { header: '학생', key: 'student', width: 14 },
    { header: '계약일', key: 'date', width: 12 },
    { header: '계약내역(품목)', key: 'items', width: 32 },
    { header: '통화', key: 'currency', width: 6 },
    { header: '총 계약금', key: 'total', width: 14 },
    { header: '수금액', key: 'paid', width: 14 },
    { header: '잔금', key: 'outstanding', width: 14 },
    { header: '수금율', key: 'rate', width: 8 },
    { header: '수금상태', key: 'collect', width: 12 },
    { header: '잔금일정', key: 'schedule', width: 44 },
    { header: '계약상태', key: 'cstatus', width: 10 },
  ]
  const headerRow = ws.getRow(1)
  headerRow.font = { bold: true, size: 11 }
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } }

  const cStatusMap: Record<string, string> = {
    active: '진행중', expiring_soon: '만료임박', expired: '종료', cancelled: '취소', terminated: '해지',
  }

  contracts.forEach((c, i) => {
    const base = (c.installments || []).filter(x => x.category !== 'extra')
    const paid = c.paidAmount ?? base.reduce((s, x) => s + (x.paidAmount || 0), 0)
    const total = c.totalAmount > 0 ? c.totalAmount : base.reduce((s, x) => s + (x.amount || 0), 0)
    const outstanding = c.outstandingAmount ?? Math.max(total - paid, 0)
    const rate = c.paymentProgress ?? (total > 0 ? Math.round((paid / total) * 100) : 0)
    const collect = total > 0 && outstanding <= 0 ? '완납' : paid <= 0 ? '미수금' : '부분수금'
    // 잔금일정: 아직 덜 받은 base 회차의 (회차명 예정일: 남은금액)
    const schedule = base
      .filter(x => (x.paidAmount || 0) < x.amount)
      .map(x => `${x.label}${x.dueDate ? ` ${x.dueDate}` : ''}: ${(x.amount - (x.paidAmount || 0)).toLocaleString()}`)
      .join(' / ')
    const items = [c.additionalServices, c.applicationCount ? `원서 ${c.applicationCount}개` : '']
      .filter(Boolean).join(' · ') || c.studentName || ''
    ws.addRow({
      no: i + 1,
      contractor: c.contractorName || '',
      student: c.studentName || '',
      date: c.contractDate || '',
      items,
      currency: c.currency || 'KRW',
      total, paid, outstanding,
      rate: rate / 100,
      collect,
      schedule,
      cstatus: cStatusMap[c.status] || c.status,
    })
  })

  ws.getColumn('total').numFmt = '#,##0'
  ws.getColumn('paid').numFmt = '#,##0'
  ws.getColumn('outstanding').numFmt = '#,##0'
  ws.getColumn('rate').numFmt = '0%'

  const buf = await wb.xlsx.writeBuffer()
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `수주현황표_${new Date().toISOString().slice(0, 10)}.xlsx`
  a.click()
  URL.revokeObjectURL(url)
}

/**
 * 리드 없이 바로 계약된 건의 유입경로 선택지.
 *
 * 예전에는 '계약관리' 로 고정이었다. 그러면 '어디서 온 계약인지' 가 남지 않아,
 * 소개로 들어온 계약 31건이 통째로 출처 불명으로 쌓였다.
 */
const DIRECT_SOURCE_OPTIONS = ['외부소개', '재계약', '대표 직접', '기타'] as const

/** '지정을 지우고 지역·주소로 되돌린다' 를 고르는 값. 빈 문자열은 Select 가 못 받는다. */
const AUTO_COUNTRY = '__auto__'

/** 거주국가를 어디서 읽었는지 — 배지에 마우스를 올리면 나온다. */
const COUNTRY_SOURCE_HINT: Record<CountrySource, string> = {
  manual: '계약서에 거주국가를 직접 지정했습니다',
  region: '「지역」 칸을 보고 정했습니다',
  address: '계약서의 계약자 주소지를 보고 정했습니다',
  studentAddress: 'Student 360 학생정보의 주소를 보고 정했습니다',
  contact: '지역·주소가 비어 학교 이름이나 전화 국가번호로 추정했습니다 — 틀릴 수 있습니다',
  none: '지역·주소·학교·전화 어디에도 단서가 없습니다',
}

export function ContractsPage() {
  const navigate = useNavigate()
  const canEdit = useCanEdit(useLocation().pathname)
  const [searchParams, setSearchParams] = useSearchParams()
  const t = useT()
  const { user } = useAuth()
  const { data: profiles = [] } = useProfiles()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  // 계약자 거주국가 — 계약에는 칸이 없어 이어진 리드에서 되짚는다
  const [countryFilter, setCountryFilter] = useState<string>('all')
  /** 학교·전화로 **추정**한 건만 보기 — 어떤 계약이 짐작으로 잡혔는지 확인용 */
  const [guessOnly, setGuessOnly] = useState(false)
  /** 목록에서 거주국가를 바로 고치는 중인 계약. 건마다 상세를 열지 않아도 되게. */
  const [editingCountryId, setEditingCountryId] = useState<string | null>(null)
  const [countryOpen, setCountryOpen] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [pdfDialogOpen, setPdfDialogOpen] = useState(false)
  const [form, setForm] = useState(INITIAL_CONTRACT_FORM)
  // 리드 불러오기 — 가져온 리드 / 「닫기」 눌렀는지. 창을 열 때마다 초기화한다.
  const [appliedLeadId, setAppliedLeadId] = useState<string | undefined>(undefined)
  const [suggestDismissed, setSuggestDismissed] = useState(false)
  const [installmentRows, setInstallmentRows] = useState<InstallmentRow[]>(getDefaultInstallments(t).map(r => ({ ...r })))
  const [expandedContract, setExpandedContract] = useState<string | null>(null)
  const [fromLead, setFromLead] = useState(false)
  const createContract = useCreateContract()
  const { data: incentiveRecipients = [] } = useIncentiveRecipients()
  const createRecipient = useCreateIncentiveRecipient()
  const createIncentive = useCreateIncentive()
  const createInstallments = useCreateInstallments()

  // Auto-open create dialog when navigated from lead stage change
  useEffect(() => {
    const leadId = searchParams.get('leadId')
    if (leadId) {
      leadInfoRef.current = { leadId, phone: searchParams.get('phone') || '' }
      setForm({
        ...INITIAL_CONTRACT_FORM,
        contractorName: searchParams.get('contractorName') || '',
        studentName: searchParams.get('studentName') || '',
        schoolName: searchParams.get('schoolName') || '',
        gradeAtContract: searchParams.get('grade') || '',
        contractDate: new Date().toISOString().slice(0, 10),
        // 리드의 연락처·이메일은 학부모 것이다 — 학부모 칸으로 넣는다.
        parentPhone: searchParams.get('phone') || '',
        parentEmail: searchParams.get('email') || '',
        phone: searchParams.get('phone') || '',
        salesRep: user?.id || '',
      })
      setFromLead(true)
      setAppliedLeadId(leadId)
      setDialogOpen(true)
      // Clean URL params without navigation
      setSearchParams({}, { replace: true })
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Preserve lead info for contract creation (survives URL cleanup)
  const leadInfoRef = useRef<{ leadId: string; phone: string } | null>(null)
  // 계약 저장 직후 '이 리드가 맞나요?' 를 묻기 위한 후보
  // match: 같아 보이는 리드를 찾음 / none: 못 찾음 → 계약 정보로 새로 만들지 묻는다
  // 저장 직후 폼은 비워진다. 그래서 물어보는 데 쓸 값은 그때 찍어 둔 사본(snap)으로 든다 —
  // 전에는 비워진 폼을 읽어 이름 없는 리드가 만들어질 수 있었다.
  const [leadPrompt, setLeadPrompt] = useState<
    | ({ kind: 'match'; contractId?: string; snap: LeadPromptSnapshot } & LeadMatch)
    | { kind: 'none'; contractId?: string; snap: LeadPromptSnapshot }
    | null
  >(null)
  // 리드를 거치지 않고 바로 계약된 건의 유입경로. 대부분 소개라 그것을 기본값으로 둔다.
  const [leadSource, setLeadSource] = useState<string>(DIRECT_SOURCE_OPTIONS[0])
  const { data: allLeads = [] } = useLeads()
  // 리드 찾기에 쓰는 값만 따로 — 금액·날짜를 고칠 때마다 다시 뒤지지 않게
  const suggestTyped = useMemo(() => ({
    studentName: form.studentName,
    contractorName: form.contractorName,
    parentPhone: form.parentPhone,
    studentPhone: form.studentPhone,
    parentEmail: form.parentEmail,
    studentEmail: form.studentEmail,
  }), [form.studentName, form.contractorName, form.parentPhone, form.studentPhone, form.parentEmail, form.studentEmail])
  // 거주국가는 계약서 주소지 → Student 360 주소 → 리드 순으로 읽는다.
  // 계약마다 목록을 훑으면 느려지므로 색인을 한 번만 만든다.
  const { data: allServiceStudents = [] } = useServiceStudents()
  const countryOf = useMemo(
    () => createCountryResolver({ leads: allLeads, students: allServiceStudents }),
    [allLeads, allServiceStudents],
  )
  const updateLead = useUpdateLead()
  const createLead = useCreateLead()
  const updateStudent = useUpdateServiceStudent()
  /** 리드 내용을 학생정보 빈칸에 옮길지 — 기본은 옮긴다. 같은 내용을 두 번 적게 하지 않는다. */
  const [fillStudentInfo, setFillStudentInfo] = useState(true)

  /**
   * 짚은 리드에 해당하는 Student 360 학생.
   *
   * 계약과 학생을 잇는 외래키가 없어 이름으로 찾는다 — 학생 상세·원서 현황이 쓰는
   * 그 규칙을 그대로 쓴다. 둘 이상 걸리면 짚지 않는다. 엉뚱한 학생의 정보를
   * 리드로 덮어쓰는 것이 안 채워지는 것보다 훨씬 나쁘다.
   */
  const leadPromptStudent = useMemo(() => {
    if (leadPrompt?.kind !== 'match') return undefined
    const like = { studentName: leadPrompt.snap.studentName }
    const hits = allServiceStudents.filter(st => matchContractForStudent(st, [like]))
    return hits.length === 1 ? hits[0] : undefined
  }, [leadPrompt, allServiceStudents])

  /** 실제로 채워질 칸. 학생정보에 이미 적힌 칸은 여기 안 들어온다. */
  const leadFillFields = useMemo(
    () => (leadPrompt?.kind === 'match' && leadPromptStudent
      ? leadFillPlan(leadPrompt.lead, leadPromptStudent)
      : []),
    [leadPrompt, leadPromptStudent],
  )
  const updateContract = useUpdateContract()

  const handleCreateContract = () => {
    if (!canEdit) return
    if (!form.contractorName.trim() || !form.studentName.trim()) return
    createContract.mutate(
      {
        contractorName: form.contractorName,
        studentName: form.studentName,
        studentNameEn: form.studentNameEn || undefined,
        studentPhone: form.studentPhone || undefined,
        studentEmail: form.studentEmail || undefined,
        parentPhone: form.parentPhone || undefined,
        parentEmail: form.parentEmail || undefined,
        schoolName: form.schoolName,
        gradeAtContract: form.gradeAtContract,
        contractDate: form.contractDate,
        expiryDate: form.expiryDate,
        totalAmount: Number(form.totalAmount) || undefined,
        currency: form.currency,
        // 구분 없던 옛 칸 — 옛 조회·엑셀·리드 매칭이 아직 이걸 본다
        phone: legacyContractPhone(form, leadInfoRef.current?.phone),
        address: form.address || undefined,
        residenceCountry: normalizeCountryInput(form.residenceCountry) || undefined,
        isVerbal: form.isVerbal || undefined,
        paymentAccount: form.paymentAccount,
        salesRep: form.salesRep || form.salesRepName.trim() || undefined,
        serviceRep: form.serviceRep || undefined,
        notes: form.notes || undefined,
        leadId: leadInfoRef.current?.leadId,
      },
      {
        onError: (err) => {
          alert(t('contracts.addFailed', { error: err instanceof Error ? err.message : t('contracts.unknownError') }))
        },
        onSuccess: (data) => {
          // Create installments if any have amount
          const validItems = installmentRows
            .filter(r => r.label.trim() && Number(r.amount) > 0)
            .map((r, i) => ({
              installmentOrder: i + 1,
              label: r.label.trim(),
              amount: Number(r.amount),
              dueDate: r.dueDate || undefined,
              currency: form.currency,
            }))
          if (data?.id && validItems.length > 0) {
            createInstallments.mutate({ contractId: data.id, items: validItems })
          }
          // 세일즈 담당자를 인센티브 설정에 자동 연동 (기본 콜드콜 4% — 계약 상세에서 수정 가능)
          if (data?.id && (form.salesRep || form.salesRepName.trim())) {
            createIncentive.mutate({
              contract_id: data.id,
              profile_id: form.salesRep || null,
              custom_name: form.salesRep ? null : (form.salesRepName.trim() || null),
              incentive_type: 'cold_call',
              percentage: INCENTIVE_TYPES.cold_call.defaultPct,
            })
          }
          setDialogOpen(false)
          setForm(INITIAL_CONTRACT_FORM)
          setInstallmentRows(getDefaultInstallments(t).map(r => ({ ...r })))
          setFromLead(false)
          setAppliedLeadId(undefined)
          setSuggestDismissed(false)

          // 계약서는 계약관리에서 쓰고 리드 단계는 세일즈가 따로 옮긴다. 그래서 계약을
          // 써도 그 리드가 '상담 중'으로 남는 일이 생긴다. 같은 사람으로 보이는 리드를
          // 찾아 물어본다 — 자동으로 바꾸지 않는다. 잘못 짚으면 엉뚱한 리드가 넘어간다.
          const alreadyLinked = leadInfoRef.current?.leadId
          if (!alreadyLinked) {
            const snap: LeadPromptSnapshot = {
              studentName: form.studentName,
              contractorName: form.contractorName,
              phone: legacyContractPhone(form, leadInfoRef.current?.phone),
              email: form.parentEmail || form.studentEmail || undefined,
              schoolName: form.schoolName,
              gradeAtContract: form.gradeAtContract,
              contractDate: form.contractDate,
            }
            const hit = findLeadForContract(
              {
                contractorName: snap.contractorName,
                studentName: snap.studentName,
                phone: snap.phone,
                studentEmail: form.studentEmail || undefined,
                parentEmail: form.parentEmail || undefined,
              },
              allLeads.filter(l => l.pipelineStage !== 'contracted'),
            )
            // 찾았으면 "이 사람 맞나요", 못 찾았으면 "계약 정보로 리드를 만들까요".
            // 리드를 거치지 않고 바로 계약한 고객도 세일즈 목록에는 남아야 한다.
            setLeadPrompt(hit ? { kind: 'match', ...hit, contractId: data?.id, snap }
                              : { kind: 'none', contractId: data?.id, snap })
            return   // 물어보고 나서 이동한다
          }
          if (data?.id) navigate(`/consulting/clients/${data.id}`)
        },
      },
    )
  }

  const { data: allContracts = [], isLoading, error } = useContractsWithInstallments({
    search: search || undefined,
  })
  // Status is computed client-side (expiry-aware), so filter by it client-side too.
  const contracts = useMemo(() => {
    const byStatus = statusFilter === 'all' ? allContracts : allContracts.filter(c => {
      if (statusFilter === 'active') return c.status === 'active' || c.status === 'expiring_soon'
      if (statusFilter === 'inactive') return c.status === 'cancelled' || c.status === 'terminated'
      if (statusFilter === 'overdue') return c.installments?.some(i => i.status === 'overdue') || false
      return c.status === statusFilter
    })
    if (countryFilter === 'all' && !guessOnly) return byStatus
    return byStatus.filter(c => {
      const { country, source } = countryOf(c)
      if (countryFilter !== 'all' && country !== countryFilter) return false
      if (guessOnly && source !== 'contact') return false
      return true
    })
  }, [allContracts, statusFilter, countryFilter, guessOnly, countryOf])

  const statusConfig = StatusConfig(t)

  // Summary stats.
  // 달러 계약을 원화와 섞어 더하면 안 된다 — $47,500 이 47,500원으로 합산돼
  // 수금·미수금 합계가 틀어진다. 통화별로 따로 세고 둘 다 보여 준다.
  /**
   * 거주국가별 집계.
   *
   * 국가 필터는 빼고 센다 — 한 나라를 고른 뒤에도 다른 나라와 견줄 수 있어야
   * 고른 의미가 있다. 상태 필터는 반영한다(취소만 보고 싶을 때가 있다).
   */
  const countrySummary = useMemo(() => {
    const base = statusFilter === 'all' ? allContracts : allContracts.filter(c => {
      if (statusFilter === 'active') return c.status === 'active' || c.status === 'expiring_soon'
      if (statusFilter === 'inactive') return c.status === 'cancelled' || c.status === 'terminated'
      if (statusFilter === 'overdue') return c.installments?.some(i => i.status === 'overdue') || false
      return c.status === statusFilter
    })
    return summarizeByCountry({ contracts: base, leads: allLeads, students: allServiceStudents })
  }, [allContracts, allLeads, allServiceStudents, statusFilter])

  const { total, paidByCurrency, outstandingByCurrency, cancelledCount, activeCount, endedCount } = useMemo(() => {
    const paid: Record<string, number> = {}
    const outstanding: Record<string, number> = {}
    for (const c of allContracts) {
      const cur = c.currency === 'USD' ? 'USD' : 'KRW'
      paid[cur] = (paid[cur] || 0) + (c.paidAmount || 0)
      // 미수금 합계는 취소·해지 계약 제외 (더 이상 받을 돈이 아님)
      if (c.status !== 'cancelled' && c.status !== 'terminated') {
        outstanding[cur] = (outstanding[cur] || 0) + (c.outstandingAmount || 0)
      }
    }
    return {
      total: allContracts.length,
      paidByCurrency: paid,
      outstandingByCurrency: outstanding,
      cancelledCount: allContracts.filter(c => c.status === 'cancelled' || c.status === 'terminated').length,
      activeCount: allContracts.filter(c => c.status === 'active' || c.status === 'expiring_soon').length,
      endedCount: allContracts.filter(c => c.status === 'expired').length,
    }
  }, [allContracts])

  /** 원화를 먼저, 금액이 있는 통화만. 둘 다 0이면 '0 원'. */
  const moneyParts = (byCurrency: { KRW?: number; USD?: number }) => {
    const parts: string[] = []
    if (byCurrency.KRW) parts.push(formatCurrency(byCurrency.KRW, 'KRW'))
    if (byCurrency.USD) parts.push(formatCurrency(byCurrency.USD, 'USD'))
    return parts.length > 0 ? parts : [formatCurrency(0, 'KRW')]
  }
  /** 한 줄로 — 문장 안에 넣을 때 */
  const moneyText = (byCurrency: { KRW?: number; USD?: number }) => moneyParts(byCurrency).join(' + ')
  /**
   * 통화마다 한 줄씩.
   *
   * 한 줄로 이어 붙이면 '1,277,935,214 원 + $32,850.00' 이 카드 폭을 넘어
   * 달러가 잘려 나갔다 — 폭이 고정이라 늘릴 수도 없다. 통화별로 줄을 나누면
   * 각 줄이 짧아져 둘 다 온전히 보인다.
   */
  const moneyLines = (byCurrency: { KRW?: number; USD?: number }) => {
    const parts = moneyParts(byCurrency)
    return (
      <div className="space-y-0.5">
        {parts.map(x => <div key={x} className="leading-tight">{x}</div>)}
      </div>
    )
  }
  /**
   * 그 나라로 센 근거를 건수로 쪼개 보여 준다.
   *
   * 「추정」은 학교 소재지·전화 국가번호로 짐작한 것이라 틀릴 수 있다. 다른
   * 건수와 섞어 하나로 적으면 어디까지 믿을지 알 수 없어 따로 세어 둔다.
   */
  const sourceCell = (r: CountryStat, country: string | null) => (
    <div className="flex flex-wrap justify-end gap-x-1.5 text-[11px] leading-tight text-muted-foreground">
      {r.byManual > 0 && <span className="text-slate-700">지정 {r.byManual}</span>}
      {r.byRegion > 0 && <span>지역 {r.byRegion}</span>}
      {r.byAddress > 0 && <span>주소 {r.byAddress}</span>}
      {r.byGuess > 0 && (
        <button
          type="button"
          className="text-amber-600 underline underline-offset-2 hover:text-amber-700"
          title={`${country ? `${country} ` : ''}추정 ${r.byGuess}건이 누구인지 아래 목록에 보기`}
          onClick={e => {
            e.stopPropagation()
            setCountryFilter(country || 'all')
            setGuessOnly(true)
          }}
        >
          추정 {r.byGuess}
        </button>
      )}
      {r.byManual + r.byRegion + r.byAddress + r.byGuess === 0 && <span>—</span>}
    </div>
  )
  /**
   * 거주국가를 들여다보는 중일 때만 목록에 국가 배지를 단다.
   * 평소에는 칸이 빽빽해서 늘 달면 읽기 어렵다.
   */
  const showCountryBadge = countryOpen || guessOnly || countryFilter !== 'all'
  /**
   * 고를 수 있는 나라. 아는 목록에, 이미 누가 손으로 적어 둔 나라를 더한다 —
   * 사전에 없는 나라('몽골')를 적어 둔 계약이 다음에 고칠 때 목록에서 사라지면
   * 그 값을 다시 고를 수가 없다.
   */
  const countryOptions = useMemo(() => {
    const extra = allContracts
      .map(c => (c.residenceCountry || '').trim())
      .filter(c => c && !KNOWN_COUNTRIES.includes(c))
    return [...KNOWN_COUNTRIES, ...new Set(extra)]
  }, [allContracts])
  const totalPaidText = moneyText(paidByCurrency)
  const totalOutstandingText = moneyText(outstandingByCurrency)

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t('contracts.title')}</h1>
          <p className="text-muted-foreground text-sm">
            {isLoading ? t('contracts.summaryLoading') : t('contracts.summaryText').replace('{total}', String(total)).replace('{paid}', totalPaidText).replace('{outstanding}', totalOutstandingText)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="gap-1.5"
            disabled={contracts.length === 0}
            onClick={() => exportContractsToExcel(contracts)}>
            <Download className="size-3.5" /> 수주현황 Excel
          </Button>
          {canEdit && (
            <>
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setPdfDialogOpen(true)}>
                <Upload className="size-3.5" /> {t('contracts.pdfUpload')}
              </Button>
              <Button size="sm" className="gap-1.5" onClick={() => setDialogOpen(true)}>
                <Plus className="size-3.5" /> {t('contracts.addContract')}
              </Button>
            </>
          )}
          {/* 계약 저장 직후: 같은 사람으로 보이는 리드의 단계를 맞출지 묻는다 */}
          <Dialog
            open={!!leadPrompt}
            onOpenChange={o => {
              if (!o) {
                const id = leadPrompt?.contractId
                setLeadPrompt(null)
                if (id) navigate(`/consulting/clients/${id}`)
              }
            }}
          >
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>
                  {leadPrompt?.kind === 'none'
                    ? '맞는 리드가 없습니다. 새로 만들까요?'
                    : '이 계약의 고객이 이 리드인가요?'}
                </DialogTitle>
              </DialogHeader>

              {/* 리드를 못 찾은 경우 — 계약 정보 그대로 리드를 만들어 연결한다.
                  리드를 거치지 않고 바로 계약한 고객도 세일즈 목록에 남겨야
                  콜드콜·파이프라인에서 빠지지 않는다. */}
              {leadPrompt?.kind === 'none' && (<>
                <p className="text-xs text-muted-foreground">
                  계약서에 적은 내용으로 <b>계약 완료</b> 상태의 리드를 만듭니다.
                  안 만들어도 계약서에는 아무 영향이 없습니다.
                </p>

                {/* 유입경로를 여기서 고르지 않으면 '어디서 온 계약인지' 가 영영
                    남지 않는다. 예전에는 '계약관리' 로 고정돼 있어, 소개로 들어온
                    계약까지 출처 불명으로 쌓였다. */}
                <div>
                  <p className="mb-1 text-xs font-medium">어떻게 들어온 계약인가요?</p>
                  <div className="flex flex-wrap gap-1">
                    {DIRECT_SOURCE_OPTIONS.map(opt => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setLeadSource(opt)}
                        className={`rounded border px-2 py-1 text-xs transition-colors ${
                          leadSource === opt
                            ? 'border-gray-900 bg-gray-900 text-white font-medium'
                            : 'text-gray-600 hover:bg-gray-50'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    유입경로별 성공률에서 이 값으로 집계됩니다.
                  </p>
                </div>
                <div className="rounded-md border p-3 text-sm space-y-1">
                  <p className="font-medium">
                    {leadPrompt.snap.studentName || '—'}
                    <span className="text-muted-foreground font-normal"> · 학부모 {cleanParentName(leadPrompt.snap.contractorName) || '—'}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {leadPrompt.snap.phone || '연락처 없음'}
                    {leadPrompt.snap.email ? ` · ${leadPrompt.snap.email}` : ''}
                    {leadPrompt.snap.schoolName ? ` · ${leadPrompt.snap.schoolName}` : ''}
                    {leadPrompt.snap.gradeAtContract ? ` · ${leadPrompt.snap.gradeAtContract}` : ''}
                  </p>
                </div>
                <DialogFooter>
                  <Button
                    variant="outline"
                    onClick={() => {
                      const id = leadPrompt.contractId
                      setLeadPrompt(null)
                      if (id) navigate(`/consulting/clients/${id}`)
                    }}
                  >
                    안 만듭니다
                  </Button>
                  <Button
                    disabled={createLead.isPending || !leadPrompt.snap.contractorName}
                    onClick={() => {
                      const id = leadPrompt.contractId
                      const snap = leadPrompt.snap
                      createLead.mutate(
                        {
                          leadDate: snap.contractDate || new Date().toISOString().slice(0, 10),
                          // '김지현(모)' 의 관계 표시는 떼고 넣는다 — 리드 목록에서
                          // 이름으로 찾을 때 걸리게.
                          parentName: cleanParentName(snap.contractorName),
                          studentName: snap.studentName,
                          phone: snap.phone,
                          email: snap.email,
                          currentSchool: snap.schoolName,
                          grade: snap.gradeAtContract,
                          sourceChannel: leadSource,
                          pipelineStage: 'contracted',
                          // 계약 시점에 만들어진 리드라는 표시. 이게 있어야 전환율
                          // 화면에서 '분모가 없는 건' 으로 가려낼 수 있다.
                          createdFromContract: true,
                          memo: '계약관리에서 계약을 쓰면서 만든 리드입니다.',
                        },
                        {
                          onSuccess: (lead) => {
                            if (id) updateContract.mutate({ id, leadId: lead.id })
                          },
                          onSettled: () => {
                            setLeadPrompt(null)
                            if (id) navigate(`/consulting/clients/${id}`)
                          },
                        },
                      )
                    }}
                  >
                    네, 리드를 만듭니다
                  </Button>
                </DialogFooter>
              </>)}

              {leadPrompt?.kind === 'match' && (<>
                <p className="text-xs text-muted-foreground">
                  리드 단계를 <b>계약 완료</b>로 바꾸면 세일즈 목록에서 상담 중으로 남지 않습니다.
                  아니면 그냥 두셔도 계약서에는 아무 영향이 없습니다.
                </p>
                <div className="rounded-md border p-3 text-sm space-y-1">
                  <p className="font-medium">
                    {leadPrompt.lead.studentName || '—'}
                    <span className="text-muted-foreground font-normal"> · 학부모 {leadPrompt.lead.parentName || '—'}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {leadPrompt.lead.phone || '연락처 없음'}
                    {leadPrompt.lead.email ? ` · ${leadPrompt.lead.email}` : ''}
                  </p>
                  <p className="text-xs text-violet-700">{MATCH_REASON_LABEL[leadPrompt.reason]}</p>
                </div>

                {/* 같은 사람임이 확실해지는 순간이 여기다. 세일즈가 리드에 적어 둔 학교·학년·
                    연락처를 서비스팀이 학생정보에 또 적지 않도록 그대로 옮긴다.
                    이미 적힌 칸은 건드리지 않는다 — 서비스팀이 더 최근에 확인한 값일 수 있다. */}
                {leadFillFields.length > 0 && (
                  <label className="flex cursor-pointer items-start gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-3.5 shrink-0 accent-blue-700"
                      checked={fillStudentInfo}
                      onChange={e => setFillStudentInfo(e.target.checked)}
                    />
                    <span>
                      <b>학생정보의 빈칸을 이 리드 내용으로 채웁니다</b>
                      <span className="mt-1 block">
                        {leadFillFields.map(f => (
                          <span key={f.key} className="mr-2 inline-block">
                            {f.label} <span className="font-medium">{f.key === 'leadId' ? '✓' : f.value}</span>
                          </span>
                        ))}
                      </span>
                      <span className="mt-1 block opacity-80">
                        이미 적혀 있는 칸은 그대로 둡니다. 바꾸시려면 학생정보에서 직접 고치세요.
                      </span>
                    </span>
                  </label>
                )}
                {leadPromptStudent && leadFillFields.length === 0 && (
                  <p className="text-[11px] text-muted-foreground">
                    {leadPromptStudent.koreanName || leadPromptStudent.name} 학생정보는 이미 다 적혀 있어 채울 칸이 없습니다.
                  </p>
                )}
                {!leadPromptStudent && (
                  <p className="text-[11px] text-muted-foreground">
                    이름이 같은 학생정보를 찾지 못해 학생정보는 건드리지 않습니다.
                    Student 360 · 원서 현황에서 학생을 먼저 만들어 두시면 다음부터 자동으로 채워집니다.
                  </p>
                )}

                <DialogFooter>
                  <Button
                    variant="outline"
                    onClick={() => setLeadPrompt({ kind: 'none', contractId: leadPrompt.contractId, snap: leadPrompt.snap })}
                  >
                    아니요, 다른 사람입니다
                  </Button>
                  <Button
                    disabled={updateLead.isPending}
                    onClick={() => {
                      const id = leadPrompt.contractId
                      // 계약에도 리드를 적어 둔다. 전에는 리드 단계만 바꿔서
                      // 계약 쪽 lead_id 가 비어 있었고, 나중에 어느 리드의 계약인지
                      // 되짚을 수가 없었다.
                      if (id) updateContract.mutate({ id, leadId: leadPrompt.lead.id })
                      // 학생정보 빈칸 채우기 — 리드 단계 변경과 별개로 돌린다.
                      // 한쪽이 실패해도 다른 쪽은 되게.
                      if (fillStudentInfo && leadPromptStudent && leadFillFields.length > 0) {
                        updateStudent.mutate({
                          id: leadPromptStudent.id,
                          ...leadFillPatch(leadFillFields),
                        })
                      }
                      updateLead.mutate(
                        {
                          id: leadPrompt.lead.id,
                          data: { pipelineStage: 'contracted' },
                          previousStage: leadPrompt.lead.pipelineStage as never,
                        },
                        {
                          onSettled: () => {
                            setLeadPrompt(null)
                            if (id) navigate(`/consulting/clients/${id}`)
                          },
                        },
                      )
                    }}
                  >
                    네, 계약 완료로 바꿉니다
                  </Button>
                </DialogFooter>
              </>)}
            </DialogContent>
          </Dialog>

          <Dialog
            open={dialogOpen}
            onOpenChange={open => {
              setDialogOpen(open)
              // 창을 닫으면 리드 연결도 함께 푼다 — 다음에 쓸 계약에 지난 리드가
              // 따라붙으면 엉뚱한 리드가 계약 완료로 넘어간다.
              if (!open) {
                setAppliedLeadId(undefined)
                setSuggestDismissed(false)
                leadInfoRef.current = null
              }
            }}
          >
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t('contracts.addContract')}</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 pt-2">
                {fromLead && (
                  <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-700">
                    📋 {t('contracts.fromLeadMessage')}
                  </div>
                )}
                {/* 계약 형태 — 원서서비스처럼 계약서를 안 쓰는 건은 '구두' 로 남겨 둬야
                    나중에 아무도 없는 PDF 를 찾아 헤매지 않는다. 돈 계산은 똑같다. */}
                <div className="space-y-2">
                  <Label>계약 형태</Label>
                  <div className="grid grid-cols-2 gap-2">
                    {([false, true] as const).map(v => (
                      <button
                        key={String(v)}
                        type="button"
                        onClick={() => setForm(f => ({ ...f, isVerbal: v }))}
                        className={`rounded-lg border px-3 py-2 text-sm text-left transition-colors ${
                          form.isVerbal === v
                            ? 'border-primary bg-primary/5 font-medium'
                            : 'border-input hover:bg-muted/50'
                        }`}
                      >
                        <div>{v ? '🗣 구두 계약' : '📄 서면 계약'}</div>
                        <div className="text-[11px] font-normal text-muted-foreground">
                          {v ? '계약서 없이 합의 (원서서비스 등)' : '실물 계약서를 씁니다'}
                        </div>
                      </button>
                    ))}
                  </div>
                  {form.isVerbal && (
                    <p className="text-[11px] text-muted-foreground">
                      매출·수금·미수금은 서면 계약과 똑같이 잡힙니다. 계약서 PDF 칸만 비워 둡니다.
                    </p>
                  )}
                </div>
                <ContractPersonFields
                  value={form}
                  onChange={patch => setForm(f => ({ ...f, ...patch }))}
                />
                {/* 적고 있는 사람이 리드관리에 이미 있으면 알려 준다 — 이름·연락처를
                    두 번 옮겨 적다 보면 표기가 갈려 같은 사람이 둘로 남는다. */}
                <LeadSuggestBox
                  typed={suggestTyped}
                  leads={allLeads}
                  current={form}
                  appliedLeadId={appliedLeadId}
                  dismissed={suggestDismissed}
                  onDismiss={() => setSuggestDismissed(true)}
                  onUndismiss={() => setSuggestDismissed(false)}
                  onApply={(lead, patch) => {
                    setForm(f => ({ ...f, ...patch }))
                    // 이 계약을 그 리드에 바로 묶는다. 저장 뒤에 '이 리드가 맞나요' 를
                    // 또 묻지 않게 되고, 리드 단계도 계약 완료로 넘어간다.
                    leadInfoRef.current = { leadId: lead.id, phone: lead.phone || '' }
                    setAppliedLeadId(lead.id)
                  }}
                />
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>{t('contracts.schoolName')}</Label>
                    <Input
                      placeholder={t('contracts.schoolName')}
                      value={form.schoolName}
                      onChange={e => setForm(f => ({ ...f, schoolName: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>{t('contracts.gradeName')}</Label>
                    <Input
                      placeholder={t('contracts.gradeName')}
                      value={form.gradeAtContract}
                      onChange={e => setForm(f => ({ ...f, gradeAtContract: e.target.value }))}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>{t('contracts.contractDate')}</Label>
                    <Input
                      type="date"
                      value={form.contractDate}
                      onChange={e => setForm(f => ({ ...f, contractDate: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>{t('contracts.expiryDate')}</Label>
                    <Input
                      type="date"
                      value={form.expiryDate}
                      onChange={e => setForm(f => ({ ...f, expiryDate: e.target.value }))}
                    />
                  </div>
                </div>
                {/* Address — 연락처는 위 사람 정보에서 학생·학부모로 나눠 받는다 */}
                <div className="space-y-2">
                  <Label>{t('contracts.address')}</Label>
                  <Input
                    placeholder={t('contracts.address')}
                    value={form.address}
                    onChange={e => setForm(f => ({ ...f, address: e.target.value }))}
                  />
                </div>
                {/* 거주국가 — 주소에 본가가 적히거나 단서가 없는 건을 여기서 바로잡는다 */}
                <div className="space-y-2">
                  <Label>{t('contracts.residenceCountry')}</Label>
                  <Input
                    list="residence-country-options"
                    placeholder="예: 대한민국, 미국, 중국"
                    value={form.residenceCountry}
                    onChange={e => setForm(f => ({ ...f, residenceCountry: e.target.value }))}
                  />
                  <datalist id="residence-country-options">
                    {KNOWN_COUNTRIES.map(c => <option key={c} value={c} />)}
                  </datalist>
                  <p className="text-[11px] text-muted-foreground">{t('contracts.residenceCountryHint')}</p>
                </div>

                {/* Total Amount, Currency, Payment Account */}
                <div className="grid grid-cols-[1fr_auto_auto] gap-4">
                  <div className="space-y-2">
                    <Label>{t('contracts.totalContractAmount')}</Label>
                    <Input
                      type="number"
                      placeholder="0"
                      value={form.totalAmount}
                      onChange={e => setForm(f => ({ ...f, totalAmount: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>{t('contracts.currency')}</Label>
                    <Select value={form.currency} onValueChange={v => setForm(f => ({ ...f, currency: (v || 'KRW') as 'KRW' | 'USD' }))}>
                      <SelectTrigger><span>{form.currency === 'USD' ? 'USD ($)' : 'KRW (원)'}</span></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="KRW">KRW (원)</SelectItem>
                        <SelectItem value="USD">USD ($)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>{t('contracts.depositAccount')}</Label>
                    <Select value={form.paymentAccount} onValueChange={v => setForm(f => ({ ...f, paymentAccount: (v || 'KR') as 'KR' | 'US' }))}>
                      <SelectTrigger><span>{form.paymentAccount === 'US' ? t('contracts.usAccount') : t('contracts.krAccount')}</span></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="KR">{t('contracts.krAccount')}</SelectItem>
                        <SelectItem value="US">{t('contracts.usAccount')}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Sales Rep & Service Rep */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>{t('leadDetail.salesRep')}</Label>
                    <IncentivePersonSelect
                      profiles={profiles}
                      recipients={incentiveRecipients}
                      value={form.salesRep}
                      customName={form.salesRepName}
                      onChange={(profileId, customName) => setForm(f => ({ ...f, salesRep: profileId, salesRepName: customName }))}
                      onAddRecipient={(name) => createRecipient.mutate(name)}
                      placeholder={t('common.select')}
                      addNewLabel={t('incentive.addNewPerson')}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>{t('leadDetail.serviceRep')}</Label>
                    <Select value={form.serviceRep} onValueChange={v => setForm(f => ({ ...f, serviceRep: v || '' }))}>
                      <SelectTrigger><span>{profiles.find(p => p.id === form.serviceRep)?.name || t('common.select')}</span></SelectTrigger>
                      <SelectContent>
                        {profiles.map(p => (
                          <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Installment Schedule */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>{t('contracts.installmentSchedule')}</Label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 text-xs gap-1"
                      onClick={() => setInstallmentRows(rows => [...rows, { label: '', amount: '', dueDate: '' }])}
                    >
                      <Plus className="size-3" /> {t('common.add')}
                    </Button>
                  </div>
                  <div className="space-y-2 rounded-lg border p-3 bg-muted/30">
                    {installmentRows.map((row, idx) => (
                      <div key={idx} className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2 items-center">
                        <Input
                          placeholder={t('contracts.installmentLabel')}
                          value={row.label}
                          onChange={e => {
                            const next = [...installmentRows]
                            next[idx] = { ...next[idx], label: e.target.value }
                            setInstallmentRows(next)
                          }}
                          className="h-8 text-xs"
                        />
                        <Input
                          type="number"
                          placeholder={t('contracts.amount')}
                          value={row.amount}
                          onChange={e => {
                            const next = [...installmentRows]
                            next[idx] = { ...next[idx], amount: e.target.value }
                            setInstallmentRows(next)
                          }}
                          className="h-8 text-xs"
                        />
                        <Input
                          type="date"
                          value={row.dueDate}
                          onChange={e => {
                            const next = [...installmentRows]
                            next[idx] = { ...next[idx], dueDate: e.target.value }
                            setInstallmentRows(next)
                          }}
                          className="h-8 text-xs"
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive"
                          onClick={() => setInstallmentRows(rows => rows.filter((_, i) => i !== idx))}
                          disabled={installmentRows.length <= 1}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    ))}
                    {installmentRows.length > 0 && (
                      <div className="text-[11px] text-muted-foreground pt-1 text-right">
                        {t('contracts.installmentTotal')}: {formatCurrency(installmentRows.reduce((s, r) => s + (Number(r.amount) || 0), 0), form.currency)}
                      </div>
                    )}
                  </div>
                </div>

                {/* Notes */}
                <div className="space-y-2">
                  <Label>{t('common.notes')}</Label>
                  <Textarea
                    placeholder={t('common.notes')}
                    value={form.notes}
                    onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                    className="min-h-[60px]"
                  />
                </div>

                <Button
                  className="w-full"
                  onClick={handleCreateContract}
                  disabled={!form.contractorName.trim() || !form.studentName.trim() || createContract.isPending}
                >
                  {createContract.isPending ? t('contracts.adding') : t('common.add')}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
          <ContractPdfUploadDialog open={pdfDialogOpen} onOpenChange={setPdfDialogOpen} />
        </div>
      </div>

      {/* Summary — clickable count cards (left) + amount cards (right, wider) */}
      <div className="flex flex-col lg:flex-row gap-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 lg:flex-1">
          <StatCard
            icon={<FileText className="size-5 text-gray-500 shrink-0" />}
            value={`${total}건`} label="총 계약건수"
            active={statusFilter === 'all'} onClick={() => setStatusFilter('all')}
          />
          <StatCard
            icon={<PlayCircle className="size-5 text-emerald-500 shrink-0" />}
            value={`${activeCount}건`} label="서비스 진행중"
            active={statusFilter === 'active'} onClick={() => setStatusFilter('active')}
          />
          <StatCard
            icon={<Flag className="size-5 text-slate-500 shrink-0" />}
            value={`${endedCount}건`} label="서비스 완료"
            active={statusFilter === 'expired'} onClick={() => setStatusFilter('expired')}
          />
          <StatCard
            icon={<Ban className="size-5 text-gray-400 shrink-0" />}
            value={`${cancelledCount}건`} label={t('contracts.cancelledCount')}
            active={statusFilter === 'inactive'} onClick={() => setStatusFilter('inactive')}
          />
        </div>
        <div className="grid grid-cols-2 gap-3 lg:w-[460px] shrink-0">
          <StatCard
            icon={<CheckCircle2 className="size-5 text-emerald-500 shrink-0" />}
            value={moneyLines(paidByCurrency)} label={t('contracts.collectionComplete')}
          />
          <StatCard
            icon={<Clock className="size-5 text-blue-500 shrink-0" />}
            value={moneyLines(outstandingByCurrency)} label={t('contracts.outstanding')}
          />
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="py-3">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <Input
                placeholder={t('contracts.searchPlaceholder')}
                className="pl-9 h-9"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v || 'all')}>
              <SelectTrigger className="w-[150px] h-9">
                <span className="truncate">
                  {statusFilter === 'all' ? t('common.all')
                    : statusFilter === 'active' ? t('contracts.active')
                    : statusFilter === 'expiring_soon' ? t('contracts.expiringSoon')
                    : statusFilter === 'expired' ? t('contracts.expired')
                    : statusFilter === 'terminated' ? t('contracts.terminated')
                    : statusFilter === 'cancelled' ? t('contracts.cancelled')
                    : statusFilter === 'inactive' ? t('contracts.cancelledCount')
                    : statusFilter === 'overdue' ? t('contracts.overdueContracts')
                    : t('common.status')}
                </span>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('common.all')}</SelectItem>
                <SelectItem value="active">{t('contracts.active')}</SelectItem>
                <SelectItem value="expiring_soon">{t('contracts.expiringSoon')}</SelectItem>
                <SelectItem value="expired">{t('contracts.expired')}</SelectItem>
                <SelectItem value="terminated">{t('contracts.terminated')}</SelectItem>
                <SelectItem value="cancelled">{t('contracts.cancelled')}</SelectItem>
              </SelectContent>
            </Select>
            {/* 계약자 거주국가. 지역 칸 → 주소 → 학교·전화 추정 순으로 읽는다. */}
            <Select value={countryFilter} onValueChange={(v) => setCountryFilter(v || 'all')}>
              <SelectTrigger className="w-[160px] h-9">
                <span className="truncate">
                  {countryFilter === 'all' ? '거주국가 전체' : countryFilter}
                </span>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">거주국가 전체</SelectItem>
                {countrySummary.rows.map(r => (
                  <SelectItem key={r.country} value={r.country}>
                    {r.country} ({r.count})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" className="h-9 gap-1.5"
              onClick={() => setCountryOpen(v => !v)}>
              <Globe className="size-3.5" /> 거주국가별 금액{countryOpen ? ' ✕' : ''}
            </Button>
            {/* 추정만 보는 중임을 늘 보이게 — 모르고 보면 '계약이 왜 이것뿐이지' 가 된다 */}
            {guessOnly && (
              <button
                type="button"
                onClick={() => setGuessOnly(false)}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 text-xs text-amber-800 hover:bg-amber-100"
                title="추정 보기를 끄고 전체를 봅니다"
              >
                <AlertTriangle className="size-3.5" />
                추정으로 잡힌 건만 {countryFilter === 'all' ? '' : `· ${countryFilter} `}✕
              </button>
            )}
          </div>
          {countryOpen && (
            <div className="mt-3 rounded-lg border overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">거주국가</th>
                    <th className="px-3 py-2 text-right font-medium">건수</th>
                    <th className="px-3 py-2 text-right font-medium">근거</th>
                    <th className="px-3 py-2 text-right font-medium">계약 금액</th>
                    <th className="px-3 py-2 text-right font-medium">수금액</th>
                    <th className="px-3 py-2 text-right font-medium">미수금</th>
                  </tr>
                </thead>
                <tbody>
                  {countrySummary.rows.map(r => (
                    <tr
                      key={r.country}
                      onClick={() => {
                        setGuessOnly(false)
                        setCountryFilter(c => (c === r.country && !guessOnly) ? 'all' : r.country)
                      }}
                      className={`cursor-pointer border-t hover:bg-muted/40 ${countryFilter === r.country ? 'bg-blue-50' : ''}`}
                      title={`${r.country} 계약만 아래 목록에 보기`}
                    >
                      <td className="px-3 py-2">
                        {r.country}
                        {r.country === UNKNOWN_COUNTRY && (
                          <span className="ml-1.5 text-[11px] text-muted-foreground">
                            (지역·주소·학교 어디에도 없음)
                          </span>
                        )}
                        {r.cancelled > 0 && (
                          <span className="ml-1.5 text-[11px] text-rose-600">취소 {r.cancelled}</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{r.count}</td>
                      <td className="px-3 py-2 text-right">{sourceCell(r, r.country)}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-medium">{moneyLines(r.amount)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-emerald-700">{moneyLines(r.paid)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-rose-600">{moneyLines(r.outstanding)}</td>
                    </tr>
                  ))}
                  <tr className="border-t bg-muted/30 font-medium">
                    <td className="px-3 py-2">전체</td>
                    <td className="px-3 py-2 text-right tabular-nums">{countrySummary.total.count}</td>
                    <td className="px-3 py-2 text-right">{sourceCell(countrySummary.total, null)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{moneyLines(countrySummary.total.amount)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-emerald-700">{moneyLines(countrySummary.total.paid)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-rose-600">{moneyLines(countrySummary.total.outstanding)}</td>
                  </tr>
                </tbody>
              </table>
              <p className="border-t bg-muted/20 px-3 py-2 text-[11px] text-muted-foreground">
                묻는 것은 <b>학생과 학부모가 실제로 사는 나라</b>입니다(국적이 아닙니다).
                <b>⓪ 계약서에 거주국가를 직접 적어 두면 그것</b>을 쓰고, 없으면 <b>①「지역」 칸</b>,
                비어 있으면 <b>② 주소</b>(계약서 → Student 360),
                그래도 없으면 <b>③ 학교 소재지·전화 국가번호로 추정</b>합니다.
                해외에 사는 가정도 주소 칸에는 한국 본가 주소를 적는 일이 많아 지역을 위에 둡니다 —
                <b>그러니 지역 칸에는 가족이 실제 사는 곳을 적어 주세요.</b>
                「추정」은 짐작이라 틀릴 수 있고, 끝내 모르면 「{UNKNOWN_COUNTRY}」에 모읍니다 —
                빼지 않으므로 합계는 언제나 총 계약과 맞습니다.
                <br />
                <b>고치실 때는 아래 목록에서 학생 이름 옆 국가 배지를 누르세요</b> — 그 자리에서 바로
                지정하고, 「자동」을 고르면 지정을 지워 다시 지역·주소로 돌아갑니다.
                {' '}달러 계약은 원화와 섞지 않고 따로 적습니다.
                {' '}줄을 누르면 그 나라 계약만 아래 목록에 보입니다.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
            </div>
          ) : error ? (
            <div className="text-center py-20 text-destructive text-sm">
              {t('contracts.loadError')}
            </div>
          ) : contracts.length === 0 ? (
            <div className="text-center py-20 text-muted-foreground text-sm">
              <DollarSign className="size-10 mx-auto mb-3 opacity-30" />
              <p>{t('contracts.noContracts')}</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8"></TableHead>
                  <TableHead className="w-[120px]">{t('contracts.col.contractor')}</TableHead>
                  <TableHead className="w-[90px]">{t('contracts.col.student')}</TableHead>
                  <TableHead className="w-[95px]">{t('contracts.col.contractDate')}</TableHead>
                  <TableHead className="text-right w-[110px]">{t('contracts.col.contractAmount')}</TableHead>
                  <TableHead className="text-right w-[110px]">{t('contracts.col.collected')}</TableHead>
                  <TableHead className="text-right w-[110px]">{t('contracts.col.balance')}</TableHead>
                  <TableHead className="w-[140px]">{t('contracts.col.collectionRate')}</TableHead>
                  <TableHead className="w-[70px]">{t('contracts.col.status')}</TableHead>
                  <TableHead className="w-8"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {contracts.map((contract) => {
                  const isCancelled = contract.status === 'cancelled'
                  const isExpired = contract.status === 'expired'
                  const isTerminated = contract.status === 'terminated'
                  const isExpanded = expandedContract === contract.id
                  const progress = contract.totalAmount > 0
                    ? Math.round(((contract.paidAmount || 0) / contract.totalAmount) * 100)
                    : 0
                  const hasOverdue = contract.installments?.some(i => i.status === 'overdue') || false
                  const hasInstallments = (contract.installments?.length || 0) > 0
                  // 납입 일정 합계가 총 계약금액과 어긋나는 계약 — 목록에서 바로 보이게.
                  // 빠진 회차는 월별 수금·미수금 어디에도 안 잡혀 '없는 돈'이 된다.
                  const baseInsts = (contract.installments || []).filter(i => i.category !== 'extra')
                  const scheduleGap = !isCancelled && contract.status !== 'terminated' && contract.totalAmount > 0
                    ? contract.totalAmount - baseInsts.reduce((sum, i) => sum + i.amount, 0)
                    : 0
                  // 환불: 신청중(처리 대기)이 있으면 우선, 없고 완료만 있으면 완료
                  const refundState: 'requested' | 'completed' | null =
                    contract.installments?.some(i => i.refundStatus === 'requested') ? 'requested'
                    : contract.installments?.some(i => i.refundStatus === 'completed') ? 'completed'
                    : null

                  return (
                    <>
                      <TableRow
                        key={contract.id}
                        className={`cursor-pointer hover:bg-muted/50 ${isCancelled ? 'opacity-50' : ''}`}
                        onClick={() => navigate(`/consulting/clients/${contract.id}`)}
                      >
                        <TableCell className="px-2">
                          {hasInstallments ? (
                            <button
                              className="p-0.5 rounded hover:bg-muted"
                              onClick={(e) => {
                                e.stopPropagation()
                                setExpandedContract(isExpanded ? null : contract.id)
                              }}
                            >
                              {isExpanded ? <ChevronDown className="size-4 text-muted-foreground" /> : <ChevronRight className="size-4 text-muted-foreground" />}
                            </button>
                          ) : null}
                        </TableCell>
                        <TableCell className="font-medium">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {contract.contractorName}
                            {isCancelled && (
                              <Badge variant="outline" className="text-[10px] h-4 bg-gray-100 text-gray-500 border-gray-300">
                                {t('contracts.cancelled')}
                              </Badge>
                            )}
                            {refundState && (
                              <Badge variant="outline" className={`text-[10px] h-4 ${refundState === 'completed' ? 'bg-rose-100 text-rose-700 border-rose-200' : 'bg-orange-100 text-orange-700 border-orange-200'}`}>
                                {refundState === 'completed' ? '환불완료' : '환불신청중'}
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-sm">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {contract.studentName}
                            {showCountryBadge && (() => {
                              const { country, source } = countryOf(contract)
                              // 고치는 중 — 셀 안에서 바로 바꾸고 바로 저장한다
                              if (editingCountryId === contract.id) {
                                return (
                                  <span onClick={e => e.stopPropagation()}>
                                    <Select
                                      open
                                      value={contract.residenceCountry || AUTO_COUNTRY}
                                      onValueChange={v => {
                                        setEditingCountryId(null)
                                        const next = (v && v !== AUTO_COUNTRY) ? v : ''
                                        if (next === (contract.residenceCountry || '')) return
                                        updateContract.mutate(
                                          { id: contract.id, residenceCountry: next },
                                          { onError: err => alert(`거주국가를 저장하지 못했습니다.\n\n${err instanceof Error ? err.message : ''}`) },
                                        )
                                      }}
                                      onOpenChange={o => { if (!o) setEditingCountryId(null) }}
                                    >
                                      <SelectTrigger className="h-5 w-[120px] px-1.5 text-[10px]">
                                        <span className="truncate">{contract.residenceCountry || '자동'}</span>
                                      </SelectTrigger>
                                      <SelectContent className="max-h-72">
                                        <SelectItem value={AUTO_COUNTRY}>자동 (지역·주소로)</SelectItem>
                                        {countryOptions.map(c => (
                                          <SelectItem key={c} value={c}>{c}</SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                  </span>
                                )
                              }
                              return (
                                <Badge
                                  variant="outline"
                                  onClick={canEdit ? (e => { e.stopPropagation(); setEditingCountryId(contract.id) }) : undefined}
                                  className={`text-[10px] h-4 font-normal ${canEdit ? 'cursor-pointer hover:brightness-95' : ''} ${
                                    source === 'contact' ? 'bg-amber-50 text-amber-700 border-amber-200'
                                    : source === 'none' ? 'bg-gray-100 text-gray-500 border-gray-300'
                                    : source === 'manual' ? 'bg-blue-50 text-blue-700 border-blue-200'
                                    : 'bg-slate-50 text-slate-600 border-slate-200'
                                  }`}
                                  title={`${COUNTRY_SOURCE_HINT[source]}${canEdit ? '\n\n눌러서 고칠 수 있습니다.' : ''}`}
                                >
                                  {country}
                                  {source === 'contact' && ' · 추정'}
                                  {source === 'manual' && ' · 지정'}
                                </Badge>
                              )
                            })()}
                            {contract.isVerbal && (
                              <Badge
                                variant="outline"
                                className="text-[10px] h-4 font-normal bg-violet-50 text-violet-700 border-violet-200"
                                title="구두 계약 — 실물 계약서가 없습니다. 매출·수금은 서면 계약과 똑같이 잡힙니다."
                              >
                                🗣 구두
                              </Badge>
                            )}
                            {scheduleGap !== 0 && (
                              <Badge
                                variant="outline"
                                className="text-[10px] h-4 gap-0.5 bg-red-50 text-red-700 border-red-200"
                                title={
                                  baseInsts.length === 0
                                    ? '납입 일정이 없습니다 — 이 계약 금액은 월별 수금·미수금에 잡히지 않습니다'
                                    : `납입 일정 합계가 총 계약금액과 ${formatCurrency(Math.abs(scheduleGap), contract.currency)} 다릅니다`
                                }
                              >
                                <AlertTriangle className="size-2.5" />
                                {baseInsts.length === 0 ? '일정 없음' : '일정 불일치'}
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {contract.contractDate || '-'}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm">
                          {contract.totalAmount > 0 ? formatCurrency(contract.totalAmount, contract.currency) : '-'}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm text-emerald-600">
                          {(contract.paidAmount || 0) > 0 ? formatCurrency(contract.paidAmount!, contract.currency) : '-'}
                        </TableCell>
                        <TableCell className={`text-right font-mono text-sm ${(contract.outstandingAmount || 0) > 0 ? 'text-red-500 font-medium' : 'text-muted-foreground'}`}>
                          {(contract.outstandingAmount || 0) > 0 ? formatCurrency(contract.outstandingAmount!, contract.currency) : '-'}
                        </TableCell>
                        <TableCell>
                          {contract.totalAmount > 0 && !isCancelled ? (
                            <ProgressBar progress={progress} />
                          ) : null}
                        </TableCell>
                        <TableCell>
                          {isExpired ? (
                            <Badge className="bg-slate-100 text-slate-600 border border-slate-300 text-[10px] h-5">종료</Badge>
                          ) : isTerminated ? (
                            <Badge className="bg-amber-100 text-amber-700 border border-amber-300 text-[10px] h-5">중도해지</Badge>
                          ) : isCancelled ? (
                            <Badge className="bg-gray-100 text-gray-600 border border-gray-300 text-[10px] h-5">{t('contracts.cancelled')}</Badge>
                          ) : contract.totalAmount > 0 ? (
                            <CollectionStatusBadge progress={progress} hasOverdue={hasOverdue} />
                          ) : null}
                        </TableCell>
                        <TableCell>
                          <ChevronRight className="size-4 text-muted-foreground" />
                        </TableCell>
                      </TableRow>

                      {/* Expanded installment rows */}
                      {isExpanded && contract.installments?.map((inst: PaymentInstallment) => {
                        const cfg = statusConfig[inst.status]
                        const remaining = inst.amount - inst.paidAmount
                        return (
                          <TableRow key={inst.id} className="bg-muted/30 hover:bg-muted/50">
                            <TableCell></TableCell>
                            <TableCell colSpan={2} className="pl-6 text-xs">
                              <div className="flex items-center gap-2">
                                {inst.status === 'paid' && <CheckCircle2 className="size-3.5 text-emerald-500" />}
                                {inst.status === 'partial' && <Clock className="size-3.5 text-amber-500" />}
                                {inst.status === 'overdue' && <AlertTriangle className="size-3.5 text-red-500" />}
                                {inst.status === 'pending' && <Clock className="size-3.5 text-gray-400" />}
                                <span className="font-medium">{inst.label}</span>
                                <Badge variant="outline" className={`text-[10px] h-4 ${cfg.color}`}>
                                  {cfg.label}
                                </Badge>
                              </div>
                            </TableCell>
                            <TableCell className="text-right text-xs font-mono">
                              {formatCurrency(inst.amount)}
                            </TableCell>
                            <TableCell className="text-right text-xs font-mono text-emerald-600">
                              {inst.paidAmount > 0 ? formatCurrency(inst.paidAmount) : '-'}
                            </TableCell>
                            <TableCell className="text-right text-xs font-mono text-muted-foreground">
                              {remaining > 0 ? formatCurrency(remaining) : '-'}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {inst.dueDate ? t('contracts.dueDate').replace('{date}', inst.dueDate) : ''}
                            </TableCell>
                            <TableCell colSpan={2} className="text-xs text-muted-foreground">
                              {inst.paidDate ? t('contracts.paidDate').replace('{date}', inst.paidDate) : ''}
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
