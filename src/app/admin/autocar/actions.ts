'use server'
/**
 * Poste de pilotage de la plateforme autocar (phase de lancement) : l'exploitant sollicite
 * lui-même les autocaristes, saisit un prix reçu par téléphone (confirmé ensuite par
 * l'autocariste), vérifie les pièces et suit les commissions.
 * Règle du projet : requireAdminClient() en PREMIÈRE ligne de chaque action.
 */
import { revalidatePath } from 'next/cache'
import { requireAdminClient } from '@/lib/supabase/server'
import { aujourdhuiParis } from '@/lib/heure'
import { formaterMontant } from '@/lib/montant'
import { envoyerDemandeAutocariste, envoyerConfirmationPrixAutocariste } from '@/lib/email'
import { etatAutocariste } from '@/modules/autocar/registre'
import { raisonsNonSollicitable, erreursOffre, echeanceCommission, delaiAnnonceHeures } from '@/modules/autocar/plateforme'
import { admin, SITE, nouveauJeton, reglagesPlateforme, registreRecent, versDemande, LIBELLE_PRESTATION, type LigneDemande } from '../../autocar/serveur'

type R = { ok: true; message?: string } | { ok: false; erreurs: string[] }

/** L'autocariste de ce SIREN, créé depuis le registre s'il n'est pas encore connu. */
async function autocaristeDepuisRegistre(siren: string, email: string, telephone: string): Promise<{ id: string } | { erreur: string }> {
  const db = admin()
  const { data: deja } = await db.from('autocar_transporteurs').select('id, email').eq('siren', siren).maybeSingle()
  if (deja) {
    if (email && !deja.email) await db.from('autocar_transporteurs').update({ email }).eq('id', deja.id)
    return { id: deja.id }
  }
  const reg = await registreRecent()
  const e = etatAutocariste(reg, siren, aujourdhuiParis())
  if (!e.autorise) return { erreur: `${siren} : ${e.raison}` }
  const fiche = reg.entreprises.get(siren)!
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { erreur: 'Adresse e-mail de l\'autocariste invalide.' }
  const { data, error } = await db.from('autocar_transporteurs').insert({
    siren, raison_sociale: fiche.raison_sociale, email: email.toLowerCase(), telephone: telephone || null, origine: 'invitation',
    departements: [fiche.departement], au_registre: true, numero_registre: e.numero_lc, copies_lc: e.copies, fin_lc: e.fin_lc, registre_lu_le: reg.situation_au,
  }).select('id').single()
  if (error) return { erreur: error.message }
  return { id: data.id }
}

async function demandeOuverte(id: string): Promise<LigneDemande | null> {
  const { data } = await admin().from('autocar_demandes').select('*').eq('id', id).maybeSingle()
  return data && (data as LigneDemande).etat === 'ouverte' ? data as LigneDemande : null
}

const lignesDemande = (d: LigneDemande): [string, string][] => {
  const p = d.programme as { depart?: string; arrivee?: string; heure_aller?: string; heure_retour?: string | null; resume?: string | null; enfants?: boolean }
  return [
    ['Voyage', `${LIBELLE_PRESTATION[d.type_prestation]} · ${d.passagers} passagers${p.enfants ? ' (dont mineurs)' : ''}`],
    ['Départ', `${d.jour_depart}${p.heure_aller ? ' à ' + p.heure_aller : ''} — ${p.depart ?? ''}`],
    ['Destination', p.arrivee ?? '—'],
    ['Retour', d.jour_retour !== d.jour_depart || p.heure_retour ? `${d.jour_retour}${p.heure_retour ? ' à ' + p.heure_retour : ''}` : '—'],
    ...(p.resume ? [['Programme', p.resume] as [string, string]] : []),
  ]
}

/** Envoyer la demande par e-mail à un autocariste du registre : il répond par un lien, sans inscription. */
export async function solliciterParEmailAction(demandeId: string, siren: string, email: string, telephone: string): Promise<R> {
  await requireAdminClient()
  const d = await demandeOuverte(demandeId)
  if (!d) return { ok: false, erreurs: ['Demande introuvable ou déjà attribuée.'] }
  const a = await autocaristeDepuisRegistre(siren.replace(/\s/g, ''), email.trim(), telephone.trim())
  if ('erreur' in a) return { ok: false, erreurs: [a.erreur] }
  const db = admin()
  const rp = await reglagesPlateforme()
  const { data: t } = await db.from('autocar_transporteurs').select('*').eq('id', a.id).single()
  const bloque = raisonsNonSollicitable(rp, t, versDemande(d), aujourdhuiParis())
  if (bloque.length) return { ok: false, erreurs: bloque }
  const { jeton, hash } = nouveauJeton()
  const { error } = await db.from('autocar_sollicitations').upsert({ demande_id: d.id, transporteur_id: a.id, canal: 'email', jeton_hash: hash, envoyee_le: new Date().toISOString() }, { onConflict: 'demande_id,transporteur_id' })
  if (error) return { ok: false, erreurs: [error.message] }
  const envoye = await envoyerDemandeAutocariste({ email: t.email, raisonSociale: t.raison_sociale, reference: d.reference, lignes: lignesDemande(d), lien: `${SITE}/autocar/repondre/${jeton}`, delaiHeures: delaiAnnonceHeures(rp, versDemande(d)) })
  revalidatePath('/admin/autocar')
  return envoye ? { ok: true, message: `Demande envoyée à ${t.raison_sociale}.` } : { ok: false, erreurs: ['L\'e-mail n\'est pas parti : vérifiez l\'adresse, ou appelez l\'autocariste.'] }
}

/** Prix reçu par téléphone : saisi ici, INVISIBLE du client tant que l'autocariste ne l'a pas confirmé par son lien. */
export async function saisirPrixRecuAction(demandeId: string, siren: string, email: string, telephone: string, prixEuros: string, valableJusquAu: string, message: string): Promise<R> {
  await requireAdminClient()
  const d = await demandeOuverte(demandeId)
  if (!d) return { ok: false, erreurs: ['Demande introuvable ou déjà attribuée.'] }
  const a = await autocaristeDepuisRegistre(siren.replace(/\s/g, ''), email.trim(), telephone.trim())
  if ('erreur' in a) return { ok: false, erreurs: [a.erreur] }
  const prix = Math.round(Number(prixEuros.replace(/\s/g, '').replace(',', '.')) * 100)
  const saisie = { prix_ttc_centimes: prix, valable_jusqu_au: valableJusquAu, message: message.trim() }
  const err = erreursOffre(saisie, versDemande(d), aujourdhuiParis())
  if (err.length) return { ok: false, erreurs: err }
  const db = admin()
  const { data: t } = await db.from('autocar_transporteurs').select('*').eq('id', a.id).single()
  const { jeton, hash } = nouveauJeton()
  const { error } = await db.from('autocar_offres').insert({ demande_id: d.id, transporteur_id: a.id, ...saisie, message: saisie.message || null, origine: 'saisie_exploitant', jeton_confirmation_hash: hash })
  if (error) return { ok: false, erreurs: [error.message.includes('duplicate') ? 'Cet autocariste a déjà une offre sur cette demande.' : error.message] }
  await db.from('autocar_sollicitations').upsert({ demande_id: d.id, transporteur_id: a.id, canal: 'telephone', reponse: 'offre' }, { onConflict: 'demande_id,transporteur_id' })
  const envoye = await envoyerConfirmationPrixAutocariste({ email: t.email, raisonSociale: t.raison_sociale, reference: d.reference, lignes: lignesDemande(d), prix: formaterMontant(prix / 100), lien: `${SITE}/autocar/confirmer/${jeton}` })
  revalidatePath('/admin/autocar')
  return { ok: true, message: envoye ? `Prix enregistré. ${t.raison_sociale} doit le confirmer par le lien reçu : le client le verra ensuite.` : 'Prix enregistré, mais l\'e-mail de confirmation n\'est pas parti : vérifiez l\'adresse.' }
}

export async function noterRefusAction(demandeId: string, transporteurId: string): Promise<R> {
  await requireAdminClient()
  await admin().from('autocar_sollicitations').update({ reponse: 'refus' }).eq('demande_id', demandeId).eq('transporteur_id', transporteurId)
  revalidatePath('/admin/autocar')
  return { ok: true }
}

/** Pièces : l'exploitant valide (ou refuse) après l'avoir regardée. */
export async function verifierPieceAction(documentId: string, valide: boolean, note: string): Promise<R> {
  await requireAdminClient()
  const { error } = await admin().from('autocar_transporteur_documents').update({ valide, verifie_le: new Date().toISOString(), note: note.trim() || null }).eq('id', documentId)
  if (error) return { ok: false, erreurs: [error.message] }
  revalidatePath('/admin/autocar')
  return { ok: true }
}

export async function lienPieceAction(documentId: string): Promise<{ ok: true; url: string } | { ok: false; erreurs: string[] }> {
  await requireAdminClient()
  const db = admin()
  const { data } = await db.from('autocar_transporteur_documents').select('fichier').eq('id', documentId).single()
  if (!data?.fichier) return { ok: false, erreurs: ['Fichier introuvable.'] }
  const s = await db.storage.from('autocar-documents').createSignedUrl(data.fichier, 300)
  return s.data ? { ok: true, url: s.data.signedUrl } : { ok: false, erreurs: ['Lien impossible.'] }
}

export async function changerStatutAutocaristeAction(transporteurId: string, statut: 'verifie' | 'suspendu' | 'exclu', motif: string): Promise<R> {
  await requireAdminClient()
  if (statut !== 'verifie' && !motif.trim()) return { ok: false, erreurs: ['Indiquez le motif (il est communiqué à l\'autocariste).'] }
  await admin().from('autocar_transporteurs').update({ statut, motif_statut: statut === 'verifie' ? null : motif.trim() }).eq('id', transporteurId)
  revalidatePath('/admin/autocar')
  return { ok: true }
}

/** Commission : facturée (échéance calculée), puis payée par virement. */
export async function marquerCommissionAction(commissionId: string, quoi: 'facturee' | 'payee'): Promise<R> {
  await requireAdminClient()
  const rp = await reglagesPlateforme()
  const jour = aujourdhuiParis()
  const maj = quoi === 'facturee'
    ? { etat: 'facturee', facturee_le: jour, echeance: echeanceCommission(rp, jour) }
    : { etat: 'payee', payee_le: new Date().toISOString() }
  const { error } = await admin().from('autocar_commissions').update(maj).eq('id', commissionId)
  if (error) return { ok: false, erreurs: [error.message] }
  revalidatePath('/admin/autocar')
  return { ok: true }
}

export async function fermerDemandeAction(demandeId: string): Promise<R> {
  await requireAdminClient()
  await admin().from('autocar_demandes').update({ etat: 'close_sans_suite' }).eq('id', demandeId).eq('etat', 'ouverte')
  revalidatePath('/admin/autocar')
  return { ok: true }
}
