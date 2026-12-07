/**
 * RECONNAÎTRE UN ALLER-RETOUR PARMI DEUX COURSES
 *
 * POURQUOI CE MODULE EXISTE
 *
 * Un aller-retour n'est pas une entité dans cette base : ce sont DEUX lignes
 * de `courses`, créées à quelques secondes d'intervalle, l'une allant de A
 * vers B et l'autre de B vers A. Rien ne les relie — aucune colonne, aucune
 * clé.
 *
 * Conséquence, mesurée le 2026-12-07 sur un dossier réel : une confirmation
 * envoyée pour une seule des deux ne parle que de ce trajet-là. Le client
 * ignore que son retour est réservé, ou croit qu'il a été annulé. C'est
 * `envoyerConfirmationClient` qui sait présenter les deux en un seul message,
 * grâce à son paramètre `retour` — mais il faut encore lui trouver le retour.
 *
 * CE CODE EXISTAIT DÉJÀ, EN DOUBLE ET EN MOINS BIEN
 *
 * `scripts/renvoyer-confirmation.mts` portait cette logique en ligne. L'écran
 * d'administration, lui, ne l'avait pas du tout : le panneau « prévenir le
 * client » livré le même soir envoyait une confirmation borgne. Deux endroits,
 * deux comportements, et le plus utilisé était le mauvais. D'où ce module
 * unique, que les deux appellent.
 *
 * LA RÈGLE, ET POURQUOI ELLE EST STRICTE
 *
 * On n'apparie que si les adresses se correspondent en MIROIR : le départ de
 * l'une est l'arrivée de l'autre, et réciproquement. Deux courses du même
 * client le même jour vers des endroits différents ne sont pas un
 * aller-retour, et les confondre inventerait un trajet dans un message
 * destiné à un vrai client. Mieux vaut n'apparier personne que mentir.
 */

import type { createAdminClient } from './supabase/admin'

type Client = ReturnType<typeof createAdminClient>

/** Le strict nécessaire pour reconnaître le miroir. */
export type CoursePourAppariement = {
  id: string
  date_prevue: string
  adresse_depart: string
  adresse_arrivee: string
  passager_email?: string | null
  client_id?: string | null
  statut?: string | null
}

/** Ce que `envoyerConfirmationClient` attend dans son paramètre `retour`. */
export type Retour = {
  id: string
  datePrevue: string
  adresseArrivee: string
}

/**
 * Deux adresses désignent-elles le même endroit ?
 *
 * Comparaison tolérante à la casse et aux espaces de bord, et à rien de plus.
 * On ne normalise PAS « av. » en « avenue », on ne retire pas les accents : un
 * appariement trop généreux marierait deux adresses voisines mais distinctes,
 * et le client lirait un trajet qu'il n'a pas réservé.
 */
export function memeLieu(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

/**
 * `candidate` est-elle le retour de `aller` ?
 *
 * Quatre conditions, toutes nécessaires :
 *   · ce n'est pas la même ligne ;
 *   · elle est POSTÉRIEURE (un retour ne précède pas son aller) ;
 *   · le départ de l'une est l'arrivée de l'autre, dans les deux sens ;
 *   · elle n'est pas annulée — annoncer un retour annulé serait pire que
 *     n'en annoncer aucun.
 */
export function estLeRetourDe(
  aller: CoursePourAppariement,
  candidate: CoursePourAppariement,
): boolean {
  if (candidate.id === aller.id) return false
  if (new Date(candidate.date_prevue).getTime() <= new Date(aller.date_prevue).getTime()) return false
  if (candidate.statut === 'annulee') return false
  return memeLieu(candidate.adresse_depart, aller.adresse_arrivee)
      && memeLieu(candidate.adresse_arrivee, aller.adresse_depart)
}

/**
 * Parmi des candidates, le retour le plus PROCHE dans le temps.
 *
 * Le plus proche et non le premier trouvé : un client qui fait Creil → CDG en
 * décembre puis à nouveau en mars a deux retours possibles, et c'est celui de
 * décembre qui appartient à ce voyage.
 */
export function choisirRetour(
  aller: CoursePourAppariement,
  candidates: CoursePourAppariement[],
): Retour | null {
  const retours = candidates
    .filter(c => estLeRetourDe(aller, c))
    .sort((a, b) => new Date(a.date_prevue).getTime() - new Date(b.date_prevue).getTime())
  const r = retours[0]
  if (!r) return null
  return { id: r.id, datePrevue: r.date_prevue, adresseArrivee: r.adresse_arrivee }
}

/** Les colonnes à lire pour pouvoir apparier. */
export const CHAMPS_APPARIEMENT =
  'id, date_prevue, adresse_depart, adresse_arrivee, passager_email, client_id, statut'

/**
 * Cherche en base le retour d'une course, s'il existe.
 *
 * LES DEUX IDENTITÉS DU CLIENT, ET POURQUOI IL FAUT LES DEUX
 *
 * Une course porte soit un `client_id` (compte), soit un `passager_email`
 * (saisie libre) — et parfois les deux. Dans le dossier du 2026-12-07,
 * l'aller portait un compte ET une adresse, le retour seulement une adresse.
 * Chercher sur le seul `client_id` n'aurait rien trouvé ; chercher sur le seul
 * `passager_email` marchait par chance. On interroge donc sur les deux et on
 * réunit les résultats.
 *
 * Rend `null` dès qu'aucun miroir convaincant n'est trouvé — y compris quand
 * la course n'a ni compte ni adresse, cas où aucune recherche n'est possible.
 */
export async function trouverRetour(
  supabase: Client,
  aller: CoursePourAppariement,
  fenetreJours = 120,
): Promise<Retour | null> {
  const borneHaute = new Date(
    new Date(aller.date_prevue).getTime() + fenetreJours * 86_400_000,
  ).toISOString()

  const requetes: Array<Promise<{ data: unknown }>> = []

  if (aller.passager_email) {
    requetes.push(
      supabase.from('courses').select(CHAMPS_APPARIEMENT)
        .eq('passager_email', aller.passager_email)
        .gt('date_prevue', aller.date_prevue)
        .lt('date_prevue', borneHaute)
        .order('date_prevue', { ascending: true })
        .limit(10) as unknown as Promise<{ data: unknown }>,
    )
  }
  if (aller.client_id) {
    requetes.push(
      supabase.from('courses').select(CHAMPS_APPARIEMENT)
        .eq('client_id', aller.client_id)
        .gt('date_prevue', aller.date_prevue)
        .lt('date_prevue', borneHaute)
        .order('date_prevue', { ascending: true })
        .limit(10) as unknown as Promise<{ data: unknown }>,
    )
  }
  if (requetes.length === 0) return null

  const reponses = await Promise.all(requetes)
  const vues = new Set<string>()
  const candidates: CoursePourAppariement[] = []
  for (const r of reponses) {
    for (const c of (r.data as CoursePourAppariement[] | null) ?? []) {
      if (vues.has(c.id)) continue
      vues.add(c.id)
      candidates.push(c)
    }
  }
  return choisirRetour(aller, candidates)
}
