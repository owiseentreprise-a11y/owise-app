/**
 * Module AUTOCAR — les réglages : une seule source pour chaque chiffre.
 *
 * Tous les montants (HT) vivent en base, dans les tables autocar_*, et sont
 * modifiables par l'administrateur. Ce fichier ne contient AUCUN prix : il
 * décrit leur forme et vérifie qu'ils sont cohérents avant que le moteur s'en
 * serve. Les limites LÉGALES (conduite, repos, amplitude) ne sont pas des
 * réglages : elles sont dans reglementation.ts, avec leurs sources.
 *
 * Module détachable (AUTOCAR.md § 6) : ce dossier n'importe rien du reste du site.
 */
import { prixPassage, type PassagePeage } from './peages'

export type Categorie = {
  code: string
  nom: string
  places_min: number
  places_max: number
  essieux: 2 | 3
  prise_en_charge: number
  /** Par km ROULÉ, à vide compris. */
  prix_km: number
  /** Heure de conducteur, dépôt → dépôt. */
  prix_heure: number
  minimum_journee: number
  minimum_court: number
  ordre: number
  actif: boolean
}

export type Lieu = {
  code: string
  nom: string
  nuit_conducteur: number
  pays: string[]
  prefixes_postaux: string[]
  communes: string[]
  altitude_min: number | null
  mois: number[]
  priorite: number
  actif: boolean
}

export type Pays = {
  code: string
  nom: string
  mode_peage: 'coef_voiture' | 'par_km' | 'aucun'
  peage_classe3: number
  peage_classe4: number
  taxe_par_jour: number
  /** null : TVA non vérifiée pour ce pays — le moteur refuse alors de chiffrer sa part. */
  tva_pct: number | null
  note: string | null
}

export type Parametres = {
  repas_conducteur: number
  deuxieme_conducteur_minimum: number
  coef_temps_car: number
  stationnement_par_jour: number
  equipement_hiver_par_jour: number
  majoration_tardive_pct: number
  delai_tardif_jours: number
  marge_pct: number
  arrondi_euros: number
  acompte_pct: number
  acompte_total_si_moins_de_jours: number
  age_max_vehicule_ans: number
  /** Le solde est dû au plus tard N jours avant le départ. */
  solde_jours_avant_depart: number
  validite_devis_jours: number
  /** Heure de dépassement HT, de 6 h à 21 h, puis de 21 h à 6 h. Le km de dépassement = prix_km de la catégorie. */
  depassement_heure_jour: number
  depassement_heure_nuit: number
  /** Facturation par tranche entamée (minutes). */
  depassement_pas_minutes: number
  nettoyage_exceptionnel_heure: number
  /** Un voyage d'un jour dont l'amplitude ne dépasse pas ce seuil (min) paie le minimum court. */
  duree_max_court_minutes: number
  /** Attente prévue et chiffrée après l'arrivée d'un vol ou d'un train (min) ; au-delà, dépassement. */
  attente_arrivee_minutes: number
  /** Kilomètres COMPRIS dans une journée de mise à disposition.
   *  Le client qui loue un car à la journée ne sait pas combien de kilomètres il fera :
   *  le métier annonce donc un forfait (« journée, 200 km inclus »), et l'autocariste
   *  ajuste dans sa vraie offre. Valeur de DÉPART proposée le 2026-12-05, à valider par
   *  l'exploitant (cahier § 4) : elle fixe directement le prix d'une mise à disposition. */
  mad_km_inclus_par_jour: number
}

/** Un palier du barème d'annulation : de jours_min à jours_max jours avant le départ (null = sans limite). */
export type PalierAnnulation = { jours_min: number; jours_max: number | null; pourcentage: number }

export type OptionDevis = {
  code: string
  nom: string
  /** null : au réel ou sur devis. */
  prix_ht: number | null
  unite: 'voyage' | 'vehicule' | 'jour_vehicule' | 'au_reel' | 'sur_devis'
  actif: boolean
  ordre: number
  note: string | null
}

/**
 * Un lieu où un autocar paie pour stationner (site touristique, ville). Le prix
 * est celui que PAIE UN CAR, relevé sur une source datée ; il est refacturé au
 * client sur une ligne à part. Un lieu sans prix vérifié reste « au réel ».
 */
export type Stationnement = {
  code: string
  nom: string
  commune: string
  code_postal: string | null
  /**
   * forfait_passage : une fois par arrêt, quelle que soit sa durée ;
   * forfait_24h     : par tranche de 24 h entamée ;
   * par_heure       : par heure entamée, plafonnée par jour si plafond_jour_ht ;
   * paliers         : forfait selon la durée (« jusqu'à 2 h », « jusqu'à 6 h »…) ;
   * gratuit         : rien à payer (noté pour ne pas le chercher deux fois) ;
   * au_reel         : prix inconnu ou variable, refacturé sur justificatif.
   */
  mode: 'forfait_passage' | 'forfait_24h' | 'par_heure' | 'paliers' | 'gratuit' | 'au_reel'
  /** Par passage, par 24 h ou par heure selon le mode ; null pour paliers / gratuit / au_reel. */
  prix_ht: number | null
  /** Mode paliers : « jusqu'à `heures` h → `prix_ht` », durées croissantes. */
  paliers: { heures: number; prix_ht: number }[]
  /** Prix des mois de haute saison (mois_haute), si le lieu en a un. */
  prix_haute_ht: number | null
  mois_haute: number[]
  plafond_jour_ht: number | null
  /**
   * Montant facturé au moins à chaque passage, même pour une simple dépose (0 min) :
   * décision de l'exploitant, pour ne jamais perdre d'argent quand le coût réel est incertain.
   */
  minimum_ht: number | null
  reservation_obligatoire: boolean
  source_url: string | null
  /** AAAA-MM-JJ : jour où le prix a été lu sur la source. */
  verifie_le: string | null
  actif: boolean
  note: string | null
}

/** Une mention imprimée sur chaque devis (responsabilité, carburant, retard de paiement…). */
export type Mention = { code: string; texte: string; ordre: number; actif: boolean }

/** Un jour où le transport d'enfants est interdit (arrêté annuel), AAAA-MM-JJ. */
export type JourInterditEnfants = { jour: string; source_url: string }

/** Une période qui revient chaque année (MM-JJ → MM-JJ, peut passer le 31 décembre). */
export type Saison = {
  code: string
  nom: string
  debut: string
  fin: string
  /** 1 = lundi … 7 = dimanche ; vide = tous les jours. */
  jours_semaine: number[]
  majoration_pct: number
  actif: boolean
  note: string | null
}

/** Un trajet d'autoroute courant, avec ses passages exacts dans les grilles Sanef / SAPN (peages.ts). */
export type LiaisonPeage = { code: string; nom: string; passages: PassagePeage[]; actif: boolean; note: string | null }

export type Reglages = {
  categories: Categorie[]
  lieux: Lieu[]
  pays: Pays[]
  saisons: Saison[]
  annulation: PalierAnnulation[]
  options: OptionDevis[]
  stationnements: Stationnement[]
  mentions: Mention[]
  joursInterditsEnfants: JourInterditEnfants[]
  liaisonsPeage: LiaisonPeage[]
  parametres: Parametres
}

/** Les nombres arrivent de Postgres en texte (numeric) : on les convertit une fois, ici. */
const n = (v: unknown): number => (v === null || v === undefined || v === '' ? NaN : Number(v))

export function normaliserReglages(brut: {
  categories: Record<string, unknown>[]
  lieux: Record<string, unknown>[]
  pays: Record<string, unknown>[]
  saisons: Record<string, unknown>[]
  annulation: Record<string, unknown>[]
  options: Record<string, unknown>[]
  stationnements: Record<string, unknown>[]
  mentions: Record<string, unknown>[]
  joursInterditsEnfants: Record<string, unknown>[]
  liaisonsPeage: Record<string, unknown>[]
  parametres: Record<string, unknown>
}): Reglages {
  const p = brut.parametres
  return {
    categories: brut.categories.map(c => ({
      code: String(c.code), nom: String(c.nom),
      places_min: n(c.places_min), places_max: n(c.places_max), essieux: n(c.essieux) as 2 | 3,
      prise_en_charge: n(c.prise_en_charge), prix_km: n(c.prix_km), prix_heure: n(c.prix_heure),
      minimum_journee: n(c.minimum_journee), minimum_court: n(c.minimum_court),
      ordre: n(c.ordre), actif: c.actif !== false,
    })).sort((a, b) => a.places_min - b.places_min),
    lieux: brut.lieux.map(l => ({
      code: String(l.code), nom: String(l.nom), nuit_conducteur: n(l.nuit_conducteur),
      pays: (l.pays as string[] | null) ?? [], prefixes_postaux: (l.prefixes_postaux as string[] | null) ?? [],
      communes: (l.communes as string[] | null) ?? [],
      altitude_min: l.altitude_min == null ? null : n(l.altitude_min),
      mois: ((l.mois as unknown[] | null) ?? []).map(n), priorite: n(l.priorite), actif: l.actif !== false,
    })).sort((a, b) => a.priorite - b.priorite),
    pays: brut.pays.map(x => ({
      code: String(x.code), nom: String(x.nom), mode_peage: x.mode_peage as Pays['mode_peage'],
      peage_classe3: n(x.peage_classe3), peage_classe4: n(x.peage_classe4), taxe_par_jour: n(x.taxe_par_jour),
      tva_pct: x.tva_pct == null ? null : n(x.tva_pct), note: x.note == null ? null : String(x.note),
    })),
    saisons: brut.saisons.map(x => ({
      code: String(x.code), nom: String(x.nom), debut: String(x.debut), fin: String(x.fin),
      jours_semaine: ((x.jours_semaine as unknown[] | null) ?? []).map(n),
      majoration_pct: n(x.majoration_pct), actif: x.actif !== false, note: x.note == null ? null : String(x.note),
    })),
    annulation: brut.annulation.map(x => ({
      jours_min: n(x.jours_min), jours_max: x.jours_max == null ? null : n(x.jours_max), pourcentage: n(x.pourcentage),
    })).sort((a, b) => a.jours_min - b.jours_min),
    options: brut.options.map(x => ({
      code: String(x.code), nom: String(x.nom), prix_ht: x.prix_ht == null ? null : n(x.prix_ht),
      unite: x.unite as OptionDevis['unite'], actif: x.actif !== false, ordre: n(x.ordre), note: x.note == null ? null : String(x.note),
    })).sort((a, b) => a.ordre - b.ordre),
    stationnements: brut.stationnements.map(x => ({
      code: String(x.code), nom: String(x.nom), commune: String(x.commune),
      code_postal: x.code_postal == null ? null : String(x.code_postal),
      mode: x.mode as Stationnement['mode'],
      prix_ht: x.prix_ht == null ? null : n(x.prix_ht),
      paliers: ((x.paliers as { heures: unknown; prix_ht: unknown }[] | null) ?? []).map(p => ({ heures: n(p.heures), prix_ht: n(p.prix_ht) })),
      prix_haute_ht: x.prix_haute_ht == null ? null : n(x.prix_haute_ht),
      mois_haute: ((x.mois_haute as unknown[] | null) ?? []).map(n),
      plafond_jour_ht: x.plafond_jour_ht == null ? null : n(x.plafond_jour_ht),
      minimum_ht: x.minimum_ht == null ? null : n(x.minimum_ht),
      reservation_obligatoire: x.reservation_obligatoire === true,
      source_url: x.source_url == null ? null : String(x.source_url),
      verifie_le: x.verifie_le == null ? null : String(x.verifie_le).slice(0, 10),
      actif: x.actif !== false, note: x.note == null ? null : String(x.note),
    })).sort((a, b) => a.code.localeCompare(b.code)),
    mentions: brut.mentions.map(x => ({ code: String(x.code), texte: String(x.texte), ordre: n(x.ordre), actif: x.actif !== false }))
      .sort((a, b) => a.ordre - b.ordre),
    joursInterditsEnfants: brut.joursInterditsEnfants.map(x => ({ jour: String(x.jour).slice(0, 10), source_url: String(x.source_url) }))
      .sort((a, b) => a.jour.localeCompare(b.jour)),
    liaisonsPeage: brut.liaisonsPeage.map(x => ({
      code: String(x.code), nom: String(x.nom), passages: ((x.passages as PassagePeage[] | null) ?? []),
      actif: x.actif !== false, note: x.note == null ? null : String(x.note),
    })).sort((a, b) => a.code.localeCompare(b.code)),
    parametres: {
      repas_conducteur: n(p.repas_conducteur), deuxieme_conducteur_minimum: n(p.deuxieme_conducteur_minimum),
      coef_temps_car: n(p.coef_temps_car), stationnement_par_jour: n(p.stationnement_par_jour),
      equipement_hiver_par_jour: n(p.equipement_hiver_par_jour),
      majoration_tardive_pct: n(p.majoration_tardive_pct), delai_tardif_jours: n(p.delai_tardif_jours),
      marge_pct: n(p.marge_pct), arrondi_euros: n(p.arrondi_euros), acompte_pct: n(p.acompte_pct),
      acompte_total_si_moins_de_jours: n(p.acompte_total_si_moins_de_jours),
      age_max_vehicule_ans: n(p.age_max_vehicule_ans),
      solde_jours_avant_depart: n(p.solde_jours_avant_depart), validite_devis_jours: n(p.validite_devis_jours),
      depassement_heure_jour: n(p.depassement_heure_jour), depassement_heure_nuit: n(p.depassement_heure_nuit),
      depassement_pas_minutes: n(p.depassement_pas_minutes), nettoyage_exceptionnel_heure: n(p.nettoyage_exceptionnel_heure),
      duree_max_court_minutes: n(p.duree_max_court_minutes),
      attente_arrivee_minutes: n(p.attente_arrivee_minutes),
      /* Le ?? 200 couvre la fenêtre où la colonne n'existe pas encore en base :
         mieux vaut la valeur de départ qu'un prix vide à l'écran. */
      mad_km_inclus_par_jour: n(p.mad_km_inclus_par_jour ?? 200),
    },
  }
}

/**
 * Tout ce qui empêcherait un devis juste. Le moteur refuse de chiffrer tant que
 * la liste n'est pas vide : mieux vaut « pas de prix » qu'un prix faux.
 */
export function problemesReglages(r: Reglages): string[] {
  const pb: string[] = []
  const actives = r.categories.filter(c => c.actif).sort((a, b) => a.places_min - b.places_min)
  if (actives.length === 0) pb.push('aucune catégorie de véhicule active')
  for (const c of r.categories) {
    for (const k of ['places_min', 'places_max', 'prise_en_charge', 'prix_km', 'prix_heure', 'minimum_journee', 'minimum_court'] as const) {
      if (!Number.isFinite(c[k]) || c[k] < 0) pb.push(`catégorie ${c.code} : ${k} invalide (${c[k]})`)
    }
    if (c.places_max < c.places_min) pb.push(`catégorie ${c.code} : places_max < places_min`)
    if (c.essieux !== 2 && c.essieux !== 3) pb.push(`catégorie ${c.code} : essieux doit valoir 2 ou 3`)
  }
  /* Les tranches de places doivent se suivre sans trou ni chevauchement :
     sinon un groupe de 36 personnes n'aurait aucun car, ou deux. */
  for (let i = 1; i < actives.length; i++) {
    const avant = actives[i - 1], apres = actives[i]
    if (apres.places_min !== avant.places_max + 1) {
      pb.push(`tranches de places : ${avant.code} finit à ${avant.places_max}, ${apres.code} commence à ${apres.places_min} (attendu ${avant.places_max + 1})`)
    }
  }
  if (!r.lieux.some(l => l.actif && l.code === 'defaut')) pb.push('lieu « defaut » absent ou inactif : un lieu inconnu n’aurait pas de prix de nuit')
  for (const l of r.lieux) {
    if (!Number.isFinite(l.nuit_conducteur) || l.nuit_conducteur < 0) pb.push(`lieu ${l.code} : nuit_conducteur invalide`)
    if (l.mois.some(m => !(m >= 1 && m <= 12))) pb.push(`lieu ${l.code} : mois hors 1-12`)
  }
  if (!r.pays.some(p => p.code === 'FR' && p.tva_pct != null)) pb.push('pays FR absent, ou sans TVA')
  for (const p of r.pays) {
    for (const k of ['peage_classe3', 'peage_classe4', 'taxe_par_jour'] as const) {
      if (!Number.isFinite(p[k]) || p[k] < 0) pb.push(`pays ${p.code} : ${k} invalide`)
    }
  }
  const MMJJ = /^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/
  for (const x of r.saisons) {
    if (!MMJJ.test(x.debut) || !MMJJ.test(x.fin)) pb.push(`saison ${x.code} : dates au format MM-JJ attendues (${x.debut} → ${x.fin})`)
    if (!Number.isFinite(x.majoration_pct) || x.majoration_pct < -50 || x.majoration_pct > 200) pb.push(`saison ${x.code} : majoration invalide (${x.majoration_pct})`)
    if (x.jours_semaine.some(j => !(j >= 1 && j <= 7))) pb.push(`saison ${x.code} : jour de semaine hors 1-7`)
  }
  /* Barème d'annulation : de 0 jour à l'infini, sans trou ni chevauchement,
     et jamais moins cher en se rapprochant du départ. */
  const bar = [...r.annulation].sort((a, b) => a.jours_min - b.jours_min)
  if (bar.length === 0 || bar[0].jours_min !== 0) pb.push('barème d’annulation : il doit commencer à 0 jour (le jour même)')
  for (let i = 0; i < bar.length; i++) {
    const x = bar[i]
    if (!Number.isFinite(x.pourcentage) || x.pourcentage < 0 || x.pourcentage > 100) pb.push(`barème d’annulation : ${x.pourcentage} % hors 0-100`)
    if (i < bar.length - 1) {
      if (x.jours_max == null) pb.push(`barème d’annulation : le palier « ${x.jours_min} jours et plus » n’est pas le dernier`)
      else if (bar[i + 1].jours_min !== x.jours_max + 1) pb.push(`barème d’annulation : trou ou chevauchement entre ${x.jours_max} et ${bar[i + 1].jours_min} jours`)
      if (bar[i + 1].pourcentage > x.pourcentage) pb.push(`barème d’annulation : annuler à ${bar[i + 1].jours_min} jours coûterait plus cher qu’à ${x.jours_min} jours`)
    } else if (x.jours_max != null) pb.push('barème d’annulation : le dernier palier doit être sans limite (jours_max vide)')
  }
  for (const o of r.options) {
    if ((o.unite === 'au_reel' || o.unite === 'sur_devis') !== (o.prix_ht == null)) pb.push(`option ${o.code} : un prix fixe va avec une unité, « au réel » et « sur devis » vont sans prix`)
    if (o.prix_ht != null && (!Number.isFinite(o.prix_ht) || o.prix_ht < 0)) pb.push(`option ${o.code} : prix invalide`)
  }
  for (const s of r.stationnements) {
    const q = `stationnement ${s.code}`
    if (!['forfait_passage', 'forfait_24h', 'par_heure', 'paliers', 'gratuit', 'au_reel'].includes(s.mode)) pb.push(`${q} : mode inconnu (${s.mode})`)
    const sansPrix = s.mode === 'gratuit' || s.mode === 'au_reel'
    if ((sansPrix || s.mode === 'paliers') !== (s.prix_ht == null)) pb.push(`${q} : un prix va avec un forfait ou un tarif horaire ; paliers, « gratuit » et « au réel » vont sans prix_ht`)
    if ((s.mode === 'paliers') !== (s.paliers.length > 0)) pb.push(`${q} : des paliers vont avec le mode « paliers », et lui seul`)
    s.paliers.forEach((p, i) => {
      if (!(p.heures > 0) || !(p.prix_ht >= 0)) pb.push(`${q} : palier ${i + 1} invalide`)
      if (i > 0 && !(p.heures > s.paliers[i - 1].heures)) pb.push(`${q} : paliers pas rangés par durée croissante`)
      if (i > 0 && p.prix_ht < s.paliers[i - 1].prix_ht) pb.push(`${q} : rester plus longtemps ne peut pas coûter moins cher (palier ${i + 1})`)
    })
    if (s.prix_haute_ht != null && s.mode === 'paliers') pb.push(`${q} : la haute saison ne s'applique pas aux paliers`)
    for (const [k, v] of [['prix_ht', s.prix_ht], ['prix_haute_ht', s.prix_haute_ht], ['plafond_jour_ht', s.plafond_jour_ht], ['minimum_ht', s.minimum_ht]] as const) {
      if (v != null && (!Number.isFinite(v) || v < 0)) pb.push(`${q} : ${k} invalide`)
    }
    if ((s.prix_haute_ht != null) !== (s.mois_haute.length > 0)) pb.push(`${q} : un prix de haute saison va avec ses mois, et inversement`)
    if (s.mois_haute.some(m => !(m >= 1 && m <= 12))) pb.push(`${q} : mois hors 1-12`)
    if (s.minimum_ht != null && s.mode === 'au_reel') pb.push(`${q} : un minimum ne s'applique pas à un prix refacturé au réel`)
    if (s.plafond_jour_ht != null && s.mode !== 'par_heure') pb.push(`${q} : un plafond journalier ne s'applique qu'à un tarif horaire`)
    /* Un prix sans source n'est pas un prix vérifié : il aurait été recopié de mémoire. */
    if (!sansPrix && (!s.source_url || !s.verifie_le)) pb.push(`${q} : prix sans source ni date de vérification`)
  }
  /* La mention de responsabilité est exigée par l'exploitant : elle ne peut pas disparaître du devis. */
  if (!r.mentions.some(m => m.code === 'responsabilite' && m.actif && m.texte.trim())) pb.push('mention « responsabilite » absente ou inactive : le devis doit dire que le transporteur reste seul responsable envers le client')
  for (const m of r.mentions) if (!m.texte.trim()) pb.push(`mention ${m.code} : texte vide`)
  /* Un trajet d'autoroute dont un passage n'est pas dans les grilles serait facturé à tort : refusé ici. */
  for (const l of r.liaisonsPeage.filter(x => x.actif)) {
    if (!l.passages.length) pb.push(`trajet d'autoroute ${l.code} : aucun passage`)
    for (const p of l.passages) for (const e of [2, 3]) {
      if (prixPassage(p, e) == null) pb.push(`trajet d'autoroute ${l.code} : passage ${JSON.stringify(p)} absent des grilles (car à ${e} essieux)`)
    }
  }
  for (const j of r.joursInterditsEnfants) if (!/^\d{4}-\d{2}-\d{2}$/.test(j.jour)) pb.push(`jour interdit aux enfants invalide : ${j.jour}`)
  const pa = r.parametres
  for (const [k, v] of Object.entries(pa)) {
    if (Array.isArray(v)) { if (v.some(m => !(m >= 1 && m <= 12))) pb.push(`paramètre ${k} : mois hors 1-12`) }
    else if (!Number.isFinite(v) || v < 0) pb.push(`paramètre ${k} invalide (${v})`)
  }
  if (pa.coef_temps_car < 1) pb.push('coef_temps_car < 1 : un autocar ne va pas plus vite qu’une voiture')
  if (pa.acompte_pct > 100) pb.push('acompte_pct > 100')
  if (pa.acompte_total_si_moins_de_jours < pa.solde_jours_avant_depart) pb.push(`paiement total exigé à moins de ${pa.acompte_total_si_moins_de_jours} jours, mais solde dû à J-${pa.solde_jours_avant_depart} : une réservation entre les deux aurait un solde déjà en retard`)
  if (pa.depassement_pas_minutes < 1) pb.push('depassement_pas_minutes doit valoir au moins 1')
  return pb
}

/** La catégorie d'un groupe qui tient dans un seul véhicule ; null au-delà (plusieurs cars : voir le moteur). */
export function categoriePour(r: Reglages, passagers: number): Categorie | null {
  return r.categories.filter(c => c.actif).find(c => passagers >= c.places_min && passagers <= c.places_max) ?? null
}

/** Comparaison de noms de communes sans accents, casse ni tirets. */
const simplifier = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[-'’\s]+/g, ' ').trim()

/**
 * Le prix de nuit du conducteur pour un lieu : la première règle (par priorité)
 * dont TOUTES les conditions renseignées sont vraies. « defaut » n'en a aucune.
 */
export function lieuPour(r: Reglages, ou: { pays: string; codePostal?: string | null; commune?: string | null; altitude?: number | null; mois: number }): Lieu | null {
  for (const l of r.lieux) {
    if (!l.actif) continue
    if (l.pays.length && !l.pays.includes(ou.pays)) continue
    if (l.prefixes_postaux.length && !(ou.codePostal && l.prefixes_postaux.some(p => ou.codePostal!.startsWith(p)))) {
      /* Lourdes est reconnue par son code postal OU son nom. */
      if (!(l.communes.length && ou.commune && l.communes.some(c => simplifier(c) === simplifier(ou.commune!)))) continue
    } else if (!l.prefixes_postaux.length && l.communes.length) {
      if (!(ou.commune && l.communes.some(c => simplifier(c) === simplifier(ou.commune!)))) continue
    }
    if (l.altitude_min != null && !(ou.altitude != null && ou.altitude >= l.altitude_min)) continue
    if (l.mois.length && !l.mois.includes(ou.mois)) continue
    return l
  }
  return null
}

/**
 * La saison du jour de départ : parmi les périodes actives qui couvrent ce jour
 * (et ce jour de semaine), la PLUS FORTE majoration — jamais un cumul.
 * `jour` est la date de départ au format AAAA-MM-JJ, lue à l'heure de Paris
 * par l'appelant. null : aucune période ne s'applique (majoration 0 %).
 */
export function saisonPour(r: Reglages, jour: string): Saison | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(jour)
  if (!m) throw new Error(`date de départ invalide : ${jour}`)
  const mmjj = `${m[2]}-${m[3]}`
  /* Jour de semaine calculé sur la date civile seule, sans fuseau : 1 = lundi. */
  const js = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()
  const jourSemaine = js === 0 ? 7 : js
  let retenue: Saison | null = null
  for (const x of r.saisons) {
    if (!x.actif) continue
    const dedans = x.debut <= x.fin ? mmjj >= x.debut && mmjj <= x.fin : mmjj >= x.debut || mmjj <= x.fin
    if (!dedans) continue
    if (x.jours_semaine.length && !x.jours_semaine.includes(jourSemaine)) continue
    if (!retenue || x.majoration_pct > retenue.majoration_pct) retenue = x
  }
  return retenue
}

/** Le pourcentage du prix TTC dû si le client annule `joursAvantDepart` jours avant le départ. */
export function pourcentageAnnulation(r: Reglages, joursAvantDepart: number): number {
  if (!Number.isInteger(joursAvantDepart) || joursAvantDepart < 0) return 100
  const p = r.annulation.find(x => joursAvantDepart >= x.jours_min && (x.jours_max == null || joursAvantDepart <= x.jours_max))
  /* Barème troué (refusé par problemesReglages) : on ne fait jamais cadeau d'une annulation. */
  return p ? p.pourcentage : 100
}

/** Nombre de jours civils entre deux dates AAAA-MM-JJ (b - a). */
export function joursEntre(a: string, b: string): number {
  const d = (x: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(x); if (!m) throw new Error(`date invalide : ${x}`); return Date.UTC(+m[1], +m[2] - 1, +m[3]) }
  return Math.round((d(b) - d(a)) / 86400000)
}

/**
 * L'échéancier d'un dossier : acompte à la réservation, solde au plus tard
 * J-solde_jours_avant_depart. Réservation tardive : tout à la réservation.
 * Montants en centimes pour ne jamais perdre un centime à l'arrondi.
 */
export function echeancier(r: Reglages, totalTtcCentimes: number, jourReservation: string, jourDepart: string): {
  acompteCentimes: number; soldeCentimes: number; jourSolde: string; toutALaReservation: boolean
} {
  const pa = r.parametres
  const delai = joursEntre(jourReservation, jourDepart)
  const tout = delai < pa.acompte_total_si_moins_de_jours
  const acompte = tout ? totalTtcCentimes : Math.round((totalTtcCentimes * pa.acompte_pct) / 100)
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(jourDepart)!
  const jourSolde = tout ? jourReservation : new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] - pa.solde_jours_avant_depart)).toISOString().slice(0, 10)
  return { acompteCentimes: acompte, soldeCentimes: totalTtcCentimes - acompte, jourSolde, toutALaReservation: tout }
}

/**
 * Prix HT d'un dépassement d'horaire : par tranche ENTAMÉE de
 * depassement_pas_minutes, au tarif de jour ou de nuit (21 h - 6 h) selon
 * l'heure de début du dépassement (minutes depuis minuit, heure locale).
 */
export function prixDepassementHeures(r: Reglages, minutes: number, debutMinutesDepuisMinuit: number): number {
  if (!(minutes > 0)) return 0
  const pa = r.parametres
  const tranches = Math.ceil(minutes / pa.depassement_pas_minutes)
  const heure = ((debutMinutesDepuisMinuit % 1440) + 1440) % 1440
  const nuit = heure >= 21 * 60 || heure < 6 * 60
  const tarif = nuit ? pa.depassement_heure_nuit : pa.depassement_heure_jour
  return Math.round(tranches * (pa.depassement_pas_minutes / 60) * tarif * 100) / 100
}

/**
 * Ce qu'un car paie pour stationner `minutes` à un lieu, le mois `mois` (1-12).
 * null : rien à chiffrer (gratuit, au réel, ou arrêt de 0 minute — une dépose
 * ou une reprise ne stationne pas).
 */
export function prixStationnement(s: Stationnement, minutes: number, mois: number): { quantite: number; unite: string; prixUnitaire: number } | null {
  const p = prixSelonGrille(s, minutes, mois)
  /* Le minimum de l'exploitant : facturé dès qu'on passe, même pour une dépose sans attente. */
  if (s.minimum_ht == null || s.mode === 'au_reel') return p
  if (p && p.quantite * p.prixUnitaire >= s.minimum_ht) return p
  return { quantite: 1, unite: 'passage (minimum)', prixUnitaire: s.minimum_ht }
}

function prixSelonGrille(s: Stationnement, minutes: number, mois: number): { quantite: number; unite: string; prixUnitaire: number } | null {
  if (s.mode === 'gratuit' || s.mode === 'au_reel' || !(minutes > 0)) return null
  if (s.mode === 'paliers') {
    /* Le premier palier qui couvre la durée ; au-delà du dernier, on en reprend autant que nécessaire. */
    const p = s.paliers.find(x => minutes <= x.heures * 60)
    if (p) return { quantite: 1, unite: `jusqu'à ${p.heures} h`, prixUnitaire: p.prix_ht }
    const dernier = s.paliers[s.paliers.length - 1]
    return { quantite: Math.ceil(minutes / (dernier.heures * 60)), unite: `${dernier.heures} h`, prixUnitaire: dernier.prix_ht }
  }
  if (s.prix_ht == null) return null
  const prix = s.prix_haute_ht != null && s.mois_haute.includes(mois) ? s.prix_haute_ht : s.prix_ht
  if (s.mode === 'forfait_passage') return { quantite: 1, unite: 'passage', prixUnitaire: prix }
  if (s.mode === 'forfait_24h') return { quantite: Math.ceil(minutes / 1440), unite: '24 h', prixUnitaire: prix }
  const heures = Math.ceil(minutes / 60)
  if (s.plafond_jour_ht != null && heures * prix > s.plafond_jour_ht) return { quantite: 1, unite: 'jour (plafond)', prixUnitaire: s.plafond_jour_ht }
  return { quantite: heures, unite: 'heure', prixUnitaire: prix }
}
