import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { canonicalPartnerName } from '@/lib/partners'
import type { CollectionStatus, RefundStatus } from '@/types'

export interface AcademicSupportItem {
  id: string
  studentId: string
  academyName?: string
  subject?: string
  serviceMonth?: string   // 교육비 처리 월 (1월..12월 / 여름특강 / 겨울특강)
  season?: string
  periodStart?: string
  periodEnd?: string
  notes?: string
  /** 수금 처리 때 적어 두는 특이사항. Student 360 에 보이는 notes 와 섞이면 안 돼 따로 둔다. */
  collectionMemo?: string
  salesContributor1?: string
  salesContributor2?: string
  // Billing / incentive (set by admins in External Service Fees)
  billedAmount?: number
  paidAmount?: number | null   // 실제 입금금액(페이백 반영). null = 기록 지움(미수금으로 되돌릴 때)
  currency?: string
  collectionStatus?: CollectionStatus
  paidDate?: string
  contributor1Percentage?: number
  contributor2Percentage?: number
  contributor1Team?: 'sales' | 'service' | 'none' | null
  contributor2Team?: 'sales' | 'service' | 'none' | null
  // 환불(건별)
  refundStatus?: RefundStatus | null
  refundAmount?: number | null
  refundDate?: string | null
  refundReason?: string | null
  createdBy?: string
  createdAt: string
  updatedAt: string
}

function mapRow(row: Record<string, unknown>): AcademicSupportItem {
  return {
    id: row.id as string,
    studentId: row.student_id as string,
    academyName: canonicalPartnerName(row.academy_name as string) || undefined,
    subject: (row.subject as string) || undefined,
    serviceMonth: (row.service_month as string) || undefined,
    season: (row.season as string) || undefined,
    periodStart: (row.period_start as string) || undefined,
    periodEnd: (row.period_end as string) || undefined,
    notes: (row.notes as string) || undefined,
    salesContributor1: (row.sales_contributor_1 as string) || undefined,
    salesContributor2: (row.sales_contributor_2 as string) || undefined,
    billedAmount: row.billed_amount != null ? Number(row.billed_amount) : undefined,
    paidAmount: row.paid_amount != null ? Number(row.paid_amount) : undefined,
    currency: (row.currency as string) || 'KRW',
    collectionStatus: (row.collection_status as CollectionStatus) || 'pending',
    paidDate: (row.paid_date as string) || undefined,
    contributor1Percentage: row.contributor_1_percentage != null ? Number(row.contributor_1_percentage) : undefined,
    contributor2Percentage: row.contributor_2_percentage != null ? Number(row.contributor_2_percentage) : undefined,
    contributor1Team: (row.contributor_1_team as 'sales' | 'service') || undefined,
    contributor2Team: (row.contributor_2_team as 'sales' | 'service') || undefined,
    refundStatus: (row.refund_status as RefundStatus) || undefined,
    refundAmount: row.refund_amount != null ? Number(row.refund_amount) : undefined,
    refundDate: (row.refund_date as string) || undefined,
    refundReason: (row.refund_reason as string) || undefined,
    collectionMemo: (row.collection_memo as string) || undefined,
    createdBy: (row.created_by as string) || undefined,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  }
}

export function useAcademicSupport(studentId?: string) {
  return useQuery({
    queryKey: ['academic_support', studentId],
    enabled: !!studentId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('service_academic_support')
        .select('*')
        .eq('student_id', studentId as string)
        .order('created_at', { ascending: true })
      if (error) throw error
      return (data || []).map(mapRow)
    },
  })
}

/**
 * 쓰기용 입력 — 모든 칸이 `null` 도 받는다. `undefined` 는 「안 건드림」(수금만 고칠 때
 * Student 360 의 내용이 지워지면 안 된다), `null` 은 「지움」 이다. 종전에는 폼이 빈 칸을
 * `undefined` 로 보내 세일즈 기여자를 비울 수가 없었다.
 */
type ACWritable = Omit<AcademicSupportItem, 'id' | 'studentId' | 'createdAt' | 'updatedAt'>
export type AcademicSupportInput = { [K in keyof ACWritable]?: ACWritable[K] | null }

export function useCreateAcademicSupport() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: { studentId: string } & AcademicSupportInput) => {
      const { data, error } = await supabase.from('service_academic_support').insert({
        student_id: a.studentId,
        academy_name: a.academyName || null,
        subject: a.subject || null,
        service_month: a.serviceMonth || null,
        season: a.season || null,
        period_start: a.periodStart || null,
        period_end: a.periodEnd || null,
        notes: a.notes || null,
        billed_amount: a.billedAmount ?? null,
        // 통화를 안 적어 넣으면 달러로 받은 건도 원화로 저장돼, $500 이 ₩500 으로 잡힌다.
        currency: a.currency || 'KRW',
        sales_contributor_1: a.salesContributor1 || null,
        sales_contributor_2: a.salesContributor2 || null,
        created_by: a.createdBy || null,
      }).select().single()
      if (error) throw error
      return mapRow(data as Record<string, unknown>)
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['academic_support', v.studentId] }),
  })
}

export function useUpdateAcademicSupport() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: { id: string; studentId: string } & AcademicSupportInput) => {
      // Only set provided fields (partial update — billing edits in External
      // Fees must not wipe the program data from Student 360, and vice versa).
      const row: Record<string, unknown> = {}
      if (a.academyName !== undefined) row.academy_name = a.academyName || null
      if (a.subject !== undefined) row.subject = a.subject || null
      if (a.serviceMonth !== undefined) row.service_month = a.serviceMonth || null
      if (a.season !== undefined) row.season = a.season || null
      if (a.periodStart !== undefined) row.period_start = a.periodStart || null
      if (a.periodEnd !== undefined) row.period_end = a.periodEnd || null
      if (a.notes !== undefined) row.notes = a.notes || null
      if (a.salesContributor1 !== undefined) row.sales_contributor_1 = a.salesContributor1 || null
      if (a.salesContributor2 !== undefined) row.sales_contributor_2 = a.salesContributor2 || null
      if (a.billedAmount !== undefined) row.billed_amount = a.billedAmount ?? null
      if (a.paidAmount !== undefined) row.paid_amount = a.paidAmount ?? null
      if (a.currency !== undefined) row.currency = a.currency || 'KRW'
      if (a.collectionStatus !== undefined) row.collection_status = a.collectionStatus
      if (a.paidDate !== undefined) row.paid_date = a.paidDate || null
      if (a.contributor1Percentage !== undefined) row.contributor_1_percentage = a.contributor1Percentage ?? null
      if (a.contributor2Percentage !== undefined) row.contributor_2_percentage = a.contributor2Percentage ?? null
      if (a.contributor1Team !== undefined) row.contributor_1_team = a.contributor1Team || null
      if (a.contributor2Team !== undefined) row.contributor_2_team = a.contributor2Team || null
      if (a.refundStatus !== undefined) row.refund_status = a.refundStatus || null
      if (a.refundAmount !== undefined) row.refund_amount = a.refundAmount ?? null
      if (a.refundDate !== undefined) row.refund_date = a.refundDate || null
      if (a.refundReason !== undefined) row.refund_reason = a.refundReason || null
      if (a.collectionMemo !== undefined) row.collection_memo = a.collectionMemo || null
      const { error } = await supabase.from('service_academic_support').update(row).eq('id', a.id)
      if (error) throw error
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ['academic_support', v.studentId] })
      qc.invalidateQueries({ queryKey: ['service-program-fees'] })
      qc.invalidateQueries({ queryKey: ['incentives'] })
    },
  })
}

export function useDeleteAcademicSupport() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id }: { id: string; studentId: string }) => {
      const { error } = await supabase.from('service_academic_support').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['academic_support', v.studentId] }),
  })
}
