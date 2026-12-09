'use client'
import { demanderPanneauConsentement } from '@/lib/consentement'

/* Le seul élément de /mentions-legales qui a besoin du navigateur : il rouvre
   le panneau de consentement. Tout le reste de la page (les quatre documents)
   est rendu par le serveur, dans `DocumentsLegaux.tsx`. Style et libellé
   déplacés tels quels depuis l'ancien `MentionsLegalesClient.tsx`. */
export default function BoutonCookies() {
  return (
    <button
      type="button"
      onClick={demanderPanneauConsentement}
      style={{
        // 44 px : cible tactile minimale sur téléphone.
        marginTop: 14, padding: '10px 20px', borderRadius: 8, minHeight: 44,
        border: '1px solid rgba(201,168,76,.45)', background: 'transparent',
        color: '#C9A84C', fontSize: 13, fontWeight: 600,
        cursor: 'pointer', fontFamily: 'inherit',
      }}
    >
      Gérer mes cookies
    </button>
  )
}
