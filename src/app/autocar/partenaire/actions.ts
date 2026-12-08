'use server'
/**
 * Actions de l'espace autocariste. Chaque action reçoit le JETON du lien privé et retrouve
 * l'autocariste par son empreinte : aucune action ne fait confiance à un identifiant envoyé
 * par le navigateur.
 */
import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { aujourdhuiParis } from '@/lib/heure'
import { getStripe } from '@/lib/stripe'
import { envoyerLienAutocariste, envoyerAdminNouvelAutocariste, envoyerOffreRecueClient } from '@/lib/email'
import {
  erreursInscription, preparerOffreDetaillee, raisonsInadmissible, peutDeposerOffre, tauxCommission, versionCguEnVigueur, TYPES_DOCUMENT,
  type Inscription, type TypeDocument, type Offre, type SaisieOffreDetaillee,
} from '@/modules/autocar/plateforme'
import { etatAutocariste } from '@/modules/autocar/registre'
import {
  admin, SITE, nouveauJeton, reglagesPlateforme, registreRecent, transporteurParJeton, documentsDe, versRegles,
  versDemande, enregistrerPhoto, type LigneDemande,
} from '../serveur'

/** Preuve de l acceptation des conditions : version, instant ET adresse IP (article 1 des conditions des autocaristes). */
async function ipPartenaire(): Promise<string> {
  const h = await headers()
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'inconnue'
}

type Resultat = { ok: true } | { ok: false; erreurs: string[] }

/* ───── Inscription ───── */

export async function inscrireAutocaristeAction(f: Inscription): Promise<Resultat> {
  const erreurs = erreursInscription(f)
  if (erreurs.length) return { ok: false, erreurs }
  const siren = f.siren.replace(/\s/g, '')
  const db = admin()
  const { data: existe } = await db.from('autocar_transporteurs').select('id, email').eq('siren', siren).maybeSingle()
  const r = await reglagesPlateforme()
  const { jeton, hash } = nouveauJeton()

  if (existe) {
    /* Déjà inscrit : on renvoie un NOUVEAU lien à l'adresse enregistrée, jamais à celle tapée. */
    await db.from('autocar_transporteurs').update({ jeton_hash: hash, jeton_cree_le: new Date().toISOString() }).eq('id', existe.id)
    await envoyerLienAutocariste({ email: existe.email, raisonSociale: f.raison_sociale.trim(), lien: `${SITE}/autocar/partenaire/${jeton}`, nouveau: false })
    return { ok: true }
  }

  let registre = 'registre injoignable : à vérifier à la main'
  let infos: Record<string, unknown> = { au_registre: false, copies_lc: 0 }
  try {
    const reg = await registreRecent()
    const e = etatAutocariste(reg, siren, aujourdhuiParis())
    registre = e.autorise ? `licence communautaire ${e.numero_lc}, ${e.copies} copie(s), valable jusqu'au ${e.fin_lc}` : e.raison
    infos = e.autorise
      ? { au_registre: true, numero_registre: e.numero_lc, copies_lc: e.copies, fin_lc: e.fin_lc, registre_lu_le: reg.situation_au }
      : { au_registre: false, copies_lc: 0, registre_lu_le: reg.situation_au }
  } catch (e) {
    console.error('[AUTOCAR] registre injoignable à l\'inscription :', e instanceof Error ? e.message : e)
  }

  const { error } = await db.from('autocar_transporteurs').insert({
    siren, raison_sociale: f.raison_sociale.trim(), email: f.email.trim().toLowerCase(), telephone: f.telephone.trim(),
    departements: [...new Set(f.departements)].sort(), places_max: f.places_max, nb_vehicules: f.nb_vehicules,
    adresse_siege: f.adresse_siege.trim(), tva_intracom: f.tva_intracom.replace(/\s/g, '').toUpperCase() || null,
    /* La version RÉELLEMENT en vigueur ce jour-là, pas celle qui est annoncée : c'est
       celle que l'autocariste vient de lire (art. 15, préavis de 15 jours). */
    cgu_version: versionCguEnVigueur(r, aujourdhuiParis()), cgu_acceptees_le: new Date().toISOString(), cgu_ip: await ipPartenaire(),
    jeton_hash: hash, jeton_cree_le: new Date().toISOString(), ...infos,
  })
  if (error) {
    console.error('[AUTOCAR] inscription :', error.message)
    return { ok: false, erreurs: ['Inscription impossible pour le moment. Réessayez dans quelques minutes.'] }
  }
  await envoyerLienAutocariste({ email: f.email.trim(), raisonSociale: f.raison_sociale.trim(), lien: `${SITE}/autocar/partenaire/${jeton}`, nouveau: true })
  await envoyerAdminNouvelAutocariste({ raisonSociale: f.raison_sociale.trim(), siren, registre })
  return { ok: true }
}

/* ───── Conditions ───── */

export async function accepterConditionsAction(jeton: string): Promise<Resultat> {
  const t = await transporteurParJeton(jeton)
  if (!t) return { ok: false, erreurs: ['Lien invalide.'] }
  const r = await reglagesPlateforme()
  await admin().from('autocar_transporteurs').update({ cgu_version: r.cgu_transporteur_version, cgu_acceptees_le: new Date().toISOString(), cgu_ip: await ipPartenaire() }).eq('id', t.id)
  revalidatePath(`/autocar/partenaire/${jeton}`)
  return { ok: true }
}

/* ───── Pièces ───── */

const TYPES_FICHIER: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' }

export async function deposerDocumentAction(jeton: string, fd: FormData): Promise<Resultat> {
  const t = await transporteurParJeton(jeton)
  if (!t) return { ok: false, erreurs: ['Lien invalide.'] }
  const type = String(fd.get('type') ?? '') as TypeDocument
  const fichier = fd.get('fichier')
  const expire = String(fd.get('expire_le') ?? '').trim()
  const erreurs: string[] = []
  if (!TYPES_DOCUMENT.includes(type)) erreurs.push('Type de pièce inconnu.')
  if (!(fichier instanceof File) || fichier.size === 0) erreurs.push('Choisissez un fichier.')
  else {
    if (!TYPES_FICHIER[fichier.type]) erreurs.push('Format accepté : PDF, JPEG ou PNG.')
    /* 4 Mo, pas 10. L'écran annonçait « 10 Mo au plus » et ce contrôle laissait
       passer jusqu'à 10 Mo — mais rien au-dessus d'environ 4,5 Mo n'arrive
       jamais jusqu'ici : c'est le plafond d'une requête chez l'hébergeur, et
       Next refuse même au-delà d'1 Mo sans réglage. L'autocariste recevait donc
       une erreur technique obscure après avoir attendu son envoi.
       Le plafond est maintenant le même aux trois endroits : ici, dans le texte
       de l'écran, et dans `next.config.ts` (`bodySizeLimit: '4mb'`). */
    if (fichier.size > 4 * 1024 * 1024) erreurs.push('Fichier trop lourd (4 Mo au plus).')
  }
  if (expire && (!/^\d{4}-\d{2}-\d{2}$/.test(expire) || expire <= aujourdhuiParis())) erreurs.push('La date de fin de validité doit être dans le futur.')
  if ((type === 'assurance_rc' || type === 'urssaf') && !expire) erreurs.push('Indiquez la date de fin de validité de cette attestation.')
  if (erreurs.length) return { ok: false, erreurs }

  const f = fichier as File
  const chemin = `transporteurs/${t.id}/${type}-${Date.now()}.${TYPES_FICHIER[f.type]}`
  const db = admin()
  const up = await db.storage.from('autocar-documents').upload(chemin, Buffer.from(await f.arrayBuffer()), { contentType: f.type, upsert: false })
  if (up.error) return { ok: false, erreurs: ['Dépôt impossible pour le moment. Réessayez.'] }
  /* Une pièce déposée n'est PAS valide tant que l'exploitant ne l'a pas vérifiée. */
  const { error } = await db.from('autocar_transporteur_documents').insert({ transporteur_id: t.id, type, fichier: chemin, expire_le: expire || null, valide: false })
  if (error) return { ok: false, erreurs: ['Dépôt impossible pour le moment. Réessayez.'] }
  revalidatePath(`/autocar/partenaire/${jeton}`)
  return { ok: true }
}

/* ───── Carte pour la commission (Stripe, page hébergée, mode « setup ») ───── */

export async function lancerEnregistrementCarteAction(jeton: string): Promise<{ ok: true; url: string } | { ok: false; erreurs: string[] }> {
  const t = await transporteurParJeton(jeton)
  if (!t) return { ok: false, erreurs: ['Lien invalide.'] }
  /* L'écran ne propose la carte que si le réglage l'exige, mais cette action serveur
     était appelable directement : un appel avec un jeton valide créait une session
     Stripe d'enregistrement alors que le contrat ne prévoit que le virement.
     Relecture juridique du 2026-12-04. */
  if (!(await reglagesPlateforme()).carte_obligatoire) {
    return { ok: false, erreurs: ['Aucune carte ne vous est demandée : les commissions sont facturées après le voyage et payables par virement à 30 jours (article 9 de vos conditions).'] }
  }
  const stripe = getStripe()
  let client = t.stripe_customer_id
  if (!client) {
    const c = await stripe.customers.create({ email: t.email, name: t.raison_sociale, metadata: { autocar_transporteur_id: t.id, siren: t.siren } })
    client = c.id
    await admin().from('autocar_transporteurs').update({ stripe_customer_id: client }).eq('id', t.id)
  }
  const s = await stripe.checkout.sessions.create({
    mode: 'setup', customer: client, currency: 'eur', payment_method_types: ['card'],
    success_url: `${SITE}/autocar/partenaire/${jeton}?carte={CHECKOUT_SESSION_ID}`,
    cancel_url: `${SITE}/autocar/partenaire/${jeton}`,
    metadata: { autocar_transporteur_id: t.id },
  })
  return { ok: true, url: s.url! }
}

/**
 * Au retour de Stripe : la carte n'est tenue pour enregistrée que si la session appartient
 * bien à CE client et que l'enregistrement a réussi. Appelé par la page, côté serveur.
 */
export async function confirmerCarte(jeton: string, sessionId: string): Promise<boolean> {
  const t = await transporteurParJeton(jeton)
  if (!t || !t.stripe_customer_id || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return false
  const stripe = getStripe()
  const s = await stripe.checkout.sessions.retrieve(sessionId, { expand: ['setup_intent'] })
  const si = s.setup_intent
  if (s.customer !== t.stripe_customer_id || !si || typeof si === 'string' || si.status !== 'succeeded' || !si.payment_method) return false
  const pm = typeof si.payment_method === 'string' ? si.payment_method : si.payment_method.id
  await stripe.customers.update(t.stripe_customer_id, { invoice_settings: { default_payment_method: pm } })
  await admin().from('autocar_transporteurs').update({ moyen_paiement_ok: true }).eq('id', t.id)
  return true
}

/* ───── Offres ───── */

export async function deposerOffreAction(jeton: string, demandeId: string, saisie: SaisieOffreDetaillee): Promise<Resultat> {
  const t = await transporteurParJeton(jeton)
  if (!t) return { ok: false, erreurs: ['Lien invalide.'] }
  const db = admin()
  const r = await reglagesPlateforme()
  const jour = aujourdhuiParis()
  const { data: d } = await db.from('autocar_demandes').select('*').eq('id', demandeId).maybeSingle()
  if (!d || (d as LigneDemande).etat !== 'ouverte') return { ok: false, erreurs: ['Cette demande n\'est plus ouverte.'] }
  const demande = d as LigneDemande

  /* Les mêmes règles que pour l'envoi : un autocariste devenu inadmissible ne peut plus répondre. */
  const inadmissible = raisonsInadmissible(r, versRegles(t, await documentsDe(t.id)), versDemande(demande), jour)
  if (inadmissible.length) return { ok: false, erreurs: ['Vous ne pouvez pas répondre à cette demande : ' + inadmissible.join(', ') + '.'] }

  const { erreurs, offre } = preparerOffreDetaillee(saisie, versDemande(demande), jour)
  if (erreurs.length) return { ok: false, erreurs }

  const { data: existantes } = await db.from('autocar_offres').select('id, transporteur_id, prix_ttc_centimes, valable_jusqu_au, etat, recue_le').eq('demande_id', demandeId)
  const possible = peutDeposerOffre(r, ((existantes ?? []) as Offre[]).map(o => ({ ...o, note: null, nb_avis: 0 })), t.id)
  if (!possible.ok) return { ok: false, erreurs: [possible.raison] }

  /* Le taux est FIGÉ au dépôt (art. 8 : « ne change plus ensuite »). */
  const { error } = await db.from('autocar_offres').insert({ demande_id: demandeId, transporteur_id: t.id, ...offre, message: offre.message || null, annulation: offre.annulation || null, taux: tauxCommission(r, versDemande(demande)) })
  if (error) return { ok: false, erreurs: ['Offre impossible à enregistrer. Réessayez.'] }
  await envoyerOffreRecueClient({
    email: demande.client_email, reference: demande.reference,
    nbOffres: (existantes?.filter(o => o.etat !== 'retiree').length ?? 0) + 1,
    lien: `${SITE}/autocar/offres/${demande.jeton_acces}`,
  })
  revalidatePath(`/autocar/partenaire/${jeton}`)
  return { ok: true }
}

export async function retirerOffreAction(jeton: string, offreId: string): Promise<Resultat> {
  const t = await transporteurParJeton(jeton)
  if (!t) return { ok: false, erreurs: ['Lien invalide.'] }
  const { data, error } = await admin().from('autocar_offres').update({ etat: 'retiree' })
    .eq('id', offreId).eq('transporteur_id', t.id).in('etat', ['envoyee', 'vue']).select('id')
  if (error || !data?.length) return { ok: false, erreurs: ['Cette offre ne peut plus être retirée.'] }
  revalidatePath(`/autocar/partenaire/${jeton}`)
  return { ok: true }
}

/* ───── Après le voyage ───── */

export async function declarerVoyageAction(jeton: string, offreId: string, realise: boolean): Promise<Resultat> {
  const t = await transporteurParJeton(jeton)
  if (!t) return { ok: false, erreurs: ['Lien invalide.'] }
  const db = admin()
  const { data: o } = await db.from('autocar_offres').select('id').eq('id', offreId).eq('transporteur_id', t.id).eq('etat', 'acceptee').maybeSingle()
  if (!o) return { ok: false, erreurs: ['Offre introuvable.'] }
  /* Une déclaration ne se reprend pas : la première réponse fait foi (sinon « réalisé » puis « non réalisé » effacerait la commission). */
  const { data, error } = await db.from('autocar_commissions').update({ transporteur_dit: realise ? 'realise' : 'non_realise' })
    .eq('offre_id', offreId).is('transporteur_dit', null).select('id')
  if (error || !data?.length) return { ok: false, erreurs: ['Déclaration déjà enregistrée.'] }
  revalidatePath(`/autocar/partenaire/${jeton}`)
  return { ok: true }
}

/* ───── Lien perdu ───── */

export async function renvoyerLienAction(siren: string): Promise<{ ok: true }> {
  /* Réponse identique que le SIREN existe ou non : on ne révèle pas qui est inscrit. */
  const s = siren.replace(/\s/g, '')
  if (/^\d{9}$/.test(s)) {
    const db = admin()
    const { data: t } = await db.from('autocar_transporteurs').select('id, email, raison_sociale').eq('siren', s).maybeSingle()
    if (t) {
      const { jeton, hash } = nouveauJeton()
      await db.from('autocar_transporteurs').update({ jeton_hash: hash, jeton_cree_le: new Date().toISOString() }).eq('id', t.id)
      await envoyerLienAutocariste({ email: t.email, raisonSociale: t.raison_sociale, lien: `${SITE}/autocar/partenaire/${jeton}`, nouveau: false })
    }
  }
  return { ok: true }
}

/* ───── Photos des cars (lot 1) ───── */

export async function deposerPhotoAction(jeton: string, fd: FormData): Promise<Resultat> {
  const t = await transporteurParJeton(jeton)
  if (!t) return { ok: false, erreurs: ['Lien invalide.'] }
  const erreurs = await enregistrerPhoto(t.id, fd.get('photo'))
  if (erreurs.length) return { ok: false, erreurs }
  revalidatePath(`/autocar/partenaire/${jeton}`)
  return { ok: true }
}

/** L'autocariste retire une de SES photos (jamais de suppression de ligne : retiree_le). */
export async function retirerPhotoAction(jeton: string, photoId: string): Promise<Resultat> {
  const t = await transporteurParJeton(jeton)
  if (!t) return { ok: false, erreurs: ['Lien invalide.'] }
  const { data } = await admin().from('autocar_transporteur_photos').update({ retiree_le: new Date().toISOString(), retiree_motif: 'retirée par l’autocariste' })
    .eq('id', photoId).eq('transporteur_id', t.id).is('retiree_le', null).select('id')
  if (!data?.length) return { ok: false, erreurs: ['Photo introuvable.'] }
  revalidatePath(`/autocar/partenaire/${jeton}`)
  return { ok: true }
}

/** Depuis son espace : ouvre la page « conducteur et car » d'une offre acceptée (nouveau lien, l'ancien est remplacé). */
export async function ouvrirVoyageAction(jeton: string, offreId: string): Promise<{ ok: true; url: string } | { ok: false; erreurs: string[] }> {
  const t = await transporteurParJeton(jeton)
  if (!t) return { ok: false, erreurs: ['Lien invalide.'] }
  const v = nouveauJeton()
  const { data } = await admin().from('autocar_offres').update({ jeton_voyage_hash: v.hash })
    .eq('id', offreId).eq('transporteur_id', t.id).eq('etat', 'acceptee').select('id')
  if (!data?.length) return { ok: false, erreurs: ['Offre introuvable.'] }
  return { ok: true, url: `/autocar/voyage/${v.jeton}` }
}
