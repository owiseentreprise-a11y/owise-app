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
  /** Version ANNONCÉE, pas encore applicable, et le jour où elle le devient. L'article 15
   *  promet au moins 15 jours de préavis (règlement (UE) 2019/1150, art. 3 § 2) : une
   *  version ne s'applique donc jamais le jour où on la pose. */
  cgu_transporteur_version_suivante?: string | null
  cgu_transporteur_version_en_vigueur_le?: string | null
  /** Pièces sans lesquelles un autocariste ne reçoit aucune demande. */
  documents_obligatoires: TypeDocument[]
  /** Fourchette d'estimation montrée au client : de (estimation × (1 − x %)) à l'estimation. */
  estimation_ecart_bas_pourcent: number
  /** Durée de la clause anti-contournement, en mois (reprise dans les conditions). */
  anti_contournement_mois: number
  /**
   * « lancement » : l'exploitant sollicite lui-même les autocaristes (e-mail, téléphone), peu
   * de pièces exigées d'avance ; « automatique » : les demandes partent seules aux inscrits.
   */
  mode: 'lancement' | 'automatique'
  /** Délai annoncé pour un voyage de plusieurs jours (circuit), en heures simples et indicatives. */
  delai_reponse_circuit_heures: number
  /** Une carte enregistrée est-elle exigée pour recevoir des demandes ? (non au lancement : commission par virement) */
  carte_obligatoire: boolean
  /** Pièces exigées AVANT que le client puisse accepter une offre (au lancement : l'assurance). */
  pieces_avant_signature: TypeDocument[]
  /** Délai de paiement d'une commission facturée, en jours. */
  commission_delai_paiement_jours: number
  /**
   * Estimation : péage d'une VOITURE par km de route à péage (€). Le moteur le convertit en
   * tarif autocar (coefficients classes 3 et 4 du pays). 0,11 €/km × 2,5 ≈ 0,27 €/km en classe 3,
   * × 3,4 ≈ 0,37 €/km en classe 4 : ce que donnent les grilles officielles 2026 (Chamant → Lille,
   * Fleury → Villefranche), arrondi au-dessus.
   */
  peage_voiture_km: number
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
  if (r.mode !== 'lancement' && r.mode !== 'automatique') p.push(`mode inconnu « ${r.mode} »`)
  entier(r.delai_reponse_circuit_heures, 1, 'délai de réponse pour un circuit')
  if (r.delai_reponse_circuit_heures < r.delai_reponse_heures) p.push("le délai annoncé pour un circuit ne peut pas être plus court que celui d'un trajet simple")
  entier(r.commission_delai_paiement_jours, 1, 'délai de paiement des commissions')
  if (r.commission_delai_paiement_jours > 60) p.push('délai de paiement des commissions : 60 jours au plus (art. L.441-10 du Code de commerce)')
  if (!(r.peage_voiture_km > 0 && r.peage_voiture_km < 1)) p.push(`péage voiture au km : ${r.peage_voiture_km} € — attendu entre 0 et 1 €`)
  if (!r.pieces_avant_signature.includes('assurance_rc')) p.push("l'assurance doit être exigée avant la signature du client")
  for (const d of r.pieces_avant_signature) if (!TYPES_DOCUMENT.includes(d)) p.push(`pièce avant signature inconnue « ${d} »`)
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
    cgu_transporteur_version_suivante: (p.cgu_transporteur_version_suivante as string | null) ?? null,
    cgu_transporteur_version_en_vigueur_le: (p.cgu_transporteur_version_en_vigueur_le as string | null) ?? null,
    documents_obligatoires: (p.documents_obligatoires as TypeDocument[]) ?? [],
    estimation_ecart_bas_pourcent: n('estimation_ecart_bas_pourcent'),
    anti_contournement_mois: n('anti_contournement_mois'),
    mode: String(p.mode) as ReglagesPlateforme['mode'],
    delai_reponse_circuit_heures: n('delai_reponse_circuit_heures'),
    carte_obligatoire: p.carte_obligatoire === true,
    pieces_avant_signature: (p.pieces_avant_signature as TypeDocument[]) ?? [],
    commission_delai_paiement_jours: n('commission_delai_paiement_jours'),
    peage_voiture_km: n('peage_voiture_km'),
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
  /** Un moyen de paiement est enregistré (carte). Il n'est JAMAIS débité : les
   *  conditions ne prévoient que le virement à 30 jours (art. 9). Il ne sert qu'à
   *  l'admission, et seulement si le réglage `carte_obligatoire` est activé. */
  moyen_paiement_ok: boolean
}

/**
 * Prestations dont l'itinéraire N'EST PAS MESURÉ d'un bout à l'autre : les étapes sont
 * du texte libre, personne ne sait par où le car passe.
 *
 * `hors_france` est calculé sur le seul aller-retour départ → arrivée. Un circuit qui
 * part de Creil, passe par la Belgique et revient à Creil était donc noté « France », et
 * l'écran affichait alors le barème du contrat type FRANÇAIS — qui ne vise que les
 * transports intérieurs (annexe I à l'art. D.3112-3 C. transports) — pour un voyage qui
 * n'est pas en France. Relecture juridique du 2026-12-04, défaut nouveau n° 1.
 */
export const ITINERAIRE_NON_MESURE: TypePrestation[] = ['circuit', 'mise_a_disposition']

/**
 * L'autocariste doit-il écrire SES conditions d'annulation, faute de pouvoir se reposer
 * sur le contrat type ? Oui dès que le voyage sort de France, et oui dès que l'itinéraire
 * n'est pas mesuré — car alors on ne peut pas affirmer qu'il reste en France.
 */
export function annulationObligatoire(d: Pick<DemandePlateforme, 'type_prestation' | 'hors_france'>): boolean {
  return d.hors_france === true || ITINERAIRE_NON_MESURE.includes(d.type_prestation)
}

export type DemandePlateforme = {
  id: string
  type_prestation: TypePrestation
  departement_depart: string
  passagers: number
  /** Premier et dernier jour du voyage (AAAA-MM-JJ). */
  jour_depart: string
  jour_retour: string
  /** Le trajet sort de France : le contrat type ne s'applique pas, l'autocariste doit écrire ses conditions d'annulation. */
  hors_france?: boolean
}

const jours = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86_400_000)

/**
 * Pourquoi cet autocariste ne doit PAS recevoir cette demande — vide s'il peut la recevoir.
 * Strict par principe : le moindre doute écarte l'autocariste.
 */
/**
 * La version des conditions autocaristes RÉELLEMENT en vigueur un jour donné.
 *
 * L'article 15 promet un préavis d'au moins 15 jours avant qu'une modification
 * s'applique. Avant le 2026-12-04, changer `cgu_transporteur_version` prenait effet à
 * la seconde et coupait aussitôt la réception des demandes jusqu'à acceptation :
 * l'inverse exact de la promesse. Une nouvelle version est désormais ANNONCÉE avec sa
 * date d'entrée en vigueur, et ne remplace l'ancienne qu'à cette date.
 */
export function versionCguEnVigueur(r: ReglagesPlateforme, aujourdhui: string): string {
  const suivante = r.cgu_transporteur_version_suivante
  const le = r.cgu_transporteur_version_en_vigueur_le
  return suivante && le && aujourdhui >= le ? suivante : r.cgu_transporteur_version
}

export function raisonsInadmissible(r: ReglagesPlateforme, t: Transporteur, d: DemandePlateforme, aujourdhui: string): string[] {
  const p: string[] = []
  if (t.statut !== 'verifie') p.push(`statut « ${t.statut} »`)
  if (!t.au_registre) p.push('absent du registre des transporteurs')
  if (!t.registre_lu_le || jours(t.registre_lu_le, aujourdhui) > r.registre_age_max_jours) p.push('registre non relu récemment')
  if (t.cgu_version !== versionCguEnVigueur(r, aujourdhui)) p.push('conditions en vigueur non acceptées')
  if (r.carte_obligatoire && !t.moyen_paiement_ok) p.push('aucun moyen de paiement des commissions')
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
  /** Taux de commission FIGÉ au dépôt de l'offre (art. 8 : « ne change plus ensuite »).
   *  Null pour les offres déposées avant le 2026-12-04 : la grille du jour sert alors
   *  de secours. Postgres rend un `numeric` sous forme de chaîne. */
  taux?: number | string | null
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
  /* Dans l'autre sens aussi : les conditions (art. 9) mettent la commission EN SUSPENS
     dès que les déclarations se contredisent — pas « due » sur la seule parole de l'autocariste. */
  if (x.transporteur_dit === 'realise' && x.client_dit === 'non_realise') return { etat: 'litige', raison: "l'autocariste dit que le voyage a eu lieu, le client dit le contraire" }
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

/* ───────────── Saisies des autocaristes ───────────── */

/** Un SIREN est valide si ses 9 chiffres passent la clé de Luhn (La Poste, 356 000 000, est l'exception connue). */
export function sirenValide(siren: string): boolean {
  if (!/^\d{9}$/.test(siren)) return false
  if (siren === '356000000') return true
  let somme = 0
  for (let i = 0; i < 9; i++) {
    let c = Number(siren[8 - i])
    if (i % 2 === 1) { c *= 2; if (c > 9) c -= 9 }
    somme += c
  }
  return somme % 10 === 0
}

/** Départements français : 01 à 95 (sans 20), 2A, 2B, 971 à 976. */
export function departementValide(d: string): boolean {
  if (d === '2A' || d === '2B') return true
  if (/^97[1-46]$/.test(d)) return true
  if (!/^\d{2}$/.test(d)) return false
  const n = Number(d)
  return n >= 1 && n <= 95 && n !== 20
}

export type Inscription = {
  siren: string
  raison_sociale: string
  email: string
  telephone: string
  departements: string[]
  places_max: number
  nb_vehicules: number
  /** Adresse du siège : obligatoire sur la facture de commission (art. L441-9 C. com.)
   *  et annoncée à l'article 11 comme recueillie à l'inscription. Le registre ne la donne pas. */
  adresse_siege: string
  /** Numéro de TVA intracommunautaire, pour la déclaration de plateforme (DAC7,
   *  1649 ter A et s. CGI). Peut être vide : un autocariste en franchise n'en a pas. */
  tva_intracom: string
  accepte_cgu: boolean
}

/** Les erreurs d'un formulaire d'inscription, en clair — vide s'il est correct. */
export function erreursInscription(f: Inscription): string[] {
  const e: string[] = []
  const siren = f.siren.replace(/\s/g, '')
  if (!sirenValide(siren)) e.push('Numéro SIREN invalide (9 chiffres).')
  if (f.raison_sociale.trim().length < 2) e.push('Raison sociale manquante.')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim())) e.push('Adresse e-mail invalide.')
  if (f.telephone.replace(/[\s.+-]/g, '').length < 9) e.push('Téléphone invalide.')
  if (!f.departements.length) e.push('Indiquez au moins un département de départ desservi.')
  for (const d of f.departements) if (!departementValide(d)) e.push(`Département inconnu : ${d}.`)
  if (!Number.isInteger(f.places_max) || f.places_max < 10 || f.places_max > 95) e.push('Places du plus grand véhicule : entre 10 et 95 (un véhicule de moins de 10 places n\'est pas un autocar).')
  if (!Number.isInteger(f.nb_vehicules) || f.nb_vehicules < 1 || f.nb_vehicules > 2000) e.push('Nombre de véhicules invalide.')
  if (f.adresse_siege.trim().length < 8) e.push('Adresse du siège manquante : elle est obligatoire sur la facture de commission.')
  /* La TVA peut manquer (franchise), mais si elle est donnée elle doit ressembler à un
     numéro européen : deux lettres de pays puis 2 à 13 caractères. */
  if (f.tva_intracom.trim() && !/^[A-Z]{2}[0-9A-Z]{2,13}$/.test(f.tva_intracom.replace(/\s/g, '').toUpperCase())) e.push('Numéro de TVA intracommunautaire invalide (exemple : FR12345678901). Laissez vide si vous n\'en avez pas.')
  if (!f.accepte_cgu) e.push('Les conditions des autocaristes doivent être acceptées.')
  return e
}

/**
 * Ce que l'autocariste écrit dans son offre. `inclus`, `paiement` et `annulation`
 * sont montrés au client AVANT le bouton « commande avec obligation de paiement »
 * (L.221-14 C. conso ; conditions clients art. 5 et 7, autocaristes art. 5).
 * `annulation` vide = conditions du contrat type, pour un voyage en France seulement.
 */
export type SaisieOffre = { prix_ttc_centimes: number; valable_jusqu_au: string; message: string; inclus: string; paiement: string; annulation: string }

/**
 * Conditions d'annulation du contrat type des services occasionnels (annexe I à
 * l'article D.3112-3 du Code des transports, art. 11), montrées quand l'autocariste
 * n'écrit pas les siennes.
 */
export const ANNULATION_CONTRAT_TYPE = 'Conditions du contrat type des services occasionnels (Code des transports, annexe I à l’article D.3112-3, art. 11). Annulation de votre fait, par lettre recommandée avec avis de réception : 30 % du prix dus entre 30 et 21 jours avant le départ, 50 % entre 20 et 8 jours, 75 % entre 7 et 3 jours, 90 % de 2 jours à la veille, 100 % le jour du départ.'

const COORDONNEES = /@|https?:\/\/|www\.|(?:\d[\s.-]?){9,}/i

/** Les erreurs d'une offre — vide si elle est correcte. Une offre doit rester valable au moins jusqu'à demain, et jamais après le départ. */
export function erreursOffre(o: SaisieOffre, d: DemandePlateforme, aujourdhui: string): string[] {
  const e: string[] = []
  if (!Number.isInteger(o.prix_ttc_centimes) || o.prix_ttc_centimes < 5000) e.push('Prix TTC invalide (50 € minimum).')
  if (o.prix_ttc_centimes > 50_000_000) e.push('Prix TTC invraisemblable.')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.valable_jusqu_au)) e.push('Date de validité invalide.')
  else {
    if (o.valable_jusqu_au <= aujourdhui) e.push('L\'offre doit rester valable au moins jusqu\'à demain.')
    if (o.valable_jusqu_au > d.jour_depart) e.push('L\'offre ne peut pas rester valable après le départ.')
  }
  if (o.message.length > 2000) e.push('Message trop long (2 000 caractères au plus).')
  const inclus = o.inclus.trim(), paiement = o.paiement.trim(), annulation = o.annulation.trim()
  if (inclus.length < 10) e.push('Indiquez ce que le prix comprend et ne comprend pas (10 caractères au moins).')
  if (inclus.length > 1500) e.push('« Ce que comprend le prix » : 1 500 caractères au plus.')
  if (paiement.length < 10) e.push('Indiquez les modalités de paiement : acompte, solde, moyens acceptés (10 caractères au moins).')
  if (paiement.length > 1000) e.push('Modalités de paiement : 1 000 caractères au plus.')
  if (annulation.length > 1500) e.push('Conditions d\'annulation : 1 500 caractères au plus.')
  if (annulation.length > 0 && annulation.length < 10) e.push('Conditions d\'annulation trop courtes : écrivez-les, ou laissez vide pour appliquer le contrat type.')
  if (!annulation && annulationObligatoire(d)) e.push(d.hors_france === true
    ? 'Voyage hors de France : le contrat type ne s\'applique pas, indiquez vos conditions d\'annulation.'
    : 'L\'itinéraire n\'est pas mesuré d\'un bout à l\'autre : on ne peut pas garantir que le voyage reste en France, et le contrat type ne vise que les transports intérieurs. Indiquez vos conditions d\'annulation.')
  /* Anti-contournement : pas de coordonnées avant l'acceptation, dans AUCUN texte de l'offre. */
  if ([o.message, inclus, paiement, annulation].some(t => COORDONNEES.test(t))) e.push('Pas d\'adresse e-mail, de site ni de téléphone dans l\'offre : les coordonnées sont échangées après l\'acceptation.')
  return e
}

/* ───────────── Phase de lancement : sollicitation à la main ───────────── */

/** Délai annoncé au client : plus long pour un voyage de plusieurs jours. */
export function delaiAnnonceHeures(r: ReglagesPlateforme, d: DemandePlateforme): number {
  return d.type_prestation === 'circuit' || d.jour_retour > d.jour_depart ? r.delai_reponse_circuit_heures : r.delai_reponse_heures
}

/**
 * L'exploitant peut-il SOLLICITER cet autocariste pour cette demande ? Au lancement, seules
 * comptent la licence (registre relu récemment) et la capacité : la zone est laissée à son
 * jugement, les pièces seront exigées avant la signature du client.
 */
export function raisonsNonSollicitable(r: ReglagesPlateforme, t: Pick<Transporteur, 'statut' | 'au_registre' | 'registre_lu_le' | 'places_max' | 'nb_vehicules' | 'copies_lc'>, d: DemandePlateforme, aujourdhui: string): string[] {
  const p: string[] = []
  if (t.statut === 'suspendu' || t.statut === 'exclu') p.push(`statut « ${t.statut} »`)
  if (!t.au_registre) p.push('absent du registre des transporteurs (licence communautaire)')
  if (!t.registre_lu_le || jours(t.registre_lu_le, aujourdhui) > r.registre_age_max_jours) p.push('registre non relu récemment')
  /* Places inconnues (autocariste pas encore inscrit) : seule la licence borne le nombre de cars. */
  const cars = Math.min(t.nb_vehicules || t.copies_lc, t.copies_lc)
  if (t.places_max && t.places_max * cars < d.passagers) p.push(`capacité ${t.places_max * cars} places < ${d.passagers} passagers`)
  if (cars < 1) p.push('aucun car autorisé par sa licence')
  if (d.jour_depart < aujourdhui) p.push('voyage déjà commencé')
  return p
}

export type OrigineOffre = 'transporteur' | 'saisie_exploitant'

/**
 * Une offre n'est montrée au client que si elle est bien CELLE DE L'AUTOCARISTE : déposée par
 * lui, ou saisie par l'exploitant puis confirmée par lui (prix et commission). C'est ce qui fait
 * de la plateforme un intermédiaire et non le vendeur.
 */
export function offreVisibleClient(o: Offre & { origine: OrigineOffre; confirmee_le: string | null }, aujourdhui: string): boolean {
  if (o.origine === 'saisie_exploitant' && !o.confirmee_le) return false
  return (o.etat === 'envoyee' || o.etat === 'vue') && o.valable_jusqu_au >= aujourdhui
}

/** Ce qui empêche ENCORE le client d'accepter l'offre de cet autocariste — vide s'il peut signer. */
export function raisonsAvantSignature(r: ReglagesPlateforme, t: Transporteur, d: DemandePlateforme, aujourdhui: string): string[] {
  const p: string[] = []
  if (t.statut === 'suspendu' || t.statut === 'exclu') p.push(`autocariste ${t.statut}`)
  if (!t.au_registre) p.push('licence communautaire non trouvée au registre')
  if (!t.registre_lu_le || jours(t.registre_lu_le, aujourdhui) > r.registre_age_max_jours) p.push('registre non relu récemment')
  if (t.cgu_version !== versionCguEnVigueur(r, aujourdhui)) p.push('conditions des autocaristes non acceptées')
  for (const type of r.pieces_avant_signature) {
    const doc = t.documents.find(x => x.type === type && x.valide)
    if (!doc) p.push(`pièce non vérifiée : ${type}`)
    else if (doc.expire_le && doc.expire_le < d.jour_retour) p.push(`pièce expirée avant la fin du voyage : ${type}`)
  }
  const cars = Math.min(t.nb_vehicules || t.copies_lc, t.copies_lc)
  if (t.places_max && t.places_max * cars < d.passagers) p.push('capacité insuffisante')
  return p
}

/** Échéance d'une commission facturée (AAAA-MM-JJ). */
export function echeanceCommission(r: ReglagesPlateforme, jourFacture: string): string {
  const d = new Date(jourFacture + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + r.commission_delai_paiement_jours)
  return d.toISOString().slice(0, 10)
}

/** Département d'un code postal français : « 60100 » → « 60 », « 20090 » → « 2A », « 97400 » → « 974 ». */
export function departementDuCodePostal(cp: string | null | undefined): string | null {
  if (!cp || !/^\d{5}$/.test(cp)) return null
  if (cp.startsWith('97') || cp.startsWith('98')) return cp.slice(0, 3)
  if (cp.startsWith('20')) return Number(cp.slice(0, 3)) < 202 ? '2A' : '2B'
  return cp.slice(0, 2)
}

/* ───────────── Lot 1 « Vous savez exactement qui vient » (2026-12-02) ───────────── */

/**
 * Le détail du prix : l'autocariste répartit SON prix TTC sur des lignes imposées.
 * La forme est celle de la plateforme, les montants sont les siens (art. 5 des conditions
 * des autocaristes). Le prix de l'offre EST la somme des lignes.
 */
export const POSTES_PRIX = ['transport', 'peages', 'stationnements', 'frais_conducteurs', 'autres'] as const
export type PostePrix = typeof POSTES_PRIX[number]
export const LIBELLE_POSTE: Record<PostePrix, string> = {
  transport: 'Car et conducteurs (carburant compris)',
  peages: 'Péages',
  stationnements: 'Stationnements et accès (parkings, aéroports)',
  frais_conducteurs: 'Repas et hébergement des conducteurs',
  autres: 'Autres frais prévus au programme',
}
/** Montants en centimes TTC, par ligne. Une ligne absente vaut 0. */
export type DetailPrix = Partial<Record<PostePrix, number>>

export function sommeDetail(d: DetailPrix): number {
  return POSTES_PRIX.reduce((s, p) => s + (d[p] ?? 0), 0)
}

export function erreursDetailPrix(d: DetailPrix): string[] {
  const e: string[] = []
  for (const k of Object.keys(d)) if (!(POSTES_PRIX as readonly string[]).includes(k)) e.push(`Ligne inconnue : ${k}.`)
  for (const p of POSTES_PRIX) {
    const v = d[p]
    if (v === undefined) continue
    if (!Number.isInteger(v) || v < 0) e.push(`« ${LIBELLE_POSTE[p]} » : montant invalide.`)
  }
  if (!d.transport || d.transport <= 0) e.push('La ligne transport (car et conducteurs) doit avoir un montant.')
  return e
}

/** Ce que le client voit : les lignes non nulles, dans l'ordre imposé. */
export function lignesDetailVisibles(d: DetailPrix): { poste: PostePrix; libelle: string; centimes: number }[] {
  return POSTES_PRIX.filter(p => (d[p] ?? 0) > 0).map(p => ({ poste: p, libelle: LIBELLE_POSTE[p], centimes: d[p]! }))
}

/** Les équipements du car proposé dans l'offre (liste fermée). */
export const EQUIPEMENTS = ['toilettes', 'climatisation', 'wifi', 'prises', 'ecrans', 'refrigerateur', 'acces_fauteuil'] as const
export type Equipement = typeof EQUIPEMENTS[number]
export const LIBELLE_EQUIPEMENT: Record<Equipement, string> = {
  toilettes: 'Toilettes', climatisation: 'Climatisation', wifi: 'Wi-Fi', prises: 'Prises USB ou électriques',
  ecrans: 'Écrans vidéo', refrigerateur: 'Réfrigérateur', acces_fauteuil: 'Accès fauteuil roulant',
}
export function erreursEquipements(liste: string[]): string[] {
  const e: string[] = []
  for (const x of liste) if (!(EQUIPEMENTS as readonly string[]).includes(x)) e.push(`Équipement inconnu : ${x}.`)
  if (new Set(liste).size !== liste.length) e.push('Équipement indiqué deux fois.')
  return e
}

/**
 * Les informations que l'autocariste donne au plus tard la veille du départ :
 * qui conduit, quel car, quel numéro appeler le jour même.
 */
export type InfosVoyage = { conducteur: string; plaque: string; modele: string; telephone: string; lieu: string }

/** « ab 123-cd » → « AB-123-CD » (format français) ; toute autre plaque est gardée, en majuscules. */
export function normaliserPlaque(p: string): string {
  const brut = p.trim().toUpperCase().replace(/\s+/g, ' ')
  const fr = brut.replace(/[\s-]/g, '').match(/^([A-Z]{2})(\d{3})([A-Z]{2})$/)
  return fr ? `${fr[1]}-${fr[2]}-${fr[3]}` : brut
}

export function erreursInfosVoyage(i: InfosVoyage): string[] {
  const e: string[] = []
  const c = i.conducteur.trim()
  if (c.length < 2 || c.length > 60) e.push('Indiquez le prénom du conducteur.')
  const pl = normaliserPlaque(i.plaque).replace(/[\s-]/g, '')
  if (!/^[A-Z0-9]{4,12}$/.test(pl)) e.push('Numéro d\'immatriculation invalide.')
  if (i.modele.trim().length > 80) e.push('Modèle du car : 80 caractères au plus.')
  const chiffres = i.telephone.replace(/[\s.\-()]/g, '')
  if (!/^(\+\d{9,15}|0\d{9})$/.test(chiffres)) e.push('Numéro de téléphone invalide (joignable le jour du départ).')
  if (i.lieu.trim().length > 300) e.push('Lieu de prise en charge : 300 caractères au plus.')
  return e
}

/** Nombre de réponses à partir duquel le délai de réponse d'un autocariste est affiché. */
export const DELAI_REPONSE_MIN_REPONSES = 3

/**
 * Délai de réponse MÉDIAN d'un autocariste, en heures arrondies, sur ses offres réelles
 * (instants ISO). La médiane et non la moyenne : un retard isolé ne fausse pas le chiffre.
 * N'entre pas dans le classement des offres (critères annoncés : CRITERES_CLASSEMENT).
 */
export function delaiReponseMedianHeures(reponses: { demandeLe: string; offreLe: string }[]): { heures: number | null; nb: number } {
  const durees = reponses
    .map(r => (Date.parse(r.offreLe) - Date.parse(r.demandeLe)) / 3600000)
    .filter(h => Number.isFinite(h) && h >= 0)
    .sort((a, b) => a - b)
  const nb = durees.length
  if (nb < DELAI_REPONSE_MIN_REPONSES) return { heures: null, nb }
  const m = nb % 2 ? durees[(nb - 1) / 2] : (durees[nb / 2 - 1] + durees[nb / 2]) / 2
  return { heures: Math.max(1, Math.round(m)), nb }
}

/** Saisie d'un montant en euros : « 1 234,50 » → 123450 centimes ; vide → 0 ; illisible → NaN. */
export function centimesDepuisSaisie(v: string): number {
  const t = v.replace(/[\s €]/g, '').replace(',', '.')
  if (t === '') return 0
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return NaN
  return Math.round(Number(t) * 100)
}

/** Le détail saisi ligne par ligne, en centimes. Une ligne vide ou à 0 n'est pas gardée. */
export function detailDepuisSaisie(d: Record<string, string>): DetailPrix {
  const r: Record<string, number> = {}
  for (const [k, v] of Object.entries(d)) { const c = centimesDepuisSaisie(v); if (c !== 0) r[k] = c }
  return r as DetailPrix
}

export type SaisieOffreDetaillee = {
  detail: Record<string, string>; equipements: string[]
  valable_jusqu_au: string; message: string; inclus: string; paiement: string; annulation: string
}
export type OffreDetaillee = SaisieOffre & { detail_prix: DetailPrix; equipements: Equipement[] }

/**
 * Une offre écrite par l'autocariste lui-même (espace, lien de sollicitation, confirmation
 * d'un prix donné au téléphone) : le prix EST la somme du détail, jamais un champ à part.
 * Une seule règle pour les trois chemins.
 */
export function preparerOffreDetaillee(s: SaisieOffreDetaillee, d: DemandePlateforme, aujourdhui: string): { erreurs: string[]; offre: OffreDetaillee } {
  const detail = detailDepuisSaisie(s.detail)
  const eDetail = erreursDetailPrix(detail)
  const prix = eDetail.length ? 0 : sommeDetail(detail)
  const offre: OffreDetaillee = {
    prix_ttc_centimes: prix, valable_jusqu_au: s.valable_jusqu_au, message: s.message.trim(),
    inclus: s.inclus.trim(), paiement: s.paiement.trim(), annulation: s.annulation.trim(),
    detail_prix: detail, equipements: s.equipements as Equipement[],
  }
  const eOffre = erreursOffre(offre, d, aujourdhui).filter(x => !(eDetail.length && x.startsWith('Prix TTC')))
  return { erreurs: [...eDetail, ...erreursEquipements(s.equipements), ...eOffre], offre }
}

/**
 * Avis en ligne : comment ils sont recueillis (art. L.111-7-2 et D.111-17 du Code de la
 * consommation). Affiché à côté des notes.
 */
export const MENTION_AVIS = 'Avis : seuls les clients qui ont choisi un autocariste sur la plateforme peuvent le noter, après la date de leur voyage, une fois par voyage ; aucun avis n’est retiré ni modifié en raison de sa note.'

export type SaisieAvis = { realise: boolean; carConforme: boolean | null; prixConforme: boolean | null; note: number | null; noteConducteur: number | null; texte: string }

/** Les erreurs d'un avis — vide s'il est correct. Si le voyage n'a pas eu lieu, rien n'est à noter. */
export function erreursAvis(a: SaisieAvis): string[] {
  const e: string[] = []
  const note5 = (n: number | null) => n === null || (Number.isInteger(n) && n >= 1 && n <= 5)
  if (a.realise) {
    if (a.note === null) e.push('Donnez une note à l’autocariste (1 à 5).')
    if (a.carConforme === null) e.push('Dites si le car était celui promis.')
    if (a.prixConforme === null) e.push('Dites si le prix payé était celui de l’offre.')
  }
  if (!note5(a.note) || !note5(a.noteConducteur)) e.push('Note invalide (1 à 5).')
  if (a.texte.length > 1000) e.push('Commentaire : 1 000 caractères au plus.')
  return e
}

/** Photos des cars : 6 au plus par autocariste, réduites dans le navigateur avant l'envoi. */
export const PHOTOS_MAX = 6
/** Sous la limite d'un envoi vers une action serveur (1 Mo par défaut). */
export const PHOTO_OCTETS_MAX = 950_000
export const TYPES_PHOTO: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

export function erreursPhoto(f: { type: string; size: number }, dejaEnLigne: number): string[] {
  const e: string[] = []
  if (!TYPES_PHOTO[f.type]) e.push('Format accepté : JPEG, PNG ou WebP.')
  if (f.size <= 0) e.push('Choisissez une photo.')
  if (f.size > PHOTO_OCTETS_MAX) e.push('Photo trop lourde, même réduite : essayez-en une autre.')
  if (dejaEnLigne >= PHOTOS_MAX) e.push(`${PHOTOS_MAX} photos au plus : retirez-en une d’abord.`)
  return e
}

/* ───── QUALIFICATION DU PROSPECT (facultative, APRÈS l'envoi de la demande) ─────
   Chaque champ ajouté AVANT l'envoi fait perdre des demandes. Après, le prospect attend
   ses offres : il est déjà engagé et répond volontiers. Ces questions vivent donc sur sa
   page privée, jamais sur le formulaire d'accueil.

   Listes FERMÉES : on n'enregistre que des valeurs connues, jamais du texte libre qu'il
   faudrait relire — sauf la fonction, qui ne peut pas s'énumérer. */
export const RECURRENCES = ['jamais', 'annuel', 'plusieurs_par_an', 'mensuel'] as const
export type Recurrence = typeof RECURRENCES[number]
export const LIBELLE_RECURRENCE: Record<Recurrence, string> = {
  jamais: 'C’est un voyage unique',
  annuel: 'Une fois par an environ',
  plusieurs_par_an: 'Plusieurs fois par an',
  mensuel: 'Tous les mois ou presque',
}

export const SOUPLESSES = ['aucune', 'un_jour', 'trois_jours', 'large'] as const
export type Souplesse = typeof SOUPLESSES[number]
export const LIBELLE_SOUPLESSE: Record<Souplesse, string> = {
  aucune: 'Les dates sont fixes',
  un_jour: 'À un jour près',
  trois_jours: 'À trois jours près',
  large: 'Très souple, dites-moi ce qui coûte le moins cher',
}

export const CANAUX = ['telephone', 'email', 'whatsapp'] as const
export type Canal = typeof CANAUX[number]
export const LIBELLE_CANAL: Record<Canal, string> = {
  telephone: 'Par téléphone',
  email: 'Par e-mail',
  whatsapp: 'Par WhatsApp',
}

export type Qualification = {
  /** Ce voyage se répète-t-il ? La question la plus utile, et celle que personne ne pose. */
  recurrence?: Recurrence | null
  /** La personne décide-t-elle seule, ou faut-il un vote, un conseil, une direction ? */
  decideur?: boolean | null
  /** Date avant laquelle la décision sera prise (AAAA-MM-JJ) : dit quand relancer. */
  decision_avant?: string | null
  /** Des dates souples laissent l'autocariste proposer un car moins cher. */
  souplesse?: Souplesse | null
  /** Président, trésorier, responsable des achats… : oriente le discours. */
  fonction?: string | null
  canal?: Canal | null
}

/** Ce qui empêche d'enregistrer ces réponses — vide si tout va bien. Tout est facultatif. */
export function erreursQualification(q: Qualification, aujourdhui: string): string[] {
  const e: string[] = []
  if (q.recurrence != null && !RECURRENCES.includes(q.recurrence)) e.push('Réponse inconnue sur la répétition du voyage.')
  if (q.souplesse != null && !SOUPLESSES.includes(q.souplesse)) e.push('Réponse inconnue sur la souplesse des dates.')
  if (q.canal != null && !CANAUX.includes(q.canal)) e.push('Moyen de contact inconnu.')
  if (q.fonction != null && q.fonction.length > 120) e.push('Fonction trop longue (120 caractères au plus).')
  if (q.decision_avant != null && q.decision_avant !== '') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(q.decision_avant)) e.push('Date de décision invalide.')
    else if (q.decision_avant < aujourdhui) e.push('La date de décision est déjà passée.')
  }
  return e
}

/** Vide tant que rien n'a été répondu : la page sait alors qu'il faut encore demander. */
export function qualificationVide(q: Qualification | null | undefined): boolean {
  if (!q) return true
  return !q.recurrence && q.decideur == null && !q.decision_avant && !q.souplesse && !q.fonction && !q.canal
}
