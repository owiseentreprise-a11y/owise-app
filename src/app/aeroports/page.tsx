/* ── /aeroports — la porte d'entrée « Aéroports » du menu (lot B, 2026-12-09)
 *
 * Le menu commun réduit à cinq entrées porte « Aéroports ». Aucune page ne
 * regroupait les transferts aéroport : ils étaient éparpillés dans les pages
 * de villes. Cette page n'écrit AUCUN texte ni AUCUN prix nouveau : tout est
 * lu dans `DESTINATIONS`, la même source que les pages qu'elle relie. Un prix
 * corrigé là-bas l'est donc ici aussi. */

import type { Metadata } from 'next'
import Link from 'next/link'
import EnTeteSite from '@/components/EnTeteSite'
import PiedSite from '@/components/PiedSite'
import { DESTINATIONS as FICHES } from '../[destination]/page'
import { createAdminClient } from '@/lib/supabase/admin'
import { lireContextePrix, remplirPrixPartout } from '@/lib/prix-dans-le-texte'

/* Les prix des fiches sont des references a la grille : recalcules au plus
   tard toutes les heures, comme les pages de villes. */
export const revalidate = 3600
import { chauffeurPrive, libelleLien } from '@/lib/libelle-visible'
import '../vitrine.css'

export const metadata: Metadata = {
  title: 'VTC aéroports CDG, Orly, Beauvais — Tarif fixe | Owise',
  description: 'Transferts en VTC vers les aéroports Paris-CDG, Orly, Beauvais-Tillé, Charleroi et Bruxelles depuis Paris, l’Île-de-France et l’Oise. Tarif fixe, réservation en ligne.',
  alternates: { canonical: 'https://www.owise.fr/aeroports' },
}

const AEROPORTS = ['vtc-aeroport-cdg', 'vtc-aeroport-orly', 'vtc-aeroport-beauvais', 'vtc-aeroport-charleroi', 'vtc-aeroport-bruxelles']

export default async function PageAeroports() {
  const DESTINATIONS = remplirPrixPartout(FICHES, await lireContextePrix(createAdminClient()))
  const aeroports = AEROPORTS.map(s => DESTINATIONS[s]).filter(Boolean)
  // Les trajets ville → aéroport déjà publiés (ex. Chantilly → CDG).
  const liaisons = Object.values(DESTINATIONS).filter(d =>
    !AEROPORTS.includes(d.slug) && /-(cdg|orly|beauvais)$/.test(d.slug) && d.slug !== 'vtc-beauvais')

  const carte: React.CSSProperties = {
    display: 'block', textDecoration: 'none', background: 'var(--papier)', borderRadius: 12,
    padding: '22px 24px', border: '1px solid rgba(var(--contraste-rvb),.08)', borderLeft: '3px solid var(--gold)',
  }

  return (
    <div className="vt vt-palette-a" style={{ fontFamily: 'var(--font-dm-sans), DM Sans, sans-serif' }}>
      <EnTeteSite toujoursOpaque />
      <div aria-hidden="true" style={{ height: 72 }} />

      <div style={{ background: 'var(--nuit)', padding: '48px 24px 40px', textAlign: 'center' }}>
        <h1 style={{ color: 'var(--t1)', fontFamily: "'Cormorant Garamond', serif", fontSize: 'clamp(32px, 5.6vw, 52px)', fontWeight: 500, lineHeight: 1.12, margin: '0 0 12px' }}>
          Transferts aéroport
        </h1>
        <p style={{ color: 'var(--t2)', fontSize: 16, margin: '0 auto', maxWidth: 560 }}>
          Votre chauffeur privé vers les aéroports, depuis Paris, l’Île-de-France et l’Oise. Prix fixe connu avant de réserver.
        </p>
      </div>

      <div style={{ maxWidth: 860, margin: '0 auto', padding: '40px 20px 24px', display: 'grid', gap: 16 }}>
        {aeroports.map(d => (
          <Link key={d.slug} href={`/${d.slug}`} style={carte}>
            <h2 style={{ color: 'var(--t1)', fontSize: 19, fontWeight: 600, margin: '0 0 8px' }}>{libelleLien(d.title)} →</h2>
            <p style={{ color: 'var(--t2)', fontSize: 15, lineHeight: 1.65, margin: '0 0 10px' }}>{chauffeurPrive(d.intro)}</p>
            {(d.prix || d.duree) && (
              <p style={{ color: 'var(--gold)', fontSize: 14, fontWeight: 600, margin: 0 }}>
                {[d.prix, d.duree].filter(Boolean).join(' · ')}
              </p>
            )}
          </Link>
        ))}
      </div>

      {liaisons.length > 0 && (
        <div style={{ maxWidth: 860, margin: '0 auto', padding: '8px 20px 32px' }}>
          <h2 style={{ color: 'var(--t1)', fontSize: 20, fontWeight: 600, margin: '16px 0 14px' }}>Depuis l’Oise</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {liaisons.map(d => (
              <Link key={d.slug} href={`/${d.slug}`} style={{
                display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 16px', borderRadius: 8,
                border: '1px solid rgba(var(--contraste-rvb),.14)', color: 'var(--t1)', textDecoration: 'none', fontSize: 14,
              }}>
                {libelleLien(d.title)}
              </Link>
            ))}
          </div>
        </div>
      )}

      <div style={{ maxWidth: 860, margin: '0 auto', padding: '8px 20px 72px', textAlign: 'center' }}>
        <Link href="/reserver" style={{
          display: 'inline-flex', alignItems: 'center', minHeight: 48, background: 'var(--gold)', color: 'var(--sur-or)',
          fontWeight: 700, fontSize: 15, padding: '0 32px', borderRadius: 8, textDecoration: 'none',
        }}>
          Voir mon prix
        </Link>
      </div>

      <PiedSite />
    </div>
  )
}
