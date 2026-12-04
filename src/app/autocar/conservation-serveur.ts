// Fichier SERVEUR uniquement (clé de service).
/**
 * Applique les durées de conservation décidées par src/modules/autocar/conservation.ts.
 * Appelé chaque jour par le cron des relances.
 *
 * Règle du projet : jamais de DELETE sur une ligne référencée par l'historique.
 *  - Une demande SUPPRIMÉE est toujours sans suite : aucune commission ni facture n'y
 *    renvoie. On retire d'abord ce qui pointe vers elle (relances, sollicitations,
 *    offres non retenues), puis elle.
 *  - Une demande aboutie, un autocariste qui a fait des offres : on EFFACE les données
 *    personnelles, la ligne reste pour les commissions et les factures.
 *  - Un avis est SUPPRIMÉ trois ans après le retour : rien n'y renvoie. Les conditions
 *    clients l'annoncent (art. 11) ; jusqu'au 2026-12-04 rien ne l'appliquait.
 * Chaque étape vérifie son erreur : au premier échec, on s'arrête et on le dit, sans
 * laisser un effacement à moitié fait passer pour réussi.
 */
import { randomBytes } from 'crypto'
import { decisionsConservation, type DecisionsConservation } from '@/modules/autocar/conservation'
import { jourParis } from '@/lib/heure'
import { admin } from './serveur'

export async function appliquerConservation(jour: string): Promise<DecisionsConservation & { erreurs: string[] }> {
  const db = admin()
  const erreurs: string[] = []
  const [{ data: demandes }, { data: transporteurs }, { data: offres }, { data: sollicitations }, { data: infos }, { data: avis }] = await Promise.all([
    db.from('autocar_demandes').select('id, etat, cree_le, jour_retour, donnees_effacees_le'),
    db.from('autocar_transporteurs').select('id, statut, fin_participation_le, donnees_effacees_le'),
    db.from('autocar_offres').select('transporteur_id'),
    db.from('autocar_sollicitations').select('transporteur_id, envoyee_le'),
    /* Informations du conducteur encore présentes (lot 1). */
    db.from('autocar_offres').select('id, demande:autocar_demandes(jour_retour)').not('voyage_donne_le', 'is', null).is('voyage_efface_le', null),
    /* Avis : le jour de retour se lit à deux niveaux, l'avis portant sur une offre. */
    db.from('autocar_avis').select('id, offre:autocar_offres(demande:autocar_demandes(jour_retour))'),
  ])
  const derniere = new Map<string, string>()
  for (const s of sollicitations ?? []) {
    const j = jourParis(s.envoyee_le)
    if (j > (derniere.get(s.transporteur_id) ?? '')) derniere.set(s.transporteur_id, j)
  }
  /* Toute offre compte, même un prix saisi au téléphone et jamais confirmé : la ligne
     d'offre renvoie à l'autocariste, qui ne peut donc plus être supprimé, seulement effacé. */
  const avecOffreQuelconque = new Set((offres ?? []).map(o => o.transporteur_id))

  const d = decisionsConservation({
    aujourdhui: jour,
    demandes: (demandes ?? []).map(x => ({ id: x.id, etat: x.etat, creeLe: jourParis(x.cree_le), jourRetour: x.jour_retour, effacee: !!x.donnees_effacees_le })),
    transporteurs: (transporteurs ?? []).map(t => ({
      id: t.id, statut: t.statut, finParticipation: t.fin_participation_le, aFaitUneOffre: avecOffreQuelconque.has(t.id),
      derniereSollicitation: derniere.get(t.id) ?? null, effacee: !!t.donnees_effacees_le,
    })),
    infosVoyage: (infos ?? []).map(o => ({ offreId: o.id, jourRetour: (o.demande as unknown as { jour_retour: string }).jour_retour })),
    avis: (avis ?? [])
      .map(a => ({ id: a.id as string, jourRetour: (a.offre as unknown as { demande: { jour_retour: string } } | null)?.demande?.jour_retour }))
      .filter((a): a is { id: string; jourRetour: string } => !!a.jourRetour),
  })

  const ok = (r: { error: { message: string } | null }, quoi: string) => { if (r.error) erreurs.push(`${quoi} : ${r.error.message}`); return !r.error }

  for (const id of d.demandesASupprimer) {
    if (!ok(await db.from('autocar_relances_envoyees').delete().like('cle', `%${id}%`), `relances de ${id}`)) break
    if (!ok(await db.from('autocar_sollicitations').delete().eq('demande_id', id), `sollicitations de ${id}`)) break
    if (!ok(await db.from('autocar_offres').delete().eq('demande_id', id).neq('etat', 'acceptee'), `offres de ${id}`)) break
    if (!ok(await db.from('autocar_demandes').delete().eq('id', id).neq('etat', 'offre_acceptee'), `demande ${id}`)) break
  }
  for (const id of d.infosVoyageAEffacer) {
    if (!ok(await db.from('autocar_offres').update({
      voyage_conducteur: null, voyage_telephone: null, voyage_plaque: null, voyage_modele: null, voyage_lieu: null,
      jeton_voyage_hash: null, voyage_efface_le: new Date().toISOString(),
    }).eq('id', id), `informations du conducteur de l'offre ${id}`)) break
  }
  /* Les avis échus : rien n'y renvoie, une vraie suppression est donc la seule façon
     de tenir la durée annoncée (RGPD art. 5.1 e et 13.2 a). */
  for (const id of d.avisASupprimer) {
    if (!ok(await db.from('autocar_avis').delete().eq('id', id), `avis ${id}`)) break
  }
  for (const id of d.demandesAEffacer) {
    if (!ok(await db.from('autocar_demandes').update({
      client_nom: '(données effacées)', client_email: 'efface@donnees.invalid', client_telephone: null,
      cgu_ip: null, acceptee_ip: null, jeton_acces: randomBytes(24).toString('base64url'),
      programme: { efface: true }, donnees_effacees_le: new Date().toISOString(),
    }).eq('id', id), `effacement de la demande ${id}`)) break
  }
  for (const id of d.transporteursAEffacer) {
    if (!(await effacerPieces(id, erreurs))) break
    if (!ok(await db.from('autocar_transporteurs').update({
      email: `efface-${id}@donnees.invalid`, telephone: null, note_interne: null, cgu_ip: null, jeton_hash: null,
      adresse_siege: null, donnees_effacees_le: new Date().toISOString(),
    }).eq('id', id), `effacement de l'autocariste ${id}`)) break
  }
  for (const id of d.transporteursASupprimer) {
    if (avecOffreQuelconque.has(id)) continue
    if (!(await effacerPieces(id, erreurs))) break
    if (!ok(await db.from('autocar_sollicitations').delete().eq('transporteur_id', id), `sollicitations de l'autocariste ${id}`)) break
    if (!ok(await db.from('autocar_transporteurs').delete().eq('id', id), `autocariste ${id}`)) break
  }
  return { ...d, erreurs }
}

/** Les pièces déposées (attestations, Kbis…) : fichiers puis lignes. */
async function effacerPieces(transporteurId: string, erreurs: string[]): Promise<boolean> {
  const db = admin()
  const { data: docs, error } = await db.from('autocar_transporteur_documents').select('id, fichier').eq('transporteur_id', transporteurId)
  if (error) { erreurs.push(`pièces de ${transporteurId} : ${error.message}`); return false }
  const fichiers = (docs ?? []).map(x => x.fichier).filter(Boolean) as string[]
  if (fichiers.length) {
    const r = await db.storage.from('autocar-documents').remove(fichiers)
    if (r.error) { erreurs.push(`fichiers de ${transporteurId} : ${r.error.message}`); return false }
  }
  const r2 = await db.from('autocar_transporteur_documents').delete().eq('transporteur_id', transporteurId)
  if (r2.error) { erreurs.push(`pièces de ${transporteurId} : ${r2.error.message}`); return false }
  /* Les photos de ses cars (lot 1) : rien n'y renvoie, fichiers puis lignes. */
  const { data: photos, error: e3 } = await db.from('autocar_transporteur_photos').select('fichier').eq('transporteur_id', transporteurId)
  if (e3) { erreurs.push(`photos de ${transporteurId} : ${e3.message}`); return false }
  if (photos?.length) {
    const r = await db.storage.from('autocar-documents').remove(photos.map(p => p.fichier))
    if (r.error) { erreurs.push(`fichiers photo de ${transporteurId} : ${r.error.message}`); return false }
  }
  const r4 = await db.from('autocar_transporteur_photos').delete().eq('transporteur_id', transporteurId)
  if (r4.error) { erreurs.push(`photos de ${transporteurId} : ${r4.error.message}`); return false }
  return true
}
