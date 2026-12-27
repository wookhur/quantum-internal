import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { canonicalConsultantName, consultantNameKey } from '@/lib/consultants'
import type { PlanCurrency } from '@/lib/paymentPlan'

/**
 * 기간 분할 지급 — 사람에게 걸어 두는 '언제부터 언제까지, 총 얼마'.
 *
 * 에세이 에디터·단기 프리랜서는 미팅 횟수가 아니라 맡은 양으로 총액이 먼저
 * 정해지고 그걸 몇 달에 걸쳐 나눠 받는다. 그 약정을 여기에 적어 두면 매달
 * 청구 목록에 총액 ÷ 개월수가 한 줄씩 저절로 올라온다.
 */
export interface PartnerPaymentPlan {
  id: string
  /** consultantNameKey(이름) — 청구 목록과 맞추는 열쇠 */
  personKey: string
  /** 화면에 보여 줄 이름 (정규화된 표기) */
  personName: string
  startMonth: string      // 'YYYY-MM'
  endMonth: string        // 'YYYY-MM'
  totalAmount: number
  currency: PlanCurrency
  /** 무엇에 대한 돈인지 — 인보이스 항목명에 그대로 쓰인다 */
  note?: string
  createdBy?: string
  createdAt: string
  updatedAt: string
}

function mapRow(r: Record<string, unknown>): PartnerPaymentPlan {
  return {
    id: r.id as string,
    personKey: r.person_key as string,
    personName: (r.person_name as string) || '',
    startMonth: (r.start_month as string) || '',
    endMonth: (r.end_month as string) || '',
    totalAmount: Number(r.total_amount) || 0,
    currency: r.currency === 'USD' ? 'USD' : 'KRW',
    note: ((r.note as string) || '').trim() || undefined,
    createdBy: (r.created_by as string) || undefined,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
  }
}

/**
 * 전원의 기간 분할 지급 약정.
 *
 * 표가 아직 없으면 빈 목록을 돌려준다 — 마이그레이션 전에 인보이스 화면이
 * 통째로 비면 그 달 지급을 못 한다. partner_invoice_types 와 같은 방식이다.
 */
export function usePartnerPaymentPlans() {
  return useQuery({
    queryKey: ['partner-payment-plans'],
    queryFn: async (): Promise<PartnerPaymentPlan[]> => {
      const { data, error } = await supabase
        .from('partner_payment_plans')
        .select('*')
        .order('start_month', { ascending: false })
      if (error) {
        console.warn('partner_payment_plans not found:', error.message)
        return []
      }
      return (data || []).map(r => mapRow(r as Record<string, unknown>))
    },
  })
}

type PlanInput = {
  personName: string
  startMonth: string
  endMonth: string
  totalAmount: number
  currency: PlanCurrency
  note?: string
  createdBy?: string
}

function toRow(p: PlanInput) {
  const name = canonicalConsultantName(p.personName)
  return {
    person_key: consultantNameKey(name),
    person_name: name,
    start_month: p.startMonth,
    end_month: p.endMonth,
    total_amount: p.totalAmount,
    currency: p.currency,
    note: (p.note || '').trim() || null,
  }
}

export function useCreatePaymentPlan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (p: PlanInput) => {
      const { error } = await supabase
        .from('partner_payment_plans')
        .insert({ ...toRow(p), created_by: p.createdBy || null })
      if (error) throw error
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['partner-payment-plans'] }) },
  })
}

export function useUpdatePaymentPlan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...p }: PlanInput & { id: string }) => {
      const { error } = await supabase
        .from('partner_payment_plans')
        .update({ ...toRow(p), updated_at: new Date().toISOString() })
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['partner-payment-plans'] }) },
  })
}

export function useDeletePaymentPlan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('partner_payment_plans').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['partner-payment-plans'] }) },
  })
}

/** 그 사람에게 걸린 약정만 */
export function plansFor(plans: PartnerPaymentPlan[], name?: string): PartnerPaymentPlan[] {
  const key = consultantNameKey(name || '')
  if (!key) return []
  return plans.filter(p => p.personKey === key)
}

/**
 * 이 사람의 이 달이 분할 지급으로 덮여 있는가.
 * 덮여 있으면 미팅 횟수로 치는 에디터 청구는 띄우지 않는다 — 같은 일을 두 번 청구하게 된다.
 */
export function planCoversMonth(plans: PartnerPaymentPlan[], name: string | undefined, month: string): boolean {
  return plansFor(plans, name).some(p => p.startMonth <= month && month <= p.endMonth)
}
