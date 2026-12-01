/**
 * Module AUTOCAR — règles de la PLATEFORME DE MISE EN RELATION (modèle décidé le 2026-12-01,
 * AUTOCAR.md § 9).
 *
 * Le client demande, les autocaristes répondent avec LEUR prix et LEURS conditions, le client
 * signe et paie l'autocariste directement. L'exploitant de la plateforme n'est pas partie au
 * contrat de transport : il touche une COMMISSION payée par l'autocariste, seulement si le
 * voyage a eu lieu.
 *
 * Ce fichier est PUR : aucune base, aucune date « maintenant » cachée (le jour est toujours
 * passé en paramètre, au format AAAA-MM-JJ, heure de Paris). Aucun montant n'est écrit ici :
 * taux, délais et seuils sont des réglages (table autocar_plateforme).
 */

/* ───────────── Réglages ───────────── */

export type TauxCommission = {
  /** null = toutes les prestations. */
  type_prestation: TypePrestation | null
  /** Département de départ (« 60 », « 2A »…), null = partout. */
  departement: string | null
  /** Pourcentage du prix TTC de l'offre acceptée. */
  taux: number
}

export type ReglagesPlateforme = {
  /** Pourcentage par défaut (15 au 2026-12-01, décision de l'exploitant). */
  commission_taux_defaut: number
  /** Exceptions, de la plus précise à la plus générale (voir tauxCommission). */
  taux: TauxCommission[]
  /** Nombre maximal d'offres reçues pour une demande. */
  offres_max: number
  /** Délai de réponse annoncé au client, en heures. */
  delai_reponse_heures: number
  /** Après le retour, l'autocariste a ce nombre de jours pour dire si le voyage a eu lieu ; sans réponse, il est réputé fait. */
  confirmation_tacite_jours: number
  /** Exclusion proposée si la moyenne est SOUS cette note… */
  exclusion_note_min: number
  /** …à partir de ce nombre d'avis. */
  exclusion_avis_min: number
  /** Le registre des transporteurs doit avoir été relu il y a au plus ce nombre de jours. */
  registre_age_max_jours: number
  /** Version des conditions autocaristes en vigueur : un autocariste qui ne l'a pas acceptée ne reçoit rien. */
  cgu_transporteur_version: string
  /** Pièces sans lesquelles un autocariste ne reçoit aucune demande. */
  documents_obligatoires: TypeDocument[]
  /** Fourchette d'estimation montrée au client : de (estimation × (1 − x %)) à l'estimation. */
  estimation_ecart_bas_pourcent: number
  /** Durée de la clause anti-contournement, en mois (reprise dans les conditions). */
  anti_contournement_mois: number
}

export type TypePrestation = 'aller_simple' | 'aller_retour' | 'circuit' | 'transfert' | 'mise_a_disposition'
export const TYPES_PRESTATION: TypePrestation[] = ['aller_simple', 'aller_retour', 'circuit', 'transfert', 'mise_a_disposition']

export type TypeDocument = 'registre' | 'licence' | 'assurance_rc' | 'urssaf' | 'kbis'
export const TYPES_DOCUMENT: TypeDocument[] = ['registre', 'licence', 'assurance_rc', 'urssaf', 'kbis']

/** Ce qui rend les réglages inutilisables — vide si tout va bien. */
export function problemesPlateforme(r: ReglagesPlateforme): string[] {
  const p: string[] = []
  const pourcent = (v: number, nom: string) => {
    if (!Number.isFinite(v) || v <= 0 || v > 50) p.push(`${nom} : ${v} % — attendu entre 0 (exclu) et 50 %`)
  }
  pourcent(r.commission_taux_defaut, 'commission par défaut')
  const vus = new Set<string>()
  for (const t of r.taux) {
    pourcent(t.taux, `commission ${t.type_prestation ?? 'toutes prestations'} / ${t.departement ?? 'partout'}`)
    if (t.type_prestation === null && t.departement === null) p.push('une exception de commission sans prestation ni département : utiliser le taux par défaut')
    if (t.type_prestation !== null && !TYPES_PRESTATION.includes(t.type_prestation)) p.push(`commission : prestation inconnue « ${t.type_prestation} »`)
    const cle = `${t.type_prestation}|${t.departement}`
    if (vus.has(cle)) p.push(`commission : deux taux pour ${cle}`)
    vus.add(cle)
  }
  const entier = (v: number, min: number, nom: string) => {
    if (!Number.isInteger(v) || v < min) p.push(`${nom} : ${v} — attendu un entier ≥ ${min}`)
  }
  entier(r.offres_max, 1, 'offres maximum')
  entier(r.delai_reponse_heures, 1, 'délai de réponse')
  entier(r.confirmation_tacite_jours, 1, 'confirmation tacite')
  entier(r.exclusion_avis_min, 1, "nombre d'avis avant exclusion")
  entier(r.registre_age_max_jours, 1, 'âge maximal du registre')
  entier(r.anti_contournement_mois, 1, 'anti-contournement')
  if (!(r.exclusion_note_min > 1 && r.exclusion_note_min <= 5)) p.push(`note d'exclusion : ${r.exclusion_note_min} — attendu entre 1 et 5`)
  if (!(r.estimation_ecart_bas_pourcent >= 0 && r.estimation_ecart_bas_pourcent < 100)) p.push(`écart bas de l'estimation : ${r.estimation_ecart_bas_pourcent} %`)
  if (!r.cgu_transporteur_version.trim()) p.push('version des conditions autocaristes vide')
  for (const d of r.documents_obligatoires) if (!TYPES_DOCUMENT.includes(d)) p.push(`document obligatoire inconnu « ${d} »`)
  if (!r.documents_obligatoires.includes('registre')) p.push("l'inscription au registre doit rester obligatoire")
  if (!r.documents_obligatoires.includes('assurance_rc')) p.push("l'assurance doit rester obligatoire")
  return p
}

export function normaliserPlateforme(brut: { parametres: Record<string, unknown>; taux: Record<string, unknown>[] }): ReglagesPlateforme {
  const p = brut.parametres
  const n = (k: string) => Number(p[k])
  return {
    commission_taux_defaut: n('commission_taux_defaut'),
    taux: brut.taux.map(t => ({
      type_prestation: (t.type_prestation ?? null) as TypePrestation | null,
      departement: t.departement == null ? null : String(t.departement),
      taux: Number(t.taux),
    })),
    offres_max: n('offres_max'),
    delai_reponse_heures: n('delai_reponse_heures'),
    confirmation_tacite_jours: n('confirmation_tacite_jours'),
    exclusion_note_min: n('exclusion_note_min'),
    exclusion_avis_min: n('exclusion_avis_min'),
    registre_age_max_jours: n('registre_age_max_jours'),
    cgu_transporteur_version: String(p.cgu_transporteur_version ?? ''),
    documents_obligatoires: (p.documents_obligatoires as TypeDocument[]) ?? [],
    estimation_ecart_bas_pourcent: n('estimation_ecart_bas_pourcent'),
    anti_contournement_mois: n('anti_contournement_mois'),
  }
}

/* ───────────── Commission ───────────── */

/** Le taux qui s'applique : prestation ET département, puis département seul, puis prestation seule, puis le défaut. */
export function tauxCommission(r: ReglagesPlateforme, d: { type_prestation: TypePrestation; departement_depart: string }): number {
  const cherche = (tp: TypePrestation | null, dep: string | null) =>
    r.taux.find(t => t.type_prestation === tp && t.departement === dep)
  return (cherche(d.type_prestation, d.departement_depart)
    ?? cherche(null, d.departement_depart)
    ?? cherche(d.type_prestation, null))?.taux ?? r.commission_taux_defaut
}

/** Commission en centimes, arrondie au centime, sur le prix TTC de l'offre acceptée. */
export function commissionCentimes(prixTtcCentimes: number, taux: number): number {
  if (!Number.isInteger(prixTtcCentimes) || prixTtcCentimes < 0) throw new Error(`prix invalide : ${prixTtcCentimes}`)
  return Math.round(prixTtcCentimes * taux / 100)
}

/* ───────────── Autocaristes ───────────── */

export type StatutTransporteur = 'en_attente' | 'verifie' | 'suspendu' | 'exclu'

export type Transporteur = {
  id: string
  raison_sociale: string
  statut: StatutTransporteur
  /** Présent dans le dernier fichier officiel du registre lu, et date de cette lecture. */
  au_registre: boolean
  registre_lu_le: string | null
  /** Version des conditions acceptée (null = jamais). */
  cgu_version: string | null
  /** Départements desservis au départ. */
  departements: string[]
  /** Places du plus grand véhicule et nombre de véhicules déclarés. */
  places_max: number
  nb_vehicules: number
  /** Copies conformes valides de la licence communautaire (registre) : le nombre de cars qu'il peut faire rouler en même temps. */
  copies_lc: number
  documents: { type: TypeDocument; expire_le: string | null; valide: boolean }[]
  /** Carte enregistrée pour le prélèvement des commissions. */
  moyen_paiement_ok: boolean
}

export type DemandePlateforme = {
  id: string
  type_prestation: TypePrestation
  departement_depart: string
  passagers: number
  /** Premier et dernier jour du voyage (AAAA-MM-JJ). */
  jour_depart: string
  jour_retour: string
}

const jours = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86_400_000)

/**
 * Pourquoi cet autocariste ne doit PAS recevoir cette demande — vide s'il peut la recevoir.
 * Strict par principe : le moindre doute écarte l'autocariste.
 */
export function raisonsInadmissible(r: ReglagesPlateforme, t: Transporteur, d: DemandePlateforme, aujourdhui: string): string[] {
  const p: string[] = []
  if (t.statut !== 'verifie') p.push(`statut « ${t.statut} »`)
  if (!t.au_registre) p.push('absent du registre des transporteurs')
  if (!t.registre_lu_le || jours(t.registre_lu_le, aujourdhui) > r.registre_age_max_jours) p.push('registre non relu récemment')
  if (t.cgu_version !== r.cgu_transporteur_version) p.push('conditions en vigueur non acceptées')
  if (!t.moyen_paiement_ok) p.push('aucun moyen de paiement des commissions')
  for (const type of r.documents_obligatoires) {
    const doc = t.documents.find(x => x.type === type && x.valide)
    if (!doc) p.push(`pièce manquante : ${type}`)
    /* Une pièce doit couvrir tout le voyage, jusqu'au jour du retour inclus. */
    else if (doc.expire_le && doc.expire_le < d.jour_retour) p.push(`pièce expirée avant la fin du voyage : ${type} (${doc.expire_le})`)
  }
  if (!t.departements.includes(d.departement_depart)) p.push(`ne dessert pas le département ${d.departement_depart}`)
  /* Il ne peut pas aligner plus de cars qu'il n'a de copies de licence, quoi qu'il déclare. */
  const cars = Math.min(t.nb_vehicules, t.copies_lc)
  if (t.places_max * cars < d.passagers) p.push(`capacité ${t.places_max * cars} places (${cars} car(s) autorisé(s)) < ${d.passagers} passagers`)
  if (d.jour_depart < aujourdhui) p.push('voyage déjà commencé')
  return p
}

/** Les autocaristes à qui envoyer la demande. */
export function destinataires(r: ReglagesPlateforme, liste: Transporteur[], d: DemandePlateforme, aujourdhui: string): Transporteur[] {
  return liste.filter(t => raisonsInadmissible(r, t, d, aujourdhui).length === 0)
}

/* ───────────── Offres ───────────── */

export type EtatOffre = 'envoyee' | 'vue' | 'acceptee' | 'refusee' | 'expiree' | 'retiree'

export type Offre = {
  id: string
  transporteur_id: string
  prix_ttc_centimes: number
  valable_jusqu_au: string
  etat: EtatOffre
  /** Moyenne des avis de l'autocariste (null = aucun avis) et nombre d'avis. */
  note: number | null
  nb_avis: number
  recue_le: string
}

/** Un autocariste de plus peut-il répondre ? Non si la demande a déjà son plein d'offres, ou s'il a déjà répondu. */
export function peutDeposerOffre(r: ReglagesPlateforme, offres: Offre[], transporteurId: string): { ok: true } | { ok: false; raison: string } {
  const actives = offres.filter(o => o.etat !== 'retiree')
  if (actives.some(o => o.transporteur_id === transporteurId)) return { ok: false, raison: 'déjà une offre pour cette demande' }
  if (actives.length >= r.offres_max) return { ok: false, raison: `déjà ${r.offres_max} offres` }
  return { ok: true }
}

/**
 * Ordre d'affichage au client. Critères ANNONCÉS (obligation d'une plateforme, art. L.111-7
 * du Code de la consommation) : prix TTC croissant, puis meilleure note, puis offre la plus
 * ancienne. Aucun critère payant : la commission ne change jamais le classement.
 */
export function classerOffres(offres: Offre[], aujourdhui: string): Offre[] {
  return offres
    .filter(o => (o.etat === 'envoyee' || o.etat === 'vue') && o.valable_jusqu_au >= aujourdhui)
    .sort((a, b) => a.prix_ttc_centimes - b.prix_ttc_centimes
      || (b.note ?? -1) - (a.note ?? -1)
      || a.recue_le.localeCompare(b.recue_le))
}
export const CRITERES_CLASSEMENT = 'Offres classées par prix TTC croissant, puis par note des clients, puis par ordre d\'arrivée. Aucun autocariste ne paie pour être mieux classé.'

/** Accepter une offre : elle seule devient « acceptée », les autres « refusées ». Refuse une offre périmée ou déjà tranchée. */
export function accepterOffre(offres: Offre[], id: string, aujourdhui: string): Offre[] {
  const o = offres.find(x => x.id === id)
  if (!o) throw new Error(`offre inconnue : ${id}`)
  if (offres.some(x => x.etat === 'acceptee')) throw new Error('une offre est déjà acceptée pour cette demande')
  if (o.etat !== 'envoyee' && o.etat !== 'vue') throw new Error(`offre « ${o.etat} » : impossible de l'accepter`)
  if (o.valable_jusqu_au < aujourdhui) throw new Error('offre expirée')
  return offres.map(x => ({
    ...x,
    etat: x.id === id ? 'acceptee' : (x.etat === 'envoyee' || x.etat === 'vue') ? 'refusee' : x.etat,
  }))
}

/* ───────────── Coordonnées ───────────── */

export type Coordonnees = { nom: string; email: string; telephone: string }

/** Les coordonnées du client ne sont montrées à un autocariste QUE si son offre a été acceptée. */
export function coordonneesClientPour(transporteurId: string, offres: Offre[], client: Coordonnees): Coordonnees | null {
  return offres.some(o => o.transporteur_id === transporteurId && o.etat === 'acceptee') ? client : null
}

/* ───────────── Après le voyage : commission ───────────── */

export type EtatCommission =
  | { etat: 'sans_objet'; raison: string }
  | { etat: 'attente_voyage' }
  | { etat: 'a_confirmer'; tacite_le: string }
  | { etat: 'due'; motif: 'confirme_transporteur' | 'confirme_client' | 'tacite' }
  | { etat: 'litige'; raison: string }

/**
 * La commission est due seulement si le voyage a eu lieu.
 * - L'autocariste confirme, ou le client confirme (à la demande d'avis), ou personne ne dit
 *   rien pendant `confirmation_tacite_jours` après le retour : due.
 * - L'autocariste dit « pas eu lieu » mais le client dit « eu lieu » : litige, l'exploitant tranche.
 */
export function etatCommission(
  r: ReglagesPlateforme,
  x: { offre_acceptee: boolean; jour_retour: string; transporteur_dit: 'realise' | 'non_realise' | null; client_dit: 'realise' | 'non_realise' | null },
  aujourdhui: string,
): EtatCommission {
  if (!x.offre_acceptee) return { etat: 'sans_objet', raison: 'aucune offre acceptée' }
  if (x.transporteur_dit === 'non_realise' && x.client_dit === 'realise') return { etat: 'litige', raison: "l'autocariste dit que le voyage n'a pas eu lieu, le client dit le contraire" }
  if (x.transporteur_dit === 'realise') return { etat: 'due', motif: 'confirme_transporteur' }
  if (x.client_dit === 'realise') return { etat: 'due', motif: 'confirme_client' }
  if (x.transporteur_dit === 'non_realise' || x.client_dit === 'non_realise') return { etat: 'sans_objet', raison: 'voyage non réalisé' }
  if (aujourdhui <= x.jour_retour) return { etat: 'attente_voyage' }
  const d = new Date(x.jour_retour + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + r.confirmation_tacite_jours)
  const tacite = d.toISOString().slice(0, 10)
  return aujourdhui >= tacite ? { etat: 'due', motif: 'tacite' } : { etat: 'a_confirmer', tacite_le: tacite }
}

/* ───────────── Avis ───────────── */

/** Exclusion PROPOSÉE (l'administrateur confirme) : moyenne sous le seuil, à partir du nombre d'avis minimal. */
export function exclusionProposee(r: ReglagesPlateforme, notes: number[]): { proposee: boolean; moyenne: number | null } {
  if (notes.some(n => !Number.isInteger(n) || n < 1 || n > 5)) throw new Error(`note invalide dans ${JSON.stringify(notes)}`)
  if (!notes.length) return { proposee: false, moyenne: null }
  const moyenne = notes.reduce((s, n) => s + n, 0) / notes.length
  return { proposee: notes.length >= r.exclusion_avis_min && moyenne < r.exclusion_note_min, moyenne }
}

/* ───────────── Estimation montrée au client ───────────── */

/**
 * L'estimation du moteur de devis (haut de fourchette) devient une FOURCHETTE indicative.
 * Ce n'est jamais un prix de la plateforme : le prix est celui de l'autocariste.
 */
export function fourchetteEstimation(r: ReglagesPlateforme, estimationTtcCentimes: number): { bas: number; haut: number } {
  const bas = Math.round(estimationTtcCentimes * (100 - r.estimation_ecart_bas_pourcent) / 10000) * 100
  const haut = Math.ceil(estimationTtcCentimes / 100) * 100
  return { bas, haut }
}
export const MENTION_INTERMEDIAIRE = "Nous vous mettons en relation avec des autocaristes partenaires. Le transport est assuré et facturé par l'autocariste que vous choisissez, seul responsable de son exécution."
