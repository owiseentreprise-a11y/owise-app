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
import { delaiReponseMedianHeures, erreursPhoto, TYPES_PHOTO } from '@/modules/autocar/plateforme'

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
  client_type: string; client_nom: string; client_structure?: string | null; client_email: string; client_telephone: string | null
  /** Réponses facultatives du client, données après l'envoi (migration 20261205110000). */
  qualification?: unknown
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
  /* `depart_localise` / `arrivee_localise` : l'endroit trouvé par Google quand il
     désigne autre chose que le choix du client. L'autocariste doit lire LES DEUX :
     l'adresse demandée, et le point qui a servi au calcul. Les demandes d'avant le
     2026-12-05 ne les ont pas — d'où les champs facultatifs. */
  const p = d.programme as {
    depart?: string; arrivee?: string; depart_localise?: string | null; arrivee_localise?: string | null
    heure_aller?: string; heure_retour?: string | null; resume?: string | null; enfants?: boolean
  }
  return [
    ['Voyage', `${LIBELLE_PRESTATION[d.type_prestation]} · ${d.passagers} passagers${p.enfants ? ' (dont mineurs)' : ''}`],
    ['Départ', `${d.jour_depart}${p.heure_aller ? ' à ' + p.heure_aller : ''} — ${p.depart ?? ''}`],
    ...(p.depart_localise ? [['Point localisé au départ', p.depart_localise] as [string, string]] : []),
    ['Destination', p.arrivee ?? '—'],
    ...(p.arrivee_localise ? [['Point localisé à l\'arrivée', p.arrivee_localise] as [string, string]] : []),
    ['Retour', d.jour_retour !== d.jour_depart || p.heure_retour ? `${d.jour_retour}${p.heure_retour ? ' à ' + p.heure_retour : ''}` : '—'],
    ...(p.resume ? [['Programme', p.resume] as [string, string]] : []),
  ]
}

/* ───── Lot 1 : la fiche de confiance d'un autocariste, telle que le client la voit ───── */

export type FicheConfiance = {
  /** Moyenne des notes sur 5, à une décimale ; null sans avis. */
  note: number | null; nbAvis: number
  /** Voyages notés « car conforme » sur ceux où la question a reçu une réponse. */
  carConforme: { oui: number; sur: number }
  prixConforme: { oui: number; sur: number }
  /** Délai de réponse médian en heures ; null sous le seuil d'affichage. */
  delaiHeures: number | null
  /** Liens signés (1 h) des photos de ses cars, 4 au plus. */
  photos: string[]
}

/**
 * Tout ce qui rassure sur un autocariste, mesuré par la plateforme et jamais déclaré par lui :
 * avis des clients qui l'ont choisi, délai de réponse réel, photos qu'il garantit être les siennes.
 */
export async function fichesConfiance(transporteurIds: string[]): Promise<Map<string, FicheConfiance>> {
  const db = admin()
  const fiches = new Map<string, FicheConfiance>()
  if (!transporteurIds.length) return fiches
  const [{ data: avis }, { data: offres }, { data: sollic }, { data: photos }] = await Promise.all([
    db.from('autocar_avis').select('note, car_conforme, prix_conforme, offre:autocar_offres!inner(transporteur_id)').in('offre.transporteur_id', transporteurIds),
    db.from('autocar_offres').select('transporteur_id, demande_id, recue_le, origine, confirmee_le, demande:autocar_demandes(cree_le)').in('transporteur_id', transporteurIds),
    db.from('autocar_sollicitations').select('transporteur_id, demande_id, envoyee_le').in('transporteur_id', transporteurIds),
    db.from('autocar_transporteur_photos').select('transporteur_id, fichier').in('transporteur_id', transporteurIds).is('retiree_le', null).order('ajoutee_le', { ascending: false }),
  ])
  for (const id of transporteurIds) {
    const a = (avis ?? []).filter(x => (x.offre as unknown as { transporteur_id: string }).transporteur_id === id)
    const notes = a.map(x => x.note).filter((n): n is number => typeof n === 'number')
    const compte = (k: 'car_conforme' | 'prix_conforme') => ({ oui: a.filter(x => x[k] === true).length, sur: a.filter(x => x[k] !== null).length })
    /* Le délai part de la sollicitation (ou de la création de la demande) et finit à l'offre de l'autocariste
       — à sa CONFIRMATION pour un prix donné au téléphone : c'est là que le client peut le voir. */
    const reponses = (offres ?? []).filter(o => o.transporteur_id === id).map(o => {
      const s = (sollic ?? []).find(x => x.transporteur_id === id && x.demande_id === o.demande_id)
      const depart = s?.envoyee_le ?? (o.demande as unknown as { cree_le: string } | null)?.cree_le
      const fin = o.origine === 'saisie_exploitant' ? o.confirmee_le : o.recue_le
      return depart && fin ? { demandeLe: depart, offreLe: fin } : null
    }).filter((x): x is { demandeLe: string; offreLe: string } => !!x)
    const fichiers = (photos ?? []).filter(p => p.transporteur_id === id).slice(0, 4).map(p => p.fichier)
    const signes = fichiers.length ? (await db.storage.from('autocar-documents').createSignedUrls(fichiers, 3600)).data ?? [] : []
    fiches.set(id, {
      note: notes.length ? Math.round(notes.reduce((s, n) => s + n, 0) / notes.length * 10) / 10 : null,
      nbAvis: notes.length,
      carConforme: compte('car_conforme'), prixConforme: compte('prix_conforme'),
      delaiHeures: delaiReponseMedianHeures(reponses).heures,
      photos: signes.map(s => s.signedUrl).filter(Boolean) as string[],
    })
  }
  return fiches
}

/** L'offre ACCEPTÉE à laquelle ouvre ce lien « conducteur et car » (lot 1), ou null. */
export async function offreParJetonVoyage(jeton: string) {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(jeton)) return null
  const { data } = await admin().from('autocar_offres')
    .select('*, demande:autocar_demandes(*), transporteur:autocar_transporteurs(raison_sociale)')
    .eq('jeton_voyage_hash', empreinte(jeton)).eq('etat', 'acceptee').maybeSingle()
  return data
}

/**
 * Photo d'un car (lot 1), déjà réduite par le navigateur. Rangée dans le stockage PRIVÉ des
 * pièces ; elle n'est montrée au client que par un lien signé et temporaire.
 */
export async function enregistrerPhoto(transporteurId: string, f: unknown): Promise<string[]> {
  if (!(f instanceof File)) return ['Choisissez une photo.']
  const db = admin()
  const { count } = await db.from('autocar_transporteur_photos').select('id', { count: 'exact', head: true }).eq('transporteur_id', transporteurId).is('retiree_le', null)
  const e = erreursPhoto({ type: f.type, size: f.size }, count ?? 0)
  if (e.length) return e
  const chemin = `transporteurs/${transporteurId}/photos/${randomBytes(9).toString('base64url')}.${TYPES_PHOTO[f.type]}`
  const up = await db.storage.from('autocar-documents').upload(chemin, Buffer.from(await f.arrayBuffer()), { contentType: f.type, upsert: false })
  if (up.error) return ['Envoi impossible pour le moment. Réessayez.']
  const { error } = await db.from('autocar_transporteur_photos').insert({ transporteur_id: transporteurId, fichier: chemin })
  if (error) { await db.storage.from('autocar-documents').remove([chemin]); return ['Envoi impossible pour le moment. Réessayez.'] }
  return []
}

/** Ses photos en ligne, avec un lien signé pour les lui montrer. */
export async function photosDe(transporteurId: string): Promise<{ id: string; url: string }[]> {
  const db = admin()
  const { data } = await db.from('autocar_transporteur_photos').select('id, fichier').eq('transporteur_id', transporteurId).is('retiree_le', null).order('ajoutee_le', { ascending: false })
  if (!data?.length) return []
  const { data: s } = await db.storage.from('autocar-documents').createSignedUrls(data.map(p => p.fichier), 3600)
  return data.map((p, i) => ({ id: p.id, url: s?.[i]?.signedUrl ?? '' })).filter(p => p.url)
}

/* ─────────────────────────────────────────────────────────────────────────────
   CE QUE LE MOTEUR SAIT DÉJÀ — des chiffres RÉELS, lus à chaque affichage.

   Pourquoi ces chiffres-là, et pas « demandes traitées cette semaine ».
   Mesuré le 2026-12-08 : `autocar_demandes` = 0, `autocar_offres` = 0,
   `autocar_transporteurs` = 0. La plateforme n'a reçu aucune demande réelle.
   Un compteur d'activité afficherait donc « 0 » sur la page qui doit
   convaincre — et le remplir à la main serait un chiffre inventé, ce qui est
   exclu. Ces compteurs-ci ne prétendent à AUCUNE fréquentation : ils disent ce
   que le moteur de prix contient, ce qui est la seule chose que le client
   veuille savoir — d'où sort le prix qu'on lui annonce.

   DEUX PIÈGES D'ÉTIQUETAGE, évités en lisant le contenu des tables :
   · `autocar_pays` (4 lignes : France, Espagne, Autriche, Suisse) n'est PAS
     « 4 pays desservis ». Ce sont les pays dotés de règles de péage et de
     vignette propres ; la saisie d'adresse accepte toute l'Europe. L'afficher
     ainsi aurait été faux ET aurait rapetissé la couverture réelle.
   · `autocar_liaisons_peage` ne liste pas des ferries mais des TRAJETS
     AUTOROUTIERS (Paris ↔ Lyon par l'A6, Paris ↔ Bordeaux par l'A10…) dont le
     péage est tarifé en classe autocar.
   ──────────────────────────────────────────────────────────────────────────── */

export type CouvertureMoteur = {
  /** Sites (monuments, parcs, aéroports) dont le tarif de stationnement autocar est relevé. */
  sites: number
  /** Trajets autoroutiers dont le péage est tarifé en classe autocar. */
  trajetsPeage: number
  /** Suppléments chiffrables (vignettes étrangères, remorque, élévateur PMR…). */
  supplements: number
  /** Date de la dernière vérification d'un tarif de stationnement, ou null. */
  verifieLe: string | null
  /** Les noms des sites, pour que le visiteur LISE la liste au lieu d'un compteur. */
  sitesNoms: string[]
}

export async function couvertureMoteur(): Promise<CouvertureMoteur> {
  const db = admin()
  const compter = async (table: string, actifs: boolean) => {
    let q = db.from(table).select('*', { count: 'exact', head: true })
    if (actifs) q = q.eq('actif', true)
    const { count } = await q
    return count ?? 0
  }
  const [sites, trajetsPeage, supplements, derniere, noms] = await Promise.all([
    compter('autocar_stationnements', true),
    compter('autocar_liaisons_peage', true),
    compter('autocar_options', false),
    db.from('autocar_stationnements').select('verifie_le')
      .not('verifie_le', 'is', null).order('verifie_le', { ascending: false }).limit(1).maybeSingle(),
    db.from('autocar_stationnements').select('nom').eq('actif', true).order('nom'),
  ])
  return {
    sites, trajetsPeage, supplements,
    verifieLe: (derniere.data?.verifie_le as string | undefined) ?? null,
    /* « Mont-Saint-Michel (parking autocars) » → « Mont-Saint-Michel » : la
       précision entre parenthèses sert à l'exploitant, pas au visiteur. */
    sitesNoms: ((noms.data ?? []) as { nom: string | null }[])
      .map(l => (l.nom ?? '').replace(/\s*\([^)]*\)\s*$/, '').trim())
      .filter(Boolean),
  }
}
