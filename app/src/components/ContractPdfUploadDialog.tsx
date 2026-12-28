import { useState, useRef, useCallback } from 'react'
import { useT } from '@/i18n/LanguageContext'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Upload, FileText, Loader2, CheckCircle2, AlertCircle, Plus, Trash2 } from 'lucide-react'
import { extractPdfText, looksLikeScannedPdf, renderPdfPagesWithinBudget } from '@/lib/pdf-extract'
import { extractContractFields, extractContractFieldsFromImages, type ExtractedContractData } from '@/lib/extract-contract-ai'
import { ContractPersonFields } from '@/components/ContractPersonFields'
import { legacyContractPhone, type ContractPersonValues } from '@/lib/contractPerson'
import { useCreateContractFull } from '@/hooks/useContracts'
import { useCreateInstallments } from '@/hooks/useInstallments'
import { useProfiles } from '@/hooks/useProfiles'
import { IncentivePersonSelect } from '@/pages/consulting/ContractDetailPage'
import { useIncentiveRecipients, useCreateIncentiveRecipient, useCreateIncentive, INCENTIVE_TYPES } from '@/hooks/useIncentives'
import { formatCurrency } from '@/types'

type Step = 'upload' | 'extracting' | 'review' | 'saving' | 'done' | 'error'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function ContractPdfUploadDialog({ open, onOpenChange }: Props) {
  const t = useT()
  const [step, setStep] = useState<Step>('upload')
  const [fileName, setFileName] = useState('')
  const [extractStatus, setExtractStatus] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [form, setForm] = useState<ExtractedContractData>({
    contractorName: null,
    studentName: null,
    schoolName: null,
    gradeAtContract: null,
    contractDate: null,
    expiryDate: null,
    address: null,
    phone: null,
    studentNameEn: null,
    studentPhone: null,
    parentPhone: null,
    studentEmail: null,
    parentEmail: null,
    totalAmount: null,
    currency: null,
    paymentAccount: null,
    notes: null,
    installments: [],
  })
  const [installmentRows, setInstallmentRows] = useState([
    { label: '계약금', amount: '', dueDate: '' },
    { label: '중도금', amount: '', dueDate: '' },
    { label: '잔금', amount: '', dueDate: '' },
  ])
  // 세일즈·서비스 담당 — 계약서 PDF 에는 안 적혀 있다. 사람이 골라야 인센티브가 잡힌다.
  const [salesRep, setSalesRep] = useState('')
  const [salesRepName, setSalesRepName] = useState('')
  const [serviceRep, setServiceRep] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const createContract = useCreateContractFull()
  const createInstallments = useCreateInstallments()
  const { data: profiles = [] } = useProfiles()
  const { data: incentiveRecipients = [] } = useIncentiveRecipients()
  const createRecipient = useCreateIncentiveRecipient()
  const createIncentive = useCreateIncentive()

  const reset = useCallback(() => {
    setStep('upload')
    setFileName('')
    setExtractStatus('')
    setErrorMessage('')
    setForm({
      contractorName: null, studentName: null, schoolName: null,
      gradeAtContract: null, contractDate: null, expiryDate: null,
      address: null, phone: null,
      studentNameEn: null, studentPhone: null, parentPhone: null,
      studentEmail: null, parentEmail: null, totalAmount: null,
      currency: null, paymentAccount: null, notes: null,
      installments: [],
    })
    setInstallmentRows([
      { label: '계약금', amount: '', dueDate: '' },
      { label: '중도금', amount: '', dueDate: '' },
      { label: '잔금', amount: '', dueDate: '' },
    ])
    // 담당도 비운다 — 안 비우면 다음 계약서에 앞 사람이 그대로 따라붙는다
    setSalesRep('')
    setSalesRepName('')
    setServiceRep('')
  }, [])

  const handleClose = useCallback((isOpen: boolean) => {
    if (!isOpen) reset()
    onOpenChange(isOpen)
  }, [onOpenChange, reset])

  const processFile = useCallback(async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMessage(t('contractPdf.onlyPdf'))
      setStep('error')
      return
    }

    setFileName(file.name)
    setStep('extracting')

    try {
      // Step 1: Try text extraction first
      setExtractStatus(t('contractPdf.extractingText'))
      const pdfText = await extractPdfText(file, { pageMarkers: true })

      let extracted: ExtractedContractData

      if (!looksLikeScannedPdf(pdfText)) {
        // Text-based PDF — use text extraction
        setExtractStatus(t('contractPdf.analyzingAi'))
        extracted = await extractContractFields(pdfText.text)
      } else {
        // 스캔본 — 쪽을 그림으로 그려 Vision 으로 읽는다.
        // 계약서는 10쪽을 넘기 일쑤고 이메일·학교 같은 값이 뒷쪽에 적혀 있어,
        // 앞 몇 쪽만 보내면 그 값들은 모델에 닿지도 않는다.
        setExtractStatus(t('contractPdf.scannedDetected'))
        const { images, bytes, scale } = await renderPdfPagesWithinBudget(file, { maxPages: 15 })
        console.log(
          `[contract] scanned PDF: ${pdfText.pageCount} pages, ${pdfText.contentChars} text chars → ` +
          `${images.length} images at scale ${scale}, ${(bytes / 1024 / 1024).toFixed(1)}MB`,
        )

        setExtractStatus(t('contractPdf.visionAnalyzing'))
        extracted = await extractContractFieldsFromImages(images)
      }

      setForm(extracted)

      // Populate installment rows from AI extraction
      if (extracted.installments && extracted.installments.length > 0) {
        setInstallmentRows(extracted.installments.map(inst => ({
          label: inst.label || '',
          amount: inst.amount != null ? String(inst.amount) : '',
          dueDate: inst.dueDate || '',
        })))
      } else {
        // Default rows if AI didn't extract any
        setInstallmentRows([
          { label: '계약금', amount: '', dueDate: '' },
          { label: '중도금', amount: '', dueDate: '' },
          { label: '잔금', amount: '', dueDate: '' },
        ])
      }

      setStep('review')
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : t('contractPdf.unknownError'))
      setStep('error')
    }
  }, [])

  const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) processFile(file)
  }, [processFile])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    const file = e.dataTransfer.files?.[0]
    if (file) processFile(file)
  }, [processFile])

  const handleSave = useCallback(() => {
    if (!form.contractorName || !form.studentName || !form.schoolName || !form.contractDate || !form.expiryDate) return

    setStep('saving')
    createContract.mutate({
      contractorName: form.contractorName,
      studentName: form.studentName,
      schoolName: form.schoolName,
      gradeAtContract: form.gradeAtContract || '',
      contractDate: form.contractDate,
      expiryDate: form.expiryDate,
      address: form.address || undefined,
      studentNameEn: form.studentNameEn || undefined,
      studentPhone: form.studentPhone || undefined,
      studentEmail: form.studentEmail || undefined,
      parentPhone: form.parentPhone || undefined,
      parentEmail: form.parentEmail || undefined,
      // 구분 없던 옛 칸 — 옛 조회·엑셀이 아직 이걸 본다
      phone: legacyContractPhone(
        { parentPhone: form.parentPhone || '', studentPhone: form.studentPhone || '' },
        form.phone || undefined,
      ),
      totalAmount: form.totalAmount || undefined,
      currency: form.currency || undefined,
      paymentAccount: form.paymentAccount || undefined,
      notes: form.notes || undefined,
      // sales_rep 은 uuid 칸이라 계정이 있는 사람만 들어간다. 명단에 없는 사람을
      // 이름으로 넣으면 저장 자체가 깨진다 — 그 이름은 아래 인센티브의 custom_name 으로 간다.
      salesRep: salesRep || undefined,
      serviceRep: serviceRep || undefined,
    }, {
      onSuccess: (data) => {
        // Create installments if any have amount
        const validItems = installmentRows
          .filter(r => r.label.trim() && Number(r.amount) > 0)
          .map((r, i) => ({
            installmentOrder: i + 1,
            label: r.label.trim(),
            amount: Number(r.amount),
            dueDate: r.dueDate || undefined,
            currency: (form.currency || 'KRW') as 'KRW' | 'USD',
          }))
        if (data?.id && validItems.length > 0) {
          createInstallments.mutate({ contractId: data.id as string, items: validItems })
        }
        // 세일즈 담당자를 인센티브에 자동 연동 (기본 콜드콜 4% — 계약 상세에서 수정).
        // 계약 추가 창과 같은 규칙이다. 들어오는 길이 달라 값이 달라지면 안 된다.
        if (data?.id && (salesRep || salesRepName.trim())) {
          createIncentive.mutate({
            contract_id: data.id as string,
            profile_id: salesRep || null,
            custom_name: salesRep ? null : (salesRepName.trim() || null),
            incentive_type: 'cold_call',
            percentage: INCENTIVE_TYPES.cold_call.defaultPct,
          })
        }
        setStep('done')
        setTimeout(() => handleClose(false), 1500)
      },
      onError: (err) => {
        setErrorMessage(err instanceof Error ? err.message : t('contractPdf.saveFailed'))
        setStep('error')
      },
    })
  }, [form, installmentRows, createContract, createInstallments, handleClose,
      salesRep, salesRepName, serviceRep, createIncentive, t])

  const updateField = <K extends keyof ExtractedContractData>(
    key: K,
    value: ExtractedContractData[K],
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const isRequiredMissing = !form.contractorName || !form.studentName || !form.schoolName || !form.contractDate || !form.expiryDate

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className={step === 'review' ? 'max-w-2xl' : 'max-w-md'}>
        <DialogHeader>
          <DialogTitle>
            {step === 'upload' && t('contractPdf.title')}
            {step === 'extracting' && t('contractPdf.analyzing')}
            {step === 'review' && t('contractPdf.reviewTitle')}
            {step === 'saving' && t('contractPdf.saving')}
            {step === 'done' && t('contractPdf.done')}
            {step === 'error' && t('contractPdf.error')}
          </DialogTitle>
        </DialogHeader>

        {/* Step: Upload */}
        {step === 'upload' && (
          <div
            className="border-2 border-dashed rounded-lg p-10 text-center cursor-pointer hover:border-primary hover:bg-muted/50 transition-colors"
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
          >
            <Upload className="size-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-sm font-medium mb-1">
              {t('contractPdf.dragOrClick')}
            </p>
            <p className="text-xs text-muted-foreground">
              {t('contractPdf.pdfOnly')}
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf"
              className="hidden"
              onChange={handleFileChange}
            />
          </div>
        )}

        {/* Step: Extracting */}
        {step === 'extracting' && (
          <div className="flex flex-col items-center py-10 gap-4">
            <Loader2 className="size-8 animate-spin text-primary" />
            <div className="text-center">
              <p className="text-sm font-medium">{extractStatus}</p>
              <p className="text-xs text-muted-foreground mt-1">{fileName}</p>
            </div>
          </div>
        )}

        {/* Step: Review */}
        {step === 'review' && (
          <div className="space-y-4 pt-2 max-h-[70vh] overflow-y-auto">
            <div className="flex items-center gap-2 p-2 rounded-md bg-muted/50 text-xs text-muted-foreground">
              <FileText className="size-4 shrink-0" />
              <span>{t('contractPdf.reviewNote').replace('{fileName}', fileName)}</span>
            </div>

            {/* 사람 정보 — 학생·학부모를 각자의 칸으로 */}
            <ContractPersonFields
              value={{
                studentName: form.studentName || '',
                studentNameEn: form.studentNameEn || '',
                studentPhone: form.studentPhone || '',
                studentEmail: form.studentEmail || '',
                contractorName: form.contractorName || '',
                parentPhone: form.parentPhone || '',
                parentEmail: form.parentEmail || '',
              }}
              onChange={(patch) => setForm((prev) => {
                const next = { ...prev }
                for (const [k, v] of Object.entries(patch)) {
                  next[k as keyof ContractPersonValues] = (v as string) || null
                }
                return next
              })}
            />

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs">
                  {t('contractPdf.schoolName')} <span className="text-destructive">*</span>
                </Label>
                <Input
                  value={form.schoolName || ''}
                  onChange={(e) => updateField('schoolName', e.target.value || null)}
                  className={!form.schoolName ? 'border-destructive' : ''}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">{t('contractPdf.grade')}</Label>
                <Input
                  value={form.gradeAtContract || ''}
                  onChange={(e) => updateField('gradeAtContract', e.target.value || null)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs">
                  {t('contractPdf.contractDate')} <span className="text-destructive">*</span>
                </Label>
                <Input
                  type="date"
                  value={form.contractDate || ''}
                  onChange={(e) => updateField('contractDate', e.target.value || null)}
                  className={!form.contractDate ? 'border-destructive' : ''}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">
                  {t('contractPdf.expiryDate')} <span className="text-destructive">*</span>
                </Label>
                <Input
                  type="date"
                  value={form.expiryDate || ''}
                  onChange={(e) => updateField('expiryDate', e.target.value || null)}
                  className={!form.expiryDate ? 'border-destructive' : ''}
                />
              </div>
            </div>

            {/* Optional fields */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5 col-span-2">
                <Label className="text-xs">{t('contractPdf.address')}</Label>
                <Input
                  value={form.address || ''}
                  onChange={(e) => updateField('address', e.target.value || null)}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs">{t('contractPdf.totalAmount')}</Label>
                <Input
                  type="number"
                  value={form.totalAmount ?? ''}
                  onChange={(e) =>
                    updateField('totalAmount', e.target.value ? Number(e.target.value) : null)
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">{t('contractPdf.currency')}</Label>
                <Select
                  value={form.currency || ''}
                  onValueChange={(v) => updateField('currency', (v as 'KRW' | 'USD') || null)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t('contractPdf.selectPlaceholder')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="KRW">KRW (원)</SelectItem>
                    <SelectItem value="USD">USD ($)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">{t('contractPdf.paymentAccount')}</Label>
                <Select
                  value={form.paymentAccount || ''}
                  onValueChange={(v) => updateField('paymentAccount', (v as 'KR' | 'US') || null)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t('contractPdf.selectPlaceholder')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="KR">{t('contractPdf.accountKR')}</SelectItem>
                    <SelectItem value="US">{t('contractPdf.accountUS')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* 세일즈·서비스 담당 — 계약서 PDF 에는 안 적혀 있어 사람이 고를 수밖에 없다.
                여기서 안 고르면 그 계약의 인센티브가 통째로 비어 나중에 찾아다녀야 한다. */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs">{t('leadDetail.salesRep')}</Label>
                <IncentivePersonSelect
                  profiles={profiles}
                  recipients={incentiveRecipients}
                  value={salesRep}
                  customName={salesRepName}
                  onChange={(profileId, customName) => { setSalesRep(profileId); setSalesRepName(customName) }}
                  onAddRecipient={(name) => createRecipient.mutate(name)}
                  placeholder={t('common.select')}
                  addNewLabel={t('incentive.addNewPerson')}
                />
                <p className="text-[11px] text-muted-foreground">
                  고르면 콜드콜 {INCENTIVE_TYPES.cold_call.defaultPct}% 인센티브가 함께 잡힙니다 — 계약 상세에서 고칠 수 있습니다
                </p>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">{t('leadDetail.serviceRep')}</Label>
                <Select value={serviceRep} onValueChange={v => setServiceRep(v || '')}>
                  <SelectTrigger>
                    <span>{profiles.find(p => p.id === serviceRep)?.name || t('common.select')}</span>
                  </SelectTrigger>
                  <SelectContent>
                    {profiles.map(p => (
                      <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">{t('contractPdf.memoNotes')}</Label>
              <Textarea
                value={form.notes || ''}
                onChange={(e) => updateField('notes', e.target.value || null)}
                rows={2}
                className="resize-none"
              />
            </div>

            {/* Installment Schedule */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-medium">{t('contractPdf.installmentSchedule')}</Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 text-xs gap-1"
                  onClick={() => setInstallmentRows(rows => [...rows, { label: '', amount: '', dueDate: '' }])}
                >
                  <Plus className="size-3" /> {t('contractPdf.addRow')}
                </Button>
              </div>
              <div className="space-y-2 rounded-lg border p-3 bg-muted/30">
                <div className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2 text-[10px] text-muted-foreground font-medium px-0.5">
                  <span>{t('contractPdf.colLabel')}</span><span>{t('contractPdf.colAmount')}</span><span>{t('contractPdf.colDueDate')}</span><span className="w-7" />
                </div>
                {installmentRows.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2 items-center">
                    <Input
                      placeholder="계약금"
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
                      placeholder="0"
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
                {installmentRows.some(r => Number(r.amount) > 0) && (() => {
                  const instTotal = installmentRows.reduce((s, r) => s + (Number(r.amount) || 0), 0)
                  const curr = (form.currency || 'KRW') as 'KRW' | 'USD'
                  const mismatch = form.totalAmount != null && form.totalAmount > 0 && instTotal !== form.totalAmount
                  return (
                    <>
                      <div className="text-[11px] text-muted-foreground pt-1 text-right">
                        {t('contractPdf.installmentTotal')}: {formatCurrency(instTotal, curr)}
                      </div>
                      {mismatch && (
                        <div className="flex items-center gap-1.5 mt-2 p-2 rounded-md bg-amber-50 border border-amber-200 text-amber-700 text-[11px]">
                          <AlertCircle className="size-3.5 shrink-0" />
                          <span>
                            {t('contractPdf.mismatchWarning').replace('{instTotal}', formatCurrency(instTotal, curr)).replace('{total}', formatCurrency(form.totalAmount!, curr))}
                          </span>
                        </div>
                      )}
                    </>
                  )
                })()}
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <Button variant="outline" className="flex-1" onClick={() => handleClose(false)}>
                {t('contractPdf.cancel')}
              </Button>
              <Button
                className="flex-1"
                onClick={handleSave}
                disabled={isRequiredMissing}
              >
                {t('contractPdf.saveContract')}
              </Button>
            </div>
          </div>
        )}

        {/* Step: Saving */}
        {step === 'saving' && (
          <div className="flex flex-col items-center py-10 gap-3">
            <Loader2 className="size-8 animate-spin text-primary" />
            <p className="text-sm">{t('contractPdf.savingContract')}</p>
          </div>
        )}

        {/* Step: Done */}
        {step === 'done' && (
          <div className="flex flex-col items-center py-10 gap-3">
            <CheckCircle2 className="size-10 text-emerald-500" />
            <p className="text-sm font-medium">{t('contractPdf.savedSuccess')}</p>
          </div>
        )}

        {/* Step: Error */}
        {step === 'error' && (
          <div className="flex flex-col items-center py-8 gap-4">
            <AlertCircle className="size-10 text-destructive" />
            <p className="text-sm text-center text-destructive">{errorMessage}</p>
            <Button variant="outline" onClick={reset}>
              {t('contractPdf.retry')}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
