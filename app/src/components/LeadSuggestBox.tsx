import { useMemo } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { UserCheck, X, Check } from 'lucide-react'
import {
  suggestLeadsForContract,
  leadToContractPatch,
  changedFields,
  SUGGEST_REASON_LABEL,
  PATCH_FIELD_LABEL,
  type SuggestLead,
  type TypedPerson,
  type LeadContractPatch,
} from '@/lib/leadSuggestForContract'

interface Props {
  /** 지금 폼에 적혀 있는 사람 정보 — 이걸로 리드를 찾는다 */
  typed: TypedPerson
  leads: SuggestLead[]
  /** 폼 전체. 「가져오면 무엇이 바뀌는지」 를 세는 데 쓴다 */
  current: Record<string, unknown>
  /** 이미 가져온 리드 */
  appliedLeadId?: string
  onApply: (lead: SuggestLead, patch: LeadContractPatch) => void
  dismissed: boolean
  onDismiss: () => void
  onUndismiss: () => void
}

/** 전화는 뒷자리만 — 누군지 알아보는 데는 충분하고, 화면이 번호로 차지 않는다 */
function tailPhone(raw?: string): string {
  const d = (raw || '').replace(/\D/g, '')
  return d.length >= 4 ? `···${d.slice(-4)}` : ''
}

/**
 * 계약을 쓰는 중에 「이 사람 리드관리에 있습니다」 하고 알려 주는 칸.
 *
 * 자동으로 채우지는 않는다. 동명이인이 있고(이 데이터에 실제로 있다) 리드 쪽
 * 정보가 더 오래된 경우도 있어서, 고르는 건 사람이 해야 한다.
 */
export function LeadSuggestBox({
  typed, leads, current, appliedLeadId, onApply, dismissed, onDismiss, onUndismiss,
}: Props) {
  const suggestions = useMemo(
    () => suggestLeadsForContract(typed, leads),
    [typed, leads],
  )
  const applied = useMemo(
    () => (appliedLeadId ? leads.find(l => l.id === appliedLeadId) : undefined),
    [appliedLeadId, leads],
  )

  if (applied) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
        <Check className="size-3.5 shrink-0" />
        <span>
          <b>{applied.studentName || applied.parentName}</b> 리드에서 가져왔습니다. 이 계약은 그 리드에 연결됩니다.
        </span>
        <span className="text-emerald-700/70">바꿔야 할 칸은 그냥 고쳐 쓰시면 됩니다.</span>
      </div>
    )
  }

  if (!suggestions.length) return null

  if (dismissed) {
    return (
      <button
        type="button"
        onClick={onUndismiss}
        className="text-left text-[11px] text-muted-foreground underline underline-offset-2 hover:text-foreground"
      >
        리드관리에 같은 분이 {suggestions.length}명 있습니다 — 다시 보기
      </button>
    )
  }

  return (
    <div className="space-y-2 rounded-md border border-blue-200 bg-blue-50/60 px-3 py-2.5">
      <div className="flex items-start justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-medium text-blue-900">
          <UserCheck className="size-3.5 shrink-0" />
          리드관리에 이 분이 있습니다 — 눌러서 정보를 가져오세요
        </p>
        <button
          type="button"
          onClick={onDismiss}
          title="닫기"
          className="shrink-0 rounded p-0.5 text-blue-900/60 hover:bg-blue-100 hover:text-blue-900"
        >
          <X className="size-3.5" />
        </button>
      </div>

      <ul className="space-y-1.5">
        {suggestions.map(({ lead, reason }) => {
          const patch = leadToContractPatch(lead)
          const changes = changedFields(patch, current)
          const detail = [
            lead.parentName ? `학부모 ${lead.parentName}` : '',
            tailPhone(lead.phone),
            lead.currentSchool,
            lead.grade,
          ].filter(Boolean).join(' · ')
          return (
            <li
              key={lead.id}
              className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border bg-white px-2.5 py-1.5"
            >
              <span className="text-sm font-medium">{lead.studentName || '(학생 이름 없음)'}</span>
              {detail && <span className="text-[11px] text-muted-foreground">{detail}</span>}
              <Badge variant="outline" className="shrink-0 border-blue-200 bg-blue-50 px-1.5 py-0 text-[10px] font-normal text-blue-700">
                {SUGGEST_REASON_LABEL[reason]}
              </Badge>
              <span className="flex-1" />
              {/* 채워질 칸을 미리 보여 준다 — 눌렀더니 엉뚱한 게 덮였다는 일이 없게 */}
              <span className="text-[10px] text-muted-foreground">
                {changes.length
                  ? `${changes.map(f => PATCH_FIELD_LABEL[f]).join(' · ')} 채움`
                  : '채울 내용 없음'}
              </span>
              <Button
                size="sm"
                variant="outline"
                className="h-7 shrink-0 border-blue-300 px-2 text-xs text-blue-700 hover:bg-blue-50 hover:text-blue-900"
                disabled={!changes.length}
                onClick={() => onApply(lead, patch)}
              >
                가져오기
              </Button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
