import { useMemo, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Loader2, Users, Receipt, Lock, Clock, CheckCircle2, XCircle, Wallet, Pencil, Trash2, Plus } from 'lucide-react'
import { useInstallments } from '@/hooks/useInstallments'
import { useT } from '@/i18n/LanguageContext'
import { formatCurrency } from '@/types'
import { useAuth } from '@/contexts/AuthContext'
import { useIncentivesByInstallment, type IncentiveType } from '@/hooks/useIncentives'
import { useAllExtraInstallments } from '@/hooks/useExternalFees'
import { useAllInvoices, useUpdateInvoiceStatus, useSetInvoicePaidDate, useInvoiceItems, useDeleteInvoice, invoiceDisplayName, usePaidCoveredIncentiveKeys, usePaidCommissionMatches, useAttachIncentivesToPaidInvoice, useInvoiceCoverage, invoicePersonKey, type FreelancerInvoice } from '@/hooks/useFreelancerInvoices'
import { todayKST } from '@/lib/date'
import { Input } from '@/components/ui/input'
import { Banknote, RefreshCw, Download, ChevronDown, ChevronRight } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useIncentiveLinesByPerson, downloadInvoiceExcel, downloadSalesIncentiveExcel, downloadFreelancerFormExcel, downloadPartnerBusinessExcel, downloadOverseasInvoiceExcel, InvoiceFormDialog, type IncentiveLine } from '@/pages/finance/FreelancerInvoicesPage'
import { useIncentiveStatus, useSetIncentiveReceived, useBulkSetIncentiveReceived } from '@/hooks/useIncentiveStatus'
import { useAllClawbacks, useSetClawbackStatus, useDeleteClawback } from '@/hooks/useClawbacks'
import { useServiceStudents } from '@/hooks/useServiceStudents'
import { useAllServiceProgramFees } from '@/hooks/useServiceProgramFees'
import { canAccessAccount, useProfiles } from '@/hooks/useProfiles'
import { useEmployeeBonuses, useCreateBonus, useSetBonusPaid, useDeleteBonus } from '@/hooks/useEmployeeBonuses'
import { Gift, FileText } from 'lucide-react'
import * as XLSX from 'xlsx'
import { saveAs } from 'file-saver'
import { useExpenseRequests } from '@/hooks/useExpenseRequests'
import { Link } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'


// Freelancer commission types (partner/freelancer)
const FREELANCER_TYPES: IncentiveType[] = ['partner_sales', 'partner_fee']

const KIND_META: { key: string; label: string }[] = [
  { key: 'freelancer', label: '프리랜서 (개인)' },
  { key: 'freelancer_business', label: '프리랜서 (사업자)' },
  { key: 'sales_incentive', label: '세일즈 인센티브' },
  { key: 'partner', label: '파트너 (개인)' },
  { key: 'partner_business', label: '파트너 (사업자)' },
]
const kindLabel = (k?: string) => KIND_META.find(x => x.key === k)?.label || k || '기타'

/**
 * 현황판은 인보이스관리의 '보드'와 같은 묶음으로 보여 준다.
 *
 * 전에는 kind 하나당 카드 하나였다. 그런데 사업자 파트너 보드는 freelancer_business 와
 * partner_business 를 한 목록으로 보여 주기 때문에, 보드에서 '사업자 파트너 1건'을 보고
 * 대시보드의 '프리랜서(사업자)' 카드를 열면 0건이라 찾지 못했다.
 * 어느 카드에도 안 걸리는 kind(빈 값·옛 값)는 '기타'로 받아 조용히 사라지지 않게 한다.
 */
const BOARD_GROUPS: { label: string; kinds: string[] }[] = [
  { label: '개인 파트너', kinds: ['freelancer', 'partner'] },
  { label: '사업자 파트너', kinds: ['freelancer_business', 'partner_business'] },
  { label: '세일즈 인센티브', kinds: ['sales_incentive'] },
]
const GROUPED_KINDS = new Set(BOARD_GROUPS.flatMap(g => g.kinds))

/** 오늘이 속한 달 'YYYY-MM'. 목록이 미래까지 늘어나도 기본값은 늘 이번 달이다. */
function currentMonth(): string {
  return todayKST().slice(0, 7)
}

/**
 * 정산월 목록 — 지난 12개월부터 '내년 12월'까지, 최신순.
 *
 * 종전에는 오늘부터 과거 12개월뿐이라 다음 달 이후를 고를 수 없었다. 희망 지급일이
 * 앞선 달에 잡힌 건(2027-01 등)을 미리 들여다볼 수가 없었다.
 * 끝을 '내년 12월'로 두면 해가 바뀌어도 손댈 일이 없다.
 */
function monthOptions(): string[] {
  const d = new Date()
  // 달을 하나의 일련번호로 세면 연말·연초를 따로 다루지 않아도 된다
  const idx = (y: number, m0: number) => y * 12 + m0
  const start = idx(d.getFullYear(), d.getMonth()) - 11      // 11개월 전
  const end = idx(d.getFullYear() + 1, 11)                   // 내년 12월
  const out: string[] = []
  for (let i = end; i >= start; i--) {
    out.push(`${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`)
  }
  return out
}

interface PayoutDetail {
  label: string
  amount: number
  /** 출처 계약 추적용 (프리랜서 커미션만 채워짐) */
  contractId?: string
  contractorName?: string
  studentName?: string
  installmentLabel?: string
  incentiveType?: string
  sourceKey?: string
}
interface PersonAmount {
  name: string
  amount: number
  details: PayoutDetail[]
}

function groupByPerson(
  items: { key?: string; displayName: string; incentiveAmount: number; incentiveType: IncentiveType; studentName: string; contractId?: string; contractorName?: string; installmentLabel?: string }[],
): PersonAmount[] {
  const map = new Map<string, PersonAmount>()
  for (const item of items) {
    let entry = map.get(item.displayName)
    if (!entry) { entry = { name: item.displayName, amount: 0, details: [] }; map.set(item.displayName, entry) }
    entry.amount += item.incentiveAmount
    entry.details.push({
      label: `${item.studentName} (${item.incentiveType})`,
      amount: item.incentiveAmount,
      contractId: item.contractId,
      contractorName: item.contractorName,
      studentName: item.studentName,
      installmentLabel: item.installmentLabel,
      incentiveType: item.incentiveType,
      sourceKey: item.key,
    })
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount)
}

/** 통화별 합계 — 원화만 있으면 종전과 같고, 달러가 섞이면 ' · ' 로 나란히 적는다. */
function MoneyTotals({ totals }: { totals: Record<string, number> }) {
  const parts = Object.entries(totals).filter(([, v]) => v !== 0)
  if (!parts.length) return <>{formatCurrency(0)}</>
  return (
    <>
      {parts.map(([c, v], i) => (
        <span key={c}>{i > 0 ? ' · ' : ''}{formatCurrency(v, c as 'KRW' | 'USD')}</span>
      ))}
    </>
  )
}

export function FinanceDashboardPage() {
  const t = useT()
  const { user } = useAuth()
  const isAccounting = canAccessAccount(user)
  const isAdmin = user?.role === 'admin' || user?.role === 'c_level'
  const allowed = isAccounting || isAdmin

  const months = useMemo(() => monthOptions(), [])
  // 목록이 내년 말까지 늘어났으므로 months[0] 은 더 이상 '이번 달'이 아니다
  const [month, setMonth] = useState<string>(currentMonth)

  const { data: invoices = [], isLoading: invLoading } = useAllInvoices(month === 'all' ? undefined : month)
  const updateStatus = useUpdateInvoiceStatus()
  const setPaidDate = useSetInvoicePaidDate()
  const [detailInv, setDetailInv] = useState<FreelancerInvoice | null>(null)
  const [editInv, setEditInv] = useState<FreelancerInvoice | null>(null)
  const { data: editInvItems } = useInvoiceItems(editInv?.id)
  // 외부 파트너 대리발행: 미지급 커미션 카드에서 사람을 골라 인보이스 폼을 채워 연다
  const [issueFor, setIssueFor] = useState<PersonAmount | null>(null)
  // 지급원장 연결: 금액이 안 맞아 자동 대조가 안 된 지급완료 건을 한 줄씩 연결(재확인 1클릭)
  const attachPaid = useAttachIncentivesToPaidInvoice()
  const linkLine = (personName: string, sourceKey: string, amount: number) => {
    if (!confirm(`${personName}님의 이 커미션(${formatCurrency(amount)})을, 이미 지급완료된 인보이스 건으로 정산 처리할까요?\n(지급원장에 ${personName} 이름의 지급완료 인보이스가 있어야 합니다. 금액이 조금 달라도 됩니다.)`)) return
    attachPaid.mutate({ personName, keys: [sourceKey] }, {
      onSuccess: () => alert('연결했습니다. 미지급 현황에서 제외됩니다.'),
      onError: (e) => {
        const msg = (e as Error).message
        alert(
          msg === 'NO_PAID_INVOICE'
            ? `${personName}님의 지급완료된 인보이스를 찾지 못했어요. 먼저 지급원장에서 지급완료로 표시해주세요.`
            : /covered_incentive_keys|column/i.test(msg)
              ? '먼저 마이그레이션(covered_incentive_keys)을 실행해야 연결이 저장됩니다.'
              : `연결 실패: ${msg}`,
        )
      },
    })
  }
  const [exporting, setExporting] = useState(false)

  const { data: allIncentives = [], isLoading: incLoading } = useIncentivesByInstallment()
  const { data: allExtras = [], isLoading: extLoading } = useAllExtraInstallments()

  const pending = useMemo(() => invoices.filter(i => i.status === 'submitted'), [invoices])
  // 승인완료 지급 원장: 전역 월과 독립된 자체 월 필터(전체 포함) — 달이 바뀌어도 원하는 월 조회
  const { data: ledgerInvoices = [] } = useAllInvoices()  // 전체 월
  const [ledgerMonth, setLedgerMonth] = useState<string>('all')
  const [showPaidLedger, setShowPaidLedger] = useState(false)  // 지급완료 건 접기(기본 접힘)
  const approvedList = useMemo(() =>
    ledgerInvoices
      .filter(i => i.status === 'approved' && (ledgerMonth === 'all' || i.invoiceMonth === ledgerMonth))
      .sort((a, b) => {
        if (!!a.paidDate !== !!b.paidDate) return a.paidDate ? 1 : -1
        return (b.paidDate || b.invoiceDate || '').localeCompare(a.paidDate || a.invoiceDate || '')
      }), [ledgerInvoices, ledgerMonth])

  const invoiceSummary = useMemo(() => {
    const byKind = new Map<string, { count: number; total: number }>()
    for (const inv of invoices) {
      const k = inv.kind || 'etc'
      const e = byKind.get(k) || { count: 0, total: 0 }
      e.count++; e.total += inv.totalAmount || 0
      byKind.set(k, e)
    }
    // 통화가 섞이면 더할 수 없다 — 달러 인보이스 882 를 원화 합계에 보태면 안 된다
    const sumByCurrency = (rows: typeof invoices) => rows.reduce<Record<string, number>>((acc, i) => {
      const c = i.currency || 'KRW'
      acc[c] = (acc[c] || 0) + (i.totalAmount || 0)
      return acc
    }, {})
    const grandTotal = sumByCurrency(invoices)
    // 승인완료·미지급(=지급 예정) vs 지급완료(paidDate 있음)
    const approvedTotal = sumByCurrency(invoices.filter(i => i.status === 'approved' && !i.paidDate))
    const pendingTotal = sumByCurrency(invoices.filter(i => i.status === 'submitted'))
    const paidTotal = sumByCurrency(invoices.filter(i => !!i.paidDate))
    const paidCount = invoices.filter(i => !!i.paidDate).length
    return { byKind, grandTotal, approvedTotal, pendingTotal, paidTotal, paidCount }
  }, [invoices])

  // 이미 지급완료된 인보이스가 정산한 커미션 (미지급에서 제외)
  const paidCoveredKeys = usePaidCoveredIncentiveKeys()       // 명시적 연결(신규 대리발행)
  const paidMatches = usePaidCommissionMatches()              // 이름+금액 자동 대조(기존 인보이스)

  // ─── 미지급 현황 (수금 완료·미정산): 프리랜서 커미션 + 서비스 수수료 ───
  //  ① 회차가 '수금 완료(isPaid)'된 커미션만 발생 (미수금 회차 제외)
  //  ② 지급원장(지급완료 인보이스)에 이미 잡힌 커미션은 제외 → 진짜 미지급만.
  //     제외 판정: (a) 인보이스에 명시 연결된 키, 또는 (b) 지급완료 인보이스 항목과 이름+금액 자동 대조.
  const freelancerCommission = useMemo(() => {
    const norm = (s?: string) => (s || '').replace(/\s+/g, '').toLowerCase()
    const budget = new Map(paidMatches)   // 소비형 복사본
    const pending = []
    for (const e of allIncentives) {
      if (!e.isPaid || !FREELANCER_TYPES.includes(e.incentiveType)) continue
      if (paidCoveredKeys.has(e.key)) continue                        // (a) 명시 연결
      const mk = `${norm(e.displayName)}|${Math.round(e.incentiveAmount)}`
      const c = budget.get(mk) || 0
      if (c > 0) { budget.set(mk, c - 1); continue }                  // (b) 자동 대조
      pending.push(e)
    }
    return { total: pending.reduce((s, e) => s + e.incentiveAmount, 0), count: pending.length, byPerson: groupByPerson(pending) }
  }, [allIncentives, paidCoveredKeys, paidMatches])

  const serviceFees = useMemo(() => {
    const unpaid: { name: string; amount: number; studentName: string; label: string }[] = []
    for (const ext of allExtras) for (const s of ext.revenueShares) {
      if (!s.isPaid) unpaid.push({ name: s.recipientName, amount: s.amount, studentName: ext.studentName, label: ext.label })
    }
    const map = new Map<string, PersonAmount>()
    for (const item of unpaid) {
      let entry = map.get(item.name)
      if (!entry) { entry = { name: item.name, amount: 0, details: [] }; map.set(item.name, entry) }
      entry.amount += item.amount
      entry.details.push({ label: `${item.studentName} - ${item.label}`, amount: item.amount })
    }
    return { total: unpaid.reduce((s, e) => s + e.amount, 0), count: unpaid.length, byPerson: [...map.values()].sort((a, b) => b.amount - a.amount) }
  }, [allExtras])

  // ─── 이름 표기 불일치 진단: 같은 학생이 인센티브에서 여러 이름으로 분산 ───
  const linesByPerson = useIncentiveLinesByPerson()
  const incentiveStatus = useIncentiveStatus()
  const setIncentiveReceived = useSetIncentiveReceived()
  const bulkSetIncentiveReceived = useBulkSetIncentiveReceived()
  const { data: students = [] } = useServiceStudents()
  const nameDiagnostics = useMemo(() => {
    const norm = (s?: string) => (s || '').replace(/\s+/g, '').toLowerCase()
    const studentByName = new Map<string, { id: string; name?: string; koreanName?: string }>()
    for (const st of students) {
      if (st.name) studentByName.set(norm(st.name), st)
      if (st.koreanName) studentByName.set(norm(st.koreanName), st)
    }
    type Row = { id: string; student?: { name?: string; koreanName?: string }; labels: Set<string>; persons: Set<string>; count: number }
    const byStudent = new Map<string, Row>()
    linesByPerson.forEach((lines, person) => {
      for (const l of lines) {
        const studentPart = (l.label.split('·')[0] || '').trim()
        if (!studentPart) continue
        const st = studentByName.get(norm(studentPart))
        const key = st ? `s:${st.id}` : `?:${norm(studentPart)}`
        const e = byStudent.get(key) || { id: key, student: st, labels: new Set<string>(), persons: new Set<string>(), count: 0 }
        e.labels.add(studentPart); e.persons.add(person); e.count++
        byStudent.set(key, e)
      }
    })
    return [...byStudent.values()].filter(r => r.student && r.labels.size > 1).sort((a, b) => b.count - a.count)
  }, [linesByPerson, students])

  // ─── 중복 의심 진단: 같은 학생·같은 금액이 계약(contract)과 서비스(service) 양쪽에서 잡히면 이중 입력 의심 ───
  const dupDiagnostics = useMemo(() => {
    const norm = (s?: string) => (s || '').replace(/\s+/g, '').toLowerCase()
    const canonByName = new Map<string, string>()
    for (const st of students) {
      const canon = [st.koreanName, st.name].filter(Boolean).join(' ')
      if (st.name) canonByName.set(norm(st.name), canon)
      if (st.koreanName) canonByName.set(norm(st.koreanName), canon)
    }
    type L = { source: 'contract' | 'service'; amount: number; month: string; person: string }
    const byStudent = new Map<string, { name: string; lines: L[] }>()
    linesByPerson.forEach((lines, person) => {
      for (const l of lines) {
        const studentPart = (l.label.split('·')[0] || '').trim()
        if (!studentPart) continue
        const canon = canonByName.get(norm(studentPart)) || studentPart
        const key = norm(canon)
        const src: 'contract' | 'service' = l.id.startsWith('c:') ? 'contract' : 'service'
        const e = byStudent.get(key) || { name: canon, lines: [] }
        e.lines.push({ source: src, amount: l.amount, month: l.month, person })
        byStudent.set(key, e)
      }
    })
    const flagged: { name: string; amount: number; contract: number; service: number; persons: string[] }[] = []
    for (const e of byStudent.values()) {
      const byAmount = new Map<number, { contract: number; service: number; persons: Set<string> }>()
      for (const l of e.lines) {
        const a = byAmount.get(l.amount) || { contract: 0, service: 0, persons: new Set<string>() }
        a[l.source]++; a.persons.add(l.person); byAmount.set(l.amount, a)
      }
      for (const [amount, a] of byAmount) {
        if (a.contract > 0 && a.service > 0) flagged.push({ name: e.name, amount, contract: a.contract, service: a.service, persons: [...a.persons] })
      }
    }
    return flagged.sort((a, b) => b.amount - a.amount)
  }, [linesByPerson, students])

  // ─── 외부서비스 이중 입력 진단: 같은 학생·같은 파트너(EC)가 계약 추가비용(A)과 Student360 EC(B) 양쪽에 존재 ───
  const { data: programFees = [] } = useAllServiceProgramFees()

  // ─── 환불 현황: 서비스(EC/학습지원) 환불신청·완료 ───
  const refunds = useMemo(() => {
    const label = (f: typeof programFees[number]) => [f.studentKoreanName, f.studentName].filter(Boolean).join(' ') || f.studentName || '—'
    const requested = programFees.filter(f => f.refundStatus === 'requested').map(f => ({ ...f, who: label(f) }))
    const completed = programFees.filter(f => f.refundStatus === 'completed').map(f => ({ ...f, who: label(f) }))
    const completedTotal = completed.reduce((s, f) => s + (f.refundAmount || 0), 0)
    return { requested, completed, completedTotal }
  }, [programFees])

  // ─── 환불 현황: 계약(분납금) 환불신청·완료 ───
  const { data: allInstallments = [] } = useInstallments()
  const contractRefunds = useMemo(() => {
    const who = (i: typeof allInstallments[number]) => i.contract?.studentName || i.contract?.contractorName || '—'
    const requested = allInstallments.filter(i => i.refundStatus === 'requested').map(i => ({ ...i, who: who(i) }))
    const completed = allInstallments.filter(i => i.refundStatus === 'completed').map(i => ({ ...i, who: who(i) }))
    const completedTotal = completed.reduce((s, i) => s + (i.refundAmount || 0), 0)
    return { requested, completed, completedTotal }
  }, [allInstallments])
  const refundTotalCount = refunds.requested.length + refunds.completed.length + contractRefunds.requested.length + contractRefunds.completed.length

  const ecDoubleEntry = useMemo(() => {
    const norm = (s?: string) => (s || '').replace(/\s+/g, '').toLowerCase()
    const canonByName = new Map<string, string>()
    for (const st of students) {
      const canon = [st.koreanName, st.name].filter(Boolean).join(' ')
      if (st.name) canonByName.set(norm(st.name), canon)
      if (st.koreanName) canonByName.set(norm(st.koreanName), canon)
    }
    const resolve = (raw?: string) => (raw ? (canonByName.get(norm(raw)) || raw) : '')
    // B: 학생 → 파트너(EC) → 금액합
    const ecByStudent = new Map<string, Map<string, { partner: string; amount: number }>>()
    for (const f of programFees) {
      const canon = resolve(f.studentName); if (!canon) continue
      const key = norm(canon)
      const partner = f.label || 'EC'
      const m = ecByStudent.get(key) || new Map()
      const e = m.get(norm(partner)) || { partner, amount: 0 }
      e.amount += f.billedAmount || 0
      m.set(norm(partner), e); ecByStudent.set(key, m)
    }
    // A: 계약 추가비용 라벨이 그 학생 EC 파트너명을 포함하면 이중 입력 의심
    const flagged: { student: string; partner: string; contractAmount: number; ecAmount: number; hasShare: boolean; label: string }[] = []
    for (const ext of allExtras) {
      const canon = resolve(ext.studentName); if (!canon) continue
      const partners = ecByStudent.get(norm(canon)); if (!partners) continue
      for (const [pn, info] of partners) {
        if (norm(ext.label).includes(pn)) {
          flagged.push({ student: canon, partner: info.partner, contractAmount: ext.amount, ecAmount: info.amount, hasShare: (ext.revenueShares?.length || 0) > 0, label: ext.label })
        }
      }
    }
    return flagged.sort((a, b) => b.contractAmount - a.contractAmount)
  }, [allExtras, programFees, students])

  // 항목 조회 → 회사 양식(견적서)으로 인보이스 1건 다운로드 (파일명 = 직원 이름)
  const downloadOne = async (inv: FreelancerInvoice) => {
    const { data: itemRows } = await supabase
      .from('freelancer_invoice_items')
      .select('*')
      .eq('invoice_id', inv.id)
      .order('item_order', { ascending: true })
    const items = ((itemRows || []) as Record<string, unknown>[]).map(r => ({
      itemName: (r.item_name as string) || '',
      quantity: Number(r.quantity) || 0,
      unitPrice: Number(r.unit_price) || 0,
      supplyAmount: Number(r.supply_amount) || 0,
      remark: (r.remark as string) || null,
    }))
    await downloadInvoiceExcel(inv, items)
  }

  // 승인건 전체를 회사 양식으로 각각 다운로드 (직원 이름 파일명)
  const handleExportApproved = async () => {
    if (!approvedList.length || exporting) return
    setExporting(true)
    try {
      for (const inv of approvedList) {
        await downloadOne(inv)
        await new Promise(r => setTimeout(r, 500))
      }
    } catch (e) {
      alert('엑셀 생성 중 오류가 발생했습니다. 다시 시도해 주세요.')
      console.error(e)
    } finally {
      setExporting(false)
    }
  }

  if (!allowed) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center gap-3">
        <Lock className="size-8 text-muted-foreground" />
        <h1 className="text-xl font-bold">접근 권한이 없습니다</h1>
        <p className="text-sm text-muted-foreground">재무 대시보드는 재무담당(회계) 또는 관리자만 볼 수 있습니다.</p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header + month */}
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t('financeDash.title')}</h1>
          <p className="text-muted-foreground text-sm">각 인원이 제출한 인보이스를 한곳에서 승인·관리하고, 지급 예정·미지급을 파악합니다.</p>
        </div>
        <div className="flex items-end gap-2">
          <Button
            variant="outline"
            className="h-9 gap-1.5"
            disabled={approvedList.length === 0 || exporting}
            title={approvedList.length === 0 ? '승인완료된 인보이스가 없습니다' : '승인 인보이스를 회사 양식(견적서)으로 각각 다운로드 · 파일명=직원이름'}
            onClick={handleExportApproved}
          >
            {exporting ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
            승인건 회사양식 ({approvedList.length})
          </Button>
          <div className="space-y-1">
            <Label className="text-xs">정산월</Label>
            <Select value={month} onValueChange={v => v && setMonth(v)}>
              <SelectTrigger className="h-9 w-40"><span>{month === 'all' ? '전체' : month}</span></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">전체</SelectItem>
                {months.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {/* ② 인보이스 지급 요약 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card><CardContent className="py-4">
          <div className="text-xs text-muted-foreground flex items-center gap-1.5"><Wallet className="size-4" /> 전체 신청 총액</div>
          <div className="text-xl font-bold mt-1"><MoneyTotals totals={invoiceSummary.grandTotal} /></div>
          <div className="text-[11px] text-muted-foreground">{invoices.length}건</div>
        </CardContent></Card>
        <Card><CardContent className="py-4">
          <div className="text-xs text-muted-foreground flex items-center gap-1.5"><Clock className="size-4 text-amber-500" /> 승인 대기</div>
          <div className="text-xl font-bold mt-1 text-amber-600"><MoneyTotals totals={invoiceSummary.pendingTotal} /></div>
          <div className="text-[11px] text-muted-foreground">{pending.length}건</div>
        </CardContent></Card>
        <Card><CardContent className="py-4">
          <div className="text-xs text-muted-foreground flex items-center gap-1.5"><CheckCircle2 className="size-4 text-emerald-500" /> 승인 완료(지급 예정)</div>
          <div className="text-xl font-bold mt-1 text-emerald-600"><MoneyTotals totals={invoiceSummary.approvedTotal} /></div>
        </CardContent></Card>
        <Card><CardContent className="py-4">
          <div className="text-xs text-muted-foreground flex items-center gap-1.5"><Banknote className="size-4 text-indigo-500" /> 지급 완료</div>
          <div className="text-xl font-bold mt-1 text-indigo-600"><MoneyTotals totals={invoiceSummary.paidTotal} /></div>
          <div className="text-[11px] text-muted-foreground">{invoiceSummary.paidCount}건</div>
        </CardContent></Card>
      </div>

      {/* 종류별 전사 현황판 */}
      <div className="space-y-2">
        <h2 className="text-sm font-semibold text-muted-foreground">
          종류별 인보이스 현황 <span className="font-normal">({month === 'all' ? '전체 기간' : month})</span>
        </h2>
        {invLoading ? (
          <div className="py-12 flex justify-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-3">
            {BOARD_GROUPS.map(g => (
              <CategoryBoard
                key={g.label}
                label={g.label}
                invoices={invoices.filter(i => g.kinds.includes(i.kind || ''))}
                showKind={g.kinds.length > 1}
                onSelect={setDetailInv}
              />
            ))}
            {/* 어느 보드에도 안 걸리는 건 — 있을 때만 보여 준다(조용히 사라지지 않게) */}
            {invoices.some(i => !GROUPED_KINDS.has(i.kind || '')) && (
              <CategoryBoard
                label="기타 (분류 없음)"
                invoices={invoices.filter(i => !GROUPED_KINDS.has(i.kind || ''))}
                showKind
                onSelect={setDetailInv}
              />
            )}
          </div>
        )}
      </div>

      {/* ① 승인 대기함 */}
      <Card>
        <CardContent className="p-0">
          <div className="flex items-center gap-2 px-4 py-3 border-b">
            <Clock className="size-4 text-amber-500" />
            <span className="font-semibold text-sm">승인 대기함</span>
            <Badge variant="outline" className="text-amber-700 border-amber-200 bg-amber-50">{pending.length}건</Badge>
          </div>
          {invLoading ? (
            <div className="py-16 flex justify-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
          ) : pending.length === 0 ? (
            <div className="py-14 text-center text-sm text-muted-foreground">승인 대기 중인 인보이스가 없습니다.</div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-40">제출자</TableHead>
                  <TableHead className="w-40">종류</TableHead>
                  <TableHead className="w-24">정산월</TableHead>
                  <TableHead className="text-right w-32">금액</TableHead>
                  <TableHead className="w-28">제출일</TableHead>
                  <TableHead className="w-40 text-right">승인/반려</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pending.map(inv => (
                  <TableRow key={inv.id}>
                    <TableCell className="text-sm font-medium">{invoiceDisplayName(inv)}</TableCell>
                    <TableCell className="text-sm"><Badge variant="outline">{kindLabel(inv.kind)}</Badge></TableCell>
                    <TableCell className="text-sm tabular-nums">{inv.invoiceMonth}</TableCell>
                    <TableCell className="text-sm text-right font-semibold tabular-nums">
                      <button
                        type="button"
                        onClick={() => setDetailInv(inv)}
                        className="text-primary hover:underline underline-offset-2 tabular-nums"
                        title="인보이스 상세 보기"
                      >
                        {formatCurrency(inv.totalAmount, inv.currency)}
                      </button>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{inv.invoiceDate}</TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        {allowed && (
                          <Button size="sm" variant="ghost" className="h-8 gap-1 text-muted-foreground hover:text-primary"
                            onClick={() => setEditInv(inv)}>
                            <Pencil className="size-3.5" /> 수정
                          </Button>
                        )}
                        <Button size="sm" variant="outline" className="h-8 gap-1 text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                          disabled={updateStatus.isPending}
                          onClick={() => updateStatus.mutate({ id: inv.id, status: 'approved' })}>
                          <CheckCircle2 className="size-4" /> 승인
                        </Button>
                        <Button size="sm" variant="outline" className="h-8 gap-1 text-red-700 border-red-200 hover:bg-red-50"
                          disabled={updateStatus.isPending}
                          onClick={() => { if (confirm('이 인보이스를 반려할까요?')) updateStatus.mutate({ id: inv.id, status: 'rejected' }) }}>
                          <XCircle className="size-4" /> 반려
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* 지출결의 요약 (선택 월) */}
      <ExpenseSummaryCard month={month} />

      {/* 상여금 지급 (선택 월) */}
      <BonusPayoutCard month={month === 'all' ? currentMonth() : month} />

      {/* 인센티브 지급 원장 (월 선택 · 계약·서비스 인센티브) */}
      <IncentivePayoutLedger
        linesByPerson={linesByPerson}
        status={incentiveStatus}
        months={months}
        defaultMonth={month === 'all' ? currentMonth() : month}
        canToggle={allowed}
        onToggle={(id, received, m) => setIncentiveReceived.mutate({ key: id, received, month: m })}
        onBulk={rows => bulkSetIncentiveReceived.mutate(rows)}
        toggling={setIncentiveReceived.isPending || bulkSetIncentiveReceived.isPending}
      />

      {/* 인센티브 차감(환불) 현황 */}
      <ClawbackSection />

      {/* 인보이스 지급 원장 (승인완료 → 지급완료) */}
      <Card>
        <CardContent className="p-0">
          <div className="flex items-center gap-2 px-4 py-3 border-b">
            <Banknote className="size-4 text-indigo-500" />
            <span className="font-semibold text-sm">인보이스 지급 원장 (승인완료 · 지급완료)</span>
            <Badge variant="outline" className="text-indigo-700 border-indigo-200 bg-indigo-50">{approvedList.length}건</Badge>
            <Select value={ledgerMonth} onValueChange={v => v && setLedgerMonth(v)}>
              <SelectTrigger className="h-8 w-32"><span>{ledgerMonth === 'all' ? '전체' : ledgerMonth}</span></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">전체</SelectItem>
                {months.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
              </SelectContent>
            </Select>
            <span className="text-[11px] text-muted-foreground ml-auto">지급이 나간 인보이스는 "지급완료 처리"로 지급일을 기록하세요. 중복·이월 판단 근거가 됩니다.</span>
          </div>
          {invLoading ? (
            <div className="py-14 flex justify-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
          ) : approvedList.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">승인완료된 인보이스가 없습니다.</div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-36">제출자</TableHead>
                  <TableHead className="w-36">종류</TableHead>
                  <TableHead className="w-24">정산월</TableHead>
                  <TableHead className="text-right w-32">금액</TableHead>
                  <TableHead className="w-24">상태</TableHead>
                  <TableHead className="text-right w-80">지급완료 처리</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {approvedList.filter(inv => !inv.paidDate).map(inv => (
                  <TableRow key={inv.id}>
                    <TableCell className="text-sm font-medium">{invoiceDisplayName(inv)}</TableCell>
                    <TableCell className="text-sm"><Badge variant="outline">{kindLabel(inv.kind)}</Badge></TableCell>
                    <TableCell className="text-sm tabular-nums">{inv.invoiceMonth}</TableCell>
                    <TableCell className="text-sm text-right font-semibold tabular-nums">
                      <button type="button" onClick={() => setDetailInv(inv)} className="text-primary hover:underline underline-offset-2 tabular-nums" title="인보이스 상세 보기">
                        {formatCurrency(inv.totalAmount, inv.currency)}
                      </button>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[10px] text-emerald-700 border-emerald-200 bg-emerald-50">지급예정</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        {allowed && (
                          <Button size="sm" variant="ghost" className="h-8 gap-1 text-muted-foreground hover:text-primary" onClick={() => setEditInv(inv)}>
                            <Pencil className="size-3.5" /> 수정
                          </Button>
                        )}
                        <PaidActionCell inv={inv} disabled={setPaidDate.isPending} onSet={(id, d) => setPaidDate.mutate({ id, paidDate: d })} />
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                {(() => {
                  const paidRows = approvedList.filter(inv => inv.paidDate)
                  if (paidRows.length === 0) return null
                  return (
                    <>
                      <TableRow className="hover:bg-transparent">
                        <TableCell colSpan={6} className="p-0">
                          <button
                            type="button"
                            onClick={() => setShowPaidLedger(v => !v)}
                            className="flex w-full items-center gap-2 bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground hover:bg-muted"
                          >
                            {showPaidLedger ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                            지급완료 {paidRows.length}건 {showPaidLedger ? '접기' : '펼치기'}
                          </button>
                        </TableCell>
                      </TableRow>
                      {showPaidLedger && paidRows.map(inv => (
                        <TableRow key={inv.id} className="bg-indigo-50/30">
                          <TableCell className="text-sm font-medium">{invoiceDisplayName(inv)}</TableCell>
                          <TableCell className="text-sm"><Badge variant="outline">{kindLabel(inv.kind)}</Badge></TableCell>
                          <TableCell className="text-sm tabular-nums">{inv.invoiceMonth}</TableCell>
                          <TableCell className="text-sm text-right font-semibold tabular-nums">
                            <button type="button" onClick={() => setDetailInv(inv)} className="text-primary hover:underline underline-offset-2 tabular-nums" title="인보이스 상세 보기">
                              {formatCurrency(inv.totalAmount, inv.currency)}
                            </button>
                          </TableCell>
                          <TableCell><StatusBadge status="paid" /></TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              {allowed && (
                                <Button size="sm" variant="ghost" className="h-8 gap-1 text-muted-foreground hover:text-primary" onClick={() => setEditInv(inv)}>
                                  <Pencil className="size-3.5" /> 수정
                                </Button>
                              )}
                              <PaidActionCell inv={inv} disabled={setPaidDate.isPending} onSet={(id, d) => setPaidDate.mutate({ id, paidDate: d })} />
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </>
                  )
                })()}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* 환불 현황 (서비스 EC/학습지원) */}
      <Card>
        <CardContent className="p-0">
          <div className="flex items-center gap-2 px-4 py-3 border-b">
            <Wallet className="size-4 text-rose-500" />
            <span className="font-semibold text-sm">환불 현황</span>
            <Badge variant="outline" className="text-orange-700 border-orange-300 bg-orange-50">신청중 {refunds.requested.length + contractRefunds.requested.length}건</Badge>
            <Badge variant="outline" className="text-rose-700 border-rose-300 bg-rose-50">완료 {refunds.completed.length + contractRefunds.completed.length}건 · {formatCurrency(refunds.completedTotal + contractRefunds.completedTotal)}</Badge>
          </div>
          {refundTotalCount === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">환불 신청·완료 내역이 없습니다.</div>
          ) : (
            <div className="p-3 space-y-4">
              {/* 환불신청중 — 처리 대기 */}
              {(refunds.requested.length > 0 || contractRefunds.requested.length > 0) && (
                <div>
                  <div className="text-xs font-semibold text-orange-700 mb-1.5">환불신청중 (처리 대기)</div>
                  <div className="space-y-1.5">
                    {refunds.requested.map(f => (
                      <div key={f.id} className="rounded-md border border-orange-200 bg-orange-50/50 px-3 py-2 text-sm">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-medium">{f.who} <span className="text-xs text-muted-foreground">· {f.label}{f.source === 'academic' ? ' (학습지원)' : ' (EC)'}</span></span>
                          <span className="text-xs text-muted-foreground">신청일 {f.refundDate || '—'} · 서비스금액 {f.billedAmount != null ? formatCurrency(f.billedAmount, f.currency as 'KRW' | 'USD') : '—'}</span>
                        </div>
                        {f.refundReason && <p className="text-xs text-orange-700 mt-1 whitespace-pre-wrap">사유: {f.refundReason}</p>}
                      </div>
                    ))}
                    {contractRefunds.requested.map(i => (
                      <div key={i.id} className="rounded-md border border-orange-200 bg-orange-50/50 px-3 py-2 text-sm">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-medium">{i.who} <span className="text-xs text-muted-foreground">· {i.label} (계약)</span></span>
                          <span className="text-xs text-muted-foreground">신청일 {i.refundDate || '—'} · 환불금액 {i.refundAmount != null ? formatCurrency(i.refundAmount, i.currency) : '—'}</span>
                        </div>
                        {(i.refundAccount || i.refundReason) && (
                          <div className="text-xs text-orange-700 mt-1">
                            {i.refundAccount && <div>계좌: {i.refundAccount}</div>}
                            {i.refundReason && <div className="whitespace-pre-wrap">사유: {i.refundReason}</div>}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1.5">환불 처리(신청·완료)는 서비스는 서비스입금관리에서, 계약은 계약관리에서 진행됩니다. 여기서는 결과만 확인합니다.</p>
                </div>
              )}
              {/* 환불완료 */}
              {(refunds.completed.length > 0 || contractRefunds.completed.length > 0) && (
                <div>
                  <div className="text-xs font-semibold text-rose-700 mb-1.5">환불완료</div>
                  <div className="space-y-1.5">
                    {refunds.completed.map(f => (
                      <div key={f.id} className="rounded-md border border-rose-200 bg-rose-50/40 px-3 py-2 text-sm">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-medium">{f.who} <span className="text-xs text-muted-foreground">· {f.label}{f.source === 'academic' ? ' (학습지원)' : ' (EC)'}</span></span>
                          <span className="text-sm font-mono font-medium text-rose-700">{f.refundAmount != null ? formatCurrency(f.refundAmount, f.currency as 'KRW' | 'USD') : '—'}</span>
                        </div>
                        <div className="text-xs text-muted-foreground mt-0.5">완료일 {f.refundDate || '—'}{f.refundReason ? ` · 사유: ${f.refundReason}` : ''}</div>
                      </div>
                    ))}
                    {contractRefunds.completed.map(i => (
                      <div key={i.id} className="rounded-md border border-rose-200 bg-rose-50/40 px-3 py-2 text-sm">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-medium">{i.who} <span className="text-xs text-muted-foreground">· {i.label} (계약)</span></span>
                          <span className="text-sm font-mono font-medium text-rose-700">{i.refundAmount != null ? formatCurrency(i.refundAmount, i.currency) : '—'}</span>
                        </div>
                        <div className="text-xs text-muted-foreground mt-0.5">
                          완료일 {i.refundDate || '—'}{i.refundAccount ? ` · 계좌: ${i.refundAccount}` : ''}{i.refundReason ? ` · 사유: ${i.refundReason}` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 이름 표기 불일치 진단 — 문제가 있을 때만 표시 */}
      {nameDiagnostics.length > 0 && (
      <Card className="border-amber-300">
        <CardContent className="p-0">
          <div className={`flex items-center gap-2 px-4 py-3 border-b ${nameDiagnostics.length > 0 ? 'bg-amber-50' : ''}`}>
            <AlertTriangle className={`size-4 ${nameDiagnostics.length > 0 ? 'text-amber-600' : 'text-muted-foreground'}`} />
            <span className="font-semibold text-sm">이름 표기 불일치 학생 (인센티브 분산)</span>
            <Badge variant="outline" className={nameDiagnostics.length > 0 ? 'text-amber-700 border-amber-300 bg-amber-50' : ''}>{nameDiagnostics.length}명</Badge>
          </div>
          {nameDiagnostics.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">이름이 여러 형태로 나뉜 학생이 없습니다. (전 직원 인센티브 기준)</div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-48">학생 (서비스 학생기록 기준)</TableHead>
                    <TableHead>인센티브에서 발견된 이름 표기</TableHead>
                    <TableHead className="w-20 text-center">건수</TableHead>
                    <TableHead className="w-48">관련 직원</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {nameDiagnostics.map(r => (
                    <TableRow key={r.id}>
                      <TableCell className="text-sm font-medium">{[r.student?.koreanName, r.student?.name].filter(Boolean).join(' ') || '-'}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {[...r.labels].map(l => <Badge key={l} variant="outline" className="text-[11px]">{l}</Badge>)}
                        </div>
                      </TableCell>
                      <TableCell className="text-center tabular-nums text-sm">{r.count}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{[...r.persons].join(', ')}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <p className="px-4 py-2 text-[11px] text-muted-foreground">같은 학생인데 계약서·서비스 기록에 이름이 다르게(한글/영어·띄어쓰기 등) 입력돼 인센티브가 분산 표시됩니다. 원천 기록(계약서 학생명 / Student360 학생기록)의 이름을 하나로 통일하면 합쳐집니다. 금액 계산 자체는 정상입니다.</p>
            </>
          )}
        </CardContent>
      </Card>
      )}

      {/* 중복 의심 진단 — 문제가 있을 때만 표시 */}
      {dupDiagnostics.length > 0 && (
      <Card className="border-red-300">
        <CardContent className="p-0">
          <div className={`flex items-center gap-2 px-4 py-3 border-b ${dupDiagnostics.length > 0 ? 'bg-red-50' : ''}`}>
            <AlertTriangle className={`size-4 ${dupDiagnostics.length > 0 ? 'text-red-600' : 'text-muted-foreground'}`} />
            <span className="font-semibold text-sm">중복 의심 인센티브 (계약·서비스 이중 입력)</span>
            <Badge variant="outline" className={dupDiagnostics.length > 0 ? 'text-red-700 border-red-300 bg-red-50' : ''}>{dupDiagnostics.length}건</Badge>
          </div>
          {dupDiagnostics.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">계약·서비스 양쪽에서 같은 금액으로 잡힌 인센티브가 없습니다.</div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-56">학생</TableHead>
                    <TableHead className="text-right w-32">금액</TableHead>
                    <TableHead className="w-40">중복 출처</TableHead>
                    <TableHead className="w-48">관련 직원</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dupDiagnostics.map((r, i) => (
                    <TableRow key={i}>
                      <TableCell className="text-sm font-medium">{r.name}</TableCell>
                      <TableCell className="text-sm text-right font-semibold tabular-nums">{formatCurrency(r.amount)}</TableCell>
                      <TableCell className="text-xs">
                        <span className="text-amber-700">계약 {r.contract}건</span> · <span className="text-emerald-700">서비스 {r.service}건</span>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{r.persons.join(', ')}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <p className="px-4 py-2 text-[11px] text-muted-foreground">같은 학생·같은 금액이 <b>계약</b>과 <b>서비스입금관리(EC)</b> 양쪽에서 잡혀 인센티브가 이중 계산됐을 가능성이 큽니다. 같은 매출을 한 곳에만 남기고 다른 한 곳의 기록을 삭제하면 해소됩니다. (EC 프로그램은 서비스입금관리에만 기록 권장)</p>
            </>
          )}
        </CardContent>
      </Card>
      )}

      {/* 외부서비스 이중 입력 진단 — 문제가 있을 때만 표시 */}
      {ecDoubleEntry.length > 0 && (
      <Card className="border-red-300">
        <CardContent className="p-0">
          <div className={`flex items-center gap-2 px-4 py-3 border-b ${ecDoubleEntry.length > 0 ? 'bg-red-50' : ''}`}>
            <AlertTriangle className={`size-4 ${ecDoubleEntry.length > 0 ? 'text-red-600' : 'text-muted-foreground'}`} />
            <span className="font-semibold text-sm">외부서비스 이중 입력 (계약 추가비용 ↔ Student360 EC)</span>
            <Badge variant="outline" className={ecDoubleEntry.length > 0 ? 'text-red-700 border-red-300 bg-red-50' : ''}>{ecDoubleEntry.length}건</Badge>
          </div>
          {ecDoubleEntry.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">계약 추가비용과 Student360 EC 양쪽에 동시에 잡힌 외부서비스가 없습니다.</div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-56">학생</TableHead>
                    <TableHead className="w-32">외부서비스</TableHead>
                    <TableHead className="w-40">계약 추가비용(A)</TableHead>
                    <TableHead className="w-40">Student360 EC(B)</TableHead>
                    <TableHead className="w-28">수익배분</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ecDoubleEntry.map((r, i) => (
                    <TableRow key={i}>
                      <TableCell className="text-sm font-medium">{r.student}</TableCell>
                      <TableCell className="text-sm">{r.partner}</TableCell>
                      <TableCell className="text-sm tabular-nums">{formatCurrency(r.contractAmount)} <span className="text-[11px] text-muted-foreground">· {r.label}</span></TableCell>
                      <TableCell className="text-sm tabular-nums">{formatCurrency(r.ecAmount)}</TableCell>
                      <TableCell className="text-xs">{r.hasShare ? <span className="text-red-600 font-medium">있음(인센티브 이중)</span> : <span className="text-muted-foreground">없음(매출만 이중)</span>}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <p className="px-4 py-2 text-[11px] text-muted-foreground">같은 학생·같은 외부서비스가 <b>계약 추가비용(A)</b>과 <b>Student360 EC(B)</b> 양쪽에 입력돼 매출이 이중 집계됩니다. <b>수익배분 "있음"</b>은 인센티브까지 이중. 한 곳만 남기세요(권장: Student360 EC 유지, 계약 추가비용의 해당 항목 삭제).</p>
            </>
          )}
        </CardContent>
      </Card>
      )}

      {/* ③ 미지급 현황 (기존): 프리랜서 커미션 + 서비스 수수료 */}
      {(incLoading || extLoading) ? (
        <div className="flex items-center justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : (
        <>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-muted-foreground">미지급 현황 (수금 완료·미정산)</h2>
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">{t('financeDash.totalToPay')}:</span>
              <span className="text-lg font-bold">{formatCurrency(freelancerCommission.total + serviceFees.total)}</span>
            </div>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <PayoutCard title={t('financeDash.freelancerCommission')} color="purple" persons={freelancerCommission.byPerson} icon={<Users className="size-4 text-purple-500" />} t={t} onIssue={allowed ? setIssueFor : undefined} onLinkLine={allowed ? linkLine : undefined} />
            <PayoutCard title={t('financeDash.serviceFee')} color="amber" persons={serviceFees.byPerson} icon={<Receipt className="size-4 text-amber-500" />} t={t} />
          </div>
        </>
      )}

      <InvoiceDetailDialog invoice={detailInv} onClose={() => setDetailInv(null)} />

      {editInv && (
        <InvoiceFormDialog
          open={!!editInv}
          onOpenChange={(o) => { if (!o) setEditInv(null) }}
          invoice={editInv}
          existingItems={editInvItems || undefined}
          userId={editInv.freelancerId}
          kind={editInv.kind}
          allowAddItems
          canEdit={allowed}
        />
      )}

      {/* 외부 파트너 대리발행 — 미지급 커미션에서 선택한 사람의 내역을 채워 인보이스 발행 */}
      {issueFor && user && (
        <InvoiceFormDialog
          open={!!issueFor}
          onOpenChange={(o) => { if (!o) setIssueFor(null) }}
          userId={user.id}
          initialData={{
            invoiceDate: new Date().toISOString().slice(0, 10),
            invoiceMonth: month === 'all' ? new Date().toISOString().slice(0, 7) : month,
            name: issueFor.name,
            residentNumber: '', phone: '', email: '', bankAccount: '',
            items: issueFor.details.map((d) => ({
              itemName: `${d.contractorName || d.studentName || issueFor.name} 세일즈 커미션${d.installmentLabel ? ` (${d.installmentLabel})` : ''}`.trim(),
              quantity: 1,
              unitPrice: d.amount,
              remark: [d.contractorName, d.installmentLabel].filter(Boolean).join(' · '),
            })),
          }}
          kind="freelancer"
          allowAddItems
          issuerSelectable
          coveredIncentiveKeys={issueFor.details.map((d) => d.sourceKey).filter((k): k is string => !!k)}
          canEdit={allowed}
        />
      )}
    </div>
  )
}

// ─── Invoice detail popup (제출된 인보이스 내역) ─────────────────────────────
function InvoiceDetailDialog({ invoice, onClose }: { invoice: FreelancerInvoice | null; onClose: () => void }) {
  const { user } = useAuth()
  const canManage = canAccessAccount(user)
  const { data: items = [], isLoading } = useInvoiceItems(invoice?.id)
  const updateStatus = useUpdateInvoiceStatus()
  const setPaid = useSetInvoicePaidDate()
  const deleteInvoice = useDeleteInvoice()
  const [downloading, setDownloading] = useState(false)
  const open = !!invoice
  const busy = updateStatus.isPending || setPaid.isPending || deleteInvoice.isPending

  const handleDelete = () => {
    if (!invoice) return
    if (!confirm(`이 인보이스를 완전히 삭제할까요?\n제출자: ${invoiceDisplayName(invoice)} · ${invoice.invoiceMonth} · ${formatCurrency(invoice.totalAmount, invoice.currency)}\n(되돌릴 수 없습니다. 테스트·오입력 건 정리용)`)) return
    deleteInvoice.mutate(invoice.id, { onSuccess: onClose })
  }

  // 승인/반려를 실수로 눌렀을 때 대기(제출) 상태로 되돌림. 지급완료였다면 지급일도 해제.
  const revertToSubmitted = () => {
    if (!invoice) return
    const label = invoice.status === 'approved' ? '승인' : '반려'
    if (!confirm(`이 인보이스의 ${label}을(를) 취소하고 '승인 대기'로 되돌릴까요?${invoice.paidDate ? '\n(지급완료 기록도 함께 해제됩니다.)' : ''}`)) return
    if (invoice.paidDate) setPaid.mutate({ id: invoice.id, paidDate: null })
    updateStatus.mutate({ id: invoice.id, status: 'submitted' }, { onSuccess: onClose })
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-2xl w-[calc(100vw-1.5rem)] max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>인보이스 상세</DialogTitle></DialogHeader>
        {invoice && (
          <div className="space-y-4">
            {/* 헤더 정보 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">제출자</span><span className="font-medium">{invoiceDisplayName(invoice)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">종류</span><span className="font-medium">{kindLabel(invoice.kind)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">정산월</span><span className="font-medium tabular-nums">{invoice.invoiceMonth}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">제출일</span><span className="font-medium tabular-nums">{invoice.invoiceDate}</span></div>
              <div className="flex justify-between items-center"><span className="text-muted-foreground">상태</span><StatusBadge status={invoice.paidDate ? 'paid' : invoice.status} /></div>
              {invoice.bankAccount && <div className="flex justify-between col-span-2"><span className="text-muted-foreground">입금 계좌</span><span className="font-medium">{invoice.bankAccount}</span></div>}
              {invoice.phone && <div className="flex justify-between"><span className="text-muted-foreground">연락처</span><span className="font-medium">{invoice.phone}</span></div>}
              {invoice.residentNumber && <div className="flex justify-between"><span className="text-muted-foreground">주민/사업자번호</span><span className="font-medium">{invoice.residentNumber}</span></div>}
            </div>

            {/* 품목 내역 */}
            <div>
              <div className="text-sm font-semibold mb-2">항목 내역</div>
              {isLoading ? (
                <div className="py-8 flex justify-center"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
              ) : items.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4 text-center">등록된 항목 내역이 없습니다.</p>
              ) : (
                <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10">No</TableHead>
                      <TableHead>항목명</TableHead>
                      <TableHead className="text-right w-16">수량</TableHead>
                      <TableHead className="text-right w-28">단가</TableHead>
                      <TableHead className="text-right w-28">공급가</TableHead>
                      <TableHead className="w-32">비고</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((it, i) => (
                      <TableRow key={it.id}>
                        <TableCell className="text-xs text-muted-foreground">{i + 1}</TableCell>
                        <TableCell className="text-sm max-w-[240px] break-all whitespace-normal">{it.itemName || '-'}</TableCell>
                        <TableCell className="text-sm text-right tabular-nums">{it.quantity}</TableCell>
                        <TableCell className="text-sm text-right tabular-nums">{formatCurrency(it.unitPrice, invoice.currency)}</TableCell>
                        <TableCell className="text-sm text-right tabular-nums font-medium">{formatCurrency(it.supplyAmount, invoice.currency)}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{it.remark || ''}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                </div>
              )}
            </div>

            {/* 합계 & 메모 */}
            <div className="flex items-center justify-between border-t pt-3">
              <span className="text-sm font-semibold">합계</span>
              <span className="text-base font-bold tabular-nums">{formatCurrency(invoice.totalAmount, invoice.currency)}</span>
            </div>
            {invoice.note && (
              <div className="rounded-lg bg-muted/40 p-3 text-sm">
                <div className="text-xs text-muted-foreground mb-1">메모</div>
                <p className="whitespace-pre-wrap">{invoice.note}</p>
              </div>
            )}

            {/* 액션: 회사 양식 다운로드 + 승인/반려 되돌리기 */}
            <div className="flex items-center justify-between gap-2 border-t pt-3 flex-wrap">
              {invoice.accountRegion === 'overseas' ? (
                <Button variant="outline" size="sm" className="gap-1.5" disabled={downloading} onClick={async () => {
                  setDownloading(true)
                  try {
                    const its = items.map(it => ({ itemName: it.itemName, quantity: it.quantity, unitPrice: it.unitPrice, supplyAmount: it.supplyAmount, remark: it.remark }))
                    await downloadOverseasInvoiceExcel(invoice, its)
                  } catch (e) { alert(e instanceof Error ? e.message : '다운로드에 실패했습니다.') }
                  finally { setDownloading(false) }
                }}>
                  {downloading ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
                  양식 발행 (해외계좌)
                </Button>
              ) : invoice.kind === 'sales_incentive' ? (
                <Select value="" onValueChange={async (v) => {
                  if (!v) return
                  setDownloading(true)
                  try {
                    const its = items.map(it => ({ itemName: it.itemName, quantity: it.quantity, unitPrice: it.unitPrice, supplyAmount: it.supplyAmount, remark: it.remark }))
                    await downloadSalesIncentiveExcel(invoice, its, v as 'regular' | 'individual' | 'business')
                  } catch (e) { alert(e instanceof Error ? e.message : '다운로드에 실패했습니다.') }
                  finally { setDownloading(false) }
                }}>
                  <SelectTrigger className="h-9 w-44"><span className="flex items-center gap-1.5">{downloading ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}양식 발행</span></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="regular">1. 정규직 (세일즈 커미션)</SelectItem>
                    <SelectItem value="individual">2. 프리랜서 (개인)</SelectItem>
                    <SelectItem value="business">3. 프리랜서 (사업자)</SelectItem>
                  </SelectContent>
                </Select>
              ) : (invoice.kind || '').endsWith('_business') ? (
                <Button variant="outline" size="sm" className="gap-1.5" disabled={downloading} onClick={async () => {
                  setDownloading(true)
                  try {
                    const its = items.map(it => ({ itemName: it.itemName, quantity: it.quantity, unitPrice: it.unitPrice, supplyAmount: it.supplyAmount, remark: it.remark }))
                    await downloadPartnerBusinessExcel(invoice, its)
                  } catch (e) { alert(e instanceof Error ? e.message : '다운로드에 실패했습니다.') }
                  finally { setDownloading(false) }
                }}>
                  {downloading ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
                  양식 발행 (파트너사)
                </Button>
              ) : (
                <Button variant="outline" size="sm" className="gap-1.5" disabled={downloading} onClick={async () => {
                  setDownloading(true)
                  try {
                    const its = items.map(it => ({ itemName: it.itemName, quantity: it.quantity, unitPrice: it.unitPrice, supplyAmount: it.supplyAmount, remark: it.remark }))
                    await downloadFreelancerFormExcel(invoice, its, 'individual')
                  } catch (e) { alert(e instanceof Error ? e.message : '다운로드에 실패했습니다.') }
                  finally { setDownloading(false) }
                }}>
                  {downloading ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
                  양식 발행 (프리랜서 개인)
                </Button>
              )}
              <div className="flex items-center gap-2 flex-wrap">
                {(invoice.status === 'approved' || invoice.status === 'rejected') && (
                  <Button variant="outline" size="sm" className="gap-1.5 text-amber-700 border-amber-200 hover:bg-amber-50"
                    disabled={busy} onClick={revertToSubmitted}>
                    <RefreshCw className="size-3.5" /> {invoice.status === 'approved' ? '승인' : '반려'} 취소 · 대기로
                  </Button>
                )}
                {canManage && (
                  <Button variant="outline" size="sm" className="gap-1.5 text-red-700 border-red-200 hover:bg-red-50"
                    disabled={busy} onClick={handleDelete}>
                    <Trash2 className="size-3.5" /> 삭제
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

// ─── 인센티브 차감(환불) 현황 ────────────────────────────────────────────────
function ClawbackSection() {
  const { data: clawbacks = [] } = useAllClawbacks()
  const setStatus = useSetClawbackStatus()
  const del = useDeleteClawback()
  // 월별 조회: 차감월 드롭다운으로 선택한 달의 건만 표시(기본=당월).
  const now = new Date()
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const [month, setMonth] = useState(currentMonth)
  if (clawbacks.length === 0) return null
  // 선택 가능한 월: 데이터에 있는 차감월 + 당월, 최신순
  const months = Array.from(
    new Set([currentMonth, ...clawbacks.map(c => c.deductMonth).filter(Boolean)]),
  ).sort((a, b) => b.localeCompare(a))
  const monthLabel = (m: string) => `${m.slice(0, 4)}년 ${Number(m.slice(5, 7))}월`
  const monthRows = clawbacks.filter(c => c.deductMonth === month)
  const rows = [...monthRows].sort((a, b) =>
    (a.status === b.status ? 0 : a.status === 'pending' ? -1 : 1))
  const pending = monthRows.filter(c => c.status === 'pending')
  const pendingTotal = pending.reduce((s, c) => s + c.amount, 0)
  return (
    <Card>
      <CardContent className="p-0">
        <div className="flex items-center gap-2 px-4 py-3 border-b flex-wrap">
          <RefreshCw className="size-4 text-rose-500" />
          <span className="font-semibold text-sm">인센티브 환급 현황</span>
          <select
            value={month}
            onChange={e => setMonth(e.target.value)}
            className="h-7 rounded-md border bg-background px-2 text-xs"
            title="차감월 선택"
          >
            {months.map(m => (
              <option key={m} value={m}>{monthLabel(m)}</option>
            ))}
          </select>
          <Badge variant="outline" className="text-rose-700 border-rose-200 bg-rose-50">환급신청 {pending.length}건 · {formatCurrency(pendingTotal)}</Badge>
          <span className="text-[11px] text-muted-foreground ml-auto">환불로 회수할 세일즈 인센티브. 급여 지급 후 "환급완료"로 표시. 위 드롭다운으로 차감월별 조회. 인보이스·지급원장에는 (−)로 자동 반영됩니다.</span>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-28">담당자</TableHead>
              <TableHead>학생/사유</TableHead>
              <TableHead className="w-20">출처</TableHead>
              <TableHead className="w-24">차감월</TableHead>
              <TableHead className="text-right w-28">차감액</TableHead>
              <TableHead className="w-40 text-right">상태</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-sm text-muted-foreground py-6">
                  {monthLabel(month)} 환급 내역이 없습니다.
                </TableCell>
              </TableRow>
            )}
            {rows.map(c => (
              <TableRow key={c.id} className={c.status === 'deducted' ? 'bg-muted/30' : ''}>
                <TableCell className="text-sm font-medium">{c.contributorName}</TableCell>
                <TableCell className="text-sm">
                  <div>{c.studentName || '—'}</div>
                  {c.reason && <div className="text-[11px] text-muted-foreground">{c.reason}</div>}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">{c.source === 'contract' ? '계약' : '서비스'}</TableCell>
                <TableCell className="text-sm tabular-nums">{c.deductMonth}</TableCell>
                <TableCell className="text-sm text-right font-semibold tabular-nums text-rose-600">−{formatCurrency(c.amount)}</TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-1.5">
                    {c.status === 'deducted' ? (
                      <>
                        <Badge variant="outline" className="text-emerald-700 border-emerald-200 bg-emerald-50">환급완료</Badge>
                        <Button size="sm" variant="ghost" className="h-7 text-xs text-muted-foreground" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: c.id, status: 'pending' })}>되돌리기</Button>
                      </>
                    ) : (
                      <Button size="sm" variant="outline" className="h-7 text-xs text-emerald-700 border-emerald-200 hover:bg-emerald-50" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: c.id, status: 'deducted' })}>환급완료 처리</Button>
                    )}
                    <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive" disabled={del.isPending}
                      onClick={() => { if (confirm('이 차감 기록을 삭제할까요? (인보이스/지급원장의 (−)반영도 사라집니다)')) del.mutate(c.id) }}>
                      <XCircle className="size-3.5" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}

// ─── 인센티브 지급 원장 (월 선택 · 전사) ──────────────────────────────────────
function IncentivePayoutLedger({ linesByPerson, status, months, defaultMonth, canToggle, onToggle, onBulk, toggling }: {
  linesByPerson: Map<string, IncentiveLine[]>
  status: Map<string, { received: boolean; receivedMonth?: string }>
  months: string[]
  defaultMonth: string
  canToggle: boolean
  onToggle: (id: string, received: boolean, month: string) => void
  onBulk: (rows: { key: string; received: boolean; month: string }[]) => void
  toggling: boolean
}) {
  const [m, setM] = useState(defaultMonth)
  // 지급 원장(인보이스) — 그 사람의 그 달 인센티브 인보이스가 실제로 있는지 본다
  const paidCoverage = useInvoiceCoverage()

  /**
   * 인보이스 없이 지급완료를 찍으려 할 때 한 번 묻는다.
   *
   * 2026-11-30 에 인센티브 인보이스가 없는 11줄이 「지급 2026-11」 로 찍혔다.
   * 그 달에 들어온 돈은 관리비(사업자 파트너) 인보이스였는데, 인센티브도
   * 정산된 것으로 본 것이다. 찍힌 줄은 청구 목록에서 빠지므로, 받지 못한
   * 인센티브가 조용히 사라진다. 그래서 인보이스가 없으면 먼저 알린다.
   *
   * 막지는 않는다 — 인보이스 없이 현금으로 지급하는 길이 실제로 있다.
   */
  const invoiceExistsFor = (person: string, month: string) => {
    const slot = paidCoverage.get(invoicePersonKey(person))?.get(`incentive:${month}`)
    return !!slot?.paid
  }
  const confirmNoInvoice = (person: string, month: string) => {
    if (invoiceExistsFor(person, month)) return true
    return window.confirm(
      `${person} 님의 ${month} 인센티브 인보이스가 없습니다.\n\n`
      + '인보이스 없이 현금으로 지급한 건가요?\n\n'
      + '그렇지 않다면 「취소」를 누르세요. 지급완료로 찍으면 이 줄은 청구 목록에서 '
      + '빠져, 받지 못한 인센티브가 그대로 사라집니다.\n\n'
      + '(그 달 관리비·파트너 인보이스가 지급된 것은 인센티브 지급이 아닙니다.)',
    )
  }

  // 선택 월 M 기준 라인 수집:
  //  · 지급완료(당월): received && receivedMonth === M
  //  · 미지급(누적): !received && origin월 <= M  (미수령분은 이월되어 누적 표시)
  //  · 전체(all): 모든 라인
  const rows = useMemo(() => {
    const out: { person: string; line: IncentiveLine; received: boolean; receivedMonth?: string }[] = []
    linesByPerson.forEach((lines, person) => {
      for (const l of lines) {
        const st = status.get(l.id)
        const received = !!st?.received
        if (m === 'all') {
          out.push({ person, line: l, received, receivedMonth: st?.receivedMonth })
        } else if (received && st?.receivedMonth === m) {
          out.push({ person, line: l, received: true, receivedMonth: st?.receivedMonth })
        } else if (!received && l.month <= m) {
          out.push({ person, line: l, received: false })
        }
      }
    })
    return out.sort((a, b) => a.person.localeCompare(b.person) || (b.line.amount - a.line.amount))
  }, [linesByPerson, status, m])

  const paidTotal = rows.filter(r => r.received).reduce((s, r) => s + r.line.amount, 0)
  const pendingTotal = rows.filter(r => !r.received).reduce((s, r) => s + r.line.amount, 0)
  const personCount = new Set(rows.map(r => r.person)).size
  const pendingRows = rows.filter(r => !r.received)

  // 미지급 전체를 각 라인의 발생월 기준으로 일괄 지급완료
  const bulkPayByOrigin = () => {
    if (!pendingRows.length) return
    // 인보이스가 없는 줄이 섞여 있으면 몇 건인지 먼저 알린다 — 줄 단위 경고와 같은 이유다
    const noInv = pendingRows.filter(r => !invoiceExistsFor(r.person, r.line.month))
    const who = [...new Set(noInv.map(r => r.person))]
    if (!confirm(
      `미지급 ${pendingRows.length}건을 각 항목의 발생월 기준으로 지급완료 처리할까요?\n`
      + '(예: 2026-06 발생분 → 2026-06 지급완료)\n\n'
      + (noInv.length
        ? `⚠️ 이 중 ${noInv.length}건은 그 달 인센티브 인보이스가 없습니다.\n`
          + `(${who.slice(0, 5).join(', ')}${who.length > 5 ? ` 외 ${who.length - 5}명` : ''})\n\n`
          + '인보이스 없이 현금으로 지급한 건만 찍으세요. 아니라면 그 줄은 '
          + '청구 목록에서 빠져 받지 못한 인센티브가 사라집니다.'
        : '그 달 인센티브 인보이스가 모두 확인됩니다.'),
    )) return
    onBulk(pendingRows.map(r => ({ key: r.line.id, received: true, month: r.line.month })))
  }

  return (
    <Card>
      <CardContent className="p-0">
        <div className="flex items-center gap-2 px-4 py-3 border-b flex-wrap">
          <Banknote className="size-4 text-violet-500" />
          <span className="font-semibold text-sm">인센티브 지급 원장</span>
          <Badge variant="outline" className="text-violet-700 border-violet-200 bg-violet-50">{rows.length}건 · {personCount}명</Badge>
          {canToggle && pendingRows.length > 0 && (
            <Button size="sm" variant="outline" className="h-8 gap-1 text-violet-700 border-violet-300 hover:bg-violet-50"
              disabled={toggling} onClick={bulkPayByOrigin}>
              <Banknote className="size-4" /> 발생월 기준 일괄 지급완료 ({pendingRows.length}건)
            </Button>
          )}
          {/* 「전체 발생월로 재정렬」 버튼은 뺐다.
              확인창 한 번에 전 직원의 전 기간 인센티브를 모두 지급완료로 만들고,
              이미 찍힌 지급월까지 덮어썼다. 되돌릴 길이 없는 버튼을 지급 원장에
              둘 이유가 없다. 월이 잘못 찍힌 건은 그 줄의 「취소」로 고친다. */}
          <div className="ml-auto flex items-center gap-2">
            <Label className="text-xs text-muted-foreground">정산월</Label>
            <Select value={m} onValueChange={v => v && setM(v)}>
              <SelectTrigger className="h-8 w-36"><span>{m === 'all' ? '전체 기간' : m}</span></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">전체 기간</SelectItem>
                {months.map(mm => <SelectItem key={mm} value={mm}>{mm}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* 요약 */}
        <div className="grid grid-cols-3 divide-x border-b text-center">
          <div className="py-2">
            <div className="text-[11px] text-muted-foreground">{m === 'all' ? '지급완료(전체)' : `${m} 지급완료`}</div>
            <div className="text-sm font-bold text-violet-600 tabular-nums">{formatCurrency(paidTotal)}</div>
          </div>
          <div className="py-2">
            <div className="text-[11px] text-muted-foreground">미지급(누적)</div>
            <div className="text-sm font-bold text-amber-600 tabular-nums">{formatCurrency(pendingTotal)}</div>
          </div>
          <div className="py-2">
            <div className="text-[11px] text-muted-foreground">대상 인원</div>
            <div className="text-sm font-bold tabular-nums">{personCount}명</div>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="py-12 text-center text-sm text-muted-foreground">
            해당 월 인센티브 내역이 없습니다. {m !== 'all' && '상단에서 다른 월(예: 6월)을 선택해 보세요.'}
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-32">대상자</TableHead>
                <TableHead>인센티브 항목</TableHead>
                <TableHead className="w-20">출처</TableHead>
                <TableHead className="w-20">발생월</TableHead>
                <TableHead className="text-right w-28">금액</TableHead>
                <TableHead className="w-56 text-right">지급 처리</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(r => (
                <TableRow key={`${r.person}:${r.line.id}`} className={r.received ? 'bg-violet-50/30' : ''}>
                  <TableCell className="text-sm font-medium">{r.person}</TableCell>
                  <TableCell className="text-sm">
                    <div className="truncate max-w-[280px]" title={r.line.sourceDetail}>{r.line.label}</div>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{r.line.source === 'contract' ? '계약' : '서비스'}</TableCell>
                  <TableCell className="text-xs tabular-nums text-muted-foreground">{r.line.month}</TableCell>
                  <TableCell className="text-sm text-right font-semibold tabular-nums">{formatCurrency(r.line.amount)}</TableCell>
                  <TableCell className="text-right">
                    {r.received ? (
                      <div className="flex items-center justify-end gap-2">
                        <Badge variant="outline" className="text-violet-700 border-violet-200 bg-violet-50 gap-1"><Banknote className="size-3" /> 지급 {r.receivedMonth || ''}</Badge>
                        {canToggle && (
                          <Button size="sm" variant="ghost" className="h-7 text-xs text-red-600" disabled={toggling}
                            onClick={() => onToggle(r.line.id, false, r.receivedMonth || m)}>취소</Button>
                        )}
                      </div>
                    ) : canToggle ? (
                      <PayLineCell line={r.line} months={months} disabled={toggling}
                        onPay={(month) => {
                          if (!confirmNoInvoice(r.person, month)) return
                          onToggle(r.line.id, true, month)
                        }} />
                    ) : (
                      <Badge variant="outline" className="text-amber-600 border-amber-200">미지급</Badge>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <p className="px-4 py-2 text-[11px] text-muted-foreground border-t">
          지급완료 버튼은 각 항목의 <b>발생월</b>로 기본 설정됩니다(예: 2026-06 발생분 → 2026-06 지급완료). 실제 지급월이 다르면 옆 드롭다운으로 바꿔 기록하세요.
          미지급 전체를 한 번에 소급 처리하려면 상단 <b>발생월 기준 일괄 지급완료</b>를 쓰세요. 처리 후 남는 미지급분이 곧 이월분입니다.
        </p>
      </CardContent>
    </Card>
  )
}

// 라인별 지급완료: 발생월을 기본으로 하되 실제 지급월을 바꿔 기록할 수 있음
function PayLineCell({ line, months, disabled, onPay }: {
  line: IncentiveLine
  months: string[]
  disabled: boolean
  onPay: (month: string) => void
}) {
  const [pm, setPm] = useState(line.month)
  const opts = months.includes(line.month) ? months : [line.month, ...months]
  return (
    <div className="flex items-center justify-end gap-1">
      <Select value={pm} onValueChange={v => v && setPm(v)}>
        <SelectTrigger className="h-8 w-24 text-xs"><span>{pm}</span></SelectTrigger>
        <SelectContent>
          {opts.map(mm => <SelectItem key={mm} value={mm}>{mm}</SelectItem>)}
        </SelectContent>
      </Select>
      <Button size="sm" variant="outline" className="h-8 gap-1 text-violet-700 border-violet-200 hover:bg-violet-50"
        disabled={disabled} onClick={() => onPay(pm)}>
        <Banknote className="size-4" /> 지급완료
      </Button>
    </div>
  )
}

// ─── 종류별 현황판 카드 ────────────────────────────────────────────────────────
const STATUS_META: Record<string, { label: string; cls: string }> = {
  submitted: { label: '승인대기', cls: 'text-amber-700 border-amber-200 bg-amber-50' },
  approved: { label: '승인완료', cls: 'text-emerald-700 border-emerald-200 bg-emerald-50' },
  paid: { label: '지급완료', cls: 'text-indigo-700 border-indigo-200 bg-indigo-50' },
  rejected: { label: '반려', cls: 'text-red-700 border-red-200 bg-red-50' },
  draft: { label: '작성중', cls: 'text-muted-foreground' },
}

function StatusBadge({ status }: { status?: string }) {
  const m = STATUS_META[status || ''] || { label: status || '-', cls: '' }
  return <Badge variant="outline" className={`text-[10px] shrink-0 ${m.cls}`}>{m.label}</Badge>
}

function CategoryBoard({ label, invoices, showKind, onSelect }: {
  label: string
  invoices: FreelancerInvoice[]
  /** 한 카드에 여러 종류가 섞일 때만 줄마다 종류를 적는다 */
  showKind?: boolean
  onSelect: (inv: FreelancerInvoice) => void
}) {
  const total = invoices.reduce((s, i) => s + (i.totalAmount || 0), 0)
  const pendingCount = invoices.filter(i => i.status === 'submitted').length
  // 제출일 최신순
  const rows = [...invoices].sort((a, b) => (b.invoiceDate || '').localeCompare(a.invoiceDate || ''))
  return (
    <Card className="flex flex-col">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center justify-between gap-2">
          <span className="truncate">{label}</span>
          <span className="text-xs font-normal text-muted-foreground shrink-0 tabular-nums">
            {invoices.length}건 · {formatCurrency(total)}
          </span>
        </CardTitle>
        {pendingCount > 0 && (
          <div className="text-[11px] text-amber-600">승인대기 {pendingCount}건</div>
        )}
      </CardHeader>
      <CardContent className="pt-0 flex-1">
        {rows.length === 0 ? (
          <p className="text-xs text-muted-foreground py-6 text-center">해당 기간 인보이스 없음</p>
        ) : (
          <div className="space-y-0.5 max-h-72 overflow-y-auto">
            {rows.map(inv => (
              <div key={inv.id} className="flex items-center justify-between gap-2 py-1.5 border-b last:border-0">
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{invoiceDisplayName(inv)}</div>
                  <div className="text-[11px] text-muted-foreground tabular-nums">
                    {inv.invoiceMonth}{inv.invoiceDate ? ` · 제출 ${inv.invoiceDate}` : ''}
                    {showKind && <span className="ml-1">· {kindLabel(inv.kind)}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <StatusBadge status={inv.paidDate ? 'paid' : inv.status} />
                  <button
                    type="button"
                    onClick={() => onSelect(inv)}
                    className="text-sm font-semibold tabular-nums text-primary hover:underline underline-offset-2"
                    title="인보이스 상세 보기"
                  >
                    {formatCurrency(inv.totalAmount, inv.currency)}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

// ─── 지급완료 처리 셀 (지급일 기록/수정/취소) ────────────────────────────────
function PaidActionCell({ inv, disabled, onSet }: {
  inv: FreelancerInvoice
  disabled: boolean
  onSet: (id: string, paidDate: string | null) => void
}) {
  const [editing, setEditing] = useState(false)
  const [d, setD] = useState(inv.paidDate || todayKST())

  if (editing) {
    return (
      <div className="flex items-center justify-end gap-1">
        <Input type="date" value={d} onChange={e => setD(e.target.value)} className="h-8 w-36 text-sm" />
        <Button size="sm" className="h-8" disabled={disabled} onClick={() => { onSet(inv.id, d || todayKST()); setEditing(false) }}>저장</Button>
        <Button size="sm" variant="ghost" className="h-8" onClick={() => setEditing(false)}>취소</Button>
        {inv.paidDate && (
          <Button size="sm" variant="ghost" className="h-8 text-red-600" disabled={disabled}
            onClick={() => { onSet(inv.id, null); setEditing(false) }}>지급취소</Button>
        )}
      </div>
    )
  }
  if (inv.paidDate) {
    return (
      <div className="flex items-center justify-end gap-2">
        <Badge variant="outline" className="text-indigo-700 border-indigo-200 bg-indigo-50 gap-1"><Banknote className="size-3" /> 지급 {inv.paidDate}</Badge>
        <Button size="sm" variant="ghost" className="h-7 text-xs text-muted-foreground" onClick={() => { setD(inv.paidDate || todayKST()); setEditing(true) }}>수정</Button>
      </div>
    )
  }
  return (
    <Button size="sm" variant="outline" className="h-8 gap-1 text-indigo-700 border-indigo-200 hover:bg-indigo-50"
      disabled={disabled} onClick={() => { setD(todayKST()); setEditing(true) }}>
      <Banknote className="size-4" /> 지급완료 처리
    </Button>
  )
}

// ─── Payout detail card ──────────────────────────────────────────────────────

function PayoutCard({ title, color, persons, icon, t, onIssue, onLinkLine }: {
  title: string
  color: 'purple' | 'blue' | 'amber'
  persons: PersonAmount[]
  icon?: React.ReactNode
  t: (key: string, params?: Record<string, string | number>) => string
  /** 있으면 사람별 '인보이스 발행' 버튼 표시 (외부 파트너 대리발행) */
  onIssue?: (p: PersonAmount) => void
  /** 있으면 라인 드릴다운에 '지급완료 정산(지급원장 연결)' 버튼 표시 */
  onLinkLine?: (personName: string, sourceKey: string, amount: number) => void
}) {
  const colorMap = {
    purple: { bg: 'bg-purple-50', text: 'text-purple-700' },
    blue: { bg: 'bg-blue-50', text: 'text-blue-700' },
    amber: { bg: 'bg-amber-50', text: 'text-amber-700' },
  }
  const c = colorMap[color]
  const [openLine, setOpenLine] = useState<string | null>(null)

  return (
    <Card>
      <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2">{icon}{title}</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {persons.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-6">{t('financeDash.noPending')}</p>
        ) : persons.map((p) => (
          <div key={p.name} className={`${c.bg} rounded-lg p-3`}>
            <div className="flex items-center justify-between mb-2 gap-2">
              <span className={`text-sm font-semibold ${c.text}`}>{p.name}</span>
              <div className="flex items-center gap-2">
                <span className={`text-sm font-bold ${c.text}`}>{formatCurrency(p.amount)}</span>
                {onIssue && (
                  <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" onClick={() => onIssue(p)}>
                    <FileText className="size-3.5" />인보이스 발행
                  </Button>
                )}
              </div>
            </div>
            <div className="space-y-1">
              {p.details.map((d, i) => {
                const lineKey = `${p.name}#${i}`
                const traceable = !!(d.contractId || d.contractorName || d.installmentLabel)
                const isOpen = openLine === lineKey
                return (
                  <div key={i}>
                    <button
                      type="button"
                      onClick={() => traceable && setOpenLine(isOpen ? null : lineKey)}
                      className={`flex w-full items-center justify-between text-xs text-muted-foreground text-left ${traceable ? 'cursor-pointer hover:text-foreground' : 'cursor-default'}`}
                      title={traceable ? '클릭하면 출처 계약이 열립니다' : undefined}
                    >
                      <span className="truncate mr-2">{traceable && <span className="mr-1">{isOpen ? '▾' : '▸'}</span>}{d.label}</span>
                      <span className="shrink-0 tabular-nums">{formatCurrency(d.amount)}</span>
                    </button>
                    {isOpen && traceable && (
                      <div className="mt-1 mb-1.5 ml-3 rounded-md border bg-white/70 p-2 text-[11px] text-gray-600 space-y-0.5">
                        {d.contractorName && <div><span className="text-muted-foreground">계약자</span> · <b>{d.contractorName}</b></div>}
                        {d.studentName && d.studentName !== d.contractorName && <div><span className="text-muted-foreground">학생</span> · {d.studentName}</div>}
                        {d.installmentLabel && <div><span className="text-muted-foreground">회차</span> · <b>{d.installmentLabel}</b></div>}
                        {d.incentiveType && <div><span className="text-muted-foreground">유형</span> · {d.incentiveType}</div>}
                        {d.contractId && <div className="break-all"><span className="text-muted-foreground">계약 ID</span> · <span className="font-mono">{d.contractId}</span></div>}
                        <div className="pt-0.5 text-muted-foreground">계약관리 → 계약자 <b>{d.contractorName || d.studentName || ''}</b> 검색해 확인하세요.</div>
                        {onLinkLine && d.sourceKey && (
                          <button
                            type="button"
                            onClick={() => onLinkLine(p.name, d.sourceKey!, d.amount)}
                            className="mt-1 inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100"
                          >
                            <CheckCircle2 className="size-3" />지급완료 정산 (지급원장 연결)
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

// 지출결의 요약 카드 (재무대시보드) — 선택 월 기준
function ExpenseSummaryCard({ month }: { month: string }) {
  const { data: requests = [] } = useExpenseRequests()
  const inMonth = (ym?: string) => month === 'all' || (ym || '').slice(0, 7) === month
  const paid = requests.filter(r => r.status === 'paid' && inMonth(r.paidAt))
  const pending = requests.filter(r => r.status === 'pending' && inMonth(r.createdAt))
  const approved = requests.filter(r => r.status === 'approved' && inMonth(r.createdAt))
  const paidTotal = paid.reduce((s, r) => s + r.amount, 0)
  const pendingTotal = pending.reduce((s, r) => s + r.amount, 0)
  const approvedTotal = approved.reduce((s, r) => s + r.amount, 0)
  const byCat = new Map<string, number>()
  for (const r of paid) byCat.set(r.category || '기타', (byCat.get(r.category || '기타') || 0) + r.amount)
  const cats = [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6)

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2"><Receipt className="size-4 text-primary" /> 지출결의 <span className="text-xs font-normal text-muted-foreground">{month === 'all' ? '전체' : month}</span></CardTitle>
          <Link to="/common/expense-requests" className="text-xs text-primary">전체 보기</Link>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-lg bg-muted/50 p-3"><div className="text-xs text-muted-foreground flex items-center gap-1"><Clock className="size-3.5 text-amber-500" />승인 대기</div><div className="text-lg font-bold text-amber-600 mt-0.5">{formatCurrency(pendingTotal)}</div><div className="text-[11px] text-muted-foreground">{pending.length}건</div></div>
          <div className="rounded-lg bg-muted/50 p-3"><div className="text-xs text-muted-foreground flex items-center gap-1"><CheckCircle2 className="size-3.5 text-blue-500" />승인(지급예정)</div><div className="text-lg font-bold text-blue-600 mt-0.5">{formatCurrency(approvedTotal)}</div><div className="text-[11px] text-muted-foreground">{approved.length}건</div></div>
          <div className="rounded-lg bg-muted/50 p-3"><div className="text-xs text-muted-foreground flex items-center gap-1"><Banknote className="size-3.5 text-emerald-500" />지급 완료</div><div className="text-lg font-bold text-emerald-600 mt-0.5">{formatCurrency(paidTotal)}</div><div className="text-[11px] text-muted-foreground">{paid.length}건</div></div>
        </div>
        {cats.length > 0 && (
          <div className="space-y-1">
            <div className="text-xs text-muted-foreground">지급 완료 · 분류별</div>
            {cats.map(([c, amt]) => (
              <div key={c} className="flex items-center justify-between text-sm">
                <span>{c}</span>
                <span className="font-mono tabular-nums">{formatCurrency(amt)}</span>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

// 상여금 지급 카드 (재무대시보드) — 재무권한자가 직원·금액 입력, account가 급여 반영 후 지급완료
function BonusPayoutCard({ month }: { month: string }) {
  const { user } = useAuth()
  const { data: profiles = [] } = useProfiles()
  const { data: bonuses = [] } = useEmployeeBonuses()
  const createBonus = useCreateBonus()
  const setPaid = useSetBonusPaid()
  const delBonus = useDeleteBonus()

  const staff = useMemo(
    () => [...profiles].filter(p => !p.isExternal).sort((a, b) => Number(a.resigned) - Number(b.resigned) || a.name.localeCompare(b.name, 'ko')),
    [profiles],
  )
  const nameOf = (id?: string) => profiles.find(p => p.id === id)?.name || '—'
  const rows = bonuses.filter(b => (b.month || '') === month)
  const total = rows.reduce((s, b) => s + b.amount, 0)
  const unpaidTotal = rows.filter(b => !b.paid).reduce((s, b) => s + b.amount, 0)

  const [profileId, setProfileId] = useState('')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const add = () => {
    const amt = Number(amount.replace(/,/g, '')) || 0
    if (!profileId || amt <= 0) return
    createBonus.mutate(
      { profileId, amount: amt, month, reason: reason.trim() || undefined, createdBy: user?.id },
      { onSuccess: () => { setProfileId(''); setAmount(''); setReason('') } },
    )
  }

  const exportExcel = () => {
    const data = [
      ['직원', '금액', '사유', '지급월', '지급여부', '지급일', '등록자'],
      ...rows.map(b => [nameOf(b.profileId), b.amount, b.reason || '', b.month || '', b.paid ? '지급완료' : '미지급', b.paidAt || '', nameOf(b.createdBy)]),
      [],
      ['합계', total, '', '', '', '', ''],
    ]
    const ws = XLSX.utils.aoa_to_sheet(data)
    ws['!cols'] = [14, 14, 30, 10, 10, 12, 12].map(w => ({ wch: w }))
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, '상여금')
    const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
    saveAs(new Blob([buf], { type: 'application/octet-stream' }), `상여금-${month}.xlsx`)
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Gift className="size-4 text-primary" /> 상여금 지급 <span className="text-xs font-normal text-muted-foreground">{month} · 미지급 {formatCurrency(unpaidTotal)} / 합계 {formatCurrency(total)}</span>
          </CardTitle>
          <Button size="sm" variant="outline" className="gap-1.5 shrink-0" onClick={exportExcel} disabled={rows.length === 0}><Download className="size-3.5" />엑셀</Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {/* 입력 */}
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px_1fr_auto] gap-2 items-end">
          <div>
            <label className="text-xs text-muted-foreground">직원</label>
            <Select value={profileId} onValueChange={v => setProfileId(v ?? '')}>
              <SelectTrigger className="h-9"><span>{profileId ? nameOf(profileId) : '선택'}</span></SelectTrigger>
              <SelectContent>
                {staff.map(p => <SelectItem key={p.id} value={p.id}>{p.name}{p.resigned ? ' (퇴사)' : ''}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-xs text-muted-foreground">금액 (원)</label>
            <Input value={amount} onChange={e => setAmount(e.target.value)} inputMode="numeric" placeholder="0" className="h-9" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground">사유 (선택)</label>
            <Input value={reason} onChange={e => setReason(e.target.value)} placeholder="예: 프로젝트 성과 상여" className="h-9" />
          </div>
          <Button className="h-9" onClick={add} disabled={!profileId || !amount || createBonus.isPending}><Plus className="size-4 mr-1" />추가</Button>
        </div>

        {/* 목록 */}
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground py-2">이 달 상여금 내역이 없습니다.</p>
        ) : (
          <div className="space-y-1.5">
            {rows.map(b => (
              <div key={b.id} className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${b.paid ? 'bg-emerald-50/40 border-emerald-100' : ''}`}>
                <span className="font-medium text-sm w-24 shrink-0 truncate">{nameOf(b.profileId)}</span>
                <span className="font-mono font-semibold tabular-nums w-28 text-right">{formatCurrency(b.amount)}</span>
                <span className="text-xs text-muted-foreground flex-1 truncate">{b.reason || ''} <span className="opacity-70">· 등록 {nameOf(b.createdBy)}</span></span>
                <Badge variant="outline" className={`text-[10px] shrink-0 ${b.paid ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>{b.paid ? `지급완료${b.paidAt ? ` ${b.paidAt}` : ''}` : '미지급'}</Badge>
                <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setPaid.mutate({ id: b.id, paid: !b.paid })}>{b.paid ? '완료취소' : '지급완료'}</Button>
                <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-red-600" onClick={() => { if (confirm('이 상여금 내역을 삭제할까요?')) delBonus.mutate(b.id) }}><Trash2 className="size-3.5" /></Button>
              </div>
            ))}
          </div>
        )}
        <p className="text-[11px] text-muted-foreground">재무 담당자가 급여에 상여금을 합산 지급한 뒤 "지급완료"로 표시하세요. (재무·관리자만 열람·편집)</p>
      </CardContent>
    </Card>
  )
}
