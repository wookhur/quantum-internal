import { useState, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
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
  Search, ChevronRight, ChevronDown, PenTool, FileText, ExternalLink, AlertTriangle, Users, Trophy,
} from 'lucide-react'
import {
  buildAdmissionsReport, sumRounds, admitRate, ROUND_LABEL, type SchoolEntry,
} from '@/lib/admissionsReport'
import { useServiceStudents } from '@/hooks/useServiceStudents'
import { useAllStudentApplications, type StudentApplication } from '@/hooks/useStudentApplications'
import {
  countApplicationStatuses, addStatusCounts, decidedCount, EMPTY_STATUS_COUNTS,
  effectiveEditor, NO_EDITOR, ADMITTED_STATUS,
  type AppStatusCounts,
} from '@/lib/applicationTally'
import { useContracts } from '@/hooks/useContracts'
import { matchContractForStudent } from '@/lib/studentContractMatch'
import { isApplicationOnly, isPaidStudent } from '@/lib/serviceType'
import { compareStudentsKo, studentPickerLabel } from '@/lib/studentDisplay'
import { isArchivedStatus, Student360Page } from '@/pages/service/Student360Page'
import type { ServiceStudent } from '@/types'

/** 지원 상태별 칩 색. 결과가 난 것(합·불·대기)만 눈에 띄게 하고 나머지는 조용하게 둔다. */
const STATUS_CHIP: Record<string, string> = {
  '합격': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  '불합격': 'bg-rose-50 text-rose-700 border-rose-200',
  '대기(WL)': 'bg-amber-50 text-amber-700 border-amber-200',
  // 결과가 아니라 '정시로 넘어갔다' 는 표시. 합·불과 헷갈리지 않게 다른 색으로 둔다.
  'Deferred': 'bg-indigo-50 text-indigo-700 border-indigo-200',
  '제출완료': 'bg-blue-50 text-blue-700 border-blue-200',
  '준비중': 'bg-slate-50 text-slate-600 border-slate-200',
  '지원안함': 'bg-gray-100 text-gray-400 border-gray-200',
}

interface Row {
  student: ServiceStudent
  /** 학생 기본 담당 — 학교별로 안 적은 원서는 이 사람 몫 */
  defaultEditor: string
  /** 이 학생 원서를 실제로 맡은 사람들 (학교별 담당 반영), 원서 많은 순 */
  editors: { name: string; count: number }[]
  /** 계약(또는 학생정보)에 적힌 쓰기로 한 원서 수 */
  target: number
  apps: StudentApplication[]
  counts: AppStatusCounts
  /** 유료 원서서비스인데 계약관리에 등록이 없다 — 받을 돈이 안 잡힌 건 */
  noContract: boolean
}

/**
 * 원서 현황 — 두 가지 보기.
 *
 *   학생 (기본) : Student 360 과 똑같은 구성. 왼쪽 학생 목록, 오른쪽 학생 정보부터
 *                 원서·에세이·미팅까지 전부 같은 순서로 나온다. 원서서비스 학생이
 *                 Student 360 에서 빠져 이쪽으로 왔으므로, 하던 일을 그대로 할 수
 *                 있어야 한다 — 그래서 들어오면 이 화면이다.
 *   표          : 학생 × 에디터 × 원서 수 × 합·불·대기 를 한 장으로(`?view=table`).
 *
 * 별도 메뉴가 아니라 같은 주소 안의 보기 전환으로 둔다 — 권한도 원서 현황 하나로 끝난다.
 */
export function ApplicationStatusPage() {
  const [searchParams, setSearchParams] = useSearchParams()

  if (searchParams.get('view') === 'table') {
    return <ApplicationStatusTable onBack={() => setSearchParams({})} />
  }
  return <Student360Page scope="application" />
}

function ApplicationStatusTable({ onBack }: { onBack: () => void }) {
  const { data: students = [], isLoading } = useServiceStudents()
  const { data: appsByStudent } = useAllStudentApplications()
  const { data: contracts = [] } = useContracts()

  const [search, setSearch] = useState('')
  const [editorFilter, setEditorFilter] = useState('all')
  // 이 화면 몫은 원서서비스 학생이다. 컨설팅 학생의 원서까지 보고 싶을 때(학교별 합격
  // 통계 같은 것)만 드롭다운에서 범위를 넓힌다.
  const [kindFilter, setKindFilter] = useState<'all' | 'application' | 'consulting'>('application')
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
      // 대학명이 적힌 원서만 센다 — 빈 칸에는 담당이 붙을 수 없다
      const byEditor = new Map<string, number>()
      for (const a of apps) {
        if (!(a.university || '').trim()) continue
        const e = effectiveEditor(a, s)
        byEditor.set(e, (byEditor.get(e) || 0) + 1)
      }
      out.push({
        student: s,
        defaultEditor: s.essayEditor || NO_EDITOR,
        editors: [...byEditor.entries()]
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko')),
        target,
        apps,
        counts: countApplicationStatuses(apps),
        noContract: isApplicationOnly(s) && isPaidStudent(s) && !linked,
      })
    }
    return out.sort((a, b) => compareStudentsKo(a.student, b.student))
  }, [students, appsByStudent, contracts])

  /** 이 줄에 등장하는 담당자 전부 — 원서가 하나도 없으면 학생 기본 담당으로 본다 */
  const editorsOf = (r: Row) => (r.editors.length > 0 ? r.editors.map(e => e.name) : [r.defaultEditor])

  const editorOptions = useMemo(() => {
    const count = new Map<string, number>()
    for (const r of rows) for (const name of editorsOf(r)) count.set(name, (count.get(name) || 0) + 1)
    return [...count.entries()].sort((a, b) => {
      if (a[0] === NO_EDITOR) return 1
      if (b[0] === NO_EDITOR) return -1
      return a[0].localeCompare(b[0], 'ko')
    })
  }, [rows])

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter(r => {
      if (editorFilter !== 'all' && !editorsOf(r).includes(editorFilter)) return false
      if (kindFilter === 'application' && !isApplicationOnly(r.student)) return false
      if (kindFilter === 'consulting' && isApplicationOnly(r.student)) return false
      if (!q) return true
      const hay = [
        r.student.name, r.student.koreanName, r.defaultEditor,
        ...editorsOf(r),
        ...r.apps.map(a => a.university || ''),
      ].join(' ').toLowerCase()
      return hay.includes(q)
    })
  }, [rows, search, editorFilter, kindFilter])

  /**
   * 에디터별 원서 수 — 누가 몇 개를 맡았는지, 담당 분담 현황.
   *
   * 돈의 근거가 아니다. 관리비는 원서·에세이 서비스 플랜이 정하고, 정규직 담당자는
   * 학생 담당이 곧 업무라 관리비가 따로 나가지 않는다. 여기 적힌 수를 지급 근거로
   * 읽으면 안 나갈 돈을 계산하게 된다.
   *
   * 지금 걸러 보고 있는 범위 안에서만 센다.
   */
  const byEditor = useMemo(() => {
    const m = new Map<string, { apps: number; students: number; admitted: number }>()
    for (const r of visible) {
      const seen = new Set<string>()
      for (const a of r.apps) {
        if (!(a.university || '').trim()) continue
        const name = effectiveEditor(a, r.student)
        const cur = m.get(name) || { apps: 0, students: 0, admitted: 0 }
        cur.apps += 1
        if (a.status === ADMITTED_STATUS) cur.admitted += 1
        if (!seen.has(name)) { cur.students += 1; seen.add(name) }
        m.set(name, cur)
      }
    }
    return [...m.entries()]
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.apps - a.apps || a.name.localeCompare(b.name, 'ko'))
  }, [visible])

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
      <div className="flex flex-wrap items-center gap-2">
        <PenTool className="size-5 text-primary" />
        <h1 className="text-2xl font-bold">원서 현황</h1>
        <span className="text-sm text-muted-foreground">
          학생별 원서 수 · 지원 학교 · 합불 · 배정된 에세이에디터
        </span>
        <Button size="sm" variant="outline" className="ml-auto" onClick={onBack}>
          <Users className="mr-1 size-4" /> 학생 목록으로
        </Button>
      </div>

      {/* 합계 — 지금 걸러 보고 있는 범위의 합이다 */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
        <StatCard label="학생" value={visible.length} unit="명" />
        <StatCard label="적힌 원서" value={totals.filled} unit="개" />
        <StatCard label="합격" value={totals.admitted} tone="emerald" />
        <StatCard label="불합격" value={totals.rejected} tone="rose" />
        <StatCard label="대기(WL)" value={totals.waitlisted} tone="amber" />
        <StatCard
          label="Deferred"
          value={totals.deferred}
          tone="indigo"
          hint="얼리에서 정시로 넘어간 원서입니다. 합격률 계산에는 들어가지 않습니다"
        />
        <StatCard label="제출완료" value={totals.submitted} tone="blue" />
        <StatCard
          label="칸 비었음"
          value={targetGap}
          tone={targetGap > 0 ? 'slate' : undefined}
          hint="계약에 적힌 원서 수보다 적게 입력된 칸 수입니다"
        />
      </div>

      {/* 입시 실적 — 학생이 아니라 학교 쪽에서 본 결과표 */}
      <AdmissionsReportPanel
        rows={visible}
        narrowed={kindFilter !== 'all'}
        onWiden={() => setKindFilter('all')}
      />

      {noContractCount > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div>
            <b>원서서비스 {noContractCount}명이 계약관리에 등록되어 있지 않습니다.</b>{' '}
            이 학생들의 금액은 매출·수금·미수금 어디에도 잡히지 않습니다. 계약서를 안 쓰셨다면{' '}
            <Link to="/consulting/clients" className="underline">계약관리</Link>
            에서 「🗣 구두 계약」 으로 등록해 주세요.
          </div>
        </div>
      )}

      {/* 에디터별 담당 분담 — 학교마다 담당이 다를 수 있으므로 학생 수가 아니라 원서 수로 센다.
          지급 근거가 아니다(위 byEditor 주석 참고). */}
      {byEditor.length > 0 && (
        <Card className="py-0">
          <CardContent className="px-3 py-2.5">
            <div className="mb-1.5 text-[11px] text-muted-foreground">
              에디터별 담당 원서 수{' '}
              <span className="opacity-70">· 지금 보고 있는 범위 · 눌러서 걸러 보기 · 지급 금액과는 별개입니다</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {byEditor.map(e => {
                const active = editorFilter === e.name
                return (
                  <button
                    key={e.name}
                    type="button"
                    onClick={() => setEditorFilter(active ? 'all' : e.name)}
                    className={`rounded-md border px-2 py-1 text-xs transition-colors ${
                      active
                        ? 'border-gray-900 bg-white font-semibold'
                        : 'border-input hover:bg-muted/50'
                    }`}
                    title={`${e.name} · 학생 ${e.students}명 · 원서 ${e.apps}개 · 합격 ${e.admitted}개`}
                  >
                    {e.name === NO_EDITOR ? NO_EDITOR : `✏️ ${e.name}`}
                    <span className="ml-1.5 tabular-nums">{e.apps}개</span>
                    <span className="ml-1 text-muted-foreground tabular-nums">· {e.students}명</span>
                    {e.admitted > 0 && (
                      <span className="ml-1 text-emerald-700 tabular-nums">· 합격 {e.admitted}</span>
                    )}
                    {active && ' ✕'}
                  </button>
                )
              })}
            </div>
          </CardContent>
        </Card>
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
            {(search || editorFilter !== 'all' || kindFilter !== 'application') && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => { setSearch(''); setEditorFilter('all'); setKindFilter('application') }}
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
                          <Badge variant="outline" className="h-4 px-1 text-[9px]">
                            장학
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
                    {/* 한 학생을 여러 에디터가 나눠 맡으면 여기 그대로 나온다 */}
                    <TableCell className="text-sm">
                      {r.editors.length === 0 ? (
                        r.defaultEditor === NO_EDITOR
                          ? <span className="text-muted-foreground">{NO_EDITOR}</span>
                          : <span className="text-muted-foreground">✏️ {r.defaultEditor}</span>
                      ) : (
                        <div className="flex flex-col gap-0.5">
                          {r.editors.map(e => (
                            <span key={e.name} className={e.name === NO_EDITOR ? 'text-muted-foreground' : ''}>
                              {e.name === NO_EDITOR ? NO_EDITOR : `✏️ ${e.name}`}
                              {r.editors.length > 1 && (
                                <span className="ml-1 text-[11px] text-muted-foreground tabular-nums">{e.count}개</span>
                              )}
                            </span>
                          ))}
                        </div>
                      )}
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

/** 결과 묶음 한 줄 — 「Early 합격 3개교   Cornell University 김채원, 안필립   …」 */
function SchoolList({ label, tone, entries, hint }: {
  label: string
  tone: string
  entries: SchoolEntry[]
  hint?: string
}) {
  if (entries.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold ${tone}`} title={hint}>
        {label} {entries.length}개교
      </span>
      {entries.map(e => (
        <span
          key={e.university}
          className="inline-flex items-baseline gap-1 rounded-md border bg-white px-2 py-0.5 text-xs"
        >
          <b className="font-medium">{e.university}</b>
          {e.count > 1 && <span className="tabular-nums text-muted-foreground">×{e.count}</span>}
          <span className="text-muted-foreground">{e.students.join(', ')}</span>
        </span>
      ))}
    </div>
  )
}

/** 실적 표 숫자 한 칸 — 0 은 눈에 안 띄게 */
function Cell({ n, tone = '' }: { n: number; tone?: string }) {
  return (
    <TableCell className={`py-1.5 text-center text-sm tabular-nums ${n === 0 ? 'text-muted-foreground/40' : tone}`}>
      {n}
    </TableCell>
  )
}

/**
 * 입시 실적 — 학생이 아니라 학교 쪽에서 본 결과표.
 *
 * 위의 표가 '학생별로 몇 개 썼고 몇 개 붙었나' 라면 이건 '어느 학교에 썼고 어디서
 * 붙었나' 다. 얼리와 정시를 한 줄에 섞지 않는다 — 얼리는 원서 한 장으로 받은
 * 결과고 정시는 여러 장 중 하나라, 섞으면 얼리를 얼마나 잘 썼는지가 안 보인다.
 *
 * 지금 걸러 보고 있는 범위의 실적이다. 기본 보기는 원서서비스 학생만이라, 컨설팅
 * 학생까지 합친 전체 실적을 보려면 범위를 넓혀야 한다 — 그래서 좁혀진 상태면
 * 바로 넓힐 수 있는 버튼을 같이 둔다.
 */
function AdmissionsReportPanel({ rows, narrowed, onWiden }: {
  rows: Row[]
  narrowed: boolean
  onWiden: () => void
}) {
  const [open, setOpen] = useState(true)
  const [showApplied, setShowApplied] = useState(false)

  const report = useMemo(
    () => buildAdmissionsReport(
      rows.flatMap(r => r.apps.map(a => ({
        university: a.university,
        status: a.status,
        appType: a.appType,
        studentName: r.student.koreanName || r.student.name,
      }))),
    ),
    [rows],
  )

  if (report.totalApps === 0) return null
  const total = sumRounds(report.rounds)
  const totalRate = admitRate(total)

  return (
    <Card className="py-0">
      <CardContent className="space-y-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Trophy className="size-4 text-amber-600" />
          <h2 className="text-sm font-semibold">입시 실적</h2>
          <span className="text-[11px] text-muted-foreground">
            낸 원서 {report.totalApps}장 · 학생 {report.studentsApplied}명 · 합격{' '}
            <b className="text-emerald-700">{report.totalAdmits}개교</b> · 한 군데라도 붙은 학생{' '}
            <b className="text-emerald-700">{report.studentsAdmitted}명</b>
            {totalRate !== undefined && <> · 합격률 <b>{totalRate}%</b></>}
          </span>
          {narrowed && (
            <button onClick={onWiden} className="text-[11px] text-sky-700 underline hover:text-sky-900">
              컨설팅 학생까지 합쳐 보기
            </button>
          )}
          <button
            onClick={() => setOpen(o => !o)}
            className="ml-auto text-[11px] text-muted-foreground underline hover:text-foreground"
          >
            {open ? '접기' : '펼치기'}
          </button>
        </div>

        {open && (
          <>
            {/* 라운드별 — 지원유형으로 가른다 */}
            {/* w-auto — 칸을 가로로 꽉 펴면 숫자가 제목에서 멀어져 한눈에 안 읽힌다 */}
            <div className="overflow-x-auto">
              <Table className="w-auto">
                <TableHeader>
                  <TableRow>
                    <TableHead className="h-8 min-w-[88px] text-xs">라운드</TableHead>
                    <TableHead className="h-8 min-w-[64px] px-3 text-center text-xs">지원</TableHead>
                    <TableHead className="h-8 min-w-[64px] px-3 text-center text-xs">합격</TableHead>
                    <TableHead className="h-8 min-w-[64px] px-3 text-center text-xs">불합격</TableHead>
                    <TableHead className="h-8 min-w-[64px] px-3 text-center text-xs">대기(WL)</TableHead>
                    <TableHead className="h-8 min-w-[64px] px-3 text-center text-xs">Deferred</TableHead>
                    <TableHead className="h-8 min-w-[64px] px-3 text-center text-xs">진행중</TableHead>
                    <TableHead className="h-8 min-w-[64px] px-3 text-center text-xs">합격률</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.rounds.map(s => {
                    const rate = admitRate(s)
                    return (
                      <TableRow key={s.round}>
                        <TableCell className="py-1.5 text-sm font-medium">{ROUND_LABEL[s.round]}</TableCell>
                        <Cell n={s.applied} />
                        <Cell n={s.admitted} tone="font-semibold text-emerald-700" />
                        <Cell n={s.rejected} tone="text-rose-700" />
                        <Cell n={s.waitlisted} tone="text-amber-700" />
                        <Cell n={s.deferred} tone="text-indigo-700" />
                        <Cell n={s.pending} tone="text-muted-foreground" />
                        <TableCell className="py-1.5 text-center text-sm tabular-nums">
                          {rate === undefined
                            ? <span className="text-muted-foreground/40">—</span>
                            : <b>{rate}%</b>}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                  {report.rounds.length > 1 && (
                    <TableRow className="bg-muted/40 font-medium">
                      <TableCell className="py-1.5 text-sm">계</TableCell>
                      <Cell n={total.applied} />
                      <Cell n={total.admitted} tone="font-semibold text-emerald-700" />
                      <Cell n={total.rejected} tone="text-rose-700" />
                      <Cell n={total.waitlisted} tone="text-amber-700" />
                      <Cell n={total.deferred} tone="text-indigo-700" />
                      <Cell n={total.pending} tone="text-muted-foreground" />
                      <TableCell className="py-1.5 text-center text-sm tabular-nums">
                        {totalRate === undefined
                          ? <span className="text-muted-foreground/40">—</span>
                          : <b>{totalRate}%</b>}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>

            {/* 결과별 학교 리스트 */}
            <div className="space-y-1.5">
              <SchoolList
                label="Early 합격"
                tone="bg-emerald-100 text-emerald-800"
                entries={report.admittedEarly}
                hint="ED · ED2 · EA · REA 에서 합격한 학교"
              />
              <SchoolList
                label="Regular 합격"
                tone="bg-emerald-50 text-emerald-700"
                entries={report.admittedRegular}
                hint="RD · UC 에서 합격한 학교"
              />
              <SchoolList
                label="Rolling · 기타 합격"
                tone="bg-emerald-50 text-emerald-700"
                entries={report.admittedOther}
                hint="Rolling 이거나 지원유형을 아직 안 적은 원서"
              />
              <SchoolList
                label="Deferred"
                tone="bg-indigo-100 text-indigo-800"
                entries={report.deferred}
                hint="얼리에서 정시로 넘어간 학교 — 아직 결과가 아닙니다"
              />
              <SchoolList
                label="대기(WL)"
                tone="bg-amber-100 text-amber-800"
                entries={report.waitlisted}
              />
              <SchoolList
                label="불합격"
                tone="bg-rose-100 text-rose-800"
                entries={report.rejected}
              />
            </div>

            {/* 지원한 학교 전체 — 길어서 접어 둔다 */}
            <div>
              <button
                onClick={() => setShowApplied(v => !v)}
                className="text-[11px] text-sky-700 underline hover:text-sky-900"
              >
                지원한 학교 {report.applied.length}개교 {showApplied ? '접기' : '모두 보기'}
              </button>
              {showApplied && (
                <div className="mt-1.5">
                  <SchoolList label="지원" tone="bg-slate-100 text-slate-700" entries={report.applied} />
                </div>
              )}
            </div>

            <p className="text-[11px] leading-relaxed text-muted-foreground">
              합격률은 <b>결과가 난 원서</b>(합격·불합격·대기) 중 합격 비율입니다 — Deferred 와 진행중은 분모에서
              뺍니다. 「지원안함」 으로 적은 칸은 실적에 넣지 않습니다. 라운드는 <b>지원유형</b> 기준이라, 얼리에서
              Deferred 된 뒤 정시에서 붙은 원서는 Early 합격으로 잡힙니다 — 그 구분까지 보시려면 결과 라운드를
              따로 적는 칸이 있어야 합니다.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  )
}

function StatCard({ label, value, unit, tone, hint }: {
  label: string
  value: number
  unit?: string
  tone?: 'emerald' | 'rose' | 'amber' | 'blue' | 'slate' | 'indigo'
  hint?: string
}) {
  const color = tone === 'emerald' ? 'text-emerald-700'
    : tone === 'rose' ? 'text-rose-700'
    : tone === 'amber' ? 'text-amber-700'
    : tone === 'blue' ? 'text-blue-700'
    : tone === 'indigo' ? 'text-indigo-700'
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

/**
 * 펼친 줄 — 어느 학교에 어떤 유형으로 냈고 결과가 무엇인지.
 *
 * 고치러 가는 자리는 그 학생이 사는 화면이다. 원서서비스만 신청한 학생은 이 화면의
 * 학생 관리 쪽에, 컨설팅 학생은 Student 360 에 있다.
 */
function AppList({ row }: { row: Row }) {
  const { apps, student, target, counts } = row
  const filledApps = apps.filter(a => (a.university || '').trim())
  const appOnly = isApplicationOnly(student)
  const link = appOnly
    ? `/service/applications?student=${student.id}`
    : `/service/student-360?student=${student.id}`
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
                title={[
                  [a.major1, a.major2, a.major3].filter(Boolean).length
                    ? `전공 ${[a.major1, a.major2, a.major3].filter(Boolean).join(' / ')}`
                    : '',
                  a.deadline ? `마감 ${a.deadline}` : '',
                  `담당 ${effectiveEditor(a, student)}${a.essayEditor ? '' : ' (학생 담당)'}`,
                ].filter(Boolean).join(' · ')}
              >
                <span className="font-medium">{a.university}</span>
                {a.appType && <span className="opacity-70">{a.appType}</span>}
                {a.status && <span className="opacity-90">· {a.status}</span>}
                {a.essayEditor && <span className="opacity-70">· ✏️{a.essayEditor}</span>}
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
        {counts.deferred > 0 && <span className="text-indigo-700">Deferred {counts.deferred}개 — 정시로 넘어감</span>}
        {counts.blank > 0 && <span>상태 미입력 {counts.blank}칸</span>}
        {counts.notApplying > 0 && <span>지원안함 {counts.notApplying}칸</span>}
        <Link to={link} className="inline-flex items-center gap-1 underline hover:text-foreground">
          <FileText className="size-3" /> {appOnly ? '원서 입력·수정' : 'Student 360 에서 수정'}{' '}
          <ExternalLink className="size-3" />
        </Link>
      </div>
    </div>
  )
}
