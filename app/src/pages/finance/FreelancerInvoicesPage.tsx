import { useState, useMemo, useCallback, useEffect, useRef } from 'react'
import { useLocation, Link } from 'react-router-dom'
import { useT } from '@/i18n/LanguageContext'
import { useCanEdit } from '@/hooks/usePermissions'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  FileText, Plus, Trash2, Download, CheckCircle2, XCircle, Pencil,
  Eye, Loader2,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useServiceStudents } from '@/hooks/useServiceStudents'
import { isNoShowStatus } from '@/lib/meetingProgress'
import { consultantAtDate } from '@/lib/consultantAtDate'
import { CARRY_OVER_MONTHS, monthsUpTo, carryState, lineKey } from '@/lib/carryOver'
import { sessionFeeLines, type SessionLike } from '@/lib/sessionFee'
import { useConsultantAnnualFees, annualFeeOf } from '@/hooks/useConsultantAnnualFees'
import { invoiceDateError, isValidDateInput, isValidMonthInput } from '@/lib/invoiceForm'
import { todayKST } from '@/lib/date'
import { isOnPause } from '@/lib/studentPause'
import { useMentors, useAllMentorAssignments, useAllMentorSessions, majorTierAmount, majorTierLabel, COACHING_MONTHLY } from '@/hooks/useMentors'
import { useAllServiceMeetings } from '@/hooks/useServiceDashboard'
import { useAllEditorMeetings } from '@/hooks/useEditorMeetings'
import { useConsultantName, canonicalConsultantName, consultantNameKey } from '@/lib/consultants'
import { useIncentivesByInstallment, rateLabel } from '@/hooks/useIncentives'
import { useServiceIncentiveLines } from '@/hooks/useServiceIncentives'
import { useAllClawbacks } from '@/hooks/useClawbacks'
import { useAllEssayPlans, essayLineForMonth } from '@/hooks/useEssayPlans'
import { isApplicationOnly } from '@/lib/serviceType'
import { usePartnerPaymentPlans, plansFor, planCoversMonth } from '@/hooks/usePartnerPaymentPlans'
import { planLineForMonth } from '@/lib/paymentPlan'
import { useIncentiveStatus, useSetIncentiveReceived, useSetIncentiveWaived, type IncentiveStatus } from '@/hooks/useIncentiveStatus'
import { usePartnerInvoiceTypes, invoiceTypeOf, accountRegionOf, payeeOf } from '@/hooks/usePartnerInvoiceTypes'
import { useProfiles, canAccessAccount, canManageInvoiceSettings } from '@/hooks/useProfiles'
import {
  useFreelancerInvoices,
  useMyInvoices,
  useInvoiceItems,
  useCreateInvoice,
  useUpdateInvoice,
  useUpdateInvoiceStatus,
  useDeleteInvoice,
  usePaidCoveredIncentiveKeys,
  useInvoiceCoverage,
  slotCoversLine,
  slotPendingCoversLine,
  invoicePersonKey,
  invoiceDisplayName,
  type FreelancerInvoice,
  type InvoiceCurrency,
  type InvoiceItem,
  type OverseasBank,
} from '@/hooks/useFreelancerInvoices'

const STATUS_COLORS: Record<string, string> = {
  draft: 'bg-gray-100 text-gray-700',
  submitted: 'bg-blue-100 text-blue-700',
  approved: 'bg-green-100 text-green-700',
  rejected: 'bg-red-100 text-red-700',
}

const STATUS_LABELS: Record<string, string> = {
  draft: 'fInvoice.statusDraft',
  submitted: 'fInvoice.statusSubmitted',
  approved: 'fInvoice.statusApproved',
  rejected: 'fInvoice.statusRejected',
}

/** 금액 표기. 통화를 안 주면 원 — 기존 화면은 그대로 두고, 통화를 아는 자리만 넘긴다. */
function money(n: number, cur: InvoiceCurrency = 'KRW') {
  return new Intl.NumberFormat(cur === 'USD' ? 'en-US' : 'ko-KR', { style: 'currency', currency: cur }).format(n)
}
function formatKRW(n: number) {
  return money(n)
}

function getCurrentMonth() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function getMonthOptions() {
  const months: string[] = []
  const now = new Date()
  for (let i = 5; i >= -1; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  }
  return months
}

// ─── Parsed invoice shape (used to pre-fill the form) ──────────────────────

interface ParsedInvoice {
  invoiceDate: string
  invoiceMonth?: string   // 정산월 — 발행 시 화면에서 고른 정산월(issueMonth)을 그대로 사용
  name?: string   // 수령인(신청인) 성명 — 대리작성 시 표시용
  residentNumber: string
  phone: string
  email: string
  bankAccount: string
  note?: string
  accountRegion?: string   // 'domestic' | 'overseas' — 파트너 설정에서 기본값
  currency?: InvoiceCurrency  // 'KRW'(기본) | 'USD' — 연 관리비 통화에서 기본값
  items: ItemRow[]
}

// ─── Item Row for Invoice Form ────────────────────────────────────────────

interface ItemRow {
  itemName: string
  quantity: number
  unitPrice: number
  remark: string
  /**
   * 이 줄이 정산하는 미지급 라인 키(`kind:id:발생월`).
   *
   * 자동청구로 채워진 줄에만 붙는다. 저장할 때 **살아남은 줄의 키만** 인보이스에
   * covered 로 적는다 — 종전에는 다이얼로그를 열 때의 줄 목록을 통째로 적어서,
   * 발행자가 안에서 지운 줄까지 '정산됨' 으로 기록됐다. 그 인보이스가 지급완료되면
   * 그 줄은 청구도 지급도 안 된 채 목록에서 영영 사라졌다(조성현 원서·에세이
   * 10·11월분 400만원).
   */
  incentiveKey?: string
}

function emptyItem(): ItemRow {
  return { itemName: '', quantity: 1, unitPrice: 0, remark: '' }
}

// 입금계좌 문자열 ↔ 은행명/계좌번호/예금주 (저장은 " / "로 결합)
function splitBank(s: string): { bankName: string; accountNumber: string; accountHolder: string } {
  if (!s) return { bankName: '', accountNumber: '', accountHolder: '' }
  if (s.includes(' / ')) {
    const [bankName = '', accountNumber = '', accountHolder = ''] = s.split(' / ')
    return { bankName: bankName.trim(), accountNumber: accountNumber.trim(), accountHolder: accountHolder.trim() }
  }
  return { bankName: '', accountNumber: s.trim(), accountHolder: '' }
}
function joinBank(bankName: string, accountNumber: string, accountHolder: string): string {
  if (!bankName && !accountNumber && !accountHolder) return ''
  return `${bankName.trim()} / ${accountNumber.trim()} / ${accountHolder.trim()}`
}

// ─── Invoice Form Dialog ──────────────────────────────────────────────────

export function InvoiceFormDialog({
  open,
  onOpenChange,
  invoice,
  existingItems,
  userId,
  initialData,
  kind,
  allowAddItems,
  businessLabels,
  issuerSelectable,
  coveredIncentiveKeys,
  canEdit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  invoice?: FreelancerInvoice
  existingItems?: InvoiceItem[]
  userId: string
  initialData?: ParsedInvoice
  kind?: string
  allowAddItems?: boolean
  businessLabels?: boolean
  /** 폼 안에서 개인/사업자를 직접 고르게 한다 (게시판을 나누지 않고 한 곳에서 발행) */
  issuerSelectable?: boolean
  /** 이 발행이 정산하는 커미션 라인 키(대리발행 시 미지급 현황 연결용) */
  coveredIncentiveKeys?: string[]
  canEdit: boolean
}) {
  const t = useT()
  const createInvoice = useCreateInvoice()
  const updateInvoice = useUpdateInvoice()

  // 개인이냐 사업자냐는 발행하는 사람이 그때 고른다. 게시판을 둘로 나눠 두면
  // 같은 목록·같은 계산을 두 곳에서 관리하게 되고, 어느 쪽에서 냈는지 헷갈린다.
  // 저장은 기존과 같이 kind 로 구분한다 — 'freelancer' / 'freelancer_business'.
  const baseKind = (kind || 'freelancer').replace(/_business$/, '')
  const [issuerType, setIssuerType] = useState<'individual' | 'business'>(
    (invoice?.kind || kind || '').endsWith('_business') ? 'business' : 'individual',
  )
  const isBiz = issuerSelectable ? issuerType === 'business' : !!businessLabels
  const effectiveKind = issuerSelectable ? (isBiz ? `${baseKind}_business` : baseKind) : kind
  // 프리랜서 인보이스는 조건을 충족한 학생만 자동으로 담긴다. 여기서 항목을 손으로
  // 늘릴 수 있으면 그 기준이 무의미해진다. 더 청구할 것이 있으면 엑셀 양식으로 낸다.
  const canAddItems = !!allowAddItems

  const [invoiceDate, setInvoiceDate] = useState(initialData?.invoiceDate || invoice?.invoiceDate || new Date().toISOString().slice(0, 10))
  const [invoiceMonth, setInvoiceMonth] = useState(invoice?.invoiceMonth || initialData?.invoiceMonth || getCurrentMonth())
  const [clientName, setClientName] = useState(initialData?.name || invoice?.clientName || '')
  const [residentNumber, setResidentNumber] = useState(initialData?.residentNumber || invoice?.residentNumber || '')
  const [phone, setPhone] = useState(initialData?.phone || invoice?.phone || '')
  const [email, setEmail] = useState(initialData?.email || invoice?.clientEmail || invoice?.freelancerEmail || '')
  const initBank = splitBank(initialData?.bankAccount || invoice?.bankAccount || '')
  const [bankName, setBankName] = useState(initBank.bankName)
  const [accountNumber, setAccountNumber] = useState(initBank.accountNumber)
  const [accountHolder, setAccountHolder] = useState(initBank.accountHolder)
  const bankAccount = joinBank(bankName, accountNumber, accountHolder)
  // 국내/해외 계좌 (해외면 SWIFT·IBAN 등 상세 입력 → 해외 인보이스 양식으로 발행)
  const [accountRegion, setAccountRegion] = useState<'domestic' | 'overseas'>(
    (invoice?.accountRegion as 'domestic' | 'overseas') || (initialData?.accountRegion as 'domestic' | 'overseas') || 'domestic',
  )
  const [ovb, setOvb] = useState<OverseasBank>(invoice?.overseasBank || {})
  // 통화 — 인보이스 한 장은 한 통화다. 연 관리비를 달러로 정한 사람은 달러로 열린다.
  const [currency, setCurrency] = useState<InvoiceCurrency>(
    invoice?.currency || initialData?.currency || 'KRW',
  )
  const setOvbField = (k: keyof OverseasBank, v: string) => setOvb(p => ({ ...p, [k]: v }))
  const [note, setNote] = useState(initialData?.note || invoice?.note || '')
  const [items, setItems] = useState<ItemRow[]>(
    initialData?.items?.length
      ? initialData.items
      : existingItems?.length
        ? existingItems.map(it => ({ itemName: it.itemName, quantity: it.quantity, unitPrice: it.unitPrice, remark: it.remark || '' }))
        : [emptyItem()],
  )
  const [saving, setSaving] = useState(false)
  const [downloading, setDownloading] = useState(false)

  // 발행/업로드로 사전 채워진 데이터가 있으면 폼이 열릴 때 확실히 반영(이름 자동 채움 보장)
  useEffect(() => {
    if (!open || !initialData) return
    if (initialData.items?.length) setItems(initialData.items.map(it => ({ ...it })))
    if (initialData.invoiceDate) setInvoiceDate(initialData.invoiceDate)
    setClientName(initialData.name || '')
    setResidentNumber(initialData.residentNumber || '')
    setPhone(initialData.phone || '')
    if (initialData.email) setEmail(initialData.email)
    setAccountRegion((initialData.accountRegion as 'domestic' | 'overseas') || 'domestic'); setOvb({})
    setCurrency(initialData.currency || 'KRW')
    setNote(initialData.note || '')
    const b = splitBank(initialData.bankAccount || '')
    setBankName(b.bankName); setAccountNumber(b.accountNumber); setAccountHolder(b.accountHolder)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialData])

  const totalAmount = useMemo(() => items.reduce((s, it) => s + it.quantity * it.unitPrice, 0), [items])

  // 빈 날짜는 제출 버튼을 눌러야 알 수 있으면 늦다 — 칸 옆에 바로 표시한다.
  const dateInvalid = !isValidDateInput(invoiceDate)
  const monthInvalid = !isValidMonthInput(invoiceMonth)
  // 발행일은 긴 폼 맨 위에 있어, 아래쪽에서 제출을 누르면 화면 밖이다. 그 칸으로 데려간다.
  const dateFieldRef = useRef<HTMLDivElement>(null)

  const handleDownload = async () => {
    if (!invoice) return
    setDownloading(true)
    try {
      await downloadInvoiceExcel(
        { ...invoice, invoiceDate, clientName, residentNumber, phone, bankAccount, totalAmount },
        items.filter(it => it.itemName.trim() || it.unitPrice).map(it => ({
          itemName: it.itemName, quantity: it.quantity, unitPrice: it.unitPrice,
          supplyAmount: it.quantity * it.unitPrice, remark: it.remark,
        })),
      )
    } catch (e) {
      alert(e instanceof Error ? e.message : '다운로드에 실패했습니다.')
    } finally {
      setDownloading(false)
    }
  }

  const updateItem = useCallback((idx: number, field: keyof ItemRow, value: string | number) => {
    setItems(prev => prev.map((it, i) => i === idx ? { ...it, [field]: value } : it))
  }, [])

  const handleSave = async () => {
    if (!canEdit) return
    // 발행일/정산월이 비면 Postgres 가 'invalid input syntax for type date: ""' 를 던진다.
    // 그 말로는 어느 칸인지 알 수 없으므로 보내기 전에 여기서 막는다.
    const dateErr = invoiceDateError(invoiceDate, invoiceMonth)
    if (dateErr) {
      dateFieldRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      alert(dateErr)
      return
    }
    const validItems = items.filter(it => it.itemName.trim())
    if (validItems.length === 0) {
      alert('항목이 하나도 없습니다. 이름이 비어 있는 줄은 저장되지 않습니다.')
      return
    }
    // 이름 없는 줄을 조용히 버리면, 넣은 줄이 빠진 채로 제출된 것을 알 수 없다.
    const dropped = items.length - validItems.length
    if (dropped > 0 && !confirm(`이름이 비어 있는 ${dropped}줄은 저장되지 않습니다. 그대로 제출할까요?`)) return

    // 이 인보이스가 실제로 정산하는 줄 = 저장되는 항목에 붙어 있는 키만.
    // 열 때 받은 목록(coveredIncentiveKeys)을 그대로 쓰면, 안에서 지운 줄까지
    // 정산된 것으로 적혀 다음 달에 다시 올라오지 않는다.
    const savedKeys = validItems.map(it => it.incentiveKey).filter((k): k is string => !!k)
    const openedKeys = coveredIncentiveKeys || []
    const removedKeys = openedKeys.filter(k => !savedKeys.includes(k))
    if (removedKeys.length > 0 && !invoice) {
      const ok = confirm(
        `자동으로 채워진 줄 중 ${removedKeys.length}줄이 이 인보이스에 없습니다.\n\n` +
        '그 줄들은 "미지급" 으로 그대로 남아 다음 달 목록에 다시 올라옵니다.\n' +
        '이번에 정산하려던 줄이면 제출을 취소하고 항목을 다시 넣어 주세요.\n\n' +
        '그대로 제출할까요?',
      )
      if (!ok) return
    }

    setSaving(true)
    try {
      if (invoice) {
        await updateInvoice.mutateAsync({
          id: invoice.id,
          invoiceDate,
          clientName,
          residentNumber,
          phone,
          clientEmail: email,
          bankAccount,
          note,
          accountRegion,
          currency,
          overseasBank: accountRegion === 'overseas' ? ovb : undefined,
          items: validItems,
        })
      } else {
        await createInvoice.mutateAsync({
          freelancerId: userId,
          invoiceDate,
          invoiceMonth,
          kind: effectiveKind,
          clientName,
          residentNumber,
          phone,
          clientEmail: email,
          bankAccount,
          note,
          coveredIncentiveKeys: savedKeys,
          accountRegion,
          currency,
          overseasBank: accountRegion === 'overseas' ? ovb : undefined,
          items: validItems,
        })
      }
      onOpenChange(false)
    } catch (e) {
      const msg = (e as { message?: string })?.message || String(e)
      const hint = /kind/i.test(msg)
        ? '\n\n(kind 컬럼 오류라면 freelancer_invoices 마이그레이션을 실행해 주세요.)'
        : ''
      alert(`제출에 실패했습니다.\n${msg}${hint}`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl w-[calc(100vw-1.5rem)] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="size-5" />
            {invoice ? t('fInvoice.edit') : t('fInvoice.create')}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Date & Month */}
          <div className="grid grid-cols-2 gap-3" ref={dateFieldRef}>
            <div className="space-y-1.5">
              <Label className="text-xs">{t('fInvoice.date')}</Label>
              <Input
                type="date"
                value={invoiceDate}
                onChange={e => setInvoiceDate(e.target.value)}
                className={`h-9 ${dateInvalid ? 'border-destructive' : ''}`}
              />
              {dateInvalid && <p className="text-xs text-destructive">발행일을 입력해 주세요.</p>}
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">{t('fInvoice.month')}</Label>
              <Input
                type="month"
                value={invoiceMonth}
                onChange={e => setInvoiceMonth(e.target.value)}
                className={`h-9 ${monthInvalid ? 'border-destructive' : ''}`}
                disabled={!!invoice}
              />
              {monthInvalid && <p className="text-xs text-destructive">정산월을 선택해 주세요.</p>}
            </div>
          </div>

          {/* 발행 형태(개인/사업자) + 계좌 종류(국내/해외) — 한 줄로 나란히, 눈에 잘 띄게 */}
          {(issuerSelectable || kind !== 'sales_incentive') && (
            <div className="flex flex-wrap gap-3">
              {issuerSelectable && (
                <div className="flex-1 min-w-[180px] space-y-1.5 rounded-md border bg-muted/30 p-3">
                  <Label className="text-xs">발행 형태</Label>
                  <Select value={issuerType} onValueChange={v => v && setIssuerType(v as 'individual' | 'business')}>
                    <SelectTrigger className="h-9 w-full">
                      <span>{isBiz ? '사업자 — 사업자등록번호로 발행' : '개인 — 주민등록번호로 발행'}</span>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="individual">개인 — 주민등록번호로 발행</SelectItem>
                      <SelectItem value="business">사업자 — 사업자등록번호로 발행</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="min-w-[150px] space-y-1.5 rounded-md border bg-muted/30 p-3">
                <Label className="text-xs">통화</Label>
                <div className="flex gap-1 rounded-md border bg-background p-0.5">
                  {(['KRW', 'USD'] as const).map(c => (
                    <button key={c} type="button" onClick={() => setCurrency(c)}
                      className={`flex-1 rounded px-3 py-1.5 text-xs font-medium transition-colors ${currency === c ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}>
                      {c === 'USD' ? '$ 달러' : '₩ 원'}
                    </button>
                  ))}
                </div>
              </div>
              {kind !== 'sales_incentive' && (
                <div className="flex-1 min-w-[180px] space-y-1.5 rounded-md border bg-muted/30 p-3">
                  <Label className="text-xs">계좌 종류</Label>
                  <div className="flex gap-1 rounded-md border bg-background p-0.5">
                    {(['domestic', 'overseas'] as const).map(rg => (
                      <button key={rg} type="button" onClick={() => setAccountRegion(rg)}
                        className={`flex-1 rounded px-3 py-1.5 text-xs font-medium transition-colors ${accountRegion === rg ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}>
                        {rg === 'overseas' ? '해외계좌' : '국내계좌'}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 수령인(신청인) 성명 — 대리작성 시 로그인 계정이 아닌 이 이름으로 표시 */}
          <div className="space-y-1.5">
            <Label className="text-xs">성명 (수령인) <span className="text-[10px] text-muted-foreground">· 미입력 시 로그인 계정 이름으로 표시</span></Label>
            <Input value={clientName} onChange={e => setClientName(e.target.value)} placeholder="예: 홍길동" className="h-9" />
          </div>

          {/* Personal Info */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">{isBiz ? '사업자등록번호' : t('fInvoice.residentNumber')}</Label>
              <Input value={residentNumber} onChange={e => setResidentNumber(e.target.value)} placeholder={isBiz ? '000-00-00000' : '000000-0000000'} className="h-9" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">{t('fInvoice.phone')}</Label>
              <Input value={phone} onChange={e => setPhone(e.target.value)} placeholder="010-0000-0000" className="h-9" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">이메일 <span className="text-[10px] text-muted-foreground">· 견적서 엑셀에 표기됩니다</span></Label>
            <Input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="예: partner@example.com" className="h-9" />
          </div>

          {accountRegion === 'overseas' ? (
            <div className="space-y-1.5">
              <Label className="text-xs">해외 송금 정보 (Wire Transfer Details)</Label>
              <div className="grid grid-cols-2 gap-2">
                <Input value={ovb.country || ''} onChange={e => setOvbField('country', e.target.value)} placeholder="Country of Bank Account" className="h-9" />
                <Input value={ovb.bankName || ''} onChange={e => setOvbField('bankName', e.target.value)} placeholder="Bank Name" className="h-9" />
                <Input value={ovb.bankAddress || ''} onChange={e => setOvbField('bankAddress', e.target.value)} placeholder="Bank address" className="h-9 col-span-2" />
                <Input value={ovb.swift || ''} onChange={e => setOvbField('swift', e.target.value)} placeholder="SWIFT Code" className="h-9" />
                <Input value={ovb.routing || ''} onChange={e => setOvbField('routing', e.target.value)} placeholder="Routing Number" className="h-9" />
                <Input value={ovb.iban || ''} onChange={e => setOvbField('iban', e.target.value)} placeholder="IBAN Number" className="h-9" />
                <Input value={ovb.accountNumber || ''} onChange={e => setOvbField('accountNumber', e.target.value)} placeholder="Account Number" className="h-9" />
                <Input value={ovb.accountName || ''} onChange={e => setOvbField('accountName', e.target.value)} placeholder="Account Name (예금주)" className="h-9" />
                <Input value={ovb.accountType || ''} onChange={e => setOvbField('accountType', e.target.value)} placeholder="Account type (checking/saving)" className="h-9" />
                <Input value={ovb.beneficiaryEmail || ''} onChange={e => setOvbField('beneficiaryEmail', e.target.value)} placeholder="Beneficiary Email" className="h-9 col-span-2" />
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label className="text-xs">{t('fInvoice.bankAccount')}</Label>
              <div className="grid grid-cols-3 gap-2">
                <Input value={bankName} onChange={e => setBankName(e.target.value)} placeholder="은행명 (예: 국민)" className="h-9" />
                <Input value={accountNumber} onChange={e => setAccountNumber(e.target.value)} placeholder="계좌번호" className="h-9" />
                <Input value={accountHolder} onChange={e => setAccountHolder(e.target.value)} placeholder="예금주" className="h-9" />
              </div>
            </div>
          )}

          {/* Items Table (fixed to authorized students — no manual add) */}
          <div className="space-y-2">
            <Label className="text-xs font-semibold">{t('fInvoice.items')}</Label>

            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow className="text-xs">
                    <TableHead className="w-8">No</TableHead>
                    <TableHead className="min-w-[180px]">{t('fInvoice.itemName')}</TableHead>
                    <TableHead className="w-20">{t('fInvoice.quantity')}</TableHead>
                    <TableHead className="w-28">{t('fInvoice.unitPrice')}</TableHead>
                    <TableHead className="w-28">{t('fInvoice.supplyAmount')}</TableHead>
                    <TableHead className="w-24">{t('fInvoice.remark')}</TableHead>
                    <TableHead className="w-10"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item, idx) => (
                    <TableRow key={idx}>
                      <TableCell className="text-xs text-center">{idx + 1}</TableCell>
                      <TableCell>
                        <Input
                          value={item.itemName}
                          onChange={e => updateItem(idx, 'itemName', e.target.value)}
                          placeholder={t('fInvoice.itemPlaceholder')}
                          className="h-8 text-sm"
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          min={1}
                          value={item.quantity}
                          onChange={e => updateItem(idx, 'quantity', Number(e.target.value))}
                          className="h-8 text-sm"
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          min={0}
                          value={item.unitPrice}
                          onChange={e => updateItem(idx, 'unitPrice', Number(e.target.value))}
                          className="h-8 text-sm"
                        />
                      </TableCell>
                      <TableCell className="text-sm text-right font-medium">
                        {money(item.quantity * item.unitPrice, currency)}
                      </TableCell>
                      <TableCell>
                        <Input
                          value={item.remark}
                          onChange={e => updateItem(idx, 'remark', e.target.value)}
                          className="h-8 text-sm"
                        />
                      </TableCell>
                      <TableCell>
                        {canEdit && items.length > 1 && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 w-7 p-0 text-red-400 hover:text-red-600"
                            onClick={() => setItems(prev => prev.filter((_, i) => i !== idx))}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="bg-gray-50 font-semibold">
                    <TableCell colSpan={4} className="text-right text-sm">{t('fInvoice.totalAmount')}</TableCell>
                    <TableCell className="text-right text-sm">{money(totalAmount, currency)}</TableCell>
                    <TableCell colSpan={2} />
                  </TableRow>
                </TableBody>
              </Table>
            </div>
            {canEdit && canAddItems && (
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setItems(prev => [...prev, emptyItem()])}>
                <Plus className="size-3.5" />항목 추가
              </Button>
            )}
            {canEdit && !canAddItems && (
              <p className="text-[12px] text-muted-foreground">
                항목은 이 달 조건을 충족한 학생만 자동으로 담깁니다. 여기서 늘릴 수 없습니다.
                <br />
                기본급·할인처럼 따로 청구할 것이 있으면 <b>엑셀 양식</b>을 내려받아 작성한 뒤 업로드해 주세요.
              </p>
            )}
          </div>

          {/* Note */}
          <div className="space-y-1.5">
            <Label className="text-xs">{t('fInvoice.note')}</Label>
            <Textarea value={note} onChange={e => setNote(e.target.value)} rows={2} className="text-sm" />
          </div>
        </div>

        <DialogFooter>
          {invoice && (
            <Button variant="outline" className="gap-1.5 mr-auto" disabled={downloading} onClick={handleDownload}>
              {downloading ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
              엑셀 다운로드
            </Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          {canEdit && (
            <Button onClick={handleSave} disabled={saving || !items.some(it => it.itemName.trim())} className="gap-1.5">
              {saving && <Loader2 className="size-3.5 animate-spin" />}
              {t('fInvoice.submit')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ─── Invoice Detail Dialog ────────────────────────────────────────────────

/**
 * 견적서 양식의 값칸 위치. 개인·사업자 양식의 짜임새가 달라 한 곳에 모아 둔다.
 * 양식을 새로 받으면 여기만 고치면 된다.
 *  · 개인  : 성명/주민등록번호가 6행, 품목표 13행부터, 합계 23행
 *  · 사업자: 사업자명/사업자등록번호가 5행(5~6행 병합), 품목표 15행부터, 합계 26행
 */
interface QuoteLayout {
  /** 값칸 주소 */
  date: string; name: string; idNo: string; phone: string; email: string; bank: string; account: string
  /** 품목표 첫 줄 */
  dataStart: number
  /** 합계 줄을 못 찾았을 때 쓸 기본 행 */
  sumFallback: number
}

const QUOTE_LAYOUT: Record<'individual' | 'business', QuoteLayout> = {
  individual: { date: 'B5', name: 'E6', idNo: 'G6', phone: 'E7', email: 'E8', bank: 'E9', account: 'G9', dataStart: 13, sumFallback: 23 },
  business:   { date: 'B5', name: 'E5', idNo: 'G5', phone: 'E7', email: 'E8', bank: 'E9', account: 'G9', dataStart: 15, sumFallback: 26 },
}

/** 견적서 양식 한 장을 채운다(머리말 + 품목표 + 합계). 양식 파일만 다르고 절차는 같다. */
/**
 * 엑셀 금액 칸 서식.
 *
 * 양식의 금액 칸에는 통화 표시가 없어 숫자만 찍힌다. 원화 양식에서는 그게
 * 자연스럽지만 달러 인보이스에서는 '98' 이 98원처럼 읽힌다. 그래서 달러일 때만
 * $ 를 붙이고 센트까지 적는다. 원화는 양식 그대로 둔다(건드리면 지금 모양이 바뀐다).
 */
function moneyNumFmt(cur?: InvoiceCurrency): string | null {
  return cur === 'USD' ? '"$"#,##0.00' : null
}

/** 금액 칸에 통화 서식을 입힌다. 원화면 아무것도 하지 않는다. */
function applyMoneyFmt(cell: import('exceljs').Cell, cur?: InvoiceCurrency) {
  const fmt = moneyNumFmt(cur)
  if (fmt) cell.numFmt = fmt
}

function fillQuoteSheet(
  ws: import('exceljs').Worksheet,
  layout: QuoteLayout,
  invoice: FreelancerInvoice,
  items: { itemName: string; quantity: number; unitPrice: number; supplyAmount: number; remark?: string | null }[],
  total: number,
  remarkOf: (it: { remark?: string | null }) => string | null = (it) => it.remark || null,
) {
  const set = (ref: string, v: unknown) => { try { ws.getCell(ref).value = (v ?? '') as never } catch { /* ignore */ } }
  const bank = splitBank(invoice.bankAccount || '')
  set(layout.date, invoice.invoiceDate)
  set(layout.name, invoice.clientName || invoice.freelancerName)
  set(layout.idNo, invoice.residentNumber)
  set(layout.phone, invoice.phone)
  set(layout.email, invoice.clientEmail || invoice.freelancerEmail)
  set(layout.bank, bank.bankName)
  set(layout.account, bank.accountNumber || invoice.bankAccount || '')

  // 합계 행은 A열의 '합' 글자로 찾는다 — 양식이 한두 줄 달라져도 품목이 합계를 덮지 않게.
  // 서식이 들어간 칸은 값이 문자열이 아니라 조각 배열(richText)로 들어와 String() 으로는
  // '[object Object]' 가 된다. 그대로 두면 '합'을 못 찾아 합계 줄을 품목이 덮어쓴다.
  const cellText = (v: unknown): string => {
    if (v == null) return ''
    if (typeof v === 'object') {
      const o = v as { richText?: { text: string }[]; text?: string; result?: unknown }
      if (o.richText) return o.richText.map(t => t.text).join('')
      if (o.text != null) return String(o.text)
      if (o.result != null) return String(o.result)
      return ''
    }
    return String(v)
  }
  let sumRow = layout.sumFallback
  for (let r = layout.dataStart; r <= layout.dataStart + 40; r++) {
    if (cellText(ws.getCell(r, 1).value).includes('합')) { sumRow = r; break }
  }
  let capacity = sumRow - layout.dataStart
  if (items.length > capacity) {
    const extra = items.length - capacity
    ws.spliceRows(sumRow, 0, ...Array.from({ length: extra }, () => [] as unknown[]))
    sumRow += extra; capacity += extra
  }
  for (let i = 0; i < capacity; i++) {
    const r = layout.dataStart + i
    if (i < items.length) {
      const it = items[i]
      ws.getCell(r, 1).value = i + 1
      ws.getCell(r, 2).value = it.itemName
      ws.getCell(r, 3).value = it.quantity
      ws.getCell(r, 4).value = it.unitPrice
      ws.getCell(r, 5).value = it.supplyAmount
      applyMoneyFmt(ws.getCell(r, 4), invoice.currency)
      applyMoneyFmt(ws.getCell(r, 5), invoice.currency)
      ws.getCell(r, 6).value = remarkOf(it)
    } else {
      ws.getCell(r, 1).value = null
      ws.getCell(r, 2).value = null
      ws.getCell(r, 3).value = null
    }
  }
  // 양식의 합계칸에 SUM 수식이 들어 있어도 실제 합계로 덮는다(줄을 늘리면 범위가 어긋나므로).
  ws.getCell(sumRow, 5).value = total
  applyMoneyFmt(ws.getCell(sumRow, 5), invoice.currency)
  return sumRow
}

/** Download a single invoice as the uploaded 견적서 template, filled in. */
export async function downloadInvoiceExcel(
  invoice: FreelancerInvoice,
  items: { itemName: string; quantity: number; unitPrice: number; supplyAmount: number; remark?: string | null }[],
) {
  const { default: ExcelJS } = await import('exceljs')
  const res = await fetch('/freelancer-invoice-template.xlsx')
  if (!res.ok) throw new Error('견적서 양식 파일을 불러올 수 없습니다.')
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await res.arrayBuffer())
  const ws = wb.worksheets[0]
  for (let i = wb.worksheets.length - 1; i >= 1; i--) wb.removeWorksheet(wb.worksheets[i].id)
  // 시트명을 해당 정산월로 (템플릿 기본은 특정 월로 고정돼 있음)
  const mn = monthNum(invoice.invoiceMonth)
  if (mn) { try { ws.name = `${mn}월` } catch { /* ignore */ } }

  const sumRow = fillQuoteSheet(ws, QUOTE_LAYOUT.individual, invoice, items, invoice.totalAmount)

  // 입금계좌 row (label contains 입금) — 양식에 그 줄이 있는 경우에만
  for (let r = sumRow; r <= sumRow + 4; r++) {
    const v = ws.getCell(r, 1).value
    if (v != null && String(v).includes('입금')) { ws.getCell(r, 1).value = `입금계좌 : ${invoice.bankAccount || ''}`; break }
  }

  const out = await wb.xlsx.writeBuffer()
  const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  // 파일명 = 직원(제출자) 이름
  a.download = `${invoiceDisplayName(invoice)}.xlsx`
  document.body.appendChild(a); a.click(); a.remove()
  URL.revokeObjectURL(url)
}

// 세일즈 인센티브 비고: "계약 · 계약자 · 회차 · 유형% · 회차키 KEY" → "계약자 · 회차"
function salesRemark(sd?: string | null): string {
  if (!sd) return ''
  const parts = String(sd).split(' · ')
  if (parts[0] === '계약' && parts.length >= 3) return `${parts[1]} · ${parts[2]}`
  return String(sd).replace(/\s*·\s*회차키\s+\S+/g, '')
}

/** 세일즈 인센티브 발행 — 정규직/개인/사업자 3종 폼. */
export async function downloadSalesIncentiveExcel(
  invoice: FreelancerInvoice,
  items: { itemName: string; quantity: number; unitPrice: number; supplyAmount: number; remark?: string | null }[],
  formType: 'regular' | 'individual' | 'business',
) {
  const { default: ExcelJS } = await import('exceljs')
  const total = items.reduce((s, it) => s + (it.supplyAmount || 0), 0)
  const name = invoice.clientName || invoice.freelancerName || ''
  const save = async (wb: import('exceljs').Workbook, fname: string) => {
    const out = await wb.xlsx.writeBuffer()
    const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url; a.download = fname
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url)
  }

  if (formType === 'regular') {
    // 정규직 — 세일즈 커미션 명세 (양식 파일 없이 생성)
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('세일즈 커미션')
    ws.columns = [{ width: 6 }, { width: 24 }, { width: 8 }, { width: 16 }, { width: 22 }]
    ws.mergeCells('A1:E1'); ws.getCell('A1').value = '세일즈 커미션'
    ws.getCell('A1').font = { bold: true, size: 16 }; ws.getCell('A1').alignment = { horizontal: 'center' }
    ws.getCell('A3').value = '성명'; ws.getCell('B3').value = name
    ws.getCell('D3').value = '정산월'; ws.getCell('E3').value = invoice.invoiceMonth || ''
    ws.getRow(5).values = ['No.', '이름', '수량', '금액', '비고']; ws.getRow(5).font = { bold: true }
    ws.getRow(5).eachCell((c: import('exceljs').Cell) => { c.alignment = { horizontal: 'center' }; c.border = { bottom: { style: 'thin' }, top: { style: 'thin' } } })
    items.forEach((it, i) => {
      const row = ws.getRow(6 + i)
      row.values = [i + 1, it.itemName, it.quantity, it.supplyAmount, salesRemark(it.remark)]
      row.getCell(4).numFmt = moneyNumFmt(invoice.currency) || '#,##0'; row.getCell(4).alignment = { horizontal: 'right' }
      row.getCell(3).alignment = { horizontal: 'center' }; row.getCell(1).alignment = { horizontal: 'center' }
    })
    const sr = 6 + items.length; const row = ws.getRow(sr)
    row.getCell(2).value = '합 계'; row.getCell(2).font = { bold: true }
    row.getCell(4).value = total; row.getCell(4).numFmt = moneyNumFmt(invoice.currency) || '#,##0'; row.getCell(4).font = { bold: true }; row.getCell(4).alignment = { horizontal: 'right' }
    row.eachCell((c: import('exceljs').Cell) => { c.border = { top: { style: 'double' } } })
    await save(wb, `${name}_세일즈커미션.xlsx`)
    return
  }

  // 개인/사업자 — 업로드된 양식 파일 채우기
  const tpl = formType === 'business' ? '/sales-incentive-business.xlsx' : '/sales-incentive-individual.xlsx'
  const res = await fetch(tpl)
  if (!res.ok) throw new Error('세일즈 인센티브 양식 파일을 불러올 수 없습니다.')
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await res.arrayBuffer())
  const ws = wb.worksheets[0]
  const set = (ref: string, v: unknown) => { try { ws.getCell(ref).value = (v ?? '') as never } catch { /* ignore */ } }
  const bank = splitBank(invoice.bankAccount || '')
  set('B5', invoice.invoiceDate)                     // 날짜
  set('E6', name)                                    // 성명 / 사업자명
  set('G6', invoice.residentNumber)                  // 주민번호 / 사업자번호
  set('E7', invoice.phone)
  set('E8', invoice.clientEmail || invoice.freelancerEmail)
  set('E9', bank.bankName)
  set('G9', bank.accountNumber || invoice.bankAccount || '')
  let sumRow = 30
  for (let r = 15; r <= 45; r++) { const va = ws.getCell(r, 1).value, vd = ws.getCell(r, 4).value; if ((va != null && String(va).includes('합')) || (vd != null && String(vd).includes('합'))) { sumRow = r; break } }
  const dataStart = 15; let capacity = sumRow - dataStart
  if (items.length > capacity) { const extra = items.length - capacity; ws.spliceRows(sumRow, 0, ...Array.from({ length: extra }, () => [] as unknown[])); sumRow += extra; capacity += extra }
  for (let i = 0; i < capacity; i++) {
    const r = dataStart + i
    if (i < items.length) {
      const it = items[i]
      ws.getCell(r, 1).value = i + 1; ws.getCell(r, 2).value = it.itemName; ws.getCell(r, 3).value = it.quantity
      ws.getCell(r, 4).value = it.unitPrice; ws.getCell(r, 5).value = it.supplyAmount; ws.getCell(r, 6).value = salesRemark(it.remark)
    } else { ws.getCell(r, 1).value = null; ws.getCell(r, 2).value = null; ws.getCell(r, 3).value = null }
  }
  ws.getCell(sumRow, 5).value = total
  await save(wb, `${name}_세일즈인센티브_${formType === 'business' ? '사업자' : '개인'}.xlsx`)
}

/** 프리랜서 인보이스 발행 — 개인/사업자 2종 폼 (새 양식). 비고는 원본 그대로. */
export async function downloadFreelancerFormExcel(
  invoice: FreelancerInvoice,
  items: { itemName: string; quantity: number; unitPrice: number; supplyAmount: number; remark?: string | null }[],
  formType: 'individual' | 'business',
) {
  const { default: ExcelJS } = await import('exceljs')
  const total = items.reduce((s, it) => s + (it.supplyAmount || 0), 0)
  const name = invoice.clientName || invoice.freelancerName || ''
  const tpl = formType === 'business' ? '/freelancer-form-business.xlsx' : '/freelancer-form-individual.xlsx'
  const res = await fetch(tpl)
  if (!res.ok) throw new Error('프리랜서 양식 파일을 불러올 수 없습니다.')
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await res.arrayBuffer())
  const ws = wb.worksheets[0]
  // 개인·사업자 양식은 값칸 위치가 다르다(사업자는 사업자명이 5행, 품목표가 15행부터).
  fillQuoteSheet(ws, QUOTE_LAYOUT[formType], invoice, items, total)
  const out = await wb.xlsx.writeBuffer()
  const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = `${name}_인보이스_${formType === 'business' ? '사업자' : '프리랜서개인'}.xlsx`
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url)
}

/** 사업자 파트너 인보이스 발행 — 파트너사인보이스양식(partner-business-invoice.xlsx) 채우기.
 *  값칸: B5 날짜 · E5 사업자명 · G5 사업자등록번호 · E7 전화 · E8 이메일 · E9 은행 · G9 계좌.
 *  항목표 15행부터(A No·B 이름·C 수량·D 단가·E 공급가액·F 비고), 합계는 A열 '합' 검색(E열 합계). */
export async function downloadPartnerBusinessExcel(
  invoice: FreelancerInvoice,
  items: { itemName: string; quantity: number; unitPrice: number; supplyAmount: number; remark?: string | null }[],
) {
  const { default: ExcelJS } = await import('exceljs')
  const total = items.reduce((s, it) => s + (it.supplyAmount || 0), 0)
  const name = invoice.clientName || invoice.freelancerName || ''
  const res = await fetch('/partner-business-invoice.xlsx')
  if (!res.ok) throw new Error('파트너사 인보이스 양식 파일을 불러올 수 없습니다.')
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await res.arrayBuffer())
  const ws = wb.worksheets[0]
  const set = (ref: string, v: unknown) => { try { ws.getCell(ref).value = (v ?? '') as never } catch { /* ignore */ } }
  const bank = splitBank(invoice.bankAccount || '')
  set('B5', invoice.invoiceDate)
  set('E5', name)                    // 사업자명
  set('G5', invoice.residentNumber)  // 사업자등록번호
  set('E7', invoice.phone)
  set('E8', invoice.clientEmail || invoice.freelancerEmail)
  set('E9', bank.bankName)
  set('G9', bank.accountNumber || invoice.bankAccount || '')
  const dataStart = 15
  let sumRow = 26
  for (let r = dataStart; r <= dataStart + 40; r++) { const va = ws.getCell(r, 1).value; if (va != null && String(va).includes('합')) { sumRow = r; break } }
  let capacity = sumRow - dataStart
  if (items.length > capacity) { const extra = items.length - capacity; ws.spliceRows(sumRow, 0, ...Array.from({ length: extra }, () => [] as unknown[])); sumRow += extra; capacity += extra }
  for (let i = 0; i < capacity; i++) {
    const r = dataStart + i
    if (i < items.length) {
      const it = items[i]
      ws.getCell(r, 1).value = i + 1; ws.getCell(r, 2).value = it.itemName; ws.getCell(r, 3).value = it.quantity
      ws.getCell(r, 4).value = it.unitPrice; ws.getCell(r, 5).value = it.supplyAmount; ws.getCell(r, 6).value = it.remark || null
    } else { ws.getCell(r, 1).value = null; ws.getCell(r, 2).value = null; ws.getCell(r, 3).value = null }
  }
  ws.getCell(sumRow, 5).value = total
  const out = await wb.xlsx.writeBuffer()
  const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = `${name}_파트너사인보이스.xlsx`
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url)
}

/** 해외계좌 프리랜서 인보이스 발행 — overseas-invoice.xlsx (INVOICE + Wire Transfer Details).
 *  DATE=B4 · 항목 11~20행(A설명·B단가·C수량·D금액) · 합계 D21 · 해외계좌 B24~B33. */
export async function downloadOverseasInvoiceExcel(
  invoice: FreelancerInvoice,
  items: { itemName: string; quantity: number; unitPrice: number; supplyAmount: number; remark?: string | null }[],
) {
  const { default: ExcelJS } = await import('exceljs')
  const total = items.reduce((s, it) => s + (it.supplyAmount || 0), 0)
  const name = invoice.clientName || invoice.freelancerName || ''
  const res = await fetch('/overseas-invoice.xlsx')
  if (!res.ok) throw new Error('해외 인보이스 양식 파일을 불러올 수 없습니다.')
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await res.arrayBuffer())
  const ws = wb.worksheets[0]
  const set = (ref: string, v: unknown) => { try { ws.getCell(ref).value = (v ?? '') as never } catch { /* ignore */ } }
  set('B4', invoice.invoiceDate)
  const dataStart = 11
  const capacity = 10  // 11~20행
  for (let i = 0; i < capacity; i++) {
    const r = dataStart + i
    if (i < items.length) {
      const it = items[i]
      ws.getCell(r, 1).value = it.itemName
      ws.getCell(r, 2).value = it.unitPrice
      ws.getCell(r, 3).value = it.quantity
      ws.getCell(r, 4).value = it.supplyAmount
      applyMoneyFmt(ws.getCell(r, 2), invoice.currency)
      applyMoneyFmt(ws.getCell(r, 4), invoice.currency)
    }
  }
  set('D21', total)
  applyMoneyFmt(ws.getCell('D21'), invoice.currency)
  const b = invoice.overseasBank || {}
  const rows = [b.country, b.bankName, b.bankAddress, b.swift, b.routing, b.iban, b.accountNumber, b.accountName, b.accountType, b.beneficiaryEmail]
  rows.forEach((v, i) => set(`B${24 + i}`, v))
  const out = await wb.xlsx.writeBuffer()
  const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = `${name}_INVOICE_overseas.xlsx`
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url)
}

// ─── Business invoice: template download + upload parsing (사업자) ──────────

function saveBlob(buf: ArrayBuffer, name: string) {
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url)
}

// 프리랜서(개인)용 양식 — 품목표: C=날짜, D=영상명, E=단가, G=비고 (헤더 11행)
async function downloadFreelancerTemplate() {
  const res = await fetch('/freelancer-individual-template.xlsx')
  if (!res.ok) throw new Error('양식 파일을 불러올 수 없습니다.')
  saveBlob(await res.arrayBuffer(), '인보이스-개인.xlsx')
}

// 사업자 파트너용 빈 양식 — 파트너사인보이스양식(partner-business-invoice.xlsx)
async function downloadPartnerBusinessTemplate() {
  const res = await fetch('/partner-business-invoice.xlsx')
  if (!res.ok) throw new Error('양식 파일을 불러올 수 없습니다.')
  saveBlob(await res.arrayBuffer(), '파트너사인보이스양식.xlsx')
}


/**
 * 채워진 견적서 양식을 읽는다 (개인·사업자 공통).
 *
 * 좌표를 박아 두지 않는다. 예전에는 F6=성명, H6=번호 하는 식으로 칸을 고정해
 * 두었는데, 양식을 한 번 다시 만들자 전부 어긋나 아무것도 읽히지 않았다.
 * 라벨 글자를 찾아 그 오른쪽 첫 값을 읽는다. 칸이 한두 칸 옮겨져도 견딘다.
 *
 * 개인·사업자 양식은 라벨만 다르고(성 명/사업자명, 주민등록번호/사업자번호)
 * 짜임새가 같아 한 함수로 읽는다.
 */
async function parseInvoiceTemplate(file: File): Promise<ParsedInvoice> {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await file.arrayBuffer())
  const ws = wb.worksheets[0]
  if (!ws) throw new Error('엑셀에서 시트를 찾을 수 없습니다.')

  const raw = (r: number, c: number): unknown => ws.getRow(r).getCell(c).value
  const text = (r: number, c: number): string => {
    const v = raw(r, c)
    if (v == null) return ''
    if (v instanceof Date) return v.toISOString().slice(0, 10)
    if (typeof v === 'object') {
      const o = v as Record<string, unknown>
      if ('text' in o) return String(o.text).trim()
      if ('result' in o) return String(o.result).trim()
      if ('richText' in o) return (o.richText as { text: string }[]).map(t => t.text).join('').trim()
      return ''
    }
    return String(v).trim()
  }
  const num = (s: string) => Number(String(s).replace(/[,₩\s]/g, '')) || 0
  const norm = (s: string) => s.replace(/\s+/g, '')

  const MAX_R = 14, MAX_C = 12
  // 라벨 칸을 값으로 착각하지 않도록, 아는 라벨은 모두 모아 둔다
  const LABELS = /^(날짜|수신|성명|사업자명|상호|주민등록번호|사업자번호|사업자등록번호|전화번호|이메일|입금은행명|은행명|계좌번호|예금주|No\.?|이름|품명|수량|단가|공급가액|비고|합계|공급자정보|공급자|발신인정보|청구인정보)$/

  const valueOf = (pattern: RegExp): string => {
    for (let r = 1; r <= MAX_R; r++) {
      for (let c = 1; c <= MAX_C; c++) {
        if (!pattern.test(norm(text(r, c)))) continue
        for (let k = c + 1; k <= MAX_C; k++) {
          const v = text(r, k)
          if (!v) continue
          return LABELS.test(norm(v)) ? '' : v   // 옆 칸이 또 라벨이면 값이 비어 있는 것
        }
      }
    }
    return ''
  }

  const name = valueOf(/^(성명|사업자명|상호)$/)
  const idNumber = valueOf(/^(주민등록번호|사업자번호|사업자등록번호)$/)
  const phone = valueOf(/^전화번호$/)
  const email = valueOf(/^이메일$/)
  const bankName = valueOf(/^(입금은행명|은행명)$/)
  const accountNumber = valueOf(/^계좌번호$/)
  const holder = valueOf(/^예금주$/) || name
  const rawDate = valueOf(/^날짜$/)

  // 품목표: '수량'과 '단가'가 함께 있는 줄이 머리글이다
  let head = 0, colName = 2, colQty = 3, colPrice = 4, colSupply = 5, colRemark = 6
  for (let r = 1; r <= 40 && !head; r++) {
    const row: Record<string, number> = {}
    for (let c = 1; c <= MAX_C; c++) {
      const t = norm(text(r, c))
      if (t) row[t] = c
    }
    if (row['수량'] && row['단가']) {
      head = r
      colQty = row['수량']; colPrice = row['단가']
      colName = row['이름'] || row['품명'] || colQty - 1
      colSupply = row['공급가액'] || colPrice + 1
      colRemark = row['비고'] || colSupply + 1 || colPrice + 2
    }
  }
  if (!head) throw new Error('양식에서 품목표를 찾을 수 없습니다. 받은 양식을 그대로 사용해 주세요.')

  const items: ItemRow[] = []
  for (let r = head + 1; r <= head + 60; r++) {
    const first = norm(text(r, 1))
    if (/^합계$/.test(first) || /^합/.test(first)) break
    const itemName = text(r, colName)
    const price = num(text(r, colPrice))
    const supply = num(text(r, colSupply))    // 공급가액 (할인·직접입력 등 단가 없이 금액만 있는 행 대응)
    if (!itemName && !price && !supply) continue
    const qty = num(text(r, colQty)) || 1
    // 단가가 있으면 단가 사용, 없으면 공급가액에서 역산 → supplyAmount(=수량×단가)이 공급가액과 일치
    const unit = price || (qty ? supply / qty : supply)
    items.push({
      itemName: itemName || '(품명 없음)',
      quantity: qty,
      unitPrice: unit,
      remark: text(r, colRemark),
    })
  }
  if (items.length === 0) throw new Error('품목이 비어 있습니다. 이름과 단가를 채운 뒤 다시 올려주세요.')

  let invoiceDate = new Date().toISOString().slice(0, 10)
  const iso = rawDate.match(/(\d{4})[-./](\d{1,2})[-./](\d{1,2})/)
  if (iso) invoiceDate = `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`

  return {
    invoiceDate,
    name,
    residentNumber: idNumber,
    phone,
    email,
    bankAccount: joinBank(bankName, accountNumber, holder),
    note: name ? `성명/상호: ${name}` : '',
    items,
  }
}

// 개인·사업자 양식은 짜임새가 같다. 이름만 남겨 부르는 쪽을 그대로 둔다.
const parseFreelancerInvoice = parseInvoiceTemplate
const parseBusinessInvoice = parseInvoiceTemplate

function InvoiceDetailDialog({
  open,
  onOpenChange,
  invoice,
  canEdit,
  onEdit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  invoice: FreelancerInvoice
  canEdit: boolean
  onEdit?: () => void
}) {
  const t = useT()
  const { user } = useAuth()
  const { data: items = [] } = useInvoiceItems(invoice.id)
  const updateStatus = useUpdateInvoiceStatus()
  const deleteInvoice = useDeleteInvoice()
  const isAccounting = canAccessAccount(user)
  const canDelete = isAccounting || (invoice.freelancerId === user?.id && invoice.status !== 'approved')
  // 제출자 본인(승인 전) 또는 재무가 수정 가능
  const canEditThis = canEdit && (isAccounting || (invoice.freelancerId === user?.id && invoice.status !== 'approved'))
  const [downloading, setDownloading] = useState(false)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl w-[calc(100vw-1.5rem)] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="size-5" />
            {t('fInvoice.viewDetail')}
            <Badge className={`ml-2 ${STATUS_COLORS[invoice.status]}`}>{t(STATUS_LABELS[invoice.status])}</Badge>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
            <div><span className="text-muted-foreground">{t('fInvoice.freelancer')}:</span> <span className="font-medium">{invoiceDisplayName(invoice)}</span></div>
            <div><span className="text-muted-foreground">{t('fInvoice.date')}:</span> <span className="font-medium">{invoice.invoiceDate}</span></div>
            <div><span className="text-muted-foreground">{t('fInvoice.month')}:</span> <span className="font-medium">{invoice.invoiceMonth}</span></div>
            {invoice.residentNumber && <div><span className="text-muted-foreground">{t('fInvoice.residentNumber')}:</span> <span className="font-medium">{invoice.residentNumber}</span></div>}
            {invoice.phone && <div><span className="text-muted-foreground">{t('fInvoice.phone')}:</span> <span className="font-medium">{invoice.phone}</span></div>}
            {invoice.bankAccount && <div className="col-span-2"><span className="text-muted-foreground">{t('fInvoice.bankAccount')}:</span> <span className="font-medium">{invoice.bankAccount}</span></div>}
          </div>

          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow className="text-xs">
                  <TableHead className="w-10">No</TableHead>
                  <TableHead>{t('fInvoice.itemName')}</TableHead>
                  <TableHead className="text-right w-20">{t('fInvoice.quantity')}</TableHead>
                  <TableHead className="text-right w-28">{t('fInvoice.unitPrice')}</TableHead>
                  <TableHead className="text-right w-28">{t('fInvoice.supplyAmount')}</TableHead>
                  <TableHead className="w-24">{t('fInvoice.remark')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map(item => (
                  <TableRow key={item.id}>
                    <TableCell className="text-center">{item.itemOrder}</TableCell>
                    <TableCell>{item.itemName}</TableCell>
                    <TableCell className="text-right">{item.quantity}</TableCell>
                    <TableCell className="text-right">{money(item.unitPrice, invoice.currency)}</TableCell>
                    <TableCell className="text-right font-medium">{money(item.supplyAmount, invoice.currency)}</TableCell>
                    <TableCell className="text-muted-foreground">{item.remark}</TableCell>
                  </TableRow>
                ))}
                <TableRow className="bg-gray-50 font-semibold">
                  <TableCell colSpan={4} className="text-right">{t('fInvoice.totalAmount')}</TableCell>
                  <TableCell className="text-right">{money(invoice.totalAmount, invoice.currency)}</TableCell>
                  <TableCell />
                </TableRow>
              </TableBody>
            </Table>
          </div>

          {invoice.note && (
            <div className="text-sm">
              <span className="text-muted-foreground">{t('fInvoice.note')}:</span> {invoice.note}
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
            {invoice.accountRegion === 'overseas' ? (
              // 해외계좌 — 해외 인보이스 양식(INVOICE + Wire Transfer Details)
              <Button variant="outline" className="gap-1.5 mr-auto" disabled={downloading} onClick={async () => {
                setDownloading(true)
                try { await downloadOverseasInvoiceExcel(invoice, items) }
                catch (e) { alert(e instanceof Error ? e.message : '다운로드에 실패했습니다.') }
                finally { setDownloading(false) }
              }}>
                {downloading ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
                양식 발행 (해외계좌)
              </Button>
            ) : invoice.kind === 'sales_incentive' ? (
              <div className="mr-auto flex items-center gap-2">
                <Select value="" onValueChange={async (v) => {
                  if (!v) return
                  setDownloading(true)
                  try { await downloadSalesIncentiveExcel(invoice, items, v as 'regular' | 'individual' | 'business') }
                  catch (e) { alert(e instanceof Error ? e.message : '다운로드에 실패했습니다.') }
                  finally { setDownloading(false) }
                }}>
                  <SelectTrigger className="h-9 w-44"><span className="flex items-center gap-1.5">{downloading ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}양식 발행</span></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="regular">1. 정규직 (세일즈 커미션)</SelectItem>
                    <SelectItem value="individual">2. 프리랜서 (개인)</SelectItem>
                    <SelectItem value="business">3. 프리랜서 (사업자)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : (invoice.kind || '').endsWith('_business') ? (
              // 사업자 파트너 — 파트너사인보이스양식 단일 발행
              <Button variant="outline" className="gap-1.5 mr-auto" disabled={downloading} onClick={async () => {
                setDownloading(true)
                try { await downloadPartnerBusinessExcel(invoice, items) }
                catch (e) { alert(e instanceof Error ? e.message : '다운로드에 실패했습니다.') }
                finally { setDownloading(false) }
              }}>
                {downloading ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
                양식 발행 (파트너사)
              </Button>
            ) : (
              // 개인 파트너 — 프리랜서 개인 양식 발행
              <Button variant="outline" className="gap-1.5 mr-auto" disabled={downloading} onClick={async () => {
                setDownloading(true)
                try { await downloadFreelancerFormExcel(invoice, items, 'individual') }
                catch (e) { alert(e instanceof Error ? e.message : '다운로드에 실패했습니다.') }
                finally { setDownloading(false) }
              }}>
                {downloading ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
                양식 발행 (프리랜서 개인)
              </Button>
            )}
            {canEditThis && onEdit && (
              <Button variant="outline" className="gap-1.5" onClick={() => onEdit()}>
                <Pencil className="size-4" />
                수정
              </Button>
            )}
            {canEdit && canDelete && (
              <Button
                variant="outline"
                className="gap-1.5 text-red-600 hover:text-red-700"
                disabled={deleteInvoice.isPending}
                onClick={async () => {
                  if (!canEdit) return
                  const isApproved = invoice.status === 'approved'
                  const confirmMsg = isApproved
                    ? t('fInvoice.deleteApprovedConfirm', {
                        name: invoiceDisplayName(invoice),
                        amount: money(invoice.totalAmount, invoice.currency),
                      })
                    : t('fInvoice.deleteConfirm')
                  if (confirm(confirmMsg)) {
                    await deleteInvoice.mutateAsync(invoice.id)
                    onOpenChange(false)
                  }
                }}
              >
                <Trash2 className="size-4" />
                {t('fInvoice.delete')}
              </Button>
            )}
            {canEdit && isAccounting && invoice.status === 'submitted' && (
              <>
                <Button
                  variant="outline"
                  className="gap-1.5 text-red-600 hover:text-red-700"
                  onClick={async () => { if (!canEdit) return; await updateStatus.mutateAsync({ id: invoice.id, status: 'rejected' }); onOpenChange(false) }}
                  disabled={updateStatus.isPending}
                >
                  <XCircle className="size-4" />
                  {t('fInvoice.reject')}
                </Button>
                <Button
                  className="gap-1.5"
                  onClick={async () => { if (!canEdit) return; await updateStatus.mutateAsync({ id: invoice.id, status: 'approved' }); onOpenChange(false) }}
                  disabled={updateStatus.isPending}
                >
                  <CheckCircle2 className="size-4" />
                  {t('fInvoice.approve')}
                </Button>
              </>
            )}
          </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ─── Excel Export ──────────────────────────────────────────────────────────

async function exportInvoicesToExcel(invoices: FreelancerInvoice[], month: string) {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet(`인보이스_${month}`)

  ws.columns = [
    { header: 'No', key: 'no', width: 6 },
    { header: '프리랜서', key: 'name', width: 15 },
    { header: '이메일', key: 'email', width: 25 },
    { header: '날짜', key: 'date', width: 12 },
    { header: '정산월', key: 'month', width: 10 },
    { header: '합계', key: 'total', width: 15 },
    { header: '상태', key: 'status', width: 10 },
    { header: '주민등록번호', key: 'resident', width: 18 },
    { header: '전화번호', key: 'phone', width: 15 },
    { header: '입금계좌', key: 'bank', width: 30 },
    { header: '비고', key: 'note', width: 20 },
  ]

  const headerRow = ws.getRow(1)
  headerRow.font = { bold: true, size: 11 }
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } }

  const statusMap: Record<string, string> = { draft: '임시저장', submitted: '제출됨', approved: '승인', rejected: '반려' }

  invoices.forEach((inv, i) => {
    ws.addRow({
      no: i + 1,
      name: invoiceDisplayName(inv),
      email: inv.clientEmail || inv.freelancerEmail || '',
      date: inv.invoiceDate,
      month: inv.invoiceMonth,
      total: inv.totalAmount,
      status: statusMap[inv.status] || inv.status,
      resident: inv.residentNumber || '',
      phone: inv.phone || '',
      bank: inv.bankAccount || '',
      note: inv.note || '',
    })
  })

  ws.getColumn('total').numFmt = '#,##0'

  const buf = await wb.xlsx.writeBuffer()
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `프리랜서_인보이스_${month}.xlsx`
  a.click()
  URL.revokeObjectURL(url)
}

// ─── Auto-generate tab (consultant management-fee invoices) ─────────────────

/** "2026-06" → 6 (월 숫자) */
function monthNum(m?: string): number { return m ? Number(m.slice(5, 7)) : 0 }
/** from~to 사이 개월 수 (예: 2026-06 → 2026-08 = 2) */
function monthsBetween(from?: string, to?: string): number {
  if (!from || !to) return 0
  const [y1, m1] = from.split('-').map(Number)
  const [y2, m2] = to.split('-').map(Number)
  return (y2 - y1) * 12 + (m2 - m1)
}

function monthRange(month: string): { start: string; end: string } {
  const [y, m] = month.split('-').map(Number)
  const lastDay = new Date(y, m, 0).getDate()
  return { start: `${month}-01`, end: `${month}-${String(lastDay).padStart(2, '0')}` }
}

/** Treat a student as active unless their status explicitly says otherwise. */
function isActiveStudent(status?: string): boolean {
  if (!status) return true
  return !/(pause|중단|중지|hold|ended|종료|해지|complete|완료|graduat|졸업|inactive|finish|cancel|취소)/i.test(status)
}

function studentLabel(name?: string, koreanName?: string): string {
  const ko = (koreanName || '').trim()
  const en = (name || '').trim()
  if (ko && en && ko !== en) return `${ko} (${en})`
  return ko || en || '—'
}

// ─── Shared: accounting access + billable students ─────────────────────────


/** 짝 한 쌍과 그 짝이 '닫힌 달'(= 2번째 미팅이 있는 달). 소급 표시의 원래 달이 된다.
 *  idx 는 '그 달 안에서 몇 번째 짝'인지. 조회 창(3개월)이 밀려도 변하지 않아야
 *  지급완료 표시가 들러붙는다 — 창 안의 순서로 매기면 달마다 번호가 당겨진다. */
export interface BillablePair { pair: [string, string]; month: string; idx: number }
export interface BillableStudent { id: string; label: string; done: number; billable: boolean; billableMonths: number; pairs: BillablePair[] }

/** 미팅일자 배열을 시간순 2개씩 짝지어, 2번째 미팅이 해당 달(YYYY-MM)인 짝들의 [1번째, 2번째] 일자 반환. */
function pairsClosingInMonth(dates: string[], month: string): [string, string][] {
  const sorted = [...dates].sort()
  const out: [string, string][] = []
  for (let i = 1; i < sorted.length; i += 2) {
    if ((sorted[i] || '').slice(0, 7) === month) out.push([sorted[i - 1], sorted[i]])
  }
  return out
}
/** 짝 미팅일자를 비고/툴팁용 문자열로: "미팅 2건: 2026-07-15, 2026-08-02" */
function pairDetail(pair: [string, string]): string {
  return `미팅 2건: ${pair[0]}, ${pair[1]}`
}

/**
 * 옛 관리비 키에 남아 있는 '지급완료' 표시를 학생·달별로 모아 둔다.
 *
 * 종전 키는 번호를 3개월 조회 창 안의 순서로 매겼다. 창이 밀리면 같은 짝의 번호가
 * 당겨져서(8월 짝이 9월엔 #2, 10월엔 #1) 찍어 둔 표시가 어긋났고, 이미 지급한
 * 8·9월분이 10월에 다시 떠올랐다. 이제 번호는 '그 달 안에서 몇 번째'다.
 *
 * 다만 예전에 찍은 표시는 옛 번호 그대로 남아 있다. 새 번호로 못 찾을 때만
 * 같은 학생·같은 달에 찍힌 표시를 앞에서부터 가져다 메운다. 한 달에 짝이 하나인
 * 보통의 경우 정확하다. 한 달에 짝이 둘인데 하나만 지급된 상태라면 앞의 짝이
 * 지급된 것으로 읽히는데, 미팅이 한 달에 4회 있고 반만 지급된 경우라 드물다.
 */
function legacyMgmtReceivedMap(status: Map<string, IncentiveStatus>): Map<string, IncentiveStatus[]> {
  const out = new Map<string, IncentiveStatus[]>()
  const re = /^mgmt:(.+)#(\d+):(\d{4}-\d{2})$/
  const rows: { sid: string; month: string; n: number; st: IncentiveStatus }[] = []
  status.forEach((st, key) => {
    if (!st.received) return
    const m = re.exec(key)
    if (m) rows.push({ sid: m[1], month: m[3], n: Number(m[2]), st })
  })
  rows.sort((a, b) => a.n - b.n)
  for (const r of rows) {
    const k = `${r.sid}|${r.month}`
    const arr = out.get(k) || []
    arr.push(r.st)
    out.set(k, arr)
  }
  return out
}

/**
 * 학생 이름을 묶음 머리로 뽑아 올렸을 때, 칩에 남길 부분.
 *
 * 라벨 자체는 건드리지 않는다 — 인보이스 항목명으로 그대로 쓰이므로 '오아진 2회차'
 * 가 '2회차' 가 되면 인보이스만 보고는 누구 것인지 알 수 없다. 화면에서만 줄인다.
 *
 * 관리비 줄은 라벨이 곧 학생 이름이라 떼면 아무것도 안 남는다 → '관리비' 로 적는다.
 */
function lineShortLabel(r: { label: string; who?: string }): string {
  if (!r.who || !r.label.startsWith(r.who)) return r.label
  const rest = r.label.slice(r.who.length).replace(/^[\s·]+/, '').trim()
  // 아무것도 안 남거나 괄호만 남으면(짝 번호 등) 무엇에 대한 건지 사라진다
  return !rest || rest.startsWith('(') ? `관리비 ${rest}`.trim() : rest
}

/** 'YYYY-MM' → '8월'. 발행월과 해가 다르면 '2025년 12월' 로 — 소급이 해를 넘길 때 헷갈린다. */
function monthLabelKo(month: string | undefined, issueMonth: string): string {
  const [y, m] = (month || '').split('-')
  if (!y || !m) return month || ''
  const mo = `${Number(m)}월`
  return y === (issueMonth || '').slice(0, 4) ? mo : `${y}년 ${mo}`
}

/** Per consultant NAME → active students with 관리비 청구 대상 (정확방식/소급).
 *  리포트완료(미취소) 미팅 + 노쇼를 시간순 2개씩 짝지어, 각 짝의 '2번째 미팅이 있는 달'에 관리비 1개월치를 청구.
 *  누적 계산이라 예: 7월 1회 + 8/2 1회 → 8월(2번째 미팅월)에 1개월치가 잡힘(소급). 짝은 달마다 1번만 청구됨. */
/**
 * 회당 정산(연 관리비 ÷ 횟수) 컨설턴트를 위한 미팅 목록.
 * 짝으로 묶지 않고 한 건씩 그대로 센다 — 인보이스에 '10월 1회차'처럼 적기 위해서다.
 * 누가 받을지는 그 미팅 날짜에 맡고 있던 사람으로 정한다(인수인계 반영).
 */
function useConsultantSessions(month: string): Map<string, SessionLike[]> {
  const consultantName = useConsultantName()
  const { data: students = [] } = useServiceStudents()
  const { end } = monthRange(month)
  const { data: meetings = [] } = useAllServiceMeetings('2000-01-01', end)

  return useMemo(() => {
    const byId = new Map(students.map(s => [s.id, s]))
    const out = new Map<string, SessionLike[]>()
    const today = todayKST()
    for (const mt of meetings) {
      // 세는 기준은 기존 관리비와 같다 — 리포트 완료 또는 노쇼, 취소 아님.
      const counts = isNoShowStatus(mt.status) || mt.reportStatus === 'submitted' || !!mt.reportUrl
      if (!counts || mt.status === 'cancelled' || !mt.meetingDate) continue
      const s = byId.get(mt.studentId)
      // 담당 컨설턴트 칸이 비었다고 건너뛰면 안 된다 — 미팅을 진행한 사람은 따로
      // 적혀 있고, 그 사람은 일을 했다. 종전에는 담당이 빈 학생의 미팅이 통째로
      // 사라져 아무에게도 관리비가 잡히지 않았다(John Kim 이 맡던 학생들).
      // 원서서비스만 받는 학생은 정기 미팅·관리비가 없는 쪽이다. 원서는 써 준
      // 갯수로 건당 지급되므로, 미팅리포트를 올렸다고 관리비까지 나가면 중복이다.
      if (!s || !isActiveStudent(s.status) || isOnPause(s, today) || isApplicationOnly(s)) continue
      // 그 미팅을 누가 진행했는지는 미팅 기록에 이미 적혀 있다. 학생 단위 변경
      // 이력은 사람이 손으로 관리하는 두 번째 장부라 어긋나기 쉽고(이력의 끝이 옛
      // 담당자에 머물면 그 뒤 미팅이 통째로 그 사람 앞으로 간다), 어긋나도 조용하다.
      // 그래서 미팅 기록을 먼저 보고, 비어 있을 때만 이력으로 돌아간다.
      const whoId = mt.consultantId || consultantAtDate(s, mt.meetingDate) || s.assignedConsultant
      if (!whoId) continue
      const key = consultantNameKey(consultantName(whoId))
      if (!key) continue
      const arr = out.get(key) || []
      arr.push({ id: mt.id, date: mt.meetingDate, studentLabel: studentLabel(s.name, s.koreanName), studentId: s.id })
      out.set(key, arr)
    }
    return out
  }, [students, meetings, consultantName])
}

function useConsultantBillable(month: string, lookbackMonths: number = 1) {
  const consultantName = useConsultantName()
  const { data: students = [] } = useServiceStudents()
  const { end } = monthRange(month)
  // 이번 달 말까지의 전체 미팅(누적) — 지난 달 미팅과 짝지어 소급 판정
  const { data: meetings = [] } = useAllServiceMeetings('2000-01-01', end)

  return useMemo(() => {
    // 학생별 리포트완료(미취소) 미팅일자 수집
    const datesByStudent = new Map<string, string[]>()
    // `${학생}|${날짜}` → 그 미팅을 진행한 사람. 학생 단위 이력보다 이걸 먼저 믿는다.
    const whoByMeeting = new Map<string, string>()
    for (const mt of meetings) {
      // 노쇼는 학생 사정으로 불발된 것이라 컨설턴트는 시간을 비우고 준비까지 마쳤다.
      // 미팅 일지를 요구하지 않고 그대로 청구 대상에 넣는다.
      const counts = isNoShowStatus(mt.status) || mt.reportStatus === 'submitted' || !!mt.reportUrl
      if (counts && mt.status !== 'cancelled' && mt.meetingDate) {
        const arr = datesByStudent.get(mt.studentId) || []
        arr.push(mt.meetingDate)
        datesByStudent.set(mt.studentId, arr)
        // 짝을 닫은 미팅을 누가 진행했는지 — 아래에서 관리비 주인을 정할 때 쓴다
        const k = `${mt.studentId}|${mt.meetingDate}`
        if (mt.consultantId && !whoByMeeting.has(k)) whoByMeeting.set(k, mt.consultantId)
      }
    }
    // 학생별: 조회 범위의 각 달에 마감된 짝(들). 지난 달 짝도 함께 올려 미지급분이
    // 조용히 사라지지 않게 한다(지급완료로 찍힌 건은 바깥에서 걸러낸다).
    // 미팅 목록은 처음부터 이번 달 끝까지 한 번에 받아 두므로, 지난 달 짝도 같은 목록에서 나온다.
    const windowMonths = monthsUpTo(month, lookbackMonths)
    const pairsByStudent = new Map<string, BillablePair[]>()
    datesByStudent.forEach((dates, sid) => {
      const all: BillablePair[] = []
      for (const m of windowMonths) {
        pairsClosingInMonth(dates, m).forEach((pair, i) => all.push({ pair, month: m, idx: i + 1 }))
      }
      if (all.length) pairsByStudent.set(sid, all)
    })
    // 이름 매칭을 대소문자·공백에 견고하게: 정규화 키로 그룹핑, 표시용 이름은 함께 보관
    const byConsultant = new Map<string, { name: string; students: BillableStudent[] }>()
    const today = todayKST()   // 복귀예정일이 지난 휴면 학생은 다시 관리비 청구 대상
    // 담당 컨설턴트 칸이 비어도 센다 — 주인은 아래에서 그 미팅의 진행자로 정한다
    // 원서서비스 학생은 관리비 대상이 아니다 — 위 useConsultantSessions 와 같은 이유다.
    students.filter(s => isActiveStudent(s.status) && !isOnPause(s, today) && !isApplicationOnly(s)).forEach(s => {
      const pairs = pairsByStudent.get(s.id) || []
      if (pairs.length === 0) return      // 이번 달 청구분 없음
      // 관리비는 '지금 담당자'가 아니라 '그 미팅을 맡고 있던 사람' 몫이다.
      // 10월에 인수인계를 받았다면 9월에 닫힌 짝은 넘겨준 사람의 관리비다.
      const byWho = new Map<string, { display: string; pairs: BillablePair[] }>()
      for (const bp of pairs) {
        // 짝을 닫은(두 번째) 미팅의 진행자가 그 짝의 주인이다. 미팅 기록이 비었을
        // 때만 학생 단위 변경 이력으로 돌아간다 — 이력은 어긋나도 조용하기 때문이다.
        const whoId = whoByMeeting.get(`${s.id}|${bp.pair[1]}`)
          || consultantAtDate(s, bp.pair[1])
          || s.assignedConsultant
        if (!whoId) continue
        const display = consultantName(whoId)
        const key = consultantNameKey(display)
        const g = byWho.get(key) || { display, pairs: [] }
        g.pairs.push(bp)
        byWho.set(key, g)
      }
      byWho.forEach((g, key) => {
        const entry = byConsultant.get(key) || { name: g.display, students: [] }
        entry.students.push({
          id: s.id,
          label: studentLabel(s.name, s.koreanName),
          done: g.pairs.length,
          billable: g.pairs.length >= 1,
          billableMonths: g.pairs.length,
          pairs: g.pairs,
        })
        byConsultant.set(key, entry)
      })
    })
    return byConsultant
  }, [students, meetings, consultantName, month, lookbackMonths])
}

export interface IncentiveLine { id: string; label: string; amount: number; month: string; source: 'contract' | 'service'; sourceDetail: string }

/** Per person NAME → ALL their sales-incentive lines (with settlement month).
 *  Combines contract-based incentives with service (EC/Academic) incentives
 *  from 서비스입금관리 (청구금액 × 파트너사 소속팀 수수료율, 수금 완료분). */
export function useIncentiveLinesByPerson() {
  const { data: entries = [] } = useIncentivesByInstallment()
  const serviceLines = useServiceIncentiveLines()
  const { data: students = [] } = useServiceStudents()
  const { data: clawbacks = [] } = useAllClawbacks()
  return useMemo(() => {
    // 계약서 학생명(자유 텍스트)을 Student360 학생기록 기준 한글+영어 이름으로 해소
    const normName = (s?: string) => (s || '').replace(/\s+/g, '').toLowerCase()
    const canonByName = new Map<string, string>()
    for (const st of students) {
      const canon = [st.koreanName, st.name].filter(Boolean).join(' ')
      if (st.name) canonByName.set(normName(st.name), canon)
      if (st.koreanName) canonByName.set(normName(st.koreanName), canon)
    }
    const resolveStudent = (raw?: string) => (raw ? (canonByName.get(normName(raw)) || raw) : '')

    const map = new Map<string, IncentiveLine[]>()
    entries.forEach(e => {
      // 'sp-' 항목(Student360 EC 서비스프로그램)은 useServiceIncentiveLines가 이미 계산하므로
      // 여기서 제외해 이중계산 방지. (rs- 계약 추가회차·일반 계약 인센티브는 유지)
      if (e.key.startsWith('sp-')) return
      const dateRef = e.isPaid ? e.paidDate : (e.dueDate || e.contractDate)
      if (!dateRef || e.incentiveAmount <= 0) return
      const name = canonicalConsultantName(e.displayName)
      if (!name) return
      const arr = map.get(name) || []
      const studentLabel = resolveStudent(e.studentName) || e.contractorName || e.incentiveType
      const sourceDetail = `계약 · ${[e.contractorName, e.installmentLabel, `${e.incentiveType} ${rateLabel(e)}`].filter(Boolean).join(' · ')} · 회차키 ${e.key}`
      arr.push({ id: `c:${e.key}`, label: studentLabel, amount: e.incentiveAmount, month: dateRef.slice(0, 7), source: 'contract', sourceDetail })
      map.set(name, arr)
    })
    serviceLines.forEach(sl => {
      if (!sl.name) return
      const arr = map.get(sl.name) || []
      const partner = sl.label.split(' · ')[1] || 'EC'
      arr.push({ id: sl.id, label: sl.label, amount: sl.amount, month: sl.month, source: 'service', sourceDetail: `서비스(EC) · ${partner} · 수금 ${sl.month}` })
      map.set(sl.name, arr)
    })
    // 환불 인센티브 차감: (−)라인으로 반영 → 지급원장·인보이스에서 순액 자동 반영
    for (const cb of clawbacks) {
      const name = canonicalConsultantName(cb.contributorName)
      if (!name || !cb.amount) continue
      const arr = map.get(name) || []
      arr.push({
        id: `cb:${cb.id}`,
        label: `${cb.studentName || ''} 환급(차감)`.trim(),
        amount: -Math.abs(cb.amount),
        month: cb.deductMonth,
        source: cb.source,
        sourceDetail: `환불 인센티브 환급${cb.reason ? ' · ' + cb.reason : ''}`,
      })
      map.set(name, arr)
    }
    return map
  }, [entries, serviceLines, students, clawbacks])
}

// ─── 급여 지급 대상자(모든 소스) + 상세 라인 ──────────────────────────────
export interface PayeeItem { key: string; originMonth: string; label: string; amount: number }

/** 미제출 현황이 돌려주는 두 묶음 — 아직 남은 것(live)과 이번 달에 처리완료로 뺀 것(dismissed). */
interface BillablePayees { live: Map<string, PayeeItem[]>; dismissed: Map<string, PayeeItem[]> }
/** 이 달 급여를 받아야 하는 사람(이름) → 상세 라인 목록.
 *  관리비(2회 미팅) · 원서·에세이 · 에세이 에디터 · 멘토(학습코칭·전공별) / 인센티브. */
function useBillablePayees(month: string, kind: string): BillablePayees {
  const isIncentive = kind === 'sales_incentive'
  const byConsultant = useConsultantBillable(month, CARRY_OVER_MONTHS)
  const { data: essayPlans = [] } = useAllEssayPlans()
  const { data: paymentPlans = [] } = usePartnerPaymentPlans()
  const { data: editorMeetings = [] } = useAllEditorMeetings()
  const { data: students = [] } = useServiceStudents()
  const { data: mentors = [] } = useMentors()
  const { data: assignments = [] } = useAllMentorAssignments()
  const { data: sessions = [] } = useAllMentorSessions()
  const { data: profiles = [] } = useProfiles()
  const linesByPerson = useIncentiveLinesByPerson()
  // 소급 판정은 발행 화면과 같은 표를 쓴다 — 지급완료로 찍은 건은 여기서도 빠진다.
  const incentiveStatus = useIncentiveStatus()
  // 지급완료(paid_date) 인보이스가 정산한 줄 키 — 이 줄들은 저절로 내려간다
  const paidCoveredKeys = usePaidCoveredIncentiveKeys()
  // 지급 원장이 이미 아는 것 — '누구의 · 어느 게시판 · 어느 정산월' 이 어떤 상태인지
  const paidCoverage = useInvoiceCoverage()
  // 받는 사람이 청구 대상과 다른 경우(이준형님 몫을 이상민님 이름으로 등) 매칭용
  const { data: invoiceTypeMap } = usePartnerInvoiceTypes()
  const annualFees = useConsultantAnnualFees()
  const sessionsByConsultant = useConsultantSessions(month)
  return useMemo(() => {
    // 프리랜서 개인 지급 목록에서 내부 임직원/임원 역할 제외 (인센티브 탭은 제외 안 함)
    const EXCLUDED_ROLES = new Set(['admin', 'c_level', 'account', 'sales_manager', 'service_manager', 'marketing_manager'])
    const excludedKeys = new Set<string>()
    if (!isIncentive) {
      for (const p of profiles) {
        if (p.role && EXCLUDED_ROLES.has(p.role)) {
          const k = consultantNameKey(canonicalConsultantName(p.name))
          if (k) excludedKeys.add(k)
        }
      }
    }
    const out = new Map<string, PayeeItem[]>()
    // 이번 달에 '처리완료'로 찍어 목록에서 뺀 것. 그대로 사라지면 잘못 누른 걸
    // 되돌릴 길이 없어, 이 달 안에는 따로 들고 있다가 아래에 보여 준다.
    const dismissed = new Map<string, PayeeItem[]>()
    const add = (rawName: string | undefined, item: PayeeItem, state: 'pending' | 'received' = 'pending') => {
      const nm = canonicalConsultantName(rawName || '')
      if (!nm || /^[0-9a-f-]{36}$/i.test(nm)) return
      if (excludedKeys.has(consultantNameKey(nm))) return
      const target = state === 'received' ? dismissed : out
      const arr = target.get(nm) || []
      arr.push(item); target.set(nm, arr)
    }
    if (isIncentive) {
      // 이미 받은 건은 '미제출'이 아니다 — 개인 파트너 쪽(coveredFor)과 같은 기준으로
      // 지급완료 인보이스가 덮는 줄을 빼야, 승인완료로 뜨는 사람 옆의 건수·금액이
      // 지급 원장과 맞는다. 종전에는 그 달에 발생한 전액이 그대로 찍혔다.
      const coveredIncentive = (person: string, om: string, label: string) => {
        const slots = paidCoverage.get(invoicePersonKey(person))
          || paidCoverage.get(invoicePersonKey(payeeOf(invoiceTypeMap, person)))
        return slotCoversLine(slots?.get(`incentive:${om}`), label)
      }
      linesByPerson.forEach((lines, name) => {
        for (const l of lines) {
          if (l.month !== month) continue
          if (paidCoveredKeys.has(l.id)) continue
          if (coveredIncentive(name, l.month, l.label)) continue
          // 인보이스 없이 현금으로 지급해 손으로 꺼 둔 건도 뺀다
          const st = carryState(incentiveStatus.get(l.id), month)
          if (st === 'hide') continue
          add(name, { key: l.id, originMonth: l.month, label: l.label, amount: l.amount }, st)
        }
      })
      return { live: out, dismissed }
    }
    const studentsById = new Map(students.map(s => [s.id, s]))
    const carryMonths = monthsUpTo(month, CARRY_OVER_MONTHS)
    // 지난 달 미지급분도 함께 센다 — 발행 화면(청구 목록)과 같은 기준이어야 놓치지 않는다.
    // 지급완료된 인보이스가 덮는 줄은 여기서도 빠져야 한다. 두 화면의 기준이 어긋나면
    // 한쪽에서는 끝난 건이 다른 쪽에는 남는다.
    // 이 집계는 사람마다 돌므로, 지급 원장 판정도 그 사람 이름으로 해야 한다.
    // 자동청구 집계는 개인·사업자 파트너 줄을 함께 세므로 두 게시판을 모두 본다.
    const coveredFor = (person: string | undefined, om: string) => {
      // 근무자 이름으로 찾는다. 자동청구 건은 '발행한 계정(=근무자)' 앞으로 모여 있어
      // 수령인이 달라도(이상민) 여기서 맞는다. 다만 양식 업로드로 법인명만 적힌 건은
      // 단서가 없어, 인보이스설정에 지정해 둔 수령인으로 한 번 더 찾는다.
      const slots = paidCoverage.get(invoicePersonKey(person))
        || paidCoverage.get(invoicePersonKey(payeeOf(invoiceTypeMap, person)))
      if (!slots) return false
      return slots.get(`individual:${om}`)?.paid === true || slots.get(`business:${om}`)?.paid === true
    }
    /** 이 줄을 이 달 목록에 올릴지. null 이면 안 올린다(지급완료 인보이스가 덮거나 지난 달에 처리됨). */
    const live = (kind: string, id: string, om: string, person?: string): { key: string; state: 'pending' | 'received' } | null => {
      if (coveredFor(person, om)) return null
      const key = lineKey(kind, id, om)
      if (paidCoveredKeys.has(key)) return null
      const st = carryState(incentiveStatus.get(key), month)
      return st === 'hide' ? null : { key, state: st }
    }
    // 관리비만 옛 키 보완이 필요하다 — legacyMgmtReceivedMap 설명 참고
    const legacyMgmt = legacyMgmtReceivedMap(incentiveStatus)
    const mgmtLive = (sid: string, om: string, idx: number, person?: string): { key: string; state: 'pending' | 'received' } | null => {
      if (coveredFor(person, om)) return null
      const key = lineKey('mgmt', `${sid}#${idx}`, om)
      if (paidCoveredKeys.has(key)) return null
      const prev = incentiveStatus.get(key) || (legacyMgmt.get(`${sid}|${om}`) || [])[idx - 1]
      const st = carryState(prev, month)
      return st === 'hide' ? null : { key, state: st }
    }
    const aged = (om: string) => (om < month ? ` (${monthNum(om)}월분)` : '')
    // 그 학생의 원서·에세이를 '누가' 맡았는지. 관리비를 뺄지는 사람마다 다르다 —
    // 원서·에세이를 맡은 그 사람만 뺀다. 그 사람은 써 준 원서 갯수로 건당
    // 받으므로 관리비까지 받으면 두 번이지만, 관리만 하고 에세이는 남이
    // 맡은 사람에게는 관리비가 유일한 대가다.
    const essayOwners = new Map<string, Set<string>>()
    for (const p of essayPlans) {
      const k = consultantNameKey(p.consultantName || '')
      if (!k) continue
      const set = essayOwners.get(p.studentId) || new Set<string>()
      set.add(k)
      essayOwners.set(p.studentId, set)
    }
    // 원서·에세이가 '돈이 나가는 달' — 그 학생의 그 달 관리비는 잡지 않는다.
    // 원서·에세이는 써 준 원서 갯수로 건당 지급되므로, 같은 달에 미팅리포트
    // 횟수로 관리비까지 나가면 중복이다. 달 단위로 보는 이유는, 플랜이
    // 시작하기 전이나 지급을 끊은 뒤(end_month)의 관리비는 중복이 아니어서다.
    const essayPaidMonths = new Set<string>()
    for (const pl of essayPlans) {
      for (const om of carryMonths) {
        if (essayLineForMonth(pl, om)) essayPaidMonths.add(`${pl.studentId}|${om}`)
      }
    }
    const essayCovers = (sid: string | undefined, m: string | undefined) =>
      !!sid && !!m && essayPaidMonths.has(`${sid}|${m}`)
    // 관리비 — 연 관리비가 정해진 사람은 회당, 아니면 종전 '2회 1개월분'
    byConsultant.forEach((entry, key) => {
      if (annualFeeOf(annualFees, entry.name)) return      // 회당 방식은 아래에서 따로
      void key
      for (const s of entry.students) {
        s.pairs.forEach(bp => {
          if (essayCovers(s.id, bp.month)) return
          const ln = mgmtLive(s.id, bp.month, bp.idx, entry.name)
          if (!ln) return
          add(entry.name, { key: ln.key, originMonth: bp.month, label: `${s.label} · 관리비${aged(bp.month)}`, amount: 0 }, ln.state)
        })
      }
    })
    // 회당 정산 컨설턴트
    annualFees.forEach(fee => {
      const mine = (sessionsByConsultant.get(fee.nameKey) || [])
        .filter(x => !essayCovers(x.studentId, (x.date || '').slice(0, 7)))
      for (const l of sessionFeeLines(mine, fee, carryMonths)) {
        const ln = live('sess-fee', l.id, l.month, fee.displayName)
        if (!ln) continue
        add(fee.displayName, { key: ln.key, originMonth: l.month, label: `${l.label}${aged(l.month)}`, amount: l.amount }, ln.state)
      }
    })
    // 원서·에세이 (총액÷개월수)
    for (const p of essayPlans) {
      if (!p.consultantName) continue
      for (const om of carryMonths) {
        const line = essayLineForMonth(p, om)
        if (!line) continue
        const ln = live('essay', p.id, om, p.consultantName)
        if (!ln) continue
        const s = studentsById.get(p.studentId)
        const who = [p.studentKoreanName, p.studentName].filter(Boolean).join(' ') || (s ? studentLabel(s.name, s.koreanName) : '학생')
        add(p.consultantName, { key: ln.key, originMonth: om, label: `${who} · 원서에세이 (${line.index}/${line.count}월차)${aged(om)}`, amount: line.amount }, ln.state)
      }
    }
    // 기간 분할 지급 — 인보이스설정에 걸어 둔 '총액 ÷ 개월'. 학생과 묶이지 않는다.
    for (const pp of paymentPlans) {
      for (const om of carryMonths) {
        const l = planLineForMonth(pp, om)
        if (!l) continue
        const ln = live('pplan', `${pp.id}`, om, pp.personName)
        if (!ln) continue
        const what = pp.note || '기간 분할 지급'
        add(pp.personName, { key: ln.key, originMonth: om, label: `${what} (${l.index}/${l.count}월차)${aged(om)}`, amount: l.amount }, ln.state)
      }
    }
    // 에세이 에디터 (원서·에세이 플랜 학생 제외, 2회 짝 마감월 · 단가 발행 시 입력)
    const planStudentIds = new Set(essayPlans.map(p => p.studentId))
    const byEditorStudent = new Map<string, { editor: string; studentId: string; dates: string[] }>()
    for (const em of editorMeetings) {
      if (!em.meetingDate || !em.editor || planStudentIds.has(em.studentId)) continue
      const k = `${consultantNameKey(em.editor)}|${em.studentId}`
      const e = byEditorStudent.get(k) || { editor: em.editor, studentId: em.studentId, dates: [] }
      e.dates.push(em.meetingDate); byEditorStudent.set(k, e)
    }
    byEditorStudent.forEach(({ editor, studentId, dates }) => {
      const s = studentsById.get(studentId)
      const who = s ? studentLabel(s.name, s.koreanName) : '학생'
      for (const om of carryMonths) {
        // 그 달이 기간 분할 지급으로 덮여 있으면 미팅 횟수 청구는 안 올린다 —
        // 총액을 나눠 받기로 한 일을 미팅 수로 또 청구하게 된다.
        if (planCoversMonth(paymentPlans, editor, om)) continue
        pairsClosingInMonth(dates, om).forEach((_, k) => {
          const ln = live('editor', `${studentId}#${k + 1}`, om, editor)
          if (!ln) return
          add(editor, { key: ln.key, originMonth: om, label: `${who} · 에세이에디터${aged(om)}`, amount: 0 }, ln.state)
        })
      }
    })
    // 멘토 (학습코칭 월정액 · 전공별 회당)
    const mentorById = new Map(mentors.map(mt => [mt.id, mt]))
    const asgById = new Map(assignments.map(a => [a.id, a]))
    for (const a of assignments) {
      const mt = mentorById.get(a.mentorId || ''); if (!mt || mt.type !== 'coaching') continue
      const startMonth = (a.startDate || '').slice(0, 7)
      const s = studentsById.get(a.studentId)
      const who = s ? studentLabel(s.name, s.koreanName) : '학생'
      for (const om of carryMonths) {
        if (startMonth && startMonth > om) continue
        const ln = live('coach', a.id, om, mt.koreanName || mt.englishName)
        if (!ln) continue
        add(mt.koreanName || mt.englishName, { key: ln.key, originMonth: om, label: `${who} · 학습코칭 (월정액)${aged(om)}`, amount: COACHING_MONTHLY }, ln.state)
      }
    }
    for (const sess of sessions) {
      const asg = asgById.get(sess.coachingId)
      const mt = mentorById.get((sess.mentorId || asg?.mentorId) || ''); if (!mt || mt.type !== 'major') continue
      const om = (sess.sessionDate || '').slice(0, 7)
      if (!carryMonths.includes(om)) continue
      const ln = live('sess', sess.id, om, mt.koreanName || mt.englishName)
      if (!ln) continue
      const s = studentsById.get((sess.studentId || asg?.studentId) || '')
      const who = s ? studentLabel(s.name, s.koreanName) : '학생'
      // 등급마다 단가가 다르므로 인보이스에도 등급명을 적는다('전공별멘토' 하나로는 구분이 안 됨)
      add(mt.koreanName || mt.englishName, { key: ln.key, originMonth: om, label: `${who} · ${majorTierLabel(mt.tier)} (${sess.sessionDate})${aged(om)}`, amount: majorTierAmount(mt.tier) }, ln.state)
    }
    return { live: out, dismissed }
  }, [isIncentive, byConsultant, essayPlans, paymentPlans, editorMeetings, students, mentors, assignments, sessions, profiles, linesByPerson, month, incentiveStatus, paidCoveredKeys, paidCoverage, invoiceTypeMap, annualFees, sessionsByConsultant])
}

// ─── Main Page ────────────────────────────────────────────────────────────

export function FreelancerInvoicesPage(
  { kind = 'freelancer', business = false, category }:
  { kind?: 'freelancer' | 'sales_incentive' | 'partner'; business?: boolean; category?: 'individual' | 'business' | 'sales_incentive' } = {},
) {
  const t = useT()
  const canEdit = useCanEdit(useLocation().pathname)
  const { user } = useAuth()
  const isAccounting = canAccessAccount(user)
  // 새 3분류: 개인 파트너 / 사업자 파트너 / 세일즈 인센티브.
  //  - 개인 파트너 = 기존 freelancer(개인) + partner(개인) 을 한 화면에 (자동 청구 + 수기)
  //  - 사업자 파트너 = 기존 freelancer_business + partner_business (수기, 파트너사 양식)
  // 저장 kind 값은 그대로 두고 게시판에서 묶어서 읽는다(데이터 이동 불필요).
  const isIncentive = category === 'sales_incentive' || (!category && kind === 'sales_incentive')
  const isBusinessBoard = category === 'business'
  const isIndividualBoard = category === 'individual'
  const storageKind: string | string[] = isIncentive
    ? 'sales_incentive'
    : isIndividualBoard ? ['freelancer', 'partner']
    : isBusinessBoard ? ['freelancer_business', 'partner_business']
    : business ? `${kind}_business` : kind
  // 자동 청구 계산에 쓰는 소스 kind (개인 파트너는 프리랜서 청구목록을 그대로 쓴다)
  const sourceKind = isIncentive ? 'sales_incentive' : 'freelancer'
  const [uploadError, setUploadError] = useState<string | undefined>()
  const [uploading, setUploading] = useState(false)
  // 수기 입력/업로드로 폼을 열면 항목을 자유롭게 추가할 수 있게 한다(자동 청구는 고정)
  const [manualEntry, setManualEntry] = useState(false)

  const invoiceTitle = (
    isIncentive ? '세일즈 인센티브'
    : isBusinessBoard ? '사업자 파트너'
    : isIndividualBoard ? '개인 파트너'
    : '프리랜서 인보이스'
  )

  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonth())
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editInvoice, setEditInvoice] = useState<FreelancerInvoice | undefined>()
  const [detailInvoice, setDetailInvoice] = useState<FreelancerInvoice | undefined>()
  const [exporting, setExporting] = useState(false)
  const [uploadedData, setUploadedData] = useState<ParsedInvoice | undefined>()
  /** '인보이스 발행'로 연 폼이 정산하는 줄 키. 수기 입력·양식 업로드일 때는 비운다. */
  const [issueKeys, setIssueKeys] = useState<string[]>([])

  // 수정할 인보이스의 항목은 비동기로 온다. 예전에는 이게 도착하기 전에 폼이 열려
  // 빈 줄 하나만 든 채로 시작했고, 그대로 저장하면 원래 항목이 전부 교체돼 사라졌다.
  // 그래서 항목이 도착하기 전에는 폼을 열지 않는다.
  const { data: editItems, isError: editItemsError, error: editItemsErr } = useInvoiceItems(editInvoice?.id)
  const editItemsReady = !editInvoice || editItems !== undefined

  // 재무가 아니면 전원 조회를 아예 보내지 않는다. 예전에는 조회는 그대로 나가고
  // 화면에서만 가려, 다른 사람의 계좌·주민번호·금액이 브라우저까지 내려왔다.
  const { data: allInvoices = [], isLoading: allLoading } = useFreelancerInvoices(
    isAccounting ? (selectedMonth === 'all' ? undefined : selectedMonth) : undefined, storageKind, isAccounting,
  )
  const { data: myInvoices = [], isLoading: myLoading } = useMyInvoices(
    !isAccounting ? user?.id : undefined, storageKind,
  )
  const deleteInvoice = useDeleteInvoice()

  const invoices = isAccounting ? allInvoices : myInvoices
  const loading = isAccounting ? allLoading : myLoading

  const filtered = useMemo(() => {
    let list = invoices
    if (statusFilter !== 'all') list = list.filter(inv => inv.status === statusFilter)
    if (search.trim()) list = list.filter(inv => invoiceDisplayName(inv) === search)   // 드롭다운 선택 이름과 정확 일치
    return list
  }, [invoices, statusFilter, search])

  // 이름 드롭다운 옵션 = 이 달 급여 지급 대상자(모든 소스) + 이미 제출한 사람.
  // 사업자 파트너 게시판은 자동 청구 목록을 쓰지 않으므로(수기 전용) 제출자 이름만.
  const { live: rawPayees } = useBillablePayees(selectedMonth === 'all' ? getCurrentMonth() : selectedMonth, sourceKind)
  const nameOptions = useMemo(() => {
    const set = new Set<string>()
    if (!isBusinessBoard) rawPayees.forEach((_items, name) => set.add(name))
    for (const inv of invoices) { const n = invoiceDisplayName(inv); if (n) set.add(n) }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ko'))
  }, [invoices, rawPayees, isBusinessBoard])

  const monthOptions = getMonthOptions()
  // 통화가 섞이면 더할 수 없다 — 통화별로 따로 센다
  const grandTotals = filtered.reduce<Record<string, number>>((acc, inv) => {
    const c = inv.currency || 'KRW'
    acc[c] = (acc[c] || 0) + inv.totalAmount
    return acc
  }, {})

  const handleExport = async () => {
    setExporting(true)
    try {
      await exportInvoicesToExcel(filtered, selectedMonth)
    } finally {
      setExporting(false)
    }
  }

  // Pre-fill source for the issue form: billable students (freelancer) or
  // the person's sales-incentive lines (incentive).
  const issueMonth = selectedMonth === 'all' ? getCurrentMonth() : selectedMonth
  const byConsultant = useConsultantBillable(issueMonth, CARRY_OVER_MONTHS)
  const linesByPerson = useIncentiveLinesByPerson()
  const { data: essayPlans = [] } = useAllEssayPlans()
  const { data: allEditorMeetings = [] } = useAllEditorMeetings()  // 에세이 에디터 미팅일지(전체)
  const { data: myPaymentPlans = [] } = usePartnerPaymentPlans()   // 기간 분할 지급 약정(전체)
  const { data: allStudentsForEditor = [] } = useServiceStudents()
  // Mentor Support(학습코칭·전공별) 자동반영 소스
  const { data: allMentors = [] } = useMentors()
  const { data: allMentorAssignments = [] } = useAllMentorAssignments()
  const { data: allMentorSessions = [] } = useAllMentorSessions()
  // 관리자/회계는 다른 컨설턴트의 자동반영 화면을 그대로 미리볼 수 있음 (진단·검증용)
  const { data: previewProfiles = [] } = useProfiles()
  const isManager = isAccounting || user?.role === 'admin'
  const [previewName, setPreviewName] = useState<string>('')
  const [myPanelOpen, setMyPanelOpen] = useState(true)
  // 회당 정산(연 관리비 ÷ 횟수) 설정과 그 미팅 목록
  const annualFees = useConsultantAnnualFees()
  const mySessions = useConsultantSessions(issueMonth)
  const effectiveName = isManager && previewName ? previewName : (user?.name || '')
  // 남의 목록을 보는 중에는 발행을 막는다 — 남의 몫이 내 이름으로 나가면 안 된다.
  // 다만 미리보기로 '자기 자신' 을 고른 경우는 목록이 본인 것과 똑같으므로 막지 않는다.
  // 종전에는 previewName 이 차 있기만 하면 막아서, 제 몫을 보다가 그대로 발행하려면
  // 대상을 '나' 로 되돌려야 했다.
  const previewingOther = isManager && !!previewName
    && consultantNameKey(previewName) !== consultantNameKey(user?.name)
  const previewNameOptions = useMemo(() => {
    const names = new Set<string>()
    for (const p of previewProfiles) {
      const n = canonicalConsultantName(p.name)
      if (n && !/^[0-9a-f-]{36}$/i.test(n)) names.add(n)
    }
    // 멘토(학습코칭·전공별)도 미리보기 대상에 포함 → 담당자별 자동반영 확인
    for (const m of allMentors) {
      const n = canonicalConsultantName(m.koreanName || m.englishName || '')
      if (n && !/^[0-9a-f-]{36}$/i.test(n)) names.add(n)
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'ko'))
  }, [previewProfiles, allMentors])
  const myName = canonicalConsultantName(effectiveName)
  // 파트너 발행유형(개인/사업자): 자동청구를 어느 게시판에 띄울지 가른다.
  //  개인 파트너 = 발행유형 '개인'(또는 미지정), 사업자 파트너 = '사업자'. → 한 사람은 한 곳에만.
  const { data: invoiceTypeMap } = usePartnerInvoiceTypes()
  const partnerType = invoiceTypeOf(invoiceTypeMap, effectiveName)
  const partnerAccountRegion = accountRegionOf(invoiceTypeMap, effectiveName)
  // 이 사람의 연 관리비 통화(인보이스설정). 달러면 줄 금액도 인보이스도 달러로 나간다.
  const myFeeCurrency: InvoiceCurrency = annualFeeOf(annualFees, effectiveName)?.currency || 'KRW'
  // 돈을 실제로 받는 사람. 지정이 없으면 본인.
  const payeeName = payeeOf(invoiceTypeMap, effectiveName)
  const payeeDiffers = !!payeeName && consultantNameKey(payeeName) !== consultantNameKey(effectiveName)
  const typeMatchesBoard = isIncentive ? true
    : isBusinessBoard ? partnerType === 'business'
    : isIndividualBoard ? partnerType !== 'business'
    : true
  // 수령 상태: 클릭한 것만 그 달에 수령완료. 미수령 건은 다음 달로 자동 이월(원래 달 태그 유지).
  const incentiveStatus = useIncentiveStatus()
  // 지급완료(paid_date) 인보이스가 정산한 줄 키 — 이 줄들은 저절로 내려간다
  const paidCoveredKeys = usePaidCoveredIncentiveKeys()
  // 지급 원장이 이미 아는 것 — '누구의 · 어느 게시판 · 어느 정산월' 이 어떤 상태인지
  const paidCoverage = useInvoiceCoverage()
  const setIncentiveReceived = useSetIncentiveReceived()
  const setIncentiveWaived = useSetIncentiveWaived()

  // who = 이 줄이 누구에 대한 것인지. 한 학생이 여러 달 치로 여러 줄이 되므로,
  // 줄 수와 학생 수는 다르다. 라벨에서 되짚으면 '김은서 (Amy Kim)' 의 괄호와
  // 뒤에 붙는 '(8월분)' 을 가를 수 없어, 만들 때 함께 들고 다닌다.
  type DItem = { id: string; label: string; amount: number; originMonth?: string; received: boolean; sourceDetail?: string; who?: string; currency?: InvoiceCurrency }
  const allDisplayItems = useMemo<DItem[]>(() => {
    // 이 파트너의 발행유형이 게시판과 안 맞으면(개인 파트너인데 사업자로 지정 등) 자동청구 숨김
    if (!typeMatchesBoard) return []
    if (isIncentive) {
      const out: DItem[] = []
      /**
       * 지급완료 인보이스가 덮는 줄은 그대로 내린다 — 개인·사업자 게시판과 같은 규칙이다.
       *
       * 종전에는 이 분기가 지급 원장을 보지 않고 먼저 돌아 나갔다(아래 coveredByInvoice
       * 까지 내려오지 않는다). 그래서 9월분 인센티브를 인보이스로 받아 지급완료가 찍힌
       * 사람도 10월·11월에 그 줄이 계속 다시 올라왔고, 화면의 안내문("지급 원장을 보고
       * 저절로 정리됩니다")과 어긋나 있었다. 이 게시판만 손으로 꺼야 했던 이유다.
       */
      const coveredIncentive = (om: string, label: string) =>
        slotCoversLine(paidCoverage.get(invoicePersonKey(effectiveName))?.get(`incentive:${om}`), label)
        || slotCoversLine(paidCoverage.get(invoicePersonKey(payeeName))?.get(`incentive:${om}`), label)
      // 제출·승인만 하고 아직 지급 안 된 인보이스가 담은 줄도 내린다 — 이미 청구한
      // 돈이다. 종전에는 지급완료만 봐서, 제출해 둔 줄이 다음 달에 또 올라왔다.
      const pendingIncentive = (key: string, om: string, label: string) =>
        slotPendingCoversLine(paidCoverage.get(invoicePersonKey(effectiveName))?.get(`incentive:${om}`), key, label)
        || slotPendingCoversLine(paidCoverage.get(invoicePersonKey(payeeName))?.get(`incentive:${om}`), key, label)
      for (const l of (linesByPerson.get(myName) || [])) {
        if (paidCoveredKeys.has(l.id) || coveredIncentive(l.month, l.label)) continue
        if (pendingIncentive(l.id, l.month, l.label)) continue
        const st = incentiveStatus.get(l.id)
        if (st?.received) {
          if (st.receivedMonth === issueMonth) out.push({ id: l.id, label: l.label, amount: l.amount, originMonth: l.month, received: true, sourceDetail: l.sourceDetail })
        } else if (l.month <= issueMonth) {
          out.push({ id: l.id, label: l.label, amount: l.amount, originMonth: l.month, received: false, sourceDetail: l.sourceDetail })
        }
      }
      return out
    }
    const myKey = consultantNameKey(effectiveName)
    const boardGroup = isIncentive ? 'incentive' : isBusinessBoard ? 'business' : 'individual'
    // 소급 범위 — 지난 몇 달 치를 함께 올린다. 지급완료로 찍힌 건은 각 라인에서 걸러낸다.
    const carryMonths = monthsUpTo(issueMonth, CARRY_OVER_MONTHS)
    /**
     * 줄 하나의 상태. 지급완료된 인보이스(paid_date)가 덮는 줄이면 그대로 내린다.
     *
     * 이게 본래 모습이다 — 돈이 나간 것은 인보이스에 적히므로, 줄마다 사람이 또
     * 눌러 끄게 둘 이유가 없다. 종전에는 발행할 때 줄 키를 인보이스에 적지
     * 않아(covered_incentive_keys) 이 연결이 끊겨 있었고, 그래서 지급을 끝낸
     * 8·9월분이 소급으로 영영 다시 올라왔다.
     *
     * incentive_status 의 수기 표시는 그대로 남겨 둔다 — 인보이스 없이 현금으로
     * 지급한 건을 손으로 끄는 길이 필요하다.
     */
    /** 이 게시판·이 사람의 그 달 치가 지급완료 인보이스로 덮이는가 */
    // 근무자 이름으로 찾는다 — 수령인이 아니다. 자동청구 건은 발행한 계정 앞으로
    // 모여 있으므로, 이름이 달라도(이상민·(주)조이에듀케이션) 여기서 맞는다.
    /**
     * 지급완료 인보이스가 이 줄을 덮는가.
     *
     * 종전에는 그 달에 지급완료 인보이스가 한 장이라도 있으면 `.paid` 만 보고
     * **그 사람의 그 달 줄 전체**를 내렸다. 그래서 그 인보이스가 담지도 않은 줄이
     * 함께 사라졌다 — 조성현 원서·에세이 10월분이 그렇게 숨었다(그 인보이스의
     * 항목 35줄은 전부 관리비였다).
     *
     * 이제 slotCoversLine 에 맡긴다. 줄 키를 든 인보이스는 키와 항목명으로,
     * 키가 없는 옛 인보이스만 종전처럼 그 달 통째로 판정한다.
     */
    const coveredByInvoice = (originMonth: string, label: string) => {
      const slot = `${boardGroup}:${originMonth}`
      if (slotCoversLine(paidCoverage.get(invoicePersonKey(effectiveName))?.get(slot), label)) return true
      // 양식 업로드로 법인명만 적힌 건(김지현님↔조이에듀케이션)은 지정해 둔 수령인으로 찾는다
      return slotCoversLine(paidCoverage.get(invoicePersonKey(payeeName))?.get(slot), label)
    }

    /** 제출·승인만 된(지급 전) 인보이스가 이 줄을 담았는가 — 이미 청구한 돈이다 */
    const pendingByInvoice = (key: string, originMonth: string, label: string) => {
      const slot = `${boardGroup}:${originMonth}`
      return slotPendingCoversLine(paidCoverage.get(invoicePersonKey(effectiveName))?.get(slot), key, label)
        || slotPendingCoversLine(paidCoverage.get(invoicePersonKey(payeeName))?.get(slot), key, label)
    }

    const lineState = (key: string, originMonth: string, label: string) =>
      paidCoveredKeys.has(key) || coveredByInvoice(originMonth, label)
        || pendingByInvoice(key, originMonth, label)
        ? 'hide'
        : carryState(incentiveStatus.get(key), issueMonth)
    // 새 번호로 못 찾으면 옛 번호로 찍어 둔 표시를 가져다 쓴다(legacyMgmtReceivedMap 설명 참고)
    const legacyMgmt = legacyMgmtReceivedMap(incentiveStatus)
    const mgmtState = (key: string, sid: string, month: string, idx: number, label: string) => {
      if (paidCoveredKeys.has(key) || coveredByInvoice(month, label)
        || pendingByInvoice(key, month, label)) return 'hide'
      const st = incentiveStatus.get(key) || (legacyMgmt.get(`${sid}|${month}`) || [])[idx - 1]
      return carryState(st, issueMonth)
    }
    // 관리비: 2회 미팅 완료 학생 (단가는 발행 시 수기입력 → amount 0)
    //   ⚠️ 원서·에세이가 '돈이 나가는 달' 은 그 학생의 관리비를 잡지 않는다.
    //   원서·에세이는 써 준 원서 갯수로 건당 지급되므로, 같은 달에 미팅리포트
    //   횟수로 관리비까지 나가면 중복이다. 달 단위로 보는 이유는, 플랜이
    //   시작하기 전이나 지급을 끊은 뒤(end_month)의 관리비는 중복이 아니어서다.
    const essayPaidMonths = new Set<string>()
    for (const pl of essayPlans) {
      for (const om of carryMonths) {
        if (essayLineForMonth(pl, om)) essayPaidMonths.add(`${pl.studentId}|${om}`)
      }
    }
    const essayCovers = (sid: string | undefined, m: string | undefined) =>
      !!sid && !!m && essayPaidMonths.has(`${sid}|${m}`)
    // 연 관리비가 정해진 컨설턴트는 '회당' 방식 — 미팅 한 건이 한 줄, 금액은 연액 ÷ 횟수.
    const myFee = annualFeeOf(annualFees, effectiveName)
    const perSession: DItem[] = myFee
      ? sessionFeeLines(
          // 내가 원서·에세이까지 맡은 학생은 관리비에서 뺀다 — 그 학생 몫은 아래
          // 에세이 라인(총액÷개월수)으로 나가므로, 두 줄이 다 서면 이중청구가 된다.
          // '미팅 2회 = 1개월분' 쪽(mgmt)에는 이 제외가 있었는데 '회당' 쪽에는
          // 빠져 있어서, 연 관리비를 쓰는 컨설턴트만 이중으로 잡히고 있었다.
          (mySessions.get(myKey) || []).filter(x => !essayCovers(x.studentId, (x.date || '').slice(0, 7))),
          myFee, carryMonths)
          .map((l): DItem | null => {
            const key = lineKey('sess-fee', l.id, l.month)
            const state = lineState(key, l.month, l.label)
            if (state === 'hide') return null
            // 어느 달 치인지는 칩과 인보이스 항목명이 각각 붙인다 — 라벨에도 넣으면
            // '2회차 (8월분) (8월분 · 2개월 이월)' 처럼 두 번 찍힌다
            return { id: key, label: l.label, amount: l.amount, originMonth: l.month, received: state === 'received', sourceDetail: `미팅 ${l.date}`, who: l.studentLabel }
          })
          .filter((x): x is DItem => x !== null)
      : []

    // 연 관리비가 없는 컨설턴트는 종전 '미팅 2회 = 1개월분' 방식 그대로.
    const mgmt: DItem[] = myFee ? [] : (byConsultant.get(myKey)?.students || [])
      .filter(r => r.billable)
      // 짝(2회 미팅)마다 라인 1개. 지난 달에 닫힌 짝도 미지급이면 계속 올라온다.
      .flatMap(r => {
        // 어느 달 치인지를 적는다. 종전 '1/3개월분' 은 3분의 1 개월분으로 읽혀,
        // 한 달치가 쪼개진 것으로 오해를 샀다. 줄이 여럿인 건 미지급분이 소급돼
        // 쌓인 것일 뿐, 줄마다 온전한 1개월분이다.
        // 한 달에 미팅이 4회면 같은 달에 짝이 둘 닫힌다 — 그때만 달 안에서 번호를 붙인다.
        const perMonth = new Map<string, number>()
        for (const bp of r.pairs) perMonth.set(bp.month, (perMonth.get(bp.month) || 0) + 1)
        return r.pairs.map((bp): DItem | null => {
          if (essayCovers(r.id, bp.month)) return null
          const n = perMonth.get(bp.month) || 1
          const key = lineKey('mgmt', `${r.id}#${bp.idx}`, bp.month)
          const state = mgmtState(key, r.id, bp.month, bp.idx, r.label)
          if (state === 'hide') return null
          // 어느 달 치인지는 칩과 인보이스 항목명이 각각 붙이므로 라벨에 넣지 않는다.
          // 한 달에 미팅이 4회면 같은 달에 짝이 둘 닫히는데, 그 둘은 달만으로는
          // 구분되지 않으므로 그때만 번호를 적는다.
          return {
            id: key,
            label: n > 1 ? `${r.label} (${bp.idx}/${n})` : r.label,
            who: r.label,
            amount: 0,
            originMonth: bp.month,
            received: state === 'received',
            sourceDetail: pairDetail(bp.pair),
          }
        })
      })
      .filter((x): x is DItem => x !== null)
    // 원서·에세이: 담당 컨설턴트=본인 & 시작월~12월 범위면 그 달치 자동 계산(총액÷개월수)
    const studentsByIdEssay = new Map(allStudentsForEditor.map(s => [s.id, s]))
    const essay: DItem[] = essayPlans
      .filter(p => consultantNameKey(p.consultantName || '') === myKey)
      .flatMap(p => carryMonths.map((om): DItem | null => {
        const line = essayLineForMonth(p, om)
        if (!line) return null
        const key = lineKey('essay', p.id, om)
        const s = studentsByIdEssay.get(p.studentId)
        const who = [p.studentKoreanName, p.studentName].filter(Boolean).join(' ')
          || (s ? studentLabel(s.name, s.koreanName) : '')
          || '학생'
        const state = lineState(key, om, who)
        if (state === 'hide') return null
        // 달러로 약정한 플랜은 금액도 달러다 — 원으로 찍으면 8,000을 8천원으로 읽는다
        return { id: key, label: `${who} · 원서에세이 (${line.index}/${line.count}월차)`, who, amount: line.amount, originMonth: om, received: state === 'received', currency: p.currency === 'USD' ? 'USD' : 'KRW' }
      }))
      .filter((x): x is DItem => x !== null)

    // 에세이 에디터(이원화): 본인이 진행한 에디터 미팅을 학생별 2개씩 짝 → 2번째 미팅이 있는 달에 청구(관리비와 동일 정확방식/소급).
    //   원서·에세이 플랜(÷12월)이 있는 학생은 제외 — 그건 별도 체계(컨설턴트+에디터 동일인 케이스)라 이중청구 방지.
    const planStudentIds = new Set(essayPlans.map(p => p.studentId))
    const editorDates = new Map<string, string[]>()
    for (const m of allEditorMeetings) {
      if (!m.meetingDate || planStudentIds.has(m.studentId)) continue
      if (consultantNameKey(m.editor || '') !== myKey) continue
      const arr = editorDates.get(m.studentId) || []
      arr.push(m.meetingDate)
      editorDates.set(m.studentId, arr)
    }
    const studentsById = new Map(allStudentsForEditor.map(s => [s.id, s]))
    const editorLines: DItem[] = []
    editorDates.forEach((dates, sid) => {
      const s = studentsById.get(sid)
      const who = s ? studentLabel(s.name, s.koreanName) : '학생'
      for (const om of carryMonths) {
        // 기간 분할 지급으로 덮인 달은 미팅 횟수 청구를 안 올린다 — 이중청구가 된다
        if (planCoversMonth(myPaymentPlans, effectiveName, om)) continue
        const pairs = pairsClosingInMonth(dates, om)
        pairs.forEach((pair, k) => {
          const key = lineKey('editor', `${sid}#${k + 1}`, om)
          const state = lineState(key, om, who)
          if (state === 'hide') return
          editorLines.push({
            id: key,
            // 관리비와 같은 표기 — 달은 칩과 인보이스 항목명이 붙이므로 라벨에 넣지
            // 않고, 같은 달에 짝이 둘일 때만 번호를 적는다
            label: `${who} · 에세이에디터${pairs.length > 1 ? ` (${k + 1}/${pairs.length})` : ''}`,
            who,
            amount: 0,
            originMonth: om,
            received: state === 'received',
            sourceDetail: pairDetail(pair),
          })
        })
      }
    })

    // ── 기간 분할 지급 — 인보이스설정에 걸어 둔 '총액 ÷ 개월' ──
    //   컨설턴트의 관리비와 달리 미팅 횟수와 무관하다. 맡은 양으로 총액이 먼저
    //   정해지고 그걸 나눠 받는 사람(에세이 에디터·단기 프리랜서)의 몫이다.
    const planLines: DItem[] = []
    for (const pp of plansFor(myPaymentPlans, effectiveName)) {
      for (const om of carryMonths) {
        const l = planLineForMonth(pp, om)
        if (!l) continue
        const what = pp.note || '기간 분할 지급'
        const key = lineKey('pplan', pp.id, om)
        const state = lineState(key, om, what)
        if (state === 'hide') continue
        planLines.push({
          id: key,
          label: `${what} (${l.index}/${l.count}월차)`,
          who: what,
          amount: l.amount,
          originMonth: om,
          received: state === 'received',
          currency: pp.currency,
        })
      }
    }

    // ── Mentor Support: 학습코칭(월 300,000/학생) + 전공별(회당·등급 단가) ──
    const mentorNameKey = (m: { koreanName?: string; englishName?: string }) => consultantNameKey(m.koreanName || m.englishName || '')
    const mentorsById = new Map(allMentors.map(m => [m.id, m]))
    const studentsById2 = new Map(allStudentsForEditor.map(s => [s.id, s]))
    const mentorLines: DItem[] = []
    // 학습코칭: 배정 시작월 <= 발행월 이면 그 달치 월정액 1건
    for (const a of allMentorAssignments) {
      const mt = mentorsById.get(a.mentorId || '')
      if (!mt || mt.type !== 'coaching') continue
      if (mentorNameKey(mt) !== myKey) continue
      const startMonth = (a.startDate || '').slice(0, 7)
      const s = studentsById2.get(a.studentId)
      const who = s ? studentLabel(s.name, s.koreanName) : '학생'
      for (const om of carryMonths) {
        if (startMonth && startMonth > om) continue
        const key = lineKey('coach', a.id, om)
        const state = lineState(key, om, who)
        if (state === 'hide') continue
        mentorLines.push({ id: key, label: `${who} · 학습코칭 (월정액)`, who, amount: COACHING_MONTHLY, originMonth: om, received: state === 'received' })
      }
    }
    // 전공별: 발행월에 진행된 세션마다 등급 단가 1건(회당)
    const asgById = new Map(allMentorAssignments.map(a => [a.id, a]))
    for (const sess of allMentorSessions) {
      const asg = asgById.get(sess.coachingId)
      const mentorId = sess.mentorId || asg?.mentorId
      const mt = mentorsById.get(mentorId || '')
      if (!mt || mt.type !== 'major') continue
      if (mentorNameKey(mt) !== myKey) continue
      const om = (sess.sessionDate || '').slice(0, 7)
      if (!carryMonths.includes(om)) continue
      const key = lineKey('sess', sess.id, om)
      const s = studentsById2.get(sess.studentId || asg?.studentId || '')
      const who = s ? studentLabel(s.name, s.koreanName) : '학생'
      const state = lineState(key, om, who)
      if (state === 'hide') continue
      mentorLines.push({ id: key, label: `${who} · ${majorTierLabel(mt.tier)} (${sess.sessionDate})`, who, amount: majorTierAmount(mt.tier), originMonth: om, received: state === 'received', sourceDetail: sess.comment })
    }

    return [...perSession, ...mgmt, ...essay, ...planLines, ...editorLines, ...mentorLines]
  }, [typeMatchesBoard, isIncentive, isBusinessBoard, linesByPerson, myName, issueMonth, byConsultant, incentiveStatus, paidCoveredKeys, paidCoverage, payeeName, essayPlans, allEditorMeetings, allStudentsForEditor, effectiveName, allMentors, allMentorAssignments, allMentorSessions, annualFees, mySessions, myPaymentPlans])

  /**
   * '합의로 지급 안 함' 으로 꺼 둔 줄은 청구 목록에서 뺀다.
   *
   * 지급완료로 찍어 치우지 않는다 — 돈이 나간 적이 없는데 지급 원장에 지급으로
   * 남으면 나중에 아무도 사실을 복원할 수 없다. 대신 목록 아래에 따로 보여 주고
   * 되돌릴 수 있게 둔다.
   */
  const waivedItems = useMemo(
    () => allDisplayItems.filter(d => incentiveStatus.get(d.id)?.waived === true),
    [allDisplayItems, incentiveStatus],
  )
  const displayItems = useMemo(
    () => allDisplayItems.filter(d => incentiveStatus.get(d.id)?.waived !== true),
    [allDisplayItems, incentiveStatus],
  )

  // 발행 대상 = 아직 지급완료 안 된 항목
  const issueItems = useMemo(() => displayItems.filter(d => !d.received).map(d => ({
    key: d.id,                      // 이 줄이 그 인보이스로 정산된다는 연결고리
    label: d.label, amount: d.amount, currency: d.currency,
    carried: !!d.originMonth && d.originMonth < issueMonth,
    originMonth: d.originMonth,
    sourceDetail: d.sourceDetail,   // 미팅 2건 일자 등 → 비고에 기록
  })), [displayItems, issueMonth])

  /**
   * 지금 화면의 청구 목록을 **우리 인보이스 양식 그대로** 내린다.
   *
   * 「양식 다운로드」는 빈 양식이라 내용이 없다. 표만 뽑아 주면 우리 양식이
   * 아니라 쓸 수가 없으므로, 발행 창이 쓰는 그 양식 파일에 똑같이 채운다.
   * 발행하지 않고 파일만 받는 것이라 인보이스로 저장되지는 않는다.
   */
  const downloadClaimList = useCallback(async () => {
    const unpaid = issueItems   // 미지급 줄 — 발행 창에 담기는 것과 같은 목록
    if (unpaid.length === 0) return
    // 통화가 섞이면 한 장에 못 담는다 — 발행 창과 같은 규칙이다
    const odd = unpaid.filter(r => r.currency && r.currency !== myFeeCurrency)
    if (odd.length > 0) {
      alert(
        `통화가 섞여 있어 한 장으로 못 만듭니다.\n\n`
        + `이 인보이스는 ${myFeeCurrency === 'USD' ? '달러(USD)' : '원(KRW)'} 기준인데, `
        + `아래 줄은 다릅니다.\n\n`
        + odd.slice(0, 5).map(r => `· ${r.label}`).join('\n')
        + (odd.length > 5 ? `\n… 외 ${odd.length - 5}건` : ''),
      )
      return
    }
    // 사업자번호·전화·계좌는 사람이 적는 칸이라 목록에 없다. 같은 사람의
    // 지난 인보이스에서 가져온다 — 없으면 빈칸으로 두고 받는 사람이 채운다.
    const prev = allInvoices
      .filter(v => (v.freelancerName === effectiveName || v.clientName === payeeName))
      .sort((a, b) => (b.invoiceDate || '').localeCompare(a.invoiceDate || ''))[0]
    const items = unpaid.map(r => ({
      itemName: r.carried ? `(${monthNum(r.originMonth)}월분) ${r.label}` : r.label,
      quantity: 1,
      unitPrice: r.amount,
      supplyAmount: r.amount,
      remark: [
        r.sourceDetail || '',
        r.carried ? `${monthNum(r.originMonth)}월 발생 · ${monthsBetween(r.originMonth, issueMonth)}개월 이월(소급)` : '',
      ].filter(Boolean).join(' · ') || null,
    }))
    const draft = {
      ...(prev || {}),
      id: '',
      invoiceDate: new Date().toISOString().slice(0, 10),
      invoiceMonth: issueMonth,
      freelancerName: effectiveName,
      clientName: payeeDiffers ? payeeName : (prev?.clientName || effectiveName),
      freelancerEmail: user?.email || '',
      clientEmail: prev?.clientEmail || user?.email || '',
      residentNumber: prev?.residentNumber || '',
      phone: prev?.phone || '',
      bankAccount: prev?.bankAccount || '',
      currency: myFeeCurrency,
      accountRegion: partnerAccountRegion,
      totalAmount: items.reduce((sum, it) => sum + (it.supplyAmount || 0), 0),
    } as unknown as FreelancerInvoice
    try {
      if (partnerAccountRegion === 'overseas') await downloadOverseasInvoiceExcel(draft, items)
      else if (isBusinessBoard) await downloadPartnerBusinessExcel(draft, items)
      else await downloadFreelancerFormExcel(draft, items, 'individual')
    } catch (e) {
      alert(e instanceof Error ? e.message : '다운로드에 실패했습니다.')
    }
  }, [issueItems, issueMonth, effectiveName, myFeeCurrency, allInvoices,
      payeeName, payeeDiffers, partnerAccountRegion, isBusinessBoard, user])

  /**
   * 정산월 규칙으로 내려간 줄.
   *
   * 옛 인보이스에는 줄 단위 연결(covered_incentive_keys)이 없어, 정산월 전체를
   * 덮는 수밖에 없다. 그런데 그 인보이스가 지급된 뒤에 새로 생긴 줄 — 수수료
   * 대상을 뒤늦게 채운 건 같은 것 — 까지 '이미 받은 것'으로 묶여 내려간다.
   * 조용히 사라지면 못 받은 돈이 그대로 없어지므로, 지우지 않고 보여 준다.
   */
  const monthCoveredLines = useMemo(() => {
    if (!isIncentive) return []
    const coveredIncentive = (om: string, label: string) =>
      slotCoversLine(paidCoverage.get(invoicePersonKey(effectiveName))?.get(`incentive:${om}`), label)
      || slotCoversLine(paidCoverage.get(invoicePersonKey(payeeName))?.get(`incentive:${om}`), label)
    return (linesByPerson.get(myName) || [])
      .filter(l => l.month <= issueMonth && !paidCoveredKeys.has(l.id) && coveredIncentive(l.month, l.label))
      .sort((a, b) => a.month.localeCompare(b.month))
  }, [isIncentive, linesByPerson, myName, issueMonth, paidCoveredKeys, paidCoverage, effectiveName, payeeName])

  /**
   * 제출·승인만 되고 아직 지급 안 된 인보이스로 내려간 줄.
   *
   * 청구 목록에서는 빼야 두 번 청구하지 않는다. 그런데 그냥 사라지면 '못 받은
   * 돈이 없어졌다' 로 보여, 오늘처럼 줄마다 손으로 지급완료를 찍게 된다.
   * 빼되, 얼마가 지급 대기인지는 따로 보여 준다.
   */
  const pendingCoveredLines = useMemo(() => {
    if (!isIncentive) return []
    const pendingIncentive = (key: string, om: string, label: string) =>
      slotPendingCoversLine(paidCoverage.get(invoicePersonKey(effectiveName))?.get(`incentive:${om}`), key, label)
      || slotPendingCoversLine(paidCoverage.get(invoicePersonKey(payeeName))?.get(`incentive:${om}`), key, label)
    return (linesByPerson.get(myName) || [])
      .filter(l => l.month <= issueMonth && !paidCoveredKeys.has(l.id) && pendingIncentive(l.id, l.month, l.label))
      .sort((a, b) => a.month.localeCompare(b.month))
  }, [isIncentive, linesByPerson, myName, issueMonth, paidCoveredKeys, paidCoverage, effectiveName, payeeName])

  /** 줄이 아니라 사람을 센다 — 소급으로 한 학생이 여러 줄이 되기 때문. */
  const studentCount = useMemo(
    () => new Set(displayItems.map(d => d.who).filter(Boolean)).size,
    [displayItems],
  )

  // 이월(원래 달 < 현재 달) 미수령만 보기 필터
  const [agedOnly, setAgedOnly] = useState(false)
  const renderedItems = useMemo(
    () => agedOnly ? displayItems.filter(d => !d.received && !!d.originMonth && d.originMonth < issueMonth) : displayItems,
    [agedOnly, displayItems, issueMonth],
  )

  /**
   * 같은 학생 줄을 한 줄에 모은다.
   *
   * 종전에는 '오아진 1회차' 와 '오아진 2회차' 가 목록 양 끝에 떨어져 있어, 그 달에
   * 몇 번 봤는지 알려면 눈으로 세어야 했다. 이름을 앞에 한 번만 적고 회차를 옆에
   * 늘어놓으면 1·2·3회차가 한눈에 들어온다.
   *
   * who 가 없는 줄(세일즈 인센티브)은 묶지 않고 종전처럼 그대로 늘어놓는다.
   */
  const groupedItems = useMemo(() => {
    const named = new Map<string, DItem[]>()
    const plain: DItem[] = []
    for (const r of renderedItems) {
      if (!r.who) { plain.push(r); continue }
      const arr = named.get(r.who) || []
      arr.push(r)
      named.set(r.who, arr)
    }
    const groups: [string | null, DItem[]][] = [...named.entries()]
      .sort((a, b) => a[0].localeCompare(b[0], 'ko'))
    if (plain.length) groups.push([null, plain])
    return groups
  }, [renderedItems])

  /**
   * 수령완료 표시 권한 — 재무담당(account)과 관리자(대표·부대표).
   *
   * 종전에는 account 뿐이었다. 그래서 admin 인 대표·부대표는 목록은 보면서도
   * 지급을 끝낸 줄을 끌 방법이 없었고, 지급이 끝난 8·9월분이 소급으로 계속
   * 올라왔다. 인보이스설정과 같은 권한 묶음으로 맞춘다.
   *
   * 컨설턴트 본인은 여전히 제 줄을 끌 수 없다 — 받지도 않고 받은 것으로 찍으면
   * 그대로 지급에서 빠진다.
   */
  const canToggleReceived = canManageInvoiceSettings(user)
  const toggleReceived = (id: string, currentlyReceived: boolean) => {
    if (!canToggleReceived) return
    setIncentiveReceived.mutate({ key: id, received: !currentlyReceived, month: issueMonth })
  }

  /**
   * '합의로 지급 안 함'.
   *
   * 지급완료로 찍어 치우면 안 되는 줄이 있다 — 돈이 나간 적이 없는데 지급 원장에
   * 지급으로 남으면 나중에 사실을 복원할 수 없고, 왜 안 줬는지도 안 남는다.
   * 켜 두면 줄을 눌렀을 때 사유를 묻고 제외로 꺼 둔다.
   */
  const [waiveMode, setWaiveMode] = useState(false)
  const waiveLine = (id: string, label: string) => {
    if (!canToggleReceived) return
    const reason = window.prompt(`'${label}' 을 합의로 지급하지 않습니다.\n\n사유를 적어 주세요 (목록에 함께 남습니다).`, '')
    if (reason === null) return
    setIncentiveWaived.mutate({ key: id, waived: true, reason: reason.trim() })
  }
  const unwaiveLine = (id: string) => {
    if (!canToggleReceived) return
    setIncentiveWaived.mutate({ key: id, waived: false })
  }

  // 밀린 지난 달 치
  const agedItems = useMemo(
    () => displayItems.filter(d => !d.received && !!d.originMonth && d.originMonth < issueMonth),
    [displayItems, issueMonth],
  )

  /**
   * 밀린 달마다 '왜 아직 안 내려갔는지'.
   *
   * 지급은 받았는데 줄이 계속 올라오는 일이 있었다. 원인은 인보이스가 반려된 채
   * 남아 있던 것이었는데, 이 게시판에는 반려 사실이 전혀 안 보여 알 길이 없었다.
   * 목록이 인보이스를 보고 정리되는 이상, 그 인보이스가 어떤 상태인지도 같은
   * 자리에 보여야 한다.
   */

  // "인보이스 발행" — open the form pre-filled with this month's source lines.
  const openIssueInvoice = () => {
    if (!canEdit) return
    // 인보이스 한 장은 한 통화다. 원 인보이스에 달러 줄이 섞이면 8,000달러가
    // 8,000원으로 찍혀 나간다 — 열기 전에 막는다.
    const odd = issueItems.filter(r => r.currency && r.currency !== myFeeCurrency)
    if (odd.length > 0) {
      alert(
        `통화가 맞지 않는 줄이 ${odd.length}건 있습니다.\n\n` +
        `이 인보이스는 ${myFeeCurrency === 'USD' ? '달러(USD)' : '원(KRW)'}로 열립니다. ` +
        `아래 줄은 ${myFeeCurrency === 'USD' ? '원(KRW)' : '달러(USD)'}로 약정돼 있습니다.\n\n` +
        odd.slice(0, 5).map(r => `· ${r.label}`).join('\n') +
        (odd.length > 5 ? `\n… 외 ${odd.length - 5}건` : '') +
        '\n\n「인보이스설정」에서 이 분의 인보이스 통화를 맞추거나, 원서·에세이 플랜의 통화를 고쳐 주세요.',
      )
      return
    }
    const initial: ParsedInvoice = {
      invoiceDate: new Date().toISOString().slice(0, 10),
      invoiceMonth: issueMonth,   // 라벨(정산월)을 항목 계산에 쓴 정산월과 일치시킴
      residentNumber: '', phone: '', email: user?.email || '', bankAccount: '',
      items: issueItems.length
        ? issueItems.map(r => ({
            itemName: r.carried ? `(${monthNum(r.originMonth)}월분) ${r.label}` : r.label,
            quantity: 1,
            unitPrice: r.amount,
            remark: [
              r.sourceDetail || '',
              r.carried ? `${monthNum(r.originMonth)}월 발생 · ${monthsBetween(r.originMonth, issueMonth)}개월 이월(소급)` : '',
            ].filter(Boolean).join(' · '),
            // 어느 미지급 줄에서 온 항목인지 붙여 둔다 — 저장할 때 이 키만 covered 로 적는다
            incentiveKey: r.key,
          }))
        : [emptyItem()],
    }
    initial.accountRegion = partnerAccountRegion   // 파트너 계좌구분(국내/해외) 기본 반영
    // 연 관리비를 달러로 정한 사람은 인보이스도 달러로 연다(인보이스설정의 통화)
    initial.currency = myFeeCurrency
    // 받는 사람이 따로 지정돼 있으면 수령인 칸을 미리 채운다 — 손으로 고쳐 쓰다 보면
    // 이번처럼 '누구 관리비가 누구 이름으로 나갔나' 가 흐려진다
    if (payeeDiffers) initial.name = payeeName
    setEditInvoice(undefined)
    setManualEntry(false)
    setUploadedData(initial)
    // 이 인보이스가 어느 줄들을 정산하는지 함께 저장한다. 그래야 재무가 지급완료
    // (paid_date)를 찍는 순간 그 줄들이 저절로 목록에서 빠진다 — 줄마다 따로
    // 눌러 끌 필요가 없다. 종전에는 이 연결고리를 버려서, 지급을 끝낸 달이
    // 소급으로 영영 다시 올라왔다.
    setIssueKeys(issueItems.map(r => r.key))
    setFormOpen(true)
  }

  // Partner 개인: open a blank manual form (add items freely)
  const openManualInvoice = () => {
    if (!canEdit) return
    setManualEntry(true)
    setEditInvoice(undefined)
    setUploadedData({
      invoiceDate: new Date().toISOString().slice(0, 10),
      residentNumber: '', phone: '', email: user?.email || '', bankAccount: '',
      accountRegion: partnerAccountRegion,
      currency: myFeeCurrency,
      items: [emptyItem()],
    })
    setIssueKeys([])        // 수기 입력은 자동청구 줄과 무관하다
    setFormOpen(true)
  }

  // 엑셀 업로드 → 파싱 → 검토용 폼 열기 (사업자 / 프리랜서 개인 공용)
  const handleExcelUpload = async (file: File, parser: (f: File) => Promise<ParsedInvoice>) => {
    if (!canEdit) return
    setUploadError(undefined)
    setUploading(true)
    setManualEntry(true)
    try {
      const parsed = await parser(file)
      setEditInvoice(undefined)
      setUploadedData(parsed)
      setIssueKeys([])      // 업로드한 양식도 자동청구 줄과 무관하다
      setFormOpen(true)
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : '엑셀을 읽지 못했습니다.')
    } finally {
      setUploading(false)
    }
  }

  const listActions = (
        <div className="flex items-center gap-2 justify-end">
          {isAccounting && (
            <Button variant="outline" size="sm" className="gap-1.5" onClick={handleExport} disabled={exporting || filtered.length === 0}>
              {exporting ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
              {t('fInvoice.exportExcel')}
            </Button>
          )}
        </div>
  )

  const listView = (
    <div className="space-y-6">
      {listActions}

      {/* Filters */}
      <div className="flex items-center gap-3 flex-wrap">
        {isAccounting && (
          <Select value={selectedMonth} onValueChange={v => v && setSelectedMonth(v)}>
            <SelectTrigger className="w-40 h-9">
              <span>{selectedMonth === 'all' ? t('fInvoice.all') : selectedMonth}</span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('fInvoice.all')}</SelectItem>
              {monthOptions.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
            </SelectContent>
          </Select>
        )}

        <Select value={statusFilter} onValueChange={v => v && setStatusFilter(v)}>
          <SelectTrigger className="w-32 h-9">
            <span>{statusFilter === 'all' ? t('fInvoice.all') : t(STATUS_LABELS[statusFilter])}</span>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('fInvoice.all')}</SelectItem>
            <SelectItem value="submitted">{t('fInvoice.statusSubmitted')}</SelectItem>
            <SelectItem value="approved">{t('fInvoice.statusApproved')}</SelectItem>
            <SelectItem value="rejected">{t('fInvoice.statusRejected')}</SelectItem>
          </SelectContent>
        </Select>

        {isAccounting && (
          <Select value={search || 'all'} onValueChange={v => setSearch(!v || v === 'all' ? '' : v)}>
            <SelectTrigger className="w-48 h-9">
              <span className="truncate">{search || '전체 지급 대상자'}</span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">전체 지급 대상자</SelectItem>
              {nameOptions.map(n => <SelectItem key={n} value={n}>{n}</SelectItem>)}
            </SelectContent>
          </Select>
        )}

        <div className="ml-auto text-sm font-medium">
          {filtered.length} {t('fInvoice.count')}
          {Object.entries(grandTotals).map(([c, v]) => (
            <span key={c}> · {money(v, c as InvoiceCurrency)}</span>
          ))}
        </div>
      </div>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground text-sm">{t('fInvoice.noInvoices')}</div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="text-xs">
                  {isAccounting && <TableHead>{t('fInvoice.freelancer')}</TableHead>}
                  <TableHead>{t('fInvoice.month')}</TableHead>
                  <TableHead>{t('fInvoice.date')}</TableHead>
                  <TableHead className="text-right">{t('fInvoice.totalAmount')}</TableHead>
                  <TableHead>{t('fInvoice.bankAccount')}</TableHead>
                  <TableHead>{t('fInvoice.status')}</TableHead>
                  <TableHead className="w-24"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map(inv => (
                  <TableRow key={inv.id} className="cursor-pointer hover:bg-muted/50" onClick={() => setDetailInvoice(inv)}>
                    {isAccounting && (
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-1.5">
                          <span>{invoiceDisplayName(inv)}</span>
                          {/* 개인/사업자 파트너 게시판은 프리랜서·파트너 두 출처가 섞이므로 표시 */}
                          {(isIndividualBoard || isBusinessBoard) && (
                            <Badge variant="outline" className={`text-[10px] ${
                              (inv.kind || '').startsWith('partner') ? 'border-amber-200 text-amber-700' : 'border-gray-200 text-gray-500'
                            }`}>
                              {(inv.kind || '').startsWith('partner') ? '파트너' : '프리랜서'}
                            </Badge>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground">{inv.freelancerEmail}</div>
                      </TableCell>
                    )}
                    <TableCell>{inv.invoiceMonth}</TableCell>
                    <TableCell>{inv.invoiceDate}</TableCell>
                    <TableCell className="text-right font-medium">{money(inv.totalAmount, inv.currency)}</TableCell>
                    <TableCell className="text-sm text-muted-foreground max-w-[200px] truncate">{inv.bankAccount}</TableCell>
                    <TableCell>
                      <Badge className={`text-[11px] ${STATUS_COLORS[inv.status]}`}>{t(STATUS_LABELS[inv.status])}</Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                        <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => setDetailInvoice(inv)}>
                          <Eye className="size-3.5" />
                        </Button>
                        {/* Edit: own invoice (any non-approved) or admin (non-approved only) */}
                        {canEdit && (inv.freelancerId === user?.id || isAccounting) && inv.status !== 'approved' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 w-7 p-0"
                            onClick={() => { if (!canEdit) return; setEditInvoice(inv); setIssueKeys([]); setFormOpen(true) }}
                          >
                            <FileText className="size-3.5" />
                          </Button>
                        )}
                        {/* Delete: admin always, freelancer only if not approved */}
                        {canEdit && (isAccounting || (inv.freelancerId === user?.id && inv.status !== 'approved')) && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 w-7 p-0 text-red-400 hover:text-red-600"
                            disabled={deleteInvoice.isPending}
                            onClick={async () => {
                              if (!canEdit) return
                              const isApproved = inv.status === 'approved'
                              const confirmMsg = isApproved
                                ? t('fInvoice.deleteApprovedConfirm', {
                                    name: invoiceDisplayName(inv),
                                    amount: money(inv.totalAmount, inv.currency),
                                  })
                                : t('fInvoice.deleteConfirm')
                              if (confirm(confirmMsg)) {
                                await deleteInvoice.mutateAsync(inv.id)
                              }
                            }}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )

  // Creation panel varies: auto issue / manual add / business Excel upload
  //
  // 사업자도 개인과 똑같이 자동 집계(이 달 청구 가능한 학생)를 쓴다.
  // 예전에는 사업자면 엑셀 제출만 되게 막아 두어, 개인 화면에서 대상을 눈으로
  // 확인한 뒤 엑셀에 손으로 옮겨 적어야 했다. 계산은 같은데 발행자 정보만
  // 사업자등록번호로 바뀌는 것이라 나눌 이유가 없다.
  // 수기 발행 툴바(양식 다운로드 · 업로드 · 직접 입력) — 개인/사업자 파트너 공용
  const manualToolbar = (downloadTpl: () => Promise<void>, parser: (f: File) => Promise<ParsedInvoice>) => (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" className="gap-1.5" onClick={() => downloadTpl().catch(() => setUploadError('양식 다운로드에 실패했습니다.'))}>
        <Download className="size-4" />양식 다운로드
      </Button>
      {canEdit && (
        <label>
          <input
            type="file"
            accept=".xlsx"
            className="hidden"
            onChange={e => { const f = e.target.files?.[0]; if (f) handleExcelUpload(f, parser); e.target.value = '' }}
          />
          <span className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-md border text-sm cursor-pointer hover:bg-gray-50 ${uploading ? 'opacity-60 pointer-events-none' : ''}`}>
            {uploading ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}양식 업로드
          </span>
        </label>
      )}
      {canEdit && (
        <Button variant="ghost" className="gap-1.5" onClick={openManualInvoice}>
          <Plus className="size-4" />직접 입력
        </Button>
      )}
    </div>
  )

  // 사업자 파트너 수기 발행 카드 (자동청구 패널과 함께 표시)
  const businessManualCard = (
    <Card>
      <CardContent className="p-4 space-y-3">
        <div className="text-sm font-medium">사업자 파트너 — 파트너사 인보이스 양식 업로드 또는 직접 입력 (대리 발행)</div>
        <p className="text-[12px] text-muted-foreground">
          ① 양식을 내려받아 <b>사업자명·사업자등록번호·계좌·품목</b>을 작성한 뒤 ② 업로드하면 그 정보로 인보이스 폼이 열립니다. · 또는 ‘직접 입력’으로 수기 작성. (기존 프리랜서 사업자 + 파트너사 사업자 통합)
        </p>
        {manualToolbar(downloadPartnerBusinessTemplate, parseBusinessInvoice)}
        {uploadError && <p className="text-xs text-red-500">{uploadError}</p>}
      </CardContent>
    </Card>
  )

  const creationPanel = (
    <>
      <div className="flex items-end gap-3 flex-wrap">
        <div>
          <Label className="text-xs">정산월</Label>
          <Select value={issueMonth} onValueChange={v => v && setSelectedMonth(v)}>
            <SelectTrigger className="h-9 w-40"><span>{issueMonth}</span></SelectTrigger>
            <SelectContent>{monthOptions.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {isManager && (
          <div>
            <Label className="text-xs">미리보기 대상</Label>
            <Select value={previewName || '__self__'} onValueChange={v => setPreviewName(v && v !== '__self__' ? v : '')}>
              <SelectTrigger className="h-9 w-44"><span>{previewName || '나 (본인)'}</span></SelectTrigger>
              <SelectContent>
                <SelectItem value="__self__">나 (본인)</SelectItem>
                {previewNameOptions.map(n => <SelectItem key={n} value={n}>{n}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}
        {/* 몇 건이 담기는지 버튼에 적는다 — '한 건씩 따로 발행해야 하는 줄 알았다' 는
            오해가 있었다. 한 번 누르면 미지급 줄이 한 장에 전부 들어간다. */}
        {canEdit && (
          <Button className="gap-1.5" onClick={openIssueInvoice} disabled={issueItems.length === 0 || previewingOther}>
            <Plus className="size-4" />
            인보이스 발행{issueItems.length > 0 ? ` (${issueItems.length}건 한 장에)` : ''}
          </Button>
        )}
        {/* 지금 목록 그대로 엑셀로. 「양식 다운로드」는 빈 양식이라 내용이 없다.
            발행 전에 금액을 확인하거나 다른 자료와 맞춰 볼 때 쓴다.
            대표·부대표·재무이사만 — 남의 지급 내역이 통째로 담기는 파일이다. */}
        {canManageInvoiceSettings(user) && (
          <Button
            variant="outline"
            className="gap-1.5"
            onClick={downloadClaimList}
            // 미리보기 중에도 받을 수 있다 — 재무가 각 사람 몫을 뽑아 보는 자리다.
            // 발행과 달리 저장되는 게 없어서 남의 이름으로 발행될 일은 없다.
            disabled={issueItems.length === 0}
            title="지금 보이는 청구 목록을 우리 인보이스 양식으로 내려받습니다 (발행 아님)"
          >
            <Download className="size-4" />
            엑셀 다운로드{issueItems.length > 0 ? ` (${issueItems.length}건)` : ''}
          </Button>
        )}
        {previewingOther && (
          <p className="text-[12px] text-amber-600 self-center">👁 {previewName} 미리보기 중 — 발행하려면 대상을 ‘나’로 바꾸세요</p>
        )}
        {/* 연 관리비·발행유형·계좌구분은 인보이스설정 한 곳에서 본다.
            이 자리에 두면 미리보기 대상을 한 사람씩 바꿔 가며 봐야 하고,
            사업자 파트너인 사람의 연 관리비를 개인 게시판에서 다루는 꼴이 된다. */}
        {(isIndividualBoard || isBusinessBoard) && canManageInvoiceSettings(user) && (
          <Link to="/invoices/settings" className="self-end pb-2 text-xs font-medium text-blue-600 hover:underline">
            인보이스설정
          </Link>
        )}
      </div>
      {/* 발행유형이 이 게시판과 안 맞으면 안내 (반대 게시판에서 발행) */}
      {(isIndividualBoard || isBusinessBoard) && !typeMatchesBoard && (
        <p className="text-[12px] text-amber-600">
          {effectiveName}님은 <b>{partnerType === 'business' ? '사업자' : '개인'} 파트너</b>로 지정되어 있어, 자동 청구는 <b>{partnerType === 'business' ? '사업자 파트너' : '개인 파트너'}</b> 게시판에 표시됩니다.
        </p>
      )}

      <Card>
        <CardContent className="p-4 space-y-2">
          <div className="text-sm flex items-center gap-2 flex-wrap">
            <span>
              <b>{issueMonth}</b> {isIncentive ? '정산 대상 인센티브' : '청구 가능'}{' '}
              {isIncentive ? (
                <><span className="font-bold text-emerald-600">{displayItems.length}</span>건</>
              ) : (
                // 줄 수와 학생 수는 다르다. 한 학생이 여러 달 치로 여러 줄이 되기 때문에,
                // 줄 수를 '명'으로 세면 학생이 실제보다 몇 배로 부풀려 보인다.
                <>
                  학생 <span className="font-bold text-emerald-600">{studentCount}</span>명
                  {' · '}<span className="font-bold text-emerald-600">{displayItems.length}</span>건
                </>
              )}
            </span>
            {/* 지급완료 집계와 이월 필터는 두 게시판 모두에 둔다 — 관리비 쪽에도
                소급이 걸려 있으므로 어느 달이 밀렸는지 같은 방식으로 봐야 한다. */}
            <span className="text-muted-foreground">· 지급완료 {displayItems.filter(d => d.received).length} / 미지급 {displayItems.filter(d => !d.received).length}</span>
            {agedItems.length > 0 && (
              <button type="button" onClick={() => setAgedOnly(v => !v)}
                className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${agedOnly ? 'bg-amber-500 border-amber-500 text-white' : 'bg-amber-50 border-amber-300 text-amber-700 hover:bg-amber-100'}`}>
                이월 미지급 {agedItems.length}건{agedOnly ? ' ✕' : ''}
              </button>
            )}
            {canToggleReceived && (
              <button
                type="button"
                onClick={() => setWaiveMode(v => !v)}
                title="돈이 나가지 않는 줄을 '합의로 지급 안 함' 으로 뺍니다. 지급완료로 찍는 것과 다릅니다."
                className={`ml-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${waiveMode ? 'bg-slate-700 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-600 hover:bg-slate-100'}`}>
                합의 제외 지정{waiveMode ? ' ✕' : ''}
              </button>
            )}
            {!isIncentive && <span className="text-muted-foreground"> · 관리비: 미팅리포트 2회 완료 학생(원서·에세이 신청 학생 제외) · 원서·에세이: 시작월~12월 매월 자동(금액 자동)</span>}
          </div>
          {waiveMode && (
            <p className="mb-1.5 rounded border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] text-slate-700">
              제외할 줄을 누르세요. 사유를 적어 두면 아래 「합의 제외」에 사유와 함께 남고, 언제든 되돌릴 수 있습니다.
            </p>
          )}
          {renderedItems.length === 0 ? (
            <p className="text-sm text-muted-foreground">{agedOnly ? '이월된 미지급 건이 없습니다.' : (isIncentive ? '이 달에 정산할(수금 완료) 세일즈 인센티브가 없습니다.' : '이 달에 조건을 충족한 학생이 없습니다. (미팅리포트 2회 업로드 필요)')}</p>
          ) : (
            <div className="space-y-1.5">
              {groupedItems.map(([who, items]) => (
                <div key={who ?? '_'} className="flex flex-wrap items-center gap-1.5">
                  {who && (
                    <>
                      <span className="text-xs font-medium">{who}</span>
                      {items.length > 1 && (
                        <span className="rounded bg-muted px-1.5 text-[10px] font-medium text-muted-foreground">
                          {items.length}회
                        </span>
                      )}
                    </>
                  )}
                  {items.map((r) => {
                    const carried = !!r.originMonth && r.originMonth < issueMonth
                    const delay = carried ? monthsBetween(r.originMonth, issueMonth) : 0
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => waiveMode ? waiveLine(r.id, r.label) : toggleReceived(r.id, r.received)}
                        disabled={!canToggleReceived}
                        title={`${r.label}\n${r.sourceDetail || ''}\n${!canToggleReceived ? '지급 여부는 대표·부대표·재무이사만 변경할 수 있습니다' : waiveMode ? '클릭하면 합의로 지급 안 함으로 뺍니다' : (r.received ? '지급완료 — 클릭하면 미지급으로 되돌립니다' : '클릭하면 이 달 지급완료로 표시됩니다')}`}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors ${canToggleReceived ? 'cursor-pointer' : 'cursor-default'} ${
                          r.received
                            ? 'bg-emerald-500 border-emerald-500 text-white'
                            : carried
                              ? 'bg-amber-50 border-amber-300 text-amber-800 hover:border-emerald-400'
                              : 'bg-white border-gray-300 text-gray-700 hover:border-emerald-400 hover:bg-emerald-50'
                        }`}
                      >
                        {r.received && <CheckCircle2 className="size-3" />}
                        {/* 관리비 줄은 금액이 0이다 — 단가를 발행할 때 손으로 적기 때문에 ₩0 을 붙이면 안 된다 */}
                        <span>{who ? lineShortLabel(r) : r.label}{r.amount > 0 ? ` · ${money(r.amount, r.currency || myFeeCurrency)}` : ''}</span>
                        {/* 소급이 해를 넘기면 '12월분' 만으로는 어느 해인지 모른다 */}
                        {carried && <span className={`text-[10px] font-medium ${r.received ? 'text-emerald-100' : 'text-amber-600'}`}>({monthLabelKo(r.originMonth, issueMonth)}분{delay > 0 ? ` · ${delay}개월 이월` : ''})</span>}
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
          )}
          {/* 합의로 지급하지 않기로 한 줄 — 지급완료로 찍어 치우지 않고 여기 남긴다.
              사유와 함께 보이고, 언제든 되돌릴 수 있다. */}
          {waivedItems.length > 0 && (
            <details className="mt-1 rounded-md border border-slate-200 bg-slate-50/60 p-2">
              <summary className="cursor-pointer text-[11px] font-medium text-slate-700">
                합의 제외 {waivedItems.length}건 — 지급하지 않기로 한 줄
              </summary>
              <ul className="mt-1.5 space-y-1">
                {waivedItems.map(d => (
                  <li key={d.id} className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                    <span className="line-through">{d.label}</span>
                    {d.amount > 0 && <span className="line-through tabular-nums">{formatKRW(d.amount)}</span>}
                    {d.originMonth && <span className="text-slate-400">({monthNum(d.originMonth)}월분)</span>}
                    {incentiveStatus.get(d.id)?.waivedReason && (
                      <span className="rounded bg-white px-1.5 py-0.5 text-slate-500">
                        사유: {incentiveStatus.get(d.id)?.waivedReason}
                      </span>
                    )}
                    {canToggleReceived && (
                      <button
                        type="button"
                        onClick={() => unwaiveLine(d.id)}
                        className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-slate-600 hover:bg-slate-100">
                        되돌리기
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {/* 두 게시판의 설명을 같게 둔다 — 종전에는 관리비 쪽에 이월·지급완료 이야기가
              아예 없었고, 줄을 끌 버튼도 없어서 지급을 끝낸 달이 영영 올라왔다. */}
          <p className="text-[11px] text-muted-foreground">
            <b>이 목록은 지급 원장을 보고 저절로 정리됩니다</b> — 그 사람의 그 정산월 인보이스가 <b>지급완료</b>
            (지급일 기록)이거나 <b>이미 제출·승인</b>돼 지급만 남았으면 그 줄은 올라오지 않습니다.
            줄마다 따로 누르지 않아도 됩니다.
            {' '}줄을 직접 누르는 것은 <b>인보이스 없이 현금으로 지급한 건</b>이나 <b>쪼개 지급해 일부만 끝난 달</b>을
            맞출 때 쓰세요 (대표·부대표·재무이사{canToggleReceived ? '' : ' — 현재 계정은 조회만 가능'}).
            {' '}미지급 건은 최근 {CARRY_OVER_MONTHS}개월까지 (원래 달) 태그를 달고 함께 올라옵니다.
            {isIncentive
              ? ' "인보이스 발행"은 미지급 건을 이름·금액에 채웁니다.'
              : ' "인보이스 발행"을 누르면 위 항목이 채워진 폼이 열립니다. 여러 건 발행할 수 있습니다.'}
          </p>
          {/* 정산월 규칙으로 내려간 줄 — 그 인보이스에 실제로 담겼는지는 옛 인보이스에서
              알 수 없다. 조용히 지우지 않고 여기 남겨, 빠진 게 있으면 눈에 띄게 한다. */}
          {isIncentive && monthCoveredLines.length > 0 && (
            <details className="mt-1 rounded-md border border-amber-200 bg-amber-50/50 p-2">
              <summary className="cursor-pointer text-xs font-medium text-amber-800 select-none">
                ⚠️ 지급완료 인보이스로 내려간 줄 {monthCoveredLines.length}건 · {formatKRW(monthCoveredLines.reduce((s, l) => s + l.amount, 0))} — 확인해 보세요
              </summary>
              <div className="mt-2 divide-y divide-amber-200/70">
                {monthCoveredLines.map(l => (
                  <div key={l.id} className="flex items-start gap-3 py-1.5 text-xs">
                    <span className="w-16 shrink-0 text-amber-700">{monthLabelKo(l.month, issueMonth)}분</span>
                    <span className="flex-1 truncate" title={l.label}>{l.label}</span>
                    <span className="tabular-nums shrink-0">{formatKRW(l.amount)}</span>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-amber-800">
                그 달 인보이스가 <b>지급완료</b>라서 내렸습니다. 다만 옛 인보이스에는 줄 단위 기록이 없어
                <b> 이 줄들이 실제로 그 인보이스에 담겼는지는 알 수 없습니다</b> — 정산이 끝난 뒤에 수수료 대상을
                채운 건이라면 아직 못 받으신 돈입니다. 인보이스 상세에서 항목을 대조해 보시고, 빠져 있으면
                <b> 직접 입력</b>으로 그 건만 따로 발행하세요.
              </p>
            </details>
          )}
          {/* 제출·승인만 된 인보이스로 내려간 줄 — 이미 청구한 돈이라 목록에서는 빼지만,
              그냥 사라지면 '못 받은 돈이 없어졌다' 로 보인다. 얼마가 대기 중인지 남긴다. */}
          {isIncentive && pendingCoveredLines.length > 0 && (
            <details className="mt-1 rounded-md border border-sky-200 bg-sky-50/50 p-2">
              <summary className="cursor-pointer text-xs font-medium text-sky-800 select-none">
                🧾 이미 청구함 · 지급 대기 {pendingCoveredLines.length}건 · {formatKRW(pendingCoveredLines.reduce((s, l) => s + l.amount, 0))}
              </summary>
              <div className="mt-2 divide-y divide-sky-200/70">
                {pendingCoveredLines.map(l => (
                  <div key={l.id} className="flex items-start gap-3 py-1.5 text-xs">
                    <span className="w-16 shrink-0 text-sky-700">{monthLabelKo(l.month, issueMonth)}분</span>
                    <span className="flex-1 truncate" title={l.label}>{l.label}</span>
                    <span className="tabular-nums shrink-0">{formatKRW(l.amount)}</span>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-sky-800">
                이 줄들은 <b>이미 인보이스로 제출·승인</b>됐고 지급만 남았습니다. 그래서 이번 달 청구에서는
                뺐습니다 — 다시 넣으면 <b>같은 돈을 두 번 청구</b>하게 됩니다. 지급이 늦어지고 있다면 재무에
                확인하세요. 인보이스가 <b>지급완료</b>로 바뀌면 이 칸도 사라집니다.
              </p>
            </details>
          )}
          {isIncentive && displayItems.length > 0 && (
            <details className="mt-1 rounded-md border bg-muted/20 p-2">
              <summary className="cursor-pointer text-xs font-medium text-muted-foreground select-none">🔎 원천 상세 보기 (진단용) — 각 인센티브가 어디서 나왔는지</summary>
              <div className="mt-2 divide-y">
                {displayItems.map(d => (
                  <div key={d.id} className="flex items-start gap-3 py-1.5 text-xs">
                    <span className="font-medium w-44 shrink-0 truncate">{d.label}</span>
                    <span className="tabular-nums w-20 shrink-0 text-right">{formatKRW(d.amount)}</span>
                    <span className="text-muted-foreground flex-1 break-all">{d.sourceDetail || '(원천 정보 없음)'}</span>
                  </div>
                ))}
              </div>
            </details>
          )}
        </CardContent>
      </Card>

      {/* 자동 반영 대상이 아닌 개인 파트너 — 양식 업로드 또는 직접 입력.
          (기존 프리랜서 개인 + 파트너 개인 통합. 사업자는 사업자 파트너 게시판에서.) */}
      {isIndividualBoard && (
        <Card>
          <CardContent className="p-4 space-y-3">
            <div className="text-sm font-medium">위 목록에 없는 개인 파트너 — 양식 업로드 또는 직접 입력 (대리 발행)</div>
            <p className="text-[12px] text-muted-foreground">
              자동 반영 대상이 아닌 개인 파트너는 ① 양식을 내려받아 <b>성명·주민등록번호·계좌·품목</b>을 작성한 뒤 ② 업로드하거나, ‘직접 입력’으로 수기 발행하세요.
            </p>
            {manualToolbar(downloadFreelancerTemplate, parseFreelancerInvoice)}
            {uploadError && <p className="text-xs text-red-500">{uploadError}</p>}
          </CardContent>
        </Card>
      )}
      {isBusinessBoard && businessManualCard}
    </>
  )

  const freelancerView = (
    <div className="space-y-4">
      {creationPanel}
      <div className="text-sm font-semibold text-gray-700">내 인보이스</div>
      {listView}
    </div>
  )

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-xl font-bold">{invoiceTitle}{isAccounting ? ' (재무)' : ''}</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          {isAccounting
            ? '제출된 인보이스를 확인·승인하고 엑셀로 다운로드합니다. 본인 청구는 아래 「내 청구 대상」에서 발행합니다.'
            : (isBusinessBoard
                ? '사업자 파트너(프리랜서 사업자 + 파트너사 사업자) 인보이스를 파트너사 양식 업로드 또는 직접 입력으로 발행합니다.'
                : isIncentive ? '이 달 발생한 세일즈 인센티브로 정산 인보이스를 발행하세요.'
                : isIndividualBoard ? '이 달 서비스를 제공한 학생으로 자동 발행하거나, 개인 파트너를 직접 입력해 발행합니다. 발행 후 상세보기에서 프리랜서 개인 양식으로 다운로드합니다.'
                : '이 달 서비스를 제공한 학생으로 인보이스를 발행하세요.')}
        </p>
      </div>

      {/* 재무 권한자가 컨설턴트를 겸하는 경우 — 재무 화면에서도 본인 청구를 바로 할 수 있게 한다.
          권한이 붙는 순간 화면이 재무용으로 갈라져, 컨설턴트로서 청구할 자리가 사라졌었다.
          청구할 것이 있을 때만 펼쳐 보여 재무 업무에 방해되지 않게 한다. */}
      {isAccounting && (
        <div className="rounded-lg border bg-card">
          {/* details 의 open 속성을 값으로 묶으면 다른 필터를 만질 때마다 React 가
              열림 상태를 되돌려 버린다. 사용자가 접고 펴는 것을 그대로 두려면
              상태로 직접 잡아야 한다. */}
          <button
            type="button"
            onClick={() => setMyPanelOpen(v => !v)}
            className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold hover:bg-muted/40"
          >
            <span className="text-muted-foreground">{myPanelOpen ? '▼' : '▶'}</span>
            <span>내 청구 대상 · {issueMonth}</span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${
              displayItems.length > 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'
            }`}>
              {/* 줄 수를 '명'으로 세면 학생이 실제보다 몇 배로 부풀려 보인다 */}
              {displayItems.length}건
            </span>
            {/* 어느 이름으로 찾고 있는지 보여 준다 — 0명일 때 원인이 이름 매칭인지 바로 알 수 있다 */}
            <span className="font-normal text-muted-foreground">
              — {myName || '(이름 미설정)'} 기준
            </span>
          </button>
          {myPanelOpen && <div className="border-t p-4">{creationPanel}</div>}
        </div>
      )}

      {/* 미제출 현황은 재무 대시보드로 옮겼다 — 보드마다 흩어져 있으면
          이번 달에 누가 아직 안 냈는지 세 군데를 돌아야 했다. */}
      {isAccounting ? listView : freelancerView}

      {/* Dialogs */}
      {formOpen && user && !editItemsReady && (
        <Dialog open onOpenChange={open => { if (!open) { setFormOpen(false); setUploadedData(undefined) } }}>
          <DialogContent className="max-w-sm">
            <DialogHeader><DialogTitle>인보이스 수정</DialogTitle></DialogHeader>
            {editItemsError ? (
              <p className="text-sm text-red-600">
                항목을 불러오지 못했습니다. 이 상태로 저장하면 기존 항목이 지워질 수 있어 폼을 열지 않았습니다.
                <br />{(editItemsErr as { message?: string })?.message || ''}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">항목을 불러오는 중입니다…</p>
            )}
          </DialogContent>
        </Dialog>
      )}
      {formOpen && user && editItemsReady && (
        <InvoiceFormDialog
          key={editInvoice?.id ?? 'new'}
          open={formOpen}
          onOpenChange={open => { setFormOpen(open); if (!open) setUploadedData(undefined) }}
          invoice={editInvoice}
          existingItems={editItems || undefined}
          userId={editInvoice?.freelancerId || user.id}
          initialData={uploadedData}
          kind={
            isIncentive ? 'sales_incentive'
            : isBusinessBoard ? 'partner_business'
            : isIndividualBoard ? (manualEntry ? 'partner' : 'freelancer')
            : (business ? `${kind}_business` : kind)
          }
          allowAddItems={isIndividualBoard || isBusinessBoard || manualEntry}
          businessLabels={isBusinessBoard}
          issuerSelectable={false}
          coveredIncentiveKeys={issueKeys}
          canEdit={canEdit}
        />
      )}

      {detailInvoice && (
        <InvoiceDetailDialog
          open={!!detailInvoice}
          onOpenChange={open => { if (!open) setDetailInvoice(undefined) }}
          invoice={detailInvoice}
          canEdit={canEdit}
          onEdit={() => { const inv = detailInvoice; setDetailInvoice(undefined); setManualEntry((inv.kind || '') !== 'freelancer' && inv.kind !== 'sales_incentive'); setEditInvoice(inv); setIssueKeys([]); setFormOpen(true) }}
        />
      )}
    </div>
  )
}
