'use server'
/**
 * Poste de pilotage de la plateforme autocar (phase de lancement) : l'exploitant sollicite
 * lui-même les autocaristes, saisit un prix reçu par téléphone (confirmé ensuite par
 * l'autocariste), vérifie les pièces et suit les commissions.
 * Règle du projet : requireAdminClient() en PREMIÈRE ligne de chaque action.
 */
import { revalidatePath } from 'next/cache'
import { requireAdminClient } from '@/lib/supabase/server'
import { aujourdhuiParis, decalerJour } from '@/lib/heure'
import { genererNumeroFacture } from '@/lib/facturation'
import { formaterMontant } from '@/lib/montant'
import { envoyerDemandeAutocariste, envoyerConfirmationPrixAutocariste, envoyerDecisionAutocariste, envoyerNouvelleFacture } from '@/lib/email'
import { etatAutocariste } from '@/modules/autocar/registre'
import { raisonsNonSollicitable, erreursOffre, echeanceCommission, delaiAnnonceHeures, etatCommission, tauxCommission } from '@/modules/autocar/plateforme'
import { admin, SITE, nouveauJeton, reglagesPlateforme, registreRecent, versDemande, lignesDemande, type LigneDemande } from '../../autocar/serveur'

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
export async function saisirPrixRecuAction(demandeId: string, siren: string, email: string, telephone: string, prixEuros: string, valableJusquAu: string, message: string, conditions: { inclus: string; paiement: string; annulation: string }): Promise<R> {
  await requireAdminClient()
  const d = await demandeOuverte(demandeId)
  if (!d) return { ok: false, erreurs: ['Demande introuvable ou déjà attribuée.'] }
  const a = await autocaristeDepuisRegistre(siren.replace(/\s/g, ''), email.trim(), telephone.trim())
  if ('erreur' in a) return { ok: false, erreurs: [a.erreur] }
  const prix = Math.round(Number(prixEuros.replace(/\s/g, '').replace(',', '.')) * 100)
  const saisie = { prix_ttc_centimes: prix, valable_jusqu_au: valableJusquAu, message: message.trim(), inclus: conditions.inclus.trim(), paiement: conditions.paiement.trim(), annulation: conditions.annulation.trim() }
  const err = erreursOffre(saisie, versDemande(d), aujourdhuiParis())
  if (err.length) return { ok: false, erreurs: err }
  const db = admin()
  const { data: t } = await db.from('autocar_transporteurs').select('*').eq('id', a.id).single()
  const { jeton, hash } = nouveauJeton()
  /* Le taux est FIGÉ au dépôt, même pour un prix pris au téléphone : l'autocariste le
     voit sur son lien de confirmation, et l'article 8 promet qu'il ne change plus. */
  const { error } = await db.from('autocar_offres').insert({ demande_id: d.id, transporteur_id: a.id, ...saisie, message: saisie.message || null, annulation: saisie.annulation || null, origine: 'saisie_exploitant', jeton_confirmation_hash: hash, taux: tauxCommission(await reglagesPlateforme(), versDemande(d)) })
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

/**
 * Suspendre, mettre fin, rétablir — et le DIRE à l'autocariste, par écrit, avec le motif.
 *
 * Règlement (UE) 2019/1150, art. 4, repris à l'article 12 de ses conditions :
 * une restriction ou une suspension est motivée par écrit au plus tard quand elle
 * prend effet ; une fin de participation est notifiée 30 jours à l'avance, sauf
 * obligation légale, manquements répétés ou raison impérieuse de sécurité
 * (« sansPreavis »). Le motif était demandé ici, mais n'était envoyé à personne.
 */
export async function changerStatutAutocaristeAction(transporteurId: string, statut: 'verifie' | 'suspendu' | 'exclu', motif: string, sansPreavis = false): Promise<R> {
  await requireAdminClient()
  if (statut !== 'verifie' && !motif.trim()) return { ok: false, erreurs: ['Indiquez le motif : il est envoyé à l\'autocariste.'] }
  const db = admin()
  const { data: t } = await db.from('autocar_transporteurs').select('email, raison_sociale, statut').eq('id', transporteurId).single()
  if (!t) return { ok: false, erreurs: ['Autocariste introuvable.'] }
  const jour = aujourdhuiParis()
  let decision: 'suspendu' | 'exclu' | 'fin_programmee' | 'retabli'
  let effetLe = jour
  if (statut === 'exclu' && !sansPreavis) {
    decision = 'fin_programmee'
    effetLe = decalerJour(jour, 30)
    await db.from('autocar_transporteurs').update({ fin_participation_le: effetLe, motif_statut: motif.trim() }).eq('id', transporteurId)
  } else {
    decision = statut === 'verifie' ? 'retabli' : statut
    await db.from('autocar_transporteurs').update({ statut, motif_statut: statut === 'verifie' ? null : motif.trim(), ...(statut === 'verifie' ? { fin_participation_le: null } : {}) }).eq('id', transporteurId)
  }
  /* Un autocariste qui n'avait jamais été vérifié n'est pas « rétabli » : rien à lui annoncer. */
  const envoye = decision === 'retabli' && t.statut === 'en_attente'
    ? true
    : await envoyerDecisionAutocariste({ email: t.email, raisonSociale: t.raison_sociale, decision, motif: motif.trim(), effetLe: formaterJour(effetLe) })
  revalidatePath('/admin/autocar')
  return envoye
    ? { ok: true, message: decision === 'fin_programmee' ? `Fin de participation notifiée, effective le ${formaterJour(effetLe)}.` : 'Décision enregistrée et notifiée.' }
    : { ok: false, erreurs: ['Décision enregistrée, mais l\'e-mail n\'est pas parti : prévenez l\'autocariste par écrit.'] }
}

const formaterJour = (j: string) => j.split('-').reverse().join('/')

/** Le voyage a-t-il eu lieu ? Ce que l'autocariste ou le client a répondu (par e-mail, par téléphone). */
export async function noterVoyageAction(commissionId: string, qui: 'transporteur' | 'client', valeur: 'realise' | 'non_realise' | null): Promise<R> {
  await requireAdminClient()
  const { data: c } = await admin().from('autocar_commissions').select('etat').eq('id', commissionId).single()
  if (!c) return { ok: false, erreurs: ['Commission introuvable.'] }
  if (c.etat === 'facturee' || c.etat === 'payee') return { ok: false, erreurs: ['La commission est déjà facturée.'] }
  await admin().from('autocar_commissions').update(qui === 'transporteur' ? { transporteur_dit: valeur } : { client_dit: valeur }).eq('id', commissionId)
  revalidatePath('/admin/autocar')
  return { ok: true }
}

/** L'adresse du siège : obligatoire sur la facture de commission (art. L441-9 C. com.), absente du registre. */
export async function adresseSiegeAction(transporteurId: string, adresse: string): Promise<R> {
  await requireAdminClient()
  const a = adresse.trim().replace(/\s+/g, ' ')
  if (a.length < 10 || !/\b\d{5}\b/.test(a)) return { ok: false, erreurs: ['Adresse complète attendue, avec le code postal (ex. 12 rue des Lilas, 60100 Creil).'] }
  await admin().from('autocar_transporteurs').update({ adresse_siege: a }).eq('id', transporteurId)
  revalidatePath('/admin/autocar')
  return { ok: true }
}

/**
 * Établir la facture de commission, dans la facturation d'Owise.
 *
 * Même table, même numérotation continue, même document, mêmes mentions que
 * toutes les factures (facture-document.ts) : seul le bloc « Client » vient de
 * `factures.destinataire`, l'autocariste n'ayant pas de compte client.
 * Établie seulement quand la commission est DUE (etatCommission) : voyage
 * confirmé, ou réputé réalisé au bout du délai tacite — article 9 des conditions.
 * Elle n'est pas envoyée ici : l'exploitant peut d'abord s'en envoyer un exemplaire.
 */
export async function facturerCommissionAction(commissionId: string): Promise<R> {
  const supabase = await requireAdminClient()
  const db = admin()
  const { data: c } = await db.from('autocar_commissions')
    .select('*, offre:autocar_offres(prix_ttc_centimes, demande:autocar_demandes(reference, jour_depart, jour_retour, type_prestation, etat), transporteur:autocar_transporteurs(raison_sociale, siren, email, adresse_siege))')
    .eq('id', commissionId).single()
  if (!c) return { ok: false, erreurs: ['Commission introuvable.'] }
  if (c.facture_numero) return { ok: false, erreurs: [`Déjà facturée : ${c.facture_numero}.`] }
  const offre = c.offre as { prix_ttc_centimes: number; demande: { reference: string; jour_depart: string; jour_retour: string; type_prestation: string; etat: string }; transporteur: { raison_sociale: string; siren: string; email: string; adresse_siege: string | null } }
  const rp = await reglagesPlateforme()
  const jour = aujourdhuiParis()
  const e = etatCommission(rp, { offre_acceptee: true, jour_retour: offre.demande.jour_retour, transporteur_dit: c.transporteur_dit, client_dit: c.client_dit }, jour)
  if (e.etat !== 'due') {
    return { ok: false, erreurs: [e.etat === 'a_confirmer'
      ? `Pas encore due : sans confirmation, le voyage sera réputé réalisé le ${formaterJour(e.tacite_le)}.`
      : e.etat === 'litige' ? 'Litige : l\'autocariste et le client ne disent pas la même chose. À éclaircir avant de facturer.'
      : e.etat === 'attente_voyage' ? 'Le voyage n\'est pas terminé.'
      : `Aucune commission due : ${e.raison}.`] }
  }
  const t = offre.transporteur
  if (!t.adresse_siege) return { ok: false, erreurs: [`Renseignez d'abord l'adresse du siège de ${t.raison_sociale} : elle est obligatoire sur la facture.`] }

  const { data: par } = await db.from('parametres').select('facture_taux_tva').eq('id', true).single()
  /* Franchise en base (293 B) : HT = TTC. Le jour où Owise facture la TVA, le
     corps « libellé|montant » ne tomberait plus juste (lireRecap compare au TTC) :
     on refuse plutôt que d'émettre une facture au corps vide. */
  if (Number(par?.facture_taux_tva ?? 0) !== 0) return { ok: false, erreurs: ['TVA appliquée dans les paramètres : la facture de commission avec TVA reste à construire.'] }

  const montant = Math.round(c.montant_centimes) / 100
  const assiette = formaterMontant(c.assiette_ttc_centimes / 100)
  const taux = String(Number(c.taux)).replace('.', ',')
  const periode = offre.demande.jour_depart === offre.demande.jour_retour
    ? `du ${formaterJour(offre.demande.jour_depart)}`
    : `du ${formaterJour(offre.demande.jour_depart)} au ${formaterJour(offre.demande.jour_retour)}`
  /* Une ligne « libellé|montant » : le format que facture-document.ts relit. Le
     libellé ne doit contenir aucune barre verticale. */
  const libelle = `Commission de mise en relation (prestation de services) — demande ${offre.demande.reference}, voyage ${periode} — ${taux} % de ${assiette} TTC`.replace(/\|/g, '/')
  const echeance = echeanceCommission(rp, jour)
  const numero = await genererNumeroFacture(supabase)
  const { data: f, error } = await db.from('factures').insert({
    client_id: null,
    numero,
    statut: 'en_attente',
    montant_ht: montant,
    tva: 0,
    montant_ttc: montant,
    notes: `${libelle}|${montant}`,
    date_emission: jour,
    date_echeance: `${echeance}T12:00:00+01:00`,
    destinataire: { nom: t.raison_sociale, adresse: `${t.adresse_siege}, SIREN ${t.siren.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3')}`, email: t.email },
  }).select('id').single()
  if (error || !f) return { ok: false, erreurs: [error?.message ?? 'Facture non créée.'] }
  await db.from('autocar_commissions').update({ etat: 'facturee', facturee_le: jour, echeance, facture_numero: numero }).eq('id', commissionId)
  revalidatePath('/admin/autocar')
  revalidatePath('/admin/facturation')
  return { ok: true, message: `Facture ${numero} établie (${formaterMontant(montant)}, échéance ${formaterJour(echeance)}). Envoyez-vous un exemplaire avant de l'adresser à l'autocariste.` }
}

/** Envoyer la facture de commission : à l'exploitant (exemplaire) ou à l'autocariste. PDF joint. */
export async function envoyerFactureCommissionAction(commissionId: string, destinataire: 'moi' | 'autocariste'): Promise<R> {
  await requireAdminClient()
  const db = admin()
  const { data: c } = await db.from('autocar_commissions').select('facture_numero, offre:autocar_offres(transporteur:autocar_transporteurs(raison_sociale, email))').eq('id', commissionId).single()
  if (!c?.facture_numero) return { ok: false, erreurs: ['Établissez d\'abord la facture.'] }
  const { data: f } = await db.from('factures').select('id, numero, montant_ht, montant_ttc, date_echeance').eq('numero', c.facture_numero).single()
  if (!f) return { ok: false, erreurs: ['Facture introuvable.'] }
  const t = (c.offre as unknown as { transporteur: { raison_sociale: string; email: string } }).transporteur
  /* L'adresse d'Owise vient des réglages, jamais écrite en dur. */
  const { data: id } = await db.from('parametres').select('societe_email').eq('id', true).single()
  if (destinataire === 'moi' && !id?.societe_email) return { ok: false, erreurs: ['Aucune adresse e-mail d’entreprise dans Paramètres.'] }
  try {
    await envoyerNouvelleFacture({
      clientEmail: destinataire === 'moi' ? String(id?.societe_email) : t.email,
      clientNom: t.raison_sociale,
      factureNumero: f.numero,
      montantHt: Number(f.montant_ht),
      montantTtc: Number(f.montant_ttc),
      tauxTva: 0,
      dateEcheance: f.date_echeance,
      refCourse: f.numero,
      lienFacture: '',
      factureId: f.id,
      sansEspaceClient: true,
      exemplaire: destinataire === 'moi',
    })
  } catch (e) {
    return { ok: false, erreurs: [`Envoi impossible : ${(e as Error).message}`] }
  }
  return { ok: true, message: destinataire === 'moi' ? 'Exemplaire envoyé à votre messagerie.' : `Facture envoyée à ${t.email}.` }
}

/** Commission payée : la commission ET la facture Owise passent à « payée ». */
export async function marquerCommissionPayeeAction(commissionId: string): Promise<R> {
  await requireAdminClient()
  const db = admin()
  const { data: c } = await db.from('autocar_commissions').select('facture_numero, etat').eq('id', commissionId).single()
  if (!c || c.etat !== 'facturee' || !c.facture_numero) return { ok: false, erreurs: ['Seule une commission facturée peut être marquée payée.'] }
  await db.from('autocar_commissions').update({ etat: 'payee', payee_le: new Date().toISOString() }).eq('id', commissionId)
  await db.from('factures').update({ statut: 'payee', mode_paiement: 'virement' }).eq('numero', c.facture_numero)
  revalidatePath('/admin/autocar')
  revalidatePath('/admin/facturation')
  return { ok: true }
}

export async function fermerDemandeAction(demandeId: string): Promise<R> {
  await requireAdminClient()
  await admin().from('autocar_demandes').update({ etat: 'close_sans_suite' }).eq('id', demandeId).eq('etat', 'ouverte')
  revalidatePath('/admin/autocar')
  return { ok: true }
}

/** Photo d'un car jugée douteuse (photo prise sur internet, visage, publicité) : retirée, jamais supprimée en base. */
export async function retirerPhotoAdminAction(photoId: string, motif: string): Promise<R> {
  await requireAdminClient()
  if (motif.trim().length < 3) return { ok: false, erreurs: ['Indiquez le motif du retrait.'] }
  const { data, error } = await admin().from('autocar_transporteur_photos').update({ retiree_le: new Date().toISOString(), retiree_motif: motif.trim() })
    .eq('id', photoId).is('retiree_le', null).select('id')
  if (error || !data?.length) return { ok: false, erreurs: ['Photo introuvable ou déjà retirée.'] }
  revalidatePath('/admin/autocar')
  return { ok: true, message: 'Photo retirée.' }
}

/**
 * Corriger l'assiette de la commission quand le voyage n'a été exécuté qu'en partie.
 *
 * Conditions autocaristes, art. 8 : « Si le voyage n'est exécuté qu'en partie et que
 * l'autocariste rembourse une partie du prix, la commission est calculée sur le prix
 * qu'il conserve, sur présentation de la facture rectificative. » Sans cette action la
 * promesse était INEXÉCUTABLE : l'assiette était figée à l'acceptation du client et
 * rien ne la changeait — la commission restait 15 % de 100 % du prix, malgré l'écrit
 * (relecture juridique du 2026-12-04, point 6).
 *
 * Possible seulement AVANT la facturation. Après, la voie est l'annulation (art. 9),
 * puis une nouvelle facture : on ne réécrit pas une facture émise.
 */
export async function corrigerAssietteCommissionAction(commissionId: string, assietteCentimes: number, motif: string): Promise<R> {
  await requireAdminClient()
  const db = admin()
  const { data: c } = await db.from('autocar_commissions')
    .select('taux, assiette_ttc_centimes, facture_numero, offre:autocar_offres(prix_ttc_centimes)')
    .eq('id', commissionId).single()
  if (!c) return { ok: false, erreurs: ['Commission introuvable.'] }
  if (c.facture_numero) return { ok: false, erreurs: [`Déjà facturée (${c.facture_numero}) : annulez d'abord la facture.`] }

  /* Le plafond est le prix de l'offre : la commission ne porte jamais sur plus que ce
     que le client devait. */
  const plein = (c.offre as unknown as { prix_ttc_centimes: number } | null)?.prix_ttc_centimes ?? c.assiette_ttc_centimes
  const erreurs: string[] = []
  if (!Number.isInteger(assietteCentimes) || assietteCentimes <= 0) erreurs.push('Le prix conservé doit être un montant, supérieur à zéro.')
  else if (assietteCentimes > plein) erreurs.push(`Le prix conservé ne peut pas dépasser le prix de l'offre (${formaterMontant(plein / 100)}).`)
  if (motif.trim().length < 10) erreurs.push("Dites en une phrase sur quoi vous vous appuyez — la facture rectificative de l'autocariste, par exemple. C'est la trace de la preuve apportée.")
  if (erreurs.length) return { ok: false, erreurs }

  const montant = Math.round(assietteCentimes * Number(c.taux) / 100)
  const { error } = await db.from('autocar_commissions').update({
    assiette_ttc_centimes: assietteCentimes, montant_centimes: montant, assiette_motif: motif.trim(),
  }).eq('id', commissionId)
  if (error) return { ok: false, erreurs: [error.message] }
  revalidatePath('/admin/autocar')
  return { ok: true, message: `Commission recalculée : ${String(Number(c.taux)).replace('.', ',')} % de ${formaterMontant(assietteCentimes / 100)}.` }
}

/**
 * Annuler une commission, et la facture émise s'il y en a une.
 *
 * Conditions autocaristes, art. 9 : la preuve que le voyage n'a pas eu lieu « peut être
 * apportée jusqu'à l'échéance de la facture et entraîne alors son annulation ». L'état
 * « annulee » n'était pas permis en base : la promesse était inexécutable, alors que
 * relances-plateforme.ts testait déjà cet état — une branche morte.
 *
 * Jamais de suppression : la facture reste, son état change, et le motif est conservé.
 */
export async function annulerCommissionAction(commissionId: string, motif: string): Promise<R> {
  await requireAdminClient()
  const db = admin()
  const { data: c } = await db.from('autocar_commissions').select('etat, facture_numero').eq('id', commissionId).single()
  if (!c) return { ok: false, erreurs: ['Commission introuvable.'] }
  if (c.etat === 'annulee') return { ok: false, erreurs: ['Déjà annulée.'] }
  if (c.etat === 'payee') return { ok: false, erreurs: ['Déjà payée : un remboursement se traite à part, pas par une annulation.'] }
  if (motif.trim().length < 10) return { ok: false, erreurs: ["Dites en une phrase pourquoi la commission est annulée : c'est la trace de la preuve apportée."] }

  const { error } = await db.from('autocar_commissions').update({
    etat: 'annulee', annulee_le: new Date().toISOString(), annulee_motif: motif.trim(),
  }).eq('id', commissionId)
  if (error) return { ok: false, erreurs: [error.message] }
  if (c.facture_numero) await db.from('factures').update({ statut: 'annulee' }).eq('numero', c.facture_numero)
  revalidatePath('/admin/autocar')
  revalidatePath('/admin/facturation')
  return { ok: true, message: c.facture_numero ? `Commission et facture ${c.facture_numero} annulées.` : 'Commission annulée.' }
}
