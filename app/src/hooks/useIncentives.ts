import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { fetchAllRows, fetchAllRowsByIds } from '@/lib/supabasePaging'
import { fixedAnchorInstallmentId, appliesToInstallment, installmentIncentive } from '@/lib/incentiveAmount'
import { canonicalPartnerName } from '@/lib/partners'

// ---------------------------------------------------------------------------
// Types & constants
// ---------------------------------------------------------------------------

export interface ContractIncentive {
  id: string
  contractId: string
  profileId: string | null
  profileName: string
  customName: string | null
  /** Resolved display name: profileName or customName */
  displayName: string
  incentiveType: 'partner_sales' | 'partner_fee' | 'cold_call' | 'total_revenue' | 'total_revenue_1_5' | 'external_fee' | 'service_team' | 'service_director' | 'sales_contribution'
  percentage: number
  /**
   * 금액 지정 — 정률이 아니라 '얼마' 로 약속한 인센티브.
   *
   * 원서서비스처럼 계약서 없이 구두로 잇는 건은 요율표가 없고 "이 건 팔았으니
   * 얼마" 로 정해진다. 적혀 있으면 percentage 대신 이 금액을 쓴다.
   *
   * 회차마다 되풀이되면 안 되므로 기준 회차 하나에만 걸린다 — 특정 회차에 건
   * 인센티브면 그 회차, 계약 전체에 건 것이면 첫 회차(= 첫 수금에 맞춰 지급).
   * 비어 있으면(기존 모든 줄) 종전과 똑같이 정률로 계산한다.
   */
  fixedAmount: number | null
  /** When set, this incentive applies only to that specific installment (extra payments) */
  installmentId: string | null
  /** 회차별 요율 오버라이드: { installmentId: percent }. 없는 회차는 기본 percentage 적용. */
  installmentOverrides: Record<string, number> | null
  createdAt: string
}

export interface IncentiveWithContract extends ContractIncentive {
  contractorName: string
  studentName: string
  totalAmount: number
  /** Sum of paid_amount from all paid installments for this contract */
  paidAmount: number
  currency: 'KRW' | 'USD'
  contractDate: string
  contractStatus: string
}

/** Per-installment incentive entry for finance views */
export interface IncentiveByInstallment {
  /** Unique key: incentiveId + installmentId */
  key: string
  incentiveId: string
  contractId: string
  installmentId: string
  installmentLabel: string  // 계약금, 중도금, 잔금
  installmentOrder: number
  paidDate: string
  paidAmount: number
  currency: 'KRW' | 'USD'
  contractDate: string
  contractorName: string
  studentName: string
  totalAmount: number
  /** Incentive definition */
  profileId: string | null
  displayName: string
  incentiveType: IncentiveType
  percentage: number
  /** Computed: paidAmount * percentage / 100 — 금액 지정 건이면 적어 둔 금액 그대로 */
  incentiveAmount: number
  /** 금액 지정 건인가. percentage 는 0 으로 오므로 '0% 짜리'와 구분하려면 이걸 본다. */
  isFixed: boolean
  /** Whether the underlying installment is paid */
  isPaid: boolean
  /** Due date for unpaid installments */
  dueDate: string
  /** The installment's expected amount (before payment) */
  installmentAmount: number
}

/**
 * 요율 표기 — 금액 지정 건은 요율이 없다.
 *
 * 금액 지정이면 percentage 가 0 으로 오는데, 그대로 찍으면 '0%' 가 되어
 * "인센티브가 0" 으로 읽힌다. 금액은 옆에 따로 찍히므로 여기서는 성격만 말한다.
 */
export function rateLabel(e: { isFixed?: boolean; percentage: number }): string {
  return e.isFixed ? '금액 지정' : `${e.percentage}%`
}

export const INCENTIVE_TYPES = {
  partner_sales: { labelKey: 'incentive.partnerSales', defaultPct: 20 },
  partner_fee: { labelKey: 'incentive.partnerFee', defaultPct: 10 },
  cold_call: { labelKey: 'incentive.coldCall', defaultPct: 4 },
  total_revenue: { labelKey: 'incentive.totalRevenue', defaultPct: 2 },
  total_revenue_1_5: { labelKey: 'incentive.totalRevenue1_5', defaultPct: 1.5 },
  external_fee: { labelKey: 'incentive.externalFee', defaultPct: 0 },
  service_team: { labelKey: 'incentive.serviceTeam', defaultPct: 1 },
  service_director: { labelKey: 'incentive.serviceDirector', defaultPct: 2 },
  sales_contribution: { labelKey: 'incentive.salesContribution', defaultPct: 2.5 },
} as const

export type IncentiveType = keyof typeof INCENTIVE_TYPES

// ---------------------------------------------------------------------------
// Mappers
// ---------------------------------------------------------------------------

function mapIncentive(row: Record<string, unknown>): ContractIncentive {
  const profile = row.profiles as Record<string, unknown> | null
  const profileName = (profile?.name as string) || ''
  const customName = (row.custom_name as string) || null
  return {
    id: row.id as string,
    contractId: row.contract_id as string,
    profileId: (row.profile_id as string) || null,
    profileName,
    customName,
    displayName: profileName || customName || '',
    incentiveType: row.incentive_type as ContractIncentive['incentiveType'],
    percentage: Number(row.percentage) || 0,
    fixedAmount: row.fixed_amount != null ? Number(row.fixed_amount) : null,
    installmentId: (row.installment_id as string) || null,
    installmentOverrides: (row.installment_overrides as Record<string, number>) || null,
    createdAt: row.created_at as string,
  }
}

function mapIncentiveWithContract(row: Record<string, unknown>): Omit<IncentiveWithContract, 'paidAmount'> {
  const base = mapIncentive(row)
  const contract = row.contracts as Record<string, unknown> | null
  return {
    ...base,
    contractorName: (contract?.contractor_name as string) || '',
    studentName: (contract?.student_name as string) || '',
    totalAmount: Number(contract?.total_amount) || 0,
    currency: ((contract?.currency as string) || 'KRW') as 'KRW' | 'USD',
    contractDate: (contract?.contract_date as string) || '',
    contractStatus: (contract?.status as string) || '',
  }
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

/** Fetch incentives for a specific contract, joining profile name */
export function useContractIncentives(contractId?: string) {
  return useQuery({
    queryKey: ['incentives', 'contract', contractId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('contract_incentives')
        .select('*, profiles:profile_id(id, name)')
        .eq('contract_id', contractId!)
        .order('created_at', { ascending: true })

      if (error) throw error
      return (data || []).map((r) => mapIncentive(r as Record<string, unknown>))
    },
    enabled: !!contractId,
  })
}

/** Fetch ALL incentives, joining contract & profile info, ordered by contract_date desc */
export function useAllIncentives() {
  return useQuery({
    queryKey: ['incentives', 'all'],
    queryFn: async () => {
      // 1. Fetch incentives with contract info
      // 인센티브·회차 모두 1000행을 넘길 수 있어 전량 페이지네이션 조회한다.
      const data = await fetchAllRows((from, to) =>
        supabase
          .from('contract_incentives')
          .select(
            '*, profiles:profile_id(id, name), contracts:contract_id(id, contractor_name, student_name, total_amount, currency, contract_date, status)',
          )
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to),
      )

      // 2. Collect unique contract IDs and fetch paid installment sums
      const contractIds = [...new Set(data.map((r) => r.contract_id as string))]
      const paidMap = new Map<string, number>()

      {
        const installments = await fetchAllRowsByIds(contractIds, (chunk, from, to) =>
          supabase
            .from('payment_installments')
            .select('contract_id, paid_amount, status')
            .in('contract_id', chunk)
            .eq('status', 'paid')
            .order('id', { ascending: true })
            .range(from, to),
        )

        for (const inst of installments) {
          const cid = inst.contract_id as string
          paidMap.set(cid, (paidMap.get(cid) || 0) + (Number(inst.paid_amount) || 0))
        }
      }

      const mapped = data.map((r) => {
        const base = mapIncentiveWithContract(r as Record<string, unknown>)
        return { ...base, paidAmount: paidMap.get(base.contractId) || 0 }
      })
      // Sort by contract_date descending
      mapped.sort((a, b) => (b.contractDate || '').localeCompare(a.contractDate || ''))
      return mapped
    },
  })
}

/**
 * Fetch per-installment incentive entries for finance views.
 * Each paid installment × each incentive definition = one entry.
 * Grouped/filtered by paidDate month in UI.
 */
export function useIncentivesByInstallment() {
  return useQuery({
    queryKey: ['incentives', 'by-installment'],
    queryFn: async () => {
      // 1. Fetch all incentive definitions with contract info
      const data = await fetchAllRows((from, to) =>
        supabase
          .from('contract_incentives')
          .select(
            '*, profiles:profile_id(id, name), contracts:contract_id(id, contractor_name, student_name, total_amount, currency, contract_date, status)',
          )
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to),
      )

      if (data.length === 0) return []

      // 2. Fetch ALL installments (paid + unpaid) for those contracts
      const contractIds = [...new Set(data.map((r) => r.contract_id as string))]

      const installments = await fetchAllRowsByIds(contractIds, (chunk, from, to) =>
        supabase
          .from('payment_installments')
          .select('id, contract_id, label, installment_order, amount, paid_amount, paid_date, due_date, status, category')
          .in('contract_id', chunk)
          .order('id', { ascending: true })
          .range(from, to),
      )

      if (installments.length === 0) return []

      // 3. Build per-installment map: contractId -> installments[]
      const instMap = new Map<string, Array<{
        id: string
        label: string
        installmentOrder: number
        amount: number
        paidAmount: number
        paidDate: string
        dueDate: string
        status: string
        category: string
      }>>()

      for (const inst of installments) {
        const cid = inst.contract_id as string
        if (!instMap.has(cid)) instMap.set(cid, [])
        instMap.get(cid)!.push({
          id: inst.id as string,
          label: inst.label as string,
          installmentOrder: (inst.installment_order as number) || 0,
          amount: Number(inst.amount) || 0,
          paidAmount: Number(inst.paid_amount) || 0,
          paidDate: (inst.paid_date as string) || '',
          dueDate: (inst.due_date as string) || '',
          status: (inst.status as string) || 'pending',
          category: (inst.category as string) || 'base',
        })
      }

      // 4. Cross-join with scoping:
      //    - Base incentives (installmentId=null): apply only to base installments
      //    - Installment-specific incentives: apply only to their specific installment
      const results: IncentiveByInstallment[] = []

      for (const row of data) {
        const inc = mapIncentive(row as Record<string, unknown>)
        const contract = (row as Record<string, unknown>).contracts as Record<string, unknown> | null
        const contractorName = (contract?.contractor_name as string) || ''
        const studentName = (contract?.student_name as string) || ''
        const totalAmount = Number(contract?.total_amount) || 0
        const currency = ((contract?.currency as string) || 'KRW') as 'KRW' | 'USD'
        const contractDate = (contract?.contract_date as string) || ''
        // 계약 취소/해지 시: 미지급(미래) 회차는 지급될 일이 없으므로 인센티브 생성 제외.
        // (이미 지급된 회차의 인센티브는 유지 — 환불 발생분은 환급(clawback)으로 별도 차감됨)
        const contractCancelled = ((contract?.status as string) || 'active') === 'cancelled'
          || ((contract?.status as string) || '') === 'terminated'

        const allInsts = instMap.get(inc.contractId) || []
        // 금액 지정이 걸릴 기준 회차 — 회차마다 되풀이되면 한 건에 여러 번 나간다
        const anchorId = fixedAnchorInstallmentId(allInsts)
        for (const pi of allInsts) {
          // Scope matching: base incentives → base installments only,
          // installment-specific incentives → that installment only.
          // 금액 지정은 기준 회차 하나에만. (lib/incentiveAmount 에 테스트가 있다)
          if (!appliesToInstallment(inc, pi, anchorId)) continue

          const isPaid = pi.status === 'paid' || (pi.paidAmount > 0 && pi.paidAmount >= pi.amount)
          // 취소·해지 계약의 미지급 회차는 스킵 (미래에 지급 안 될 돈 → 인센티브 없음)
          if (contractCancelled && !isPaid) continue
          // 부가세 10% 제외 후 인센티브 계산
          // 입금 완료: paid_amount 기준, 미입금: 예정 금액(amount) 기준
          const baseAmount = isPaid ? pi.paidAmount : pi.amount
          const amountExVat = Math.round(baseAmount / 1.1)
          // 회차별 요율 오버라이드: 해당 회차에 지정된 %가 있으면 그 값, 없으면 기본 percentage.
          // 금액 지정 건이면 적어 둔 금액 그대로(요율은 0으로 온다).
          const share = installmentIncentive(inc, amountExVat, pi.id)
          const effPct = share.percentage
          const incentiveAmount = share.amount
          results.push({
            key: `${inc.id}-${pi.id}`,
            incentiveId: inc.id,
            contractId: inc.contractId,
            installmentId: pi.id,
            installmentLabel: pi.label,
            installmentOrder: pi.installmentOrder,
            paidDate: pi.paidDate,
            paidAmount: isPaid ? pi.paidAmount : 0,
            currency,
            contractDate,
            contractorName,
            studentName,
            totalAmount,
            profileId: inc.profileId,
            displayName: inc.displayName,
            incentiveType: inc.incentiveType,
            percentage: effPct,
            incentiveAmount,
            isFixed: share.isFixed,
            isPaid,
            dueDate: pi.dueDate,
            installmentAmount: pi.amount,
          })
        }
      }

      // 5. Also include revenue shares (external fees) from extra installments
      //    These show as external_fee type entries in the finance views
      const allContractIds = [...new Set(data.map((r) => r.contract_id as string))]
      // Fetch extra installments for all contracts (paid only for external fees)
      const extraInsts = await fetchAllRowsByIds(allContractIds, (chunk, from, to) =>
        supabase
          .from('payment_installments')
          .select('id, contract_id, label, installment_order, amount, paid_amount, paid_date, due_date, status, category')
          .in('contract_id', chunk)
          .eq('category', 'extra')
          .eq('status', 'paid')
          .order('id', { ascending: true })
          .range(from, to),
      )

      if (extraInsts.length > 0) {
        const extraIds = extraInsts.map(e => e.id as string)
        const shares = await fetchAllRowsByIds(extraIds, (chunk, from, to) =>
          supabase
            .from('installment_revenue_shares')
            .select('*')
            .in('installment_id', chunk)
            .order('id', { ascending: true })
            .range(from, to),
        )

        if (shares.length > 0) {
          // Build a lookup: installmentId -> installment + contract info
          const extraLookup = new Map<string, { inst: typeof extraInsts[0]; contract: Record<string, unknown> | null }>()
          for (const ei of extraInsts) {
            // Find the matching contract from the incentive data
            const matchingRow = data.find(r => (r.contract_id as string) === (ei.contract_id as string))
            const contract = matchingRow ? (matchingRow as Record<string, unknown>).contracts as Record<string, unknown> | null : null
            extraLookup.set(ei.id as string, { inst: ei, contract })
          }

          for (const s of shares) {
            const lookup = extraLookup.get(s.installment_id as string)
            if (!lookup) continue
            const { inst, contract } = lookup
            results.push({
              key: `rs-${s.id}`,
              incentiveId: s.id as string,
              contractId: inst.contract_id as string,
              installmentId: inst.id as string,
              installmentLabel: inst.label as string,
              installmentOrder: (inst.installment_order as number) || 99,
              paidDate: (inst.paid_date as string) || '',
              paidAmount: Number(inst.paid_amount) || 0,
              currency: ((contract?.currency as string) || 'KRW') as 'KRW' | 'USD',
              contractDate: (contract?.contract_date as string) || '',
              contractorName: (contract?.contractor_name as string) || '',
              studentName: (contract?.student_name as string) || '',
              totalAmount: Number(contract?.total_amount) || 0,
              profileId: (s.recipient_profile_id as string) || null,
              displayName: (s.recipient_name as string) || '',
              incentiveType: 'external_fee' as IncentiveType,
              percentage: Number(s.percentage) || 0,
              incentiveAmount: Number(s.amount) || 0,
              isFixed: false,
              isPaid: true,
              dueDate: (inst.due_date as string) || '',
              installmentAmount: Number(inst.amount) || 0,
            })
          }
        }
      }

      // 6. Service programs (Student 360 EC + academic support) → external fee
      //    incentives. Each contributor with a % on a collected program earns
      //    billed_amount × % (attributed by contributor name).
      const programQueries = [
        { table: 'service_ec_activities', labelCol: 'partner', detailCol: 'program' },
        { table: 'service_academic_support', labelCol: 'academy_name', detailCol: 'subject' },
      ]
      for (const pq of programQueries) {
        const { data: progs } = await supabase
          .from(pq.table)
          .select('*, service_students:student_id(name)')
          .eq('collection_status', 'paid')
        for (const p of progs || []) {
          const billed = Number(p.billed_amount) || 0
          if (!billed) continue
          const student = p.service_students as Record<string, unknown> | null
          const studentName = (student?.name as string) || ''
          // 같은 학원이 '김효진' · '김효진수학' 처럼 여러 표기로 적혀 있어 통일한다
          const label = canonicalPartnerName(p[pq.labelCol] as string) || ''
          const detail = (p[pq.detailCol] as string) || ''
          const fullLabel = detail ? `${label} · ${detail}` : label
          const currency = ((p.currency as string) || 'KRW') as 'KRW' | 'USD'
          const paidDate = (p.paid_date as string) || ''
          const contributors = [
            { name: p.sales_contributor_1 as string | null, pct: Number(p.contributor_1_percentage) || 0 },
            { name: p.sales_contributor_2 as string | null, pct: Number(p.contributor_2_percentage) || 0 },
          ]
          contributors.forEach((c, idx) => {
            if (!c.name || !c.pct) return
            results.push({
              key: `sp-${p.id}-${idx}`,
              incentiveId: `${p.id}-${idx}`,
              contractId: '',
              installmentId: p.id as string,
              installmentLabel: fullLabel,
              installmentOrder: 99,
              paidDate,
              paidAmount: billed,
              currency,
              contractDate: '',
              contractorName: '',
              studentName,
              totalAmount: billed,
              profileId: null,
              displayName: c.name,
              incentiveType: 'external_fee' as IncentiveType,
              percentage: c.pct,
              incentiveAmount: Math.round((billed * c.pct) / 100),
              isFixed: false,
              isPaid: true,
              dueDate: '',
              installmentAmount: billed,
            })
          })
        }
      }

      // Sort: paid first (by paidDate desc), then unpaid (by dueDate asc)
      results.sort((a, b) => {
        if (a.isPaid !== b.isPaid) return a.isPaid ? -1 : 1
        if (a.isPaid) return (b.paidDate || '').localeCompare(a.paidDate || '')
        return (a.dueDate || '').localeCompare(b.dueDate || '')
      })
      return results
    },
  })
}

/** Insert a new incentive row */
export function useCreateIncentive() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: {
      contract_id: string
      profile_id?: string | null
      custom_name?: string | null
      incentive_type: IncentiveType
      percentage: number
      /** 정률 대신 금액으로 약속한 건 (원서서비스 등). 적으면 percentage 는 안 쓴다. */
      fixed_amount?: number | null
      installment_id?: string | null
    }) => {
      const row: Record<string, unknown> = {
        contract_id: input.contract_id,
        incentive_type: input.incentive_type,
        percentage: input.percentage,
      }
      if (input.fixed_amount != null && input.fixed_amount > 0) row.fixed_amount = input.fixed_amount
      if (input.profile_id) row.profile_id = input.profile_id
      if (input.custom_name) row.custom_name = input.custom_name
      if (input.installment_id) row.installment_id = input.installment_id
      const { data, error } = await supabase
        .from('contract_incentives')
        .insert(row)
        .select()
        .single()

      if (error) throw error
      return data
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['incentives'] })
      qc.invalidateQueries({ queryKey: ['contracts'] })
    },
  })
}

/** Delete a single incentive by id */
export function useDeleteIncentive() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('contract_incentives').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['incentives'] })
      qc.invalidateQueries({ queryKey: ['contracts'] })
    },
  })
}

/** 인센티브 1건의 회차별 요율 오버라이드 전체를 저장(빈 맵이면 null로 초기화). */
/**
 * 금액 지정 인센티브 금액을 고치거나 지운다.
 *
 * 0 이나 빈 값을 넣으면 null 로 지워 정률 계산으로 돌아간다 — 잘못 적은 금액을
 * 되돌릴 길이 없으면 결국 줄을 지웠다 다시 만들게 되고, 그러면 지급 상태 기록이
 * 끊긴다(지급완료 키가 인센티브 id 를 쓴다).
 */
export function useSetIncentiveFixedAmount() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ incentiveId, amount }: { incentiveId: string; amount: number | null }) => {
      const next = amount != null && amount > 0 ? Math.round(amount) : null
      const { error } = await supabase
        .from('contract_incentives')
        .update({ fixed_amount: next })
        .eq('id', incentiveId)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['incentives'] })
      qc.invalidateQueries({ queryKey: ['contracts'] })
    },
  })
}

/**
 * 이미 잡힌 인센티브의 요율만 고친다.
 *
 * 계약 수정 창에서 담당자를 고르면 그 사람이 이미 잡혀 있는 경우가 있다.
 * 그때 새로 만들면 두 번 나가므로, 있는 줄의 요율을 고치는 길을 따로 둔다.
 */
export function useSetIncentivePercentage() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ incentiveId, percentage }: { incentiveId: string; percentage: number }) => {
      const { error } = await supabase
        .from('contract_incentives')
        .update({ percentage })
        .eq('id', incentiveId)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['incentives'] })
      qc.invalidateQueries({ queryKey: ['contracts'] })
    },
  })
}

export function useSetIncentiveOverrides() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ incentiveId, overrides }: { incentiveId: string; overrides: Record<string, number> }) => {
      const cleaned = Object.keys(overrides).length > 0 ? overrides : null
      const { error } = await supabase
        .from('contract_incentives')
        .update({ installment_overrides: cleaned })
        .eq('id', incentiveId)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['incentives'] })
    },
  })
}

// ---------------------------------------------------------------------------
// External recipients (persistent custom names)
// ---------------------------------------------------------------------------

export interface IncentiveRecipient {
  id: string
  name: string
}

/** Fetch all saved external recipients */
export function useIncentiveRecipients() {
  return useQuery({
    queryKey: ['incentive-recipients'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('incentive_recipients')
        .select('id, name')
        .order('name', { ascending: true })
      if (error) throw error
      return (data || []) as IncentiveRecipient[]
    },
  })
}

/** Add a new external recipient and return it */
export function useCreateIncentiveRecipient() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (name: string) => {
      // Upsert to avoid duplicate errors
      const { data, error } = await supabase
        .from('incentive_recipients')
        .upsert({ name }, { onConflict: 'name' })
        .select()
        .single()
      if (error) throw error
      return data as IncentiveRecipient
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['incentive-recipients'] })
    },
  })
}

/** Delete ALL incentives for a given contract */
export function useDeleteContractIncentives() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (contractId: string) => {
      const { error } = await supabase
        .from('contract_incentives')
        .delete()
        .eq('contract_id', contractId)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['incentives'] })
      qc.invalidateQueries({ queryKey: ['contracts'] })
    },
  })
}
