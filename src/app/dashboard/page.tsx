import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import AppShell from '@/components/AppShell'
import { teamDisplayName, fixtureOpponentName, type Season } from '@/lib/teamUtils'

export const dynamic = 'force-dynamic'

function formatDate(d: string) {
  return new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
}

function formatTime(t: string | null) {
  if (!t) return null
  return t.slice(0, 5)
}

type FormResult = 'W' | 'D' | 'L'

function FormBadge({ result }: { result: FormResult }) {
  const styles: Record<FormResult, string> = {
    W: 'bg-green-500 text-white',
    D: 'bg-amber-400 text-white',
    L: 'bg-red-500 text-white',
  }
  return (
    <span className={`inline-flex items-center justify-center w-6 h-6 rounded text-xs font-bold ${styles[result]}`}>
      {result}
    </span>
  )
}

export default async function DashboardPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/signin')

  const [{ data: profile }, { data: seasons }, { data: volunteerRow }] = await Promise.all([
    supabase.from('profiles').select('full_name, role').eq('id', user.id).single(),
    supabase.from('seasons').select('id, name, start_date, is_current').order('start_date', { ascending: true }),
    supabase.from('volunteers').select('id').eq('profile_id', user.id).maybeSingle(),
  ])

  let managedTeams: any[] = []
  if (volunteerRow) {
    const { data: roleLinks } = await supabase
      .from('volunteer_roles')
      .select('teams(*)')
      .eq('volunteer_id', volunteerRow.id)
      .eq('role_type', 'team')
    managedTeams = (roleLinks ?? []).map((r: any) => r.teams).filter(Boolean)
    const seen = new Set<string>()
    managedTeams = managedTeams.filter((t: any) => { if (seen.has(t.id)) return false; seen.add(t.id); return true })
  }

  const firstName = profile?.full_name?.split(' ')[0] ?? null
  const currentSeason = seasons?.find(s => s.is_current) ?? null
  const todayStr = new Date().toISOString().split('T')[0]

  const today = new Date().toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  })

  // Fetch fixtures for all managed teams
  const teamIds = managedTeams.map((t: any) => t.id)
  const fixtureSelect = `id, date, kickoff_time, venue, team_id, season_id, opponent_id, goals_for, goals_against, cancelled,
    club_teams(id, name, internal_team_id, clubs(name)),
    venues(name)`

  let upcomingFixtures: any[] = []
  let pastFixtures: any[] = []

  if (teamIds.length > 0) {
    const [{ data: upcoming }, { data: past }] = await Promise.all([
      supabase
        .from('fixtures')
        .select(fixtureSelect)
        .in('team_id', teamIds)
        .gte('date', todayStr)
        .neq('cancelled', true)
        .order('date', { ascending: true })
        .order('kickoff_time', { ascending: true }),
      supabase
        .from('fixtures')
        .select(fixtureSelect)
        .in('team_id', teamIds)
        .lt('date', todayStr)
        .neq('cancelled', true)
        .order('date', { ascending: false })
        .order('kickoff_time', { ascending: false }),
    ])
    upcomingFixtures = upcoming ?? []
    pastFixtures = past ?? []
  }

  // Enrich internal opponents
  const allRaw = [...upcomingFixtures, ...pastFixtures]
  const internalIds = [...new Set(allRaw.map((f: any) => f.club_teams?.internal_team_id).filter(Boolean))]
  const internalTeamMap = new Map<string, any>()
  if (internalIds.length > 0) {
    const { data: iTeams } = await supabase
      .from('teams')
      .select('id, name, type, founding_age_group, founding_season_id, nickname')
      .in('id', internalIds)
    for (const t of iTeams ?? []) internalTeamMap.set(t.id, t)
  }
  function enrich(f: any) {
    const ct = f.club_teams
    const internal = ct?.internal_team_id ? internalTeamMap.get(ct.internal_team_id) ?? null : null
    return { ...f, club_teams: ct ? { ...ct, internal_team: internal } : ct }
  }

  // Build per-team data
  const teamData = managedTeams.map((team: any) => {
    const nextFixture = upcomingFixtures.find(f => f.team_id === team.id)
    const teamPast = pastFixtures.filter(f => f.team_id === team.id)
    const lastResult = teamPast[0] ?? null
    const formGames = teamPast.slice(0, 5).reverse() // oldest first for display

    return {
      team,
      nextFixture: nextFixture ? enrich(nextFixture) : null,
      lastResult: lastResult ? enrich(lastResult) : null,
      formGames: formGames.map(enrich),
    }
  })

  return (
    <AppShell userName={profile?.full_name ?? null} isAdmin={profile?.role === 'admin'}>
      <div className="max-w-3xl mx-auto px-4 py-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">
            {firstName ? `Welcome, ${firstName}` : 'Welcome'}
          </h1>
          <p className="text-sm text-gray-400 mt-1">
            {today}{currentSeason ? ` · ${currentSeason.name} season` : ''}
          </p>
        </div>

        {teamData.length > 0 ? (
          <div className="space-y-5">
            {teamData.map(({ team, nextFixture, lastResult, formGames }) => {
              const teamLabel = teamDisplayName(team, seasons ?? [])

              function oppName(f: any) {
                return fixtureOpponentName(f.club_teams, seasons as Season[], f.season_id)
              }

              function result(f: any): FormResult {
                if (f.goals_for > f.goals_against) return 'W'
                if (f.goals_for < f.goals_against) return 'L'
                return 'D'
              }

              return (
                <div key={team.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                  {/* Team header */}
                  <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-100 bg-gray-50">
                    <p className="font-bold text-gray-900 text-base">{teamLabel}</p>
                    <Link href={`/teams/${team.id}`} className="text-xs text-red-800 hover:underline font-medium flex items-center gap-1">
                      Team page
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                      </svg>
                    </Link>
                  </div>

                  <div className="px-5 py-4">
                    {/* Next & Last row */}
                    <div className="grid grid-cols-2 gap-4 mb-4">
                      {/* Next fixture */}
                      <div>
                        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Next fixture</p>
                        {nextFixture ? (
                          <Link href={`/teams/${team.id}/fixtures/${nextFixture.id}/edit`} className="block group">
                            <p className="text-xs text-gray-400 mb-0.5">
                              {formatDate(nextFixture.date)}
                              {formatTime(nextFixture.kickoff_time) && ` · ${formatTime(nextFixture.kickoff_time)}`}
                            </p>
                            <p className="text-sm font-semibold text-gray-900 group-hover:text-red-800 transition leading-tight">
                              {oppName(nextFixture)}
                            </p>
                            <p className="text-xs text-gray-400 mt-0.5">
                              {nextFixture.venue === 'home'
                                ? (nextFixture.venues?.name ?? 'Home')
                                : 'Away'}
                            </p>
                          </Link>
                        ) : (
                          <p className="text-sm text-gray-300 italic">No fixtures scheduled</p>
                        )}
                      </div>

                      {/* Last result */}
                      <div>
                        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Last result</p>
                        {lastResult ? (() => {
                          const r = result(lastResult)
                          const scoreStr = `${lastResult.goals_for}–${lastResult.goals_against}`
                          return (
                            <Link href={`/teams/${team.id}/fixtures/${lastResult.id}/edit`} className="block group">
                              <p className="text-xs text-gray-400 mb-0.5">{formatDate(lastResult.date)}</p>
                              <div className="flex items-center gap-2">
                                <span className={`inline-flex items-center justify-center w-6 h-6 rounded text-xs font-bold flex-shrink-0 ${
                                  r === 'W' ? 'bg-green-500 text-white' : r === 'D' ? 'bg-amber-400 text-white' : 'bg-red-500 text-white'
                                }`}>{r}</span>
                                <p className="text-sm font-semibold text-gray-900 group-hover:text-red-800 transition leading-tight">
                                  {scoreStr}
                                </p>
                              </div>
                              <p className="text-xs text-gray-400 mt-0.5 truncate">{oppName(lastResult)}</p>
                            </Link>
                          )
                        })() : (
                          <p className="text-sm text-gray-300 italic">No results yet</p>
                        )}
                      </div>
                    </div>

                    {/* Form strip */}
                    {formGames.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Form <span className="normal-case font-normal">(last {formGames.length})</span></p>
                        <div className="flex items-center gap-1.5">
                          {formGames.map((f: any) => (
                            <FormBadge key={f.id} result={result(f)} />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-10 text-center">
            <p className="text-gray-400 text-sm">Your dashboard is empty for now.</p>
            <p className="text-gray-300 text-xs mt-1">More features coming soon.</p>
          </div>
        )}
      </div>
    </AppShell>
  )
}
