/**
 * Module AUTOCAR — le calcul du devis.
 *
 * Entrée : un voyage décrit jour par jour (trajets mesurés, attentes, nuits
 * hors dépôt), le nombre de passagers et les options. Sortie : un devis
 * détaillé ligne par ligne, véhicule par véhicule, ou un REFUS motivé.
 *
 * Principes (AUTOCAR.md § 6) :
 * - aucun prix ici : tous les montants viennent des réglages (tables autocar_*) ;
 * - les règles de conduite viennent de reglementation.ts : un voyage interdit
 *   n'est jamais chiffré, il est refusé avec la raison ;
 * - mieux vaut « pas de prix » qu'un prix faux : toute donnée manquante ou
 *   incohérente donne un refus, jamais une valeur par défaut silencieuse ;
 * - les distances et durées sont MESURÉES par l'appelant (itinéraire réel) :
 *   ce fichier ne devine aucun kilomètre.
 */
import { deciderJournee, verifierRepos, verifierDureeVoyage, LIMITES, type Segment, type EvenementPlanning } from './reglementation'
import {
  problemesReglages, lieuPour, saisonPour, joursEntre, echeancier, prixStationnement, type Reglages, type Categorie,
} from './reglages'
import { compositionFlotte, PASSAGERS_MAX_AUTO } from './flotte'
import { prixPassage, PEAGES_TARIFS_DU } from './peages'

/* ── Ce que l'appelant fournit ───────────────────────────────────────────── */

/** Un trajet routier mesuré (itinéraire réel, pas à vol d'oiseau). */
export type Trajet = {
  libelle: string
  km: number
  /** Durée pour une VOITURE ; le moteur la convertit en durée autocar (coef_temps_car). */
  minutesVoiture: number
  /** Km par pays (codes ISO à 2 lettres) ; leur somme doit faire `km`. */
  kmParPays: Record<string, number>
  /** Péage d'une voiture sur la part des pays au mode « coef_voiture » (€). */
  peageVoiture: number
  /**
   * Trajet d'autoroute connu (autocar_liaisons_peage) : les péages FRANÇAIS du trajet sont
   * alors ceux des grilles officielles, au centime, et non plus estimés depuis la voiture.
   */
  liaisonPeage?: string | null
}

export type SegmentJour =
  | { type: 'route'; trajet: Trajet }
  /** Le groupe est sur place, le car l'attend — au lieu de stationnement `stationnement` (code) s'il est payant. */
  | { type: 'attente'; minutes: number; libelle?: string; stationnement?: string | null
      /** Le car attend l'arrivée d'un vol ou d'un train : la mention d'attente s'imprime au devis. */
      arrivee?: boolean }
  /** Prise ou fin de service, préparation, nettoyage. */
  | { type: 'service'; minutes: number; libelle?: string }

/** Le conducteur dort hors du dépôt ce soir-là. */
export type NuitHorsDepot = {
  pays: string
  codePostal?: string | null
  commune?: string | null
  altitude?: number | null
  /** L'hôtel du groupe offre la chambre du conducteur. */
  chambreOfferte?: boolean
}

export type JourVoyage = {
  /** AAAA-MM-JJ, heure de Paris. */
  date: string
  /** Prise de service, en minutes depuis minuit (heure locale). */
  heureDebut: number
  segments: SegmentJour[]
  nuit?: NuitHorsDepot | null
  /** Ce jour-là, le car reste dans le département de départ ou les départements voisins (mesuré par l'appelant). */
  trajetLocal?: boolean
}

export type DemandeDevis = {
  passagers: number
  /** Le groupe compte des passagers de moins de 18 ans. */
  enfants?: boolean
  /** Jour où le devis est établi (AAAA-MM-JJ) : réservation tardive, validité, échéancier. */
  jourDevis: string
  jours: JourVoyage[]
  options?: { code: string; quantite?: number }[]
}

/* ── Ce que le moteur rend ───────────────────────────────────────────────── */

export type Ligne = {
  code: string
  libelle: string
  quantite: number
  unite: string
  prixUnitaire: number
  /** HT, en euros, arrondi au centime. */
  montant: number
}

export type JourChiffre = {
  date: string
  decision: 'un_conducteur' | 'deux_conducteurs'
  conducteurs: 1 | 2
  amplitude: number
  conduite: number
  pausesAjoutees: number
  repasParConducteur: number
  planning: EvenementPlanning[]
  constats: string[]
}

export type ChiffrageVehicule = {
  categorie: Categorie
  lignes: Ligne[]
  totalHt: number
  jours: JourChiffre[]
  constats: string[]
}

export type Devis = {
  ok: true
  vehicules: (ChiffrageVehicule & { passagers: number })[]
  /** Options facturées une fois pour tout le voyage. */
  lignesVoyage: Ligne[]
  totalHt: number
  /** Taux moyen pondéré par les km de chaque pays. */
  tauxTva: number
  tvaCentimes: number
  totalTtcCentimes: number
  acompteCentimes: number
  soldeCentimes: number
  jourSolde: string
  toutALaReservation: boolean
  valableJusquAu: string
  mentions: string[]
}

export type Refus = { ok: false; raisons: string[] }

/* ── Outils ──────────────────────────────────────────────────────────────── */

const r2 = (x: number) => Math.round(x * 100) / 100
const hm = (min: number) => `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')}`
const ligne = (code: string, libelle: string, quantite: number, unite: string, prixUnitaire: number): Ligne =>
  ({ code, libelle, quantite: r2(quantite), unite, prixUnitaire: r2(prixUnitaire), montant: r2(quantite * prixUnitaire) })

function ajouterJours(jour: string, n: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(jour)
  if (!m) throw new Error(`date invalide : ${jour}`)
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n)).toISOString().slice(0, 10)
}

/**
 * Plages de repas du protocole du 30 avril 1974 (convention collective des
 * transports routiers, IDCC 16), art. 3 : le repas est dû quand le service
 * couvre ENTIÈREMENT 11 h 45 - 14 h 15, ou 18 h 45 - 21 h 15. Ce n'est pas un
 * prix (le montant du repas est un réglage) : c'est la règle qui les compte.
 */
const PLAGES_REPAS: [number, number][] = [[11 * 60 + 45, 14 * 60 + 15], [18 * 60 + 45, 21 * 60 + 15]]

function repasCouverts(debut: number, fin: number): number {
  let n = 0
  for (let jour = 0; jour * 1440 <= fin; jour++) {
    for (const [a, b] of PLAGES_REPAS) if (debut <= a + jour * 1440 && fin >= b + jour * 1440) n++
  }
  return n
}

/* ── Contrôle de la demande ──────────────────────────────────────────────── */

function problemesDemande(r: Reglages, d: DemandeDevis): string[] {
  const pb: string[] = []
  const DATE = /^\d{4}-\d{2}-\d{2}$/
  if (!Number.isInteger(d.passagers) || d.passagers < 1) pb.push('nombre de passagers invalide')
  if (d.passagers > PASSAGERS_MAX_AUTO) pb.push(`plus de ${PASSAGERS_MAX_AUTO} passagers : devis à établir à la main`)
  if (!DATE.test(d.jourDevis)) pb.push('jour du devis invalide')
  if (!d.jours.length) pb.push('aucun jour de voyage')
  d.jours.forEach((j, i) => {
    const q = `jour ${i + 1}`
    if (!DATE.test(j.date)) pb.push(`${q} : date invalide`)
    if (i > 0 && DATE.test(j.date) && DATE.test(d.jours[i - 1].date) && joursEntre(d.jours[i - 1].date, j.date) < 1) pb.push(`${q} : les jours doivent se suivre dans l'ordre, un seul par date`)
    if (!(Number.isFinite(j.heureDebut) && j.heureDebut >= 0 && j.heureDebut < 1440)) pb.push(`${q} : heure de prise de service manquante ou invalide`)
    if (!j.segments.length) pb.push(`${q} : aucun déplacement ni attente`)
    for (const s of j.segments) {
      if (s.type === 'route') {
        const t = s.trajet
        if (!(t.km > 0) || !(t.minutesVoiture > 0)) pb.push(`${q}, ${t.libelle} : distance ou durée non mesurée`)
        const somme = Object.values(t.kmParPays).reduce((a, b) => a + b, 0)
        if (Math.abs(somme - t.km) > Math.max(1, t.km * 0.01)) pb.push(`${q}, ${t.libelle} : les km par pays (${somme}) ne font pas le total (${t.km})`)
        for (const code of Object.keys(t.kmParPays)) {
          const p = r.pays.find(x => x.code === code)
          if (!p) pb.push(`${q}, ${t.libelle} : pays ${code} absent des réglages (péages inconnus)`)
          else if (p.tva_pct == null && t.kmParPays[code] > 0) pb.push(`${q}, ${t.libelle} : TVA non vérifiée pour ${p.nom}`)
        }
        if (!(t.peageVoiture >= 0)) pb.push(`${q}, ${t.libelle} : péage voiture invalide`)
        if (t.liaisonPeage && !r.liaisonsPeage.some(x => x.code === t.liaisonPeage && x.actif)) pb.push(`${q}, ${t.libelle} : trajet d'autoroute ${t.liaisonPeage} inconnu ou désactivé`)
      } else {
        if (!(s.minutes >= 0)) pb.push(`${q} : durée invalide`)
        if (s.type === 'attente' && s.stationnement && !r.stationnements.some(x => x.code === s.stationnement && x.actif)) pb.push(`${q} : lieu de stationnement ${s.stationnement} inconnu ou désactivé`)
      }
    }
  })
  if (d.jours.length && DATE.test(d.jourDevis) && DATE.test(d.jours[0].date) && joursEntre(d.jourDevis, d.jours[0].date) < 0) pb.push('le départ est déjà passé')
  /* Transport d'enfants interdit certains jours (arrêté annuel), sauf trajet local. */
  if (d.enfants) for (const j of d.jours) {
    const interdit = r.joursInterditsEnfants.find(x => x.jour === j.date)
    if (interdit && !j.trajetLocal) pb.push(`le ${j.date}, le transport d'enfants est interdit de 0 h à 24 h, sauf dans le département de départ ou vers un département voisin (${interdit.source_url})`)
  }
  for (const o of d.options ?? []) {
    const def = r.options.find(x => x.code === o.code && x.actif)
    if (!def) pb.push(`option ${o.code} inconnue ou désactivée`)
    if (o.quantite != null && !(Number.isInteger(o.quantite) && o.quantite >= 1)) pb.push(`option ${o.code} : quantité invalide`)
  }
  return pb
}

/* ── Un véhicule d'une catégorie donnée, pour tout le voyage ─────────────── */

export function chiffrerVehicule(r: Reglages, cat: Categorie, d: DemandeDevis): ChiffrageVehicule | Refus {
  const pa = r.parametres
  const raisons: string[] = []
  const constats: string[] = []

  /* 1. Chaque journée passe au chronotachygraphe virtuel. */
  const jours: JourChiffre[] = []
  const extensionsParSemaine = new Map<number, number>()
  d.jours.forEach((j, i) => {
    const semaine = Math.floor(joursEntre(d.jours[0].date, j.date) / 7)
    const dispo = (extensionsParSemaine.get(semaine) ?? 0) < LIMITES.extensionsParSemaine
    const segments: Segment[] = j.segments.map(s => s.type === 'route'
      ? { type: 'conduite', minutes: Math.ceil(s.trajet.minutesVoiture * pa.coef_temps_car), libelle: s.trajet.libelle }
      : { type: s.type, minutes: s.minutes, libelle: s.libelle })
    const dj = deciderJournee(segments, dispo)
    if (dj.decision === 'impossible') { raisons.push(`${j.date} : ${dj.constats.join(' ')}`); return }
    if (dj.utiliseExtension10h) extensionsParSemaine.set(semaine, (extensionsParSemaine.get(semaine) ?? 0) + 1)
    jours.push({
      date: j.date, decision: dj.decision, conducteurs: dj.conducteurs, amplitude: dj.amplitude,
      conduite: dj.conduite, pausesAjoutees: dj.pausesAjoutees,
      repasParConducteur: repasCouverts(j.heureDebut, j.heureDebut + dj.amplitude),
      planning: dj.planning, constats: dj.constats,
    })
    void i
  })
  if (raisons.length) return { ok: false, raisons }

  /* 2. Repos entre deux journées qui se suivent. */
  let reduits = 0
  for (let i = 1; i < d.jours.length; i++) {
    const avant = d.jours[i - 1], apres = d.jours[i]
    const ecart = joursEntre(avant.date, apres.date)
    const repos = ecart * 1440 - (avant.heureDebut + jours[i - 1].amplitude) + apres.heureDebut
    const equipage = jours[i - 1].conducteurs === 2 && jours[i].conducteurs === 2 ? 2 : 1
    const v = verifierRepos(repos, equipage, reduits)
    if (!v.permis) raisons.push(`entre le ${avant.date} et le ${apres.date} : ${v.constat}`)
    else { if (v.reduit) reduits++; if (ecart === 1) constats.push(`nuit du ${avant.date} : ${v.constat}`) }
  }

  /* 3. Durée du voyage et plafonds de conduite sur 7 et 14 jours. */
  const premier = d.jours[0].date, dernier = d.jours[d.jours.length - 1].date
  const joursService = joursEntre(premier, dernier) + 1
  const dv = verifierDureeVoyage(joursService, true)
  if (!dv.permis) raisons.push(dv.constat)
  else if (joursService > 1) constats.push(dv.constat)
  for (const j of jours) {
    const sur = (n: number) => jours.filter(k => { const e = joursEntre(k.date, j.date); return e >= 0 && e < n })
      .reduce((a, k) => a + k.conduite / k.conducteurs, 0)
    if (sur(7) > LIMITES.conduiteSemaineMin) raisons.push(`au ${j.date} : plus de 56 h de conduite par conducteur sur 7 jours (art. 6 §2)`)
    if (sur(14) > LIMITES.conduiteDeuxSemainesMin) raisons.push(`au ${j.date} : plus de 90 h de conduite par conducteur sur 14 jours (art. 6 §3)`)
  }
  if (raisons.length) return { ok: false, raisons: [...new Set(raisons)] }

  /* 4. La prestation : prise en charge, km, heures, minimum, 2e conducteur. */
  const lignes: Ligne[] = []
  const trajets = d.jours.flatMap(j => j.segments.flatMap(s => s.type === 'route' ? [s.trajet] : []))
  const km = trajets.reduce((a, t) => a + t.km, 0)
  const amplitudeTotale = jours.reduce((a, j) => a + j.amplitude, 0)
  lignes.push(ligne('prise_en_charge', 'Mise à disposition du véhicule', 1, 'forfait', cat.prise_en_charge))
  lignes.push(ligne('km', 'Kilomètres parcourus (trajets à vide compris)', km, 'km', cat.prix_km))
  lignes.push(ligne('heures', `Heures de conducteur, dépôt à dépôt (${hm(amplitudeTotale)})`, amplitudeTotale / 60, 'heure', cat.prix_heure))
  const sousTotal = lignes.reduce((a, l) => a + l.montant, 0)
  const court = joursService === 1 && amplitudeTotale <= pa.duree_max_court_minutes
  const minimum = court ? cat.minimum_court : cat.minimum_journee * joursService
  if (minimum > sousTotal) {
    lignes.push(ligne('minimum', court ? 'Complément au minimum de facturation (court)' : `Complément au minimum de facturation (${joursService} jour(s))`, 1, 'forfait', minimum - sousTotal))
  }
  for (const j of jours.filter(x => x.conducteurs === 2)) {
    const prix = Math.max(pa.deuxieme_conducteur_minimum, (j.amplitude / 60) * cat.prix_heure)
    lignes.push(ligne('deuxieme_conducteur', `Second conducteur, ${j.date} (exigé par les temps de conduite)`, 1, 'jour', prix))
  }
  const prestation = lignes.reduce((a, l) => a + l.montant, 0)

  /* 5. Majorations, sur la prestation seulement (pas sur les frais). La
        saison est celle du jour de départ ; jamais deux saisons cumulées. */
  const saison = saisonPour(r, premier)
  if (saison && saison.majoration_pct !== 0) lignes.push(ligne('saison', `Période : ${saison.nom} (${saison.majoration_pct > 0 ? '+' : ''}${saison.majoration_pct} %)`, 1, 'forfait', prestation * saison.majoration_pct / 100))
  if (joursEntre(d.jourDevis, premier) < pa.delai_tardif_jours && pa.majoration_tardive_pct > 0) {
    lignes.push(ligne('tardif', `Réservation à moins de ${pa.delai_tardif_jours} jours du départ (+${pa.majoration_tardive_pct} %)`, 1, 'forfait', prestation * pa.majoration_tardive_pct / 100))
  }

  /* 6. Frais du conducteur : repas et nuits. */
  const repas = jours.reduce((a, j) => a + j.repasParConducteur * j.conducteurs, 0)
  if (repas > 0) lignes.push(ligne('repas', 'Repas du conducteur', repas, 'repas', pa.repas_conducteur))
  let joursMontagne = 0
  d.jours.forEach((j, i) => {
    if (!j.nuit) return
    const mois = +j.date.slice(5, 7)
    const lieu = lieuPour(r, { ...j.nuit, mois })
    if (!lieu) { raisons.push(`nuit du ${j.date} : aucun prix d'hôtel ne s'applique (lieu « defaut » manquant)`); return }
    if (lieu.altitude_min != null) joursMontagne++
    if (j.nuit.chambreOfferte) { constats.push(`nuit du ${j.date} : chambre du conducteur offerte par l'hôtel du groupe`); return }
    lignes.push(ligne('nuit', `Hébergement du conducteur, nuit du ${j.date} (${lieu.nom})`, jours[i].conducteurs, 'nuit', lieu.nuit_conducteur))
  })
  if (raisons.length) return { ok: false, raisons }

  /* 7. Péages et taxes, pays par pays. Classe 3 = 2 essieux, classe 4 = 3 essieux. */
  let peages = 0, peagesReels = 0
  const liaisonsVues: string[] = []
  for (const t of trajets) {
    const liaison = t.liaisonPeage ? r.liaisonsPeage.find(x => x.code === t.liaisonPeage)! : null
    if (liaison) {
      for (const pa of liaison.passages) peagesReels += prixPassage(pa, cat.essieux)! / 100
      liaisonsVues.push(liaison.nom)
    }
    for (const [code, kmPays] of Object.entries(t.kmParPays)) {
      if (liaison && code === 'FR') continue
      const p = r.pays.find(x => x.code === code)!
      const tarif = cat.essieux === 3 ? p.peage_classe4 : p.peage_classe3
      if (p.mode_peage === 'coef_voiture') peages += t.peageVoiture * tarif * (kmPays / Math.max(1, Object.entries(t.kmParPays).filter(([c]) => r.pays.find(x => x.code === c)?.mode_peage === 'coef_voiture').reduce((a, [, k]) => a + k, 0)))
      else if (p.mode_peage === 'par_km') peages += kmPays * tarif
    }
  }
  if (peagesReels > 0) lignes.push(ligne('peages_reels', `Péages France, tarifs officiels ${PEAGES_TARIFS_DU.slice(0, 4)} classe ${cat.essieux >= 3 ? 4 : 3} (${liaisonsVues.join(' ; ')})`, 1, 'forfait', Math.round(peagesReels * 100) / 100))
  if (peages > 0) lignes.push(ligne('peages', `Péages (véhicule à ${cat.essieux} essieux)`, 1, 'forfait', peages))
  for (const p of r.pays.filter(x => x.taxe_par_jour > 0)) {
    const n = d.jours.filter(j => j.segments.some(s => s.type === 'route' && (s.trajet.kmParPays[p.code] ?? 0) > 0)).length
    if (n > 0) lignes.push(ligne(`taxe_${p.code}`, `Taxe de circulation, ${p.nom}`, n, 'jour', p.taxe_par_jour))
  }
  /* Stationnement aux lieux payants connus : chaque car paie sa place. */
  for (const j of d.jours) {
    for (const s of j.segments) {
      if (s.type !== 'attente' || !s.stationnement) continue
      const st = r.stationnements.find(x => x.code === s.stationnement)!
      const p = prixStationnement(st, s.minutes, +j.date.slice(5, 7))
      if (p) lignes.push(ligne(`stationnement_${st.code}`, `Stationnement, ${st.nom}, ${j.date}`, p.quantite, p.unite, p.prixUnitaire))
    }
  }
  if (pa.stationnement_par_jour > 0) lignes.push(ligne('stationnement', 'Stationnement', joursService, 'jour', pa.stationnement_par_jour))
  if (pa.equipement_hiver_par_jour > 0 && joursMontagne > 0) lignes.push(ligne('hiver', 'Équipement d’hiver (montagne)', joursMontagne, 'jour', pa.equipement_hiver_par_jour))

  /* 8. Options par véhicule. */
  for (const o of d.options ?? []) {
    const def = r.options.find(x => x.code === o.code)!
    if (def.prix_ht == null) continue
    const q = o.quantite ?? 1
    if (def.unite === 'vehicule') lignes.push(ligne(`option_${def.code}`, def.nom, q, 'véhicule', def.prix_ht))
    if (def.unite === 'jour_vehicule') lignes.push(ligne(`option_${def.code}`, def.nom, q * joursService, 'jour', def.prix_ht))
  }

  /* 9. Marge, puis arrondi au multiple supérieur. */
  let total = lignes.reduce((a, l) => a + l.montant, 0)
  if (pa.marge_pct > 0) { lignes.push(ligne('marge', `Frais de dossier et d'organisation`, 1, 'forfait', total * pa.marge_pct / 100)); total = lignes.reduce((a, l) => a + l.montant, 0) }
  if (pa.arrondi_euros > 0) {
    const arrondi = Math.ceil(r2(total) / pa.arrondi_euros) * pa.arrondi_euros
    if (arrondi - total > 0.004) lignes.push(ligne('arrondi', 'Arrondi', 1, 'forfait', arrondi - total))
  }
  const totalHt = r2(lignes.reduce((a, l) => a + l.montant, 0))
  return { categorie: cat, lignes, totalHt, jours, constats }
}

/* ── Le devis complet : la flotte la moins chère, puis les totaux ────────── */

export function calculerDevis(r: Reglages, d: DemandeDevis): Devis | Refus {
  const pbR = problemesReglages(r)
  if (pbR.length) return { ok: false, raisons: pbR.map(p => `réglages : ${p}`) }
  const pbD = problemesDemande(r, d)
  if (pbD.length) return { ok: false, raisons: pbD }

  const chiffrages = new Map<string, ChiffrageVehicule | Refus>()
  for (const c of r.categories.filter(x => x.actif)) chiffrages.set(c.code, chiffrerVehicule(r, c, d))
  const refus = [...chiffrages.values()].find((x): x is Refus => 'ok' in x && x.ok === false)
  /* Les règles de conduite ne dépendent pas de la taille du car : un refus vaut pour tous. */
  if (refus) return refus

  const prix = (c: Categorie) => { const x = chiffrages.get(c.code); return x && !('ok' in x) ? x.totalHt : null }
  const flotte = compositionFlotte(d.passagers, r.categories, prix)
  if (!flotte) return { ok: false, raisons: ['aucune combinaison de véhicules ne convient à ce groupe'] }
  const vehicules = flotte.vehicules.map(v => ({ ...(chiffrages.get(v.categorie.code) as ChiffrageVehicule), passagers: v.passagers }))

  const lignesVoyage: Ligne[] = []
  const mentions: string[] = []
  /* Les mentions des réglages d'abord : la responsabilité du transporteur ouvre toujours la liste. */
  for (const m of r.mentions) if (m.actif) mentions.push(m.texte)
  for (const o of d.options ?? []) {
    const def = r.options.find(x => x.code === o.code)!
    if (def.unite === 'voyage' && def.prix_ht != null) lignesVoyage.push(ligne(`option_${def.code}`, def.nom, o.quantite ?? 1, 'voyage', def.prix_ht))
    if (def.unite === 'au_reel') mentions.push(`${def.nom} : facturé au réel, sur justificatif.`)
    if (def.unite === 'sur_devis') mentions.push(`${def.nom} : chiffré à part, sur demande.`)
  }
  /* Arrivée d'un vol ou d'un train : ce qui est compris, et ce qui ne l'est pas. */
  if (d.jours.some(j => j.segments.some(s => s.type === 'attente' && s.arrivee))) {
    mentions.push(`Arrivée d'un vol ou d'un train : ${r.parametres.attente_arrivee_minutes} minutes d'attente sont comprises après l'heure d'arrivée prévue, le temps de récupérer les bagages. Au-delà, l'attente est facturée au tarif du dépassement d'horaire. Merci de nous communiquer le numéro du vol ou du train.`)
  }
  /* Les lieux payants sans prix vérifié, et les réservations à faire. */
  const vus = new Set<string>()
  for (const j of d.jours) for (const s of j.segments) {
    if (s.type !== 'attente' || !s.stationnement || vus.has(s.stationnement)) continue
    vus.add(s.stationnement)
    const st = r.stationnements.find(x => x.code === s.stationnement)!
    if (st.mode === 'au_reel') mentions.push(`Stationnement, ${st.nom} : facturé au réel, sur justificatif.`)
    if (st.reservation_obligatoire) mentions.push(`Stationnement, ${st.nom} : réservation obligatoire, faite par nos soins.`)
  }
  const totalHt = r2(vehicules.reduce((a, v) => a + v.totalHt, 0) + lignesVoyage.reduce((a, l) => a + l.montant, 0))

  /* TVA : chaque pays taxe la part du trajet faite chez lui (km). */
  const kmPays = new Map<string, number>()
  for (const j of d.jours) for (const s of j.segments) if (s.type === 'route') for (const [c, k] of Object.entries(s.trajet.kmParPays)) kmPays.set(c, (kmPays.get(c) ?? 0) + k)
  const kmTotal = [...kmPays.values()].reduce((a, b) => a + b, 0)
  const tauxTva = [...kmPays.entries()].reduce((a, [c, k]) => a + (k / kmTotal) * (r.pays.find(x => x.code === c)!.tva_pct ?? 0), 0)
  const htCentimes = Math.round(totalHt * 100)
  const tvaCentimes = Math.round(htCentimes * tauxTva / 100)
  const totalTtcCentimes = htCentimes + tvaCentimes

  const pa = r.parametres
  const e = echeancier(r, totalTtcCentimes, d.jourDevis, d.jours[0].date)
  mentions.push(
    `Dépassement d'horaire : ${pa.depassement_heure_jour} € HT de l'heure de 6 h à 21 h, ${pa.depassement_heure_nuit} € HT de 21 h à 6 h, par tranche entamée de ${pa.depassement_pas_minutes} minutes.`,
    'Kilomètres supplémentaires : au prix du kilomètre du véhicule.',
    `Devis valable ${pa.validite_devis_jours} jours, sous réserve de disponibilité des véhicules.`,
  )
  return {
    ok: true, vehicules, lignesVoyage, totalHt, tauxTva: r2(tauxTva), tvaCentimes, totalTtcCentimes,
    acompteCentimes: e.acompteCentimes, soldeCentimes: e.soldeCentimes, jourSolde: e.jourSolde, toutALaReservation: e.toutALaReservation,
    valableJusquAu: ajouterJours(d.jourDevis, pa.validite_devis_jours), mentions,
  }
}
