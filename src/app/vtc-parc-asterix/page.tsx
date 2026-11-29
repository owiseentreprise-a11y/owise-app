/**
 * VTC Parc Astérix — voir src/components/PageParc.tsx (aucun prix écrit ici).
 * Le Parc Astérix est à Plailly (60128), zone « Roissy Pays de France » :
 * depuis Paris, CDG et Orly la grille donne un forfait ; depuis l'Oise, le
 * prix est au km. La page le décide toute seule, comme le paiement.
 */
import type { Metadata } from 'next'
import { PageParc, metaParc, type ContenuParc } from '@/components/PageParc'
import '../vitrine.css'

export const revalidate = 3600

const C: ContenuParc = {
  cle: 'asterix',
  chemin: '/vtc-parc-asterix',
  autre: { chemin: '/vtc-disneyland-paris', nom: 'Disneyland Paris' },
  surtitre: 'Parc Astérix · Plailly, Oise',
  h1: 'Un chauffeur privé jusqu’au Parc Astérix, en famille et sans voiture',
  intro: 'Depuis Paris, l’aéroport Charles de Gaulle ou l’Oise, votre chauffeur vous prend à la porte et vous dépose à l’entrée du Parc Astérix, à Plailly. '
    + 'Pas de parking à payer, pas de RER puis de navette : une seule voiture pour toute la famille, au prix annoncé à la réservation.',
  vedettes: ['Paris (centre)', 'Aéroport CDG'],
  pratique: [
    { titre: 'À 20 minutes de Roissy', texte: 'Le parc est au bord de l’autoroute A1, entre l’aéroport Charles de Gaulle et Senlis. Une famille qui atterrit à CDG peut y être en moins d’une demi-heure, bagages compris.' },
    { titre: 'Pas de train direct', texte: 'Le parc n’a pas de gare : en transports, il faut un RER puis une navette. En voiture avec chauffeur, vous allez de votre porte à l’entrée, poussette et sacs dans le coffre.' },
    { titre: 'Ouvert en saison', texte: 'Le parc ouvre au printemps et ferme à l’automne, avec des ouvertures spéciales certaines périodes. Vérifiez les dates sur le site du parc avant de réserver votre trajet.' },
    { titre: 'Le retour, à votre heure', texte: 'Réservez le retour pour la fermeture, ou plus tôt si les enfants fatiguent : prévenez votre chauffeur par WhatsApp, il s’adapte.' },
  ],
  faq: [
    {
      q: 'Combien de temps faut-il depuis Paris ?',
      a: 'Comptez 40 à 50 minutes depuis le centre de Paris par l’A1, davantage aux heures de pointe. Le prix, lui, ne change pas avec le trafic.',
    },
    {
      q: 'Desservez-vous les hôtels du Parc Astérix ?',
      a: 'Oui. Indiquez le nom de l’hôtel comme adresse de départ ou d’arrivée : le chauffeur vous dépose et vous reprend devant l’entrée de l’hôtel.',
    },
  ],
}

export async function generateMetadata(): Promise<Metadata> {
  return metaParc(C)
}

export default async function Page() {
  return <PageParc c={C} />
}
