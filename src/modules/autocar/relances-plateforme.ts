/**
 * Module AUTOCAR — les relances automatiques de la plateforme de mise en relation.
 *
 * Ce fichier n'ENVOIE rien et ne lit aucune base : à partir d'une photographie
 * des demandes, sollicitations, prix à confirmer et commissions, il dit quelles
 * relances sont dues AUJOURD'HUI. L'appelant (le cron) envoie, puis note la clé
 * dans autocar_relances_envoyees : une clé présente ne repart jamais.
 *
 * Toutes les dates sont des jours civils AAAA-MM-JJ à l'heure de Paris, calculés
 * par l'appelant (heure.ts) : ce module ne lit jamais l'horloge.
 *
 * Les relances (et pourquoi) :
 *  - soll:<id>:rappel      autocariste sollicité par e-mail, sans réponse le lendemain ;
 *  - conf:<offre>:rappel   prix donné par téléphone, pas confirmé le lendemain
 *                          (le client ne le voit pas tant qu'il n'est pas confirmé) ;
 *  - dem:<id>:sans_offre   alerte exploitant : délai promis passé, aucune offre visible ;
 *  - dem:<id>:choix        client : une offre expire dans 2 jours ou moins ;
 *  - voy:<com>:autocariste / voy:<com>:client
 *                          après le retour : « le voyage a-t-il eu lieu ? »
 *                          (sans réponse, il est réputé réalisé au bout du délai tacite) ;
 *  - veil:<offre>:demande  J-3 (ou dès l'acceptation si plus tard) : l'autocariste choisi est
 *                          invité à donner conducteur, immatriculation, numéro du jour ;
 *  - veil:<offre>:rappel   J-2 : rappel, s'il n'a toujours rien donné ;
 *  - veil:<offre>:alerte   J-1 et jour J : alerte exploitant, s'il n'a toujours rien donné ;
 *  - veil:<offre>:client   J-1 et jour J : le client reçoit ces informations ;
 *  - com:<id>:r1           commission échue impayée : rappel le lendemain de l'échéance ;
 *  - com:<id>:r2 + com:<id>:alerte
 *                          15 jours après l'échéance : second rappel, et alerte exploitant.
 */

export type DestinataireRelance = 'client' | 'autocariste' | 'exploitant'

export type TypeRelance =
  | 'sollicitation_sans_reponse'
  | 'prix_a_confirmer'
  | 'demande_sans_offre'
  | 'offre_bientot_expiree'
  | 'voyage_a_declarer'
  | 'voyage_a_declarer_dernier'
  | 'commission_impayee'
  | 'commission_impayee_second'
  | 'commission_impayee_alerte'
  | 'infos_voyage_demande'
  | 'infos_voyage_rappel'
  | 'infos_voyage_alerte'
  | 'infos_voyage_client'

export type Relance = { cle: string; type: TypeRelance; destinataire: DestinataireRelance; cible: string }

export type PhotoRelances = {
  aujourdhui: string
  /** Jours de silence après le retour avant que le voyage soit réputé réalisé (réglage). */
  confirmationTaciteJours: number
  demandes: {
    id: string
    etat: string
    creeLe: string
    jourDepart: string
    /** Délai de réponse annoncé au client, en heures (24 ou 48). */
    delaiHeures: number
    /** Validités des offres VISIBLES par le client (confirmées), non retirées ni refusées. */
    validitesOffresVisibles: string[]
  }[]
  sollicitations: { id: string; demandeId: string; canal: string; envoyeeLe: string; repondu: boolean }[]
  prixAConfirmer: { offreId: string; demandeId: string; saisiLe: string }[]
  commissions: {
    id: string
    jourRetour: string
    etat: string
    transporteurDit: string | null
    clientDit: string | null
    echeance: string | null
  }[]
  /** Offres ACCEPTÉES dont le départ approche : l'autocariste a-t-il donné conducteur et car ? */
  voyages: { offreId: string; jourDepart: string; infosDonnees: boolean }[]
  dejaEnvoyees: ReadonlySet<string>
}

/** Rappel d'une commission impayée, en jours après l'échéance. */
export const SECOND_RAPPEL_COMMISSION_JOURS = 15
/** Le client est prévenu quand une offre expire dans ce nombre de jours, ou moins. */
export const AVANT_EXPIRATION_JOURS = 2
/** Seconde relance de l'autocariste qui n'a pas déclaré son voyage, en jours après le
 *  retour. Les conditions autocaristes (art. 9) promettent « au plus tard le cinquième
 *  jour », avant que le silence rende la commission due au septième. */
export const RELANCE_VOYAGE_DERNIER_JOUR = 5

const JOUR = 86400000
const t = (j: string) => Date.UTC(Number(j.slice(0, 4)), Number(j.slice(5, 7)) - 1, Number(j.slice(8, 10)))
const ecart = (de: string, a: string) => Math.round((t(a) - t(de)) / JOUR)
const jourValide = (j: string) => /^\d{4}-\d{2}-\d{2}$/.test(j) && !Number.isNaN(t(j))

export function relancesDues(p: PhotoRelances): Relance[] {
  if (!jourValide(p.aujourdhui)) throw new Error(`jour invalide : ${p.aujourdhui}`)
  const auj = p.aujourdhui
  const dues: Relance[] = []
  const ajouter = (r: Relance) => { if (!p.dejaEnvoyees.has(r.cle)) dues.push(r) }

  const ouvertes = new Map(p.demandes.filter(d => d.etat === 'ouverte' && ecart(auj, d.jourDepart) > 0).map(d => [d.id, d]))

  for (const s of p.sollicitations) {
    if (s.canal !== 'email' || s.repondu || !ouvertes.has(s.demandeId)) continue
    if (ecart(s.envoyeeLe, auj) >= 1) ajouter({ cle: `soll:${s.id}:rappel`, type: 'sollicitation_sans_reponse', destinataire: 'autocariste', cible: s.id })
  }

  for (const c of p.prixAConfirmer) {
    if (!ouvertes.has(c.demandeId)) continue
    if (ecart(c.saisiLe, auj) >= 1) ajouter({ cle: `conf:${c.offreId}:rappel`, type: 'prix_a_confirmer', destinataire: 'autocariste', cible: c.offreId })
  }

  for (const d of ouvertes.values()) {
    const encore = d.validitesOffresVisibles.filter(v => ecart(auj, v) >= 0)
    if (encore.length === 0) {
      if (ecart(d.creeLe, auj) >= Math.ceil(d.delaiHeures / 24)) ajouter({ cle: `dem:${d.id}:sans_offre`, type: 'demande_sans_offre', destinataire: 'exploitant', cible: d.id })
    } else if (Math.min(...encore.map(v => ecart(auj, v))) <= AVANT_EXPIRATION_JOURS) {
      ajouter({ cle: `dem:${d.id}:choix`, type: 'offre_bientot_expiree', destinataire: 'client', cible: d.id })
    }
  }

  for (const c of p.commissions) {
    if (c.etat === 'payee' || c.etat === 'annulee' || c.etat === 'sans_objet') continue
    const apresRetour = ecart(c.jourRetour, auj)
    if (c.etat !== 'facturee' && apresRetour >= 1 && apresRetour < p.confirmationTaciteJours) {
      if (!c.transporteurDit) ajouter({ cle: `voy:${c.id}:autocariste`, type: 'voyage_a_declarer', destinataire: 'autocariste', cible: c.id })
      if (!c.clientDit) ajouter({ cle: `voy:${c.id}:client`, type: 'voyage_a_declarer', destinataire: 'client', cible: c.id })
      /* L'article 9 promet une SECONDE relance de l'autocariste, au plus tard le
         cinquieme jour, avant que son silence rende la commission due au septieme.
         Une cle ne part qu'une fois : il en faut donc une deuxieme, distincte. */
      if (!c.transporteurDit && apresRetour >= RELANCE_VOYAGE_DERNIER_JOUR) {
        ajouter({ cle: `voy:${c.id}:autocariste-dernier`, type: 'voyage_a_declarer_dernier', destinataire: 'autocariste', cible: c.id })
      }
    }
    if (c.etat === 'facturee' && c.echeance) {
      const retard = ecart(c.echeance, auj)
      if (retard >= SECOND_RAPPEL_COMMISSION_JOURS) {
        ajouter({ cle: `com:${c.id}:r2`, type: 'commission_impayee_second', destinataire: 'autocariste', cible: c.id })
        ajouter({ cle: `com:${c.id}:alerte`, type: 'commission_impayee_alerte', destinataire: 'exploitant', cible: c.id })
      } else if (retard >= 1) {
        ajouter({ cle: `com:${c.id}:r1`, type: 'commission_impayee', destinataire: 'autocariste', cible: c.id })
      }
    }
  }
  for (const v of p.voyages) {
    const avant = ecart(auj, v.jourDepart)
    if (avant < 0 || avant > 3) continue
    const demande = `veil:${v.offreId}:demande`
    if (v.infosDonnees) {
      if (avant <= 1) ajouter({ cle: `veil:${v.offreId}:client`, type: 'infos_voyage_client', destinataire: 'client', cible: v.offreId })
      continue
    }
    /* Une étape à la fois : le rappel et l'alerte supposent que l'invitation est partie un jour précédent. */
    if (!p.dejaEnvoyees.has(demande)) { ajouter({ cle: demande, type: 'infos_voyage_demande', destinataire: 'autocariste', cible: v.offreId }); continue }
    if (avant <= 1) ajouter({ cle: `veil:${v.offreId}:alerte`, type: 'infos_voyage_alerte', destinataire: 'exploitant', cible: v.offreId })
    else if (avant === 2) ajouter({ cle: `veil:${v.offreId}:rappel`, type: 'infos_voyage_rappel', destinataire: 'autocariste', cible: v.offreId })
  }
  return dues
}
