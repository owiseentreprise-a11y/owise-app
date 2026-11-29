/**
 * VTC Disneyland Paris — voir src/components/PageParc.tsx (aucun prix écrit ici).
 * Disneyland est à Chessy (77700), hors de toute zone tarifaire : chaque prix
 * est au km sur la distance mesurée. Si l'exploitant crée un jour une zone ou
 * un forfait, la page le prendra d'elle-même.
 */
import type { Metadata } from 'next'
import { PageParc, metaParc, type ContenuParc } from '@/components/PageParc'
import '../vitrine.css'

export const revalidate = 3600

const C: ContenuParc = {
  cle: 'disney',
  chemin: '/vtc-disneyland-paris',
  autre: { chemin: '/vtc-parc-asterix', nom: 'Parc Astérix' },
  surtitre: 'Disneyland Paris · Marne-la-Vallée',
  h1: 'Un chauffeur privé jusqu’à Disneyland Paris, de votre porte à votre hôtel',
  intro: 'Depuis Paris, les aéroports de Roissy et d’Orly ou l’Oise, votre chauffeur vous conduit à Disneyland Paris, à Chessy, et vous dépose devant le parc ou devant votre hôtel. '
    + 'Une seule voiture pour toute la famille et les valises, au prix annoncé à la réservation.',
  vedettes: ['Paris (centre)', 'Aéroport CDG'],
  pratique: [
    { titre: 'Directement depuis l’aéroport', texte: 'À l’atterrissage à Roissy ou à Orly, votre chauffeur vous attend et vous conduit à votre hôtel, sans navette ni changement. Il suit votre vol : un retard ne vous coûte rien de plus.' },
    { titre: 'Jusqu’à l’hôtel', texte: 'Indiquez le nom de votre hôtel comme adresse d’arrivée : le chauffeur vous dépose devant l’entrée, avec les valises et la poussette.' },
    { titre: 'Ouvert toute l’année', texte: 'Disneyland Paris accueille des visiteurs toute l’année. L’été et pendant les vacances scolaires, réservez votre trajet quelques jours à l’avance.' },
    { titre: 'Depuis l’Oise aussi', texte: 'Chantilly, Senlis, Creil ou Compiègne : partez de chez vous sans traverser Paris en transports, et rentrez le soir sans conduire.' },
  ],
  faq: [
    {
      q: 'Combien de temps faut-il depuis l’aéroport CDG ?',
      a: 'Comptez 35 à 45 minutes selon le trafic par l’A104. Le prix est fixé à la réservation et ne bouge plus.',
    },
    {
      q: 'Pouvez-vous nous ramener à l’aéroport à la fin du séjour ?',
      a: 'Oui. Réservez le retour vers Roissy ou Orly à l’heure qui convient à votre vol : le chauffeur vient vous chercher à votre hôtel.',
    },
  ],
}

export async function generateMetadata(): Promise<Metadata> {
  return metaParc(C)
}

export default async function Page() {
  return <PageParc c={C} />
}
