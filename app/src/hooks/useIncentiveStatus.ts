import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

export interface IncentiveStatus {
  received: boolean
  receivedMonth?: string // 수령(클릭)한 달 YYYY-MM
  /**
   * 합의로 지급하지 않기로 한 줄.
   *
   * '지급완료' 와 구분해야 한다. 돈이 나간 적이 없는데 지급완료로 찍으면 지급
   * 원장이 거짓이 되고, 나중에 왜 안 줬는지도 남지 않는다. 실제로 강윤영·박여은
   * 10월분을 두고 그런 상황이 있었다 — 버그로 줄이 숨어 있던 것을 '합의대로
   * 처리된 것' 으로 착각할 뻔했다.
   */
  waived?: boolean
  waivedReason?: string
}

/** 인센티브 라인 키 → 수령 상태 맵 */
export function useIncentiveStatus() {
  const { data } = useQuery({
    queryKey: ['incentive_status'],
    queryFn: async () => {
      // waived 는 마이그레이션 전이면 컬럼이 없다. 그때 전체 조회가 실패하면 지급
      // 현황이 통째로 비어 모든 줄이 미지급으로 보이므로, 옛 컬럼만으로 한 번 더 받는다.
      let rows: Record<string, unknown>[] | null = null
      const full = await supabase.from('incentive_status').select('key, received, received_month, waived, waived_reason')
      if (full.error) {
        console.warn('incentive_status.waived 조회 실패(마이그레이션 전?):', full.error.message)
        const basic = await supabase.from('incentive_status').select('key, received, received_month')
        if (basic.error) throw basic.error
        rows = (basic.data || []) as Record<string, unknown>[]
      } else {
        rows = (full.data || []) as Record<string, unknown>[]
      }
      const m = new Map<string, IncentiveStatus>()
      for (const r of rows) {
        m.set(r.key as string, {
          received: !!r.received,
          receivedMonth: (r.received_month as string) || undefined,
          waived: r.waived === true,
          waivedReason: (r.waived_reason as string) || undefined,
        })
      }
      return m
    },
    staleTime: 30_000,
  })
  return data || new Map<string, IncentiveStatus>()
}

/**
 * 줄 하나를 '합의로 지급 안 함' 으로 끄거나 되돌린다.
 *
 * 지급완료(received)와 따로 둔다 — 돈이 나간 것과 안 주기로 한 것은 다른 사실이고,
 * 재무 집계·지급 원장에서 섞이면 안 된다.
 */
export function useSetIncentiveWaived() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ key, waived, reason }: { key: string; waived: boolean; reason?: string }) => {
      const { error } = await supabase.from('incentive_status').upsert({
        key,
        waived,
        waived_reason: waived ? (reason || null) : null,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'key' })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['incentive_status'] }),
  })
}

/** 라인 수령 상태 토글: received=true면 receivedMonth 저장, false면 해제 */
export function useSetIncentiveReceived() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ key, received, month }: { key: string; received: boolean; month: string }) => {
      const { error } = await supabase.from('incentive_status').upsert({
        key,
        received,
        received_month: received ? month : null,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'key' })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['incentive_status'] }),
  })
}

/** 여러 라인 수령 상태 일괄 upsert (소급 일괄 기록용). */
export function useBulkSetIncentiveReceived() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (rows: { key: string; received: boolean; month: string }[]) => {
      if (!rows.length) return
      const payload = rows.map(r => ({
        key: r.key,
        received: r.received,
        received_month: r.received ? r.month : null,
        updated_at: new Date().toISOString(),
      }))
      const { error } = await supabase.from('incentive_status').upsert(payload, { onConflict: 'key' })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['incentive_status'] }),
  })
}
