import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { canonicalPartnerName } from '@/lib/partners'
import type { CollectionStatus, RefundStatus } from '@/types'

export interface ECActivity {
  id: string
  studentId: string
  partner?: string
  periodStart?: string
  periodEnd?: string
  program?: string
  serviceMonth?: string   // 교육비 처리 월 (1월..12월 / 여름특강 / 겨울특강)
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
  /** 수금 처리 때 적어 두는 특이사항. Student 360 의 프로그램 메모와 섞이면 안 돼 따로 둔다. */
  collectionMemo?: string
  createdBy?: string
  createdAt: string
  updatedAt: string
}

/**
 * 쓰기용 입력 — 모든 칸이 `null` 도 받는다.
 *
 * 수정에서 `undefined` 와 `null` 은 뜻이 다르다. `undefined` 는 「이 칸은 안 건드림」
 * (서비스입금관리에서 수금만 고칠 때 Student 360 에 적은 프로그램 내용이 지워지면
 * 안 되므로 필요하다), `null` 은 「지움」 이다.
 *
 * 폼이 빈 칸을 `undefined` 로 보내면 지울 방법이 없어진다 — 세일즈 기여자 2 를
 * 비우고 저장해도 예전 이름이 그대로 남던 것이 이것이다.
 */
type ECWritable = Omit<ECActivity, 'id' | 'studentId' | 'createdAt' | 'updatedAt'>
export type ECActivityInput = { [K in keyof ECWritable]?: ECWritable[K] | null }

function mapRow(row: Record<string, unknown>): ECActivity {
  return {
    id: row.id as string,
    studentId: row.student_id as string,
    partner: canonicalPartnerName(row.partner as string) || undefined,
    periodStart: (row.period_start as string) || undefined,
    periodEnd: (row.period_end as string) || undefined,
    program: (row.program as string) || undefined,
    serviceMonth: (row.service_month as string) || undefined,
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

export function useECActivities(studentId?: string) {
  return useQuery({
    queryKey: ['ec_activities', studentId],
    enabled: !!studentId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('service_ec_activities')
        .select('*')
        .eq('student_id', studentId as string)
        .order('created_at', { ascending: true })
      if (error) throw error
      return (data || []).map(mapRow)
    },
  })
}

/** 전체 학생의 EC 파트너사 신청 목록 (Student360 필터용). student_id + partner 만 가볍게 조회.
 *  partner는 EC 추가 폼의 'Partner' 드롭다운과 동일한 회사명으로 정규화(canonicalPartnerName). */
export function useAllECPartners() {
  return useQuery({
    queryKey: ['ec_partners_all'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('service_ec_activities')
        .select('student_id, partner')
        .not('partner', 'is', null)
      if (error) throw error
      return (data || [])
        .map(r => ({ studentId: r.student_id as string, partner: (canonicalPartnerName(r.partner as string) || '').trim() }))
        .filter(r => r.partner !== '')
    },
  })
}

export function useCreateECActivity() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: { studentId: string } & ECActivityInput) => {
      const { data, error } = await supabase.from('service_ec_activities').insert({
        student_id: a.studentId,
        partner: a.partner || null,
        period_start: a.periodStart || null,
        period_end: a.periodEnd || null,
        program: a.program || null,
        service_month: a.serviceMonth || null,
        billed_amount: a.billedAmount ?? null,
        // 통화를 안 적어 넣으면 달러로 받은 건도 원화로 저장돼, 서비스입금관리에서
        // ₩47,500 처럼 1/1000 짜리 금액으로 보인다.
        currency: a.currency || 'KRW',
        sales_contributor_1: a.salesContributor1 || null,
        sales_contributor_2: a.salesContributor2 || null,
        created_by: a.createdBy || null,
      }).select().single()
      if (error) throw error
      return mapRow(data as Record<string, unknown>)
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['ec_activities', v.studentId] }),
  })
}

export function useUpdateECActivity() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: { id: string; studentId: string } & ECActivityInput) => {
      // Only set provided fields, so an admin editing billing in External Fees
      // doesn't wipe the program data entered in Student 360 (and vice versa).
      const row: Record<string, unknown> = {}
      if (a.partner !== undefined) row.partner = a.partner || null
      if (a.periodStart !== undefined) row.period_start = a.periodStart || null
      if (a.periodEnd !== undefined) row.period_end = a.periodEnd || null
      if (a.program !== undefined) row.program = a.program || null
      if (a.serviceMonth !== undefined) row.service_month = a.serviceMonth || null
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
      const { error } = await supabase.from('service_ec_activities').update(row).eq('id', a.id)
      if (error) throw error
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ['ec_activities', v.studentId] })
      qc.invalidateQueries({ queryKey: ['service-program-fees'] })
      qc.invalidateQueries({ queryKey: ['incentives'] })
    },
  })
}

export function useDeleteECActivity() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id }: { id: string; studentId: string }) => {
      const { error } = await supabase.from('service_ec_activities').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['ec_activities', v.studentId] }),
  })
}
