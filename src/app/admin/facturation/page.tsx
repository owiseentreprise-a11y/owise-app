import Link from 'next/link'
import { createAdminClient } from '@/lib/supabase/admin'
import type { Facture } from '@/lib/types'

export const revalidate = 0

const statutBadge = (statut: string) => {
  const map: Record<string, { color: string; bg: string; label: string }> = {
    en_attente: { color: 'var(--amb)', bg: 'rgba(232,160,48,.1)', label: 'En attente' },
    payee:      { color: 'var(--grn)', bg: 'rgba(60,196,124,.1)', label: 'Payée' },
    retard:     { color: 'var(--red-txt)', bg: 'rgba(217,80,80,.1)',  label: 'En retard' },
    annulee:    { color: '#848499',        bg: 'rgba(132,132,153,.1)', label: 'Annulée' },
  }
  return map[statut] ?? map.en_attente
}

export default async function FacturationPage() {
  const supabase = createAdminClient()

  const [{ data: factures }, { count: stEnAttenteCount }] = await Promise.all([
    supabase
      .from('factures')
      .select('*, clients(*, profiles(*))')
      .order('date_emission', { ascending: false }),
    supabase
      .from('factures_sous_traitants')
      .select('id', { count: 'exact', head: true })
      .eq('statut', 'en_attente'),
  ])

  const list: Facture[] = factures ?? []

  const caTotal   = list.filter(f => f.statut === 'payee').reduce((s, f) => s + f.montant_ttc, 0)
  const caAttente = list.filter(f => f.statut === 'en_attente').reduce((s, f) => s + f.montant_ttc, 0)
  const caRetard  = list.filter(f => f.statut === 'retard').reduce((s, f) => s + f.montant_ttc, 0)

  const fmt = (n: number) => n.toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 0 })

  return (
    <>
      {/* Topbar */}
      <div style={{
        position: 'sticky', top: 0, zIndex: 50,
        background: 'var(--surface)', 
        borderBottom: '1px solid rgba(201,168,76,.08)',
        padding: '0 32px', height: 60,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      }}>
        <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--t1)' }}>
          Facturation{' '}
          <span style={{ color: 'var(--t2)', fontFamily: 'var(--font-jetbrains), monospace', fontSize: 12 }}>
            ({list.length})
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Link href="/admin/facturation/sous-traitants" style={{
          display: 'flex', alignItems: 'center', gap: 6,
          background: 'var(--elevated)', color: 'var(--t2)',
          border: '1px solid var(--t3)',
          padding: '7px 14px', borderRadius: 8,
          fontSize: 11, fontWeight: 500, textDecoration: 'none',
        }}>
          Sous-traitants
          {(stEnAttenteCount ?? 0) > 0 && (
            <span style={{
              fontFamily: 'var(--font-jetbrains), monospace', fontSize: 9.5, fontWeight: 700,
              color: 'var(--amb)', background: 'rgba(232,160,48,.12)',
              padding: '1px 6px', borderRadius: 10,
            }}>
              {stEnAttenteCount}
            </span>
          )}
        </Link>
        <Link href="/admin/facturation/export" style={{
          display: 'flex', alignItems: 'center', gap: 6,
          background: 'var(--elevated)', color: 'var(--t2)',
          border: '1px solid var(--t3)',
          padding: '7px 14px', borderRadius: 8,
          fontSize: 11, fontWeight: 500, textDecoration: 'none',
        }}>
          <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/>
          </svg>
          Export CSV
        </Link>
        <Link href="/admin/facturation/nouvelle" style={{
          display: 'flex', alignItems: 'center', gap: 6,
          background: 'var(--gold)', color: 'var(--base)',
          padding: '8px 16px', borderRadius: 8,
          fontSize: 12, fontWeight: 600, textDecoration: 'none',
        }}>
          + Nouvelle facture
        </Link>
        </div>
      </div>

      <div style={{ padding: '28px 32px' }}>
        {/* KPI */}
        <div style={{
          display: 'grid', gridTemplateColumns: 'repeat(3,1fr)',
          gap: 14, marginBottom: 28,
        }}>
          {[
            { label: 'Encaissé', value: `${fmt(caTotal)} €`, color: 'var(--grn)' },
            { label: 'En attente', value: `${fmt(caAttente)} €`, color: 'var(--amb)' },
            { label: 'En retard', value: `${fmt(caRetard)} €`, color: 'var(--red-txt)' },
          ].map(kpi => (
            <div key={kpi.label} style={{
              background: 'var(--surface)',
              border: '1px solid var(--gb)',
              borderRadius: 12, padding: '18px 20px',
            }}>
              <div style={{
                fontSize: 9.5, letterSpacing: '.14em', textTransform: 'uppercase',
                color: 'var(--t2)', marginBottom: 10,
              }}>{kpi.label}</div>
              <div style={{
                fontFamily: 'var(--font-jetbrains), monospace',
                fontSize: 26, fontWeight: 500, color: kpi.color,
              }}>{kpi.value}</div>
            </div>
          ))}
        </div>

        <div style={{
          background: 'var(--surface)',
          border: '1px solid var(--gb)',
          borderRadius: 14, overflow: 'hidden',
        }}>
          {/* Header */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: '120px 1fr 130px 120px 120px 100px',
            padding: '10px 20px',
            fontSize: 9.5, letterSpacing: '.1em', textTransform: 'uppercase',
            color: 'var(--t3)', fontWeight: 500,
            borderBottom: '1px solid rgba(201,168,76,.07)',
          }}>
            <div>N° Facture</div>
            <div>Client</div>
            <div>Émission</div>
            <div>Échéance</div>
            <div style={{ textAlign: 'right' }}>Montant TTC</div>
            <div style={{ textAlign: 'right' }}>Statut</div>
          </div>

          {list.length === 0 ? (
            <div style={{ padding: 48, textAlign: 'center', color: 'var(--t3)', fontSize: 13 }}>
              Aucune facture enregistrée
            </div>
          ) : list.map(facture => {
            const client = (facture as any).clients
            const p = client?.profiles
            const isEntreprise = client?.type_compte === 'entreprise'
            // Infos du devis converti (stockées dans notes JSON)
            let nd: any = null
            try { if ((facture as any).notes) nd = JSON.parse((facture as any).notes) } catch {}
            /* Sans compte client : commission d'un autocariste (factures.destinataire). */
            const nomDest = !client ? (facture as any).destinataire?.nom as string | undefined : undefined
            const nomClient = nomDest ? nomDest : isEntreprise
              ? (client?.entreprise_nom ?? '—')
              : `${p?.prenom ?? ''} ${p?.nom ?? ''}`.trim()
              || nd?.societe || nd?.nom || '—'
            const emission  = new Date(facture.date_emission)
            const echeance  = facture.date_echeance ? new Date(facture.date_echeance) : null
            const s         = statutBadge(facture.statut)
            const isOverdue = echeance && echeance < new Date() && facture.statut !== 'payee'

            return (
              <a key={facture.id} href={`/admin/facturation/${facture.id}`} style={{
                display: 'grid',
                gridTemplateColumns: '120px 1fr 130px 120px 120px 100px',
                padding: '13px 20px',
                borderBottom: '1px solid rgba(201,168,76,.04)',
                alignItems: 'center', textDecoration: 'none', cursor: 'pointer',
              }}>
                {/* N° */}
                <div style={{ fontFamily: 'var(--font-jetbrains), monospace', fontSize: 11, fontWeight: 500, color: 'var(--gold)', letterSpacing: '.06em' }}>
                  {facture.numero}
                </div>

                {/* Client + trajet */}
                <div>
                  <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--t1)' }}>{nomClient}</div>
                  {nd?.depart && (
                    <div style={{ fontSize: 10, color: 'var(--t2)', marginTop: 2, display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span style={{ color: 'var(--grn)', fontSize: 8 }}>●</span>
                      <span>{nd.depart.split(',')[0]}</span>
                      <span style={{ color: 'var(--t3)' }}>→</span>
                      <span style={{ color: 'var(--gold)', fontSize: 8 }}>●</span>
                      <span>{nd.arrivee?.split(',')[0]}</span>
                    </div>
                  )}
                  {(nd?.vehicule || nd?.tel) && (
                    <div style={{ fontSize: 9, color: 'var(--t3)', marginTop: 1, display: 'flex', gap: 8 }}>
                      {nd.vehicule && <span>{nd.vehicule}{nd.pax ? ` · ${nd.pax} pax` : ''}</span>}
                      {nd.date_course && <span>{new Date(nd.date_course).toLocaleDateString('fr-FR', { timeZone: 'UTC', day: '2-digit', month: 'short', year: '2-digit' })}{nd.heure ? ` ${nd.heure}` : ''}</span>}
                      {nd.tel && <span style={{ fontFamily: 'var(--font-jetbrains), monospace' }}>{nd.tel}</span>}
                    </div>
                  )}
                </div>

                {/* Émission */}
                <div style={{ fontFamily: 'var(--font-jetbrains), monospace', fontSize: 11, color: 'var(--t2)' }}>
                  {emission.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit' })}
                </div>

                {/* Échéance */}
                <div style={{ fontFamily: 'var(--font-jetbrains), monospace', fontSize: 11, color: isOverdue ? 'var(--red)' : 'var(--t2)' }}>
                  {echeance ? echeance.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '—'}
                </div>

                {/* Montant */}
                <div style={{ textAlign: 'right', fontFamily: 'var(--font-jetbrains), monospace', fontSize: 14, color: 'var(--t1)' }}>
                  {facture.montant_ttc.toLocaleString('fr-FR', { minimumFractionDigits: 2 })} €
                </div>

                {/* Statut */}
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <span style={{ fontSize: 9.5, padding: '3px 9px', borderRadius: 4, fontWeight: 500, border: '1px solid', color: s.color, background: s.bg, borderColor: `${s.color}30` }}>
                    {s.label}
                  </span>
                </div>
              </a>
            )
          })}
        </div>
      </div>
    </>
  )
}
