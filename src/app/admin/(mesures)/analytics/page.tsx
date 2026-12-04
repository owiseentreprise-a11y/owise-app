import Link from 'next/link'
import { createAdminClient } from '@/lib/supabase/admin'
import { completerSerie } from '@/lib/serie-jours'
import { aujourdhuiParis, debutJourParis, decalerJour } from '@/lib/heure'

export const dynamic = 'force-dynamic'

const PH_HOST    = 'https://eu.posthog.com'
const PH_PROJECT = '200343'
/** Délai au-delà duquel une requête PostHog est abandonnée (voir phQuery). */
const PH_TIMEOUT_MS = 8000

let phError: string | null = null

async function phQuery(query: string): Promise<unknown[][]> {
  const key = process.env.POSTHOG_PERSONAL_KEY
  if (!key) {
    phError = 'POSTHOG_PERSONAL_KEY manquante dans les variables Vercel'
    return []
  }
  try {
    const res = await fetch(`${PH_HOST}/api/projects/${PH_PROJECT}/query`, {
      method:  'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body:    JSON.stringify({ query: { kind: 'HogQLQuery', query } }),
      cache:   'no-store',
      // Six requêtes HogQL partent en parallèle et rien ne les bornait : la
      // page attendait la plus lente, indéfiniment. Le 2026-09-14 en production,
      // /admin/analytics a atteint la limite de 300 s de Vercel et a été tuée.
      // Mesuré en local le 2026-09-19 : 18 s de chargement. Une requête qui
      // dépasse ce délai laisse sa section vide plutôt que d'emporter la page.
      signal: AbortSignal.timeout(PH_TIMEOUT_MS),
    })
    if (!res.ok) {
      const body = await res.text().catch(() => '')
      phError = `PostHog API ${res.status}: ${body.slice(0, 200)}`
      return []
    }
    const j = await res.json() as { results?: unknown[][] }
    return j.results ?? []
  } catch (e) {
    phError = (e as Error)?.name === 'TimeoutError'
      ? `PostHog n'a pas répondu en moins de ${PH_TIMEOUT_MS / 1000} s — section incomplète, rechargez la page.`
      : `Erreur réseau PostHog: ${String(e)}`
    return []
  }
}

function num(v: unknown): number {
  return typeof v === 'number' ? v : Number(v ?? 0)
}
function str(v: unknown): string {
  return v == null || v === '' ? '—' : String(v)
}

/**
 * Les écrans internes ne sont pas de l'audience.
 *
 * Sans ce filtre, les sept premières pages du classement étaient /admin,
 * /admin/courses, /admin/estimations… — la navigation quotidienne de
 * l'exploitant comptée comme des visiteurs. Au 2026-10-16 cela donnait
 * « France 74 » en tête des pays alors qu'il s'agissait surtout de lui, et
 * gonflait « $direct » à 111. Une statistique d'audience qui compte celui qui
 * la regarde ne sert à rien.
 */
const PUBLIC_SEULEMENT = `
        AND properties.\`$pathname\` NOT LIKE '/admin%'
        AND properties.\`$pathname\` NOT LIKE '/sous-traitant%'
        AND properties.\`$pathname\` NOT LIKE '/chauffeur%'
        AND properties.\`$pathname\` NOT LIKE '/espace-client%'
        AND properties.\`$pathname\` NOT LIKE '%login%'`

export default async function AnalyticsPage() {
  // ── PostHog queries (parallèles) ───────────────────────────
  const [
    kpiRows,
    dailyRows,
    pagesRows,
    countriesRows,
    referrersRows,
    devicesRows,
    etrangersRows,
    estCount,
  ] = await Promise.all([
    // KPIs globaux 30j
    phQuery(`
      SELECT
        count()                                       AS pageviews,
        count(distinct person_id)                     AS visitors,
        count(distinct properties.\`$session_id\`)    AS sessions
      FROM events
      WHERE event = '$pageview'
        AND timestamp >= now() - interval 30 day
        ${PUBLIC_SEULEMENT}
    `),
    // Visiteurs par jour (14j)
    phQuery(`
      SELECT
        toDate(toTimeZone(timestamp, 'Europe/Paris')) AS day,
        count(distinct person_id)      AS visitors,
        count()                        AS pageviews
      FROM events
      WHERE event = '$pageview'
        AND timestamp >= now() - interval 14 day
        ${PUBLIC_SEULEMENT}
      GROUP BY day
      ORDER BY day ASC
    `),
    // Top 8 pages
    phQuery(`
      SELECT
        properties.\`$pathname\`  AS page,
        count()                   AS views,
        count(distinct person_id) AS visitors
      FROM events
      WHERE event = '$pageview'
        AND timestamp >= now() - interval 30 day
        ${PUBLIC_SEULEMENT}
      GROUP BY page
      ORDER BY views DESC
      LIMIT 8
    `),
    // Top pays
    phQuery(`
      SELECT
        properties.\`$geoip_country_name\` AS country,
        count(distinct person_id)          AS visitors,
        count()                            AS pageviews
      FROM events
      WHERE event = '$pageview'
        AND timestamp >= now() - interval 30 day
        AND country != ''
        ${PUBLIC_SEULEMENT}
      GROUP BY country
      ORDER BY visitors DESC
      LIMIT 8
    `),
    // Référents
    phQuery(`
      SELECT
        properties.\`$referring_domain\` AS referrer,
        count(distinct person_id)        AS visitors
      FROM events
      WHERE event = '$pageview'
        AND timestamp >= now() - interval 30 day
        AND referrer != ''
        AND referrer NOT LIKE '%owise%'
        ${PUBLIC_SEULEMENT}
      GROUP BY referrer
      ORDER BY visitors DESC
      LIMIT 8
    `),
    // Appareils
    phQuery(`
      SELECT
        properties.\`$device_type\` AS device,
        count(distinct person_id)   AS visitors
      FROM events
      WHERE event = '$pageview'
        AND timestamp >= now() - interval 30 day
        ${PUBLIC_SEULEMENT}
      GROUP BY device
      ORDER BY visitors DESC
    `),
    /**
     * D'où viennent les visiteurs ÉTRANGERS — pays croisé avec la source.
     *
     * C'est la question à laquelle aucun tableau ne répondait. On voyait
     * « United States 45 » d'un côté et « $direct 111 » de l'autre, sans
     * jamais savoir si ces Américains arrivaient de ChatGPT, d'un lien
     * partagé ou d'un moteur. Quatre réservations étrangères en dix jours
     * (États-Unis, Irlande, Portugal) rendaient la réponse décisive : elle
     * détermine où placer l'effort.
     *
     * `$direct` reste ambigu — lien tapé, favori, application sans référent,
     * ou assistant qui n'en transmet pas. Mais tout ce qui n'est pas direct
     * est nommé.
     */
    phQuery(`
      SELECT
        properties.\`$geoip_country_name\`                 AS country,
        coalesce(nullif(properties.\`$referring_domain\`, ''), 'direct') AS source,
        count(distinct person_id)                          AS visitors,
        count()                                            AS pageviews
      FROM events
      WHERE event = '$pageview'
        AND timestamp >= now() - interval 30 day
        AND country != ''
        AND country != 'France'
        ${PUBLIC_SEULEMENT}
      GROUP BY country, source
      ORDER BY visitors DESC
      LIMIT 20
    `),
    // Estimations depuis Supabase
    (async () => {
      try {
        const r = await createAdminClient()
          .from('estimations')
          .select('id', { count: 'exact', head: true })
          .gte('created_at', debutJourParis(decalerJour(aujourdhuiParis(), -29)).toISOString())
        return r.count ?? 0
      } catch { return 0 }
    })(),
  ])

  const noData = kpiRows.length === 0

  const pageviews = num(kpiRows[0]?.[0])
  const visitors  = num(kpiRows[0]?.[1])
  const sessions  = num(kpiRows[0]?.[2])
  const pagesPerV = sessions > 0 ? (pageviews / sessions).toFixed(1) : '—'

  // Les 14 jours du calendrier de Paris, jours vides compris (src/lib/serie-jours.ts) : PostHog ne renvoie que les jours actifs.
  const serieVisiteurs = completerSerie(new Map(dailyRows.map((r: unknown[]) => [str(r[0]).slice(0, 10), num(r[1])] as [string, number])), 14)
  const maxVisitors = Math.max(1, ...serieVisiteurs.map(d => d.n))

  const card = {
    background: 'var(--surface)',
    border: '1.5px solid rgba(201,168,76,.12)',
    borderRadius: 12,
    padding: '18px 22px',
  } as const

  return (
    <div style={{ padding: '32px 36px', maxWidth: 1100 }}>

      {/* Header */}
      <div style={{ marginBottom: 28 }}>
        <h1 style={{
          fontFamily: 'var(--font-cormorant, Georgia), serif', fontSize: 24, fontWeight: 500,
          color: 'var(--t1)', letterSpacing: '.02em', marginBottom: 6,
        }}>
          Analytics
        </h1>
        <p style={{ fontSize: 12, color: 'var(--t3)' }}>
          Trafic owise.fr · 30 derniers jours · données PostHog
          {noData && phError && (
            <span style={{ color: 'var(--red-txt)', marginLeft: 8 }}>
              — {phError}
            </span>
          )}
        </p>
      </div>

      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginBottom: 28 }}>
        {[
          { label: 'Visiteurs uniques',  value: noData ? '—' : visitors.toLocaleString('fr-FR') },
          { label: 'Sessions',           value: noData ? '—' : sessions.toLocaleString('fr-FR') },
          { label: 'Pages vues',         value: noData ? '—' : pageviews.toLocaleString('fr-FR') },
          { label: 'Pages / session',    value: noData ? '—' : pagesPerV },
        ].map(kpi => (
          <div key={kpi.label} style={card}>
            <div style={{ fontSize: 10, letterSpacing: '.15em', textTransform: 'uppercase', color: 'var(--t3)', marginBottom: 8 }}>
              {kpi.label}
            </div>
            <div style={{ fontFamily: 'monospace', fontSize: 30, fontWeight: 600, color: '#C9A84C', lineHeight: 1 }}>
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {/* Sparkline visiteurs 14j */}
      {dailyRows.length > 0 && (
        <div style={{ ...card, marginBottom: 28 }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--t2)', marginBottom: 18, letterSpacing: '.08em', textTransform: 'uppercase' }}>
            Visiteurs uniques · 14 derniers jours
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 80 }}>
            {serieVisiteurs.map(({ jour, n: v }, i: number) => {
              const day = jour.slice(5)
              const pct = maxVisitors > 0 ? (v / maxVisitors) * 100 : 0
              return (
                <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                  <div style={{ fontSize: 9, color: '#C9A84C', fontFamily: 'monospace', fontWeight: 600, visibility: v > 0 ? 'visible' : 'hidden' }}>{v}</div>
                  <div style={{
                    width: '100%', borderRadius: '3px 3px 0 0',
                    height: `${Math.max(pct, 4)}%`,
                    background: pct > 60
                      ? 'linear-gradient(180deg, #DDB95A, #C9A84C)'
                      : 'rgba(201,168,76,.35)',
                    transition: 'height .3s',
                  }} />
                  <div style={{ fontSize: 9, color: 'var(--t3)', fontFamily: 'monospace' }}>{day}</div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Pages + Pays */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginBottom: 20 }}>

        {/* Top pages */}
        <div style={card}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--t2)', marginBottom: 14, letterSpacing: '.08em', textTransform: 'uppercase' }}>
            Pages les plus visitées
          </div>
          {pagesRows.length === 0
            ? <div style={{ fontSize: 12, color: 'var(--t3)' }}>Aucune donnée</div>
            : pagesRows.map((row: unknown[], i: number) => {
              const views = num(row[1])
              const pct   = pagesRows[0] ? (views / num(pagesRows[0][1])) * 100 : 0
              return (
                <div key={i} style={{ marginBottom: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 3 }}>
                    <span style={{ color: 'var(--t1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '75%' }}>
                      {str(row[0]) || '/'}
                    </span>
                    <span style={{ fontFamily: 'monospace', color: '#C9A84C', fontWeight: 600, flexShrink: 0 }}>{views}</span>
                  </div>
                  <div style={{ height: 3, background: 'var(--elevated)', borderRadius: 2 }}>
                    <div style={{ height: 3, width: `${pct}%`, background: 'linear-gradient(90deg, #C9A84C, #DDB95A)', borderRadius: 2 }} />
                  </div>
                </div>
              )
            })
          }
        </div>

        {/* Pays */}
        <div style={card}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--t2)', marginBottom: 14, letterSpacing: '.08em', textTransform: 'uppercase' }}>
            Pays
          </div>
          {countriesRows.length === 0
            ? <div style={{ fontSize: 12, color: 'var(--t3)' }}>Aucune donnée</div>
            : countriesRows.map((row: unknown[], i: number) => {
              const v   = num(row[1])
              const pct = countriesRows[0] ? (v / num(countriesRows[0][1])) * 100 : 0
              return (
                <div key={i} style={{ marginBottom: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 3 }}>
                    <span style={{ color: 'var(--t1)' }}>{str(row[0])}</span>
                    <span style={{ fontFamily: 'monospace', color: 'var(--t2)', fontWeight: 600 }}>{v}</span>
                  </div>
                  <div style={{ height: 3, background: 'var(--elevated)', borderRadius: 2 }}>
                    <div style={{ height: 3, width: `${pct}%`, background: 'rgba(201,168,76,.4)', borderRadius: 2 }} />
                  </div>
                </div>
              )
            })
          }
        </div>
      </div>

      {/* D'où viennent les visiteurs étrangers — pays croisé avec la source.
          Ajouté le 2026-10-16 : quatre réservations étrangères en dix jours
          (États-Unis, Irlande, Portugal) sans qu'aucun tableau ne dise par où
          ces gens étaient arrivés. Les pays d'un côté, les sources de l'autre,
          jamais croisés. */}
      <div style={{ ...card, marginBottom: 20 }}>
        <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--t2)', marginBottom: 4, letterSpacing: '.08em', textTransform: 'uppercase' }}>
          D&apos;où viennent les visiteurs étrangers
        </div>
        <div style={{ fontSize: 11, color: 'var(--t3)', marginBottom: 14 }}>
          Hors France · 30 derniers jours · « direct » = aucun référent transmis
          (lien tapé, favori, application, ou assistant qui n&apos;en envoie pas)
        </div>
        {etrangersRows.length === 0
          ? <div style={{ fontSize: 12, color: 'var(--t3)' }}>Aucune visite étrangère sur la période</div>
          : (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 70px 70px', fontSize: 10, color: 'var(--t3)', letterSpacing: '.06em', textTransform: 'uppercase', paddingBottom: 8, borderBottom: '1px solid rgba(201,168,76,.12)' }}>
                <span>Pays</span><span>Source</span>
                <span style={{ textAlign: 'right' }}>Visiteurs</span>
                <span style={{ textAlign: 'right' }}>Pages</span>
              </div>
              {etrangersRows.map((row: unknown[], i: number) => (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 70px 70px', padding: '7px 0', borderBottom: '1px solid rgba(201,168,76,.12)', fontSize: 11.5 }}>
                  {/* var(--t1), pas #09091A : cette nuance est le FOND du poste
                     de pilotage. Ecrite comme encre, elle donne un texte invisible
                     sur son propre fond — 1,06. Vue seulement en mesurant la
                     PRODUCTION : en local, la liste des pays etrangers etait plus
                     courte et la ligne fautive n'apparaissait pas. */}
                  <span style={{ color: 'var(--t1)', fontWeight: 500 }}>{str(row[0])}</span>
                  <span style={{ color: 'var(--t2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{str(row[1])}</span>
                  <span style={{ fontFamily: 'monospace', color: '#C9A84C', fontWeight: 600, textAlign: 'right' }}>{num(row[2])}</span>
                  <span style={{ fontFamily: 'monospace', color: 'var(--t3)', textAlign: 'right' }}>{num(row[3])}</span>
                </div>
              ))}
            </>
          )
        }
      </div>

      {/* Référents + Appareils + Estimations */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 220px 220px', gap: 20 }}>

        {/* Référents */}
        <div style={card}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--t2)', marginBottom: 14, letterSpacing: '.08em', textTransform: 'uppercase' }}>
            Sources de trafic
          </div>
          {referrersRows.length === 0
            ? <div style={{ fontSize: 12, color: 'var(--t3)' }}>Aucune donnée</div>
            : referrersRows.map((row: unknown[], i: number) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid rgba(201,168,76,.12)', fontSize: 11 }}>
                <span style={{ color: 'var(--t2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '75%' }}>{str(row[0])}</span>
                <span style={{ fontFamily: 'monospace', color: '#C9A84C', fontWeight: 600, flexShrink: 0 }}>{num(row[1])}</span>
              </div>
            ))
          }
        </div>

        {/* Appareils */}
        <div style={card}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--t2)', marginBottom: 14, letterSpacing: '.08em', textTransform: 'uppercase' }}>
            Appareils
          </div>
          {devicesRows.length === 0
            ? <div style={{ fontSize: 12, color: 'var(--t3)' }}>Aucune donnée</div>
            : devicesRows.map((row: unknown[], i: number) => {
              const v   = num(row[1])
              const tot = devicesRows.reduce((s: number, r: unknown[]) => s + num(r[1]), 0)
              return (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid rgba(201,168,76,.12)', fontSize: 12 }}>
                  <span style={{ color: 'var(--t2)' }}>{str(row[0]) || 'Inconnu'}</span>
                  <span style={{ fontFamily: 'monospace', fontSize: 11, color: 'var(--t3)' }}>
                    {v} <span style={{ color: 'var(--t3)' }}>({tot ? Math.round(v/tot*100) : 0}%)</span>
                  </span>
                </div>
              )
            })
          }
        </div>

        {/* Estimations flash */}
        <div style={{ ...card, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--t2)', marginBottom: 8, letterSpacing: '.08em', textTransform: 'uppercase' }}>
            Estimations prix
          </div>
          <div style={{ fontFamily: 'monospace', fontSize: 36, fontWeight: 600, color: '#C9A84C', lineHeight: 1, marginBottom: 8 }}>
            {(estCount as number).toLocaleString('fr-FR')}
          </div>
          <div style={{ fontSize: 11, color: 'var(--t3)', marginBottom: 16 }}>prix calculés sur le site, 30 derniers jours — tous visiteurs, cookies acceptés ou non</div>
          <Link href="/admin/estimations" style={{
            display: 'inline-block', fontSize: 11, color: '#C9A84C',
            textDecoration: 'none', fontWeight: 500,
            padding: '6px 12px', borderRadius: 7,
            border: '1px solid rgba(201,168,76,.3)',
            transition: 'background .12s',
          }}>
            Voir le détail →
          </Link>
        </div>
      </div>

    </div>
  )
}
