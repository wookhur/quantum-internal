import { useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select, SelectContent, SelectItem, SelectTrigger,
} from '@/components/ui/select'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  Search, ChevronRight, ChevronDown, PenTool, FileText, ExternalLink, AlertTriangle,
} from 'lucide-react'
import { useServiceStudents } from '@/hooks/useServiceStudents'
import { useAllStudentApplications, type StudentApplication } from '@/hooks/useStudentApplications'
import {
  countApplicationStatuses, addStatusCounts, decidedCount, EMPTY_STATUS_COUNTS,
  type AppStatusCounts,
} from '@/lib/applicationTally'
import { useContracts } from '@/hooks/useContracts'
import { matchContractForStudent } from '@/lib/studentContractMatch'
import { isApplicationOnly, isPaidStudent } from '@/lib/serviceType'
import { compareStudentsKo, studentPickerLabel } from '@/lib/studentDisplay'
import { isArchivedStatus } from '@/pages/service/Student360Page'
import type { ServiceStudent } from '@/types'

const NO_EDITOR = '(미배정)'

/** 지원 상태별 칩 색. 결과가 난 것(합·불·대기)만 눈에 띄게 하고 나머지는 조용하게 둔다. */
const STATUS_CHIP: Record<string, string> = {
  '합격': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  '불합격': 'bg-rose-50 text-rose-700 border-rose-200',
  '대기(WL)': 'bg-amber-50 text-amber-700 border-amber-200',
  '제출완료': 'bg-blue-50 text-blue-700 border-blue-200',
  '준비중': 'bg-slate-50 text-slate-600 border-slate-200',
  '지원안함': 'bg-gray-100 text-gray-400 border-gray-200',
}

interface Row {
  student: ServiceStudent
  editor: string
  /** 계약(또는 학생정보)에 적힌 쓰기로 한 원서 수 */
  target: number
  apps: StudentApplication[]
  counts: AppStatusCounts
  /** 유료 원서서비스인데 계약관리에 등록이 없다 — 받을 돈이 안 잡힌 건 */
  noContract: boolean
}

export function ApplicationStatusPage() {
  const { data: students = [], isLoading } = useServiceStudents()
  const { data: appsByStudent } = useAllStudentApplications()
  const { data: contracts = [] } = useContracts()

  const [search, setSearch] = useState('')
  const [editorFilter, setEditorFilter] = useState('all')
  const [kindFilter, setKindFilter] = useState<'all' | 'application' | 'consulting'>('all')
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  const toggle = (id: string) => setExpanded(prev => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id); else next.add(id)
    return next
  })

  /**
   * 표에 올릴 학생 — 원서를 한 칸이라도 적었거나, 쓰기로 한 수가 있거나,
   * 원서서비스 학생이다. 마지막 조건이 있어야 '신청했는데 아직 아무것도 안 적은'
   * 사람이 빠지지 않는다. 그게 제일 먼저 눈에 띄어야 하는 줄이다.
   */
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = []
    for (const s of students) {
      if (isArchivedStatus(s.status)) continue
      const apps = appsByStudent?.get(s.id) || []
      const linked = matchContractForStudent(s, contracts)
      const target = linked?.applicationCount ?? s.applicationCount ?? 0
      if (apps.length === 0 && !target && !isApplicationOnly(s)) continue
      out.push({
        student: s,
        editor: s.essayEditor || NO_EDITOR,
        target,
        apps,
        counts: countApplicationStatuses(apps),
        noContract: isApplicationOnly(s) && isPaidStudent(s) && !linked,
      })
    }
    return out.sort((a, b) => compareStudentsKo(a.student, b.student))
  }, [students, appsByStudent, contracts])

  const editorOptions = useMemo(() => {
    const count = new Map<string, number>()
    for (const r of rows) count.set(r.editor, (count.get(r.editor) || 0) + 1)
    return [...count.entries()].sort((a, b) => {
      if (a[0] === NO_EDITOR) return 1
      if (b[0] === NO_EDITOR) return -1
      return a[0].localeCompare(b[0], 'ko')
    })
  }, [rows])

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter(r => {
      if (editorFilter !== 'all' && r.editor !== editorFilter) return false
      if (kindFilter === 'application' && !isApplicationOnly(r.student)) return false
      if (kindFilter === 'consulting' && isApplicationOnly(r.student)) return false
      if (!q) return true
      const hay = [
        r.student.name, r.student.koreanName, r.editor,
        ...r.apps.map(a => a.university || ''),
      ].join(' ').toLowerCase()
      return hay.includes(q)
    })
  }, [rows, search, editorFilter, kindFilter])

  const totals = useMemo(
    () => visible.reduce((acc, r) => addStatusCounts(acc, r.counts), EMPTY_STATUS_COUNTS),
    [visible],
  )
  /** 쓰기로 한 수 대비 아직 안 적은 칸 — 입력이 밀린 양이지 지원이 밀린 양은 아니다. */
  const targetGap = useMemo(
    () => visible.reduce((n, r) => n + Math.max(0, r.target - r.counts.filled), 0),
    [visible],
  )
  const noContractCount = useMemo(() => visible.filter(r => r.noContract).length, [visible])

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <PenTool className="size-5 text-primary" />
        <h1 className="text-2xl font-bold">원서 현황</h1>
        <span className="text-sm text-muted-foreground">
          학생별 원서 수 · 지원 학교 · 합불 · 배정된 에세이에디터
        </span>
      </div>

      {/* 합계 — 지금 걸러 보고 있는 범위의 합이다 */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        <StatCard label="학생" value={visible.length} unit="명" />
        <StatCard label="적힌 원서" value={totals.filled} unit="개" />
        <StatCard label="합격" value={totals.admitted} tone="emerald" />
        <StatCard label="불합격" value={totals.rejected} tone="rose" />
        <StatCard label="대기(WL)" value={totals.waitlisted} tone="amber" />
        <StatCard label="제출완료" value={totals.submitted} tone="blue" />
        <StatCard
          label="칸 비었음"
          value={targetGap}
          tone={targetGap > 0 ? 'slate' : undefined}
          hint="계약에 적힌 원서 수보다 적게 입력된 칸 수입니다"
        />
      </div>

      {noContractCount > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div>
            <b>유료 원서서비스 {noContractCount}명이 계약관리에 등록되어 있지 않습니다.</b>{' '}
            이 학생들의 금액은 매출·수금·미수금 어디에도 잡히지 않습니다. 계약서를 안 쓰셨다면{' '}
            <Link to="/consulting/clients" className="underline">계약관리</Link>
            에서 「🗣 구두 계약」 으로 등록해 주세요.
          </div>
        </div>
      )}

      <Card>
        <CardContent className="space-y-3 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="pl-8"
                placeholder="학생 · 학교 · 에디터 검색"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
            <Select value={editorFilter} onValueChange={v => setEditorFilter(v || 'all')}>
              <SelectTrigger className="w-[190px]">
                <span className="truncate">
                  {editorFilter === 'all' ? '전체 에세이에디터' : editorFilter}
                </span>
              </SelectTrigger>
              <SelectContent className="max-h-80">
                <SelectItem value="all">전체 에세이에디터</SelectItem>
                {editorOptions.map(([name, n]) => (
                  <SelectItem key={name} value={name}>{name} ({n})</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={kindFilter} onValueChange={v => setKindFilter((v || 'all') as typeof kindFilter)}>
              <SelectTrigger className="w-[160px]">
                <span className="truncate">
                  {kindFilter === 'application' ? '📝 원서서비스만'
                    : kindFilter === 'consulting' ? '컨설팅만' : '전체 서비스'}
                </span>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">전체 서비스</SelectItem>
                <SelectItem value="application">📝 원서서비스만</SelectItem>
                <SelectItem value="consulting">컨설팅만</SelectItem>
              </SelectContent>
            </Select>
            {(search || editorFilter !== 'all' || kindFilter !== 'all') && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => { setSearch(''); setEditorFilter('all'); setKindFilter('all') }}
              >
                필터 해제 ✕
              </Button>
            )}
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8" />
                <TableHead>학생</TableHead>
                <TableHead className="w-28">학년</TableHead>
                <TableHead className="w-40">에세이에디터</TableHead>
                <TableHead className="w-24 text-center">원서</TableHead>
                <TableHead className="w-16 text-center">준비중</TableHead>
                <TableHead className="w-16 text-center">제출</TableHead>
                <TableHead className="w-16 text-center">합격</TableHead>
                <TableHead className="w-16 text-center">불합격</TableHead>
                <TableHead className="w-16 text-center">대기</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && (
                <TableRow>
                  <TableCell colSpan={10} className="py-10 text-center text-sm text-muted-foreground">
                    불러오는 중…
                  </TableCell>
                </TableRow>
              )}
              {!isLoading && visible.length === 0 && (
                <TableRow>
                  <TableCell colSpan={10} className="py-10 text-center text-sm text-muted-foreground">
                    해당하는 학생이 없습니다.
                  </TableCell>
                </TableRow>
              )}
              {visible.map(r => {
                const open = expanded.has(r.student.id)
                const c = r.counts
                return [
                  <TableRow
                    key={r.student.id}
                    className="cursor-pointer"
                    onClick={() => toggle(r.student.id)}
                  >
                    <TableCell className="pr-0">
                      {open
                        ? <ChevronDown className="size-4 text-muted-foreground" />
                        : <ChevronRight className="size-4 text-muted-foreground" />}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium">{studentPickerLabel(r.student)}</span>
                        {isApplicationOnly(r.student) && (
                          <Badge variant="outline" className="h-4 border-sky-200 bg-sky-50 px-1 text-[9px] text-sky-700">
                            📝 원서
                          </Badge>
                        )}
                        {r.student.scholarship && (
                          <Badge variant="outline" className="h-4 border-violet-200 bg-violet-50 px-1 text-[9px] text-violet-700">
                            🎓 장학
                          </Badge>
                        )}
                        {r.noContract && (
                          <Badge
                            variant="outline"
                            className="h-4 border-amber-300 bg-amber-100 px-1 text-[9px] text-amber-800"
                            title="계약관리에 등록이 없습니다 — 매출·수금에 안 잡힙니다"
                          >
                            ⚠ 계약 없음
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">{r.student.grade || '—'}</TableCell>
                    <TableCell className="text-sm">
                      {r.editor === NO_EDITOR
                        ? <span className="text-muted-foreground">{NO_EDITOR}</span>
                        : <span>✏️ {r.editor}</span>}
                    </TableCell>
                    <TableCell className="text-center text-sm tabular-nums">
                      <span className="font-medium">{c.filled}</span>
                      {r.target > 0 && (
                        <span className={r.target > c.filled ? 'text-amber-700' : 'text-muted-foreground'}>
                          {' / '}{r.target}
                        </span>
                      )}
                    </TableCell>
                    <Num n={c.preparing} />
                    <Num n={c.submitted} tone="text-blue-700" />
                    <Num n={c.admitted} tone="text-emerald-700 font-semibold" />
                    <Num n={c.rejected} tone="text-rose-700" />
                    <Num n={c.waitlisted} tone="text-amber-700" />
                  </TableRow>,
                  open && (
                    <TableRow key={r.student.id + ':detail'} className="bg-muted/30 hover:bg-muted/30">
                      <TableCell />
                      <TableCell colSpan={9} className="py-3">
                        <AppList row={r} />
                      </TableCell>
                    </TableRow>
                  ),
                ]
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}

function Num({ n, tone }: { n: number; tone?: string }) {
  return (
    <TableCell className={`text-center text-sm tabular-nums ${n === 0 ? 'text-muted-foreground/40' : tone || ''}`}>
      {n || '—'}
    </TableCell>
  )
}

function StatCard({ label, value, unit, tone, hint }: {
  label: string
  value: number
  unit?: string
  tone?: 'emerald' | 'rose' | 'amber' | 'blue' | 'slate'
  hint?: string
}) {
  const color = tone === 'emerald' ? 'text-emerald-700'
    : tone === 'rose' ? 'text-rose-700'
    : tone === 'amber' ? 'text-amber-700'
    : tone === 'blue' ? 'text-blue-700'
    : tone === 'slate' ? 'text-slate-700'
    : ''
  return (
    <Card title={hint} className="py-0">
      <CardContent className="px-3 py-2.5">
        <div className="text-[11px] text-muted-foreground">{label}</div>
        <div className={`text-xl font-bold tabular-nums ${value === 0 ? 'text-muted-foreground/50' : color}`}>
          {value}
          {unit && <span className="ml-0.5 text-xs font-normal text-muted-foreground">{unit}</span>}
        </div>
      </CardContent>
    </Card>
  )
}

/** 펼친 줄 — 어느 학교에 어떤 유형으로 냈고 결과가 무엇인지. 수정은 Student 360 에서 한다. */
function AppList({ row }: { row: Row }) {
  const { apps, student, target, counts } = row
  const filledApps = apps.filter(a => (a.university || '').trim())
  const link = `/service/student-360?student=${student.id}`
  return (
    <div className="space-y-2">
      {filledApps.length === 0 ? (
        <div className="text-sm text-muted-foreground">
          아직 적힌 원서가 없습니다.
          {target > 0 && <> 쓰기로 한 원서는 <b>{target}개</b> 입니다.</>}
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {filledApps
            .slice()
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map(a => (
              <span
                key={a.id}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs ${
                  STATUS_CHIP[a.status || ''] || 'bg-white text-gray-600 border-gray-200'
                }`}
                title={a.deadline ? `마감 ${a.deadline}` : undefined}
              >
                <span className="font-medium">{a.university}</span>
                {a.appType && <span className="opacity-70">{a.appType}</span>}
                {a.status && <span className="opacity-90">· {a.status}</span>}
              </span>
            ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
        {decidedCount(counts) > 0 && (
          <span>
            결과 나온 원서 {decidedCount(counts)}개 — 합격 {counts.admitted} · 불합격 {counts.rejected} · 대기 {counts.waitlisted}
          </span>
        )}
        {counts.blank > 0 && <span>상태 미입력 {counts.blank}칸</span>}
        {counts.notApplying > 0 && <span>지원안함 {counts.notApplying}칸</span>}
        <Link to={link} className="inline-flex items-center gap-1 underline hover:text-foreground">
          <FileText className="size-3" /> Student 360 에서 수정 <ExternalLink className="size-3" />
        </Link>
      </div>
    </div>
  )
}
