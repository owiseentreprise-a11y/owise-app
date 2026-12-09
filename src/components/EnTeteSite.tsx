'use client'

/* ── LE MÊME EN-TÊTE SUR TOUT LE SITE (lot B de la revue, 2026-12-09) ─────
 *
 * Mesuré avant : le menu changeait selon la page. Accueil et villes : 10
 * entrées + « Obtenir un devis ». Mise à disposition, Longue distance,
 * Disneyland : « OWISE » orange et deux liens. FAQ et blog : « OWISE »
 * centré, aucun menu. Le visiteur qui quittait l'accueil perdait le menu,
 * et même le logo changeait.
 *
 * Désormais UN seul composant, rendu par toutes les pages publiques, avec
 * CINQ entrées : Aéroports · Mise à disposition · Autocar · Aide, et le
 * bouton « Réserver ». Les ancres de l'accueil (Véhicules, Tarifs, Zones…)
 * quittent le menu : la page qui les porte se parcourt en défilant.
 *
 * Libellé « Autocar » et non « Groupes » : décision du 2026-12-06 (c'est
 * le mot que les gens tapent). « English » et « Espace client » restent
 * accessibles : English dans le pied de page et le menu du téléphone,
 * Espace client en petit bouton à droite. */

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'

export const ENTREES_MENU: { href: string; libelle: string; phare?: boolean }[] = [
  { href: '/aeroports', libelle: 'Aéroports' },
  { href: '/mise-a-disposition', libelle: 'Mise à disposition' },
  { href: '/autocar', libelle: 'Autocar', phare: true },
  { href: '/faq', libelle: 'Aide' },
]

export default function EnTeteSite({
  avecBandeau = false,
  toujoursOpaque = false,
  lienAnglais = '/en/book',
}: {
  /** Pages de villes : un bandeau fixe occupe le haut de l'écran. */
  avecBandeau?: boolean
  /** Pages sans grande photo sombre en haut : fond clair dès l'arrivée. */
  toujoursOpaque?: boolean
  lienAnglais?: string
}) {
  const pathname = usePathname()
  const [defile, setDefile] = useState(false)
  const [ouvert, setOuvert] = useState(false)

  useEffect(() => {
    const surDefilement = () => setDefile(window.scrollY > 60)
    surDefilement()
    window.addEventListener('scroll', surDefilement, { passive: true })
    return () => window.removeEventListener('scroll', surDefilement)
  }, [])

  // Fermer le menu du téléphone quand on change de page.
  useEffect(() => { setOuvert(false) }, [pathname])

  const opaque = toujoursOpaque || defile
  const fermer = () => setOuvert(false)

  return (
    <>
      {/* `inert` tant qu'il est fermé : sinon ses liens restent dans l'ordre
          de tabulation alors que le menu est invisible (mesuré, étape 120). */}
      <div className={`mobile-menu${ouvert ? ' open' : ''}`} inert={!ouvert}>
        <div className="mm-links">
          <Link href="/reserver" className="mm-link" onClick={fermer}>Réserver</Link>
          {ENTREES_MENU.map(e => (
            <Link key={e.href} href={e.href} className={`mm-link${e.phare ? ' mm-link-phare' : ''}`} onClick={fermer}>
              {e.libelle}
            </Link>
          ))}
        </div>
        <Link href="/espace-client" className="mm-cta" onClick={fermer}>Espace client</Link>
        <Link href={lienAnglais} className="mm-anglais" lang="en" hrefLang="en" prefetch={false} onClick={fermer}>English</Link>
        <div className="mm-sub">Chauffeur privé · Paris & Oise</div>
      </div>

      <nav className={`${opaque ? 'scrolled' : ''}${avecBandeau ? ' nav-with-bar' : ''}`}>
        <Link
          href="/"
          className="nav-logo"
          style={{ textDecoration: 'none' }}
          aria-label="Owise, accueil"
          onClick={e => {
            // Sur l'accueil, un lien vers « / » ne fait rien : on remonte en haut.
            if (pathname === '/') { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }) }
          }}
        >
          <svg width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
            <rect width="36" height="36" rx="8" style={{ fill: 'var(--nuit)' }} />
            <circle cx="18" cy="18" r="10" style={{ stroke: 'rgba(var(--sur-fonce-rvb),0.88)' }} strokeWidth="1.8" fill="none" />
            <path d="M18 8 A10 10 0 0 1 28 18" style={{ stroke: 'var(--gold)' }} strokeWidth="2.2" strokeLinecap="round" fill="none" />
            <circle cx="18" cy="18" r="2.2" style={{ fill: 'var(--gold)' }} />
          </svg>
          <div className="nav-divider" />
          <div className="nav-name-wrap">
            <span className="nav-name">OWISE</span>
            <span className="nav-sub">Chauffeur privé</span>
          </div>
        </Link>
        <div className="nav-links">
          {ENTREES_MENU.map(e => (
            <Link
              key={e.href}
              href={e.href}
              className={`nav-link${e.phare ? ' nav-link-phare' : ''}${pathname === e.href ? ' nav-link-actif' : ''}`}
              aria-current={pathname === e.href ? 'page' : undefined}
            >
              {e.phare && <span className="nav-pastille" aria-hidden="true" />}
              {e.libelle}
            </Link>
          ))}
        </div>
        <div className="nav-r">
          <Link href="/espace-client" className="nav-ghost">Espace client</Link>
          <Link href="/reserver" className="nav-cta">Réserver</Link>
        </div>
        <button
          className={`nav-hamburger${ouvert ? ' open' : ''}`}
          onClick={() => setOuvert(v => !v)}
          aria-label={ouvert ? 'Fermer le menu' : 'Ouvrir le menu'}
          aria-expanded={ouvert}
        >
          <span /><span /><span />
        </button>
      </nav>
    </>
  )
}
