import './autocar.css'
import Link from 'next/link'

/** Enveloppe de toutes les pages de la plateforme autocar. */
export default function AutocarLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="ac">
      <div className="ac-wrap">
        <header className="ac-top">
          <Link href="/autocar" className="ac-marque" aria-label="Owise Autocar, accueil">
            <span className="ac-logo" aria-hidden="true">O</span>
            <div><b>OWISE</b><br /><span className="ac-sous">Autocar · mise en relation</span></div>
          </Link>
        </header>
        {children}
        {/* D.111-8 I du Code de la consommation : les informations d'une place de marché
            en ligne doivent être accessibles depuis TOUTES les pages, sans se connecter.
            Jusqu'au 2026-12-04 le contenu existait, mais aucun lien ne le portait ici. */}
        <footer className="ac-pied">
          <Link href="/autocar/comment-ca-marche">Comment fonctionne Owise Autocar</Link>
          <Link href="/autocar/conditions">Conditions clients</Link>
          <Link href="/autocar/conditions-autocaristes">Conditions autocaristes</Link>
          <Link href="/mentions-legales">Mentions légales</Link>
        </footer>
      </div>
    </div>
  )
}
