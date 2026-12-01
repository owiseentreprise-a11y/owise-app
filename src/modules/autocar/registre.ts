/**
 * Module AUTOCAR — lecture du REGISTRE NATIONAL des transporteurs publics routiers de personnes.
 *
 * Source : fichier de l'État, mis à jour le lundi et le jeudi (lu le 2026-12-01, « Situation au :
 * 30/11/2026 », 15 310 lignes) :
 *   http://www2.transports.equipement.gouv.fr/registres/voyageurs/SITR_Liste_des_entreprises_Voyageurs_sortie_CSV.zip
 * Une ligne par ÉTABLISSEMENT (SIRET) : on regroupe par SIREN (9 premiers chiffres).
 *
 * Deux licences dans le fichier :
 *  - LTI, licence de transport intérieur : véhicules de MOINS DE 10 places (taxis, VTC, minibus) ;
 *  - LC, licence communautaire : véhicules de PLUS DE 9 places, donc les autocars.
 * Un autocariste doit donc avoir une LC EN COURS DE VALIDITÉ ; le nombre de copies conformes
 * valides de sa LC est le nombre de véhicules qu'il peut faire rouler en même temps.
 * Un SIREN qui n'a qu'une LTI n'est PAS un autocariste.
 *
 * Fichier pur : on lui passe le texte du fichier et le jour (AAAA-MM-JJ).
 */

export type Licence = { numero: string; debut: string; fin: string; copies: number }

export type EntreeRegistre = {
  siren: string
  raison_sociale: string
  departement: string
  lc: Licence | null
  lti: Licence | null
}

/** `anomalies` : lignes mal saisies par l'administration, écartées ou lues en partie (jamais devinées). */
export type Registre = { situation_au: string; entreprises: Map<string, EntreeRegistre>; anomalies: string[] }

/** Découpe une ligne CSV dont les champs sont entre guillemets (guillemet doublé = guillemet). */
function champs(ligne: string): string[] {
  const out: string[] = []
  let cur = '', dans = false
  for (let i = 0; i < ligne.length; i++) {
    const c = ligne[i]
    if (dans) {
      if (c === '"' && ligne[i + 1] === '"') { cur += '"'; i++ }
      else if (c === '"') dans = false
      else cur += c
    } else if (c === '"') dans = true
    else if (c === ',') { out.push(cur); cur = '' }
    else cur += c
  }
  out.push(cur)
  return out
}

/** « 30/03/2036 » → « 2036-03-30 ». */
function dateIso(fr: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(fr.trim())
  if (!m) throw new Error(`date illisible dans le registre : « ${fr} »`)
  return `${m[3]}-${m[2]}-${m[1]}`
}

const COLONNES = ['Code_departement', 'Departement', 'SIRET', 'Raison_sociale', 'Categorie_juridique', 'Code_Postal', 'Commune', 'Siege_O_N',
  'Gestionnaire_de_transport', 'Numero_LTI', 'Date_de_debut_de_validite_LTI', 'Date_de_fin_de_validite_LTI', 'Nombre_de_copies_LTI_valides',
  'Numero_LC', 'Date_de_debut_de_validite_LC', 'Date_de_fin_de_validite_LC', 'Nombre_de_copies_LC_valides']

/**
 * Lit le fichier entier. REFUSE (exception) un fichier dont l'en-tête a changé, qui paraît
 * tronqué, ou dont plus de 1 % des lignes sont illisibles : mieux vaut ne rien mettre à jour
 * que suspendre des autocaristes à tort. Une ligne isolée mal saisie est écartée et signalée.
 */
export function lireRegistre(texte: string, minimumLignes = 5000): Registre {
  const lignes = texte.replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim())
  const entete = champs(lignes[0] ?? '')
  const m = /^Situation au : (\d{2}\/\d{2}\/\d{4})$/.exec(entete[0] ?? '')
  if (!m) throw new Error(`en-tête inattendu : « ${entete[0]} »`)
  for (const [i, nom] of COLONNES.entries()) {
    if (entete[i + 1] !== nom) throw new Error(`colonne ${i + 2} : attendu « ${nom} », trouvé « ${entete[i + 1]} »`)
  }
  if (lignes.length - 1 < minimumLignes) throw new Error(`fichier tronqué ? ${lignes.length - 1} lignes (minimum ${minimumLignes})`)
  const entreprises = new Map<string, EntreeRegistre>()
  const anomalies: string[] = []
  for (const l of lignes.slice(1)) {
    const c = champs(l)
    if (c.length !== COLONNES.length + 1) { anomalies.push(`ligne à ${c.length} champs écartée : ${l.slice(0, 80)}`); continue }
    const siret = c[3]
    /* Seuls les 9 premiers chiffres (le SIREN) servent : un établissement mal saisi après eux reste lisible. */
    if (!/^\d{9}/.test(siret)) { anomalies.push(`SIRET illisible, ligne écartée : « ${siret} » (${c[4]})`); continue }
    if (!/^\d{14}$/.test(siret)) anomalies.push(`SIRET mal saisi, SIREN ${siret.slice(0, 9)} lu : « ${siret} » (${c[4]})`)
    let lti: Licence | null, lc: Licence | null
    try {
      const lic = (num: string, d: string, f: string, n: string): Licence | null =>
        num.trim() ? { numero: num.trim(), debut: dateIso(d), fin: dateIso(f), copies: Number(n) || 0 } : null
      lti = lic(c[10], c[11], c[12], c[13])
      lc = lic(c[14], c[15], c[16], c[17])
    } catch (e) { anomalies.push(`${(e as Error).message}, ligne écartée (${c[4]})`); continue }
    const siren = siret.slice(0, 9)
    const deja = entreprises.get(siren)
    /* Plusieurs établissements : on garde la licence qui finit le plus tard, et le siège pour le nom. */
    const meilleure = (a: Licence | null, b: Licence | null) => !a ? b : !b ? a : (b.fin > a.fin || (b.fin === a.fin && b.copies > a.copies)) ? b : a
    if (!deja) entreprises.set(siren, { siren, raison_sociale: c[4], departement: c[1], lc, lti })
    else {
      deja.lc = meilleure(deja.lc, lc)
      deja.lti = meilleure(deja.lti, lti)
      if (c[8] === 'O') { deja.raison_sociale = c[4]; deja.departement = c[1] }
    }
  }
  const ecartees = anomalies.filter(a => a.includes('écartée')).length
  if (ecartees > (lignes.length - 1) / 100) throw new Error(`${ecartees} lignes illisibles sur ${lignes.length - 1} : fichier refusé (${anomalies.slice(0, 3).join(' | ')})`)
  return { situation_au: dateIso(m[1]), entreprises, anomalies }
}

export type EtatRegistre =
  | { autorise: true; numero_lc: string; copies: number; fin_lc: string }
  | { autorise: false; raison: string }

/** Cet autocariste peut-il faire rouler des autocars ce jour-là ? */
export function etatAutocariste(reg: Registre, siren: string, jour: string): EtatRegistre {
  const e = reg.entreprises.get(siren)
  if (!e) return { autorise: false, raison: 'absent du registre des transporteurs de personnes' }
  if (!e.lc) return { autorise: false, raison: e.lti ? 'licence de transport intérieur seulement (véhicules de moins de 10 places) : pas d\'autocar' : 'aucune licence' }
  if (e.lc.debut > jour) return { autorise: false, raison: `licence communautaire valable à partir du ${e.lc.debut}` }
  if (e.lc.fin < jour) return { autorise: false, raison: `licence communautaire expirée le ${e.lc.fin}` }
  if (e.lc.copies < 1) return { autorise: false, raison: 'aucune copie conforme valide de la licence communautaire' }
  return { autorise: true, numero_lc: e.lc.numero, copies: e.lc.copies, fin_lc: e.lc.fin }
}

/* ───────────── Mise à jour des autocaristes inscrits ───────────── */

export type TransporteurRegistre = { id: string; siren: string; statut: 'en_attente' | 'verifie' | 'suspendu' | 'exclu'; motif_statut: string | null }

export type MiseAJourRegistre = {
  id: string
  au_registre: boolean
  numero_registre: string | null
  copies_lc: number
  fin_lc: string | null
  registre_lu_le: string
  /** Présent seulement si le statut change. */
  statut?: 'verifie' | 'suspendu'
  motif_statut?: string | null
}

/** Préfixe des suspensions décidées par le registre : seules celles-là sont levées automatiquement. */
export const MOTIF_REGISTRE = 'Registre des transporteurs : '

/**
 * Ce que le dernier registre change pour chaque autocariste inscrit.
 * - Vérifié mais plus autorisé → SUSPENDU automatiquement (il ne reçoit plus rien).
 * - Suspendu PAR LE REGISTRE et de nouveau autorisé → vérifié. Une suspension décidée par
 *   l'administrateur, ou une exclusion, n'est jamais levée ici.
 * - En attente : seules les informations sont mises à jour ; c'est l'administrateur qui valide.
 */
export function decisionsRegistre(reg: Registre, inscrits: TransporteurRegistre[], jour: string): MiseAJourRegistre[] {
  return inscrits.map(t => {
    const e = etatAutocariste(reg, t.siren, jour)
    const base: MiseAJourRegistre = {
      id: t.id,
      au_registre: e.autorise,
      numero_registre: e.autorise ? e.numero_lc : null,
      copies_lc: e.autorise ? e.copies : 0,
      fin_lc: e.autorise ? e.fin_lc : null,
      registre_lu_le: reg.situation_au,
    }
    if (!e.autorise && t.statut === 'verifie') return { ...base, statut: 'suspendu', motif_statut: MOTIF_REGISTRE + e.raison }
    if (e.autorise && t.statut === 'suspendu' && (t.motif_statut ?? '').startsWith(MOTIF_REGISTRE)) return { ...base, statut: 'verifie', motif_statut: null }
    return base
  })
}
