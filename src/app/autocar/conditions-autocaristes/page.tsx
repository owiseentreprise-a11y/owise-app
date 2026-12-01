import type { Metadata } from 'next'
import TexteConditions from '../conditions/TexteConditions'
import { CONDITIONS_AUTOCARISTES } from '../conditions/textes'

export const metadata: Metadata = {
  title: 'Conditions des autocaristes | Owise',
  description: 'Accès, liberté de prix, commission due seulement si le voyage a lieu, facturation, données, suspension : les règles de la plateforme pour les autocaristes.',
  robots: { index: false, follow: false },
}

export default function PageConditionsAutocaristes() {
  return <TexteConditions t={CONDITIONS_AUTOCARISTES} autre={{ href: '/autocar/conditions', libelle: 'conditions d’utilisation des clients' }} />
}
