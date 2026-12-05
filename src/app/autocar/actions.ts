'use server'
/**
 * Actions du CLIENT de la plateforme autocar : estimation, envoi de la demande, choix d'une offre.
 * Tout chiffre est RECALCULÉ ici, côté serveur : rien de ce que le navigateur envoie n'est cru.
 */
import { headers } from 'next/headers'
import { VERSION_CLIENTS } from './conditions/textes'
import { randomBytes } from 'crypto'
import { aujourdhuiParis, decalerJour } from '@/lib/heure'
import { formaterMontant } from '@/lib/montant'
import { refuser } from '@/lib/quota'
import { geocoderAdresse } from '@/lib/geo'
import {
  envoyerDemandeRecueClient, envoyerAdminNouvelleDemandeAutocar, envoyerOffreAccepteeClient, envoyerOffreAccepteeAutocariste, envoyerOffreNonRetenue,
} from '@/lib/email'
import { lireReglagesAutocar } from '@/modules/autocar/adaptateurs/supabase'
import { mesurerTrajet } from '@/modules/autocar/adaptateurs/google-itineraire'
import { estimer, type FormulaireEstimation } from '@/modules/autocar/estimation'
import { erreursQualification, qualificationVide, type Qualification,
  TYPES_PRESTATION, departementDuCodePostal, delaiAnnonceHeures, raisonsAvantSignature, tauxCommission, commissionCentimes,
  offreVisibleClient, erreursAvis, type TypePrestation, type OrigineOffre, type Offre, type SaisieAvis,
  ANNULATION_CONTRAT_TYPE,
} from '@/modules/autocar/plateforme'
import {
  admin, SITE, nouveauJeton, reglagesPlateforme, documentsDe, versRegles, versDemande, LIBELLE_PRESTATION,
  type LigneDemande, type LigneTransporteur,
} from './serveur'

export type SaisieVoyage = {
  type_prestation: TypePrestation
  depart: string
  arrivee: string
  jour_aller: string
  heure_aller: string
  jour_retour: string
  heure_retour: string
  passagers: number
  enfants: boolean
  programme: string
}
export type SaisieClient = { client_type: 'particulier' | 'professionnel' | 'association' | 'public'; nom: string; structure?: string; email: string; telephone: string; accepte_conditions: boolean }

/**
 * L'ADRESSE DE RÉFÉRENCE EST CELLE QUE LE CLIENT A CHOISIE. Ce n'est pas un détail.
 *
 * Mesuré le 2026-12-05, au navigateur, de bout en bout : le client choisissait
 * « Gare de Creil SNCF, Place Charles De Gaulle » et l'autocariste recevait
 * « 41 Place Charles De Gaulle, 60100 Creil » — le nom de la gare DISPARU, un
 * numéro de rue à sa place. Il choisissait « Parc Astérix, Plailly » et
 * l'autocariste recevait « Les Arènes Romaines, Parc Astérix » : un point à
 * l'INTÉRIEUR du parc, où aucun car ne peut aller. Le conducteur se présente au
 * mauvais endroit le jour du voyage, et personne n'a rien vu.
 *
 * La cause était ici : `aller.libelleDepart ?? s.depart` faisait gagner
 * l'étiquette de Google sur le choix du client.
 *
 * Désormais Google sert à MESURER (distance, code postal, pays), jamais à
 * renommer. Son étiquette n'est conservée que si elle désigne visiblement autre
 * chose, et elle est alors montrée À PART, nommée pour ce qu'elle est.
 */
function memeLieu(choisi: string, localise: string | null | undefined): boolean {
  if (!localise) return true
  /* On compare le sens, pas la ponctuation : accents, chiffres (codes postaux,
     numéros de rue) et séparateurs sont retirés. « 60200 Compiègne » et
     « Compiègne » deviennent alors le même lieu, tandis que « Gare de Creil
     SNCF… » et « Place Charles De Gaulle… » restent distincts. */
  const nu = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '')
  const a = nu(choisi), b = nu(localise)
  if (!a || !b) return true
  return a.includes(b) || b.includes(a)
}

export type ResultatEstimation = {
  ok: true
  depart: string
  arrivee: string
  /** L'endroit que Google a réellement localisé, SEULEMENT s'il désigne autre chose. */
  departLocalise: string | null
  arriveeLocalise: string | null
  delaiHeures: number
  estimation: null | { totalTtc: string; totalTtcCentimes: number; horsTaxes: boolean; solution: string; vehicules: string[]; conducteurs: number; lignes: { libelle: string; montant: string }[]; mentions: string[] }
  sansEstimation: string | null
} | { ok: false; erreurs: string[] }

const minutes = (hhmm: string) => { const m = /^(\d{2}):(\d{2})$/.exec(hhmm); return m ? Number(m[1]) * 60 + Number(m[2]) : NaN }

function erreursVoyage(s: SaisieVoyage, jour: string): string[] {
  const e: string[] = []
  if (!TYPES_PRESTATION.includes(s.type_prestation)) e.push('Type de voyage inconnu.')
  if (s.depart.trim().length < 3) e.push('Indiquez le lieu de départ.')
  if (s.arrivee.trim().length < 3) e.push('Indiquez la destination.')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.jour_aller) || s.jour_aller <= jour) e.push('La date de départ doit être au plus tôt demain.')
  if (Number.isNaN(minutes(s.heure_aller))) e.push('Heure de départ invalide.')
  const avecRetour = s.type_prestation === 'aller_retour' || s.type_prestation === 'circuit' || s.type_prestation === 'mise_a_disposition'
  if (avecRetour) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s.jour_retour) || s.jour_retour < s.jour_aller) e.push('La date de retour doit suivre la date de départ.')
    if ((s.type_prestation === 'aller_retour' || s.type_prestation === 'mise_a_disposition') && Number.isNaN(minutes(s.heure_retour))) e.push(s.type_prestation === 'aller_retour' ? 'Heure du retour invalide.' : 'Heure de fin invalide.')
  }
  if (!Number.isInteger(s.passagers) || s.passagers < 1 || s.passagers > 500) e.push('Nombre de passagers : entre 1 et 500.')
  if (s.programme.length > 3000) e.push('Programme trop long (3 000 caractères au plus).')
  return e
}

async function ipVisiteur(): Promise<string> {
  const h = await headers()
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'inconnue'
}

/** Mesure, chiffre et explique. Ne crée rien en base. */
async function calculer(s: SaisieVoyage): Promise<ResultatEstimation & { departement?: string | null; horsFrance?: boolean }> {
  const jour = aujourdhuiParis()
  const erreurs = erreursVoyage(s, jour)
  if (erreurs.length) return { ok: false, erreurs }
  const cle = process.env.GOOGLE_MAPS_KEY ?? ''
  const [aller, retour] = await Promise.all([mesurerTrajet(cle, s.depart, s.arrivee), mesurerTrajet(cle, s.arrivee, s.depart)])
  if ('erreur' in aller || 'erreur' in retour) return { ok: false, erreurs: ['Adresse introuvable : précisez la ville ou l\'adresse.'] }
  let cp = aller.codePostalDepart ?? null
  if (!cp) { const g = await geocoderAdresse(s.depart); if (!('error' in g)) cp = g.codePostal || null }
  const departement = departementDuCodePostal(cp)

  const [r, rp] = await Promise.all([lireReglagesAutocar(admin() as never), reglagesPlateforme()])
  const jourRetour = s.jour_retour && s.jour_retour >= s.jour_aller ? s.jour_retour : s.jour_aller
  const delaiHeures = delaiAnnonceHeures(rp, { id: '', type_prestation: s.type_prestation, departement_depart: departement ?? '', passagers: s.passagers, jour_depart: s.jour_aller, jour_retour: jourRetour })
  const f: FormulaireEstimation = {
    type_prestation: s.type_prestation, passagers: s.passagers, enfants: s.enfants, jour_aller: s.jour_aller, heure_aller: minutes(s.heure_aller),
    /* La mise à disposition a aussi une heure de fin : c'est elle qui donne l'amplitude. */
    jour_retour: s.type_prestation === 'aller_simple' || s.type_prestation === 'transfert' ? null : s.jour_retour,
    heure_retour: s.type_prestation === 'aller_retour' || s.type_prestation === 'mise_a_disposition' ? minutes(s.heure_retour) : null,
  }
  const e = estimer(r, rp, f, aller, retour, jour)
  const base = {
    ok: true as const,
    /* Le choix du client, mot pour mot. Voir le commentaire de `memeLieu`. */
    depart: s.depart.trim(), arrivee: s.arrivee.trim(),
    departLocalise: memeLieu(s.depart, aller.libelleDepart) ? null : (aller.libelleDepart ?? null),
    arriveeLocalise: memeLieu(s.arrivee, aller.libelleArrivee) ? null : (aller.libelleArrivee ?? null),
    delaiHeures, departement, horsFrance: !aller.franceSeulement || !retour.franceSeulement,
  }
  if (!e.ok) return { ...base, estimation: null, sansEstimation: e.raison }
  const d = e.devis
  return {
    ...base,
    sansEstimation: null,
    estimation: {
      totalTtc: formaterMontant(d.totalTtcCentimes / 100), totalTtcCentimes: d.totalTtcCentimes, horsTaxes: e.horsTaxes, solution: e.solution,
      vehicules: d.vehicules.map(v => `${v.categorie.nom} (${v.passagers} passagers)`),
      conducteurs: Math.max(...d.vehicules.flatMap(v => v.jours.map(j => j.conducteurs))),
      lignes: [...d.vehicules.flatMap(v => v.lignes), ...d.lignesVoyage].map(l => ({ libelle: l.libelle, montant: formaterMontant(l.montant) })),
      mentions: d.mentions,
    },
  }
}

export async function estimerAction(s: SaisieVoyage): Promise<ResultatEstimation> {
  if (refuser('distance', await ipVisiteur())) return { ok: false, erreurs: ['Trop de calculs en peu de temps : réessayez dans une minute.'] }
  const { departement: _d, ...res } = await calculer(s)
  return res as ResultatEstimation
}

export async function creerDemandeAction(s: SaisieVoyage, c: SaisieClient): Promise<{ ok: true; lien: string } | { ok: false; erreurs: string[] }> {
  if (refuser('distance', await ipVisiteur())) return { ok: false, erreurs: ['Trop de demandes en peu de temps : réessayez dans une minute.'] }
  const e: string[] = []
  if (!['particulier', 'professionnel', 'association', 'public'].includes(c.client_type)) e.push('Indiquez qui vous êtes.')
  /* Un club, une entreprise ou une école a un nom DISTINCT de celui de la personne qui
     écrit. Sans les deux, on ne sait pas qui rappeler. Un particulier n'en a pas. */
  if (c.client_type !== 'particulier' && (c.structure ?? '').trim().length < 2) e.push('Indiquez le nom de votre structure.')
  if (c.nom.trim().length < 2) e.push('Indiquez votre nom ou celui de votre structure.')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c.email.trim())) e.push('Adresse e-mail invalide.')
  if (c.telephone.replace(/[\s.+-]/g, '').length < 9) e.push('Téléphone invalide.')
  if (!c.accepte_conditions) e.push('Les conditions de la plateforme doivent être acceptées.')
  if (e.length) return { ok: false, erreurs: e }
  const calc = await calculer(s)
  if (!calc.ok) return calc
  if (!calc.departement) return { ok: false, erreurs: ['Lieu de départ non reconnu en France : précisez la ville et le code postal.'] }

  const jour = aujourdhuiParis()
  const reference = `AC-${jour.replace(/-/g, '').slice(2)}-${randomBytes(3).toString('hex').toUpperCase()}`
  const jeton = randomBytes(24).toString('base64url')
  const structure = (c.structure ?? '').trim() || null
  const ligne = {
    reference, jeton_acces: jeton, type_prestation: s.type_prestation, departement_depart: calc.departement, passagers: s.passagers,
    jour_depart: s.jour_aller, jour_retour: s.jour_retour && s.jour_retour >= s.jour_aller ? s.jour_retour : s.jour_aller,
    /* `depart` et `arrivee` : ce que le client a choisi. `*_localise` : l'endroit
       que Google a trouvé, uniquement quand il désigne autre chose — il complète,
       il ne remplace jamais. */
    programme: {
      depart: calc.depart, arrivee: calc.arrivee,
      depart_localise: calc.departLocalise, arrivee_localise: calc.arriveeLocalise,
      heure_aller: s.heure_aller, heure_retour: s.heure_retour || null, enfants: s.enfants,
      resume: s.programme.trim() || null, solution: calc.estimation?.solution ?? null,
      sans_estimation: calc.sansEstimation, hors_france: calc.horsFrance,
    },
    estimation_ttc_centimes: calc.estimation?.totalTtcCentimes ?? null,
    client_type: c.client_type, client_nom: c.nom.trim(), client_email: c.email.trim().toLowerCase(), client_telephone: c.telephone.trim(),
    /* Preuve de l acceptation des conditions (version, instant, IP) : article 1 des conditions clients. */
    cgu_version: VERSION_CLIENTS, cgu_acceptees_le: new Date().toISOString(), cgu_ip: await ipVisiteur(),
  }
  const { error } = await admin().from('autocar_demandes').insert({ ...ligne, client_structure: structure })
  if (error) { console.error('[AUTOCAR] demande :', error.message); return { ok: false, erreurs: ['Envoi impossible pour le moment. Réessayez dans quelques minutes.'] } }
  const lien = `${SITE}/autocar/offres/${jeton}`
  await envoyerDemandeRecueClient({ email: c.email.trim(), nom: c.nom.trim(), reference, lien, delaiHeures: calc.delaiHeures, estimation: calc.estimation?.totalTtc ?? null })
  await envoyerAdminNouvelleDemandeAutocar({ reference, lignes: [
    ['Voyage', `${LIBELLE_PRESTATION[s.type_prestation]} · ${s.passagers} passagers`],
    ['Départ', `${s.jour_aller} ${s.heure_aller} — ${calc.depart}`],
    ...(calc.departLocalise ? [['Point localisé au départ', calc.departLocalise] as [string, string]] : []),
    ['Destination', calc.arrivee],
    ...(calc.arriveeLocalise ? [['Point localisé à l\'arrivée', calc.arriveeLocalise] as [string, string]] : []),
    ['Retour', s.jour_retour ? `${s.jour_retour} ${s.heure_retour}` : '—'],
    ['Estimation', calc.estimation?.totalTtc ?? `aucune (${calc.sansEstimation})`], ['Client', structure ? `${c.nom} — ${structure} (${c.client_type})` : `${c.nom} (${c.client_type})`],
    /* « promise » était le mot de trop : le délai est indicatif, et il ne part pas d'ici
       mais de la sollicitation, qui se fait à la main. L'exploitant lit donc le délai qu'il
       s'engage à tenir une fois qu'il aura envoyé, pas un compte à rebours déjà lancé. */
    ['Délai annoncé au client', `${calc.delaiHeures} h après transmission (indicatif)`],
  ] })
  return { ok: true, lien: `/autocar/offres/${jeton}` }
}

/* ───── Le client choisit une offre ───── */

export async function accepterOffreClientAction(jetonDemande: string, offreId: string): Promise<{ ok: true } | { ok: false; erreurs: string[] }> {
  if (!/^[A-Za-z0-9_-]{20,60}$/.test(jetonDemande)) return { ok: false, erreurs: ['Lien invalide.'] }
  const db = admin()
  const { data: d } = await db.from('autocar_demandes').select('*').eq('jeton_acces', jetonDemande).maybeSingle()
  if (!d) return { ok: false, erreurs: ['Lien invalide.'] }
  const demande = d as LigneDemande
  if (demande.etat !== 'ouverte') return { ok: false, erreurs: ['Une offre a déjà été choisie pour cette demande.'] }
  const jour = aujourdhuiParis()
  const { data: o } = await db.from('autocar_offres').select('*').eq('id', offreId).eq('demande_id', demande.id).maybeSingle()
  if (!o) return { ok: false, erreurs: ['Offre introuvable.'] }
  const offre = o as Offre & { origine: OrigineOffre; confirmee_le: string | null; demande_id: string; message: string | null; inclus: string | null; paiement: string | null; annulation: string | null }
  if (!offreVisibleClient({ ...offre, note: null, nb_avis: 0 }, jour)) return { ok: false, erreurs: ['Cette offre n\'est plus disponible.'] }

  const rp = await reglagesPlateforme()
  const { data: t } = await db.from('autocar_transporteurs').select('*').eq('id', offre.transporteur_id).single()
  const tr = t as LigneTransporteur
  const bloque = raisonsAvantSignature(rp, versRegles(tr, await documentsDe(tr.id)), versDemande(demande), jour)
  if (bloque.length) {
    console.warn(`[AUTOCAR] ${demande.reference} : offre de ${tr.raison_sociale} pas encore signable : ${bloque.join(', ')}`)
    return { ok: false, erreurs: ['Cette offre sera disponible dès que l\'autocariste aura fourni ses dernières pièces (licence, assurance). Nous le relançons : réessayez plus tard ou choisissez une autre offre.'] }
  }

  /* Une seule offre acceptée par demande : garantie aussi par un index unique en base. */
  /* Le lien personnel où l'autocariste donnera conducteur, car et numéro du jour (lot 1). */
  const voyage = nouveauJeton()
  const { data: prise, error: e1 } = await db.from('autocar_offres').update({ etat: 'acceptee', jeton_voyage_hash: voyage.hash }).eq('id', offre.id).in('etat', ['envoyee', 'vue']).select('id')
  if (e1 || !prise?.length) return { ok: false, erreurs: ['Une offre a déjà été choisie pour cette demande.'] }
  const { data: nonRetenues } = await db.from('autocar_offres').update({ etat: 'refusee' }).eq('demande_id', demande.id).neq('id', offre.id).in('etat', ['envoyee', 'vue'])
    .select('transporteur:autocar_transporteurs(email, raison_sociale)')
  await db.from('autocar_demandes').update({ etat: 'offre_acceptee', acceptee_le: new Date().toISOString(), acceptee_ip: await ipVisiteur() }).eq('id', demande.id)
  /* Le taux figé au dépôt de l'offre l'emporte : l'article 8 promet qu'il « ne change
     plus ensuite ». Avant le 2026-12-04 il était recalculé ICI, à l'acceptation, et une
     modification de la grille entre les deux faisait diverger le taux facturé du taux
     affiché. La grille ne sert plus que de secours, pour les offres d'avant. */
  const taux = offre.taux != null ? Number(offre.taux) : tauxCommission(rp, versDemande(demande))
  const montant = commissionCentimes(offre.prix_ttc_centimes, taux)
  await db.from('autocar_commissions').insert({ offre_id: offre.id, taux, assiette_ttc_centimes: offre.prix_ttc_centimes, montant_centimes: montant, moyen: rp.carte_obligatoire ? 'carte' : 'virement' })

  const prog = demande.programme as { depart?: string; arrivee?: string; heure_aller?: string }
  const lignesVoyage: [string, string][] = [['Voyage', `${LIBELLE_PRESTATION[demande.type_prestation]} · ${demande.passagers} passagers`], ['Départ', `${demande.jour_depart} ${prog.heure_aller ?? ''} — ${prog.depart ?? ''}`], ['Destination', prog.arrivee ?? '—'], ['Retour', demande.jour_retour]]
  const conditions = { inclus: offre.inclus ?? '—', paiement: offre.paiement ?? '—', annulation: offre.annulation || ANNULATION_CONTRAT_TYPE }
  await envoyerOffreAccepteeClient({ email: demande.client_email, reference: demande.reference, autocariste: tr.raison_sociale, siren: tr.siren, telephone: tr.telephone, emailAutocariste: tr.email, prix: formaterMontant(offre.prix_ttc_centimes / 100), voyage: lignesVoyage, ...conditions, message: offre.message ?? null })
  await envoyerOffreAccepteeAutocariste({
    email: tr.email, raisonSociale: tr.raison_sociale, reference: demande.reference, client: demande.client_nom, emailClient: demande.client_email, telephoneClient: demande.client_telephone,
    prix: formaterMontant(offre.prix_ttc_centimes / 100), commission: `${formaterMontant(montant / 100)} (${String(taux).replace('.', ',')} %)`,
    lignes: lignesVoyage, ...conditions, lienVoyage: `${SITE}/autocar/voyage/${voyage.jeton}`,
  })
  /* Les autres sont prévenus qu'ils ne sont pas retenus : rien d'autre (ni le gagnant, ni son prix — art. 2 des conditions des autocaristes). */
  for (const n of nonRetenues ?? []) {
    const t = n.transporteur as unknown as { email: string; raison_sociale: string } | null
    if (t) await envoyerOffreNonRetenue({ email: t.email, raisonSociale: t.raison_sociale, reference: demande.reference })
  }
  return { ok: true }
}

/** Date minimale proposée dans le formulaire (demain). */
export async function demainParis(): Promise<string> { return decalerJour(aujourdhuiParis(), 1) }

/* ───── Après le voyage : l'avis du client (lot 1) ───── */

/**
 * Le client dit si le voyage a eu lieu, si le car et le prix étaient ceux promis, et note.
 * Une seule fois par voyage, et seulement après la date de retour (MENTION_AVIS). Sa réponse
 * « réalisé / non réalisé » compte aussi pour la commission (client_dit), sans jamais écraser
 * une réponse déjà donnée par un autre chemin.
 */
export async function donnerAvisAction(jetonDemande: string, saisie: SaisieAvis): Promise<{ ok: true } | { ok: false; erreurs: string[] }> {
  if (!/^[A-Za-z0-9_-]{20,60}$/.test(jetonDemande)) return { ok: false, erreurs: ['Lien invalide.'] }
  const db = admin()
  const { data: d } = await db.from('autocar_demandes').select('id, etat, jour_retour').eq('jeton_acces', jetonDemande).maybeSingle()
  if (!d || d.etat !== 'offre_acceptee') return { ok: false, erreurs: ['Lien invalide.'] }
  if (d.jour_retour >= aujourdhuiParis()) return { ok: false, erreurs: ['Vous pourrez donner votre avis à partir du lendemain du retour.'] }
  const a: SaisieAvis = { ...saisie, texte: (saisie.texte ?? '').trim() }
  if (!a.realise) { a.note = null; a.carConforme = null; a.prixConforme = null; a.noteConducteur = null }
  const e = erreursAvis(a)
  if (e.length) return { ok: false, erreurs: e }
  const { data: o } = await db.from('autocar_offres').select('id').eq('demande_id', d.id).eq('etat', 'acceptee').single()
  if (!o) return { ok: false, erreurs: ['Lien invalide.'] }
  const { error } = await db.from('autocar_avis').insert({
    offre_id: o.id, voyage_realise: a.realise, note: a.note, car_conforme: a.carConforme, prix_conforme: a.prixConforme,
    note_conducteur: a.noteConducteur, texte: a.texte || null,
  })
  if (error) return { ok: false, erreurs: [error.message.includes('duplicate') ? 'Votre avis a déjà été enregistré. Merci.' : 'Avis impossible à enregistrer. Réessayez.'] }
  await db.from('autocar_commissions').update({ client_dit: a.realise ? 'realise' : 'non_realise' }).eq('offre_id', o.id).is('client_dit', null)
  return { ok: true }
}

/**
 * Le client précise son besoin, APRÈS avoir envoyé sa demande, pendant qu'il attend les
 * offres. Tout est facultatif : chaque champ posé AVANT l'envoi fait perdre des demandes,
 * alors qu'ici le prospect est déjà engagé.
 *
 * Ce que ces réponses servent, côté exploitant : savoir qui rappeler en premier (celui qui
 * décide et dont l'échéance approche), quels groupes reviennent chaque année, et à qui
 * proposer une date voisine pour obtenir un car moins cher.
 */
export async function qualifierDemandeAction(jetonDemande: string, q: Qualification): Promise<{ ok: true } | { ok: false; erreurs: string[] }> {
  if (!/^[A-Za-z0-9_-]{20,60}$/.test(jetonDemande)) return { ok: false, erreurs: ['Lien invalide.'] }
  const db = admin()
  const { data: d } = await db.from('autocar_demandes').select('id').eq('jeton_acces', jetonDemande).maybeSingle()
  if (!d) return { ok: false, erreurs: ['Lien invalide.'] }

  const propre: Qualification = {
    recurrence: q.recurrence || null,
    decideur: q.decideur ?? null,
    decision_avant: (q.decision_avant ?? '').trim() || null,
    souplesse: q.souplesse || null,
    fonction: (q.fonction ?? '').trim() || null,
    canal: q.canal || null,
  }
  const e = erreursQualification(propre, aujourdhuiParis())
  if (e.length) return { ok: false, erreurs: e }
  if (qualificationVide(propre)) return { ok: false, erreurs: ['Répondez au moins à une question, ou laissez de côté.'] }

  const { error } = await db.from('autocar_demandes').update({ qualification: propre }).eq('id', d.id)
  if (error) {
    console.error('[AUTOCAR] qualification :', error.message)
    return { ok: false, erreurs: ['Enregistrement impossible. Réessayez dans quelques minutes.'] }
  }
  /* Pas de revalidatePath ici : l écran rafraîchit lui-même après la réponse. */
  return { ok: true }
}
