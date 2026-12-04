/**
 * Module AUTOCAR — combien de temps on garde quoi, et ce qu'on efface ensuite.
 *
 * Les durées sont celles ÉCRITES dans les conditions (clients art. 12, autocaristes
 * art. 11) ; test-autocar-conditions.mts vérifie que les deux disent la même chose.
 * Ce fichier décide seulement ; l'appelant (le cron) efface.
 *
 *  - Demande restée sans suite : SUPPRIMÉE 3 ans après son dernier échange (création
 *    ou dernier jour du voyage prévu, le plus tardif). Aucune commission ni facture n'y
 *    renvoie : rien ne casse.
 *  - Demande aboutie : la ligne reste (la commission et la facture de l'autocariste y
 *    renvoient), mais les données personnelles du client sont EFFACÉES 5 ans après le
 *    voyage.
 *  - Autocariste dont la participation a pris fin : données personnelles effacées 5 ans
 *    après la fin (ses offres et commissions restent, anonymes). Autocariste sollicité
 *    qui n'a jamais fait d'offre : supprimé 5 ans après la dernière sollicitation.
 *  - Informations du conducteur données la veille (prénom, téléphone du jour, car) :
 *    EFFACÉES 30 jours après le retour — elles ne servent qu'au voyage.
 *  - Avis d'un client sur un voyage : SUPPRIMÉ 3 ans après le retour (clients art. 11,
 *    « Les avis sont conservés trois ans après le voyage »). Rien n'y renvoie. Un avis
 *    qui sort de la fenêtre cesse donc de compter dans la note et dans l'exclusion :
 *    c'est voulu, la note annoncée porte sur trois ans.
 *  - Les pièces comptables (factures) ne sont jamais touchées ici : 10 ans, ailleurs.
 */

export const CONSERVATION_SANS_SUITE_ANS = 3
export const CONSERVATION_ABOUTIE_ANS = 5
export const CONSERVATION_AUTOCARISTE_ANS = 5
export const CONSERVATION_INFOS_VOYAGE_JOURS = 30
export const CONSERVATION_AVIS_ANS = 3

export type PhotoConservation = {
  aujourdhui: string
  demandes: { id: string; etat: string; creeLe: string; jourRetour: string; effacee: boolean }[]
  transporteurs: {
    id: string
    statut: string
    /** Fin de participation (préavis échu) ; null s'il participe encore ou n'a jamais participé. */
    finParticipation: string | null
    /** A déjà déposé ou confirmé au moins une offre. */
    aFaitUneOffre: boolean
    /** Dernière sollicitation reçue, null si aucune. */
    derniereSollicitation: string | null
    effacee: boolean
  }[]
  /** Offres dont les informations du conducteur sont ENCORE en base. */
  infosVoyage?: { offreId: string; jourRetour: string }[]
  /** Avis encore en base, avec le jour de retour du voyage noté. */
  avis?: { id: string; jourRetour: string }[]
}

export type DecisionsConservation = {
  demandesASupprimer: string[]
  demandesAEffacer: string[]
  transporteursAEffacer: string[]
  transporteursASupprimer: string[]
  infosVoyageAEffacer: string[]
  avisASupprimer: string[]
}

const valide = (j: string) => /^\d{4}-\d{2}-\d{2}$/.test(j)
/** Le même jour, `ans` années plus tôt (29 février → 28 février). */
export function ilYA(jour: string, ans: number): string {
  if (!valide(jour)) throw new Error(`jour invalide : ${jour}`)
  const a = Number(jour.slice(0, 4)) - ans
  const md = jour.slice(5)
  const bissextile = (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0
  return `${a}-${md === '02-29' && !bissextile ? '02-28' : md}`
}

export function decisionsConservation(p: PhotoConservation): DecisionsConservation {
  const limiteSansSuite = ilYA(p.aujourdhui, CONSERVATION_SANS_SUITE_ANS)
  const limiteAboutie = ilYA(p.aujourdhui, CONSERVATION_ABOUTIE_ANS)
  const limiteAutocariste = ilYA(p.aujourdhui, CONSERVATION_AUTOCARISTE_ANS)
  const r: DecisionsConservation = { demandesASupprimer: [], demandesAEffacer: [], transporteursAEffacer: [], transporteursASupprimer: [], infosVoyageAEffacer: [], avisASupprimer: [] }
  const t0 = Date.UTC(+p.aujourdhui.slice(0, 4), +p.aujourdhui.slice(5, 7) - 1, +p.aujourdhui.slice(8, 10)) - CONSERVATION_INFOS_VOYAGE_JOURS * 86400000
  const limiteInfos = new Date(t0).toISOString().slice(0, 10)
  for (const i of p.infosVoyage ?? []) if (i.jourRetour < limiteInfos) r.infosVoyageAEffacer.push(i.offreId)

  /* Les avis, trois ans après le retour (clients art. 11). */
  const limiteAvis = ilYA(p.aujourdhui, CONSERVATION_AVIS_ANS)
  for (const a of p.avis ?? []) if (a.jourRetour < limiteAvis) r.avisASupprimer.push(a.id)

  for (const d of p.demandes) {
    const dernier = d.creeLe > d.jourRetour ? d.creeLe : d.jourRetour
    if (d.etat === 'offre_acceptee') {
      if (!d.effacee && d.jourRetour < limiteAboutie) r.demandesAEffacer.push(d.id)
    } else if (d.etat !== 'ouverte' || d.jourRetour < p.aujourdhui) {
      if (dernier < limiteSansSuite) r.demandesASupprimer.push(d.id)
    }
  }

  for (const t of p.transporteurs) {
    if (t.effacee) continue
    if (t.aFaitUneOffre) {
      if (t.statut === 'exclu' && t.finParticipation && t.finParticipation < limiteAutocariste) r.transporteursAEffacer.push(t.id)
    } else if (t.statut !== 'verifie' && t.derniereSollicitation && t.derniereSollicitation < limiteAutocariste) {
      r.transporteursASupprimer.push(t.id)
    }
  }
  return r
}
