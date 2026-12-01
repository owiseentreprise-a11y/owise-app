// Fichier SERVEUR uniquement (clé de service) : n'est importé que par des actions serveur et des pages serveur.
/**
 * Plateforme autocar — accès serveur commun aux pages partenaire, client et administration.
 * Les RÈGLES vivent dans src/modules/autocar/plateforme.ts ; ce fichier ne fait que lire,
 * écrire et assembler.
 */
import { createHash, randomBytes } from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { lirePlateforme } from '@/modules/autocar/adaptateurs/supabase'
import { telechargerRegistre } from '@/modules/autocar/adaptateurs/registre-etat'
import type { Registre } from '@/modules/autocar/registre'
import type { Transporteur, ReglagesPlateforme, TypeDocument, DemandePlateforme } from '@/modules/autocar/plateforme'

export const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://owise.fr'

/** Un jeton de 32 octets tirés au hasard, et son empreinte (seule l'empreinte est stockée). */
export function nouveauJeton(): { jeton: string; hash: string } {
  const jeton = randomBytes(32).toString('base64url')
  return { jeton, hash: empreinte(jeton) }
}
export function empreinte(jeton: string): string {
  return createHash('sha256').update(jeton).digest('hex')
}

export function admin() { return createAdminClient() }

export async function reglagesPlateforme(): Promise<ReglagesPlateforme> {
  return lirePlateforme(admin() as never)
}

/* Le registre (≈ 700 Ko) n'est retéléchargé qu'au plus toutes les 6 heures par instance. */
let cacheRegistre: { reg: Registre; le: number } | null = null
export async function registreRecent(): Promise<Registre> {
  if (cacheRegistre && Date.now() - cacheRegistre.le < 6 * 3600_000) return cacheRegistre.reg
  const reg = await telechargerRegistre()
  cacheRegistre = { reg, le: Date.now() }
  return reg
}

export type LigneTransporteur = {
  id: string; siren: string; raison_sociale: string; email: string; telephone: string | null
  statut: Transporteur['statut']; motif_statut: string | null; au_registre: boolean; numero_registre: string | null
  registre_lu_le: string | null; copies_lc: number; fin_lc: string | null; cgu_version: string | null
  departements: string[]; places_max: number | null; nb_vehicules: number | null
  stripe_customer_id: string | null; moyen_paiement_ok: boolean
}
export type LigneDocument = { id: string; type: TypeDocument; fichier: string | null; expire_le: string | null; valide: boolean; verifie_le: string | null; note: string | null; depose_le: string }

/** L'autocariste à qui appartient ce jeton, ou null. Comparaison sur l'empreinte uniquement. */
export async function transporteurParJeton(jeton: string): Promise<LigneTransporteur | null> {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(jeton)) return null
  const { data } = await admin().from('autocar_transporteurs').select('*').eq('jeton_hash', empreinte(jeton)).maybeSingle()
  return (data as LigneTransporteur | null) ?? null
}

export async function documentsDe(transporteurId: string): Promise<LigneDocument[]> {
  const { data, error } = await admin().from('autocar_transporteur_documents').select('*').eq('transporteur_id', transporteurId).order('depose_le', { ascending: false })
  if (error) throw new Error(error.message)
  return data as LigneDocument[]
}

/** La forme attendue par les règles de la plateforme. Pour chaque type, la pièce valide la plus récente. */
export function versRegles(t: LigneTransporteur, docs: LigneDocument[]): Transporteur {
  const parType = new Map<TypeDocument, LigneDocument>()
  for (const d of docs) if (d.valide && !parType.has(d.type)) parType.set(d.type, d)
  return {
    id: t.id, raison_sociale: t.raison_sociale, statut: t.statut, au_registre: t.au_registre,
    registre_lu_le: t.registre_lu_le, cgu_version: t.cgu_version, departements: t.departements,
    places_max: t.places_max ?? 0, nb_vehicules: t.nb_vehicules ?? 0, copies_lc: t.copies_lc,
    documents: [...parType.values()].map(d => ({ type: d.type, expire_le: d.expire_le, valide: d.valide })),
    moyen_paiement_ok: t.moyen_paiement_ok,
  }
}

export type LigneDemande = {
  id: string; reference: string; jeton_acces: string; type_prestation: DemandePlateforme['type_prestation']
  departement_depart: string; passagers: number; jour_depart: string; jour_retour: string
  programme: Record<string, unknown>; estimation_ttc_centimes: number | null
  client_type: string; client_nom: string; client_email: string; client_telephone: string | null
  etat: string; cree_le: string
}
export function versDemande(d: LigneDemande): DemandePlateforme {
  return { id: d.id, type_prestation: d.type_prestation, departement_depart: d.departement_depart, passagers: d.passagers, jour_depart: d.jour_depart, jour_retour: d.jour_retour, hors_france: (d.programme as { hors_france?: boolean } | null)?.hors_france === true }
}

export const LIBELLE_PRESTATION: Record<DemandePlateforme['type_prestation'], string> = {
  aller_simple: 'Aller simple', aller_retour: 'Aller-retour', circuit: 'Circuit', transfert: 'Transfert', mise_a_disposition: 'Mise à disposition',
}
export const LIBELLE_DOCUMENT: Record<TypeDocument, string> = {
  registre: 'Inscription au registre des transporteurs', licence: 'Licence communautaire (copie)', assurance_rc: 'Attestation d\'assurance responsabilité civile',
  urssaf: 'Attestation de vigilance URSSAF (moins de 6 mois)', kbis: 'Extrait Kbis (moins de 3 mois)',
}

/** Le résumé d'une demande, tel qu'il s'écrit dans les e-mails aux autocaristes et à l'exploitant (jamais de coordonnées du client). */
export const lignesDemande = (d: LigneDemande): [string, string][] => {
  const p = d.programme as { depart?: string; arrivee?: string; heure_aller?: string; heure_retour?: string | null; resume?: string | null; enfants?: boolean }
  return [
    ['Voyage', `${LIBELLE_PRESTATION[d.type_prestation]} · ${d.passagers} passagers${p.enfants ? ' (dont mineurs)' : ''}`],
    ['Départ', `${d.jour_depart}${p.heure_aller ? ' à ' + p.heure_aller : ''} — ${p.depart ?? ''}`],
    ['Destination', p.arrivee ?? '—'],
    ['Retour', d.jour_retour !== d.jour_depart || p.heure_retour ? `${d.jour_retour}${p.heure_retour ? ' à ' + p.heure_retour : ''}` : '—'],
    ...(p.resume ? [['Programme', p.resume] as [string, string]] : []),
  ]
}
