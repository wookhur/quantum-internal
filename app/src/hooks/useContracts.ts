import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { extractPdfText, looksLikeScannedPdf, renderPdfPagesWithinBudget } from '@/lib/pdf-extract'
import { extractContractFields, extractContractFieldsFromImages } from '@/lib/extract-contract-ai'
import { fetchAllRows, fetchAllRowsByIds } from '@/lib/supabasePaging'
import type { Contract, ContractStatus, PaymentInstallment } from '@/types'
import { createNotificationsForUsers, getContractNotificationRecipients } from './useUserNotifications'

/** Fire-and-forget: notify sales manager, CEO, service manager about new contract */
function sendContractNotification(studentName: string, contractorName: string, contractId: string) {
  getContractNotificationRecipients().then((recipientIds) => {
    if (recipientIds.length === 0) return
    createNotificationsForUsers(recipientIds, {
      type: 'new_contract',
      title: '새 계약 등록',
      message: `${studentName} (${contractorName}) 학생의 새 계약이 등록되었습니다.`,
      link: `/consulting/clients/${contractId}`,
      metadata: { contractId, studentName, contractorName },
    })
  })
}

/**
 * Auto-creates a service_student record if one doesn't already exist with the same name.
 * Called after contract creation so the student appears in Student 360.
 */
async function ensureServiceStudent(opts: {
  studentName: string
  parentName?: string
  school?: string
  grade?: string
  phone?: string
  address?: string
  studentEmail?: string
  parentEmail?: string
  contractType?: string
  startDate?: string
  endDate?: string
}) {
  // Check if a service_student with this name already exists
  const { data: existing } = await supabase
    .from('service_students')
    .select('id')
    .eq('name', opts.studentName)
    .limit(1)

  if (existing && existing.length > 0) return // Already exists

  // Create a new service_student record
  await supabase.from('service_students').insert({
    name: opts.studentName,
    parent_name: opts.parentName || null,
    school: opts.school || null,
    grade: opts.grade || null,
    contact: opts.phone || null,
    address: opts.address || null,
    email: opts.studentEmail || null,
    parent_email: opts.parentEmail || null,
    contract_type: opts.contractType || null,
    start_date: opts.startDate || null,
    end_date: opts.endDate || null,
    status: 'active',
  })
}

function mapContract(row: Record<string, unknown>): Contract {
  const rawStatus = row.status as ContractStatus
  const expiry = (row.expiry_date as string) || ''
  const today = new Date().toISOString().slice(0, 10)
  // A past expiry date means the contract period is over — reflect it even when
  // the stored status was never updated. Cancelled/terminated are left as-is.
  const status: ContractStatus =
    rawStatus !== 'cancelled' && rawStatus !== 'terminated' && expiry && expiry < today
      ? 'expired'
      : rawStatus
  return {
    id: row.id as string,
    leadId: row.lead_id as string,
    contractorName: row.contractor_name as string,
    studentName: row.student_name as string,
    schoolName: row.school_name as string,
    gradeAtContract: row.grade_at_contract as string,
    address: (row.address as string) || undefined,
    residenceCountry: (row.residence_country as string) || undefined,
    isVerbal: row.is_verbal === true,
    phone: (row.phone as string) || undefined,
    pdfExtract: (row.pdf_extract as Contract['pdfExtract']) || undefined,
    studentNameEn: (row.student_name_en as string) || undefined,
    studentPhone: (row.student_phone as string) || undefined,
    parentPhone: (row.parent_phone as string) || undefined,
    studentEmail: (row.student_email as string) || undefined,
    parentEmail: (row.parent_email as string) || undefined,
    contractDate: row.contract_date as string,
    expiryDate: row.expiry_date as string,
    serviceStartDate: (row.service_start_date as string) || undefined,
    serviceEndDate: (row.service_end_date as string) || undefined,
    applicationCount: (row.application_count as number) || undefined,
    additionalServices: (row.additional_services as string) || undefined,
    contractType: (row.contract_type as string) || undefined,
    contractPdfUrl: (row.contract_pdf_url as string) || undefined,
    totalAmount: (row.total_amount as number) || 0,
    currency: (row.currency as 'KRW' | 'USD') || 'KRW',
    paymentAccount: (row.payment_account as 'KR' | 'US') || 'KR',
    salesRep: (row.sales_rep as string) || undefined,
    serviceRep: (row.service_rep as string) || undefined,
    status,
    notes: (row.notes as string) || undefined,
    refundAmount: row.refund_amount != null ? Number(row.refund_amount) : undefined,
    refundDate: (row.refund_date as string) || undefined,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  }
}

export function useContracts(filters?: { status?: ContractStatus; search?: string }) {
  return useQuery({
    queryKey: ['contracts', filters],
    queryFn: async () => {
      // 계약이 1000건을 넘으면 잘려서 목록·합계에서 누락된다. 페이지마다 쿼리를 새로 만든다.
      const data = await fetchAllRows((from, to) => {
        let query = supabase
          .from('contracts')
          .select('*')
          .order('contract_date', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to)
        if (filters?.status) query = query.eq('status', filters.status)
        if (filters?.search) {
          query = query.or(`contractor_name.ilike.%${filters.search}%,student_name.ilike.%${filters.search}%`)
        }
        return query
      })
      return data.map(mapContract)
    },
  })
}

export function useCreateContract() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (contract: {
      contractorName: string
      studentName: string
      schoolName: string
      gradeAtContract: string
      contractDate: string
      expiryDate: string
      totalAmount?: number
      currency?: 'KRW' | 'USD'
      leadId?: string
      phone?: string
      address?: string
      residenceCountry?: string
      isVerbal?: boolean
      studentEmail?: string
      parentEmail?: string
      studentNameEn?: string
      studentPhone?: string
      parentPhone?: string
      paymentAccount?: 'KR' | 'US'
      salesRep?: string
      serviceRep?: string
      notes?: string
    }) => {
      const row: Record<string, unknown> = {
        contractor_name: contract.contractorName,
        student_name: contract.studentName,
        school_name: contract.schoolName,
        grade_at_contract: contract.gradeAtContract,
        contract_date: contract.contractDate,
        expiry_date: contract.expiryDate,
        status: 'active',
      }
      if (contract.totalAmount) row.total_amount = contract.totalAmount
      if (contract.currency) row.currency = contract.currency
      if (contract.leadId) row.lead_id = contract.leadId
      if (contract.phone) row.phone = contract.phone
      if (contract.address) row.address = contract.address
      if (contract.residenceCountry) row.residence_country = contract.residenceCountry
      if (contract.isVerbal) row.is_verbal = true
      if (contract.studentEmail) row.student_email = contract.studentEmail
      if (contract.parentEmail) row.parent_email = contract.parentEmail
      if (contract.studentNameEn) row.student_name_en = contract.studentNameEn
      if (contract.studentPhone) row.student_phone = contract.studentPhone
      if (contract.parentPhone) row.parent_phone = contract.parentPhone
      if (contract.paymentAccount) row.payment_account = contract.paymentAccount
      if (contract.salesRep) row.sales_rep = contract.salesRep
      if (contract.serviceRep) row.service_rep = contract.serviceRep
      if (contract.notes) row.notes = contract.notes

      const { data, error } = await supabase.from('contracts').insert(row).select().single()
      if (error) throw error

      // Auto-create service_student if not exists
      await ensureServiceStudent({
        studentName: contract.studentName,
        parentName: contract.contractorName,
        school: contract.schoolName,
        grade: contract.gradeAtContract,
        phone: contract.phone,
        address: contract.address,
        studentEmail: contract.studentEmail,
        parentEmail: contract.parentEmail,
        startDate: contract.contractDate,
        endDate: contract.expiryDate,
      })

      // Send notifications to sales manager, CEO, service manager
      sendContractNotification(contract.studentName, contract.contractorName, data.id as string)

      return data
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['contracts'] })
      qc.invalidateQueries({ queryKey: ['contracts-with-installments'] })
      qc.invalidateQueries({ queryKey: ['service_students'] })
      qc.invalidateQueries({ queryKey: ['user-notifications'] })
    },
  })
}

/** Extended mutation that accepts all contract fields (used by PDF extraction & lead conversion) */
export function useCreateContractFull() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (contract: {
      contractorName: string
      studentName: string
      schoolName: string
      gradeAtContract?: string
      contractDate: string
      expiryDate: string
      address?: string
      residenceCountry?: string
      isVerbal?: boolean
      phone?: string
      studentEmail?: string
      parentEmail?: string
      studentNameEn?: string
      studentPhone?: string
      parentPhone?: string
      totalAmount?: number
      currency?: 'KRW' | 'USD'
      paymentAccount?: 'KR' | 'US'
      notes?: string
      leadId?: string
      salesRep?: string
      serviceRep?: string
    }) => {
      const row: Record<string, unknown> = {
        contractor_name: contract.contractorName,
        student_name: contract.studentName,
        school_name: contract.schoolName,
        grade_at_contract: contract.gradeAtContract || null,
        contract_date: contract.contractDate,
        expiry_date: contract.expiryDate,
        status: 'active',
      }
      if (contract.address) row.address = contract.address
      if (contract.residenceCountry) row.residence_country = contract.residenceCountry
      if (contract.isVerbal) row.is_verbal = true
      if (contract.studentEmail) row.student_email = contract.studentEmail
      if (contract.parentEmail) row.parent_email = contract.parentEmail
      if (contract.studentNameEn) row.student_name_en = contract.studentNameEn
      if (contract.studentPhone) row.student_phone = contract.studentPhone
      if (contract.parentPhone) row.parent_phone = contract.parentPhone
      if (contract.phone) row.phone = contract.phone
      if (contract.totalAmount) row.total_amount = contract.totalAmount
      if (contract.currency) row.currency = contract.currency
      if (contract.paymentAccount) row.payment_account = contract.paymentAccount
      if (contract.notes) row.notes = contract.notes
      if (contract.leadId) row.lead_id = contract.leadId
      if (contract.salesRep) row.sales_rep = contract.salesRep
      if (contract.serviceRep) row.service_rep = contract.serviceRep

      const { data, error } = await supabase
        .from('contracts')
        .insert(row)
        .select()
        .single()
      if (error) throw error

      // Auto-create service_student if not exists
      await ensureServiceStudent({
        studentName: contract.studentName,
        parentName: contract.contractorName,
        school: contract.schoolName,
        grade: contract.gradeAtContract,
        phone: contract.phone,
        address: contract.address,
        startDate: contract.contractDate,
        endDate: contract.expiryDate,
      })

      // Send notifications to sales manager, CEO, service manager
      sendContractNotification(contract.studentName, contract.contractorName, data.id as string)

      return data
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['contracts'] })
      qc.invalidateQueries({ queryKey: ['contracts-with-installments'] })
      qc.invalidateQueries({ queryKey: ['linked-contracts'] })
      qc.invalidateQueries({ queryKey: ['service_students'] })
      qc.invalidateQueries({ queryKey: ['user-notifications'] })
    },
  })
}

/** Update an existing contract */
export function useUpdateContract() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (payload: {
      id: string
      contractorName?: string
      studentName?: string
      schoolName?: string
      gradeAtContract?: string
      contractDate?: string
      expiryDate?: string
      serviceStartDate?: string
      serviceEndDate?: string
      applicationCount?: number
      additionalServices?: string
      contractType?: string
      contractPdfUrl?: string | null
      address?: string
      residenceCountry?: string
      isVerbal?: boolean
      studentEmail?: string
      parentEmail?: string
      studentNameEn?: string
      studentPhone?: string
      parentPhone?: string
      phone?: string
      totalAmount?: number
      currency?: 'KRW' | 'USD'
      paymentAccount?: 'KR' | 'US'
      notes?: string
      status?: ContractStatus
      salesRep?: string | null
      serviceRep?: string | null
      /** 계약에서 리드를 새로 만들었을 때 묶어 두기 위한 칸. */
      leadId?: string
    }) => {
      const { id, ...rest } = payload
      const update: Record<string, unknown> = {}
      if (rest.contractorName !== undefined) update.contractor_name = rest.contractorName
      if (rest.studentName !== undefined) update.student_name = rest.studentName
      if (rest.schoolName !== undefined) update.school_name = rest.schoolName
      if (rest.gradeAtContract !== undefined) update.grade_at_contract = rest.gradeAtContract
      if (rest.contractDate !== undefined) update.contract_date = rest.contractDate
      if (rest.expiryDate !== undefined) update.expiry_date = rest.expiryDate
      if (rest.serviceStartDate !== undefined) update.service_start_date = rest.serviceStartDate || null
      if (rest.serviceEndDate !== undefined) update.service_end_date = rest.serviceEndDate || null
      if (rest.applicationCount !== undefined) update.application_count = rest.applicationCount || null
      if (rest.additionalServices !== undefined) update.additional_services = rest.additionalServices || null
      if (rest.contractType !== undefined) update.contract_type = rest.contractType || null
      if (rest.contractPdfUrl !== undefined) update.contract_pdf_url = rest.contractPdfUrl
      if (rest.address !== undefined) update.address = rest.address
      if (rest.residenceCountry !== undefined) update.residence_country = rest.residenceCountry || null
      if (rest.isVerbal !== undefined) update.is_verbal = rest.isVerbal
      if (rest.phone !== undefined) update.phone = rest.phone
      if (rest.studentEmail !== undefined) update.student_email = rest.studentEmail || null
      if (rest.parentEmail !== undefined) update.parent_email = rest.parentEmail || null
      if (rest.studentNameEn !== undefined) update.student_name_en = rest.studentNameEn || null
      if (rest.studentPhone !== undefined) update.student_phone = rest.studentPhone || null
      if (rest.parentPhone !== undefined) update.parent_phone = rest.parentPhone || null
      if (rest.totalAmount !== undefined) update.total_amount = rest.totalAmount
      if (rest.currency !== undefined) update.currency = rest.currency
      if (rest.paymentAccount !== undefined) update.payment_account = rest.paymentAccount
      if (rest.notes !== undefined) update.notes = rest.notes
      if (rest.status !== undefined) update.status = rest.status
      if (rest.salesRep !== undefined) update.sales_rep = rest.salesRep
      if (rest.serviceRep !== undefined) update.service_rep = rest.serviceRep
      if (rest.leadId !== undefined) update.lead_id = rest.leadId || null

      const { error } = await supabase.from('contracts').update(update).eq('id', id)
      if (error) throw error
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ['contracts'] })
      qc.invalidateQueries({ queryKey: ['contracts', v.id] })
      qc.invalidateQueries({ queryKey: ['contracts-with-installments'] })
    },
  })
}

/** Permanently delete a contract and its installments */
export function useDeleteContract() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      // Delete installments first (foreign key)
      await supabase.from('payment_installments').delete().eq('contract_id', id)
      // Delete the contract
      const { error } = await supabase.from('contracts').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['contracts'] })
      qc.invalidateQueries({ queryKey: ['contracts-with-installments'] })
      qc.invalidateQueries({ queryKey: ['installments'] })
    },
  })
}

/** Fetch a single contract by ID with installments */
export function useContract(id: string | undefined) {
  return useQuery({
    queryKey: ['contracts', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('contracts')
        .select('*')
        .eq('id', id!)
        .single()
      if (error) throw error

      const contract = mapContract(data as Record<string, unknown>)

      // Fetch installments for this contract
      const { data: installmentRows, error: instError } = await supabase
        .from('payment_installments')
        .select('*')
        .eq('contract_id', id!)
        .order('installment_order', { ascending: true })
      if (instError) throw instError

      const installments: PaymentInstallment[] = (installmentRows || []).map((r: Record<string, unknown>) => ({
        id: r.id as string,
        contractId: r.contract_id as string,
        installmentOrder: r.installment_order as number,
        label: r.label as string,
        amount: (r.amount as number) || 0,
        dueDate: r.due_date as string | undefined,
        paidDate: r.paid_date as string | undefined,
        paidAmount: (r.paid_amount as number) || 0,
        status: r.status as PaymentInstallment['status'],
        currency: (r.currency as 'KRW' | 'USD') || 'KRW',
        category: (r.category as 'base' | 'extra') || 'base',
        paymentMethod: r.payment_method as PaymentInstallment['paymentMethod'],
        notes: r.notes as string | undefined,
        refundStatus: (r.refund_status as PaymentInstallment['refundStatus']) || undefined,
        refundAmount: r.refund_amount != null ? (r.refund_amount as number) : undefined,
        refundDate: (r.refund_date as string) || undefined,
        refundAccount: (r.refund_account as string) || undefined,
        refundReason: (r.refund_reason as string) || undefined,
        createdAt: r.created_at as string,
        updatedAt: r.updated_at as string,
      }))

      // Only count base installments toward contract total progress
      const baseInst = installments.filter(i => i.category !== 'extra')
      const paidAmount = baseInst.reduce((s, i) => s + i.paidAmount, 0)
      // Use contract totalAmount as base; fall back to base installment sum if not set
      const baseAmount = contract.totalAmount > 0
        ? contract.totalAmount
        : baseInst.reduce((s, i) => s + i.amount, 0)

      return {
        ...contract,
        installments,
        paidAmount,
        outstandingAmount: Math.max(baseAmount - paidAmount, 0),
        paymentProgress: baseAmount > 0 ? Math.min(Math.round((paidAmount / baseAmount) * 100), 100) : 0,
      }
    },
    enabled: !!id,
  })
}

/** Cancel a contract — sets status to 'cancelled' and marks pending installments */
export function useCancelContract() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ contractId, reason, refundAmount, refundDate, studentName }: { contractId: string; reason?: string; refundAmount?: number; refundDate?: string; studentName?: string }) => {
      // Update contract status + 환불 기록
      const update: Record<string, unknown> = {
        status: 'cancelled',
        notes: reason || null,
        updated_at: new Date().toISOString(),
      }
      if (refundAmount !== undefined) update.refund_amount = refundAmount || null
      if (refundDate !== undefined) update.refund_date = refundDate || null
      const { error: contractError } = await supabase
        .from('contracts')
        .update(update)
        .eq('id', contractId)
      if (contractError) throw contractError

      // Cancel all pending/overdue installments (don't touch already paid ones)
      const { error: installError } = await supabase
        .from('payment_installments')
        .update({
          status: 'pending',
          notes: '계약 취소',
          updated_at: new Date().toISOString(),
        })
        .eq('contract_id', contractId)
        .in('status', ['pending', 'overdue'])
      if (installError) throw installError

      // 연동: 같은 이름의 Student360 학생 상태를 '서비스 취소'로 동기화 (best-effort)
      if (studentName?.trim()) {
        await supabase.from('service_students')
          .update({ status: 'canceled', updated_at: new Date().toISOString() })
          .or(`name.ilike.${studentName.trim()},korean_name.ilike.${studentName.trim()}`)
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['contracts'] })
      qc.invalidateQueries({ queryKey: ['contracts-with-installments'] })
      qc.invalidateQueries({ queryKey: ['installments'] })
      qc.invalidateQueries({ queryKey: ['revenue-projection'] })
      qc.invalidateQueries({ queryKey: ['service_students'] })
    },
  })
}

/** Fetch all contracts with their installment summaries (for list view) */
export function useContractsWithInstallments(filters?: { status?: ContractStatus; search?: string }) {
  return useQuery({
    queryKey: ['contracts-with-installments', filters],
    queryFn: async () => {
      // Fetch contracts (1000건 제한을 넘지 않게 페이지마다 쿼리를 새로 만들어 전량 조회)
      const contractRows = await fetchAllRows((from, to) => {
        let query = supabase
          .from('contracts')
          .select('*')
          .order('contract_date', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to)
        if (filters?.status) query = query.eq('status', filters.status)
        if (filters?.search) {
          query = query.or(`contractor_name.ilike.%${filters.search}%,student_name.ilike.%${filters.search}%`)
        }
        return query
      })

      const contracts = contractRows.map((r: Record<string, unknown>) => mapContract(r))
      if (contracts.length === 0) return []

      // Fetch all installments for these contracts (1000행 제한·URL 길이 제한을 넘지 않게 나눠서)
      const contractIds = contracts.map(c => c.id)
      const installmentRows = await fetchAllRowsByIds(contractIds, (chunk, from, to) =>
        supabase
          .from('payment_installments')
          .select('*')
          .in('contract_id', chunk)
          .order('installment_order', { ascending: true })
          // installment_order 는 계약마다 중복되므로 고유키 보조 정렬로 페이지 경계를 고정한다.
          .order('id', { ascending: true })
          .range(from, to),
      )

      // Group installments by contract_id
      const installmentMap = new Map<string, PaymentInstallment[]>()
      for (const r of installmentRows as Record<string, unknown>[]) {
        const cid = r.contract_id as string
        if (!installmentMap.has(cid)) installmentMap.set(cid, [])
        installmentMap.get(cid)!.push({
          id: r.id as string,
          contractId: cid,
          installmentOrder: r.installment_order as number,
          label: r.label as string,
          amount: (r.amount as number) || 0,
          dueDate: r.due_date as string | undefined,
          paidDate: r.paid_date as string | undefined,
          paidAmount: (r.paid_amount as number) || 0,
          status: r.status as PaymentInstallment['status'],
          currency: (r.currency as 'KRW' | 'USD') || 'KRW',
          category: (r.category as 'base' | 'extra') || 'base',
          paymentMethod: r.payment_method as PaymentInstallment['paymentMethod'],
          notes: r.notes as string | undefined,
          refundStatus: (r.refund_status as PaymentInstallment['refundStatus']) || undefined,
          refundAmount: r.refund_amount != null ? (r.refund_amount as number) : undefined,
          refundDate: (r.refund_date as string) || undefined,
          refundAccount: (r.refund_account as string) || undefined,
          refundReason: (r.refund_reason as string) || undefined,
          createdAt: r.created_at as string,
          updatedAt: r.updated_at as string,
        })
      }

      // Merge — only base installments count toward contract total
      return contracts.map(c => {
        const installments = installmentMap.get(c.id) || []
        const baseInst = installments.filter(i => i.category !== 'extra')
        const paidAmount = baseInst.reduce((s, i) => s + i.paidAmount, 0)
        const baseAmount = c.totalAmount > 0
          ? c.totalAmount
          : baseInst.reduce((s, i) => s + i.amount, 0)
        return {
          ...c,
          installments,
          paidAmount,
          outstandingAmount: Math.max(baseAmount - paidAmount, 0),
          paymentProgress: baseAmount > 0 ? Math.min(Math.round((paidAmount / baseAmount) * 100), 100) : 0,
        }
      })
    },
  })
}

/**
 * 계약서 PDF 를 읽어 보조 정보(이메일·연락처·영문이름 등)를 계약에 붙여 둔다.
 *
 * 계약 입력은 사람이 한다 — 금액·날짜·이름은 손으로 적은 값이 언제나 우선이다.
 * 여기서 읽은 값은 pdf_extract 에만 담고 계약 칸은 건드리지 않는다. 360 자동
 * 채움이 '계약에 없는 항목'을 메울 때만 쓴다.
 *
 * 한 번 읽으면 저장해 두어 다음부터는 비용도 기다림도 없다.
 */
export function useReadContractPdf() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ contract, file: picked }: { contract: Contract; file?: File }) => {
      // 파일을 직접 고른 경우와, 계약에 붙어 있는 파일을 읽는 경우 둘 다 받는다.
      // 계약관리의 'PDF 업로드' 마법사는 파일을 보관하지 않으므로, 붙어 있는 파일이
      // 없는 계약이 많다. 그럴 때 여기서 고른 파일을 읽고 계약에도 붙여 둔다.
      let file = picked
      let url = contract.contractPdfUrl

      if (!file) {
        if (!url) throw new Error('읽을 계약서 파일이 없습니다. 파일을 골라 주세요.')
        const res = await fetch(url)
        if (!res.ok) throw new Error(`계약서를 가져오지 못했습니다 (${res.status}).`)
        file = new File([await res.blob()], 'contract.pdf', { type: 'application/pdf' })
      } else {
        // 고른 파일은 계약에 붙여 둔다 — 다음부터는 고르지 않아도 되고,
        // 계약관리에서도 실물 계약서를 열어 볼 수 있다.
        const path = `contract/${contract.id}/${Date.now()}.pdf`
        const { error: upErr } = await supabase.storage
          .from('contract-pdfs')
          .upload(path, file, { upsert: true, contentType: 'application/pdf' })
        if (!upErr) {
          url = supabase.storage.from('contract-pdfs').getPublicUrl(path).data.publicUrl
        }
      }

      const pdfText = await extractPdfText(file, { pageMarkers: true })
      const raw = looksLikeScannedPdf(pdfText)
        ? await extractContractFieldsFromImages((await renderPdfPagesWithinBudget(file, { maxPages: 15 })).images)
        : await extractContractFields(pdfText.text)

      // 360 이 필요로 하는 사람 정보만 담는다. 금액·날짜·계약조건은 손으로 적으신다.
      const keep = [
        'studentNameEn', 'studentPhone', 'parentPhone',
        'studentEmail', 'parentEmail', 'address',
        'schoolName', 'gradeAtContract', 'studentName', 'contractorName',
      ] as const
      const fields: Record<string, string> = {}
      for (const k of keep) {
        const v = (raw as unknown as Record<string, unknown>)[k]
        if (typeof v === 'string' && v.trim()) fields[k] = v.trim()
      }

      const pdfExtract = {
        fields,
        sourceUrl: url,
        extractedAt: new Date().toISOString(),
      }

      const patch: Record<string, unknown> = { pdf_extract: pdfExtract }
      // 고른 파일을 올렸으면 계약에도 연결해 둔다.
      if (picked && url && url !== contract.contractPdfUrl) patch.contract_pdf_url = url

      // RLS 로 막히면 0행이 조용히 돌아온다 — 실제로 써졌는지 확인한다.
      const { data: saved, error } = await supabase
        .from('contracts')
        .update(patch)
        .eq('id', contract.id)
        .select('id')
      if (error) throw error
      if (!saved || saved.length === 0) {
        throw new Error('계약서는 읽었지만 저장 권한이 없어 보관하지 못했습니다. 관리자에게 문의해 주세요.')
      }
      return pdfExtract
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['contracts'] })
      qc.invalidateQueries({ queryKey: ['contract'] })
    },
  })
}
