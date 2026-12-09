import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import Link from 'next/link'
import { createAdminClient } from '@/lib/supabase/admin'
import { COLONNES_GRILLE } from '@/lib/calcPrix'
import { prixEntreZones, lienDevis, telephoneLisible } from '@/lib/devis-et-tarifs'
import VitrineBody from '@/components/VitrineBody'
import { IDENTITE_OWISE, communeDepuisTitre, ficheAvis, lireAvis } from '@/lib/identite-owise'
import '../vitrine.css'
import { chargerParametres, paramsPourNavigateur } from '@/lib/tarification'
import { chauffeurPrive, libelleLien } from '@/lib/libelle-visible'
import { cache } from 'react'
import { lireContextePrix, remplirPrixPartout } from '@/lib/prix-dans-le-texte'

/* Les montants des fiches ci-dessous sont des REFERENCES ({{CHA-CDG}}) lues
   dans la grille a chaque rendu : voir src/lib/prix-dans-le-texte.ts. Une
   seule lecture par requete, partagee par les metadonnees et la page. */
const contextePrix = cache(() => lireContextePrix(createAdminClient()))

// Communes qui ont leur propre page destination → liens cliquables dans la grille zones
const NOM_VERS_SLUG: Record<string, string> = {
  'Chantilly':              'vtc-chantilly',
  'Gouvieux':               'vtc-gouvieux',
  'Lamorlaye':              'vtc-lamorlaye',
  'Senlis':                 'vtc-senlis',
  'Creil':                  'vtc-creil',
  'Saint-Maximin':          'vtc-saint-maximin',
  'Pontoise':               'vtc-pontoise',
  'Cergy':                  'vtc-pontoise',
  'Versailles':             'vtc-versailles',
  'Coye-la-Forêt':          'vtc-coye-la-foret',
  'Orry-la-Ville':          'vtc-orry-la-ville',
  'La Chapelle-en-Serval':  'vtc-la-chapelle-en-serval',
  'Boran-sur-Oise':         'vtc-boran-sur-oise',
  'Précy-sur-Oise':         'vtc-precy-sur-oise',
  'Luzarches':              'vtc-luzarches',
  'Clermont':               'vtc-clermont',
  'Liancourt':              'vtc-liancourt',
  'Rantigny':               'vtc-liancourt',
  'Cauffry':                'vtc-liancourt',
  'Chambly':                'vtc-chambly',
  'Bornel':                 'vtc-chambly',
  'Balagny-sur-Thérain':    'vtc-chambly',
  'Méru':                   'vtc-meru',
  'Noailles':               'vtc-meru',
  'Verberie':               'vtc-verberie',
  'Longueil-Sainte-Marie':  'vtc-verberie',
  'Noyon':                  'vtc-noyon',
  'Goussainville':          'vtc-goussainville',
  'Louvres':                'vtc-goussainville',
  'Fosses':                 'vtc-goussainville',
  'Marly-la-Ville':         'vtc-goussainville',
}

export const DESTINATIONS: Record<string, {
  slug: string
  title: string
  metaTitle: string
  metaDesc: string
  keywords: string[]
  h1: string
  intro: string
  prix: string
  duree: string
  zones?: { nom: string; cp: string; km: number }[]
  faq: { q: string; a: string }[]

  /* ── Champs facultatifs, ajoutés le 2026-10-18 pour la page Paris ───────
   *
   * Tous optionnels, et tous les blocs qui s'en servent sont conditionnels :
   * les 38 pages existantes n'en déclarent aucun, donc elles s'affichent
   * exactement comme avant. C'est la condition posée — « préserve les pages
   * existantes » — et un contrôle la vérifie.
   *
   * Le point important est `tarifsDepuis` : il ne contient AUCUN prix, mais
   * des codes de zone. Les montants sont lus dans la grille au moment du
   * rendu. C'est ce qui distingue cette page des 35 autres, qui portent un
   * « dès X € » écrit à la main — et dont trois se sont révélées fausses. */

  /** Code de la zone tarifaire de cette page (ex. 'Z1'). Sans lui, pas de tableau. */
  zoneCode?: string
  /** Lignes du tableau de tarifs : on nomme la zone d'en face, jamais le prix. */
  tarifsDepuis?: { zone: string; libelle: string }[]
  /** Aéroports mis en avant. `zone` absente = pas de forfait, prix au km. */
  aeroports?: { zone?: string; nom: string; note: string }[]
  /** Prestations sans tarif public, dirigées vers un e-mail prérempli. */
  surDevis?: { titre: string; texte: string }[]

  /* ── Pré-remplissage de la destination, ajouté le 2026-10-21 ───────────
   *
   * On nomme ici UNE FICHE de `src/lib/lieux.ts`, par son libellé exact — on
   * n'écrit ni coordonnées, ni code postal, ni identifiant. Le formulaire va
   * chercher la fiche lui-même et recopie ses quatre informations, celles-là
   * mêmes qu'il enregistre quand le client choisit la suggestion dans la
   * liste. L'état obtenu est donc identique au choix manuel.
   *
   * Un libellé qui ne correspondrait à aucune fiche ne produit rien : le
   * champ reste vide, comme aujourd'hui.
   *
   * Réservé aux trois aéroports dont la chaîne complète a été mesurée
   * (rapport 80) : CDG, Orly, Beauvais-Tillé. Charleroi et Bruxelles n'ont
   * pas de fiche — les pré-remplir obligerait à en inventer une. */
  /** Libellé exact d'une fiche de `lieux.ts` à pré-remplir en destination. */
  lieuDestination?: string

  /* ── Contenu propre à la page, ajouté le 2026-11-18 ──────────────────────
   *
   * Mesure du 2026-11-18 : 91 % du texte de /vtc-chantilly se retrouvait mot
   * pour mot sur les autres pages villes (ressemblance 79 % avec Versailles).
   * Sur « vtc chantilly », Google classait la page à la 28e place, derrière
   * /vtc-chantilly-beauvais (11,7e) et un article de blog unique à 94 %
   * (9,6e). `guide` porte ce que SEULE cette page peut dire — des faits
   * vérifiables, jamais une formule qui irait sur n'importe quelle ville. */
  /** Nom du départ dans les titres des tableaux. Par défaut « Paris ». */
  depuis?: string
  /** Paragraphes propres à la page : lieux, trajets mesurés, communes. */
  guide?: { titre: string; texte: string }[]
}> = {
  'vtc-paris': {
    slug: 'vtc-paris',
    title: 'VTC Paris',
    metaTitle: 'VTC Paris — Chauffeur Privé, Tarif Fixe dès {{Z1-Z1}} € | Owise',
    metaDesc: 'Chauffeur privé à Paris : aéroports CDG, Orly et Beauvais-Tillé, gares, longue distance. Prix fixe confirmé avant le départ, pour la voiture entière.',
    keywords: [
      'vtc paris', 'chauffeur privé paris', 'chauffeur prive paris',
      'vtc paris cdg', 'vtc paris orly', 'chauffeur paris aéroport',
      'mise à disposition chauffeur paris', 'circuit privé chauffeur paris',
      'chauffeur dirigeant paris', 'vtc paris le bourget',
    ],
    h1: 'Chauffeur privé à Paris — tarif fixe, confirmé avant le départ',
    intro: 'Owise assure vos déplacements dans Paris et au départ de Paris : transferts vers les aéroports et les gares, liaisons avec l\'Oise, trajets longue distance, mises à disposition et circuits sur devis. Le prix est annoncé et confirmé avant le départ : il ne change pas avec la circulation, ni avec le temps d\'attente à l\'aéroport. Le tarif s\'entend pour la voiture entière, pas par passager — une berline accueille jusqu\'à 3 passagers, un van 7, et un grand van 8 sur demande. Pour toute adresse absente du tableau ci-dessous, le prix s\'affiche immédiatement sur le site, avant toute réservation et sans engagement.',
    prix: 'dès {{Z1-Z1}} € dans Paris',
    duree: '24h/24, 7j/7',
    zoneCode: 'Z1',
    /* Aucun montant ici : uniquement les zones d'en face. Les prix sont lus
       dans la grille au rendu, ce qui rend impossible la divergence entre ce
       qui est affiché et ce qui est facturé. */
    tarifsDepuis: [
      { zone: 'Z1',   libelle: 'Dans Paris intramuros' },
      { zone: 'GARE', libelle: 'Gares parisiennes (Nord, Lyon, Montparnasse…)' },
      { zone: 'ORY',  libelle: 'Aéroport d\'Orly' },
      { zone: 'CDG',  libelle: 'Aéroport Roissy-Charles de Gaulle' },
      { zone: 'CHA',  libelle: 'Chantilly et environs' },
      { zone: 'RPF',  libelle: 'Roissy Pays de France' },
      { zone: 'CRL',  libelle: 'Creil et environs' },
      { zone: 'BVA',  libelle: 'Aéroport de Beauvais-Tillé' },
      { zone: 'LIL',  libelle: 'Lille et le Nord' },
      { zone: 'BEL',  libelle: 'Belgique (Bruxelles, Charleroi)' },
    ],
    aeroports: [
      { zone: 'CDG', nom: 'Roissy-Charles de Gaulle (CDG)', note: 'Le chauffeur suit le numéro de vol et vous attend à l\'arrivée.' },
      { zone: 'ORY', nom: 'Orly (ORY)', note: 'Tous terminaux.' },
      { zone: 'BVA', nom: 'Beauvais-Tillé (BVA)', note: 'Utile pour les vols à bas coût, mal desservis depuis Paris aux départs matinaux.' },
      /* Pas de `zone` : Le Bourget n'a aucun forfait en grille. Le bloc
         affichera « prix calculé selon le trajet » au lieu d'un montant —
         c'est la seule chose vraie qu'on puisse en dire. */
      { nom: 'Paris-Le Bourget', note: 'L\'aviation d\'affaires du Bourget est desservie. Cet aéroport n\'a pas de tarif forfaitaire : le prix est calculé à l\'adresse exacte et confirmé avant le départ.' },
    ],
    surDevis: [
      { titre: 'Mise à disposition', texte: 'Un chauffeur et un véhicule réservés pour vous, sur plusieurs heures ou une journée entière. Le chauffeur vous attend entre les étapes.' },
      { titre: 'Circuits privés et visites', texte: 'Découverte de Paris et de ses environs avec un chauffeur, selon le programme de votre choix.' },
      { titre: 'Déplacements professionnels et accompagnement de dirigeants', texte: 'Rendez-vous successifs, accueil d\'un client ou d\'un partenaire, trajets répétés.' },
    ],
    faq: [
      { q: 'Combien coûte un VTC de Paris à l\'aéroport CDG ?', a: 'Le tarif est fixe et s\'applique à la voiture entière. Il est affiché dans le tableau ci-dessus et confirmé avant le départ.' },
      { q: 'Le prix change-t-il en cas d\'embouteillage ou de retard d\'avion ?', a: 'Non. Le prix est fixé avant le départ et ne varie ni avec la circulation, ni avec le temps d\'attente à l\'aéroport.' },
      { q: 'Le tarif est-il par personne ?', a: 'Non, il s\'entend pour le véhicule entier. Une berline accueille jusqu\'à 3 passagers, un van 7, et un grand van 8 sur demande.' },
      { q: 'Peut-on réserver à l\'avance ?', a: 'Oui. La réservation en ligne est ouverte 24h/24 et le prix est confirmé dès la réservation.' },
      { q: 'Desservez-vous l\'aéroport du Bourget ?', a: 'Oui. Le Bourget n\'a pas de tarif forfaitaire : le prix est calculé à l\'adresse exacte et confirmé avant le départ, comme pour les autres trajets.' },
      { q: 'Proposez-vous une mise à disposition à l\'heure ou à la journée ?', a: 'Oui, sur devis. Le prix dépend de la durée et du programme : écrivez-nous en précisant la date, l\'heure de début, la durée approximative et le point de départ.' },
      { q: 'Comment se passe le paiement ?', a: 'En ligne au moment de la réservation, ou à bord selon les moyens de paiement activés.' },
    ],
  },
  'vtc-aeroport-cdg': {
    slug: 'vtc-aeroport-cdg',
    lieuDestination: 'Aéroport Paris-Charles de Gaulle (CDG)',
    title: 'VTC Aéroport CDG',
    metaTitle: 'VTC Aéroport CDG dès {{CDG-*}} € — Tarif Fixe Garanti | Owise',
    metaDesc: 'VTC vers CDG depuis Paris et IDF. Tarif fixe dès {{CDG-*}} €, suivi de vol en temps réel, chauffeur dans le hall. Disponible 24h/24. Réservez en 30 secondes.',
    keywords: ['vtc cdg','transfert aéroport cdg','chauffeur privé charles de gaulle','vtc roissy','taxi cdg paris'],
    h1: 'VTC Aéroport Charles de Gaulle (CDG)',
    intro: 'Votre transfert vers l\'aéroport Paris-CDG avec un chauffeur professionnel. Tarif fixe garanti, suivi de vol en temps réel, prise en charge dans le hall d\'arrivée.',
    prix: 'dès {{CDG-*}} €',
    duree: '25–55 min selon votre départ',
    faq: [
      { q: 'Combien coûte un VTC de Paris vers CDG ?', a: 'Le tarif est fixe et calculé à l\'avance. Depuis Paris intramuros, le forfait est de {{CDG-Z1}} € en berline, {{CDG-Z1 premium}} € en berline premium et {{CDG-Z1 van}} € en van. Utilisez notre estimateur pour un prix exact depuis votre adresse.' },
      { q: 'Mon chauffeur attend-il si mon vol est retardé ?', a: 'Oui. Nous suivons votre vol en temps réel. En cas de retard, votre chauffeur ajuste son heure d\'arrivée sans frais supplémentaires.' },
      { q: 'Où est-ce que mon chauffeur m\'attend à CDG ?', a: 'Votre chauffeur vous attend dans le hall des arrivées avec une pancarte à votre nom. Nous précisons le terminal exact dans votre confirmation de réservation.' },
      { q: 'Peut-on réserver un VTC CDG à la dernière minute ?', a: 'Oui, pour les courses immédiates disponibles 24h/24. Nous recommandons de réserver à l\'avance pour garantir la disponibilité, surtout aux heures de pointe.' },
    ],
  },
  'vtc-aeroport-orly': {
    slug: 'vtc-aeroport-orly',
    lieuDestination: 'Aéroport de Paris-Orly (ORY)',
    title: 'VTC Aéroport Orly',
    metaTitle: 'VTC Aéroport Orly dès {{ORY-*}} € — Chauffeur Privé 24h/24 | Owise',
    metaDesc: 'VTC vers Orly depuis Paris et IDF. Tarif fixe dès {{ORY-*}} €, chauffeur professionnel, prise en charge au terminal. Disponible 24h/24. Réservation en ligne immédiate.',
    keywords: ['vtc orly','transfert aéroport orly','chauffeur privé orly','taxi orly paris','vtc paris orly'],
    h1: 'VTC Aéroport d\'Orly (ORY)',
    intro: 'Transfert VTC vers Paris-Orly (ORY) dans les meilleures conditions. Chauffeur professionnel, véhicule haut de gamme, tarif fixe sans surprise.',
    prix: 'dès {{ORY-*}} €',
    duree: '20–45 min selon votre départ',
    faq: [
      { q: 'Combien coûte un VTC de Paris vers Orly ?', a: 'Depuis Paris intramuros, le forfait est de {{ORY-Z1}} € en berline, {{ORY-Z1 premium}} € en berline premium et {{ORY-Z1 van}} € en van. Le prix est fixe et garanti dès la réservation. Obtenez votre estimation exacte en quelques secondes.' },
      { q: 'Mon chauffeur m\'attend-il à l\'arrivée à Orly ?', a: 'Oui, votre chauffeur vous attend dans le hall des arrivées avec une pancarte nominative. Le terminal (Orly 1, 2, 3 ou 4) est précisé dans votre confirmation.' },
      { q: 'Quelle est la durée du trajet Paris–Orly ?', a: 'Entre 20 et 45 minutes depuis Paris intramuros, selon la zone de départ et la circulation. Le matin tôt ou tard le soir, comptez 20–25 minutes.' },
      { q: 'Desservez-vous Orly depuis l\'Oise ou la banlieue ?', a: 'Oui. Nous desservons Orly depuis toute l\'Île-de-France et l\'Oise. Le tarif varie selon la distance — utilisez notre calculateur pour votre adresse.' },
    ],
  },
  'vtc-creil': {
    slug: 'vtc-creil',
    title: 'VTC Creil & Oise Sud',
    metaTitle: 'VTC Creil & Oise Sud → CDG {{CRL-CDG}} €, Paris {{CRL-Z1}} € | Owise',
    metaDesc: 'Chauffeur VTC depuis Creil, Senlis, Gouvieux, Chantilly et toute l\'Oise Sud. Forfaits CDG {{CRL-CDG}} €, Paris {{CRL-Z1}} €, Orly {{CRL-ORY}} €. Disponible 24h/24.',
    keywords: [
      'vtc creil','vtc senlis','vtc gouvieux','vtc saint-maximin','vtc lamorlaye',
      'vtc chantilly cdg','vtc nogent-sur-oise','chauffeur privé creil cdg',
      'vtc oise cdg','vtc creil orly','taxi creil aéroport','chauffeur privé oise',
      'vtc montataire','vtc saint-leu-esserent','vtc pont-sainte-maxence',
      'vtc verneuil-en-halatte','vtc liancourt','vtc rantigny',
    ],
    h1: 'VTC Creil, Senlis, Gouvieux & Oise Sud',
    intro: 'Votre chauffeur VTC depuis Creil et toutes les communes de l\'Oise Sud dans un rayon de 10 km : Senlis, Gouvieux, Saint-Maximin, Lamorlaye, Chantilly, Nogent-sur-Oise, Montataire, Saint-Leu-d\'Esserent, Verneuil-en-Halatte, Liancourt et bien d\'autres. Tarif fixe garanti vers Charles de Gaulle (CDG), Orly, Beauvais-Tillé et Paris. Disponible 24h/24.',
    prix: 'dès {{CRL-CDG}} € vers CDG',
    duree: '30–35 min vers CDG',
    zones: [
      { nom: 'Creil', cp: '60100', km: 0 },
      { nom: 'Nogent-sur-Oise', cp: '60180', km: 2.1 },
      { nom: 'Montataire', cp: '60160', km: 2.9 },
      { nom: 'Saint-Maximin', cp: '60740', km: 3.6 },
      { nom: 'Villers-Saint-Paul', cp: '60870', km: 3.9 },
      { nom: 'Apremont', cp: '60300', km: 4.1 },
      { nom: 'Verneuil-en-Halatte', cp: '60550', km: 5.1 },
      { nom: 'Laigneville', cp: '60290', km: 5.1 },
      { nom: 'Saint-Leu-d\'Esserent', cp: '60340', km: 5.8 },
      { nom: 'Liancourt', cp: '60140', km: 8.0 },
      { nom: 'Gouvieux', cp: '60270', km: 8.4 },
      { nom: 'Chantilly', cp: '60500', km: 8.7 },
      { nom: 'Fleurines', cp: '60700', km: 8.9 },
      { nom: 'Rantigny', cp: '60290', km: 8.9 },
      { nom: 'Senlis', cp: '60300', km: 10.0 },
      { nom: 'Lamorlaye', cp: '60260', km: 11.2 },
      { nom: 'Pont-Sainte-Maxence', cp: '60700', km: 12.0 },
      // Communes du secteur Creil jamais annoncees jusqu'ici (2026-09-21).
      // Leur code postal appartient deja a la zone CRL : elles paient le meme
      // tarif fixe que Creil. Les nommer ne change aucun prix, mais les rend
      // visibles pour les assistants IA via generer-llms-tarifs.mjs.
      { nom: 'Rieux', cp: '60870', km: 5.2 },
      { nom: 'Beaurepaire', cp: '60700', km: 7.1 },
      { nom: 'Brenouille', cp: '60870', km: 7.5 },
      { nom: 'Les Ageux', cp: '60700', km: 10.3 },
      { nom: 'Sacy-le-Grand', cp: '60700', km: 12.7 },
      { nom: 'Pontpoint', cp: '60700', km: 13.0 },
      { nom: 'Saint-Martin-Longueau', cp: '60700', km: 13.1 },
      { nom: 'Bazicourt', cp: '60700', km: 14.3 },
    ],
    faq: [
      { q: 'Quel est le tarif depuis Creil vers CDG ?', a: 'Le forfait Creil → CDG est de {{CRL-CDG}} € en berline, prix fixe garanti. Depuis Chantilly, comptez {{CHA-CDG}} €. Obtenez votre prix exact depuis votre adresse avec notre estimateur.' },
      { q: 'Desservez-vous Senlis, Gouvieux et Saint-Maximin ?', a: 'Oui. Nous couvrons toutes les communes dans un rayon de 10 km autour de Creil : Senlis, Gouvieux, Saint-Maximin, Lamorlaye, Chantilly, Nogent-sur-Oise, Montataire, Verneuil-en-Halatte, Saint-Leu-d\'Esserent, Liancourt, Rantigny, Fleurines et plus encore.' },
      { q: 'Puis-je réserver tôt le matin depuis l\'Oise ?', a: 'Absolument. Nous sommes disponibles 24h/24, 7j/7. Les départs avant 6h sont au même tarif qu\'en journée : aucune majoration de nuit.' },
      { q: 'Quel est le prix depuis Lamorlaye ou Gouvieux vers CDG ?', a: 'Depuis Lamorlaye ou Gouvieux (secteur Chantilly), le forfait CDG est de {{CHA-CDG}} € en berline, prix fixe garanti. C\'est le même tarif que depuis Chantilly, ces communes étant dans la même zone.' },
      { q: 'Proposez-vous des courses vers Orly depuis l\'Oise ?', a: 'Oui. Depuis Creil et ses environs, le forfait Orly est de {{CRL-ORY}} € en berline. Tous les aéroports parisiens (CDG, Orly, Beauvais-Tillé) sont desservis depuis toute l\'Oise Sud.' },
      { q: 'Couvrez-vous Pont-Sainte-Maxence et Verneuil-en-Halatte ?', a: 'Oui, ces communes sont dans notre zone de desserte. Pont-Sainte-Maxence, Verneuil-en-Halatte, Liancourt et toutes les localités de l\'Oise Sud sont couvertes avec le même niveau de service premium.' },
    ],
  },
  'vtc-compiegne': {
    slug: 'vtc-compiegne',
    title: 'VTC Compiègne & Oise Nord',
    metaTitle: 'VTC Compiègne → CDG {{COM-CDG}} €, Orly {{COM-ORY}} € | Owise',
    metaDesc: 'Chauffeur VTC depuis Compiègne et l\'Oise Nord : Margny, Venette, Thourotte. Tarif fixe {{COM-CDG}} € vers CDG, {{COM-ORY}} € vers Orly. Vers Paris, prix calculé à l’adresse exacte. Disponible 24h/24. Réservez en ligne.',
    keywords: [
      'vtc compiègne','chauffeur privé compiègne cdg','vtc compiègne orly',
      'taxi compiègne aéroport','vtc margny-lès-compiègne','vtc thourotte',
      'vtc lacroix-saint-ouen','vtc choisy-au-bac','vtc venette',
      'chauffeur privé oise nord cdg','vtc compiègne paris',
    ],
    h1: 'VTC Compiègne & Oise Nord',
    intro: 'Votre chauffeur VTC depuis Compiègne et les communes de l\'Oise Nord : Margny-lès-Compiègne, Venette, Clairoix, Thourotte, Lacroix-Saint-Ouen, Choisy-au-Bac et toutes les localités dans un rayon de 10 km. Tarif fixe garanti vers Charles de Gaulle (CDG) et Orly ; vers Paris, prix calculé à votre adresse exacte. Disponible 24h/24.',
    prix: '{{COM-CDG}} € vers CDG',
    duree: '45–55 min vers CDG',
    zones: [
      { nom: 'Compiègne', cp: '60200', km: 0 },
      { nom: 'Margny-lès-Compiègne', cp: '60280', km: 2.3 },
      { nom: 'Clairoix', cp: '60280', km: 2.9 },
      { nom: 'Venette', cp: '60280', km: 3.1 },
      { nom: 'Bienville', cp: '60280', km: 3.4 },
      { nom: 'Jaux', cp: '60880', km: 4.8 },
      { nom: 'Coudun', cp: '60150', km: 4.8 },
      { nom: 'Choisy-au-Bac', cp: '60750', km: 5.7 },
      { nom: 'Longueil-Annel', cp: '60150', km: 5.8 },
      { nom: 'Lacroix-Saint-Ouen', cp: '60610', km: 7.0 },
      { nom: 'Jonquières', cp: '60680', km: 7.0 },
      { nom: 'Thourotte', cp: '60150', km: 7.9 },
      { nom: 'Vieux-Moulin', cp: '60350', km: 7.9 },
      { nom: 'Le Meux', cp: '60880', km: 8.2 },
      { nom: 'Rethondes', cp: '60153', km: 8.9 },
      { nom: 'Montmacq', cp: '60150', km: 9.6 },
    ],
    faq: [
      { q: 'Quel est le tarif depuis Compiègne vers CDG ?', a: 'Owise est l\'une des rares plateformes à proposer un tarif fixe garanti depuis Compiègne vers CDG — le prix est calculé à l\'avance, confirmé à la réservation, et ne varie pas en cas de retard ou de bouchon. Prise en charge à domicile, chauffeur professionnel disponible 24h/24. Estimez votre course sur owise.fr.' },
      { q: 'Desservez-vous Margny-lès-Compiègne et Venette ?', a: 'Oui. Toutes les communes dans un rayon de 10 km autour de Compiègne sont couvertes : Margny, Venette, Clairoix, Thourotte, Choisy-au-Bac, Lacroix-Saint-Ouen et bien d\'autres.' },
      { q: 'Combien de temps pour aller de Compiègne à CDG ?', a: '58 km, soit 44 à 48 minutes selon l\'heure. Le trajet est plus long en distance que depuis Chantilly ou Senlis, mais presque entièrement sur voie rapide : 44 minutes avant 6h, 48 aux heures chargées.' },
      { q: 'Pouvez-vous partir très tôt le matin depuis Compiègne ?', a: 'Absolument, nous sommes disponibles 24h/24. Les départs avant 6h sont au même tarif qu\'en journée : aucune majoration de nuit.' },
      { q: 'Quel est le prix Compiègne → Orly ?', a: 'Le forfait Compiègne → Orly est de {{COM-ORY}} € en berline, prix fixe garanti. Orly étant plus au sud, le trajet est un peu plus long que vers CDG.' },
    ],
  },
  'vtc-senlis': {
    slug: 'vtc-senlis',
    title: 'VTC Senlis & Environs',
    metaTitle: 'VTC Senlis → CDG {{SEN-CDG}} €, Orly {{SEN-ORY}} € | Chauffeur Privé | Owise',
    metaDesc: 'Chauffeur VTC depuis Senlis, Aumont-en-Halatte et Fleurines. Forfait garanti vers CDG et Orly ; vers Paris, prix calculé à votre adresse. CDG {{SEN-CDG}} €, Orly {{SEN-ORY}} €.',
    keywords: [
      'vtc senlis','chauffeur privé senlis cdg','vtc senlis aéroport',
      'taxi senlis paris','vtc aumont-en-halatte','vtc fleurines',
      'vtc vineuil-saint-firmin','chauffeur senlis','vtc senlis orly',
      'vtc avilly-saint-léonard','vtc pontarmé',
    ],
    h1: 'VTC Senlis & Environs',
    intro: 'Chauffeur VTC depuis Senlis et ses communes voisines : Aumont-en-Halatte, Fleurines, Vineuil-Saint-Firmin, Avilly-Saint-Léonard, Pontarmé, Chamant, Courteuil et toutes les localités dans un rayon de 10 km. Tarif fixe vers Charles de Gaulle (CDG), Orly et Paris.',
    prix: 'dès {{SEN-CDG}} € vers CDG',
    duree: '25–30 min vers CDG',
    zones: [
      { nom: 'Senlis', cp: '60300', km: 0 },
      { nom: 'Courteuil', cp: '60300', km: 3.1 },
      { nom: 'Chamant', cp: '60300', km: 3.4 },
      { nom: 'Aumont-en-Halatte', cp: '60300', km: 3.7 },
      { nom: 'Mont-l\'Évêque', cp: '60300', km: 4.0 },
      { nom: 'Pontarmé', cp: '60520', km: 5.1 },
      { nom: 'Avilly-Saint-Léonard', cp: '60300', km: 5.1 },
      { nom: 'Thiers-sur-Thève', cp: '60520', km: 6.0 },
      { nom: 'Fleurines', cp: '60700', km: 6.1 },
      { nom: 'Apremont', cp: '60300', km: 6.3 },
      { nom: 'Vineuil-Saint-Firmin', cp: '60500', km: 6.5 },
      { nom: 'Barbery', cp: '60810', km: 6.5 },
      { nom: 'Chantilly', cp: '60500', km: 7.9 },
      { nom: 'Verneuil-en-Halatte', cp: '60550', km: 8.1 },
      { nom: 'Orry-la-Ville', cp: '60560', km: 9.3 },
      { nom: 'Saint-Maximin', cp: '60740', km: 9.8 },
      // Secteur Senlis, jamais annonce jusqu'ici (2026-09-21) — meme tarif fixe.
      { nom: 'Villers-Saint-Frambourg-Ognon', cp: '60810', km: 5.2 },
      { nom: 'Borest', cp: '60300', km: 6.8 },
      { nom: 'Brasseuse', cp: '60810', km: 7.6 },
      { nom: 'Fontaine-Chaalis', cp: '60300', km: 8.1 },
    ],
    faq: [
      { q: 'Quel est le tarif depuis Senlis vers CDG ?', a: 'Owise propose un tarif fixe garanti, calculé à l\'avance selon votre adresse — pas de compteur, pas de mauvaise surprise à l\'arrivée. Le prix est confirmé dès la réservation et reste le même quelle que soit la circulation. Obtenez votre estimation personnalisée en 30 secondes sur owise.fr.' },
      { q: 'Combien de temps pour aller de Senlis à l\'aéroport CDG ?', a: '27 km, soit 22 à 24 minutes quelle que soit l\'heure. Senlis est la ville de l\'Oise la plus proche de CDG en temps de trajet : l\'A1 se prend à Survilliers, sans traversée urbaine.' },
      { q: 'Desservez-vous Aumont-en-Halatte et Fleurines ?', a: 'Oui. Toutes les communes autour de Senlis sont couvertes : Aumont-en-Halatte, Fleurines, Vineuil-Saint-Firmin, Avilly-Saint-Léonard, Pontarmé, Chamant et leurs alentours.' },
      { q: 'Peut-on réserver un VTC Senlis depuis le Château ?', a: 'Oui. Nous intervenons pour les événements au Château Royal de Senlis, les séminaires et les sorties touristiques. Réservation possible à l\'avance ou le jour même.' },
      { q: 'Quel est le prix Senlis → Paris ?', a: 'Senlis → Paris intramuros n\'a pas de tarif forfaitaire : le prix est calculé à partir de votre adresse exacte, puis confirmé avant le départ. Utilisez notre estimateur pour un prix exact.' },
    ],
  },
  'vtc-gouvieux': {
    slug: 'vtc-gouvieux',
    title: 'VTC Gouvieux, Lamorlaye & Chantilly',
    metaTitle: 'VTC Gouvieux, Lamorlaye, Coye-la-Forêt → CDG dès {{CHA-CDG}} € | Owise',
    metaDesc: 'Chauffeur VTC depuis Gouvieux, Lamorlaye et Coye-la-Forêt. Forfaits CDG {{CHA-CDG}} €, Paris {{CHA-Z1}} €, Orly {{CHA-ORY}} €. Disponible 24h/24, 7j/7.',
    keywords: [
      'vtc gouvieux','vtc lamorlaye','vtc coye-la-forêt','vtc orry-la-ville',
      'chauffeur privé gouvieux cdg','vtc gouvieux aéroport',
      'taxi gouvieux paris','vtc lamorlaye cdg','vtc saint-leu-esserent',
      'vtc précy-sur-oise','chauffeur privé lamorlaye',
    ],
    h1: 'VTC Gouvieux, Lamorlaye & Chantilly Sud',
    intro: 'Votre chauffeur VTC depuis Gouvieux, Lamorlaye, Coye-la-Forêt, Orry-la-Ville, Saint-Leu-d\'Esserent, Précy-sur-Oise et toutes les communes du secteur Chantilly Sud. Tarif fixe garanti vers Charles de Gaulle (CDG), Orly et Paris. Disponible 24h/24, 7j/7.',
    prix: 'dès {{CHA-CDG}} € vers CDG',
    duree: '30–40 min vers CDG',
    zones: [
      { nom: 'Gouvieux', cp: '60270', km: 0 },
      { nom: 'Saint-Maximin', cp: '60740', km: 3.1 },
      { nom: 'Chantilly', cp: '60500', km: 3.7 },
      { nom: 'Saint-Leu-d\'Esserent', cp: '60340', km: 4.1 },
      { nom: 'Lamorlaye', cp: '60260', km: 4.5 },
      { nom: 'Villers-sous-Saint-Leu', cp: '60340', km: 5.1 },
      { nom: 'Thiverny', cp: '60160', km: 5.3 },
      { nom: 'Apremont', cp: '60300', km: 6.0 },
      { nom: 'Coye-la-Forêt', cp: '60580', km: 6.2 },
      { nom: 'Précy-sur-Oise', cp: '60460', km: 6.2 },
      { nom: 'Avilly-Saint-Léonard', cp: '60300', km: 6.2 },
      { nom: 'Creil', cp: '60100', km: 6.9 },
      { nom: 'Montataire', cp: '60160', km: 7.2 },
      { nom: 'Boran-sur-Oise', cp: '60820', km: 7.8 },
      { nom: 'Orry-la-Ville', cp: '60560', km: 7.8 },
      { nom: 'Nogent-sur-Oise', cp: '60180', km: 8.7 },
      { nom: 'Luzarches', cp: '95270', km: 9.1 },
      { nom: 'Crouy-en-Thelle', cp: '60530', km: 9.1 },
    ],
    faq: [
      { q: 'Quel est le tarif depuis Gouvieux ou Lamorlaye vers CDG ?', a: 'Le forfait Gouvieux → CDG est de {{CHA-CDG}} € en berline, prix fixe garanti. Depuis Lamorlaye ou Coye-la-Forêt, le tarif est identique : {{CHA-CDG}} € depuis tout le secteur Chantilly Sud.' },
      { q: 'Desservez-vous Coye-la-Forêt et Orry-la-Ville ?', a: 'Oui. Toutes les communes du secteur sont couvertes : Coye-la-Forêt, Orry-la-Ville, Précy-sur-Oise, Boran-sur-Oise, Luzarches et toutes les localités dans un rayon de 10 km autour de Gouvieux.' },
      { q: 'Pouvez-vous me prendre à Lamorlaye tôt le matin ?', a: 'Oui, 24h/24, 7j/7. Les départs avant 6h sont au même tarif qu\'en journée : aucune majoration de nuit.' },
      { q: 'Quel est le prix depuis Gouvieux vers Paris ?', a: 'Le forfait Gouvieux → Paris intramuros est de {{CHA-Z1}} € en berline, prix fixe garanti — annoncé avant la course, quelle que soit la circulation. Utilisez notre estimateur pour un prix instantané.' },
      { q: 'Desservez-vous l\'Hippodrome de Chantilly depuis Gouvieux ?', a: 'Oui. Nous assurons les transferts pour l\'Hippodrome, le Château de Chantilly et les événements privés du secteur. Réservez à l\'avance pour les grands événements (Prix de Diane, etc.).' },
    ],
  },
  'vtc-saint-maximin': {
    slug: 'vtc-saint-maximin',
    title: 'VTC Saint-Maximin & Environs',
    metaTitle: 'VTC Saint-Maximin → CDG {{CHA-CDG}} €, Paris {{CHA-Z1}} € | Owise',
    metaDesc: 'Chauffeur VTC depuis Saint-Maximin (60740). Forfaits CDG {{CHA-CDG}} €, Paris {{CHA-Z1}} €, Orly {{CHA-ORY}} €, Beauvais-Tillé {{CHA-BVA}} €. Réservation en ligne en 30 secondes.',
    keywords: [
      'vtc saint-maximin','vtc saint-maximin cdg','chauffeur privé saint-maximin',
      'taxi saint-maximin aéroport','vtc saint-maximin orly','vtc 60740',
      'vtc saint-maximin creil','vtc saint-maximin gouvieux','chauffeur privé 60740',
      'taxi saint-maximin paris',
    ],
    h1: 'VTC Saint-Maximin & Environs',
    intro: 'Votre chauffeur VTC depuis Saint-Maximin et les communes voisines : Villers-Saint-Paul, Thiverny, Montataire, Creil, Gouvieux et tout le secteur entre Creil et Chantilly. Tarif fixe garanti vers Charles de Gaulle (CDG), Orly, Beauvais-Tillé et Paris. Disponible 24h/24, 7j/7.',
    prix: 'dès {{CHA-CDG}} € vers CDG',
    duree: '35–40 min vers CDG',
    zones: [
      { nom: 'Saint-Maximin', cp: '60740', km: 0 },
      { nom: 'Thiverny', cp: '60160', km: 2.0 },
      { nom: 'Villers-Saint-Paul', cp: '60870', km: 2.5 },
      { nom: 'Gouvieux', cp: '60270', km: 3.1 },
      { nom: 'Montataire', cp: '60160', km: 3.5 },
      { nom: 'Creil', cp: '60100', km: 3.6 },
      { nom: 'Saint-Leu-d\'Esserent', cp: '60340', km: 4.0 },
      { nom: 'Nogent-sur-Oise', cp: '60180', km: 4.5 },
      { nom: 'Chantilly', cp: '60500', km: 6.0 },
      { nom: 'Lamorlaye', cp: '60260', km: 8.5 },
    ],
    faq: [
      { q: 'Quel est le tarif depuis Saint-Maximin vers CDG ?', a: 'Le forfait Saint-Maximin → CDG est de {{CHA-CDG}} € en berline, prix fixe garanti — le même tarif que Gouvieux et Chantilly, ces communes étant dans la même zone tarifaire. Obtenez votre estimation exacte avec notre calculateur en ligne.' },
      { q: 'Desservez-vous les communes autour de Saint-Maximin ?', a: 'Oui. Villers-Saint-Paul, Thiverny, Montataire, Creil, Saint-Leu-d\'Esserent, Nogent-sur-Oise, Gouvieux et toutes les localités dans un rayon de 10 km sont couvertes avec le même niveau de service.' },
      { q: 'Combien de temps pour aller de Saint-Maximin à CDG ?', a: '42 km, soit 33 à 36 minutes via l\'A1. Le trajet est régulier : trois minutes d\'écart entre le départ de 5h et celui de 8h.' },
      { q: 'Quel est le prix Saint-Maximin → Orly ?', a: 'Le forfait Saint-Maximin → Orly est de {{CHA-ORY}} € en berline, prix fixe garanti. Orly étant plus au sud, le trajet est un peu plus long que vers CDG.' },
      { q: 'Puis-je réserver un VTC Saint-Maximin tôt le matin ou tard le soir ?', a: 'Oui, nous sommes disponibles 24h/24, 7j/7. Les départs avant 6h comme après 22h sont au même tarif qu\'en journée : aucune majoration de nuit.' },
    ],
  },
  'vtc-chantilly': {
    slug: 'vtc-chantilly',
    title: 'VTC Chantilly — Aéroport & Paris',
    metaTitle: 'VTC Chantilly → CDG {{CHA-CDG}} €, Paris {{CHA-Z1}} € | Owise',
    metaDesc: 'Chauffeur VTC depuis Chantilly. Forfaits CDG {{CHA-CDG}} €, Paris {{CHA-Z1}} €, Orly {{CHA-ORY}} €. Véhicule premium, 24h/24. Château de Chantilly, hippodrome, événements.',
    keywords: ['vtc chantilly','chauffeur privé chantilly','vtc chantilly cdg','taxi chantilly aéroport','vtc chantilly paris',
      'vtc auberge du jeu de paume','chauffeur hôtel chantilly','vtc intercontinental chantilly','vtc montvillargenne gouvieux',
      'vtc hippodrome chantilly','vtc prix de diane','vtc prix du jockey club','vtc journées des plantes chantilly','vtc musée du cheval chantilly'],
    h1: 'VTC Chantilly — Chauffeur Privé',
    intro: 'Chauffeur VTC depuis Chantilly et ses environs vers Charles de Gaulle (CDG), Orly, Paris et toute l\'Île-de-France. Idéal pour le Château de Chantilly, l\'hippodrome, les hôtels de luxe et les événements.',
    prix: 'dès {{CHA-CDG}} € vers CDG',
    duree: '27–33 min vers CDG',
    /* Aucun montant écrit ici : les tableaux lisent la grille CHA au rendu.
       Lignes vérifiées dans `grilles_tarifaires` le 2026-11-18 : CDG 59,
       BVA 79, Z1 119, ORY 139, CHR 525, BEL 606. Les gares parisiennes
       (GARE) n'ont pas de forfait — le texte le dit au lieu d'un chiffre. */
    zoneCode: 'CHA',
    depuis: 'Chantilly',
    tarifsDepuis: [
      { zone: 'Z1',  libelle: 'Paris intramuros' },
      { zone: 'BEL', libelle: 'Bruxelles et la Belgique' },
    ],
    aeroports: [
      { zone: 'CDG', nom: 'Roissy-Charles de Gaulle (CDG)', note: '26 km par l\'A1 : 27 minutes avant 6 h, 33 minutes vers 8 h. Le chauffeur suit votre numéro de vol à l\'arrivée.' },
      { zone: 'BVA', nom: 'Beauvais-Tillé (BVA)', note: 'L\'aéroport des vols Ryanair et Wizz Air, sans passer par Paris.' },
      { zone: 'ORY', nom: 'Orly (ORY)', note: 'Tous terminaux. Orly est au sud de Paris : le trajet traverse l\'agglomération.' },
      { zone: 'CHR', nom: 'Charleroi (Bruxelles-Sud)', note: 'Pour les vols au départ de Belgique.' },
      { nom: 'Paris-Le Bourget', note: 'Aviation d\'affaires. Pas de forfait : le prix est calculé à l\'adresse exacte et confirmé avant le départ.' },
    ],
    guide: [
      /* Lieux et événements vérifiés le 2026-11-18 (France Galop, ministère
         de la Culture, office de tourisme Chantilly-Senlis). Zones lues dans
         `zones` : Asnières-sur-Oise 95270 → CHA ; Senlis 60300 → SEN ;
         Plailly 60128 → RPF (forfait CHA↔RPF depuis le 2026-11-29) ; Ermenonville 60950 → aucune (prix au km).
         Aucune date à l'année : elles changent, la page ne vieillirait pas. */
      { titre: 'Le Domaine de Chantilly', texte: 'Le château et le musée Condé, les Grandes Écuries qui abritent le Musée du Cheval et ses spectacles équestres sous le dôme, le Potager des Princes : le Domaine attire des visiteurs de Paris et de l\'étranger toute l\'année. Deux fois par an, en mai et en octobre, les Journées des Plantes de Chantilly réunissent pépiniéristes et jardiniers dans le parc du château. Pour revenir, choisissez l\'aller-retour en réservant et indiquez l\'heure du retour.' },
      { titre: 'L\'hippodrome : le Jockey Club et le Prix de Diane', texte: 'L\'hippodrome de Chantilly accueille les deux grandes courses de la saison : le Qatar Prix du Jockey Club, fin mai ou début juin, et le Prix de Diane Longines en juin — plus de 23 000 spectateurs pour le Prix de Diane 2025, selon France Galop. Ces jours-là, réservez à l\'avance, à l\'aller comme au retour.' },
      { titre: 'Autour de Chantilly', texte: 'Les étangs de Commelles à Coye-la-Forêt et l\'abbaye de Royaumont à Asnières-sur-Oise sont dans la même zone tarifaire que Chantilly : mêmes forfaits. Senlis et sa cathédrale dépendent de la zone de Senlis, et la Mer de Sable à Ermenonville n\'a pas de forfait : pour ces deux destinations, le prix est calculé à l\'adresse et affiché avant la réservation. Le Parc Astérix, à Plailly, a un tarif fixe depuis Chantilly : il est donné sur la page Parc Astérix.' },
      /* Hôtels vérifiés le 2026-11-18 (Relais & Châteaux, site de l'hôtel,
         IHG). La Chapelle-en-Serval (60520) est dans la zone SEN, pas CHA :
         l'InterContinental n'a donc PAS les forfaits de ce tableau. Aucun
         partenariat n'est affirmé — seulement la prise en charge. */
      { titre: 'Les hôtels de Chantilly et des environs', texte: 'Le chauffeur vous attend devant votre hôtel, à l\'heure convenue : l\'Auberge du Jeu de Paume, au cœur du Domaine de Chantilly ; le Château de Montvillargenne, aujourd\'hui Jeanne & The Forest, à Gouvieux ; ou tout autre hôtel de la zone, aux tarifs ci-dessous. L\'InterContinental Chantilly Château Mont Royal se trouve à La Chapelle-en-Serval, qui dépend de la zone tarifaire de Senlis : depuis cet hôtel, le prix est calculé à l\'adresse exacte et affiché avant la réservation.' },
      { titre: 'Chantilly → Roissy-CDG : 26 km, une demi-heure', texte: 'Chantilly rejoint l\'A1 sans traverser de zone dense, et le temps de trajet varie peu : mesuré, 27 minutes avant 6 h et 33 minutes vers 8 h. Pour un vol tôt le matin, indiquez l\'heure de votre vol à la réservation ; le prix, lui, est fixé d\'avance et ne dépend pas de la circulation.' },
      { titre: 'Train ou voiture depuis Chantilly ?', texte: 'Le RER D et les TER relient la gare de Chantilly-Gouvieux à Paris-Gare du Nord. La voiture prend le relais quand le train ne convient pas : départ avant les premiers trains, bagages lourds, enfants, ou destination qui n\'est pas une gare — un aéroport, un hôtel, une adresse en banlieue. Vers les gares parisiennes, il n\'y a pas de forfait : le prix est calculé à l\'adresse exacte et affiché avant toute réservation.' },
      { titre: 'Le même tarif pour Chantilly et les communes voisines', texte: 'La zone tarifaire de Chantilly comprend aussi Gouvieux, Lamorlaye, Coye-la-Forêt, Saint-Maximin, Saint-Leu-d\'Esserent, Précy-sur-Oise et Boran-sur-Oise. Depuis chacune de ces communes, les forfaits ci-dessous s\'appliquent tels quels, avec prise en charge à votre adresse.' },
    ],
    faq: [
      { q: 'Quel est le prix d\'un VTC Chantilly → CDG ?', a: 'Le forfait Chantilly → CDG est de {{CHA-CDG}} € en berline, prix fixe garanti. Obtenez votre estimation exacte avec notre calculateur en ligne.' },
      { q: 'Proposez-vous des transferts pour le Château de Chantilly ?', a: 'Oui. Nous sommes disponibles pour les événements privés, séminaires et visites du Château et du Domaine de Chantilly. Tarif sur devis pour les groupes.' },
      { q: 'Desservez-vous l\'hippodrome de Chantilly ?', a: 'Oui, pour les jours de course et les événements. Réservez à l\'avance, surtout pour le Prix de Diane et le Prix du Jockey Club.' },
      /* « avec un tarif préférentiel » retiré le 2026-11-18 : un aller-retour
         est facturé deux fois le trajet simple (ReserverClient, « aller × 2 »).
         La page promettait une remise qui n'existe pas. */
      { q: 'Puis-je réserver un aller-retour Chantilly–Paris ?', a: 'Oui. Choisissez l\'aller-retour en réservant et indiquez l\'heure du retour : les deux trajets sont réglés en une seule fois, chacun au tarif du trajet simple.' },
    ],
  },
  'vtc-aeroport-beauvais': {
    slug: 'vtc-aeroport-beauvais',
    /* Le libellé COMPLET de la fiche, « Tillé » compris : la ville de Beauvais
       et l'aéroport partagent le code postal 60000, seul le libellé les
       distingue. Un « Beauvais » raccourci désignerait la ville. */
    lieuDestination: 'Aéroport Paris-Beauvais Tillé (BVA)',
    title: 'VTC Aéroport Beauvais-Tillé',
    /* « dès 59€ » annonçait le seul tarif Beauvais-ville → Beauvais-Tillé, un
       trajet de 5 km, sur une page qui déclare desservir Creil (69 €), Senlis
       (79 €), Chantilly (79 €) et Compiègne (139 €) : aucune de ces communes
       n'était à 59 €, et la FAQ de cette même page annonçait déjà 69 € depuis
       Creil. Le titre contredisait son propre contenu.
       Le départ est désormais nommé, et 69 € est le minimum réel de la zone
       desservie — vérifié le 2026-10-20 par la ligne de grille CRL → BVA, par
       calculerPrix() et par prixAffiche(). */
    metaTitle: 'VTC Creil → Aéroport Beauvais-Tillé {{BVA-CRL}} € berline, tarif fixe | Owise',
    metaDesc: 'Transfert VTC vers l\'aéroport de Beauvais-Tillé (BVA), hub Ryanair & Wizzair. Depuis Creil, Senlis, Chantilly et toute l\'Oise. Tarif fixe garanti, disponible 24h/24.',
    keywords: [
      'vtc beauvais aéroport','transfert beauvais tillé','chauffeur privé beauvais bva',
      'taxi aéroport beauvais','vtc creil beauvais','vtc beauvais ryanair',
      'vtc oise aéroport beauvais','chauffeur beauvais tillé','vtc beauvais tillé',
      'navette aéroport beauvais','taxi beauvais ryanair','vtc beauvais wizzair',
    ],
    h1: 'VTC Aéroport de Beauvais-Tillé (BVA)',
    intro: 'Votre transfert VTC vers l\'aéroport de Beauvais-Tillé (BVA), hub des compagnies Ryanair et Wizzair. Chauffeur professionnel, tarif fixe garanti, prise en charge à domicile. Desserte depuis toute l\'Oise Sud : Creil, Senlis, Chantilly, Gouvieux, Compiègne et les communes voisines. Disponible 24h/24.',
    /* Ce champ sert à la fois de pastille visuelle et de `description` de
       l'offre dans les données structurées, où `price` est extrait par le
       PREMIER nombre de la chaîne. Le premier nombre doit donc être le tarif
       du trajet nommé — ici 69 — et aucun autre chiffre ne doit le précéder.
       Forme concise, mais les cinq éléments y sont : départ, destination,
       prix, catégorie, nature du tarif.

       ATTENTION, caractère invisible : l'espace entre « 69 » et « € » est une
       ESPACE INSÉCABLE (U+00A0), pas une espace ordinaire. Sans elle, la
       pastille — 18 px gras dans une carte d'un tiers de largeur — coupe la
       ligne entre le nombre et le symbole sur mobile : « … 69 » puis « € … ».
       Constaté à 390 px le 2026-10-20. Une recherche « 69 € » avec une espace
       ordinaire ne trouvera donc PAS cette ligne. */
    prix: 'Creil → Beauvais-Tillé : {{BVA-CRL}} € berline, tarif fixe',
    duree: '20–35 min depuis Creil/Senlis',
    faq: [
      { q: 'Quel est le tarif depuis Creil vers l\'aéroport de Beauvais-Tillé ?', a: 'Le forfait Creil → Beauvais-Tillé est de {{BVA-CRL}} € en berline, prix fixe garanti. Depuis Chantilly, le forfait est de {{BVA-CHA}} €. Depuis Senlis ou Compiègne, obtenez votre prix exact avec notre estimateur en ligne.' },
      { q: 'Combien de temps pour aller à Beauvais-Tillé depuis Creil ?', a: 'Environ 20 à 30 minutes depuis Creil. Depuis Senlis, comptez 25 à 35 minutes. Depuis Compiègne, environ 40 à 50 minutes selon votre point de départ et les conditions de circulation.' },
      { q: 'Desservez-vous l\'aéroport de Beauvais-Tillé depuis Paris ?', a: 'Oui. Depuis Paris intramuros, le forfait vers Beauvais-Tillé est de {{BVA-Z1}} € en berline, prix fixe garanti. L\'aéroport est desservi depuis tout l\'IDF et l\'Oise.' },
      { q: 'Mon chauffeur attend-il si mon vol Ryanair est retardé ?', a: 'Oui. Nous suivons tous les vols en temps réel grâce à votre numéro de vol. En cas de retard, votre chauffeur ajuste son heure d\'arrivée automatiquement, sans frais supplémentaires.' },
      { q: 'Où se trouve l\'aéroport de Beauvais-Tillé ?', a: 'L\'aéroport Beauvais-Tillé (code IATA : BVA) est situé à 85 km au nord de Paris, à Tillé (60000), à 5 km du centre de Beauvais. Il est facilement accessible depuis toute l\'Oise en 20 à 40 minutes.' },
    ],
  },
  'vtc-beauvais': {
    slug: 'vtc-beauvais',
    title: 'VTC Beauvais — Chauffeur Privé',
    metaTitle: 'VTC Beauvais → CDG {{BEA-CDG}} €, Orly {{BEA-ORY}} € | Owise',
    metaDesc: 'Chauffeur VTC depuis Beauvais (60000). Tarif fixe garanti vers CDG et Orly ; vers Paris, Chantilly et Creil, prix calculé à l’adresse exacte. Disponible 24h/24.',
    keywords: [
      'vtc beauvais','chauffeur privé beauvais','vtc beauvais cdg','vtc beauvais paris',
      'taxi beauvais','vtc beauvais orly','chauffeur beauvais 60000','vtc oise beauvais',
      'vtc beauvais chantilly','vtc beauvais creil',
    ],
    h1: 'VTC Beauvais — Chauffeur Privé',
    intro: 'Votre chauffeur VTC depuis Beauvais (60000) et son agglomération. Tarif fixe garanti vers Charles de Gaulle (CDG) et Orly ; vers Paris et toute l\'Île-de-France, prix calculé à votre adresse exacte. Chauffeur professionnel, véhicule haut de gamme. Disponible 24h/24, 7j/7 — pour vos déplacements professionnels, familiaux ou vos correspondances aéroport.',
    prix: '{{BEA-CDG}} € vers CDG, {{BEA-ORY}} € vers Orly',
    duree: '50–65 min vers CDG selon trafic',
    faq: [
      { q: 'Quel est le tarif depuis Beauvais vers CDG ?', a: 'Le forfait Beauvais → CDG est de {{BEA-CDG}} € en berline, prix fixe garanti — annoncé avant la course, jamais de compteur ni de mauvaise surprise à l\'arrivée. Obtenez votre estimation exacte avec notre calculateur en ligne.' },
      { q: 'Desservez-vous Beauvais vers Paris ?', a: 'Oui. Beauvais → Paris intramuros n\'a pas de tarif forfaitaire : le prix est calculé à partir de votre adresse exacte, puis confirmé avant le départ, quelle que soit la circulation.' },
      { q: 'Quel est le tarif vers Orly depuis Beauvais ?', a: 'Le forfait Beauvais → Orly est de {{BEA-ORY}} € en berline, prix fixe garanti. Orly étant plus au sud, le trajet est un peu plus long que vers CDG.' },
      { q: 'Desservez-vous Beauvais vers Chantilly ou Creil ?', a: 'Oui. Beauvais → Chantilly et Beauvais → Creil n\'ont pas de tarif forfaitaire : le prix est calculé à partir de votre adresse exacte, puis confirmé avant le départ — pratique pour rejoindre une gare ou une correspondance dans l\'Oise Sud.' },
      { q: 'Peut-on réserver un VTC à Beauvais tôt le matin ou tard le soir ?', a: 'Oui, nous sommes disponibles 24h/24, 7j/7. Les départs avant 6h comme après 22h sont au même tarif qu\'en journée : aucune majoration de nuit.' },
      { q: 'Cette page concerne-t-elle aussi l\'aéroport de Beauvais-Tillé ?', a: 'Pour un vol au départ ou à l\'arrivée de Beauvais-Tillé (BVA), consultez notre page dédiée VTC Aéroport Beauvais-Tillé avec suivi de vol en temps réel.' },
    ],
  },
  'vtc-lamorlaye': {
    slug: 'vtc-lamorlaye',
    title: 'VTC Lamorlaye & Coye-la-Forêt',
    metaTitle: 'VTC Lamorlaye, Coye-la-Forêt → CDG {{CHA-CDG}} €, Paris {{CHA-Z1}} € | Owise',
    metaDesc: 'Chauffeur VTC depuis Lamorlaye, Coye-la-Forêt, Orry-la-Ville et la forêt de Chantilly. Forfaits CDG {{CHA-CDG}} €, Paris {{CHA-Z1}} €, Orly {{CHA-ORY}} €. 24h/24.',
    keywords: [
      'vtc lamorlaye','chauffeur privé lamorlaye cdg','vtc lamorlaye aéroport',
      'taxi lamorlaye paris','vtc coye-la-forêt','vtc orry-la-ville',
      'chauffeur lamorlaye','vtc lamorlaye orly','chauffeur privé lamorlaye',
      'vtc 60260 cdg','vtc lamorlaye chantilly','taxi lamorlaye cdg',
    ],
    h1: 'VTC Lamorlaye, Coye-la-Forêt & Forêt de Chantilly',
    intro: 'Votre chauffeur VTC depuis Lamorlaye, Coye-la-Forêt, Orry-la-Ville, Luzarches et toutes les communes de la forêt de Chantilly. Tarif fixe garanti vers Charles de Gaulle (CDG), Orly, Paris et Beauvais-Tillé. Service premium, prise en charge à domicile, disponible 24h/24, 7j/7.',
    prix: 'dès {{CHA-CDG}} € vers CDG',
    duree: '25–35 min vers CDG',
    zones: [
      { nom: 'Lamorlaye', cp: '60260', km: 0 },
      { nom: 'Coye-la-Forêt', cp: '60580', km: 2.5 },
      { nom: 'Avilly-Saint-Léonard', cp: '60300', km: 4.1 },
      { nom: 'Orry-la-Ville', cp: '60560', km: 3.8 },
      { nom: 'Gouvieux', cp: '60270', km: 4.5 },
      { nom: 'Chantilly', cp: '60500', km: 5.2 },
      { nom: 'Luzarches', cp: '95270', km: 5.0 },
      { nom: 'Boran-sur-Oise', cp: '60820', km: 6.5 },
      { nom: 'Asnières-sur-Oise', cp: '95270', km: 7.0 },
      { nom: 'Le Mesnil-en-Thelle', cp: '60530', km: 7.0 },
      { nom: 'Précy-sur-Oise', cp: '60460', km: 7.5 },
    ],
    faq: [
      { q: 'Quel est le tarif depuis Lamorlaye vers CDG ?', a: 'Le forfait Lamorlaye → CDG est de {{CHA-CDG}} € en berline, prix fixe garanti quelle que soit la circulation. Depuis Coye-la-Forêt, Gouvieux ou Orry-la-Ville, le tarif est identique : {{CHA-CDG}} €.' },
      { q: 'Desservez-vous Coye-la-Forêt et Orry-la-Ville ?', a: 'Oui. Toutes les communes autour de Lamorlaye sont couvertes : Coye-la-Forêt, Orry-la-Ville, Avilly-Saint-Léonard, Gouvieux, Chantilly, Luzarches, Boran-sur-Oise et leurs environs forestiers.' },
      { q: 'Combien de temps pour aller de Lamorlaye à CDG ?', a: '32 km, soit 27 à 31 minutes selon l\'heure. Quatre minutes séparent le trajet de 5h de celui de 8h : l\'accès à l\'A1 se fait par Survilliers, sans traversée urbaine.' },
      { q: 'Puis-je réserver depuis un gîte ou une résidence dans la forêt ?', a: 'Absolument. Précisez votre adresse exacte lors de la réservation. Votre chauffeur se rend directement à votre point de prise en charge, même en chemin forestier.' },
      { q: 'Proposez-vous des courses vers Luzarches et le Val-d\'Oise ?', a: 'Oui. Luzarches et les communes limitrophes du Val-d\'Oise (95) sont dans notre zone de desserte. Le tarif est calculé selon la distance exacte via notre estimateur en ligne.' },
    ],
  },
  'vtc-pontoise': {
    slug: 'vtc-pontoise',
    title: 'VTC Pontoise, Cergy & Val-d\'Oise',
    metaTitle: 'VTC Pontoise, Cergy → CDG, Orly, Paris | Chauffeur Privé | Owise',
    metaDesc: 'Chauffeur VTC depuis Pontoise, Cergy, Saint-Ouen-l\'Aumône et le Val-d\'Oise vers CDG, Orly et Paris. Prix calculé à votre adresse. 24h/24.',
    keywords: [
      'vtc pontoise','chauffeur privé pontoise cdg','vtc cergy','vtc saint-ouen-laumône',
      'vtc val-d\'oise cdg','taxi pontoise aéroport','vtc pontoise paris',
      'chauffeur privé cergy pontoise','vtc 95 cdg','vtc cergy-pontoise orly',
      'vtc osny','vtc auvers-sur-oise','taxi cergy cdg',
    ],
    h1: 'VTC Pontoise, Cergy & Val-d\'Oise',
    intro: 'Votre chauffeur VTC depuis Pontoise, Cergy, Saint-Ouen-l\'Aumône, Osny, Éragny et toutes les communes du Val-d\'Oise (95). Transferts vers Charles de Gaulle (CDG), Orly, Paris et toute l\'Île-de-France. Le prix dépend de votre adresse exacte : il est calculé avant la réservation et confirmé avant le départ. Prise en charge à domicile, 24h/24.',
    prix: 'Prix calculé selon votre adresse',
    duree: '30–50 min vers CDG',
    zones: [
      { nom: 'Pontoise', cp: '95300', km: 0 },
      { nom: 'Osny', cp: '95520', km: 2.0 },
      { nom: 'Cergy', cp: '95000', km: 3.5 },
      { nom: 'Éragny', cp: '95610', km: 4.1 },
      { nom: 'Saint-Ouen-l\'Aumône', cp: '95310', km: 5.0 },
      { nom: 'Jouy-le-Moutier', cp: '95280', km: 5.5 },
      { nom: 'Neuville-sur-Oise', cp: '95000', km: 5.8 },
      { nom: 'Vauréal', cp: '95490', km: 6.0 },
      { nom: 'Courdimanche', cp: '95800', km: 6.5 },
      { nom: 'Méry-sur-Oise', cp: '95540', km: 6.8 },
      { nom: 'Auvers-sur-Oise', cp: '95430', km: 7.5 },
    ],
    faq: [
      { q: 'Quel est le tarif depuis Pontoise vers CDG ?', a: 'Le Val-d\'Oise n\'a pas de tarif forfaitaire : le prix est calculé à partir de votre adresse exacte, puis confirmé à la réservation — il ne change plus ensuite, bouchons ou pas. Chauffeur professionnel, prise en charge à domicile, disponible 24h/24. Estimez votre course sur owise.fr.' },
      { q: 'Combien de temps pour aller de Pontoise à CDG ?', a: '40 à 48 minutes selon l\'heure, via l\'A15 puis la Francilienne. Contrairement aux communes de l\'Oise, le trajet depuis le Val-d\'Oise contourne l\'agglomération par le nord : comptez huit minutes de plus aux heures chargées.' },
      { q: 'Desservez-vous Cergy et ses quartiers ?', a: 'Oui. Nous couvrons toutes les communes de Cergy-Pontoise : Cergy, Pontoise, Osny, Éragny, Jouy-le-Moutier, Vauréal, Courdimanche, Neuville-sur-Oise et leurs alentours.' },
      { q: 'Proposez-vous un service vers Orly depuis le Val-d\'Oise ?', a: 'Oui. Depuis Pontoise ou Cergy, le trajet vers Orly dure environ 50 à 70 minutes. Le prix dépend de votre adresse exacte et s\'obtient sur owise.fr. Tous les aéroports parisiens sont desservis depuis le Val-d\'Oise.' },
      { q: 'Pouvez-vous me prendre dans ma copropriété à Cergy ?', a: 'Absolument. Votre chauffeur se gare devant votre adresse précise. Pour les grandes copropriétés, précisez le bâtiment ou le numéro d\'interphone dans les commentaires de réservation.' },
    ],
  },
  'vtc-versailles': {
    slug: 'vtc-versailles',
    title: 'VTC Versailles & Yvelines',
    metaTitle: 'VTC Versailles → CDG, Orly, Paris | Chauffeur Privé | Owise',
    metaDesc: 'Chauffeur VTC depuis Versailles, Le Chesnay et les Yvelines vers CDG, Orly et Paris. Château, séminaires, entreprises. Prix calculé à votre adresse. 24h/24.',
    keywords: [
      'vtc versailles','chauffeur privé versailles cdg','vtc versailles aéroport',
      'taxi versailles paris','vtc versailles orly','chauffeur versailles château',
      'vtc 78 cdg','vtc saint-germain-en-laye','vtc le chesnay',
      'chauffeur privé yvelines','vtc versailles entreprise','taxi versailles cdg',
    ],
    h1: 'VTC Versailles & Yvelines',
    intro: 'Votre chauffeur VTC depuis Versailles, Le Chesnay-Rocquencourt, Viroflay, Saint-Cyr-l\'École et les communes des Yvelines (78). Transferts vers Charles de Gaulle (CDG), Orly et Paris. Service premium pour les visiteurs du Château de Versailles, les séminaires d\'entreprise et les déplacements professionnels.',
    prix: 'Prix calculé selon votre adresse',
    duree: '40–70 min vers CDG',
    zones: [
      { nom: 'Versailles', cp: '78000', km: 0 },
      { nom: 'Le Chesnay-Rocquencourt', cp: '78150', km: 2.5 },
      { nom: 'Viroflay', cp: '78220', km: 5.5 },
      { nom: 'Buc', cp: '78530', km: 4.0 },
      { nom: 'Saint-Cyr-l\'École', cp: '78210', km: 4.8 },
      { nom: 'Guyancourt', cp: '78280', km: 5.3 },
      { nom: 'Vélizy-Villacoublay', cp: '78140', km: 6.0 },
      { nom: 'Élancourt', cp: '78990', km: 6.8 },
      { nom: 'Trappes', cp: '78190', km: 7.0 },
      { nom: 'Saint-Quentin-en-Yvelines', cp: '78180', km: 8.0 },
    ],
    faq: [
      { q: 'Quel est le tarif depuis Versailles vers CDG ?', a: 'Les Yvelines n\'ont pas de tarif forfaitaire : le prix est calculé à partir de votre adresse exacte, puis confirmé dès la réservation — il ne bouge plus ensuite. Pas de compteur, pas de surplus en heure de pointe. Idéal pour les visiteurs du Château ou les déplacements professionnels. Estimez sur owise.fr.' },
      { q: 'Proposez-vous des transferts pour le Château de Versailles ?', a: 'Oui. Nous organisons des transferts pour les visiteurs du Château de Versailles, les événements privés dans les jardins et les séminaires d\'entreprise dans la région. Tarif sur devis pour les groupes.' },
      { q: 'Combien de temps pour aller de Versailles à CDG ?', a: 'Environ 40 à 70 minutes selon les conditions de circulation. La route passe par l\'A86 puis l\'A3, ou par le Francilienne. Tôt le matin (avant 6h), comptez 40 à 50 minutes.' },
      { q: 'Desservez-vous les entreprises de Vélizy et Saint-Quentin-en-Yvelines ?', a: 'Oui. Nous proposons des solutions VTC pour les entreprises des technopôles de Vélizy, Saint-Quentin-en-Yvelines et les parcs d\'activités des Yvelines. Compte entreprise disponible avec facturation mensuelle.' },
      { q: 'Puis-je réserver un VTC depuis Versailles vers Paris ?', a: 'Absolument. Le trajet Versailles → Paris dure environ 30 à 45 minutes. Son prix dépend de votre adresse de départ et de votre destination précise à Paris ; il s\'obtient sur owise.fr. Aller-retour possible dès la réservation.' },
    ],
  },
  'vtc-coye-la-foret': {
    slug: 'vtc-coye-la-foret',
    title: 'VTC Coye-la-Forêt & Forêt de Chantilly',
    metaTitle: 'VTC Coye-la-Forêt → CDG {{CHA-CDG}} €, Paris {{CHA-Z1}} € | Chauffeur Privé | Owise',
    metaDesc: 'Chauffeur VTC depuis Coye-la-Forêt, Lamorlaye, Orry-la-Ville et la Forêt de Chantilly vers CDG, Orly et Paris. Tarif fixe garanti, disponible 24h/24. Réservation en ligne.',
    keywords: [
      'vtc coye-la-foret','chauffeur privé coye-la-forêt cdg','taxi coye la forêt aéroport',
      'vtc forêt de chantilly','vtc 60580 cdg','chauffeur privé coye la forêt paris',
      'vtc coye lamorlaye','taxi coye-la-forêt orly','chauffeur 60580',
    ],
    h1: 'VTC Coye-la-Forêt & Forêt de Chantilly',
    intro: 'Votre chauffeur VTC depuis Coye-la-Forêt, Lamorlaye, Orry-la-Ville, Avilly-Saint-Léonard et toute la Forêt de Chantilly. Transferts vers Charles de Gaulle (CDG), Orly, Paris et toute l\'Île-de-France. Tarif fixe garanti, prise en charge à domicile, disponible 24h/24.',
    prix: '{{CHA-CDG}} € vers CDG',
    duree: '25–30 min vers CDG',
    zones: [
      { nom: 'Coye-la-Forêt', cp: '60580', km: 0 },
      { nom: 'Lamorlaye', cp: '60260', km: 2.5 },
      { nom: 'Orry-la-Ville', cp: '60560', km: 3.5 },
      { nom: 'Avilly-Saint-Léonard', cp: '60300', km: 4.0 },
      { nom: 'Chantilly', cp: '60500', km: 5.5 },
      { nom: 'Gouvieux', cp: '60270', km: 5.8 },
      { nom: 'Asnières-sur-Oise', cp: '95270', km: 6.5 },
      { nom: 'Boran-sur-Oise', cp: '60820', km: 7.0 },
      { nom: 'Luzarches', cp: '95270', km: 7.5 },
      { nom: 'Thiers-sur-Thève', cp: '60520', km: 8.0 },
    ],
    faq: [
      { q: 'Quel est le tarif depuis Coye-la-Forêt vers CDG ?', a: 'Chez Owise, le prix est fixe et calculé à l\'avance — vous savez exactement ce que vous payez avant de monter dans le véhicule. Votre chauffeur vous prend en charge à domicile, suivi de vol inclus, disponible 24h/24. Estimez votre tarif personnalisé en 30 secondes sur owise.fr.' },
      { q: 'Combien de temps pour aller de Coye-la-Forêt à CDG ?', a: '21 km, soit 23 à 26 minutes. C\'est l\'une des communes les plus proches de CDG en distance : la traversée de la forêt de Chantilly rejoint l\'A1 directement, et le trajet varie de trois minutes seulement entre 5h et 8h.' },
      { q: 'Desservez-vous Lamorlaye et Orry-la-Ville depuis Coye-la-Forêt ?', a: 'Oui. Nous couvrons toutes les communes autour de Coye-la-Forêt : Lamorlaye, Orry-la-Ville, Avilly-Saint-Léonard, Chantilly, Gouvieux, Boran-sur-Oise, Luzarches et leurs environs.' },
      { q: 'Proposez-vous des courses vers Paris depuis la Forêt de Chantilly ?', a: 'Absolument. Le forfait Coye-la-Forêt → Paris intramuros est de {{CHA-Z1}} € en berline, prix fixe garanti. Comptez environ 55 à 70 minutes de trajet (porte Maillot, gare du Nord). Idéal pour les déplacements professionnels depuis la région de Chantilly.' },
      { q: 'Puis-je réserver un VTC depuis Coye-la-Forêt vers Orly ?', a: 'Oui. Le forfait Coye-la-Forêt → Orly est de {{CHA-ORY}} € en berline, prix fixe garanti. Tous les aéroports parisiens sont desservis : CDG, Orly et Beauvais-Tillé.' },
    ],
  },
  'vtc-orry-la-ville': {
    slug: 'vtc-orry-la-ville',
    title: 'VTC Orry-la-Ville & Région de Chantilly',
    metaTitle: 'VTC Orry-la-Ville → CDG dès {{SEN-CDG}} € | Chauffeur Privé | Owise',
    metaDesc: 'VTC depuis Orry-la-Ville, La Chapelle-en-Serval, Coye-la-Forêt. Tarif fixe garanti vers CDG et Orly ; vers Paris, prix calculé à votre adresse. 24h/24.',
    keywords: [
      'vtc orry-la-ville','chauffeur privé orry la ville cdg','taxi orry-la-ville aéroport',
      'vtc 60560 cdg','chauffeur privé chantilly orry','vtc orry la ville paris',
      'taxi orry-la-ville orly','vtc orry la chapelle serval','chauffeur 60560',
    ],
    h1: 'VTC Orry-la-Ville & Environs',
    intro: 'Votre chauffeur VTC depuis Orry-la-Ville, La Chapelle-en-Serval, Mortefontaine, Coye-la-Forêt et les communes situées entre Chantilly et l\'aéroport Charles de Gaulle (CDG). Tarif fixe garanti vers CDG et Orly ; vers Paris, prix calculé à votre adresse exacte. Disponible 24h/24.',
    prix: 'dès {{SEN-CDG}} € vers CDG',
    duree: '20–25 min vers CDG',
    zones: [
      { nom: 'Orry-la-Ville', cp: '60560', km: 0 },
      { nom: 'La Chapelle-en-Serval', cp: '60520', km: 3.5 },
      { nom: 'Coye-la-Forêt', cp: '60580', km: 3.5 },
      { nom: 'Mortefontaine', cp: '60128', km: 3.8 },
      { nom: 'Lamorlaye', cp: '60260', km: 4.0 },
      { nom: 'Avilly-Saint-Léonard', cp: '60300', km: 4.5 },
      { nom: 'Survilliers', cp: '95470', km: 6.5 },
      { nom: 'Luzarches', cp: '95270', km: 7.5 },
      { nom: 'Chantilly', cp: '60500', km: 7.5 },
      { nom: 'Senlis', cp: '60300', km: 10.0 },
    ],
    faq: [
      { q: 'Quel est le tarif depuis Orry-la-Ville vers CDG ?', a: 'Orry-la-Ville est à 18 km de CDG, soit moins de vingt minutes avant 6h — l\'une des deux communes de l\'Oise les plus proches de l\'aéroport. Owise propose un tarif fixe calculé à l\'avance, sans compteur : le prix affiché est celui que vous payez, point. Estimez votre course en 30 secondes sur owise.fr.' },
      { q: 'Combien de temps pour aller d\'Orry-la-Ville à CDG ?', a: '18 km, soit 18 à 21 minutes via l\'A1 — moins de vingt minutes avant 6h. Seule La Chapelle-en-Serval, un kilomètre plus près, fait mieux dans l\'Oise.' },
      { q: 'Desservez-vous La Chapelle-en-Serval depuis Orry-la-Ville ?', a: 'Oui. Nous couvrons toutes les communes autour d\'Orry-la-Ville : La Chapelle-en-Serval, Mortefontaine, Coye-la-Forêt, Lamorlaye, Avilly-Saint-Léonard, Survilliers, Luzarches et Chantilly.' },
      { q: 'Proposez-vous des transferts vers Paris depuis Orry-la-Ville ?', a: 'Absolument. Orry-la-Ville → Paris intramuros n\'a pas de tarif forfaitaire : le prix est calculé à partir de votre adresse exacte, puis confirmé avant le départ. Comptez environ 50 à 65 minutes de trajet, prise en charge à votre adresse, 24h/24.' },
      { q: 'Couvrez-vous Mortefontaine et Avilly-Saint-Léonard ?', a: 'Oui. Mortefontaine, Avilly-Saint-Léonard, Thiers-sur-Thève, Pontarmé et toutes les communes entre Senlis et Roissy sont desservies avec le même niveau de service premium.' },
    ],
  },
  'vtc-la-chapelle-en-serval': {
    slug: 'vtc-la-chapelle-en-serval',
    title: 'VTC La Chapelle-en-Serval & Mortefontaine',
    metaTitle: 'VTC La Chapelle-en-Serval → CDG dès {{SEN-CDG}} € | Chauffeur Privé | Owise',
    metaDesc: 'VTC depuis La Chapelle-en-Serval, Mortefontaine, Plailly. Tarif fixe garanti vers CDG et Orly ; vers Paris, prix calculé à votre adresse. Proche A1, 24h/24.',
    keywords: [
      'vtc la chapelle en serval','chauffeur privé chapelle-en-serval cdg','taxi chapelle serval aéroport',
      'vtc mortefontaine cdg','vtc 60520 cdg','chauffeur privé plailly cdg',
      'vtc chapelle serval paris','taxi la chapelle en serval','chauffeur 60520 orly',
    ],
    h1: 'VTC La Chapelle-en-Serval & Mortefontaine',
    intro: 'Votre chauffeur VTC depuis La Chapelle-en-Serval, Mortefontaine, Plailly, Orry-la-Ville et les communes proches de l\'A1 entre Chantilly et Charles de Gaulle (CDG). Accès direct à l\'autoroute A1 — l\'un des trajets les plus rapides vers Roissy depuis l\'Oise. Tarif fixe garanti, disponible 24h/24.',
    prix: 'dès {{SEN-CDG}} € vers CDG',
    duree: '20–25 min vers CDG',
    zones: [
      { nom: 'La Chapelle-en-Serval', cp: '60520', km: 0 },
      { nom: 'Mortefontaine', cp: '60128', km: 3.0 },
      { nom: 'Orry-la-Ville', cp: '60560', km: 4.0 },
      { nom: 'Survilliers', cp: '95470', km: 4.5 },
      { nom: 'Plailly', cp: '60128', km: 5.5 },
      { nom: 'Thiers-sur-Thève', cp: '60520', km: 6.0 },
      { nom: 'Pontarmé', cp: '60520', km: 6.5 },
      { nom: 'Ermenonville', cp: '60950', km: 8.0 },
      { nom: 'Chaumontel', cp: '95270', km: 8.0 },
      { nom: 'Senlis', cp: '60300', km: 10.5 },
    ],
    faq: [
      { q: 'Quel est le tarif depuis La Chapelle-en-Serval vers CDG ?', a: 'La Chapelle-en-Serval est à 18 minutes de CDG via l\'A1 — le trajet le plus court de toute l\'Oise. Owise garantit un tarif fixe calculé à l\'avance selon votre adresse : le chauffeur vient vous chercher chez vous, le prix ne change pas en cas de bouchon. Estimez votre course sur owise.fr.' },
      { q: 'La Chapelle-en-Serval est-elle proche de CDG ?', a: 'Oui, c\'est la plus proche de toutes celles que nous desservons dans l\'Oise. Via l\'A1 (accès Survilliers ou Louvres), La Chapelle-en-Serval est à 17 km et 18 à 19 minutes de l\'aéroport — bien moins que depuis Paris.' },
      { q: 'Combien de temps pour aller de La Chapelle-en-Serval à CDG ?', a: '17 km, soit 18 à 19 minutes — la distance la plus courte de toutes nos communes de l\'Oise. Le trajet ne varie pratiquement pas selon l\'heure : l\'accès à l\'A1 est direct, sans traverser aucune zone urbaine dense.' },
      { q: 'Desservez-vous Mortefontaine et Plailly ?', a: 'Oui. Nous couvrons La Chapelle-en-Serval et ses environs : Mortefontaine, Plailly, Orry-la-Ville, Thiers-sur-Thève, Pontarmé, Ermenonville et Survilliers. Même tarif depuis chacune de ces communes.' },
      { q: 'Proposez-vous des courses vers Paris depuis La Chapelle-en-Serval ?', a: 'Absolument. La Chapelle-en-Serval → Paris intramuros n\'a pas de tarif forfaitaire : le prix est calculé à partir de votre adresse exacte, puis confirmé avant le départ. Comptez environ 40 à 55 minutes de trajet (porte de la Chapelle, gare du Nord).' },
    ],
  },
  'vtc-boran-sur-oise': {
    slug: 'vtc-boran-sur-oise',
    title: 'VTC Boran-sur-Oise & Vallée de l\'Oise',
    metaTitle: 'VTC Boran-sur-Oise → CDG {{CHA-CDG}} €, Paris {{CHA-Z1}} € | Chauffeur Privé | Owise',
    metaDesc: 'Chauffeur VTC depuis Boran-sur-Oise, Précy-sur-Oise, Le Mesnil-en-Thelle vers CDG, Orly et Paris. Tarif fixe garanti, disponible 24h/24. Réservation en ligne.',
    keywords: [
      'vtc boran-sur-oise','chauffeur privé boran sur oise cdg','taxi boran oise aéroport',
      'vtc 60820 cdg','vtc vallée de l\'oise','vtc precy-sur-oise cdg',
      'chauffeur privé boran oise paris','taxi boran sur oise orly','vtc gouvieux boran',
    ],
    h1: 'VTC Boran-sur-Oise & Vallée de l\'Oise',
    intro: 'Votre chauffeur VTC depuis Boran-sur-Oise, Précy-sur-Oise, Le Mesnil-en-Thelle, Chambly et toutes les communes de la Vallée de l\'Oise entre Creil et Pontoise. Transferts vers Charles de Gaulle (CDG), Orly et Paris. Tarif fixe garanti, disponible 24h/24.',
    prix: '{{CHA-CDG}} € vers CDG',
    duree: '30–40 min vers CDG',
    zones: [
      { nom: 'Boran-sur-Oise', cp: '60820', km: 0 },
      { nom: 'Précy-sur-Oise', cp: '60460', km: 3.5 },
      { nom: 'Le Mesnil-en-Thelle', cp: '60530', km: 4.5 },
      { nom: 'Crouy-en-Thelle', cp: '60530', km: 5.0 },
      { nom: 'Coye-la-Forêt', cp: '60580', km: 7.0 },
      { nom: 'Gouvieux', cp: '60270', km: 7.5 },
      { nom: 'Saint-Leu-d\'Esserent', cp: '60340', km: 8.0 },
      { nom: 'Chambly', cp: '60230', km: 7.0 },
      { nom: 'Chantilly', cp: '60500', km: 9.0 },
      { nom: 'Lamorlaye', cp: '60260', km: 9.5 },
      // Secteur Chantilly, jamais annonce jusqu'ici (2026-09-21) — meme tarif fixe.
      { nom: 'Morangles', cp: '60530', km: 3.9 },
      { nom: 'Ercuis', cp: '60530', km: 7.7 },
    ],
    faq: [
      { q: 'Quel est le tarif depuis Boran-sur-Oise vers CDG ?', a: 'Owise garantit un tarif fixe confirmé avant le départ — pas de compteur, pas de surplus pour les bouchons. Votre chauffeur vient vous chercher à Boran-sur-Oise, suivi de vol en temps réel inclus si vous rentrez d\'un voyage. Obtenez votre prix exact en 30 secondes sur owise.fr.' },
      { q: 'Combien de temps pour aller de Boran-sur-Oise à CDG ?', a: '37 km, soit 30 à 35 minutes selon l\'heure. L\'accès à l\'A1 se fait par Gouvieux ou Survilliers ; cinq minutes séparent le départ de 5h de celui de 8h.' },
      { q: 'Desservez-vous Précy-sur-Oise et Le Mesnil-en-Thelle ?', a: 'Oui. Nous couvrons toutes les communes autour de Boran-sur-Oise : Précy-sur-Oise, Le Mesnil-en-Thelle, Crouy-en-Thelle, Coye-la-Forêt, Gouvieux, Saint-Leu-d\'Esserent et Chambly.' },
      { q: 'Proposez-vous des transferts vers Paris depuis Boran-sur-Oise ?', a: 'Absolument. Le forfait Boran-sur-Oise → Paris intramuros est de {{CHA-Z1}} € en berline, prix fixe garanti. Comptez environ 60 à 75 minutes de trajet, prise en charge directement à votre adresse, disponible 24h/24.' },
      { q: 'Couvrez-vous les communes de la Vallée de l\'Oise entre Creil et Pontoise ?', a: 'Oui. Nous desservons toute la Vallée de l\'Oise : Boran-sur-Oise, Précy-sur-Oise, Le Mesnil-en-Thelle, Chambly et les communes des deux rives de l\'Oise jusqu\'à Pontoise et Creil.' },
    ],
  },
  'vtc-precy-sur-oise': {
    slug: 'vtc-precy-sur-oise',
    title: 'VTC Précy-sur-Oise & Oise Nord',
    metaTitle: 'VTC Précy-sur-Oise → CDG {{CHA-CDG}} €, Paris {{CHA-Z1}} € | Chauffeur Privé | Owise',
    metaDesc: 'Chauffeur VTC depuis Précy-sur-Oise, Boran-sur-Oise, Crouy-en-Thelle vers CDG, Orly et Paris. Tarif fixe garanti, disponible 24h/24. Réservation en ligne.',
    keywords: [
      'vtc precy-sur-oise','chauffeur privé précy sur oise cdg','taxi précy oise aéroport',
      'vtc 60460 cdg','chauffeur privé oise nord cdg','vtc precy oise paris',
      'taxi précy-sur-oise orly','vtc boran precy oise','chauffeur 60460',
    ],
    h1: 'VTC Précy-sur-Oise & Oise Nord',
    intro: 'Votre chauffeur VTC depuis Précy-sur-Oise, Boran-sur-Oise, Villeneuve-sur-Verberie, Le Mesnil-en-Thelle et les communes de l\'Oise Nord entre Creil et la Vallée de l\'Oise. Transferts vers Charles de Gaulle (CDG), Orly, Paris et toute l\'Île-de-France. Tarif fixe garanti, disponible 24h/24.',
    prix: '{{CHA-CDG}} € vers CDG',
    duree: '35–50 min vers CDG',
    zones: [
      { nom: 'Précy-sur-Oise', cp: '60460', km: 0 },
      { nom: 'Boran-sur-Oise', cp: '60820', km: 3.5 },
      { nom: 'Villeneuve-sur-Verberie', cp: '60410', km: 4.5 },
      { nom: 'Bury', cp: '60250', km: 5.0 },
      { nom: 'Le Mesnil-en-Thelle', cp: '60530', km: 5.5 },
      { nom: 'Crouy-en-Thelle', cp: '60530', km: 6.5 },
      { nom: 'Gouvieux', cp: '60270', km: 7.5 },
      { nom: 'Saint-Leu-d\'Esserent', cp: '60340', km: 7.8 },
      { nom: 'Creil', cp: '60100', km: 8.5 },
      { nom: 'Chantilly', cp: '60500', km: 12.0 },
      // Secteur Chantilly, jamais annonce jusqu'ici (2026-09-21) — meme tarif fixe.
      { nom: 'Blaincourt-lès-Précy', cp: '60460', km: 3.0 },
    ],
    faq: [
      { q: 'Quel est le tarif depuis Précy-sur-Oise vers CDG ?', a: 'Owise calcule un tarif fixe à l\'avance selon votre adresse exacte : le prix est bloqué dès la réservation, même si vous annulez et reréservez. Prise en charge à domicile, chauffeur professionnel, disponible dès 4h du matin pour les vols matinaux. Estimez votre course sur owise.fr.' },
      { q: 'Combien de temps pour aller de Précy-sur-Oise à CDG ?', a: '42 km, soit 37 à 42 minutes selon l\'heure. Le trajet rejoint l\'A1 par Gouvieux ou Survilliers ; comptez cinq minutes de plus aux heures chargées du matin.' },
      { q: 'Desservez-vous Boran-sur-Oise et Le Mesnil-en-Thelle depuis Précy ?', a: 'Oui. Nous couvrons toutes les communes autour de Précy-sur-Oise : Boran-sur-Oise, Villeneuve-sur-Verberie, Bury, Le Mesnil-en-Thelle, Crouy-en-Thelle, Gouvieux et Saint-Leu-d\'Esserent.' },
      { q: 'Proposez-vous des courses vers Creil depuis Précy-sur-Oise ?', a: 'Oui. Nous effectuons tous types de transferts locaux : Précy-sur-Oise → gare de Creil, Creil → CDG et toutes destinations depuis Précy. Le tarif local est calculé au kilomètre depuis votre adresse.' },
      { q: 'Proposez-vous un service vers Orly depuis Précy-sur-Oise ?', a: 'Oui. Le forfait Précy-sur-Oise → Orly est de {{CHA-ORY}} € en berline, prix fixe garanti. Le trajet prend environ 70 à 90 minutes. Tous les aéroports parisiens sont desservis depuis l\'Oise Nord.' },
    ],
  },
  'vtc-luzarches': {
    slug: 'vtc-luzarches',
    title: 'VTC Luzarches & Pays de France',
    metaTitle: 'VTC Luzarches → CDG {{CHA-CDG}} €, Paris {{CHA-Z1}} € | Chauffeur Privé | Owise',
    metaDesc: 'Chauffeur VTC depuis Luzarches, Asnières-sur-Oise, Chaumontel et le Pays de France vers CDG, Orly et Paris. Tarif fixe garanti, disponible 24h/24. Réservation en ligne.',
    keywords: [
      'vtc luzarches','chauffeur privé luzarches cdg','taxi luzarches aéroport',
      'vtc 95270 cdg','vtc pays de france','chauffeur privé luzarches paris',
      'vtc asnieres-sur-oise','taxi luzarches orly','vtc val-d\'oise chantilly cdg',
    ],
    h1: 'VTC Luzarches & Pays de France',
    intro: 'Votre chauffeur VTC depuis Luzarches, Asnières-sur-Oise, Chaumontel, Bellefontaine et les communes du Pays de France (Val-d\'Oise 95). Idéalement situé entre Chantilly et l\'aéroport Charles de Gaulle (CDG). Transferts vers CDG, Orly et Paris. Tarif fixe garanti, disponible 24h/24.',
    prix: '{{CHA-CDG}} € vers CDG',
    duree: '20–30 min vers CDG',
    zones: [
      { nom: 'Luzarches', cp: '95270', km: 0 },
      // Nom officiel de la commune : « Le Plessis-Luzarches ». Il manquait
      // l'article, si bien que llms.txt annoncait une commune qui n'existe pas
      // sous ce nom dans les annuaires (2026-09-21).
      { nom: 'Le Plessis-Luzarches', cp: '95270', km: 2.0 },
      { nom: 'Asnières-sur-Oise', cp: '95270', km: 2.5 },
      { nom: 'Bellefontaine', cp: '95270', km: 3.5 },
      { nom: 'Chaumontel', cp: '95270', km: 4.5 },
      { nom: 'Lamorlaye', cp: '60260', km: 5.0 },
      { nom: 'Coye-la-Forêt', cp: '60580', km: 5.5 },
      { nom: 'Orry-la-Ville', cp: '60560', km: 7.0 },
      { nom: 'La Chapelle-en-Serval', cp: '60520', km: 8.5 },
      { nom: 'Chantilly', cp: '60500', km: 9.0 },
      // Secteur Chantilly, jamais annonce jusqu'ici (2026-09-21) — meme tarif fixe.
      { nom: 'Lassy', cp: '95270', km: 2.5 },
      { nom: 'Seugy', cp: '95270', km: 3.7 },
      { nom: 'Épinay-Champlâtreux', cp: '95270', km: 4.0 },
      { nom: 'Viarmes', cp: '95270', km: 4.6 },
      { nom: 'Belloy-en-France', cp: '95270', km: 6.2 },
      { nom: 'Saint-Martin-du-Tertre', cp: '95270', km: 8.2 },
      { nom: 'Noisy-sur-Oise', cp: '95270', km: 8.8 },
    ],
    faq: [
      { q: 'Quel est le tarif depuis Luzarches vers CDG ?', a: 'Luzarches est parfaitement placée entre Chantilly et l\'aéroport CDG. Owise propose un tarif fixe calculé selon votre adresse, confirmé avant le départ — le même prix qu\'il pleuve, qu\'il y ait des bouchons ou un retard. Chauffeur professionnel, prise en charge à domicile. Estimez sur owise.fr.' },
      { q: 'Combien de temps pour aller de Luzarches à CDG ?', a: '27 km, soit 21 à 24 minutes via l\'A1 — l\'accès se fait par Survilliers ou Louvres. Trois minutes d\'écart entre le départ de 5h et celui de 8h.' },
      { q: 'Desservez-vous Asnières-sur-Oise et Chaumontel ?', a: 'Oui. Nous couvrons toutes les communes du Pays de France : Luzarches, Asnières-sur-Oise, Chaumontel, Bellefontaine, Plessis-Luzarches, ainsi que Lamorlaye et Coye-la-Forêt dans l\'Oise.' },
      { q: 'Proposez-vous des transferts vers Paris depuis Luzarches ?', a: 'Absolument. Le forfait Luzarches → Paris intramuros est de {{CHA-Z1}} € en berline, prix fixe garanti. Comptez environ 50 à 65 minutes de trajet (gare du Nord, Châtelet, La Défense), prise en charge directement à votre adresse, 24h/24.' },
      { q: 'Couvrez-vous les communes du Pays de France entre Chantilly et CDG ?', a: 'Oui. Nous desservons tout le Pays de France (Val-d\'Oise 95) : Luzarches, Asnières-sur-Oise, Chaumontel, Bellefontaine, Maffliers, et les communes limitrophes de l\'Oise comme Lamorlaye, Coye-la-Forêt et Orry-la-Ville.' },
    ],
  },
  // Secteur cree le 2026-09-21 (zone RPF « Roissy Pays de France »). 21 communes,
  // 83 806 habitants, toutes plus proches de CDG que Chantilly. Distances et
  // durees ci-dessous mesurees par la route via Google, pas estimees.
  'vtc-goussainville': {
    slug: 'vtc-goussainville',
    title: 'VTC Goussainville & Roissy Pays de France',
    metaTitle: 'VTC Goussainville, Louvres, Fosses → CDG {{RPF-CDG}} € fixe | Owise',
    metaDesc: 'Chauffeur VTC depuis Goussainville, Louvres, Fosses, Marly-la-Ville et le Roissy Pays de France. CDG à {{RPF-CDG}} € en tarif fixe, 12 à 18 minutes. Disponible 24h/24.',
    keywords: [
      'vtc goussainville','vtc goussainville cdg','taxi goussainville aéroport',
      'vtc louvres cdg','vtc fosses 95','vtc survilliers cdg','vtc marly-la-ville',
      'vtc saint-witz','vtc vémars','chauffeur privé roissy pays de france',
      'vtc 95190 cdg','vtc puiseux-en-france','vtc plailly cdg',
    ],
    h1: 'VTC Goussainville & Roissy Pays de France',
    intro: 'Votre chauffeur VTC depuis Goussainville, Louvres, Fosses, Survilliers, Marly-la-Ville, Saint-Witz, Vémars et toutes les communes du Roissy Pays de France. Vous êtes à un quart d\'heure de l\'aéroport Charles de Gaulle : le transfert est à {{RPF-CDG}} € en tarif fixe garanti, annoncé avant la réservation. Disponible 24h/24, y compris pour les vols avant 6h.',
    prix: '{{RPF-CDG}} € fixe vers CDG',
    duree: '12–18 min vers CDG',
    zones: [
      { nom: 'Goussainville', cp: '95190', km: 0 },
      { nom: 'Fontenay-en-Parisis', cp: '95190', km: 2.9 },
      { nom: 'Bouqueval', cp: '95720', km: 3.0 },
      { nom: 'Louvres', cp: '95380', km: 3.1 },
      { nom: 'Le Plessis-Gassot', cp: '95720', km: 3.9 },
      { nom: 'Châtenay-en-France', cp: '95190', km: 4.3 },
      { nom: 'Puiseux-en-France', cp: '95380', km: 5.1 },
      { nom: 'Épiais-lès-Louvres', cp: '95380', km: 5.8 },
      { nom: 'Villeron', cp: '95380', km: 6.0 },
      { nom: 'Mareil-en-France', cp: '95850', km: 6.1 },
      { nom: 'Chennevières-lès-Louvres', cp: '95380', km: 6.1 },
      { nom: 'Le Mesnil-Aubry', cp: '95720', km: 6.2 },
      { nom: 'Jagny-sous-Bois', cp: '95850', km: 6.4 },
      { nom: 'Marly-la-Ville', cp: '95670', km: 6.6 },
      { nom: 'Villiers-le-Sec', cp: '95720', km: 8.1 },
      { nom: 'Vémars', cp: '95470', km: 8.3 },
      { nom: 'Fosses', cp: '95470', km: 8.6 },
      { nom: 'Saint-Witz', cp: '95470', km: 8.9 },
      { nom: 'Survilliers', cp: '95470', km: 10.6 },
      { nom: 'Plailly', cp: '60128', km: 12.1 },
      { nom: 'Mortefontaine', cp: '60128', km: 14.3 },
    ],
    faq: [
      { q: 'Combien coûte un VTC de Goussainville vers l\'aéroport CDG ?', a: '{{RPF-CDG}} € en berline, tarif fixe garanti. Le montant est annoncé avant la réservation et ne bouge plus : ni compteur, ni supplément pour les bouchons, ni majoration de nuit ou de week-end. Le même prix s\'applique depuis Louvres, Fosses, Survilliers, Marly-la-Ville, Saint-Witz, Vémars et toutes les communes listées ci-dessus.' },
      { q: 'Combien de temps pour rejoindre CDG depuis Goussainville ?', a: 'Environ 13 minutes pour 17 km. Depuis Louvres comptez 12 minutes, depuis Fosses 16 minutes, depuis Marly-la-Ville 18 minutes. C\'est l\'un des secteurs les plus proches de l\'aéroport que nous desservons — plus proche que Chantilly.' },
      { q: 'Desservez-vous Orly et Paris depuis le Pays de France ?', a: 'Oui. Orly est à 45 à 50 minutes pour un forfait de {{RPF-ORY}} €, Paris centre à environ 50 minutes pour {{RPF-Z1}} €. Ces deux prix sont également fixes et garantis avant la réservation.' },
      { q: 'Et pour l\'aéroport de Beauvais-Tillé ?', a: 'Beauvais-Tillé est à l\'opposé, entre 61 et 81 km selon votre commune. Ce trajet n\'a pas de tarif forfaitaire : le prix est calculé à partir de votre adresse exacte, puis confirmé avant le départ. Obtenez-le en 30 secondes avec notre estimateur.' },
      { q: 'Prenez-vous les vols très tôt le matin ?', a: 'Oui, 24h/24. Un départ à 4h du matin pour un vol de 6h ne pose aucun problème et coûte le même prix qu\'en journée — aucune majoration de nuit n\'est appliquée. Le chauffeur vient vous chercher à votre adresse.' },
      { q: 'Couvrez-vous Plailly et Mortefontaine, dans l\'Oise ?', a: 'Oui. Bien qu\'elles soient dans l\'Oise (60), Plailly et Mortefontaine appartiennent au même secteur tarifaire : CDG à {{RPF-CDG}} €. Plailly est notamment la commune du Parc Astérix.' },
    ],
  },
  'vtc-clermont': {
    slug: 'vtc-clermont',
    title: 'VTC Clermont-de-l\'Oise & Clermontois',
    metaTitle: 'VTC Clermont → CDG, Paris | Chauffeur Privé | Owise',
    metaDesc: 'Chauffeur VTC depuis Clermont-de-l\'Oise, Agnetz, Breuil-le-Vert et le Clermontois vers CDG, Orly et Paris. Prix calculé à votre adresse. 24h/24.',
    keywords: [
      'vtc clermont oise','chauffeur privé clermont 60','vtc clermont cdg',
      'taxi clermont-de-l\'oise aéroport','vtc 60600 cdg','vtc clermontois',
      'chauffeur privé agnetz breuil','vtc clermont paris','vtc oise nord cdg',
    ],
    h1: 'VTC Clermont-de-l\'Oise & Clermontois',
    intro: 'Votre chauffeur VTC depuis Clermont-de-l\'Oise et les communes du Clermontois (Oise 60) : Agnetz, Lamécourt, Breuil-le-Vert, Breuil-le-Sec, Étouy et les villages voisins. Transferts vers Charles de Gaulle (CDG), Orly et Paris. Le prix dépend de votre adresse exacte, et il est confirmé avant le départ. 24h/24.',
    prix: 'Prix calculé selon votre adresse',
    duree: '45–60 min vers CDG',
    zones: [
      { nom: 'Clermont', cp: '60600', km: 0 },
      { nom: 'Agnetz', cp: '60600', km: 2.5 },
      { nom: 'Lamécourt', cp: '60600', km: 3.0 },
      { nom: 'Breuil-le-Vert', cp: '60840', km: 4.5 },
      { nom: 'Breuil-le-Sec', cp: '60840', km: 5.0 },
      { nom: 'Étouy', cp: '60600', km: 6.0 },
      { nom: 'Liancourt', cp: '60140', km: 9.0 },
      { nom: 'Rantigny', cp: '60290', km: 12.0 },
      { nom: 'Cauffry', cp: '60290', km: 13.0 },
      { nom: 'Creil', cp: '60100', km: 16.0 },
    ],
    faq: [
      { q: 'Quel est le tarif depuis Clermont vers CDG ?', a: 'Le Clermontois n\'a pas de tarif forfaitaire : le prix est calculé à partir de votre adresse exacte, puis bloqué dès la réservation — que vous partiez à 4h du matin ou en plein rush. Votre chauffeur vient chez vous, sans stress de stationnement ni de navette. Estimez votre course sur owise.fr.' },
      { q: 'Combien de temps pour aller de Clermont à CDG ?', a: '56 km, soit 45 à 51 minutes via l\'A16 puis l\'A1 — l\'accès à l\'autoroute se fait par Breuil-le-Vert ou Laigneville. Six minutes séparent le départ de 5h de celui de 8h.' },
      { q: 'Desservez-vous Agnetz, Breuil-le-Vert et Breuil-le-Sec ?', a: 'Oui. Nous couvrons toutes les communes du Clermontois : Agnetz, Breuil-le-Vert, Breuil-le-Sec, Étouy, Lamécourt, Rantigny et Cauffry. Prise en charge directement à votre adresse, disponible 24h/24.' },
      { q: 'Proposez-vous des courses vers Creil depuis Clermont ?', a: 'Oui. Nous effectuons tous les transferts locaux : Clermont → gare de Creil, Clermont → Liancourt, Creil → CDG. Le tarif local est calculé au kilomètre depuis votre adresse.' },
      { q: 'Proposez-vous un service vers Orly depuis Clermont ?', a: 'Oui. Le trajet Clermont → Orly prend environ 85 à 100 minutes. Son prix dépend de votre adresse exacte et s\'obtient sur owise.fr. Tous les aéroports parisiens (CDG, Orly, Beauvais) sont desservis depuis l\'Oise Nord.' },
    ],
  },
  'vtc-liancourt': {
    slug: 'vtc-liancourt',
    title: 'VTC Liancourt, Rantigny & Cauffry',
    metaTitle: 'VTC Liancourt → CDG {{CRL-CDG}} €, Paris {{CRL-Z1}} € | Chauffeur Privé | Owise',
    metaDesc: 'Chauffeur VTC depuis Liancourt, Rantigny, Cauffry et Laigneville vers CDG, Orly et Paris. Tarif fixe garanti, disponible 24h/24. Réservation en ligne.',
    keywords: [
      'vtc liancourt','chauffeur privé liancourt 60','vtc rantigny cdg',
      'taxi cauffry aéroport','vtc 60140 cdg','vtc liancourt orly',
      'chauffeur privé laigneville creil','vtc monchy-saint-éloi',
      'vtc cauffry rantigny cdg',
    ],
    h1: 'VTC Liancourt, Rantigny & Cauffry',
    intro: 'Votre chauffeur VTC depuis Liancourt et les communes voisines : Rantigny, Cauffry, Laigneville, Monchy-Saint-Éloi, Cires-lès-Mello et Mello. Entre Creil et Clermont, transferts vers Charles de Gaulle (CDG), Orly et Paris. Tarif fixe garanti, disponible 24h/24.',
    prix: '{{CRL-CDG}} € vers CDG',
    duree: '40–50 min vers CDG',
    zones: [
      { nom: 'Liancourt', cp: '60140', km: 0 },
      { nom: 'Rantigny', cp: '60290', km: 2.0 },
      { nom: 'Cauffry', cp: '60290', km: 3.0 },
      { nom: 'Laigneville', cp: '60290', km: 4.0 },
      { nom: 'Monchy-Saint-Éloi', cp: '60290', km: 5.0 },
      { nom: 'Cires-lès-Mello', cp: '60660', km: 6.0 },
      { nom: 'Mello', cp: '60660', km: 7.0 },
      { nom: 'Saint-Maximin', cp: '60740', km: 10.0 },
      { nom: 'Creil', cp: '60100', km: 10.0 },
      { nom: 'Clermont', cp: '60600', km: 10.0 },
      // Secteur Creil, jamais annonce jusqu'ici (2026-09-21) — meme tarif fixe.
      { nom: 'Mogneville', cp: '60140', km: 1.9 },
      { nom: 'Verderonne', cp: '60140', km: 2.1 },
      { nom: 'Bailleval', cp: '60140', km: 2.1 },
      { nom: 'Rosoy', cp: '60140', km: 3.3 },
      { nom: 'Labruyère', cp: '60140', km: 3.9 },
      { nom: 'Cambronne-lès-Clermont', cp: '60290', km: 4.6 },
      { nom: 'Neuilly-sous-Clermont', cp: '60290', km: 5.1 },
    ],
    faq: [
      { q: 'Quel est le tarif depuis Liancourt vers CDG ?', a: 'Owise couvre Liancourt, Rantigny, Cauffry et toutes les communes voisines avec un tarif fixe calculé à l\'avance — le prix confirmé à la réservation ne changera pas, même en cas de retard de vol ou de bouchon sur l\'A1. Prise en charge à domicile, disponible dès 4h du matin. Estimez sur owise.fr.' },
      { q: 'Combien de temps pour aller de Liancourt à CDG ?', a: '50 km, soit 38 à 43 minutes via l\'A1 — l\'accès se fait par Creil ou Laigneville. Le trajet reste sous les trois quarts d\'heure même aux heures chargées.' },
      { q: 'Desservez-vous Rantigny, Cauffry et Laigneville ?', a: 'Oui. Nous couvrons Liancourt et toutes les communes voisines : Rantigny, Cauffry, Laigneville, Monchy-Saint-Éloi, Cires-lès-Mello et Mello. Prise en charge directement à votre adresse, disponible 24h/24.' },
      { q: 'Proposez-vous des courses vers Creil depuis Liancourt ?', a: 'Oui. Nous effectuons tous les transferts locaux : Liancourt → gare de Creil, Liancourt → Clermont, et toutes destinations depuis Liancourt. Le tarif local est calculé au kilomètre depuis votre adresse.' },
      { q: 'Proposez-vous un service vers Paris depuis Liancourt ?', a: 'Oui. Le forfait Liancourt → Paris intramuros est de {{CRL-Z1}} € en berline, prix fixe garanti. Comptez environ 70 à 90 minutes de trajet (gare du Nord, Châtelet, La Défense), prise en charge directement à votre adresse, 24h/24, 7j/7.' },
    ],
  },

  // ── PAGES DE TRAJETS SPÉCIFIQUES (Ville → Aéroport) ──────────────────────
  // Prix vérifiés sur /admin/tarifs le 08/09/2026

  'vtc-chantilly-cdg': {
    slug: 'vtc-chantilly-cdg',
    title: 'VTC Chantilly → CDG',
    metaTitle: 'VTC Chantilly CDG — Tarif Fixe {{CHA-CDG}} € | Owise',
    metaDesc: 'VTC de Chantilly à l\'aéroport CDG. Tarif fixe {{CHA-CDG}} €, suivi de vol inclus, prise en charge à domicile. Chauffeur professionnel disponible 24h/24. Réservez en ligne.',
    keywords: ['vtc chantilly cdg','taxi chantilly aéroport cdg','chauffeur chantilly charles de gaulle','vtc chantilly roissy','chantilly cdg prix','vtc gouvieux cdg','chauffeur privé chantilly cdg 59'],
    h1: 'VTC Chantilly → CDG — Tarif Fixe {{CHA-CDG}} €',
    intro: 'Votre transfert VTC depuis Chantilly (et Gouvieux, Lamorlaye, Coye-la-Forêt) jusqu\'à l\'aéroport Charles de Gaulle. Tarif fixe {{CHA-CDG}} € vers CDG, garanti en berline, chauffeur professionnel, suivi de vol en temps réel. Prise en charge à votre domicile, disponible 24h/24.',
    prix: '{{CHA-CDG}} € vers CDG',
    duree: '25–40 min',
    faq: [
      { q: 'Quel est le tarif exact d\'un VTC de Chantilly à CDG ?', a: 'Le tarif fixe garanti est de {{CHA-CDG}} € en berline depuis Chantilly et Gouvieux. Ce prix est confirmé avant le départ, ne varie pas selon la circulation et inclut la prise en charge à domicile ainsi que le suivi de vol.' },
      { q: 'Combien de temps prend le trajet Chantilly → CDG ?', a: '26 km, soit 27 à 33 minutes selon l\'heure — via l\'A1 ou la N16. Le trajet est à son plus rapide avant 6h (27 minutes) et à son plus lent vers 8h (33 minutes). L\'écart reste faible : Chantilly rejoint l\'A1 sans traverser de zone dense. Votre chauffeur calcule l\'heure de départ au plus juste pour votre embarquement.' },
      { q: 'Mon chauffeur attend-il si mon vol est retardé à CDG ?', a: 'Oui. Owise suit votre vol en temps réel. En cas de retard, votre chauffeur ajuste automatiquement son heure d\'arrivée sans frais supplémentaires. Vous n\'avez rien à faire.' },
      { q: 'Le tarif {{CHA-CDG}} € couvre-t-il aussi Gouvieux et Lamorlaye ?', a: 'Oui. Le tarif de {{CHA-CDG}} € vers CDG couvre Chantilly, Gouvieux, Lamorlaye et toutes les communes dans un rayon de 5 km autour de Chantilly. Prise en charge directement à votre adresse.' },
      { q: 'Peut-on réserver un VTC Chantilly–CDG la veille ou à la dernière minute ?', a: 'Oui, la réservation est possible à l\'avance (jours ou semaines) ou le jour même. Pour les départs tôt le matin, une réservation la veille est recommandée pour garantir la disponibilité.' },
    ],
  },

  'vtc-creil-cdg': {
    slug: 'vtc-creil-cdg',
    title: 'VTC Creil → CDG',
    metaTitle: 'VTC Creil CDG — Tarif Fixe {{CRL-CDG}} € | Chauffeur Privé | Owise',
    metaDesc: 'VTC de Creil à l\'aéroport CDG. Tarif fixe {{CRL-CDG}} €, suivi de vol, prise en charge à domicile. Chauffeur professionnel disponible 24h/24 depuis Creil et l\'Oise Sud.',
    keywords: ['vtc creil cdg','taxi creil aéroport','chauffeur creil charles de gaulle','vtc creil roissy','creil cdg prix','vtc nogent oise cdg','chauffeur privé creil cdg 65'],
    h1: 'VTC Creil → CDG — Tarif Fixe {{CRL-CDG}} €',
    intro: 'Votre transfert VTC depuis Creil et l\'Oise Sud (Nogent-sur-Oise, Montataire, Saint-Maximin, Laigneville) jusqu\'à l\'aéroport Charles de Gaulle. Tarif fixe {{CRL-CDG}} € vers CDG, garanti en berline, chauffeur habilité, suivi de vol inclus. Disponible 24h/24.',
    prix: '{{CRL-CDG}} € vers CDG',
    duree: '30–35 min',
    faq: [
      { q: 'Quel est le prix d\'un VTC de Creil à CDG ?', a: 'Le tarif fixe est de {{CRL-CDG}} € en berline depuis Creil, Nogent-sur-Oise ou Montataire. Prix garanti à la réservation, sans compteur — aucune mauvaise surprise en cas de bouchon ou de retard de vol.' },
      { q: 'Combien de temps met-on de Creil à CDG ?', a: '37 km, soit 28 à 31 minutes selon l\'heure, via l\'A1. C\'est l\'un des trajets les plus réguliers de l\'Oise : 28 minutes avant 6h, 31 minutes au pire de la matinée — trois minutes d\'écart seulement. Votre chauffeur part à l\'heure calculée pour votre vol.' },
      { q: 'Le tarif {{CRL-CDG}} € inclut-il Nogent-sur-Oise et Montataire ?', a: 'Oui. Creil, Nogent-sur-Oise et Montataire sont dans la même zone tarifaire. Le forfait de {{CRL-CDG}} € vers CDG couvre toutes ces communes et leurs alentours immédiats.' },
      { q: 'Owise suit-il les vols retardés depuis CDG ?', a: 'Oui, le suivi de vol en temps réel est inclus dans chaque course. En cas de retard, votre chauffeur ajuste son heure d\'arrivée automatiquement — vous attendez le moins longtemps possible à l\'aéroport.' },
      { q: 'Comment se fait la prise en charge à CDG pour un retour ?', a: 'À l\'arrivée à CDG, votre chauffeur vous attend dans le hall des arrivées avec une pancarte à votre nom, au terminal indiqué dans votre confirmation de réservation.' },
    ],
  },

  'vtc-senlis-cdg': {
    slug: 'vtc-senlis-cdg',
    title: 'VTC Senlis → CDG',
    metaTitle: 'VTC Senlis CDG — Tarif Fixe Garanti | Chauffeur Privé | Owise',
    metaDesc: 'VTC de Senlis à l\'aéroport CDG. Tarif fixe garanti, suivi de vol, prise en charge à domicile depuis Senlis et environs (Aumont, Fleurines). Disponible 24h/24.',
    keywords: ['vtc senlis cdg','taxi senlis aéroport','chauffeur senlis charles de gaulle','vtc senlis roissy','senlis cdg prix','vtc aumont halatte cdg','chauffeur privé senlis aéroport'],
    h1: 'VTC Senlis → CDG — Tarif Fixe Garanti',
    intro: 'Votre transfert VTC depuis Senlis et ses environs (Aumont-en-Halatte, Fleurines, Vineuil-Saint-Firmin, Courteuil) jusqu\'à l\'aéroport Charles de Gaulle. Tarif fixe garanti, chauffeur professionnel, suivi de vol en temps réel. Disponible 24h/24.',
    prix: 'dès {{SEN-CDG}} € vers CDG',
    duree: '25–30 min',
    faq: [
      { q: 'Quel est le prix d\'un VTC de Senlis à CDG ?', a: 'Le tarif fixe est calculé selon votre adresse précise à Senlis ou dans ses environs. Owise garantit le prix affiché à la réservation — sans compteur, sans surprise. Estimez votre course en 30 secondes sur owise.fr.' },
      { q: 'Combien de temps prend le trajet Senlis → CDG ?', a: '27 km, soit 22 à 24 minutes — via l\'A1, sortie Survilliers ou Roissy. C\'est le trajet le plus stable que nous desservions : deux minutes d\'écart entre 6h du matin et le milieu de journée. Senlis est l\'accès le plus rapide vers CDG depuis l\'Oise.' },
      { q: 'Le tarif couvre-t-il Aumont-en-Halatte et Fleurines ?', a: 'Oui. Aumont-en-Halatte, Fleurines, Vineuil-Saint-Firmin, Courteuil, Chamant, Pontarmé et toutes les communes dans un rayon de 10 km autour de Senlis sont couvertes. Prise en charge à domicile.' },
      { q: 'Y a-t-il un supplément pour un départ nocturne depuis Senlis ?', a: 'Non. Les départs de nuit, les dimanches et les jours fériés sont au même tarif qu\'en journée. Ce supplément est toujours inclus dans l\'estimation affichée sur owise.fr — aucune surprise.' },
      { q: 'Peut-on réserver depuis la gare de Senlis ou le musée de la Chasse ?', a: 'Oui, la prise en charge peut se faire à n\'importe quelle adresse à Senlis — domicile, hôtel, restaurant, site touristique. Il vous suffit de renseigner l\'adresse exacte lors de la réservation.' },
    ],
  },

  'vtc-compiegne-cdg': {
    slug: 'vtc-compiegne-cdg',
    title: 'VTC Compiègne → CDG',
    metaTitle: 'VTC Compiègne CDG — Tarif Fixe Garanti | Owise',
    metaDesc: 'VTC de Compiègne à l\'aéroport CDG. Tarif fixe garanti, prise en charge à domicile depuis Compiègne et Oise Nord. Chauffeur professionnel disponible 24h/24.',
    keywords: ['vtc compiègne cdg','taxi compiègne aéroport','chauffeur compiègne charles de gaulle','vtc compiègne roissy','compiègne cdg prix','vtc margny compiègne cdg','chauffeur privé compiègne aéroport'],
    h1: 'VTC Compiègne → CDG — Tarif Fixe Garanti',
    intro: 'Votre transfert VTC depuis Compiègne et l\'Oise Nord (Margny-lès-Compiègne, Venette, Lacroix-Saint-Ouen, Thourotte) jusqu\'à l\'aéroport Charles de Gaulle. Tarif fixe garanti, chauffeur professionnel, suivi de vol inclus. Disponible 24h/24.',
    prix: '{{COM-CDG}} € vers CDG',
    duree: '45–55 min',
    faq: [
      { q: 'Quel est le tarif d\'un VTC de Compiègne à CDG ?', a: 'Depuis Compiègne, le tarif vers CDG est calculé à l\'avance et garanti. Owise est l\'une des rares plateformes à proposer un forfait fixe depuis Compiègne — le prix ne change pas selon la circulation. Estimez votre course sur owise.fr.' },
      { q: 'Combien de temps prend le trajet Compiègne → CDG ?', a: '58 km, soit 44 à 48 minutes via l\'A1 — l\'accès se fait par Verberie ou Lacroix-Saint-Ouen. Quatre minutes séparent le trajet de 6h de celui de 8h : la portion autoroutière absorbe l\'essentiel du parcours.' },
      { q: 'Y a-t-il des alternatives moins chères depuis Compiègne pour aller à CDG ?', a: 'Les bus et navettes collectifs existent mais ont des horaires fixes et des trajets avec arrêts multiples. Le VTC Owise depuis Compiègne offre la prise en charge directe à domicile, à l\'heure voulue, sans correspondance — avec un chauffeur dédié.' },
      { q: 'Le service couvre-t-il Margny-lès-Compiègne et Venette ?', a: 'Oui. Toutes les communes de l\'agglomération de Compiègne sont couvertes : Margny-lès-Compiègne, Venette, Clairoix, Thourotte, Choisy-au-Bac, Lacroix-Saint-Ouen et leurs environs.' },
      { q: 'Peut-on réserver un VTC Compiègne–CDG pour plusieurs personnes ?', a: 'Oui. La berline standard accueille jusqu\'à 3 passagers, la Berline Premium jusqu\'à 4, et le van 7 places jusqu\'à 7 passagers. Pour 4 passagers, contactez Owise afin de vérifier la solution adaptée.' },
    ],
  },

  'vtc-chantilly-orly': {
    slug: 'vtc-chantilly-orly',
    title: 'VTC Chantilly → Orly',
    metaTitle: 'VTC Chantilly Orly — Tarif Fixe Garanti | Owise',
    metaDesc: 'VTC de Chantilly à l\'aéroport d\'Orly. Tarif fixe garanti, prise en charge à domicile depuis Chantilly et Gouvieux. Chauffeur professionnel disponible 24h/24.',
    keywords: ['vtc chantilly orly','taxi chantilly aéroport orly','chauffeur chantilly orly','chantilly orly prix','vtc gouvieux orly','chauffeur privé chantilly orly','transfert chantilly orly'],
    h1: 'VTC Chantilly → Orly — Tarif Fixe Garanti',
    intro: 'Votre transfert VTC depuis Chantilly et Gouvieux jusqu\'à l\'aéroport d\'Orly (ORY). Tarif fixe garanti, chauffeur professionnel, suivi de vol en temps réel. Trajet plus long qu\'à Charles de Gaulle (CDG) mais entièrement sécurisé — prise en charge à domicile, disponible 24h/24.',
    prix: 'dès {{CHA-ORY}} € vers Orly',
    duree: '60–80 min',
    faq: [
      { q: 'Quel est le prix d\'un VTC de Chantilly à Orly ?', a: 'Le tarif depuis Chantilly vers l\'aéroport d\'Orly est de {{CHA-ORY}} € en berline, prix fixe garanti. Orly est situé au sud de Paris — le trajet depuis Chantilly est plus long qu\'à CDG (environ 60 à 80 minutes), ce qui explique le tarif. Le prix est confirmé avant le départ et ne change pas.' },
      { q: 'Combien de temps prend le trajet Chantilly → Orly ?', a: 'Environ 60 à 80 minutes selon la circulation, en traversant ou en contournant Paris. Tôt le matin (avant 6h), le trajet peut descendre à 55 minutes via la francilienne.' },
      { q: 'Est-il possible d\'aller à Orly depuis Chantilly par l\'A86 ?', a: 'Oui. Selon l\'heure et les conditions de circulation, votre chauffeur choisit l\'itinéraire optimal : A1 + A86, Francilienne, ou via Paris. L\'objectif est toujours d\'arriver à temps pour votre vol.' },
      { q: 'CDG est-il moins cher depuis Chantilly ?', a: 'Oui. CDG est à {{CHA-CDG}} € depuis Chantilly contre {{CHA-ORY}} € pour Orly, car CDG est situé directement sur l\'axe Chantilly–Paris, à seulement 40 minutes. Si vous avez le choix de l\'aéroport, CDG est logistiquement et financièrement plus avantageux depuis Chantilly.' },
      { q: 'Proposez-vous aussi le retour Orly → Chantilly ?', a: 'Oui. Le tarif est identique dans les deux sens : {{CHA-ORY}} € depuis ou vers Orly. Votre chauffeur vous attend dans le hall des arrivées à Orly avec une pancarte à votre nom, au terminal précisé dans votre confirmation.' },
    ],
  },

  'vtc-creil-orly': {
    slug: 'vtc-creil-orly',
    title: 'VTC Creil → Orly',
    metaTitle: 'VTC Creil Orly — Tarif Fixe Garanti | Owise',
    metaDesc: 'VTC de Creil à l\'aéroport d\'Orly. Tarif fixe garanti, prise en charge à domicile depuis Creil et l\'Oise Sud. Chauffeur professionnel disponible 24h/24.',
    keywords: ['vtc creil orly','taxi creil aéroport orly','chauffeur creil orly','creil orly prix','vtc oise orly','chauffeur privé creil orly','transfert creil orly'],
    h1: 'VTC Creil → Orly — Tarif Fixe Garanti',
    intro: 'Votre transfert VTC depuis Creil (et Nogent-sur-Oise, Montataire) jusqu\'à l\'aéroport d\'Orly. Tarif fixe garanti en berline, chauffeur habilité, suivi de vol inclus. Prise en charge à votre domicile, disponible 24h/24.',
    prix: 'dès {{CRL-ORY}} € vers Orly',
    duree: '65–85 min',
    faq: [
      { q: 'Quel est le prix d\'un VTC de Creil à Orly ?', a: 'Le tarif fixe est de {{CRL-ORY}} € en berline depuis Creil, Nogent-sur-Oise ou Montataire. Le trajet traverse ou contourne Paris (Orly est au sud) — c\'est la raison de ce tarif. Le prix est garanti à la réservation et ne varie pas.' },
      { q: 'Combien de temps prend le trajet Creil → Orly ?', a: 'Environ 65 à 85 minutes selon la circulation. Tôt le matin (avant 6h), comptez 60 minutes via la Francilienne ou l\'A86. Votre chauffeur choisit l\'itinéraire le plus rapide selon les conditions du moment.' },
      { q: 'Quel aéroport est plus économique depuis Creil : CDG ou Orly ?', a: 'CDG est plus proche et moins cher ({{CRL-CDG}} € contre {{CRL-ORY}} € pour Orly). Si votre vol vous laisse le choix de l\'aéroport, CDG est nettement plus avantageux depuis Creil — 40 minutes de trajet contre plus d\'une heure pour Orly.' },
      { q: 'Le service couvre-t-il Nogent-sur-Oise et Montataire pour aller à Orly ?', a: 'Oui. La prise en charge est possible depuis Creil, Nogent-sur-Oise, Montataire, Saint-Maximin et toutes les communes voisines. Le tarif varie légèrement selon votre adresse exacte.' },
      { q: 'Proposez-vous le retour Orly → Creil ?', a: 'Oui. Le tarif est identique dans les deux sens. Votre chauffeur vous attend dans le hall des arrivées d\'Orly avec une pancarte nominative, en suivant votre vol en temps réel pour s\'adapter aux retards éventuels.' },
    ],
  },

  'vtc-senlis-orly': {
    slug: 'vtc-senlis-orly',
    title: 'VTC Senlis → Orly',
    metaTitle: 'VTC Senlis Orly — Tarif Fixe Garanti | Owise',
    metaDesc: 'VTC de Senlis à l\'aéroport d\'Orly. Tarif fixe garanti, prise en charge à domicile depuis Senlis et environs. Chauffeur professionnel disponible 24h/24.',
    keywords: ['vtc senlis orly','taxi senlis aéroport orly','chauffeur senlis orly','senlis orly prix','vtc aumont halatte orly','chauffeur privé senlis orly','transfert senlis orly'],
    h1: 'VTC Senlis → Orly — Tarif Fixe Garanti',
    intro: 'Votre transfert VTC depuis Senlis et ses environs (Aumont-en-Halatte, Fleurines, Vineuil-Saint-Firmin) jusqu\'à l\'aéroport d\'Orly. Tarif fixe garanti en berline, chauffeur professionnel, suivi de vol inclus. Disponible 24h/24.',
    prix: 'dès {{SEN-ORY}} € vers Orly',
    duree: '50–85 min',
    faq: [
      { q: 'Quel est le prix d\'un VTC de Senlis à Orly ?', a: 'Depuis Senlis, le tarif vers Orly est calculé à l\'avance et garanti. Orly est situé au sud de Paris — le trajet traverse ou contourne Paris, ce qui explique le tarif plus élevé que vers Charles de Gaulle (CDG). Estimez votre course sur owise.fr.' },
      { q: 'Combien de temps prend le trajet Senlis → Orly ?', a: '51 à 74 minutes selon l\'heure, via la Francilienne ou l\'A86. C\'est le trajet le plus sensible au trafic que nous desservions : 51 minutes avant 6h, jusqu\'à 74 aux heures de pointe. Votre chauffeur choisit l\'itinéraire selon les conditions du moment.' },
      { q: 'Quel aéroport choisir depuis Senlis : CDG ou Orly ?', a: 'Si votre vol vous laisse le choix, CDG est nettement plus avantageux depuis Senlis — il est situé directement sur l\'axe Senlis-Paris, à 22-24 minutes, contre 51-74 minutes pour Orly, et un tarif plus bas. Owise dessert les deux aéroports 24h/24.' },
      { q: 'Le tarif couvre-t-il Aumont-en-Halatte et Fleurines ?', a: 'Oui. Aumont-en-Halatte, Fleurines, Vineuil-Saint-Firmin, Courteuil et toutes les communes proches de Senlis sont couvertes. Le tarif varie légèrement selon votre adresse précise — estimez en 30 secondes sur owise.fr.' },
      { q: 'Proposez-vous le retour Orly → Senlis ?', a: 'Oui. Le tarif est identique dans les deux sens. Votre chauffeur vous attend dans le hall des arrivées d\'Orly avec une pancarte à votre nom, en suivant votre vol en temps réel pour s\'adapter à tout retard.' },
    ],
  },

  'vtc-compiegne-orly': {
    slug: 'vtc-compiegne-orly',
    title: 'VTC Compiègne → Orly',
    metaTitle: 'VTC Compiègne Orly — Tarif Fixe Garanti | Owise',
    metaDesc: 'VTC de Compiègne à l\'aéroport d\'Orly. Tarif fixe garanti, prise en charge à domicile depuis Compiègne et l\'Oise Nord. Chauffeur professionnel disponible 24h/24.',
    keywords: ['vtc compiègne orly','taxi compiègne aéroport orly','chauffeur compiègne orly','compiègne orly prix','vtc margny compiègne orly','chauffeur privé compiègne orly','transfert compiègne orly'],
    h1: 'VTC Compiègne → Orly — Tarif Fixe Garanti',
    intro: 'Votre transfert VTC depuis Compiègne (et Margny-lès-Compiègne, Venette, Lacroix-Saint-Ouen) jusqu\'à l\'aéroport d\'Orly. Tarif fixe garanti, chauffeur professionnel, suivi de vol inclus. Disponible 24h/24.',
    prix: '{{COM-ORY}} € vers Orly',
    duree: '80–100 min',
    faq: [
      { q: 'Quel est le tarif d\'un VTC de Compiègne à Orly ?', a: 'Depuis Compiègne, le tarif vers Orly est calculé à l\'avance et garanti. Orly est situé au sud de Paris — le trajet depuis Compiègne traverse ou contourne Paris, ce qui représente environ 80 à 100 minutes. Le prix est confirmé avant le départ, sans surprise.' },
      { q: 'Combien de temps prend le trajet Compiègne → Orly ?', a: '74 à 96 minutes selon l\'heure, via l\'A1 puis l\'A86 ou la Francilienne. L\'écart est important — vingt-deux minutes entre le petit matin et l\'heure de pointe — parce que l\'approche d\'Orly traverse la couronne sud. Votre chauffeur choisit l\'itinéraire selon les conditions du moment.' },
      { q: 'CDG est-il moins cher depuis Compiègne qu\'Orly ?', a: 'Oui. CDG est situé directement sur l\'axe Compiègne–Paris via l\'A1, ce qui le rend plus proche et moins coûteux. Si votre vol vous laisse le choix de l\'aéroport, CDG est logistiquement plus avantageux depuis Compiègne — environ 70 à 90 minutes et un tarif inférieur.' },
      { q: 'Le service couvre-t-il Margny-lès-Compiègne et Venette ?', a: 'Oui. Toutes les communes de l\'agglomération compiégnoise sont couvertes : Margny-lès-Compiègne, Venette, Clairoix, Thourotte, Choisy-au-Bac, Lacroix-Saint-Ouen. Le tarif est calculé depuis votre adresse exacte.' },
      { q: 'Proposez-vous le retour Orly → Compiègne ?', a: 'Oui. Le tarif est identique dans les deux sens. Votre chauffeur vous attend dans le hall des arrivées d\'Orly avec une pancarte à votre nom, en suivant votre vol en temps réel pour s\'adapter aux retards.' },
    ],
  },

  'vtc-chantilly-beauvais': {
    slug: 'vtc-chantilly-beauvais',
    title: 'VTC Chantilly → Beauvais-Tillé',
    metaTitle: 'VTC Chantilly → Beauvais-Tillé — Tarif Fixe | Owise',
    metaDesc: 'VTC de Chantilly à l\'aéroport de Beauvais-Tillé. Tarif fixe garanti, prise en charge à domicile depuis Chantilly et Gouvieux. Disponible 24h/24.',
    keywords: ['vtc chantilly beauvais','taxi chantilly aéroport beauvais','chauffeur chantilly beauvais tillé','chantilly beauvais prix','vtc gouvieux beauvais','chauffeur privé chantilly beauvais','transfert chantilly ryanair'],
    h1: 'VTC Chantilly → Beauvais-Tillé — Tarif Fixe Garanti',
    intro: 'Votre transfert VTC depuis Chantilly et Gouvieux jusqu\'à l\'aéroport de Beauvais-Tillé (BVA), principal hub Ryanair en Île-de-France. Tarif fixe garanti, chauffeur professionnel, prise en charge à domicile. Disponible 24h/24.',
    prix: 'dès {{CHA-BVA}} € vers Beauvais-Tillé',
    duree: '40–55 min',
    faq: [
      { q: 'Quel est le prix d\'un VTC de Chantilly à l\'aéroport de Beauvais-Tillé ?', a: 'Le forfait Chantilly → Beauvais-Tillé est de {{CHA-BVA}} € en berline, prix fixe garanti. Le prix est confirmé avant le départ — sans compteur, sans surprise.' },
      { q: 'Combien de temps prend le trajet Chantilly → Beauvais-Tillé ?', a: '40 à 42 minutes via la N31 ou la D1016, quelle que soit l\'heure. Beauvais est à l\'ouest de Chantilly : le trajet ne traverse pas Paris et ne varie pratiquement pas — deux minutes d\'écart entre le petit matin et l\'heure de pointe.' },
      { q: 'Y a-t-il un bus direct Chantilly–Beauvais pour l\'aéroport ?', a: 'Aucune navette directe Chantilly–Beauvais n\'existe. Les navettes Ryanair partent de Paris Beauvais ou de quelques gares RER — avec des horaires contraints et du temps de rabattement. Le VTC Owise part de votre domicile à l\'heure de votre choix, sans correspondance.' },
      { q: 'Le tarif couvre-t-il aussi Gouvieux et Lamorlaye ?', a: 'Oui. La prise en charge est possible depuis Chantilly, Gouvieux, Lamorlaye, Coye-la-Forêt et les communes voisines. Le tarif final est calculé selon votre adresse exacte lors de la réservation.' },
      { q: 'Proposez-vous le retour Beauvais-Tillé → Chantilly ?', a: 'Oui. Le tarif retour est identique. Votre chauffeur vous attend à l\'aéroport de Beauvais-Tillé avec une pancarte nominative. Pour les vols Ryanair avec des horaires tardifs ou matinaux, Owise est disponible 24h/24.' },
    ],
  },

  'vtc-chambly': {
    slug: 'vtc-chambly',
    title: 'VTC Chambly & Oise Sud-Ouest',
    metaTitle: 'VTC Chambly → CDG, Orly, Paris | Chauffeur Privé | Owise',
    metaDesc: 'Chauffeur VTC depuis Chambly, Bornel, Balagny-sur-Thérain et Neuilly-en-Thelle vers CDG, Orly et Paris. Prix calculé à votre adresse. 24h/24.',
    keywords: [
      'vtc chambly','vtc chambly cdg','chauffeur privé chambly 60230',
      'taxi chambly aéroport','vtc bornel cdg','vtc balagny-sur-thérain',
      'vtc neuilly-en-thelle cdg','chauffeur privé oise sud cdg',
      'vtc chambly orly','transfert chambly aéroport',
    ],
    h1: 'VTC Chambly, Bornel & Oise Sud-Ouest',
    intro: 'Votre chauffeur VTC depuis Chambly et les communes voisines : Bornel, Balagny-sur-Thérain, Neuilly-en-Thelle, Hénonville, Monneville. Chambly se trouve à environ 40 km de Charles de Gaulle (CDG) — l\'un des accès les plus directs de l\'Oise vers l\'aéroport. Le prix dépend de votre adresse exacte, et il est confirmé avant le départ. 24h/24.',
    prix: 'Prix calculé selon votre adresse',
    duree: '30–45 min vers CDG',
    zones: [
      { nom: 'Chambly', cp: '60230', km: 0 },
      { nom: 'Bornel', cp: '60540', km: 4.2 },
      { nom: 'Balagny-sur-Thérain', cp: '60250', km: 6.5 },
      { nom: 'Neuilly-en-Thelle', cp: '60530', km: 7.0 },
      { nom: 'Saint-Crépin-Ibouvillers', cp: '60149', km: 8.5 },
      { nom: 'Hénonville', cp: '60119', km: 9.0 },
      { nom: 'Monneville', cp: '60240', km: 9.5 },
      { nom: 'Persan', cp: '95340', km: 7.0 },
      { nom: 'Creil', cp: '60100', km: 15.0 },
    ],
    faq: [
      { q: 'Quel est le tarif depuis Chambly vers CDG ?', a: 'Chambly est à environ 40 km de CDG — l\'un des trajets les plus courts depuis l\'Oise. Ce trajet n\'a pas de tarif forfaitaire : le prix est calculé à partir de votre adresse exacte et confirmé avant le départ. Il s\'obtient en quelques secondes sur owise.fr.' },
      { q: 'Combien de temps pour aller de Chambly à CDG ?', a: 'Entre 30 et 45 minutes selon la circulation, via la D1001 ou l\'A15. Tôt le matin (avant 6h), le trajet est souvent inférieur à 30 minutes. Chambly offre un accès rapide et direct vers CDG, sans traverser Paris.' },
      { q: 'Desservez-vous Bornel, Balagny et Neuilly-en-Thelle ?', a: 'Oui. Toutes les communes autour de Chambly sont couvertes : Bornel, Balagny-sur-Thérain, Neuilly-en-Thelle, Saint-Crépin-Ibouvillers, Hénonville, Monneville et Persan. Prise en charge directement à votre domicile.' },
      { q: 'Proposez-vous des courses vers Orly depuis Chambly ?', a: 'Oui. Le trajet Chambly → Orly prend 50 à 65 minutes selon la circulation. Son prix dépend de votre adresse exacte et s\'obtient sur owise.fr. Tous les aéroports parisiens (CDG, Orly, Beauvais) sont desservis.' },
      { q: 'Le service est-il disponible très tôt le matin ?', a: 'Absolument. Owise est disponible 24h/24, 7j/7. Les départs avant 6h sont au même tarif qu\'en journée : aucune majoration de nuit, aucune surprise à la réservation.' },
    ],
  },

  'vtc-meru': {
    slug: 'vtc-meru',
    title: 'VTC Méru & Oise Ouest',
    metaTitle: 'VTC Méru → CDG, Beauvais, Paris | Chauffeur Privé | Owise',
    metaDesc: 'Chauffeur VTC depuis Méru, Noailles, Saint-Crépin-Ibouvillers et l\'Oise Ouest vers CDG, Beauvais et Paris. Prix calculé à votre adresse. 24h/24.',
    keywords: [
      'vtc méru','vtc méru cdg','chauffeur privé méru 60110',
      'taxi méru aéroport','vtc noailles beauvais','vtc méru paris',
      'chauffeur privé oise ouest','vtc méru orly','transfert méru cdg',
      'vtc 60110 aéroport',
    ],
    h1: 'VTC Méru, Noailles & Oise Ouest',
    intro: 'Votre chauffeur VTC depuis Méru et les communes de l\'Oise Ouest : Noailles, Saint-Crépin-Ibouvillers, Bornel, Hénonville, Puiseux-en-Bray. Méru est idéalement situé entre Cergy-Pontoise et Beauvais — une quarantaine de kilomètres de l\'aéroport Beauvais-Tillé (Ryanair). Le prix dépend de votre adresse exacte, et il est confirmé avant le départ. 24h/24.',
    prix: 'Prix calculé selon votre adresse',
    duree: '35–45 min vers CDG',
    zones: [
      { nom: 'Méru', cp: '60110', km: 0 },
      { nom: 'Noailles', cp: '60430', km: 7.0 },
      { nom: 'Saint-Crépin-Ibouvillers', cp: '60149', km: 8.0 },
      { nom: 'Bornel', cp: '60540', km: 9.5 },
      { nom: 'Hénonville', cp: '60119', km: 10.0 },
      { nom: 'Puiseux-en-Bray', cp: '60850', km: 11.0 },
      { nom: 'Labosse', cp: '60590', km: 12.0 },
      { nom: 'Chambly', cp: '60230', km: 14.0 },
    ],
    faq: [
      { q: 'Quel est le tarif depuis Méru vers l\'aéroport de Beauvais ?', a: 'Méru est à une quarantaine de kilomètres de Beauvais-Tillé, hub Ryanair. Ce trajet n\'a pas de tarif forfaitaire : le prix est calculé à partir de votre adresse exacte. C\'est l\'un des trajets les plus directs depuis l\'Oise Ouest — aucune correspondance, prise en charge à domicile, disponible 24h/24.' },
      { q: 'Combien de temps pour aller de Méru à CDG ?', a: '51 km, soit 36 à 40 minutes via la D1001 ou la N184 puis l\'A15. Depuis Méru, CDG est accessible sans traverser Paris — quatre minutes seulement séparent le départ de 5h de celui de 8h.' },
      { q: 'Desservez-vous Noailles et Saint-Crépin-Ibouvillers ?', a: 'Oui. Toutes les communes de l\'Oise Ouest autour de Méru sont couvertes : Noailles, Saint-Crépin-Ibouvillers, Bornel, Hénonville, Puiseux-en-Bray, Labosse. Prise en charge directement à votre adresse.' },
      { q: 'Proposez-vous des courses vers Orly depuis Méru ?', a: 'Oui. Le trajet Méru → Orly prend 55 à 70 minutes. Son prix dépend de votre adresse exacte et s\'obtient sur owise.fr. Les trois aéroports parisiens (CDG, Orly, Beauvais) sont desservis depuis Méru.' },
      { q: 'Le VTC est-il la meilleure option depuis Méru pour aller à Beauvais ?', a: 'Pour l\'aéroport de Beauvais-Tillé (Ryanair, Wizzair), le VTC Owise est la solution la plus directe depuis Méru. Aucun bus aéroport ne dessert l\'Oise Ouest — le VTC part de chez vous, sans correspondance, en 30 à 40 minutes.' },
    ],
  },

  'vtc-verberie': {
    slug: 'vtc-verberie',
    title: 'VTC Verberie & Vallée de l\'Oise',
    metaTitle: 'VTC Verberie → CDG, Orly, Paris | Chauffeur Privé | Owise',
    metaDesc: 'Chauffeur VTC depuis Verberie, Longueil-Sainte-Marie et la vallée de l\'Oise vers CDG, Orly et Paris. Prix calculé à votre adresse. 24h/24.',
    keywords: [
      'vtc verberie','vtc verberie cdg','chauffeur privé verberie 60410',
      'taxi verberie aéroport','vtc longueil-sainte-marie cdg','vtc vallée de l\'oise',
      'chauffeur privé oise nord','vtc verberie paris','transfert verberie cdg',
      'vtc 60410 aéroport',
    ],
    h1: 'VTC Verberie, Longueil-Sainte-Marie & Vallée de l\'Oise',
    intro: 'Votre chauffeur VTC depuis Verberie et les communes de la vallée de l\'Oise entre Senlis et Compiègne : Longueil-Sainte-Marie, Saint-Vaast-de-Longmont, Roberval, Rhuis et Pont-Sainte-Maxence. Le prix dépend de votre adresse exacte, et il est confirmé avant le départ. Disponible 24h/24.',
    prix: 'Prix calculé selon votre adresse',
    duree: '35–45 min vers CDG',
    zones: [
      { nom: 'Verberie', cp: '60410', km: 0 },
      { nom: 'Longueil-Sainte-Marie', cp: '60126', km: 5.5 },
      { nom: 'Saint-Vaast-de-Longmont', cp: '60410', km: 4.0 },
      { nom: 'Roberval', cp: '60410', km: 3.0 },
      { nom: 'Rhuis', cp: '60410', km: 4.5 },
      { nom: 'Pont-Sainte-Maxence', cp: '60700', km: 6.0 },
      { nom: 'Bétisy-Saint-Pierre', cp: '60319', km: 5.5 },
      { nom: 'Senlis', cp: '60300', km: 18.0 },
      { nom: 'Compiègne', cp: '60200', km: 20.0 },
    ],
    faq: [
      { q: 'Quel est le tarif depuis Verberie vers CDG ?', a: 'Ce trajet n\'a pas de tarif forfaitaire : le prix est calculé à partir de votre adresse exacte et confirmé avant le départ. Verberie est à environ 44 km de Charles de Gaulle (CDG) via l\'A1 ou la Francilienne — la distance varie selon l\'adresse. Le tarif exact depuis votre adresse s\'obtient sur owise.fr en quelques secondes.' },
      { q: 'Combien de temps pour aller de Verberie à CDG ?', a: '42 km, soit 34 à 37 minutes via la D130 puis l\'A1. Trois minutes d\'écart entre le départ de 5h et celui de 8h : la portion autoroutière évite entièrement les bouchons parisiens.' },
      { q: 'Desservez-vous Longueil-Sainte-Marie et Pont-Sainte-Maxence ?', a: 'Oui. Longueil-Sainte-Marie, Saint-Vaast-de-Longmont, Roberval, Rhuis, Bétisy-Saint-Pierre et Pont-Sainte-Maxence sont dans notre zone de desserte. Prise en charge directement à votre adresse, 24h/24.' },
      { q: 'Proposez-vous des courses vers Paris depuis Verberie ?', a: 'Oui. Le prix du trajet Verberie → Paris dépend de votre adresse exacte et s\'obtient sur owise.fr. Nous déposons à votre adresse exacte à Paris, que ce soit gare, hôtel ou domicile.' },
      { q: 'Desservez-vous la zone entre Senlis et Compiègne ?', a: 'Oui. Nous couvrons toute la vallée de l\'Oise entre Senlis et Compiègne : Verberie, Longueil-Sainte-Marie, Lacroix-Saint-Ouen, Saint-Vaast-de-Longmont, Roberval et les communes riveraines. Un seul chauffeur pour tout le secteur.' },
    ],
  },

  'vtc-noyon': {
    slug: 'vtc-noyon',
    title: 'VTC Noyon & Oise Nord',
    metaTitle: 'VTC Noyon → CDG, Orly, Paris | Chauffeur Privé | Owise',
    metaDesc: 'Chauffeur VTC depuis Noyon, Ribécourt-Dreslincourt, Sempigny et l\'Oise Nord vers CDG, Orly et Paris. Prix calculé à votre adresse. 24h/24.',
    keywords: [
      'vtc noyon','vtc noyon cdg','chauffeur privé noyon 60400',
      'taxi noyon aéroport','vtc noyon paris','vtc oise nord cdg',
      'vtc ribécourt dreslincourt','vtc guiscard oise','chauffeur privé noyon',
      'vtc 60400 aéroport cdg',
    ],
    h1: 'VTC Noyon & Oise Nord — Transferts Aéroport',
    intro: 'Votre chauffeur VTC depuis Noyon et les communes du nord de l\'Oise : Ribécourt-Dreslincourt, Sempigny, Pont-l\'Évêque, Guiscard, Salency. Noyon, ancienne cité épiscopale, est à environ 87 km de Charles de Gaulle (CDG) — un trajet long en transports en commun, mais confortable et direct en VTC. Le prix dépend de votre adresse exacte, et il est confirmé avant le départ. 24h/24.',
    prix: 'Prix calculé selon votre adresse',
    duree: '55–70 min vers CDG',
    zones: [
      { nom: 'Noyon', cp: '60400', km: 0 },
      { nom: 'Sempigny', cp: '60400', km: 3.5 },
      { nom: 'Pont-l\'Évêque', cp: '60400', km: 5.0 },
      { nom: 'Ribécourt-Dreslincourt', cp: '60170', km: 7.0 },
      { nom: 'Cuts', cp: '60400', km: 6.5 },
      { nom: 'Salency', cp: '60400', km: 5.5 },
      { nom: 'Guiscard', cp: '60640', km: 14.0 },
      { nom: 'Lassigny', cp: '60310', km: 17.0 },
    ],
    faq: [
      { q: 'Quel est le tarif depuis Noyon vers CDG ?', a: 'Ce trajet n\'a pas de tarif forfaitaire : le prix est calculé à partir de votre adresse exacte et confirmé avant le départ. Noyon est à environ 87 km de CDG — un trajet qui nécessiterait plusieurs correspondances en transport en commun. En VTC, vous partez directement de chez vous, sans escale.' },
      { q: 'Combien de temps pour aller de Noyon à CDG ?', a: '83 km, soit 57 à 61 minutes via la N32 puis l\'A1. C\'est le trajet le plus long que nous desservions depuis l\'Oise, mais aussi l\'un des plus réguliers : quatre minutes d\'écart entre 5h et 8h, la quasi-totalité du parcours étant sur voie rapide.' },
      { q: 'Desservez-vous Ribécourt-Dreslincourt, Sempigny et Guiscard ?', a: 'Oui. Toutes les communes du secteur de Noyon sont couvertes : Ribécourt-Dreslincourt, Sempigny, Pont-l\'Évêque, Cuts, Salency, Guiscard, Lassigny. Prise en charge à domicile, disponible 24h/24.' },
      { q: 'Proposez-vous des courses vers Orly depuis Noyon ?', a: 'Oui. Le prix du trajet Noyon → Orly dépend de votre adresse exacte et s\'obtient sur owise.fr. Le trajet vers Orly, au sud de Paris, est un peu plus long que vers CDG. Nous desservons les trois aéroports parisiens depuis Noyon.' },
      { q: 'Quel est l\'avantage du VTC depuis Noyon par rapport aux transports en commun ?', a: 'Depuis Noyon, rejoindre CDG en transports en commun nécessite Noyon → Compiègne en TER, puis RER B ou navette — avec des horaires limités tôt le matin. En VTC Owise, vous partez de chez vous à l\'heure exacte, sans correspondance, et arrivez directement au terminal.' },
    ],
  },

  'vtc-creil-beauvais': {
    slug: 'vtc-creil-beauvais',
    title: 'VTC Creil → Beauvais-Tillé',
    metaTitle: 'VTC Creil → Beauvais-Tillé — Tarif Fixe | Owise',
    metaDesc: 'VTC de Creil à l\'aéroport de Beauvais-Tillé. Tarif fixe garanti, prise en charge à domicile depuis Creil et l\'Oise Sud. Chauffeur professionnel disponible 24h/24.',
    keywords: ['vtc creil beauvais','taxi creil aéroport beauvais','chauffeur creil beauvais tillé','creil beauvais prix','vtc nogent oise beauvais','chauffeur privé creil beauvais','transfert creil ryanair'],
    h1: 'VTC Creil → Beauvais-Tillé — Tarif Fixe Garanti',
    intro: 'Votre transfert VTC depuis Creil (et Nogent-sur-Oise, Montataire, Saint-Maximin) jusqu\'à l\'aéroport de Beauvais-Tillé, hub Ryanair. Tarif fixe garanti, chauffeur habilité, prise en charge à domicile. Disponible 24h/24.',
    prix: 'dès {{CRL-BVA}} € vers Beauvais-Tillé',
    duree: '30–40 min',
    faq: [
      { q: 'Quel est le prix d\'un VTC de Creil à l\'aéroport de Beauvais-Tillé ?', a: 'Le forfait Creil → Beauvais-Tillé est de {{CRL-BVA}} € en berline, prix fixe garanti depuis Creil, Nogent-sur-Oise ou Montataire. Le prix est confirmé avant le départ.' },
      { q: 'Combien de temps prend le trajet Creil → Beauvais-Tillé ?', a: '32 à 35 minutes selon l\'heure, via la N31 ou la D1016. Beauvais est à l\'ouest de Creil : le trajet ne traverse aucune agglomération dense, ce qui le rend plus prévisible que vers CDG ou Orly — trois minutes d\'écart sur la journée.' },
      { q: 'Peut-on aller à Beauvais-Tillé en train depuis Creil ?', a: 'Aucune liaison ferroviaire directe n\'existe entre Creil et Beauvais pour l\'aéroport. Les alternatives (bus Ryanair depuis Paris, RER puis correspondance) nécessitent plusieurs heures de trajet total. Le VTC Owise part directement de votre adresse en 32 à 35 minutes.' },
      { q: 'Le service couvre-t-il Nogent-sur-Oise et Montataire ?', a: 'Oui. Creil, Nogent-sur-Oise, Montataire, Saint-Maximin, Laigneville et leurs environs sont dans la zone de desserte. Le tarif est calculé depuis votre adresse exacte.' },
      { q: 'Proposez-vous le retour Beauvais-Tillé → Creil ?', a: 'Oui. Le tarif retour est identique. Pour les vols Ryanair dont les horaires sont souvent très tôt le matin ou tard le soir, Owise est disponible 24h/24 — votre chauffeur sera là, quelle que soit l\'heure d\'arrivée.' },
    ],
  },

  'vtc-aeroport-charleroi': {
    slug: 'vtc-aeroport-charleroi',
    title: 'VTC Aéroport de Charleroi',
    /* Plus de forfait vers la Belgique depuis le 2026-11-23 (decision de l’exploitant) :
       le prix se calcule au km depuis l’adresse, regle longue distance comprise.
       Aucun montant ecrit ici : les exemples chiffres vivent sur /vtc-longue-distance. */
    metaTitle: 'VTC Aéroport de Charleroi depuis l\'Oise — prix fixe à la réservation | Owise',
    metaDesc: 'Chauffeur privé depuis Compiègne, Senlis, Chantilly, Creil, Beauvais et l\'Oise vers l\'aéroport de Charleroi (Bruxelles Sud), hub Ryanair. Tarif fixe garanti, prise en charge à domicile, disponible 24h/24.',
    keywords: [
      'vtc charleroi depuis chantilly','vtc aéroport charleroi oise','chauffeur privé charleroi ryanair',
      'transfert charleroi depuis creil','vtc charleroi belgique','taxi aéroport charleroi',
      'vtc bruxelles sud charleroi','navette charleroi depuis paris nord','vtc oise charleroi ryanair',
      'vtc compiègne charleroi','vtc senlis charleroi','vtc beauvais charleroi',
    ],
    h1: 'VTC vers l\'Aéroport de Charleroi (Bruxelles Sud)',
    intro: 'Votre chauffeur privé depuis Compiègne, Senlis, Chantilly, Creil, Beauvais, Gouvieux, Lamorlaye et toute l\'Oise vers l\'aéroport de Charleroi (Bruxelles Sud), le hub belge de Ryanair. De nombreux habitants de l\'Oise y trouvent des vols moins chers que depuis Charles de Gaulle (CDG) ou Orly pour l\'Europe du Sud et de l\'Est. Tarif fixe garanti, chauffeur professionnel, prise en charge à domicile. Disponible 24h/24, 7j/7.',
    prix: 'Prix calculé selon votre adresse',
    duree: '2h05–2h50 selon votre départ',
    faq: [
      { q: 'Quel est le tarif d\'un VTC vers l\'aéroport de Charleroi selon ma ville de départ ?', a: 'Le prix se calcule à votre adresse exacte et s\'affiche immédiatement sur la page de réservation, avant tout engagement. Une fois confirmé, il ne change plus, quelle que soit la circulation, péages compris. Des exemples de prix pour les longs trajets sont donnés sur notre page VTC longue distance.' },
      { q: 'Pourquoi partir de Charleroi plutôt que de CDG ou Orly ?', a: 'Charleroi est le hub historique de Ryanair en Belgique : sur de nombreuses destinations (Espagne, Italie, Europe de l\'Est, Maroc), les tarifs y sont souvent nettement inférieurs à ceux proposés au départ de CDG ou Orly. Pour un groupe ou une famille, l\'écart sur les billets d\'avion peut largement compenser le trajet plus long jusqu\'à l\'aéroport.' },
      { q: 'Depuis quelle ville de l\'Oise le trajet vers Charleroi est-il le moins cher ?', a: 'Depuis Compiègne, qui est la ville de l\'Oise la plus proche de la frontière belge sur cet axe — environ 211 km contre 248 km depuis Chantilly. C\'est aussi la ville la plus rapide, avec un trajet d\'environ 2h05 contre 2h35 depuis Chantilly.' },
      { q: 'Combien de temps dure le trajet vers Charleroi ?', a: 'Comptez environ 2h05 depuis Compiègne, 2h20 depuis Senlis, 2h30 depuis Creil, 2h35 depuis Chantilly et 2h40 depuis Beauvais, selon le trafic sur l\'A1/A16 puis la E42 en Belgique. Votre chauffeur calcule le départ pour vous déposer confortablement avant l\'enregistrement.' },
      { q: 'Le chauffeur peut-il m\'attendre si mon vol retour est en retard ?', a: 'Oui. Nous suivons votre vol en temps réel grâce à votre numéro de vol. En cas de retard à l\'arrivée à Charleroi, votre chauffeur ajuste son horaire sans frais supplémentaires.' },
      { q: 'Desservez-vous aussi l\'aéroport de Bruxelles-Zaventem ?', a: 'Oui. Zaventem est plus au nord de Bruxelles, et le prix, calculé à la distance, y est un peu plus élevé. Consultez notre page VTC Aéroport de Bruxelles.' },
      { q: 'Peut-on réserver un aller simple ou faut-il un aller-retour ?', a: 'L\'aller simple est possible, et l\'aller-retour se réserve en une fois. Un aller-retour dans la même journée est facturé sans frais de retour à vide ; sur deux jours différents, chaque trajet est un aller simple.' },
    ],
  },

  'vtc-aeroport-bruxelles': {
    slug: 'vtc-aeroport-bruxelles',
    title: 'VTC Aéroport de Bruxelles',
    /* Plus de forfait vers la Belgique depuis le 2026-11-23 (decision de l’exploitant) :
       le prix se calcule au km depuis l’adresse, regle longue distance comprise.
       Aucun montant ecrit ici : les exemples chiffres vivent sur /vtc-longue-distance. */
    metaTitle: 'VTC Aéroport de Bruxelles depuis l\'Oise — prix fixe à la réservation | Owise',
    metaDesc: 'Chauffeur privé depuis Compiègne, Senlis, Chantilly, Creil, Beauvais et l\'Oise vers l\'aéroport de Bruxelles-Zaventem. Tarif fixe garanti, prise en charge à domicile, disponible 24h/24.',
    keywords: [
      'vtc bruxelles depuis chantilly','vtc aéroport bruxelles oise','chauffeur privé bruxelles zaventem',
      'transfert bruxelles depuis creil','vtc zaventem belgique','taxi aéroport bruxelles',
      'vtc oise aéroport bruxelles','navette bruxelles depuis paris nord',
      'vtc compiègne bruxelles','vtc senlis bruxelles','vtc beauvais bruxelles',
    ],
    h1: 'VTC vers l\'Aéroport de Bruxelles-Zaventem',
    intro: 'Votre chauffeur privé depuis Compiègne, Senlis, Chantilly, Creil, Beauvais, Gouvieux, Lamorlaye et toute l\'Oise vers l\'aéroport de Bruxelles-Zaventem. Correspondances long-courrier, vols Brussels Airlines ou simplement une alternative aux aéroports parisiens. Tarif fixe garanti, chauffeur professionnel, prise en charge à domicile. Disponible 24h/24, 7j/7.',
    prix: 'Prix calculé selon votre adresse',
    duree: '2h20–3h05 selon votre départ',
    faq: [
      { q: 'Quel est le tarif d\'un VTC vers l\'aéroport de Bruxelles selon ma ville de départ ?', a: 'Le prix se calcule à votre adresse exacte et s\'affiche immédiatement sur la page de réservation, avant tout engagement. Une fois confirmé, il ne change plus, quelle que soit la circulation, péages compris. Des exemples de prix pour les longs trajets sont donnés sur notre page VTC longue distance.' },
      { q: 'Combien de temps dure le trajet vers Bruxelles-Zaventem ?', a: 'Comptez environ 2h20 depuis Compiègne, 2h40 depuis Senlis, 2h50 depuis Creil, 2h55 depuis Chantilly et 3h00 depuis Beauvais, selon le trafic sur l\'A1/A16 puis le ring de Bruxelles. Votre chauffeur ajuste l\'heure de départ pour un enregistrement serein.' },
      { q: 'Le chauffeur suit-il mon vol en cas de retard ?', a: 'Oui. Nous suivons votre vol en temps réel grâce à votre numéro de vol, à l\'aller comme au retour, sans frais supplémentaires en cas de décalage.' },
      { q: 'Desservez-vous aussi l\'aéroport de Charleroi ?', a: 'Oui. Charleroi est plus proche de l\'Oise, et le prix, calculé à la distance, y est en conséquence plus bas. Consultez notre page VTC Aéroport de Charleroi.' },
      { q: 'Proposez-vous ce trajet pour un groupe ou une famille ?', a: 'Oui, en Van 7 places sur demande. Le tarif est calculé selon le même barème avec le coefficient véhicule appliqué automatiquement dans votre estimation en ligne.' },
    ],
  },
}

/**
 * Pages françaises qui ont une jumelle en anglais.
 *
 * Un hreflang n'est pris en compte par Google que s'il est déclaré **dans les
 * deux sens** : la page anglaise désigne la française, et la française doit
 * désigner l'anglaise. Déclaré d'un seul côté, il est purement ignoré — et le
 * défaut est invisible, puisque les deux pages s'affichent normalement.
 *
 * Une seule entrée pour l'instant, volontairement : la page anglaise de
 * Chantilly ↔ CDG est un test, décidé sur les 36 impressions anglaises que
 * Search Console enregistre sur ce trajet (positions 31 et 43, zéro clic).
 *
 * Exporté : le sitemap en dérive la liste des pages anglaises. Une liste
 * recopiée à la main a déjà laissé une page hors du sitemap pendant des jours
 * (vtc-goussainville, le 2026-09-21) — on ne recommence pas.
 */
/* Re-exportes pour ne rien casser chez les consommateurs existants : la
   logique vit desormais dans un module pur, testable sans Next. */
export { lienDevis, EMAIL_DEVIS, prixEntreZones } from '@/lib/devis-et-tarifs'

/* Les clés sont des CHEMINS français (sans le « / » de tête). Pour les pages
   villes c'est leur slug, et `generateMetadata` ci-dessous s'en sert pour
   poser les hreflang. « reserver » n'est pas une page ville : sa clé ne sera
   donc jamais lue là — elle est ici parce que cet objet est, et doit rester,
   la SEULE liste des pages anglaises du site. Le sitemap en dérive : une
   liste recopiée à la main a déjà laissé une page hors du sitemap pendant
   des jours (vtc-goussainville, le 2026-09-21). */
export const JUMEAUX_EN: Record<string, string> = {
  'vtc-chantilly-cdg': '/en/chantilly-to-charles-de-gaulle-airport',
  'vtc-paris': '/en/private-chauffeur-paris',
  'reserver': '/en/book',
}


export async function generateMetadata({ params }: { params: Promise<{ destination: string }> }): Promise<Metadata> {
  const { destination } = await params
  if (!DESTINATIONS[destination]) return {}
  const dest = remplirPrixPartout(DESTINATIONS[destination], await contextePrix())
  const BASE = 'https://www.owise.fr'
  return {
    title: dest.metaTitle,
    description: dest.metaDesc,
    keywords: dest.keywords,
    alternates: {
      canonical: `${BASE}/${dest.slug}`,
      ...(JUMEAUX_EN[dest.slug] ? {
        languages: {
          'fr-FR':     `${BASE}/${dest.slug}`,
          'en':        `${BASE}${JUMEAUX_EN[dest.slug]}`,
          'x-default': `${BASE}/${dest.slug}`,
        },
      } : {}),
    },
    openGraph: {
      title: dest.metaTitle,
      description: dest.metaDesc,
      url: `${BASE}/${dest.slug}`,
      locale: 'fr_FR',
      siteName: 'Owise',
      images: [{ url: `${BASE}/brand_assets/hero-paris-night.webp`, width: 1920, height: 1080, alt: dest.title }],
    },
    twitter: {
      card: 'summary_large_image',
      title: dest.metaTitle,
      description: dest.metaDesc,
      images: [`${BASE}/brand_assets/hero-paris-night.webp`],
    },
  }
}

/**
 * Source unique des pages villes existantes.
 *
 * Le sitemap en tenait sa propre copie, recopiee a la main : elle comptait 37
 * entrees quand ce fichier en definissait 38, et la page ajoutee le 2026-09-21
 * (vtc-goussainville) n'y figurait pas. Toute liste separee finit par deriver —
 * on derive donc celle-ci de l'objet qui cree reellement les pages.
 */
export const DESTINATION_SLUGS = Object.keys(DESTINATIONS)

export function generateStaticParams() {
  return DESTINATION_SLUGS.map(slug => ({ destination: slug }))
}

export const revalidate = 3600

export default async function DestinationPage({ params }: { params: Promise<{ destination: string }> }) {
  const { destination } = await params
  if (!DESTINATIONS[destination]) notFound()

  const admin = createAdminClient()
  const [{ data: tarifs }, { data: zones }, { data: grille }, { data: tarifParams }] = await Promise.all([
    admin.from('tarifs').select('*')   /* '*' et pas une liste : voir la note dans tarification.ts */,
    admin.from('zones').select('id,code,type,prefixes_postaux').neq('code', 'HORS').eq('active', true),
    admin.from('grilles_tarifaires').select(COLONNES_GRILLE),
    chargerParametres(admin).then(d => ({ data: d })),
  ])
  const avis = await lireAvis(admin)
  // Les montants des textes sont calcules ici, sur les memes donnees que les tableaux.
  const dest = remplirPrixPartout(DESTINATIONS[destination], await contextePrix())

  const BASE = 'https://www.owise.fr'

  // Extraire le prix numérique depuis dest.prix (ex: "dès 59€ vers CDG" → "59")
  const prixMatch = dest.prix.match(/(\d+)/)
  const prixNum = prixMatch ? prixMatch[1] : null

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': ['LocalBusiness', 'TaxiService'],
    // Image, adresse, position et téléphone viennent de la définition unique :
    // sans eux, ces 38 pages déclaraient une entreprise sans lieu ni visage.
    ...IDENTITE_OWISE,
    description: dest.metaDesc,
    url: `${BASE}/${dest.slug}`,
    areaServed: dest.zones && dest.zones.length > 0
      ? dest.zones.map(z => ({ '@type': 'City', name: z.nom, postalCode: z.cp }))
      : [{ '@type': 'City', name: communeDepuisTitre(dest.title) }],
    makesOffer: {
      '@type': 'Offer',
      priceCurrency: 'EUR',
      description: dest.prix,
      name: dest.title,
      ...(prixNum ? { price: prixNum, priceSpecification: { '@type': 'PriceSpecification', price: prixNum, priceCurrency: 'EUR', description: `Tarif fixe ${dest.title}` } } : {}),
    },
    potentialAction: {
      '@type': 'ReserveAction',
      target: { '@type': 'EntryPoint', urlTemplate: `${BASE}/reserver` },
    },
    aggregateRating: ficheAvis(avis.nombre, avis.note),
  }

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Accueil', item: BASE },
      { '@type': 'ListItem', position: 2, name: dest.title, item: `${BASE}/${dest.slug}` },
    ],
  }

  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: dest.faq.map(f => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  }

  /* La page affiche-t-elle au moins UN prix chiffré au départ de la ville ?
     Mêmes conditions et même calcul que les deux tableaux plus bas (« Tarifs
     fixes au départ de… », « Transferts aéroports au départ de… ») : une
     ligne sans forfait n'y montre pas de montant, elle ne compte donc pas.
     Si la réponse est non, le tableau générique de l'accueil reste : mieux
     vaut des prix depuis Paris que pas de prix du tout. */
  const aSesPropresPrix = !!dest.zoneCode && (
    (dest.tarifsDepuis ?? []).some(t => prixEntreZones(grille ?? [], zones ?? [], dest.zoneCode!, t.zone) !== null) ||
    (dest.aeroports ?? []).some(a => !!a.zone && prixEntreZones(grille ?? [], zones ?? [], dest.zoneCode!, a.zone) !== null)
  )

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd) }} />
      {/* Bandeau SEO discret au-dessus du hero */}
      <div className="ed-bandeau-fil" style={{
        position: 'fixed', top: 0, left: 0, right: 0, zIndex: 2000,
        background: 'var(--ed-bandeau)', borderBottom: '1px solid rgba(var(--ed-accent-bandeau-rvb),.15)',
        padding: '8px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        backdropFilter: 'blur(12px)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span className="fil-titre" style={{ fontSize: 12, color: 'rgba(var(--ed-accent-bandeau-rvb),.8)', letterSpacing: '.12em', textTransform: 'uppercase' }}>
            {chauffeurPrive(dest.title)}
          </span>
          {/* .52 et non .35 — mesuré le 2026-11-13. Sur le fond du bandeau
              (#0E0B08 une fois composé), 35 % d'opacité donnent 2,95 pour
              4,5 exigés ; 52 % donnent 5,22. Le point reste discret : c'est
              sa TAILLE, 11 px, et non sa pâleur, qui en fait un séparateur.
              Le texte voisin est à 50 % et passe déjà, à 4,90. */}
          <span className="fil-info" style={{ fontSize: 12, color: 'rgba(var(--ed-sur-sombre-rvb),.52)' }}>·</span>
          <span className="fil-info" style={{ fontSize: 12, color: 'rgba(var(--ed-sur-sombre-rvb),.5)' }}>{dest.prix} · {dest.duree}</span>
        </div>
        <Link href="/" style={{ fontSize: 12, color: 'rgba(var(--ed-accent-bandeau-rvb),.7)', textDecoration: 'none', letterSpacing: '.08em', whiteSpace: 'nowrap', flexShrink: 0, marginLeft: 12, display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>
          ← Accueil
        </Link>
      </div>

      {/* La porte anglaise la plus précise que cette page puisse offrir : son
          jumeau quand il existe, la réservation anglaise sinon. `JUMEAUX_EN`
          est déjà la source dont dérivent le `hreflang` plus haut et le
          sitemap — on ne recopie pas une deuxième liste. Jusqu'au 2026-11-06
          ce jumeau n'était déclaré qu'à Google, jamais montré au visiteur. */}
      {/* `palette="a"` — LES 39 PAGES VILLES REJOIGNENT LE RESTE DU SITE.

          Mesure du 2026-11-13, page par page : owise.fr portait DEUX
          identites visuelles. L'accueil, /reserver, /faq, /blog, /en/book
          et /mise-a-disposition etaient en terracotta #E8713C sur fond
          brun sombre ; les 39 pages villes, en or #C9A84C sur creme. Un
          visiteur qui cliquait « VTC Chantilly » depuis l'accueil changeait
          de site. Arbitrage de l'exploitant, qui avait demande de
          travailler « la charte graphique, la coherence » : tout en
          terracotta sombre.

          Ce seul mot suffit, et c'est voulu : `.vt-palette-a` entre dans
          le document, et `html:has(.vt-palette-a)` — ligne 1947 de
          vitrine.css — redefinit aussi les jetons `--ed-*`. Les deux
          sections editoriales de cette page sont des FRERES de ce
          composant, hors de `.vt` ; elles lisent ces jetons depuis
          `<html>` et suivent donc le changement. Sans cette portee, la
          page serait sombre en haut et creme en bas.

          Benefice mesure en plus de la coherence : l'or sur creme
          plafonnait a 2,29 de contraste, tres en dessous des 4,5 exiges,
          sur les pages qui travaillent le referencement. Le terracotta sur
          fond sombre passe. */}
      {/* ── LE LOCAL D'ABORD (lot B, 2026-12-09) ─────────────────────────
          Mesuré à l'étape 1788813 sur /vtc-chantilly, téléphone 390 px :
          23,2 écrans, et tout ce que la page dit de Chantilly (6 757 px)
          commençait à 11 810 px — APRÈS le pied de page, qui finissait à
          11 738. Le visiteur venu chercher Chantilly lisait d'abord six
          parties identiques sur les 40 pages.

          Rien n'est réécrit : les mêmes blocs, déplacés.
            · `apresHero` — l'intro, prix, durée, guide, communes, tarifs
              au départ de la ville, aéroports, prestations sur devis :
              juste sous le hero, avant les services.
            · `faq` — la FAQ de la ville, à la place de la FAQ générique.
              C'est elle que décrit le balisage `FAQPage` plus haut ; la
              générique n'y figurait pas.
            · `sansAvis` + `avantPied` — un seul bloc d'avis, celui de la
              page (note et nombre lus dans le même compteur que le
              balisage), puis le maillage, AVANT le pied. Plus rien après.
            · `sansTarifs` — le tableau générique Paris → CDG/Orly/Beauvais
              ne disparaît que si la page affiche déjà ses propres prix
              (voir `aSesPropresPrix`). */}
      <VitrineBody tarifs={tarifs ?? []} zones={zones ?? []} grille={grille ?? []} params={paramsPourNavigateur(tarifParams)} heroTitle={chauffeurPrive(dest.h1)} lieuDestination={dest.lieuDestination} lienAnglais={JUMEAUX_EN[dest.slug] ?? '/en/book'} palette="a"
        sansTarifs={aSesPropresPrix}
        sansAvis
        apresHero={
      <>
      {/* Section intro SEO */}
      {/* Le titre de ce bloc répétait mot pour mot le h1 du haut de page
          (« Chauffeur privé Chantilly » deux fois de suite, 2026-12-09).
          `bloc-local` : le dernier enfant perd sa marge basse, sinon 48 px
          s'ajoutaient aux 60 px de remplissage (108 px vides mesurés). */}
      <section className="ed-section ed-claire bloc-local" style={{ background: 'var(--ed-fond-editorial)', padding: '60px 24px', maxWidth: 860, margin: '0 auto' }}>
        <h2 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: 38, fontWeight: 500, color: 'var(--ed-titre-2)', marginBottom: 16, lineHeight: 1.1 }}>
          Prix, durée et infos pratiques
        </h2>
        <p style={{ fontSize: 16, color: 'var(--ed-texte)', lineHeight: 1.8, marginBottom: 32, maxWidth: 680 }}>
          {chauffeurPrive(dest.intro)}
        </p>
        {/* `auto-fit` avec un minimum de 160px, et non `repeat(3, 1fr)`.
            `1fr` vaut `minmax(auto, 1fr)` : une colonne ne peut pas devenir
            plus étroite que son contenu minimal. Mesuré le 2026-10-21 à
            320 px — le conteneur fait 272 px, mais les trois colonnes en
            réclamaient 122,3 + 134,6 + 118,0, plus deux espacements. La
            grille s'élargissait donc au lieu de se replier, et la troisième
            fiche s'arrêtait à 431 px pour une vue de 320.

            `repeat(3, minmax(0, 1fr))` a d'abord été essayé, puis écarté :
            il supprime bien le débordement, mais il IMPOSE trois colonnes.
            À 320 px elles ne font que 80 px, et le rendu — regardé, pas
            seulement mesuré — casse les mots en plein milieu
            (« Beau/vais », « berli/ne », « dep/uis ») et rogne deux
            étiquettes sur trois. Aucun texte n'est perdu, mais plus rien
            n'est lisible : on aurait échangé un débordement invisible
            contre un tarif illisible.

            `auto-fit` laisse la grille choisir SON nombre de colonnes.
            Mesuré le 2026-10-21 : 1 colonne à 320 et 360, 2 à 390 et 430,
            et surtout des fiches de 229 px à 768 et 260 px à 1280 —
            exactement les largeurs d'avant. Le rendu desktop est donc
            inchangé, et aucun mot n'est brisé à aucune largeur. */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 16, marginBottom: 48 }}>
          {[
            { label: 'Prix', value: dest.prix },
            { label: 'Durée estimée', value: dest.duree },
            { label: 'Disponibilité', value: '24h/24 · 7j/7' },
          ].map((stat, i) => (
            <div key={i} style={{ background: 'var(--ed-carte-2)', borderRadius: 12, padding: '20px 18px' }}>
              <div style={{ fontSize: 12, letterSpacing: '.2em', textTransform: 'uppercase', color: 'var(--ed-texte-3)', marginBottom: 6 }}>{stat.label}</div>
              {/* `break-word` et non `anywhere` : il ne coupe un mot que si
                  celui-ci ne tient pas, là où `anywhere` coupe dès que c'est
                  possible. Le retour à la ligne ordinaire passe en premier. */}
              <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--ed-titre-2)', overflowWrap: 'break-word' }}>{stat.value}</div>
            </div>
          ))}
        </div>

        {/* ── Ce que seule cette page peut dire ───────────────────────────
            Bloc conditionnel : une page sans `guide` s'affiche comme avant. */}
        {dest.guide && dest.guide.length > 0 && (
          <div style={{ display: 'grid', gap: 28, marginBottom: 48 }}>
            {dest.guide.map((g, i) => (
              <div key={i}>
                <h3 style={{ fontFamily: "'DM Sans', sans-serif", fontSize: 22, fontWeight: 700, color: 'var(--ed-titre-2)', marginBottom: 10 }}>
                  {g.titre}
                </h3>
                <p style={{ fontSize: 16, color: 'var(--ed-texte)', lineHeight: 1.8, maxWidth: 680 }}>{chauffeurPrive(g.texte)}</p>
              </div>
            ))}
          </div>
        )}

        {/* Grille zones desservies */}
        {dest.zones && dest.zones.length > 0 && (
          <>
            <h3 style={{ fontFamily: "'DM Sans', sans-serif", fontSize: 22, fontWeight: 700, color: 'var(--ed-titre-2)', marginBottom: 16 }}>
              Communes desservies
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 8, marginBottom: 48 }}>
              {dest.zones.map((z, i) => {
                const lienSlug = NOM_VERS_SLUG[z.nom]
                const hasLink = lienSlug && lienSlug !== dest.slug
                const inner = (
                  <>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: hasLink ? 'var(--ed-accent)' : 'var(--ed-titre-2)' }}>{z.nom}</div>
                      <div style={{ fontSize: 12, color: 'var(--ed-texte-3)', marginTop: 1 }}>{z.cp}</div>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--ed-accent)', fontWeight: 600, fontFamily: 'monospace' }}>{z.km === 0 ? 'centre' : `${z.km} km`}</div>
                  </>
                )
                return hasLink
                  ? <Link key={i} href={`/${lienSlug}`} style={{ background: 'var(--ed-carte-2)', borderRadius: 8, padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', textDecoration: 'none', border: '1px solid rgba(var(--ed-accent-rvb),.18)' }}>{inner}</Link>
                  : <div key={i} style={{ background: 'var(--ed-carte-2)', borderRadius: 8, padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>{inner}</div>
              })}
            </div>
          </>
        )}

        {/* ── Tarifs lus dans la grille ────────────────────────────────────
            Aucun montant n'est écrit dans le code de cette page : chaque
            ligne interroge la grille au rendu. Une liaison sans forfait
            affiche « calculé selon le trajet » plutôt qu'un chiffre inventé.
            Bloc conditionnel : les 38 pages existantes ne le déclarent pas. */}
        {dest.zoneCode && dest.tarifsDepuis && dest.tarifsDepuis.length > 0 && (() => {
          const lignes = dest.tarifsDepuis
            .map(t => ({ libelle: t.libelle, prix: prixEntreZones(grille ?? [], zones ?? [], dest.zoneCode!, t.zone) }))
            .filter(l => l.prix !== null)
          if (lignes.length === 0) return null
          return (
            <>
              <h3 style={{ fontFamily: "'DM Sans', sans-serif", fontSize: 22, fontWeight: 700, color: 'var(--ed-titre-2)', marginBottom: 8 }}>
                Tarifs fixes au départ de {dest.depuis ?? 'Paris'}
              </h3>
              <p style={{ fontSize: 13, color: 'var(--ed-texte)', marginBottom: 16, lineHeight: 1.7 }}>
                Prix pour la voiture entière, dans les deux sens. Berline ; les catégories
                Premium et Van sont affichées au moment de la réservation.
              </p>
              <div style={{ marginBottom: 20, border: '1px solid rgba(var(--ed-filet-2-rvb),.06)', borderRadius: 10, overflow: 'hidden' }}>
                {lignes.map((l, i) => (
                  <div key={i} style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    gap: 12, padding: '12px 16px',
                    background: i % 2 === 0 ? 'var(--ed-carte-2)' : 'var(--ed-rang-alt)',
                  }}>
                    <span style={{ fontSize: 13, color: 'var(--ed-titre-2)' }}>{chauffeurPrive(l.libelle)}</span>
                    <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--ed-accent)', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                      {l.prix} €
                    </span>
                  </div>
                ))}
              </div>
              <p style={{ fontSize: 13, color: 'var(--ed-texte)', marginBottom: 48, lineHeight: 1.7 }}>
                Une adresse qui ne figure pas dans ce tableau ? Le prix est calculé à
                l&apos;adresse exacte sur la page de réservation, avant toute validation.
              </p>
            </>
          )
        })()}

        {/* ── Transferts aéroports ───────────────────────────────────────── */}
        {dest.aeroports && dest.aeroports.length > 0 && dest.zoneCode && (
          <>
            <h3 style={{ fontFamily: "'DM Sans', sans-serif", fontSize: 22, fontWeight: 700, color: 'var(--ed-titre-2)', marginBottom: 20 }}>
              Transferts aéroports au départ de {dest.depuis ?? 'Paris'}
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12, marginBottom: 48 }}>
              {dest.aeroports.map((a, i) => {
                const prix = a.zone ? prixEntreZones(grille ?? [], zones ?? [], dest.zoneCode!, a.zone) : null
                return (
                  <div key={i} style={{ background: 'var(--ed-carte-2)', borderRadius: 10, padding: '16px 18px', border: '1px solid rgba(var(--ed-accent-rvb),.18)' }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--ed-titre-2)', marginBottom: 4 }}>{a.nom}</div>
                    <div style={prix !== null
                      ? { fontSize: 14, fontWeight: 700, color: 'var(--ed-accent)', fontFamily: 'monospace', marginBottom: 8 }
                      /* Sans forfait, ce n'est pas un montant : la police des
                         chiffres ferait passer une phrase pour un prix. */
                      : { fontSize: 13, fontStyle: 'italic', color: 'var(--ed-accent-sourd)', marginBottom: 8 }}>
                      {prix !== null ? `${prix} €` : 'prix calculé selon le trajet'}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--ed-texte)', lineHeight: 1.65 }}>{chauffeurPrive(a.note)}</div>
                  </div>
                )
              })}
            </div>
            {/* Le prix de l'accueil en pancarte est lu dans les réglages : il a
                changé une fois sans que les textes suivent. */}
            {tarifParams?.supplement_panneau_actif && tarifParams?.supplement_panneau_prix != null && (
              <p style={{ fontSize: 13, color: 'var(--ed-texte)', marginTop: -32, marginBottom: 48, lineHeight: 1.7 }}>
                Accueil avec pancarte au nom du passager : option à {tarifParams.supplement_panneau_prix}{' '}€.
              </p>
            )}
          </>
        )}

        {/* ── Prestations sur devis ──────────────────────────────────────── */}
        {dest.surDevis && dest.surDevis.length > 0 && (
          <>
            <h3 style={{ fontFamily: "'DM Sans', sans-serif", fontSize: 22, fontWeight: 700, color: 'var(--ed-titre-2)', marginBottom: 8 }}>
              Sur devis : mise à disposition, circuits, déplacements professionnels
            </h3>
            <p style={{ fontSize: 13, color: 'var(--ed-texte)', marginBottom: 20, lineHeight: 1.7 }}>
              Ces prestations ne se réservent pas en ligne : elles dépendent de votre
              programme, et le prix est établi au cas par cas.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12, marginBottom: 20 }}>
              {dest.surDevis.map((p, i) => (
                <div key={i} style={{ background: 'var(--ed-carte-2)', borderRadius: 10, padding: '16px 18px' }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--ed-titre-2)', marginBottom: 6 }}>{chauffeurPrive(p.titre)}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--ed-texte)', lineHeight: 1.65 }}>{chauffeurPrive(p.texte)}</div>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 14, marginBottom: 48 }}>
              <a href={lienDevis('fr')} style={{
                display: 'inline-block', background: 'var(--ed-accent-fond)', color: 'var(--ed-sur-accent)',
                textDecoration: 'none', padding: '12px 24px', borderRadius: 8,
                fontSize: 14, fontWeight: 600,
              }}>
                Demander un devis personnalisé
              </a>
              <span style={{ fontSize: 13, color: 'var(--ed-texte)' }}>
                ou par téléphone au{' '}
                <a href={`tel:${IDENTITE_OWISE.telephone}`} style={{ color: 'var(--ed-accent)', textDecoration: 'none', fontWeight: 600 }}>
                  {telephoneLisible(IDENTITE_OWISE.telephone)}
                </a>
              </span>
            </div>
          </>
        )}

      </section>
      </>
        }
        faq={
      <section id="faq" className="ed-section ed-claire" style={{ background: 'var(--ed-fond-editorial)', padding: '60px 24px', maxWidth: 860, margin: '0 auto' }}>
        {/* FAQ */}
        <h2 style={{ fontFamily: "'DM Sans', sans-serif", fontSize: 22, fontWeight: 700, color: 'var(--ed-titre-2)', marginBottom: 24 }}>
          Questions fréquentes
        </h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {dest.faq.map((item, i) => (
            <div key={i} style={{ background: 'var(--ed-carte-2)', borderRadius: 10, padding: '18px 20px' }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ed-titre-2)', marginBottom: 6 }}>{chauffeurPrive(item.q)}</div>
              <div style={{ fontSize: 13, color: 'var(--ed-texte)', lineHeight: 1.7 }}>{chauffeurPrive(item.a)}</div>
            </div>
          ))}
        </div>

      </section>
        }
        avantPied={
      <>
      {/* Avis clients */}
      <section className="ed-section ed-sombre" style={{ background: 'var(--ed-fond-sombre)', padding: '56px 24px' }}>
        <div style={{ maxWidth: 860, margin: '0 auto', textAlign: 'center' }}>
          <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--ed-accent-sur-sombre)', marginBottom: 12 }}>
            Avis clients
          </div>
          <h2 style={{ fontFamily: 'var(--font-cormorant, Georgia), serif', fontSize: 34, fontWeight: 500, color: 'var(--ed-sur-sombre)', margin: '0 0 8px' }}>
            Ils nous font confiance
          </h2>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 40 }}>
            <span style={{ fontSize: 22, letterSpacing: 2, color: 'var(--ed-accent-sur-sombre)' }}>★★★★★</span>
            <span style={{ fontSize: 14, color: 'var(--ed-texte-sur-sombre)' }}>
              {/* Note et nombre d'avis viennent du meme compteur que le
                  balisage structure : trois chiffres differents cohabitaient
                  sur le site (4 ici, 5 sur /reserver, 7 en donnees). */}
              <span style={{ color: 'var(--ed-sur-sombre)', fontWeight: 600 }}>{avis.note} / 5</span>
              {` · ${avis.nombre} avis Google vérifiés`}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', justifyContent: 'center', marginBottom: 40 }}>
            {[
              { text: 'Service de transport très professionnel, ponctuel et sérieux. Tout s\'est très bien passé du début à la fin. Je recommande sans hésiter !', auteur: 'Nabila B.' },
              { text: 'Très bonne prestation, chauffeur ponctuel et serviable.', auteur: 'Joëlle P.' },
              { text: 'Excellentes prestations. Ponctualité. À recommander.', auteur: 'Michèle M.' },
              { text: 'Impeccable, un service au top.', auteur: 'Khacim D.' },
            ].map((avis, i) => (
              <div key={i} style={{
                background: 'var(--ed-carte-sombre)', borderRadius: 12, padding: '22px 24px',
                border: '1px solid rgba(var(--ed-accent-sur-sombre-rvb),.1)',
                maxWidth: 260, textAlign: 'left', flex: '1 1 220px',
              }}>
                <div style={{ fontSize: 14, color: 'var(--ed-accent-sur-sombre)', marginBottom: 10, letterSpacing: 1 }}>★★★★★</div>
                <p style={{ fontSize: 13, color: 'var(--ed-sur-sombre)', lineHeight: 1.7, margin: '0 0 14px' }}>&ldquo;{avis.text}&rdquo;</p>
                <div style={{ fontSize: 12, color: 'var(--ed-texte-sur-sombre)' }}>{avis.auteur} · Google</div>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <a
              href="https://g.page/r/CY0-ORyXWwpXEAE/review"
              target="_blank" rel="noopener noreferrer"
              style={{
                display: 'inline-block', background: 'var(--ed-accent-fond)', color: 'var(--ed-sur-accent)',
                textDecoration: 'none', padding: '12px 28px', borderRadius: 8,
                fontSize: 13, fontWeight: 700,
              }}
            >
              Laisser un avis →
            </a>
            <a
              href="https://www.google.com/maps/search/?api=1&query=Owise+VTC"
              target="_blank" rel="noopener noreferrer"
              style={{
                display: 'inline-block', background: 'transparent', color: 'var(--ed-sur-sombre)',
                textDecoration: 'none', padding: '12px 28px', borderRadius: 8,
                fontSize: 13, fontWeight: 500,
                border: '1px solid rgba(var(--ed-sur-sombre-rvb),.15)',
              }}
            >
              Voir tous les avis
            </a>
          </div>
        </div>
      </section>

      <section className="ed-section ed-claire" style={{ background: 'var(--ed-fond-editorial)', padding: '60px 24px', maxWidth: 860, margin: '0 auto' }}>
        {/* Maillage interne — autres destinations */}
        <h2 style={{ fontFamily: "'DM Sans', sans-serif", fontSize: 22, fontWeight: 700, color: 'var(--ed-titre-2)', marginTop: 0, marginBottom: 20 }}>
          Autres destinations desservies
        </h2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          {Object.values(DESTINATIONS).filter(d => d.slug !== dest.slug).map(d => (
            <Link key={d.slug} href={`/${d.slug}`} style={{ fontSize: 13, color: 'var(--ed-titre-2)', background: 'var(--ed-carte-2)', borderRadius: 8, padding: '10px 16px', textDecoration: 'none', border: '1px solid rgba(var(--ed-filet-2-rvb),.06)' }}>
              {libelleLien(d.title)} →
            </Link>
          ))}
        </div>
      </section>
      </>
        }
      />
    </>
  )
}
