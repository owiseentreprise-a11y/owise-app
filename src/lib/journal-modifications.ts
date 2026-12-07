/**
 * ÉCRIRE AU JOURNAL DES MODIFICATIONS — SANS JAMAIS BLOQUER LE MÉTIER
 *
 * Deux principes, et ils comptent plus que le code qu'ils gouvernent.
 *
 * 1. UN JOURNAL NE DOIT JAMAIS FAIRE ÉCHOUER CE QU'IL OBSERVE.
 *    Si cette table manque, est pleine, ou refuse l'écriture, la modification
 *    de la course et l'envoi des avis doivent aboutir quand même. L'exploitant
 *    a un client au téléphone : il corrige une date, elle est corrigée. Perdre
 *    la trace est regrettable ; perdre la correction serait grave.
 *
 * 2. UN JOURNAL NE DOIT JAMAIS DIRE PLUS QUE CE QUI S'EST PASSÉ.
 *    `client_prevenu_le` n'est posé qu'après un envoi dont la fonction d'envoi
 *    a elle-même rendu `true`, et on enregistre l'adresse servie. Le dossier
 *    fondateur du 2026-12-07 est né de l'inverse : des envois comptés comme
 *    réussis alors qu'ils partaient vers `manuboob1@hotmail.fr`, une boîte qui
 *    n'existe pas. Un journal qui mentirait de la même façon serait pire que
 *    pas de journal du tout — on s'y fierait.
 *
 * La table est créée par `supabase/migrations/20261207000000_courses_modifications.sql`.
 * Tant qu'elle n'est pas appliquée, tout ici échoue en silence et l'écran
 * n'affiche simplement aucun historique.
 */

import type { createAdminClient } from './supabase/admin'
import type { Changement } from './modifications-course'

type Client = ReturnType<typeof createAdminClient>

/** Le code que PostgREST renvoie quand la table n'existe pas. */
const TABLE_ABSENTE = '42P01'

/**
 * Cette erreur dit-elle seulement « la migration n'est pas appliquée » ?
 *
 * Distinguer les deux comptes : une table absente est une situation normale et
 * attendue, qui ne doit rien écrire dans les journaux du serveur. Une erreur
 * d'un autre genre (droits, contrainte, réseau) est un vrai défaut qu'il faut
 * pouvoir lire quelque part.
 */
function estTableAbsente(erreur: { code?: string; message?: string } | null): boolean {
  if (!erreur) return false
  return erreur.code === TABLE_ABSENTE
    || /courses_modifications.*does not exist/i.test(erreur.message ?? '')
}

/**
 * Enregistre une modification. Rend l'identifiant de la ligne créée, ou `null`
 * si le journal n'a pas pu être écrit — l'appelant continue dans les deux cas.
 */
export async function journaliserModification(
  supabase: Client,
  courseId: string,
  changements: Changement[],
  par: string | null,
): Promise<string | null> {
  if (changements.length === 0) return null
  try {
    const { data, error } = await supabase
      .from('courses_modifications')
      .insert({ course_id: courseId, changements, par })
      .select('id')
      .single()
    if (error) {
      if (!estTableAbsente(error)) {
        console.error('[journaliserModification] écriture impossible :', error.message)
      }
      return null
    }
    return data?.id ?? null
  } catch (err) {
    console.error('[journaliserModification] exception :', err instanceof Error ? err.message : err)
    return null
  }
}

/**
 * Marque un avis comme réellement parti, avec l'adresse servie.
 *
 * À n'appeler QUE sur un envoi confirmé. `modificationId` vaut `null` quand le
 * journal n'était pas disponible : on ne fait alors rien, sans se plaindre.
 */
export async function marquerPrevenu(
  supabase: Client,
  modificationId: string | null,
  qui: 'client' | 'chauffeur',
  adresse: string,
): Promise<void> {
  if (!modificationId) return
  const maintenant = new Date().toISOString()
  const champs = qui === 'client'
    ? { client_prevenu_le: maintenant, client_prevenu_a: adresse }
    : { chauffeur_prevenu_le: maintenant, chauffeur_prevenu_a: adresse }
  try {
    const { error } = await supabase
      .from('courses_modifications')
      .update(champs)
      .eq('id', modificationId)
    if (error && !estTableAbsente(error)) {
      console.error('[marquerPrevenu] écriture impossible :', error.message)
    }
  } catch (err) {
    console.error('[marquerPrevenu] exception :', err instanceof Error ? err.message : err)
  }
}

export type LigneModification = {
  id: string
  modifiee_le: string
  changements: Changement[]
  client_prevenu_le: string | null
  client_prevenu_a: string | null
  chauffeur_prevenu_le: string | null
  chauffeur_prevenu_a: string | null
}

/**
 * L'historique d'une course, le plus récent d'abord. Tableau vide si le
 * journal n'existe pas : l'écran n'affiche alors pas de section « historique »
 * plutôt que d'afficher une erreur qui n'intéresse personne.
 */
export async function lireHistoriqueModifications(
  supabase: Client,
  courseId: string,
  limite = 10,
): Promise<LigneModification[]> {
  try {
    const { data, error } = await supabase
      .from('courses_modifications')
      .select('id, modifiee_le, changements, client_prevenu_le, client_prevenu_a, chauffeur_prevenu_le, chauffeur_prevenu_a')
      .eq('course_id', courseId)
      .order('modifiee_le', { ascending: false })
      .limit(limite)
    if (error) {
      if (!estTableAbsente(error)) {
        console.error('[lireHistoriqueModifications] lecture impossible :', error.message)
      }
      return []
    }
    return (data ?? []) as LigneModification[]
  } catch {
    return []
  }
}
