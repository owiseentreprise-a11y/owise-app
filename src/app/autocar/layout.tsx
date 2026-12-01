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
      </div>
    </div>
  )
}
