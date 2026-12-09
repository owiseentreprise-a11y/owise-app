import type { Metadata } from 'next'
import DocumentsLegaux from './DocumentsLegaux'
import EnTeteSite from '@/components/EnTeteSite'
import PiedSite from '@/components/PiedSite'
import '../vitrine.css'

export const metadata: Metadata = {
  title: 'Mentions légales — Owise',
  description: 'Mentions légales, conditions générales d\'utilisation (CGU), conditions générales de vente (CGV) et politique de confidentialité d\'Owise.',
  /* Seule page publique du site qui n'en déclarait aucune, mesuré le
   * 2026-10-29. Même forme littérale que /reserver, /faq et /blog. */
  alternates: { canonical: 'https://www.owise.fr/mentions-legales' },
  robots: { index: true, follow: false },
}

export default function MentionsLegalesPage() {
  /* Même en-tête et même pied de page que le reste du site (lot B, 2026-12-09).
   * `vt vt-palette-a` porte les couleurs dont ils ont besoin. */
  return (
    <div className="vt vt-palette-a">
      <EnTeteSite toujoursOpaque />
      <div aria-hidden="true" style={{ height: 72 }} />
      {/* Les quatre documents, rendus par le serveur, chacun sous son ancre. */}
      <DocumentsLegaux />
      <PiedSite />
    </div>
  )
}
