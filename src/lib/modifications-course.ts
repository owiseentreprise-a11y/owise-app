/**
 * CE QUI A CHANGÉ DANS UNE COURSE, ET QUI DOIT L'APPRENDRE
 *
 * POURQUOI CE MODULE EXISTE
 *
 * Le 2026-12-07, un client a écrit qu'il n'avait jamais reçu sa confirmation.
 * Son adresse e-mail comportait une faute de frappe — `manuboob1` au lieu de
 * `manubood1`. L'écran d'administration AFFICHAIT cette adresse, mais aucun
 * champ ne permettait de la corriger : il a fallu une requête à la main dans la
 * base. Puis ses deux dates ont changé. Puis elles ont changé une seconde fois.
 * À aucun moment le logiciel n'a proposé de prévenir le client, ni le chauffeur
 * déjà affecté, qui gardait dans son planning une date devenue fausse.
 *
 * Trois défauts, un seul dossier :
 *   1. un champ affiché mais non modifiable ;
 *   2. une modification qui ne prévient personne ;
 *   3. aucune trace de qui a été prévenu, ni quand.
 *
 * Ce module traite le premier point en servant de référence unique des champs
 * modifiables, et le deuxième en répondant à la seule question qui compte :
 * **ce changement-là mérite-t-il de déranger quelqu'un ?**
 *
 * CE QU'IL NE FAIT PAS
 *
 * Il n'écrit rien, n'envoie rien, ne lit aucune base. Il compare deux objets et
 * rend une liste. C'est ce qui le rend vérifiable par un contrôle sans réseau
 * ni base de données — `scripts/test-modifications-course.mts`.
 *
 * LE PIÈGE DE L'HEURE, DÉJÀ PAYÉ UNE FOIS
 *
 * `date_prevue` est un instant universel en base, mais l'exploitant saisit une
 * heure de Paris. Comparer la saisie brute à la valeur stockée annonce un
 * changement à chaque ouverture du formulaire, même sans rien toucher (c'est le
 * même piège qui faisait avancer les courses de deux heures en septembre 2026,
 * voir `instantDepuisSaisieParis`). Ici les deux côtés sont donc comparés comme
 * des instants : `Date.getTime()`, jamais des chaînes.
 */

import { dateCourse, heureCourse } from './heure'

/**
 * « mardi 15 décembre 2026 à 18:45 » — le mois en LETTRES, et c'est voulu.
 *
 * `dateHeureCourse` rend « 15/12/2026 18:45 », parfait pour un tableau dense.
 * Ici non : tout l'objet du message est de faire relire une date à quelqu'un.
 * Dans le dossier du 2026-12-07, le client lui-même a d'abord annoncé le 10
 * décembre et le 15 janvier, avant de corriger en 15 décembre et 12 janvier —
 * une inversion jour/mois que « 12/01 » rend invisible et que « 12 janvier »
 * rend impossible.
 */
function dateEnClair(valeur: string | Date): string {
  const jour = dateCourse(valeur, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  return `${jour} à ${heureCourse(valeur)}`
}

/** Les champs d'une course que l'exploitant peut modifier après création. */
export type ChampsModifiables = {
  date_prevue: string
  type_vehicule: string
  nb_passagers: number
  adresse_depart: string
  adresse_arrivee: string
  etapes: string[] | null
  num_vol_train: string | null
  terminal: string | null
  heure_arrivee_vol: string | null
  passager_prenom: string | null
  passager_nom: string | null
  passager_tel: string | null
  passager_email: string | null
}

export type NomDeChamp = keyof ChampsModifiables

/** Un changement constaté, déjà rédigé pour être lu par un humain. */
export type Changement = {
  champ: NomDeChamp
  /** Intitulé lisible, tel qu'il apparaîtra à l'écran et dans les e-mails. */
  libelle: string
  /** Valeur avant, rédigée. Chaîne vide quand le champ était absent. */
  avant: string
  /** Valeur après, rédigée. */
  apres: string
}

/**
 * Qui a besoin de savoir, champ par champ.
 *
 * Ce n'est pas une préférence de présentation, c'est une règle d'exploitation :
 *
 * · `client` — le client a réservé ce trajet-là. S'il change, sa confirmation
 *   est devenue fausse et il doit en recevoir une nouvelle. Le téléphone du
 *   passager n'en fait pas partie : c'est le client lui-même qui l'a donné.
 *
 * · `chauffeur` — le chauffeur affecté conduit avec ces informations dans son
 *   planning. Le vol, le terminal, le nom et le numéro du passager en font
 *   partie : il suit le vol et appelle le passager en arrivant.
 *
 * · aucun des deux — `passager_email` ne décrit pas le trajet. Il change
 *   pourtant tout : une adresse corrigée veut dire que le client n'a RIEN reçu
 *   jusqu'ici. C'est `emailCorrige()` qui porte ce cas, séparément.
 */
const DESTINATAIRES: Record<NomDeChamp, { client: boolean; chauffeur: boolean }> = {
  date_prevue:       { client: true,  chauffeur: true  },
  adresse_depart:    { client: true,  chauffeur: true  },
  adresse_arrivee:   { client: true,  chauffeur: true  },
  etapes:            { client: true,  chauffeur: true  },
  type_vehicule:     { client: true,  chauffeur: true  },
  nb_passagers:      { client: true,  chauffeur: true  },
  num_vol_train:     { client: false, chauffeur: true  },
  terminal:          { client: false, chauffeur: true  },
  heure_arrivee_vol: { client: false, chauffeur: true  },
  passager_prenom:   { client: false, chauffeur: true  },
  passager_nom:      { client: false, chauffeur: true  },
  passager_tel:      { client: false, chauffeur: true  },
  passager_email:    { client: false, chauffeur: false },
}

const LIBELLES: Record<NomDeChamp, string> = {
  date_prevue:       'Date et heure',
  type_vehicule:     'Véhicule',
  nb_passagers:      'Nombre de passagers',
  adresse_depart:    'Adresse de départ',
  adresse_arrivee:   'Adresse d’arrivée',
  etapes:            'Étapes en chemin',
  num_vol_train:     'Vol / train',
  terminal:          'Terminal / voie',
  heure_arrivee_vol: 'Heure d’arrivée du vol',
  passager_prenom:   'Prénom du passager',
  passager_nom:      'Nom du passager',
  passager_tel:      'Téléphone du passager',
  passager_email:    'Adresse e-mail du client',
}

/** Ordre d'affichage : du plus structurant au plus accessoire. */
const ORDRE: NomDeChamp[] = [
  'date_prevue', 'adresse_depart', 'adresse_arrivee', 'etapes',
  'type_vehicule', 'nb_passagers',
  'num_vol_train', 'heure_arrivee_vol', 'terminal',
  'passager_prenom', 'passager_nom', 'passager_tel', 'passager_email',
]

/**
 * Une valeur absente, quelle que soit la façon dont elle est absente.
 *
 * En base un champ vide vaut `null`. Dans un formulaire HTML il vaut `''`. Dans
 * un tableau vidé il vaut `[]`. Les trois disent la même chose, et les
 * confondre ferait annoncer « Vol : (vide) → (vide) » comme un changement.
 */
function estVide(v: unknown): boolean {
  if (v === null || v === undefined) return true
  if (typeof v === 'string') return v.trim() === ''
  if (Array.isArray(v)) return v.filter(e => typeof e === 'string' && e.trim()).length === 0
  return false
}

function texte(champ: NomDeChamp, v: unknown): string {
  if (estVide(v)) return ''
  if (champ === 'date_prevue') return dateEnClair(v as string)
  if (champ === 'etapes') {
    return (v as string[]).map(e => e.trim()).filter(Boolean).join(' · ')
  }
  if (champ === 'nb_passagers') {
    const n = Number(v)
    return `${n} passager${n > 1 ? 's' : ''}`
  }
  return String(v).trim()
}

/** Deux valeurs d'un même champ disent-elles la même chose ? */
function identiques(champ: NomDeChamp, a: unknown, b: unknown): boolean {
  if (estVide(a) && estVide(b)) return true
  if (estVide(a) !== estVide(b)) return false

  if (champ === 'date_prevue') {
    /* Des instants, jamais des chaînes : « 2026-12-15T17:45:00Z » et
       « 2026-12-15T17:45:00.000+00:00 » sont la même seconde.

       ET À LA MINUTE PRÈS, pas à la seconde. Le formulaire est un
       `datetime-local` : il ne sait ni lire ni écrire les secondes. Une date
       arrivée en base avec des secondes (import, reprise, script) était donc
       rabotée à la première sauvegarde, et la comparaison criait au
       changement — en affichant « jeudi 7 janvier 2027 à 13:18 → jeudi
       7 janvier 2027 à 13:18 », identique des deux côtés. Pire que laid : le
       registre inventait une modification, et l'application proposait de
       prévenir le client d'un changement qui n'avait pas eu lieu.
       Mesuré le 2026-12-08 sur une course d'essai. Les 39 courses réelles
       portaient toutes des secondes à zéro — le défaut était latent, pas
       encore survenu. On compare à la précision que l'écran sait exprimer :
       rien de réel ne peut se cacher sous la minute. */
    const ta = new Date(a as string).getTime()
    const tb = new Date(b as string).getTime()
    if (Number.isNaN(ta) || Number.isNaN(tb)) return String(a) === String(b)
    const MINUTE = 60_000
    return Math.floor(ta / MINUTE) === Math.floor(tb / MINUTE)
  }
  if (champ === 'etapes') {
    const na = (a as string[]).map(e => e.trim()).filter(Boolean)
    const nb = (b as string[]).map(e => e.trim()).filter(Boolean)
    return na.length === nb.length && na.every((e, i) => e === nb[i])
  }
  if (champ === 'nb_passagers') return Number(a) === Number(b)
  if (champ === 'passager_email') {
    /* Une adresse ne distingue pas la casse : « Manu@x.fr » et « manu@x.fr »
       sont la même boîte, et l'annoncer comme un changement enverrait une
       confirmation pour rien. */
    return String(a).trim().toLowerCase() === String(b).trim().toLowerCase()
  }
  return String(a).trim() === String(b).trim()
}

/**
 * Compare l'avant et l'après, et rend la liste rédigée de ce qui a changé.
 *
 * Les deux côtés peuvent être partiels : un champ absent des DEUX est ignoré,
 * un champ absent d'un seul côté est traité comme vide de ce côté-là. C'est
 * voulu — l'appelant passe l'objet qu'il a, sans avoir à le compléter.
 */
export function comparerCourse(
  avant: Partial<ChampsModifiables>,
  apres: Partial<ChampsModifiables>,
): Changement[] {
  const changements: Changement[] = []
  for (const champ of ORDRE) {
    const a = avant[champ]
    const b = apres[champ]
    if (a === undefined && b === undefined) continue
    if (identiques(champ, a, b)) continue
    changements.push({
      champ,
      libelle: LIBELLES[champ],
      avant: texte(champ, a),
      apres: texte(champ, b),
    })
  }
  return changements
}

/** Le client doit-il recevoir une nouvelle confirmation ? */
export function concerneLeClient(changements: Changement[]): boolean {
  return changements.some(c => DESTINATAIRES[c.champ].client)
}

/** Le chauffeur affecté doit-il être prévenu ? */
export function concerneLeChauffeur(changements: Changement[]): boolean {
  return changements.some(c => DESTINATAIRES[c.champ].chauffeur)
}

/**
 * L'adresse e-mail du client a-t-elle été corrigée ?
 *
 * Cas à part, et le plus important de tous : si l'adresse change, c'est que
 * les envois précédents sont partis dans le vide. Le client n'a donc pas
 * seulement besoin d'être prévenu du changement — il a besoin de recevoir sa
 * confirmation pour la PREMIÈRE fois. Rien d'autre dans la course n'a besoin
 * d'avoir bougé pour que cet envoi soit justifié.
 */
export function emailCorrige(changements: Changement[]): boolean {
  return changements.some(c => c.champ === 'passager_email' && c.apres !== '')
}

/**
 * Une phrase pour l'encart en tête de l'e-mail, dans la langue de tout le
 * monde. Pas de liste à puces ici : le corps de l'e-mail détaille déjà le
 * trajet, et le client doit surtout comprendre POURQUOI il reçoit ce message.
 */
export function phrasePourLeClient(changements: Changement[]): string {
  const concernes = changements.filter(c => DESTINATAIRES[c.champ].client)
  const quoi = concernes.map(c => c.libelle.toLowerCase())
  const debut = emailCorrige(changements) && concernes.length === 0
    ? 'Nous avons corrigé votre adresse e-mail : il est possible que nos précédents messages ne vous soient jamais parvenus. Voici votre réservation.'
    : `Votre réservation a été modifiée (${listeFr(quoi)}). Cette confirmation remplace la précédente.`
  return `${debut} Merci de vérifier les dates, les heures et les adresses ci-dessous, et de nous répondre si quelque chose ne correspond pas.`
}

/** Le même encart, pour le chauffeur : lui a besoin de la liste exacte. */
export function phrasePourLeChauffeur(changements: Changement[]): string {
  const concernes = changements.filter(c => DESTINATAIRES[c.champ].chauffeur)
  const quoi = concernes.map(c => c.libelle.toLowerCase())
  return `ATTENTION — cette course a été modifiée (${listeFr(quoi)}). Les informations ci-dessous remplacent celles qui vous ont été communiquées. Merci de mettre votre planning à jour.`
}

/** « a », « a et b », « a, b et c » — jamais « a, b, c ». */
export function listeFr(elements: string[]): string {
  const l = elements.filter(Boolean)
  if (l.length === 0) return 'aucun champ'
  if (l.length === 1) return l[0]
  return `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}`
}

/** Pour les tests et pour l'écran : la liste des champs modifiables. */
export const CHAMPS_MODIFIABLES = ORDRE
export const LIBELLE_DU_CHAMP = LIBELLES
