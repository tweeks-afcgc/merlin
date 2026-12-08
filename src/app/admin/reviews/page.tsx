import { redirect } from 'next/navigation'
import Link from 'next/link'
import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import { teamDisplayName, fixtureOpponentName, type Season } from '@/lib/teamUtils'
import CopyLinkButton from './CopyLinkButton'
import DeleteReviewButton from './DeleteReviewButton'
import ResetReviewButton from './ResetReviewButton'
import TabBar from './TabBar'

export const dynamic = 'force-dynamic'

function formatDateHeading(d: string) {
  return new Date(d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

function Stars({ score }: { score: number }) {
  return (
    <span className="inline-flex items-center gap-0.5">
      {[1,2,3,4,5].map(n => (
        <svg key={n} className={`w-3 h-3 ${n <= score ? 'text-amber-400' : 'text-gray-200'}`} fill="currentColor" viewBox="0 0 24 24">
          <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
        </svg>
      ))}
      <span className="text-xs font-semibold text-gray-600 ml-1">{score}/5</span>
    </span>
  )
}

const FIXTURE_REVIEW_SELECT = `
  id, ref_token, manager_token, ref_submitted_at, manager_submitted_at,
  ref_coaches_score, ref_spectators_score, ref_players_score, ref_experience_score, ref_comments,
  manager_ref_score, manager_comments,
  fixtures!inner(
    id, date, team_id, referee_id, volunteer_referee_id, opponent_id, season_id,
    teams(id, name, type, founding_age_group, founding_season_id, age_group, nickname),
    profiles:referee_id(full_name),
    volunteers:volunteer_referee_id(first_name, last_name),
    club_teams:opponent_id(id, name, internal_team_id, clubs(name))
  )
`

type FixtureGroup = {
  reviewId: string
  date: string
  teamId: string
  fixtureId: string
  teamName: string
  opponentName: string
  refName: string | null
  managerName: string | null
  ref: {
    submitted: boolean
    url: string
    scores?: { coaches: number; spectators: number; players: number; experience: number }
    comments?: string | null
  }
  mgr: {
    submitted: boolean
    url: string
    score?: number
    comments?: string | null
  }
}

export default async function AdminReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/signin')

  const { data: profile } = await supabase.from('profiles').select('full_name, role').eq('id', user.id).single()
  if (profile?.role !== 'admin') redirect('/dashboard')

  const { tab } = await searchParams
  const activeTab: 'incomplete' | 'complete' = tab === 'complete' ? 'complete' : 'incomplete'

  const todayStr = new Date().toISOString().split('T')[0]

  const headersList = await headers()
  const host = headersList.get('host') ?? ''
  const proto = headersList.get('x-forwarded-proto') ?? 'https'
  const origin = `${proto}://${host}`

  const [{ data: rows }, { data: seasons }, { data: managerRoles }] = await Promise.all([
    activeTab === 'incomplete'
      ? supabase
          .from('fixture_reviews')
          .select(FIXTURE_REVIEW_SELECT)
          .or('ref_submitted_at.is.null,manager_submitted_at.is.null')
          .lt('fixtures.date', todayStr)
      : supabase
          .from('fixture_reviews')
          .select(FIXTURE_REVIEW_SELECT)
          .or('ref_submitted_at.not.is.null,manager_submitted_at.not.is.null')
          .lt('fixtures.date', todayStr),
    supabase.from('seasons').select('id, name, start_date, is_current'),
    supabase.from('volunteer_roles').select('team_id, volunteers(first_name, last_name)').eq('role_name', 'Manager').eq('role_type', 'team'),
  ])

  // Build manager name map: team_id -> first manager name
  const managerMap = new Map<string, string>()
  for (const m of managerRoles ?? []) {
    const tid = (m as any).team_id
    if (!tid || managerMap.has(tid)) continue
    const v = (m as any).volunteers as any
    if (!v) continue
    const name = `${v.first_name ?? ''} ${v.last_name ?? ''}`.trim()
    if (name) managerMap.set(tid, name)
  }

  const groups: FixtureGroup[] = []

  for (const r of rows ?? []) {
    const fixture = (r as any).fixtures
    if (!fixture) continue
    const date: string = fixture.date
    const teamId: string = fixture.team_id
    const fixtureId: string = fixture.id
    const team = fixture.teams as any
    const refProfile = fixture.profiles as any
    const refVol = fixture.volunteers as any
    const opponent = fixture.club_teams as any
    const teamName = team ? teamDisplayName(team, seasons as Season[]) : 'Unknown team'
    const refName = refVol
      ? `${refVol.first_name} ${refVol.last_name}`.trim()
      : refProfile?.full_name ?? null
    const managerName = managerMap.get(teamId) ?? null
    const oppName = fixtureOpponentName(opponent ? { ...opponent, internal_team: null } : null, seasons as Season[], fixture.season_id)

    groups.push({
      reviewId: r.id,
      date,
      teamId,
      fixtureId,
      teamName,
      opponentName: oppName,
      refName,
      managerName,
      ref: {
        submitted: !!r.ref_submitted_at,
        url: `${origin}/review/ref/${r.ref_token}`,
        scores: r.ref_coaches_score != null
          ? { coaches: r.ref_coaches_score, spectators: r.ref_spectators_score, players: r.ref_players_score, experience: r.ref_experience_score }
          : undefined,
        comments: r.ref_comments,
      },
      mgr: {
        submitted: !!r.manager_submitted_at,
        url: `${origin}/review/manager/${r.manager_token}`,
        score: r.manager_ref_score ?? undefined,
        comments: r.manager_comments,
      },
    })
  }

  groups.sort((a, b) => b.date.localeCompare(a.date))

  // Group by date
  const byDate = new Map<string, FixtureGroup[]>()
  for (const g of groups) {
    const arr = byDate.get(g.date) ?? []
    arr.push(g)
    byDate.set(g.date, arr)
  }
  const dates = [...byDate.keys()].sort((a, b) => b.localeCompare(a))

  return (
    <AppShell userName={profile?.full_name ?? null} isAdmin>
      <div className="max-w-3xl mx-auto px-4 py-8">
        <div className="mb-6">
          <Link href="/admin" className="text-xs text-gray-400 hover:text-gray-600 transition">← Admin</Link>
          <h1 className="text-xl font-bold text-gray-900 mt-2">Post-match Reviews</h1>
          <p className="text-sm text-gray-400">
            {activeTab === 'incomplete' ? 'Feedback links that have not yet been submitted.' : 'Feedback that has been submitted.'}
          </p>
        </div>

        <TabBar active={activeTab} />

        {groups.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-10 text-center">
            <p className="text-sm text-gray-400">
              {activeTab === 'incomplete' ? 'No pending reviews — all feedback has been submitted.' : 'No completed reviews yet.'}
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {dates.map(date => (
              <div key={date}>
                {/* Date heading */}
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3 px-1">
                  {formatDateHeading(date)}
                </p>

                <div className="space-y-3">
                  {byDate.get(date)!.map(group => {
                    // On incomplete tab: only show pending rows
                    const showRef = activeTab === 'complete' || !group.ref.submitted
                    const showMgr = activeTab === 'complete' || !group.mgr.submitted

                    return (
                      <div key={group.reviewId} className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
                        {/* Fixture header */}
                        <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-gray-50 border-b border-gray-100">
                          <p className="text-sm font-semibold text-gray-800">
                            {group.teamName}
                            <span className="text-gray-400 font-normal"> vs </span>
                            {group.opponentName}
                          </p>
                          {/* Eye icon — view fixture */}
                          <Link
                            href={`/teams/${group.teamId}/fixtures/${group.fixtureId}/edit`}
                            title="View fixture"
                            className="w-7 h-7 flex items-center justify-center rounded-md text-gray-400 hover:text-red-800 hover:bg-red-50 transition flex-shrink-0"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                              <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                            </svg>
                          </Link>
                        </div>

                        {/* Ref row */}
                        {showRef && (
                          <div className="px-4 py-3 border-b border-gray-50 last:border-0">
                            <div className="flex items-start gap-2">
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-blue-100 text-blue-700 flex-shrink-0">
                                    Referee Feedback
                                  </span>
                                  {group.refName && (
                                    <span className="text-xs font-semibold text-gray-700">{group.refName}</span>
                                  )}
                                </div>
                                {activeTab === 'complete' && group.ref.submitted && group.ref.scores && (
                                  <div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1">
                                    {([['Coaches', group.ref.scores.coaches], ['Spectators', group.ref.scores.spectators], ['Players', group.ref.scores.players], ['Club Experience', group.ref.scores.experience]] as [string, number][]).map(([label, score]) => (
                                      <div key={label} className="flex items-center justify-between gap-2">
                                        <span className="text-xs text-gray-400">{label}</span>
                                        <Stars score={score} />
                                      </div>
                                    ))}
                                  </div>
                                )}
                                {activeTab === 'complete' && group.ref.submitted && group.ref.comments && (
                                  <p className="mt-2 text-xs text-gray-600 bg-gray-50 rounded-lg px-3 py-2 italic">"{group.ref.comments}"</p>
                                )}
                                {activeTab === 'complete' && !group.ref.submitted && (
                                  <p className="mt-1 text-xs text-gray-400 italic">Awaiting submission</p>
                                )}
                              </div>
                              {activeTab === 'incomplete' && !group.ref.submitted && (
                                <div className="flex flex-col sm:flex-row items-center gap-0.5 flex-shrink-0 ml-1">
                                  <CopyLinkButton url={group.ref.url} />
                                  <DeleteReviewButton reviewId={group.reviewId} type="referee" />
                                </div>
                              )}
                              {activeTab === 'complete' && group.ref.submitted && (
                                <div className="flex-shrink-0 ml-1">
                                  <ResetReviewButton reviewId={group.reviewId} type="referee" />
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Manager row */}
                        {showMgr && (
                          <div className="px-4 py-3">
                            <div className="flex items-start gap-2">
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-purple-100 text-purple-700 flex-shrink-0">
                                    Manager Feedback
                                  </span>
                                  {group.managerName && (
                                    <span className="text-xs font-semibold text-gray-700">{group.managerName}</span>
                                  )}
                                </div>
                                {group.refName && (
                                  <p className="text-xs text-gray-400 italic mt-0.5">({group.refName})</p>
                                )}
                                {activeTab === 'complete' && group.mgr.submitted && group.mgr.score != null && (
                                  <div className="mt-2 flex items-center gap-2">
                                    <span className="text-xs text-gray-400">Referee rating</span>
                                    <Stars score={group.mgr.score} />
                                  </div>
                                )}
                                {activeTab === 'complete' && group.mgr.submitted && group.mgr.comments && (
                                  <p className="mt-2 text-xs text-gray-600 bg-gray-50 rounded-lg px-3 py-2 italic">"{group.mgr.comments}"</p>
                                )}
                                {activeTab === 'complete' && !group.mgr.submitted && (
                                  <p className="mt-1 text-xs text-gray-400 italic">Awaiting submission</p>
                                )}
                              </div>
                              {activeTab === 'incomplete' && !group.mgr.submitted && (
                                <div className="flex flex-col sm:flex-row items-center gap-0.5 flex-shrink-0 ml-1">
                                  <CopyLinkButton url={group.mgr.url} />
                                  <DeleteReviewButton reviewId={group.reviewId} type="manager" />
                                </div>
                              )}
                              {activeTab === 'complete' && group.mgr.submitted && (
                                <div className="flex-shrink-0 ml-1">
                                  <ResetReviewButton reviewId={group.reviewId} type="manager" />
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  )
}
