import type { Metadata } from 'next'
import TexteConditions from './TexteConditions'
import { CONDITIONS_CLIENTS } from './textes'

export const metadata: Metadata = {
  title: 'Conditions d’utilisation — transport en autocar | Owise',
  description: 'Owise met en relation avec des autocaristes professionnels : estimation indicative, offres libres, contrat et paiement directs avec l’autocariste choisi.',
  robots: { index: false, follow: false },
}

export default function PageConditionsClients() {
  return <TexteConditions t={CONDITIONS_CLIENTS} autre={{ href: '/autocar/conditions-autocaristes', libelle: 'conditions des autocaristes' }} />
}
