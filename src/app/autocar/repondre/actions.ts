'use server'
/**
 * Réponse d'un autocariste SOLLICITÉ par l'exploitant (lien reçu par e-mail, sans inscription),
 * et confirmation d'un prix donné par téléphone. Dans les deux cas c'est l'autocariste qui
 * fixe et valide SON prix, et accepte les conditions des partenaires : la plateforme reste
 * intermédiaire (rapport « Prix instantané plateforme autocar »).
 */
import { headers } from 'next/headers'
import { aujourdhuiParis } from '@/lib/heure'
import { envoyerOffreRecueClient } from '@/lib/email'
import { erreursOffre } from '@/modules/autocar/plateforme'
import { admin, SITE, empreinte, reglagesPlateforme, versDemande, type LigneDemande } from '../serveur'

type R = { ok: true } | { ok: false; erreurs: string[] }
const jetonValide = (j: string) => /^[A-Za-z0-9_-]{40,60}$/.test(j)
async function ip() { const h = await headers(); return h.get('x-forwarded-for')?.split(',')[0]?.trim() || 'inconnue' }

async function accepterConditions(transporteurId: string) {
  const rp = await reglagesPlateforme()
  await admin().from('autocar_transporteurs').update({ cgu_version: rp.cgu_transporteur_version, cgu_acceptees_le: new Date().toISOString(), cgu_ip: await ip() }).eq('id', transporteurId)
}

async function prevenirClient(demande: LigneDemande) {
  const { count } = await admin().from('autocar_offres').select('id', { count: 'exact', head: true }).eq('demande_id', demande.id).in('etat', ['envoyee', 'vue'])
  await envoyerOffreRecueClient({ email: demande.client_email, reference: demande.reference, nbOffres: count ?? 1, lien: `${SITE}/autocar/offres/${demande.jeton_acces}` })
}

/** L'autocariste sollicité dépose SON offre. */
export async function repondreSollicitationAction(jeton: string, saisie: { prix_ttc_euros: string; valable_jusqu_au: string; message: string; inclus: string; paiement: string; annulation: string; accepte: boolean }): Promise<R> {
  if (!jetonValide(jeton)) return { ok: false, erreurs: ['Lien invalide.'] }
  const db = admin()
  const { data: s } = await db.from('autocar_sollicitations').select('*, demande:autocar_demandes(*)').eq('jeton_hash', empreinte(jeton)).maybeSingle()
  if (!s) return { ok: false, erreurs: ['Lien invalide.'] }
  const demande = s.demande as LigneDemande
  if (demande.etat !== 'ouverte') return { ok: false, erreurs: ['Le client a déjà choisi : cette demande est close. Merci pour votre réactivité.'] }
  if (!saisie.accepte) return { ok: false, erreurs: ['Les conditions des autocaristes doivent être acceptées.'] }
  const { count: actives } = await db.from('autocar_offres').select('id', { count: 'exact', head: true }).eq('demande_id', demande.id).in('etat', ['envoyee', 'vue'])
  if ((actives ?? 0) >= (await reglagesPlateforme()).offres_max) return { ok: false, erreurs: ['Cette demande a déjà reçu le nombre maximal d’offres : elle est complète. Merci pour votre réactivité.'] }
  const prix = Math.round(Number(saisie.prix_ttc_euros.replace(/\s/g, '').replace(',', '.')) * 100)
  const offre = { prix_ttc_centimes: prix, valable_jusqu_au: saisie.valable_jusqu_au, message: saisie.message.trim(), inclus: saisie.inclus.trim(), paiement: saisie.paiement.trim(), annulation: saisie.annulation.trim() }
  const e = erreursOffre(offre, versDemande(demande), aujourdhuiParis())
  if (e.length) return { ok: false, erreurs: e }
  await accepterConditions(s.transporteur_id)
  const { error } = await db.from('autocar_offres').insert({ demande_id: demande.id, transporteur_id: s.transporteur_id, ...offre, message: offre.message || null, annulation: offre.annulation || null, origine: 'transporteur' })
  if (error) return { ok: false, erreurs: [error.message.includes('duplicate') ? 'Vous avez déjà répondu à cette demande.' : 'Offre impossible à enregistrer. Réessayez.'] }
  await db.from('autocar_sollicitations').update({ reponse: 'offre' }).eq('id', s.id)
  await prevenirClient(demande)
  return { ok: true }
}

export async function declinerSollicitationAction(jeton: string): Promise<R> {
  if (!jetonValide(jeton)) return { ok: false, erreurs: ['Lien invalide.'] }
  await admin().from('autocar_sollicitations').update({ reponse: 'refus' }).eq('jeton_hash', empreinte(jeton))
  return { ok: true }
}

/** L'autocariste CONFIRME (ou corrige) le prix qu'il a donné par téléphone. */
export async function confirmerPrixAction(jeton: string, saisie: { prix_ttc_euros: string; valable_jusqu_au: string; message: string; inclus: string; paiement: string; annulation: string; accepte: boolean }): Promise<R> {
  if (!jetonValide(jeton)) return { ok: false, erreurs: ['Lien invalide.'] }
  const db = admin()
  const { data: o } = await db.from('autocar_offres').select('*, demande:autocar_demandes(*)').eq('jeton_confirmation_hash', empreinte(jeton)).maybeSingle()
  if (!o) return { ok: false, erreurs: ['Lien invalide.'] }
  if (o.confirmee_le) return { ok: false, erreurs: ['Ce prix est déjà confirmé.'] }
  const demande = o.demande as LigneDemande
  if (demande.etat !== 'ouverte') return { ok: false, erreurs: ['Le client a déjà choisi : cette demande est close.'] }
  if (!saisie.accepte) return { ok: false, erreurs: ['Les conditions des autocaristes doivent être acceptées.'] }
  const prix = Math.round(Number(saisie.prix_ttc_euros.replace(/\s/g, '').replace(',', '.')) * 100)
  const conf = { prix_ttc_centimes: prix, valable_jusqu_au: saisie.valable_jusqu_au, message: saisie.message.trim(), inclus: saisie.inclus.trim(), paiement: saisie.paiement.trim(), annulation: saisie.annulation.trim() }
  const e = erreursOffre(conf, versDemande(demande), aujourdhuiParis())
  if (e.length) return { ok: false, erreurs: e }
  await accepterConditions(o.transporteur_id)
  /* Le prix ET les conditions retenus sont ceux que l'autocariste vient de confirmer lui-même, corrigés ou non. */
  await db.from('autocar_offres').update({ ...conf, message: conf.message || null, annulation: conf.annulation || null, confirmee_le: new Date().toISOString(), confirmation_ip: await ip() }).eq('id', o.id)
  await prevenirClient(demande)
  return { ok: true }
}
