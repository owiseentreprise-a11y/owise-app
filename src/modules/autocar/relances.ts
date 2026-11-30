/**
 * Module AUTOCAR — le suivi d'un dossier, du devis envoyé au dernier paiement.
 *
 * Ce fichier ne ENVOIE rien : chaque jour, il dit quelles relances sont dues
 * pour un dossier (au client, ou une alerte à l'exploitant). L'envoi (e-mail,
 * WhatsApp, écran d'administration) appartient à l'appelant, qui note ensuite
 * le code de la relance dans le dossier pour ne jamais l'envoyer deux fois.
 *
 * Les délais vivent en base (autocar_relances) : l'exploitant les règle.
 * Toutes les dates sont des jours civils AAAA-MM-JJ, à l'heure de Paris
 * (lus par l'appelant via heure.ts).
 */
import { joursEntre } from './reglages'

/** Où en est le dossier. */
export type EtatDossier =
  | 'devis_envoye'      // devis envoyé, pas encore accepté
  | 'accepte'           // accepté, acompte attendu
  | 'acompte_paye'      // réservé, solde attendu
  | 'solde_paye'        // tout payé, voyage à venir
  | 'realise'           // voyage fait, rien de dû
  | 'supplements_dus'   // voyage fait, facture de suppléments impayée
  | 'clos'
  | 'expire'            // devis non accepté à temps
  | 'perdu'             // le client a dit non
  | 'annule'

/** La date qui sert de point de départ à une relance. */
export type Ancre = 'envoi' | 'expiration' | 'acceptation' | 'echeance_solde' | 'depart' | 'retour' | 'facture_supplements'

export type EtapeRelance = {
  code: string
  nom: string
  /** Relances d'une même famille : si plusieurs sont dues le même jour, seule la plus récente part. */
  famille: string
  ancre: Ancre
  /** Jours après l'ancre (négatif : avant). */
  decalage_jours: number
  destinataire: 'client' | 'exploitant'
  /** États du dossier dans lesquels la relance a un sens. */
  etats: EtatDossier[]
  /** Seulement pour un dossier d'au moins ce montant TTC (€). */
  montant_min_ttc: number | null
  /** Seulement si le client a ouvert son devis au moins ce nombre de fois. */
  ouvertures_min: number | null
  /** prive : particuliers et entreprises ; public : écoles, mairies, administrations. */
  clients: 'tous' | 'prive' | 'public'
  actif: boolean
  ordre: number
}

export type Dossier = {
  etat: EtatDossier
  envoyeLe: string
  valableJusquAu: string
  accepteLe: string | null
  jourSolde: string | null
  jourDepart: string
  jourRetour: string
  factureSupplementsLe: string | null
  totalTtcCentimes: number
  clientPublic: boolean
  /** Nombre de fois où le client a ouvert son devis. */
  ouvertures: number
  /** Codes des relances déjà envoyées ou sautées. */
  faites: string[]
}

export type RelanceDue = { code: string; nom: string; destinataire: 'client' | 'exploitant'; prevueLe: string }

export type PlanDuJour = {
  /** À envoyer aujourd'hui. */
  aEnvoyer: RelanceDue[]
  /** Dues, mais dépassées par une relance plus récente de la même famille : à noter comme faites, sans envoi. */
  aSauter: RelanceDue[]
  /** Le devis a dépassé sa date de validité sans être accepté. */
  expirer: boolean
}

export function normaliserRelances(brut: Record<string, unknown>[]): EtapeRelance[] {
  const n = (v: unknown) => (v === null || v === undefined || v === '' ? NaN : Number(v))
  return brut.map(x => ({
    code: String(x.code), nom: String(x.nom), famille: String(x.famille), ancre: x.ancre as Ancre,
    decalage_jours: n(x.decalage_jours), destinataire: x.destinataire as EtapeRelance['destinataire'],
    etats: ((x.etats as string[] | null) ?? []) as EtatDossier[],
    montant_min_ttc: x.montant_min_ttc == null ? null : n(x.montant_min_ttc),
    ouvertures_min: x.ouvertures_min == null ? null : n(x.ouvertures_min),
    clients: (x.clients ?? 'tous') as EtapeRelance['clients'], actif: x.actif !== false, ordre: n(x.ordre),
  })).sort((a, b) => a.ordre - b.ordre)
}

const ETATS: EtatDossier[] = ['devis_envoye', 'accepte', 'acompte_paye', 'solde_paye', 'realise', 'supplements_dus', 'clos', 'expire', 'perdu', 'annule']
const ANCRES: Ancre[] = ['envoi', 'expiration', 'acceptation', 'echeance_solde', 'depart', 'retour', 'facture_supplements']

/** Tout ce qui rendrait le suivi faux ou muet. */
export function problemesRelances(etapes: EtapeRelance[]): string[] {
  const pb: string[] = []
  const codes = new Set<string>()
  for (const e of etapes) {
    if (codes.has(e.code)) pb.push(`relance ${e.code} : code en double`)
    codes.add(e.code)
    if (!ANCRES.includes(e.ancre)) pb.push(`relance ${e.code} : ancre inconnue (${e.ancre})`)
    if (!Number.isInteger(e.decalage_jours)) pb.push(`relance ${e.code} : décalage invalide`)
    if (!e.etats.length || e.etats.some(x => !ETATS.includes(x))) pb.push(`relance ${e.code} : états absents ou inconnus`)
    if (e.destinataire !== 'client' && e.destinataire !== 'exploitant') pb.push(`relance ${e.code} : destinataire inconnu`)
    if (!['tous', 'prive', 'public'].includes(e.clients)) pb.push(`relance ${e.code} : type de clients inconnu`)
  }
  /* Le car ne part jamais impayé : l'alerte de solde impayé doit exister et être active. */
  if (!etapes.some(e => e.actif && e.destinataire === 'exploitant' && e.ancre === 'echeance_solde' && e.etats.includes('acompte_paye'))) {
    pb.push('aucune alerte active à l’exploitant pour un solde impayé à l’échéance')
  }
  return pb
}

function ajouter(jour: string, n: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(jour)
  if (!m) throw new Error(`date invalide : ${jour}`)
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n)).toISOString().slice(0, 10)
}

function dateAncre(d: Dossier, a: Ancre): string | null {
  switch (a) {
    case 'envoi': return d.envoyeLe
    case 'expiration': return d.valableJusquAu
    case 'acceptation': return d.accepteLe
    case 'echeance_solde': return d.jourSolde
    case 'depart': return d.jourDepart
    case 'retour': return d.jourRetour
    case 'facture_supplements': return d.factureSupplementsLe
  }
}

/** Les relances dues aujourd'hui pour un dossier. */
export function planDuJour(etapes: EtapeRelance[], d: Dossier, aujourdhui: string): PlanDuJour {
  const dues: (RelanceDue & { famille: string })[] = []
  for (const e of etapes) {
    if (!e.actif || d.faites.includes(e.code) || !e.etats.includes(d.etat)) continue
    if (e.clients === 'prive' && d.clientPublic) continue
    if (e.clients === 'public' && !d.clientPublic) continue
    if (e.montant_min_ttc != null && d.totalTtcCentimes < e.montant_min_ttc * 100) continue
    if (e.ouvertures_min != null && d.ouvertures < e.ouvertures_min) continue
    const a = dateAncre(d, e.ancre)
    if (!a) continue
    const prevueLe = ajouter(a, e.decalage_jours)
    /* Un rappel « avant la fin de validité » n'a plus de sens une fois le devis expiré : l'état y veille. */
    if (joursEntre(prevueLe, aujourdhui) < 0) continue
    dues.push({ code: e.code, nom: e.nom, destinataire: e.destinataire, prevueLe, famille: e.famille })
  }
  /* Par famille, seule la plus récente part : un client qui réserve 10 jours avant
     le départ ne reçoit pas d'un coup le rappel de J-14 et celui de J-10. */
  const aEnvoyer: RelanceDue[] = [], aSauter: RelanceDue[] = []
  const parFamille = new Map<string, (RelanceDue & { famille: string })[]>()
  for (const x of dues) parFamille.set(x.famille, [...(parFamille.get(x.famille) ?? []), x])
  for (const groupe of parFamille.values()) {
    groupe.sort((a, b) => a.prevueLe.localeCompare(b.prevueLe))
    const derniere = groupe[groupe.length - 1]
    for (const x of groupe) {
      const { famille: _f, ...r } = x
      void _f
      ;(x === derniere ? aEnvoyer : aSauter).push(r)
    }
  }
  const expirer = d.etat === 'devis_envoye' && joursEntre(d.valableJusquAu, aujourdhui) > 0
  return { aEnvoyer, aSauter, expirer }
}
