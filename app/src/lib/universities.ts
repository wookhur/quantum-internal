/**
 * 대학 이름 목록 — 원서 칸에서 고르게 해서 표기를 하나로 맞춘다.
 *
 * 손으로 적으면 같은 학교가 'North Eastern' · 'Northeastern' · 'NEU' 로 흩어져
 * 학교별 합격 통계가 안 나온다. 고르게 하면 그 일이 없다.
 *
 * 기준: US News 2026 판. 종합대학(National Universities) 상위 100 + 리버럴아츠
 * 칼리지(National Liberal Arts Colleges) 상위 50. LAC 를 넣는 이유는 Swarthmore ·
 * Williams 처럼 실제로 지원하는 학교가 종합대학 순위에는 아예 없기 때문이다.
 *
 * 이름은 US News 표기를 따르되 괄호·이중하이픈 대신 쉼표를 쓴다 — 통계에서
 * 쪼개지지만 않으면 되고, 읽기 쉬운 쪽이 고를 때 덜 틀린다.
 *
 * 목록에 없는 학교(해외 대학, 신설 등)는 그냥 적으면 된다 — 드롭다운은 제안일 뿐
 * 막지 않는다. 순위는 해마다 바뀌므로 이 목록은 '자주 쓰는 이름 사전' 이지
 * 순위표가 아니다.
 */

/** US News 2026 종합대학 상위 100 (동순위 포함) */
export const US_NATIONAL_UNIVERSITIES = [
  'American University',
  'Arizona State University',
  'Auburn University',
  'Baylor University',
  'Binghamton University, SUNY',
  'Boston College',
  'Boston University',
  'Brandeis University',
  'Brown University',
  'California Institute of Technology',
  'Carnegie Mellon University',
  'Case Western Reserve University',
  'Clark University',
  'Clemson University',
  'Colorado School of Mines',
  'Columbia University',
  'Cornell University',
  'Creighton University',
  'Dartmouth College',
  'Drexel University',
  'Duke University',
  'Elon University',
  'Emory University',
  'Florida State University',
  'Fordham University',
  'George Mason University',
  'George Washington University',
  'Georgetown University',
  'Georgia Institute of Technology',
  'Gonzaga University',
  'Harvard University',
  'Howard University',
  'Illinois Institute of Technology',
  'Indiana University, Bloomington',
  'Johns Hopkins University',
  'Lehigh University',
  'Loyola Marymount University',
  'Marquette University',
  'Massachusetts Institute of Technology',
  'Miami University, Oxford',
  'Michigan State University',
  'New York University',
  'North Carolina State University',
  'Northeastern University',
  'Northwestern University',
  'Ohio State University',
  'Pennsylvania State University, University Park',
  'Pepperdine University',
  'Princeton University',
  'Purdue University',
  'Rensselaer Polytechnic Institute',
  'Rice University',
  'Rochester Institute of Technology',
  'Rutgers University, New Brunswick',
  'Rutgers University, Newark',
  'Saint Louis University',
  'Santa Clara University',
  'Southern Methodist University',
  'Stanford University',
  'Stevens Institute of Technology',
  'Stony Brook University, SUNY',
  'Syracuse University',
  'Temple University',
  'Texas A&M University',
  'Texas Christian University',
  'Tufts University',
  'Tulane University',
  'University at Buffalo, SUNY',
  'University of Alabama',
  'University of Arizona',
  'University of California, Berkeley',
  'University of California, Davis',
  'University of California, Irvine',
  'University of California, Los Angeles',
  'University of California, Riverside',
  'University of California, San Diego',
  'University of California, Santa Barbara',
  'University of California, Santa Cruz',
  'University of Chicago',
  'University of Colorado Boulder',
  'University of Connecticut',
  'University of Delaware',
  'University of Denver',
  'University of Florida',
  'University of Georgia',
  'University of Illinois Chicago',
  'University of Illinois Urbana-Champaign',
  'University of Iowa',
  'University of Maryland, College Park',
  'University of Massachusetts Amherst',
  'University of Miami',
  'University of Michigan, Ann Arbor',
  'University of Minnesota, Twin Cities',
  'University of Missouri',
  'University of Nebraska, Lincoln',
  'University of North Carolina at Chapel Hill',
  'University of Notre Dame',
  'University of Oregon',
  'University of Pennsylvania',
  'University of Pittsburgh',
  'University of Rochester',
  'University of South Florida',
  'University of Southern California',
  'University of Tennessee, Knoxville',
  'University of Texas at Austin',
  'University of Texas at Dallas',
  'University of Utah',
  'University of Vermont',
  'University of Virginia',
  'University of Washington',
  'University of Wisconsin, Madison',
  'Vanderbilt University',
  'Villanova University',
  'Virginia Tech',
  'Wake Forest University',
  'Washington University in St. Louis',
  'William & Mary',
  'Worcester Polytechnic Institute',
  'Yale University',
  'Yeshiva University',
] as const

/** US News 2026 리버럴아츠 칼리지 상위 50 (동순위 포함) */
export const US_LIBERAL_ARTS_COLLEGES = [
  'Amherst College',
  'Barnard College',
  'Bates College',
  'Berea College',
  'Bowdoin College',
  'Bryn Mawr College',
  'Bucknell University',
  'Carleton College',
  'Claremont McKenna College',
  'Colby College',
  'Colgate University',
  'College of the Holy Cross',
  'Colorado College',
  'Connecticut College',
  'Davidson College',
  'Denison University',
  'DePauw University',
  'Dickinson College',
  'Franklin & Marshall College',
  'Furman University',
  'Gettysburg College',
  'Grinnell College',
  'Hamilton College',
  'Harvey Mudd College',
  'Haverford College',
  'Kenyon College',
  'Lafayette College',
  'Macalester College',
  'Middlebury College',
  'Mount Holyoke College',
  'Oberlin College',
  'Occidental College',
  'Pitzer College',
  'Pomona College',
  'Rhodes College',
  'Scripps College',
  'Sewanee: The University of the South',
  'Skidmore College',
  'Smith College',
  'Soka University of America',
  'St. Olaf College',
  'Swarthmore College',
  'Trinity College',
  'Union College',
  'University of Richmond',
  'Vassar College',
  'Wabash College',
  'Washington and Lee University',
  'Wellesley College',
  'Wesleyan University',
  'Whitman College',
  'Williams College',
] as const

/**
 * 원서 칸 드롭다운에 쓰는 전체 목록 — 알파벳순 한 벌.
 *
 * 종합대학과 리버럴아츠를 나누지 않는 이유: 고르는 사람은 'Swarthmore 가 어느
 * 분류였더라' 를 알 필요가 없다. 이름만 알면 된다.
 */
export const US_COLLEGES: readonly string[] = [
  ...US_NATIONAL_UNIVERSITIES,
  ...US_LIBERAL_ARTS_COLLEGES,
].sort((a, b) => a.localeCompare(b, 'en'))

const byKey = new Map<string, string>()
for (const name of US_COLLEGES) byKey.set(collegeKey(name), name)

/** 비교용 열쇠 — 띄어쓰기·구두점·대소문자를 지운다. 'U Chicago' 는 못 잡는다(일부러). */
export function collegeKey(name: string): string {
  return (name || '').toLowerCase().replace(/[^a-z0-9]/g, '')
}

/**
 * 적힌 이름을 목록의 표준 표기로 되돌린다. 못 찾으면 적힌 그대로 둔다.
 *
 * 통계에서 'yale university' 와 'Yale University' 가 갈리는 일만 막는다.
 * 줄임말('U Chicago')까지 알아맞히려 들지 않는다 — 틀리게 묶는 쪽이 안 묶는
 * 쪽보다 나쁘고, 고치는 건 드롭다운에서 한 번 다시 고르면 끝이다.
 */
export function canonicalCollege(name?: string): string {
  const raw = (name || '').trim()
  if (!raw) return ''
  return byKey.get(collegeKey(raw)) || raw
}

/** 목록에 있는 이름인가 — 손으로 적어 흩어진 칸을 찾아낼 때 쓴다. */
export function isKnownCollege(name?: string): boolean {
  return byKey.has(collegeKey(name || ''))
}
