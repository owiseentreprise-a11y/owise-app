'use server'

import { revalidatePath } from 'next/cache'
import { requireAdminClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import type { StatutCourse } from '@/lib/types'
import { courseAAnnoncerAuChauffeur } from '@/lib/notifications-chauffeur'
import { envoyerNotificationChauffeur, envoyerRecuClient, envoyerAnnulation, envoyerNotificationST, envoyerLienPaiement, envoyerInfosCourseEmail, envoyerConfirmationClient, envoyerRefusDevis } from '@/lib/email'
import { getUserEmail } from '@/lib/supabase/admin'
import { envoyerNotifChauffeur } from '@/lib/fcm'
import { stripe } from '@/lib/stripe'
import { calculerPrixEtapes } from '@/lib/calcPrix'
import { detourKm } from '@/lib/geo'
import { dateCourse, heureCourse, instantDepuisSaisieParis } from '@/lib/heure'
import { vehiculePourBase } from '@/lib/vehicule'
import { chargerParametres } from '@/lib/tarification'
import {
  comparerCourse, concerneLeClient, concerneLeChauffeur, emailCorrige,
  phrasePourLeClient, phrasePourLeChauffeur,
  CHAMPS_MODIFIABLES, LIBELLE_DU_CHAMP,
  type Changement, type ChampsModifiables, type NomDeChamp,
} from '@/lib/modifications-course'
import { journaliserModification, marquerPrevenu } from '@/lib/journal-modifications'
import { trouverRetour } from '@/lib/aller-retour'

export async function assignerChauffeur(courseId: string, chauffeurId: string | null): Promise<void> {
  // Vérification admin via JWT (anon key)
  await requireAdminClient()
  // Toutes les écritures via service role (RLS ne bloque pas les admins sinon)
  const supabase = createAdminClient()

  // Si le chauffeur appartient à un ST, auto-lier le ST à la course
  let chauffeurSousTraitantId: string | null = null
  if (chauffeurId) {
    const { data: chauffeurRow } = await supabase
      .from('chauffeurs')
      .select('sous_traitant_id')
      .eq('id', chauffeurId)
      .single()
    chauffeurSousTraitantId = chauffeurRow?.sous_traitant_id ?? null
  }

  await supabase.from('courses').update({
    chauffeur_id: chauffeurId || null,
    ...(chauffeurId && chauffeurSousTraitantId
      ? { sous_traitant_id: chauffeurSousTraitantId }
      : chauffeurId && !chauffeurSousTraitantId
        ? { sous_traitant_id: null, prix_sous_traitant: null }
        : {}),
    ...(chauffeurId === null ? { sous_traitant_id: null } : {}),
  }).eq('id', courseId)

  if (chauffeurId) {
    const [courseRes, chauffeurProfileRes, chauffeurEmail, fcmRes] = await Promise.all([
      supabase.from('courses')
        .select('statut, adresse_depart, adresse_arrivee, etapes, date_prevue, nb_passagers, notes, passager_prenom, passager_nom, passager_tel, clients(type_compte, entreprise_nom, profiles(prenom, nom, telephone))')
        .eq('id', courseId).single(),
      supabase.from('profiles').select('prenom').eq('id', chauffeurId).single(),
      getUserEmail(chauffeurId),
      supabase.from('chauffeurs').select('fcm_token').eq('id', chauffeurId).single(),
    ])
    const course = courseRes.data
    const chauffeurProfile = chauffeurProfileRes.data
    const fcmToken: string | null = (fcmRes.data as any)?.fcm_token ?? null

    // Une course passée ou close s'affecte sans rien annoncer — voir notifications-chauffeur.ts.
    if (course && chauffeurEmail && courseAAnnoncerAuChauffeur(course)) {
      const client = (course as any).clients
      const clientNomCompte = client?.type_compte === 'entreprise'
        ? (client.entreprise_nom ?? '')
        : client?.profiles ? `${client.profiles.prenom} ${client.profiles.nom}`.trim() : ''
      const clientNomLibre = `${(course as any).passager_prenom ?? ''} ${(course as any).passager_nom ?? ''}`.trim()
      const clientNom = clientNomCompte || clientNomLibre || 'Passager'
      const clientTelEmail = client?.profiles?.telephone ?? (course as any).passager_tel ?? null
      const refCourse = courseId.slice(-6).toUpperCase()
      // Notification poussee au chauffeur : heure de Paris, toujours.
      const dateStr = `${dateCourse(course.date_prevue, { weekday: 'short', day: 'numeric', month: 'short' })} ${heureCourse(course.date_prevue)}`

      // Email + push notification en parallèle
      const notifications: Promise<any>[] = [
        envoyerNotificationChauffeur({
          chauffeurEmail,
          chauffeurPrenom: chauffeurProfile?.prenom ?? '',
          adresseDepart: course.adresse_depart,
          adresseArrivee: course.adresse_arrivee,
          datePrevue: course.date_prevue,
          clientNom,
          clientTel: clientTelEmail,
          nbPassagers: course.nb_passagers,
          notes: course.notes,
          refCourse,
          etapes: course.etapes,
        }),
        fcmToken ? envoyerNotifChauffeur({
          fcmToken,
          title: `🚗 Nouvelle course #${refCourse}`,
          body:  `${course.adresse_depart.split(',')[0]} → ${course.adresse_arrivee.split(',')[0]} · ${dateStr}`,
          data:  { courseId, type: 'assignation' },
        }) : Promise.resolve(),
      ]

      // Si le chauffeur appartient à un ST → notifier aussi la société
      if (chauffeurSousTraitantId) {
        const { data: stData } = await supabase
          .from('sous_traitants')
          .select('nom, email, contact_nom')
          .eq('id', chauffeurSousTraitantId)
          .single()
        if (stData?.email) {
          notifications.push(
            envoyerNotificationST({
              stEmail: stData.email,
              stNom: stData.nom,
              contactNom: stData.contact_nom ?? null,
              chauffeurPrenom: chauffeurProfile?.prenom ?? null,
              adresseDepart: course.adresse_depart,
              adresseArrivee: course.adresse_arrivee,
              datePrevue: course.date_prevue,
              refCourse,
            })
          )
        }
      }

      await Promise.all(notifications)
    }
  }

  revalidatePath(`/admin/courses/${courseId}`)
  revalidatePath('/admin/courses')
  revalidatePath('/admin/planning')
  revalidatePath('/admin')
}

export async function changerStatut(courseId: string, statut: StatutCourse, chauffeurId: string | null): Promise<void> {
  await requireAdminClient()
  const supabase = createAdminClient()
  const updates: Record<string, unknown> = { statut }
  if (statut === 'en_route') updates.date_debut = new Date().toISOString()
  if (statut === 'terminee') updates.date_fin = new Date().toISOString()
  await supabase.from('courses').update(updates).eq('id', courseId)

  if (chauffeurId && (statut === 'annulee' || statut === 'en_attente')) {
    await supabase.from('chauffeurs').update({ statut: 'disponible' }).eq('id', chauffeurId)
  }
  if (chauffeurId && statut === 'terminee') {
    await supabase.from('chauffeurs').update({ statut: 'disponible' }).eq('id', chauffeurId)
  }

  // Auto-facturation immédiate si le sous-traitant est en mode "immediat"
  if (statut === 'terminee') {
    const { data: courseForST } = await supabase
      .from('courses')
      .select('id, prix_sous_traitant, sous_traitant_id, adresse_depart, adresse_arrivee, date_prevue')
      .eq('id', courseId).single()

    if (courseForST?.sous_traitant_id && courseForST?.prix_sous_traitant) {
      const { data: st } = await supabase
        .from('sous_traitants')
        .select('mode_paiement')
        .eq('id', courseForST.sous_traitant_id)
        .single()

      if (st?.mode_paiement === 'immediat') {
        const depart = courseForST.adresse_depart.split(',')[0]
        const arrivee = courseForST.adresse_arrivee.split(',')[0]
        const dateLabel = dateCourse(courseForST.date_prevue, { day: '2-digit', month: '2-digit', year: 'numeric' })
        const { data: factureImm } = await supabase.from('factures_sous_traitants').insert({
          sous_traitant_id: courseForST.sous_traitant_id,
          periode: `course-${courseId.slice(-8).toUpperCase()}`,
          montant_ht: courseForST.prix_sous_traitant,
          statut: 'en_attente',
          notes: `${dateLabel} · ${depart} → ${arrivee}`,
        }).select('id').single()
        // Lier la course à cette facture pour éviter double-comptage
        if (factureImm?.id) {
          await supabase.from('courses').update({ facture_st_id: factureImm.id }).eq('id', courseId)
        }
        revalidatePath(`/admin/sous-traitants/${courseForST.sous_traitant_id}`)
      }
    }
  }

  if (statut === 'terminee' || statut === 'annulee') {
    const { data: course } = await supabase
      .from('courses')
      .select('adresse_depart, adresse_arrivee, date_prevue, prix_final, client_id, clients(type_compte, entreprise_nom, profiles(prenom, nom)), chauffeurs(profiles(prenom, nom))')
      .eq('id', courseId).single()

    if (course) {
      const client = (course as any).clients
      const chauffeurProfile = (course as any).chauffeurs?.profiles
      const refCourse = courseId.slice(-6).toUpperCase()
      const clientPrenom = client?.profiles?.prenom ?? (client?.entreprise_nom ?? '')

      if (course.client_id) {
        const clientEmail = await getUserEmail(course.client_id)
        if (clientEmail) {
          if (statut === 'terminee' && course.prix_final) {
            await envoyerRecuClient({
              clientEmail, clientPrenom,
              adresseDepart: course.adresse_depart,
              adresseArrivee: course.adresse_arrivee,
              datePrevue: course.date_prevue,
              prixFinal: course.prix_final,
              chauffeurNom: chauffeurProfile ? `${chauffeurProfile.prenom} ${chauffeurProfile.nom}` : undefined,
              refCourse,
            })
          } else if (statut === 'annulee') {
            await envoyerAnnulation({
              destinataireEmail: clientEmail, destinatairePrenom: clientPrenom,
              role: 'client',
              adresseDepart: course.adresse_depart, adresseArrivee: course.adresse_arrivee,
              datePrevue: course.date_prevue, refCourse,
            })
          }
        }
      }

      if (statut === 'annulee' && chauffeurId) {
        const chauffeurEmail = await getUserEmail(chauffeurId)
        if (chauffeurEmail) {
          await envoyerAnnulation({
            destinataireEmail: chauffeurEmail,
            destinatairePrenom: chauffeurProfile?.prenom ?? '',
            role: 'chauffeur',
            adresseDepart: course.adresse_depart, adresseArrivee: course.adresse_arrivee,
            datePrevue: course.date_prevue, refCourse,
          })
        }
      }
    }
  }

  revalidatePath(`/admin/courses/${courseId}`)
  revalidatePath('/admin/courses')
  revalidatePath('/admin')
}

export async function setPrixChauffeur(courseId: string, prix: number | null): Promise<void> {
  await requireAdminClient()
  const supabase = createAdminClient()
  await supabase.from('courses').update({ prix_chauffeur: prix }).eq('id', courseId)
  revalidatePath(`/admin/courses/${courseId}`)
}

export async function togglePaiementABord(courseId: string, value: boolean): Promise<void> {
  await requireAdminClient()
  const supabase = createAdminClient()
  await supabase.from('courses').update({ paiement_a_bord: value }).eq('id', courseId)
  revalidatePath(`/admin/courses/${courseId}`)
}

export async function setPrixFinal(courseId: string, prix: number | null): Promise<void> {
  await requireAdminClient()
  const supabase = createAdminClient()
  await supabase.from('courses').update({ prix_final: prix }).eq('id', courseId)
  revalidatePath(`/admin/courses/${courseId}`)
  revalidatePath('/admin')
}

export async function modifierNotes(courseId: string, notes: string): Promise<void> {
  await requireAdminClient()
  const supabase = createAdminClient()
  await supabase.from('courses').update({ notes: notes || null }).eq('id', courseId)
  revalidatePath(`/admin/courses/${courseId}`)
}

/** Les champs lus avant ET après une modification, pour pouvoir les comparer. */
const CHAMPS_COMPARES =
  'date_prevue, type_vehicule, nb_passagers, adresse_depart, adresse_arrivee, etapes,' +
  ' num_vol_train, terminal, heure_arrivee_vol, passager_prenom, passager_nom,' +
  ' passager_tel, passager_email'

/**
 * Une adresse e-mail est-elle plausible ?
 *
 * Volontairement sommaire : il s'agit d'arrêter une saisie manifestement
 * cassée (« manubood1 », « @hotmail.fr », un espace au milieu), pas de
 * certifier qu'une boîte existe. Aucune expression régulière ne sait faire ça
 * — seule une tentative d'envoi le dit, et c'est pour cette raison que le
 * verdict d'envoi est enregistré dans le journal des modifications.
 */
function emailPlausible(valeur: string): boolean {
  const v = valeur.trim()
  if (/\s/.test(v)) return false
  const parties = v.split('@')
  if (parties.length !== 2) return false
  const [local, domaine] = parties
  if (!local || !domaine) return false
  if (!domaine.includes('.')) return false
  if (domaine.startsWith('.') || domaine.endsWith('.') || domaine.includes('..')) return false
  return true
}

/** Ce que l'écran reçoit après une sauvegarde : quoi a changé, et qui prévenir. */
export type ResultatModification = {
  error?: string
  /** La liste rédigée de ce qui a changé. Vide si rien n'a bougé. */
  changements?: Changement[]
  /** La ligne du journal, à repasser à `prevenirApresModificationAction`. */
  modificationId?: string | null
  /** Le client peut-il être prévenu, et à quelle adresse. */
  client?: {
    possible: boolean
    email: string | null
    concerne: boolean
    /**
     * La date du trajet retour qui sera joint au même message, s'il en existe
     * un. Annoncé AVANT l'envoi, et pas seulement après : l'exploitant doit
     * pouvoir vérifier que le retour trouvé est bien celui de ce voyage-là.
     */
    retourLe?: string | null
  }
  /** Le chauffeur affecté peut-il être prévenu, et qui est-ce. */
  chauffeur?: { possible: boolean; nom: string | null; email: string | null; concerne: boolean }
}

/**
 * Modifie une course déjà créée.
 *
 * Couvrait à l'origine la date, le véhicule, le nombre de passagers et les deux
 * adresses. Les trois blocs ajoutés le 2026-09-21 — étapes, informations de vol
 * et identité du passager — ne se modifiaient nulle part une fois la course
 * enregistrée, alors que ce sont les demandes les plus fréquentes quand un
 * client rappelle, et que le chauffeur s'en sert sur le terrain : il appelle le
 * passager, suit le vol et passe par l'étape.
 *
 * Sur 18 courses réelles au 2026-09-21 : 9 portaient un passager nommé,
 * 7 un numéro de vol, 4 une étape.
 *
 * L'ADRESSE E-MAIL DU CLIENT, AJOUTÉE LE 2026-12-07
 *
 * Elle manquait, et c'est le défaut le plus coûteux qu'ait connu cet écran.
 * Un client a écrit qu'il n'avait jamais reçu sa confirmation : son adresse
 * portait une faute de frappe (`manuboob1` au lieu de `manubood1`). L'écran
 * AFFICHAIT cette adresse sans permettre de la corriger — il a fallu une
 * requête à la main dans la base de production pour la réparer. Tous les
 * envois précédents étaient partis dans le vide, et le système les avait
 * comptés comme réussis.
 *
 * Elle n'est modifiable que pour un passager saisi librement. Quand la course
 * porte un `client_id`, l'adresse vit dans le compte et se change depuis la
 * fiche du client : la modifier ici créerait deux vérités pour une seule
 * personne.
 *
 * CE QUE CETTE FONCTION REND, ET POURQUOI
 *
 * Elle ne se contente plus d'écrire. Elle lit l'état AVANT, compare, consigne,
 * et rend la liste de ce qui a changé avec les destinataires à prévenir. Sans
 * cela, une modification était silencieuse : le client gardait une
 * confirmation devenue fausse et le chauffeur une date périmée dans son
 * planning. L'envoi lui-même reste une décision de l'exploitant — voir
 * `prevenirApresModificationAction`.
 *
 * Une chaîne vide est enregistrée comme `null`, jamais comme `''` : le reste de
 * l'application teste l'absence d'information avec `?? `, et une chaîne vide
 * ferait afficher un bloc « vol » ou « passager » creux au chauffeur.
 */
export async function modifierCourseDetails(
  courseId: string,
  data: {
    date_prevue: string
    type_vehicule: string
    nb_passagers: number
    adresse_depart: string
    adresse_arrivee: string
    etapes?: string[]
    num_vol_train?: string
    terminal?: string
    heure_arrivee_vol?: string
    passager_prenom?: string
    passager_nom?: string
    passager_tel?: string
    passager_email?: string
  }
): Promise<ResultatModification> {
  const authClient = await requireAdminClient()
  const { data: { user } } = await authClient.auth.getUser()
  const supabase = createAdminClient()

  if (!data.adresse_depart || !data.adresse_arrivee || !data.date_prevue) {
    return { error: 'Champs obligatoires manquants' }
  }

  /* L'ÉTAT AVANT, lu avant toute écriture. C'est la seule occasion : après
     l'UPDATE il a disparu, et plus rien ne peut dire ce qui a changé. */
  const { data: avant } = await supabase
    .from('courses')
    .select(`${CHAMPS_COMPARES}, client_id, chauffeur_id`)
    .eq('id', courseId)
    .single()
  if (!avant) return { error: 'Course introuvable.' }

  const vide = (s?: string) => (s ?? '').trim() || null
  const etapes = (data.etapes ?? []).map(e => e.trim()).filter(Boolean)

  /* L'adresse e-mail n'appartient à cet écran que pour un passager libre. */
  const emailModifiable = !(avant as any).client_id
  const emailSaisi = (data.passager_email ?? '').trim()
  if (emailModifiable && emailSaisi && !emailPlausible(emailSaisi)) {
    return { error: `« ${emailSaisi} » n’est pas une adresse e-mail valable. Vérifiez l’arobase et le domaine.` }
  }

  const aEcrire: Record<string, unknown> = {
    // La saisie de l'admin est une heure de Paris : elle doit devenir un instant
    // reel avant d'entrer en base. Ecrite telle quelle, elle etait relue comme
    // une heure universelle et la course avancait de deux heures a chaque
    // modification (retour de Mme Bouchard, 2026-09-23).
    date_prevue:       instantDepuisSaisieParis(data.date_prevue).toISOString(),
    type_vehicule:     vehiculePourBase(data.type_vehicule),
    nb_passagers:      data.nb_passagers,
    adresse_depart:    data.adresse_depart,
    adresse_arrivee:   data.adresse_arrivee,
    etapes:            etapes.length ? etapes : null,
    num_vol_train:     vide(data.num_vol_train),
    terminal:          vide(data.terminal),
    heure_arrivee_vol: vide(data.heure_arrivee_vol),
    passager_prenom:   vide(data.passager_prenom),
    passager_nom:      vide(data.passager_nom),
    passager_tel:      vide(data.passager_tel),
  }
  if (emailModifiable) aEcrire.passager_email = vide(data.passager_email)

  const { error } = await supabase.from('courses').update(aEcrire).eq('id', courseId)
  if (error) return { error: error.message }

  revalidatePath(`/admin/courses/${courseId}`)
  revalidatePath('/admin/courses')
  revalidatePath('/admin/planning')

  /* Comparé sur les valeurs RÉELLEMENT écrites, pas sur la saisie brute :
     `date_prevue` a été convertie, `type_vehicule` normalisé et les vides
     ramenés à `null`. Comparer la saisie annoncerait des changements
     imaginaires à chaque ouverture du formulaire. */
  const changements = comparerCourse(
    avant as Partial<ChampsModifiables>,
    { ...(avant as Partial<ChampsModifiables>), ...aEcrire } as Partial<ChampsModifiables>,
  )

  const modificationId = await journaliserModification(
    supabase, courseId, changements, user?.id ?? null,
  )

  /* À qui PEUT-ON écrire ? Question distincte de « qui est concerné » : un
     client sans adresse connue est concerné sans être joignable, et l'écran
     doit le dire au lieu de laisser croire qu'un avis est parti. */
  const emailClient = await emailDuPassager(supabase, {
    client_id: (avant as any).client_id,
    passager_email: emailModifiable ? vide(data.passager_email) : (avant as any).passager_email,
  })

  /* Le retour est cherché sur l'état d'APRÈS : si la modification vient de
     corriger une adresse, c'est la nouvelle qui doit faire miroir. Cherché sur
     l'ancienne, l'appariement se romprait au moment précis où il sert. */
  const retourTrouve = await trouverRetour(supabase, {
    id: courseId,
    date_prevue:     aEcrire.date_prevue as string,
    adresse_depart:  aEcrire.adresse_depart as string,
    adresse_arrivee: aEcrire.adresse_arrivee as string,
    passager_email:  emailModifiable ? (aEcrire.passager_email as string | null) : (avant as any).passager_email,
    client_id:       (avant as any).client_id,
  })

  let chauffeurNom: string | null = null
  let chauffeurEmail: string | null = null
  const chauffeurId: string | null = (avant as any).chauffeur_id ?? null
  if (chauffeurId) {
    const [profilRes, email] = await Promise.all([
      supabase.from('profiles').select('prenom, nom').eq('id', chauffeurId).single(),
      getUserEmail(chauffeurId),
    ])
    chauffeurNom = profilRes.data
      ? `${profilRes.data.prenom ?? ''} ${profilRes.data.nom ?? ''}`.trim() || null
      : null
    chauffeurEmail = email
  }

  return {
    changements,
    modificationId,
    client: {
      possible: !!emailClient,
      email: emailClient,
      /* Une adresse e-mail corrigée justifie un envoi à elle seule : jusque-là
         le client n'avait RIEN reçu. */
      concerne: concerneLeClient(changements) || emailCorrige(changements),
      retourLe: retourTrouve?.datePrevue ?? null,
    },
    chauffeur: {
      possible: !!chauffeurEmail,
      nom: chauffeurNom,
      email: chauffeurEmail,
      concerne: !!chauffeurId && concerneLeChauffeur(changements),
    },
  }
}

/**
 * Prévient le client et/ou le chauffeur qu'une course vient d'être modifiée.
 *
 * POURQUOI C'EST UNE ACTION SÉPARÉE
 *
 * L'envoi n'est pas automatique, et ce n'est pas un oubli. Une modification
 * arrive souvent par petites touches — on corrige l'adresse, on relit, on
 * ajuste l'heure, on enregistre à nouveau. Un envoi à chaque sauvegarde
 * inonderait un vrai client de messages contradictoires. L'exploitant voit
 * donc ce qui a changé, et décide.
 *
 * Ce qu'il ne décide pas, en revanche, c'est la RÉDACTION : les deux messages
 * sortent des fonctions du projet (`envoyerConfirmationClient`,
 * `envoyerInfosCourseEmail`), jamais d'un texte écrit à la main. Règle du
 * projet, née d'un numéro de téléphone inventé parti à une cliente.
 *
 * LE VERDICT EST CELUI DE L'ENVOI, PAS CELUI DU CLIC
 *
 * Chaque envoi rend `true` ou `false` selon ce que Resend a réellement
 * accepté, et seul un `true` pose la date dans le journal. C'est le cœur du
 * dossier fondateur : des messages comptés comme partis alors qu'ils
 * s'adressaient à une boîte inexistante.
 */
export async function prevenirApresModificationAction(
  courseId: string,
  modificationId: string | null,
  champsChanges: NomDeChamp[],
  cibles: { client: boolean; chauffeur: boolean },
): Promise<{
  error?: string
  clientEnvoye?: boolean
  clientEmail?: string | null
  /** Le message au client portait-il aussi le trajet retour ? */
  retourInclus?: boolean
  chauffeurEnvoye?: boolean
  chauffeurEmail?: string | null
}> {
  await requireAdminClient()
  const supabase = createAdminClient()

  if (!cibles.client && !cibles.chauffeur) return {}

  const { data: course } = await supabase
    .from('courses')
    .select(`id, ref, ${CHAMPS_COMPARES}, client_id, chauffeur_id, notes, paiement_a_bord, prix_estime, prix_final`)
    .eq('id', courseId)
    .single()
  if (!course) return { error: 'Course introuvable.' }

  const c = course as any
  const ref: string = c.ref ?? courseId.slice(-6).toUpperCase()
  const etapesCourse: string[] | null = Array.isArray(c.etapes)
    ? (c.etapes as unknown[]).filter((e): e is string => typeof e === 'string' && !!e.trim())
    : null

  /* Les champs viennent de l'écran : on ne garde que des noms connus, et on
     s'en sert UNIQUEMENT pour rédiger l'encart. Aucun d'eux ne décide d'une
     écriture ni d'un destinataire. */
  const connus = champsChanges.filter((ch): ch is NomDeChamp => CHAMPS_MODIFIABLES.includes(ch))
  const pourPhrase: Changement[] = connus.map(champ => ({
    champ, libelle: LIBELLE_DU_CHAMP[champ], avant: '', apres: champ === 'passager_email' ? 'x' : '',
  }))

  const resultat: {
    clientEnvoye?: boolean; clientEmail?: string | null; retourInclus?: boolean
    chauffeurEnvoye?: boolean; chauffeurEmail?: string | null
  } = {}

  if (cibles.client) {
    const email = await emailDuPassager(supabase, c)
    resultat.clientEmail = email
    if (!email) {
      resultat.clientEnvoye = false
    } else {
      /* L'ALLER-RETOUR, ET POURQUOI IL EST INDISPENSABLE ICI.
         Un aller-retour est DEUX lignes de `courses` que rien ne relie. Sans
         cette recherche, le client modifié reçoit une confirmation qui ne
         parle que d'un seul trajet — et peut croire que l'autre a été annulé.
         C'est précisément le dossier du 2026-12-07, où les deux courses ont
         changé de date ensemble. Voir `src/lib/aller-retour.ts`. */
      const retour = await trouverRetour(supabase, c)
      resultat.retourInclus = !!retour
      const parti = await envoyerConfirmationClient({
        clientEmail: email,
        clientPrenom: c.passager_prenom ?? 'Madame, Monsieur',
        adresseDepart: c.adresse_depart,
        adresseArrivee: c.adresse_arrivee,
        datePrevue: c.date_prevue,
        typeVehicule: c.type_vehicule,
        nbPassagers: c.nb_passagers ?? 1,
        prixEstime: c.prix_final ?? c.prix_estime,
        refCourse: ref,
        etapes: etapesCourse,
        retour: retour ? { datePrevue: retour.datePrevue, adresseArrivee: retour.adresseArrivee } : null,
        note: phrasePourLeClient(pourPhrase),
      })
      resultat.clientEnvoye = parti
      if (parti) await marquerPrevenu(supabase, modificationId, 'client', email)
    }
  }

  if (cibles.chauffeur) {
    if (!c.chauffeur_id) {
      resultat.chauffeurEnvoye = false
      resultat.chauffeurEmail = null
    } else {
      const [profilRes, email] = await Promise.all([
        supabase.from('profiles').select('prenom, nom').eq('id', c.chauffeur_id).single(),
        /* L'adresse du chauffeur vit dans `auth.users`, PAS dans la colonne
           `chauffeurs.email` — celle-ci est vide pour les 7 chauffeurs
           enregistrés (mesuré le 2026-12-07). La lire conclurait à tort
           « ce chauffeur n'a pas d'adresse ». */
        getUserEmail(c.chauffeur_id),
      ])
      resultat.chauffeurEmail = email
      if (!email) {
        resultat.chauffeurEnvoye = false
      } else {
        const nom = profilRes.data
          ? `${profilRes.data.prenom ?? ''} ${profilRes.data.nom ?? ''}`.trim() || null
          : null
        const parti = await envoyerInfosCourseEmail({
          destinataireEmail: email,
          destinataireNom: nom,
          ref,
          adresseDepart: c.adresse_depart,
          adresseArrivee: c.adresse_arrivee,
          etapes: etapesCourse,
          datePrevue: c.date_prevue,
          nbPassagers: c.nb_passagers,
          typeVehicule: c.type_vehicule,
          numVolTrain: c.num_vol_train,
          terminal: c.terminal,
          heureArriveeVol: c.heure_arrivee_vol,
          passagerNom: `${c.passager_prenom ?? ''} ${c.passager_nom ?? ''}`.trim() || null,
          passagerTel: c.passager_tel,
          notes: c.notes,
          paiementABord: c.paiement_a_bord ?? false,
          prix: c.prix_final ?? c.prix_estime,
          note: phrasePourLeChauffeur(pourPhrase),
        })
        resultat.chauffeurEnvoye = parti
        if (parti) await marquerPrevenu(supabase, modificationId, 'chauffeur', email)
      }
    }
  }

  revalidatePath(`/admin/courses/${courseId}`)
  return resultat
}

/**
 * Ce que coûteraient les arrêts saisis, pour l'afficher pendant l'appel.
 *
 * Purement indicatif : la course garde le prix que l'exploitant décide. Le
 * calcul passe par la même règle que le site public (kilomètres du détour +
 * frais par étape), pour qu'un client au téléphone s'entende annoncer le même
 * montant qu'en ligne.
 */
export async function estimerSurcoutEtapesAction(
  courseId: string, etapes: string[],
): Promise<{ surcout: number; detourKm: number } | { error: string }> {
  await requireAdminClient()
  const supabase = createAdminClient()

  const retenues = etapes.map(e => e.trim()).filter(Boolean).slice(0, 2)
  if (retenues.length === 0) return { surcout: 0, detourKm: 0 }

  const [{ data: course }, { data: tarifs }, { data: params }] = await Promise.all([
    supabase.from('courses').select('adresse_depart,adresse_arrivee,type_vehicule,date_prevue').eq('id', courseId).single(),
    supabase.from('tarifs').select('*')   /* '*' et pas une liste : voir la note dans tarification.ts */,
    chargerParametres(supabase).then(d => ({ data: d })),
  ])
  if (!course) return { error: 'Course introuvable' }

  const mesure = await detourKm(course.adresse_depart, retenues, course.adresse_arrivee)
  if (!mesure) return { error: 'Distances indisponibles' }

  const surcout = calculerPrixEtapes(
    0, mesure.directe, mesure.troncons,
    course.type_vehicule, course.date_prevue, tarifs ?? [], params,
  )
  const somme = mesure.troncons.reduce((t, d) => t + d, 0)
  return { surcout, detourKm: Math.ceil(Math.max(0, somme - mesure.directe)) }
}

export async function supprimerCourse(courseId: string): Promise<{ error?: string }> {
  await requireAdminClient()
  const supabase = createAdminClient()
  // Récupérer le chauffeur avant suppression pour remettre son statut
  const { data: courseData } = await supabase
    .from('courses')
    .select('chauffeur_id, statut')
    .eq('id', courseId)
    .single()

  // Remettre le chauffeur disponible s'il était en course
  if (courseData?.chauffeur_id && ['acceptee', 'en_route', 'prise_en_charge'].includes(courseData.statut)) {
    await supabase.from('chauffeurs').update({ statut: 'disponible' }).eq('id', courseData.chauffeur_id)
  }

  // Détacher la course de toute facture avant suppression
  await supabase.from('courses').update({ facture_id: null, facture_st_id: null }).eq('id', courseId)
  const { error } = await supabase.from('courses').delete().eq('id', courseId)
  if (error) return { error: error.message }
  revalidatePath('/admin/courses')
  revalidatePath('/admin')
  return {}
}

export async function assignerSousTraitant(
  courseId: string,
  sousTraitantId: string | null,
  prixSousTraitant: number | null,
): Promise<void> {
  await requireAdminClient()
  const supabase = createAdminClient()

  // Si on assigne un ST, on retire le chauffeur — remettre son statut disponible
  if (sousTraitantId) {
    const { data: courseData } = await supabase
      .from('courses')
      .select('chauffeur_id, statut')
      .eq('id', courseId)
      .single()
    if (courseData?.chauffeur_id && ['acceptee', 'en_route', 'prise_en_charge'].includes(courseData.statut)) {
      await supabase.from('chauffeurs').update({ statut: 'disponible' }).eq('id', courseData.chauffeur_id)
    }
  }

  await supabase.from('courses').update({
    sous_traitant_id: sousTraitantId || null,
    prix_sous_traitant: sousTraitantId ? prixSousTraitant : null,
    chauffeur_id: sousTraitantId ? null : undefined,
  }).eq('id', courseId)

  // Notifier le ST par email lors d'une nouvelle assignation directe
  if (sousTraitantId) {
    const [courseRes, stRes] = await Promise.all([
      supabase.from('courses')
        .select('adresse_depart, adresse_arrivee, date_prevue')
        .eq('id', courseId).single(),
      supabase.from('sous_traitants')
        .select('nom, email, contact_nom')
        .eq('id', sousTraitantId).single(),
    ])
    if (courseRes.data && stRes.data?.email) {
      await envoyerNotificationST({
        stEmail: stRes.data.email,
        stNom: stRes.data.nom,
        contactNom: stRes.data.contact_nom ?? null,
        chauffeurPrenom: null,
        adresseDepart: courseRes.data.adresse_depart,
        adresseArrivee: courseRes.data.adresse_arrivee,
        datePrevue: courseRes.data.date_prevue,
        refCourse: courseId.slice(-6).toUpperCase(),
      })
    }
  }

  revalidatePath(`/admin/courses/${courseId}`)
  revalidatePath('/admin/courses')
}

export async function rembourserCourseAction(courseId: string): Promise<{ error?: string; montant?: number }> {
  await requireAdminClient()
  const supabase = createAdminClient()

  const { data: course } = await supabase
    .from('courses')
    .select('stripe_payment_intent_id, prix_final, prix_estime, paiement_statut')
    .eq('id', courseId)
    .single()

  if (!course?.stripe_payment_intent_id) {
    return { error: 'Aucun paiement Stripe associé à cette course (paiement manuel ou trop ancien).' }
  }
  if (course.paiement_statut === 'remboursee') {
    return { error: 'Cette course a déjà été remboursée.' }
  }

  try {
    const refund = await stripe.refunds.create({ payment_intent: course.stripe_payment_intent_id })
    await supabase.from('courses').update({ paiement_statut: 'remboursee' }).eq('id', courseId)
    revalidatePath(`/admin/courses/${courseId}`)
    return { montant: refund.amount / 100 }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur inconnue'
    return { error: `Erreur Stripe : ${message}` }
  }
}

// Génère (ou renvoie, si déjà fait) un lien de paiement Stripe pour une course
// prise par téléphone/WhatsApp — même mécanisme que les liens de facture déjà
// en place (admin/facturation/nouvelle/actions.ts), appliqué à une course.
export async function genererLienPaiementAction(courseId: string): Promise<{ error?: string; url?: string }> {
  await requireAdminClient()
  const supabase = createAdminClient()

  const { data: course } = await supabase
    .from('courses')
    .select('adresse_depart, adresse_arrivee, prix_estime, prix_final, stripe_payment_link')
    .eq('id', courseId)
    .single()

  if (!course) return { error: 'Course introuvable' }
  if (course.stripe_payment_link) return { url: course.stripe_payment_link }

  const montant = course.prix_final ?? course.prix_estime
  if (!montant || montant <= 0) return { error: 'Aucun prix défini pour cette course — renseignez un tarif avant de générer le lien.' }

  const refCourse = courseId.slice(-6).toUpperCase()

  try {
    const price = await stripe.prices.create({
      currency: 'eur',
      unit_amount: Math.round(montant * 100),
      product_data: {
        name: `Course OWISE #${refCourse} — ${course.adresse_depart.split(',')[0]} → ${course.adresse_arrivee.split(',')[0]}`,
      },
    })
    const link = await stripe.paymentLinks.create({
      line_items: [{ price: price.id, quantity: 1 }],
      metadata: { course_id: courseId },
      after_completion: {
        type: 'redirect',
        redirect: { url: `${process.env.NEXT_PUBLIC_SITE_URL ?? 'https://owise.fr'}/paiement/merci` },
      },
    })
    await supabase.from('courses').update({ stripe_payment_link: link.url }).eq('id', courseId)
    revalidatePath(`/admin/courses/${courseId}`)
    return { url: link.url }
  } catch (err) {
    const stripeErr = err as { type?: string; code?: string; statusCode?: number; message?: string; raw?: unknown }
    console.error('[genererLienPaiementAction] Stripe error:', {
      type: stripeErr?.type,
      code: stripeErr?.code,
      statusCode: stripeErr?.statusCode,
      message: stripeErr?.message,
      raw: stripeErr?.raw,
    })
    const message = err instanceof Error ? err.message : 'Erreur inconnue'
    const detail = stripeErr?.type ? ` [${stripeErr.type}${stripeErr.code ? '/' + stripeErr.code : ''}]` : ''
    return { error: `Erreur Stripe : ${message}${detail}` }
  }
}

// Envoie par email le lien de paiement déjà généré — résout l'email via le
// compte client s'il existe, sinon via passager_email (saisie libre).
export async function envoyerLienPaiementEmailAction(courseId: string): Promise<{ error?: string }> {
  await requireAdminClient()
  const supabase = createAdminClient()

  const { data: course } = await supabase
    .from('courses')
    .select('stripe_payment_link, adresse_depart, adresse_arrivee, date_prevue, prix_estime, prix_final, client_id, passager_prenom, passager_nom, passager_email')
    .eq('id', courseId)
    .single()

  if (!course) return { error: 'Course introuvable' }
  if (!course.stripe_payment_link) return { error: 'Générez d\'abord le lien de paiement.' }

  let email: string | null = null
  let prenom = ''
  if (course.client_id) {
    const [emailResult, profileRes] = await Promise.all([
      getUserEmail(course.client_id),
      supabase.from('profiles').select('prenom').eq('id', course.client_id).single(),
    ])
    email = emailResult
    prenom = profileRes.data?.prenom ?? ''
  } else if (course.passager_email) {
    email = course.passager_email
    prenom = course.passager_prenom ?? ''
  }

  if (!email) return { error: 'Aucun email connu pour cette course.' }

  const montant = course.prix_final ?? course.prix_estime
  if (!montant) return { error: 'Aucun prix défini pour cette course.' }

  await envoyerLienPaiement({
    clientEmail: email, clientPrenom: prenom,
    adresseDepart: course.adresse_depart, adresseArrivee: course.adresse_arrivee,
    datePrevue: course.date_prevue, prix: montant,
    lienPaiement: course.stripe_payment_link,
    refCourse: courseId.slice(-6).toUpperCase(),
  })

  return {}
}

// Envoie par email les informations d'une course à un contact externe
// (sous-traitant existant ou chauffeur ponctuel jamais enregistré) — pour
// le cas où aucun chauffeur interne n'est disponible. Le prix n'est inclus
// que si paiement_a_bord est activé sur la course (sinon le chauffeur
// externe n'a pas à le connaître).
export async function envoyerInfosCourseEmailAction(
  courseId: string,
  destinataireEmail: string,
  destinataireNom: string | null,
): Promise<{ error?: string }> {
  await requireAdminClient()
  const supabase = createAdminClient()

  if (!destinataireEmail) return { error: 'Email manquant' }

  const { data: course } = await supabase
    .from('courses')
    .select('adresse_depart, adresse_arrivee, etapes, date_prevue, nb_passagers, type_vehicule, num_vol_train, terminal, heure_arrivee_vol, notes, paiement_a_bord, prix_estime, prix_final, client_id, passager_prenom, passager_nom, passager_tel')
    .eq('id', courseId)
    .single()

  if (!course) return { error: 'Course introuvable' }

  let passagerNom: string | null = null
  let passagerTel: string | null = course.passager_tel ?? null
  if (course.client_id) {
    const profileRes = await supabase.from('profiles').select('prenom, nom, telephone').eq('id', course.client_id).single()
    passagerNom = profileRes.data ? `${profileRes.data.prenom} ${profileRes.data.nom}`.trim() : null
    passagerTel = profileRes.data?.telephone ?? passagerTel
  } else {
    passagerNom = `${course.passager_prenom ?? ''} ${course.passager_nom ?? ''}`.trim() || null
  }

  await envoyerInfosCourseEmail({
    destinataireEmail, destinataireNom,
    ref: courseId.slice(-6).toUpperCase(),
    adresseDepart: course.adresse_depart,
    adresseArrivee: course.adresse_arrivee,
    etapes: Array.isArray(course.etapes) ? course.etapes as string[] : null,
    datePrevue: course.date_prevue,
    nbPassagers: course.nb_passagers,
    typeVehicule: course.type_vehicule,
    numVolTrain: course.num_vol_train,
    terminal: course.terminal,
    heureArriveeVol: course.heure_arrivee_vol,
    passagerNom,
    passagerTel,
    notes: course.notes,
    paiementABord: course.paiement_a_bord ?? false,
    prix: course.prix_final ?? course.prix_estime,
  })

  return {}
}

/* ════════════════════════════════════════════════════════════════════════
   GRAND VAN : VALIDER OU REFUSER UNE RÉSERVATION BLOQUÉE
   ════════════════════════════════════════════════════════════════════════
   Une réservation 8 places arrive avec la carte du client BLOQUÉE et non
   débitée (`paiement_statut: 'autorise'`). L'exploitant vérifie auprès de
   son partenaire qu'un véhicule est disponible à la date demandée — ce que
   rien ne sait faire automatiquement, puisque cela dépend des enchaînements
   de la journée — puis il tranche :

     · VALIDER → la somme est encaissée, le client reçoit sa confirmation ;
     · REFUSER → la retenue est levée, le client reçoit un message disant
       qu'il n'a pas été débité.

   LE DÉLAI N'EST PAS INFINI. Mesuré chez Stripe le 2026-11-07 : 7,0 jours.
   Passé ce terme, Stripe libère la somme tout seul, la réservation est
   perdue et personne n'en est averti. D'où la date limite affichée dans la
   fiche de la course.
   ════════════════════════════════════════════════════════════════════════ */

/**
 * L'adresse du client d'une course, qu'il ait un compte ou non.
 *
 * Deux cas, et ils existent tous les deux en base : une reservation en ligne
 * porte un `client_id` (l'adresse vit dans le compte), une course saisie a la
 * main porte `passager_email`. Chercher dans un seul des deux laisserait la
 * moitie des clients sans message.
 */
async function emailDuPassager(
  supabase: ReturnType<typeof createAdminClient>,
  course: { client_id?: string | null; passager_email?: string | null },
): Promise<string | null> {
  if (course.client_id) {
    const email = await getUserEmail(course.client_id)
    if (email) return email
  }
  return course.passager_email ?? null
}

async function lireCourseAValider(courseId: string) {
  const supabase = createAdminClient()
  const { data } = await supabase
    .from('courses')
    /* `etapes` fait partie de la liste : sans elle, la confirmation envoyée
       après validation ne mentionnait pas l'arrêt intermédiaire, que le
       client avait pourtant payé (15 € + les km du détour). Le défaut n'était
       visible nulle part — l'e-mail partait, il était juste incomplet. */
    .select('id, ref, stripe_payment_intent_id, paiement_statut, prix_estime, prix_final, adresse_depart, adresse_arrivee, etapes, date_prevue, type_vehicule, nb_passagers, passager_prenom, passager_nom, passager_email, client_id')
    .eq('id', courseId)
    .single()
  return { supabase, course: data }
}

export async function validerReservationAction(
  courseId: string,
): Promise<{ error?: string; montant?: number; courrielEnvoye?: boolean }> {
  await requireAdminClient()
  const { supabase, course } = await lireCourseAValider(courseId)

  if (!course) return { error: 'Course introuvable.' }
  if (course.paiement_statut !== 'autorise') {
    return { error: `Cette course n'attend pas de validation (paiement : ${course.paiement_statut ?? 'inconnu'}).` }
  }
  if (!course.stripe_payment_intent_id) {
    /* UNE COURSE NEE D’UN DEVIS n’a pas son propre paiement : la retenue
       couvre tout le devis, et s’encaisse depuis le devis. Sans ce
       message, l’exploitant lisait « Aucun paiement Stripe associé » sur
       une course dont la carte EST bien retenue, et ne savait pas où
       aller. */
    if (course.ref?.startsWith('DEV-')) {
      return { error: `Cette course vient du devis ${course.ref.replace(/-\d+$/, '')} : la retenue couvre tout le devis et s’encaisse depuis sa fiche, en une seule fois.` }
    }
    return { error: 'Aucun paiement Stripe associé : impossible d’encaisser.' }
  }

  let montant: number
  try {
    /* `capture()` encaisse la somme autorisée. Si la retenue a déjà expiré,
       Stripe refuse ici — et c'est tant mieux : mieux vaut un refus clair
       qu'une course qu'on croit payée. */
    const pi = await stripe.paymentIntents.capture(course.stripe_payment_intent_id)
    montant = (pi.amount_received ?? 0) / 100
  } catch (err) {
    const m = err instanceof Error ? err.message : 'Erreur inconnue'
    return { error: `Encaissement impossible : ${m}. La retenue a peut-être expiré (7 jours).` }
  }

  /* L'encaissement a réussi : on l'écrit AVANT d'envoyer quoi que ce soit.
     Un e-mail raté ne doit pas laisser croire que l'argent n'est pas pris. */
  const { error: erreurMaj } = await supabase
    .from('courses')
    .update({ paiement_statut: 'paye' })
    .eq('id', courseId)
  if (erreurMaj) {
    return { error: `Encaissé chez Stripe (${montant} €) mais la course n'a pas pu être mise à jour : ${erreurMaj.message}. À corriger à la main.` }
  }

  let courrielEnvoye = false
  const email = await emailDuPassager(supabase, course)
  if (email) {
    courrielEnvoye = await envoyerConfirmationClient({
      clientEmail: email,
      clientPrenom: course.passager_prenom ?? 'Madame, Monsieur',
      adresseDepart: course.adresse_depart,
      adresseArrivee: course.adresse_arrivee,
      datePrevue: course.date_prevue,
      typeVehicule: course.type_vehicule,
      nbPassagers: course.nb_passagers ?? 8,
      prixEstime: montant,
      refCourse: course.ref ?? courseId.slice(0, 8),
      /* L'arrêt en chemin, que le client a payé et doit pouvoir vérifier. */
      etapes: Array.isArray(course.etapes)
        ? (course.etapes as unknown[]).filter((e): e is string => typeof e === 'string' && !!e.trim())
        : null,
    })
  }

  revalidatePath(`/admin/courses/${courseId}`)
  revalidatePath('/admin/courses')
  return { montant, courrielEnvoye }
}

export async function refuserReservationAction(
  courseId: string,
  motif?: string | null,
): Promise<{ error?: string; courrielEnvoye?: boolean }> {
  await requireAdminClient()
  const { supabase, course } = await lireCourseAValider(courseId)

  if (!course) return { error: 'Course introuvable.' }
  if (course.paiement_statut !== 'autorise') {
    return { error: `Cette course n'attend pas de validation (paiement : ${course.paiement_statut ?? 'inconnu'}).` }
  }
  if (!course.stripe_payment_intent_id) {
    if (course.ref?.startsWith('DEV-')) {
      return { error: `Cette course vient du devis ${course.ref.replace(/-\d+$/, '')} : la retenue se libère depuis sa fiche, pour tout le devis.` }
    }
    return { error: 'Aucun paiement Stripe associé : rien à libérer.' }
  }

  try {
    /* `cancel()` libère la retenue. Le client n'est jamais débité. */
    await stripe.paymentIntents.cancel(course.stripe_payment_intent_id, {
      cancellation_reason: 'abandoned',
    })
  } catch (err) {
    const m = err instanceof Error ? err.message : 'Erreur inconnue'
    return { error: `Libération impossible : ${m}` }
  }

  const { error: erreurMaj } = await supabase
    .from('courses')
    .update({ paiement_statut: 'libere', statut: 'annulee' })
    .eq('id', courseId)
  if (erreurMaj) {
    return { error: `Retenue levée chez Stripe mais la course n'a pas pu être mise à jour : ${erreurMaj.message}. À corriger à la main.` }
  }

  let courrielEnvoye = false
  const email = await emailDuPassager(supabase, course)
  if (email) {
    courrielEnvoye = await envoyerRefusDevis({
      clientEmail: email,
      clientPrenom: course.passager_prenom ?? 'Madame, Monsieur',
      adresseDepart: course.adresse_depart,
      adresseArrivee: course.adresse_arrivee,
      datePrevue: course.date_prevue,
      motif: motif?.trim() || null,
    })
  }

  revalidatePath(`/admin/courses/${courseId}`)
  revalidatePath('/admin/courses')
  return { courrielEnvoye }
}
