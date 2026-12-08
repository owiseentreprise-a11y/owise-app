import { Resend } from 'resend'
import { TYPE_VEHICULE_LABEL } from './types'
import { genererFacturePdf } from './facture-pdf'
import { formaterMontant } from './montant'
import type { InfosCourseParams } from './courseMessage'
import { dateCourse, heureCourse } from '@/lib/heure'
import { base, row } from '@/lib/email-gabarit'
import { textes, type Langue } from '@/lib/langue'
import { trouRestant, type EmailDevis } from '@/lib/devis-email'

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null
const FROM = 'OWISE <noreply@owise.fr>'
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? 'owise.entreprise@gmail.com'
const GOOGLE_REVIEW_URL = process.env.GOOGLE_REVIEW_URL ?? 'https://g.page/r/CY0-ORyXWwpXEAE/review'

type PieceJointe = { filename: string; content: Buffer }

/**
 * Rend `true` si le message est bien parti, `false` sinon.
 *
 * Cette fonction n'a jamais levé d'exception, et c'est voulu : un e-mail raté
 * ne doit pas faire échouer l'action qui l'a déclenché — on ne perd pas une
 * course parce qu'un serveur de courrier a hoqueté.
 *
 * Mais tant qu'elle ne rendait RIEN, l'appelant ne pouvait pas distinguer un
 * envoi réussi d'un envoi avalé. Conséquence mesurée le 2026-11-07 :
 * l'écran des devis annonçait « client prévenu par e-mail » même quand rien
 * n'était parti, et même quand `RESEND_API_KEY` est absente et que la
 * fonction sort à la première ligne. Un faux vert est pire qu'une erreur :
 * l'exploitant n'a aucune raison de reprendre contact.
 *
 * Les appelants qui ne lisent pas la réponse gardent exactement le même
 * comportement qu'avant.
 */
async function send(to: string, subject: string, html: string, attachments?: PieceJointe[]): Promise<boolean> {
  if (!resend) {
    console.warn('[EMAIL] RESEND_API_KEY absente — aucun message envoyé à', to)
    return false
  }
  try {
    const r = await resend.emails.send({ from: FROM, to, subject, html, ...(attachments?.length ? { attachments } : {}) })
    /* Le SDK Resend ne lève pas sur une erreur d'API : il rend `{ error }`.
       Sans cette lecture, une adresse refusée passait pour un envoi réussi. */
    if (r?.error) {
      console.error('[EMAIL] refus de Resend pour', to, ':', r.error.message ?? r.error)
      return false
    }
    return true
  } catch (e) {
    console.error('[EMAIL] envoi impossible vers', to, ':', e instanceof Error ? e.message : e)
    return false
  }
}

// L'heure d'une course passe par @/lib/heure : sans cela, le meme e-mail
// annonce 04:15 s'il part du serveur Vercel et 06:15 s'il part d'un poste
// regle a l'heure de Paris. C'est exactement ce qui est arrive le 2026-09-19.
/* La langue ne change que l'ÉCRITURE : `dateCourse` et `heureCourse` gardent
   le fuseau de Paris dans les deux cas. Voir `src/lib/heure.ts`. */
function fmtDate(iso: string, langue: Langue = 'fr') {
  return dateCourse(iso, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }, langue)
}
function fmtTime(iso: string, langue: Langue = 'fr') {
  return heureCourse(iso, langue)
}

// ── 0a. Bienvenue — nouveau client ───────────────────────────────────────────

export async function envoyerBienvenueClient(params: {
  email: string
  prenom: string
  nom: string
  password: string
  typeCompte: string
  entrepriseNom?: string | null
}) {
  const { email, prenom, nom, password, typeCompte, entrepriseNom } = params
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://owise.fr'
  const isEntreprise = typeCompte === 'entreprise'
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Bienvenue chez OWISE 🎉</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#848499;">
      Bonjour ${prenom}, votre espace client${isEntreprise && entrepriseNom ? ` <strong style="color:#09091A">${entrepriseNom}</strong>` : ''} a été créé.<br>
      Vous pouvez dès maintenant réserver vos transferts VTC en ligne.
    </p>

    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <p style="margin:0 0 12px;font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:#848499;font-weight:600;">Vos identifiants de connexion</p>
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Email', email)}
        ${row('Mot de passe', password)}
      </table>
      <p style="margin:12px 0 0;font-size:11px;color:#AAAAAA;">Vous pouvez modifier votre mot de passe depuis votre espace client.</p>
    </div>

    <div style="text-align:center;margin-bottom:24px;">
      <a href="${siteUrl}/client-login"
         style="display:inline-block;background:#C9A84C;color:#09091A;text-decoration:none;padding:14px 32px;border-radius:8px;font-size:14px;font-weight:700;letter-spacing:.02em;">
        Accéder à mon espace →
      </a>
    </div>

    <p style="margin:0;font-size:12px;color:#848499;text-align:center;">
      Des questions ? Contactez-nous : <a href="mailto:${ADMIN_EMAIL}" style="color:#C9A84C;">${ADMIN_EMAIL}</a>
    </p>
  `)
  await send(email, 'Bienvenue chez OWISE — Vos accès client', html)
}

// ── 0b. Bienvenue — nouveau collaborateur ─────────────────────────────────────

export async function envoyerBienvenueCollaborateur(params: {
  email: string
  prenom: string
  nom: string
  password: string
  entrepriseNom: string
  poste?: string | null
}) {
  const { email, prenom, nom, password, entrepriseNom, poste } = params
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://owise.fr'
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Votre accès OWISE est prêt</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#848499;">
      Bonjour ${prenom},<br>
      Vous avez été ajouté(e) comme collaborateur${poste ? ` <strong style="color:#09091A">${poste}</strong>` : ''} pour le compte <strong style="color:#09091A">${entrepriseNom}</strong>.<br>
      Vous pouvez désormais réserver des transferts VTC depuis votre espace personnel.
    </p>

    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <p style="margin:0 0 12px;font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:#848499;font-weight:600;">Vos identifiants de connexion</p>
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Email', email)}
        ${row('Mot de passe', password)}
        ${row('Compte', entrepriseNom)}
      </table>
      <p style="margin:12px 0 0;font-size:11px;color:#AAAAAA;">Vous pouvez modifier votre mot de passe depuis votre espace.</p>
    </div>

    <div style="text-align:center;margin-bottom:24px;">
      <a href="${siteUrl}/client-login"
         style="display:inline-block;background:#C9A84C;color:#09091A;text-decoration:none;padding:14px 32px;border-radius:8px;font-size:14px;font-weight:700;letter-spacing:.02em;">
        Accéder à mon espace →
      </a>
    </div>

    <p style="margin:0;font-size:12px;color:#848499;text-align:center;">
      Des questions ? <a href="mailto:${ADMIN_EMAIL}" style="color:#C9A84C;">${ADMIN_EMAIL}</a>
    </p>
  `)
  await send(email, `Votre accès OWISE — ${entrepriseNom}`, html)
}

// ── 0c. Bienvenue — nouveau chauffeur ─────────────────────────────────────────

export async function envoyerBienvenueChauffeur(params: {
  email: string
  prenom: string
  nom: string
  password: string
  typeContrat: string
  vehicule?: string | null
}) {
  const { email, prenom, nom, password, typeContrat, vehicule } = params
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://owise.fr'
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Bienvenue dans l'équipe OWISE</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#848499;">
      Bonjour ${prenom}, votre compte chauffeur a été activé.<br>
      Vous pouvez maintenant vous connecter à l'application et recevoir des courses.
    </p>

    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <p style="margin:0 0 12px;font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:#848499;font-weight:600;">Vos identifiants de connexion</p>
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Email', email)}
        ${row('Mot de passe', password)}
        ${row('Contrat', typeContrat === 'salarie' ? 'Salarié' : 'Sous-traitant')}
        ${vehicule ? row('Véhicule', vehicule) : ''}
      </table>
    </div>

    <div style="text-align:center;margin-bottom:24px;">
      <a href="${siteUrl}/chauffeur"
         style="display:inline-block;background:#C9A84C;color:#09091A;text-decoration:none;padding:14px 32px;border-radius:8px;font-size:14px;font-weight:700;letter-spacing:.02em;">
        Accéder à l'app chauffeur →
      </a>
    </div>

    <p style="margin:0;font-size:12px;color:#848499;text-align:center;">
      Questions ? <a href="mailto:${ADMIN_EMAIL}" style="color:#C9A84C;">${ADMIN_EMAIL}</a>
    </p>
  `)
  await send(email, 'Bienvenue chez OWISE — Votre compte chauffeur', html)
}

// ── 1. Confirmation client ───────────────────────────────────────────────────

export async function envoyerConfirmationClient(params: {
  clientEmail: string
  clientPrenom: string
  adresseDepart: string
  adresseArrivee: string
  datePrevue: string
  typeVehicule: string
  nbPassagers: number
  prixEstime?: number | null
  refCourse: string
  /**
   * Trajet retour, quand la réservation est un aller-retour. Sans lui, le client
   * recevait une confirmation ne mentionnant que l'aller alors que deux courses
   * étaient bien enregistrées — il ignorait que son retour était réservé.
   */
  retour?: { datePrevue: string; adresseArrivee?: string } | null
  /** Message affiché en tête, pour une confirmation qui en remplace une précédente. */
  note?: string
  /** false pour un collaborateur d'entreprise : le montant ne le regarde pas. */
  afficherPrix?: boolean
  /** Arrêts en chemin, à l'aller — le client doit pouvoir vérifier l'adresse. */
  etapes?: string[] | null
  /**
   * La langue du CLIENT, celle dans laquelle il a réservé.
   *
   * Elle voyage depuis /en/book jusqu'ici par les métadonnées Stripe. Sans
   * elle, un client qui réservait en anglais recevait une confirmation
   * entièrement française : il ne pouvait vérifier ni l'heure, ni l'adresse,
   * ni le prix de ce qu'il venait de payer.
   *
   * Les e-mails de l'EXPLOITANT et du CHAUFFEUR ne prennent pas ce
   * paramètre : ils restent en français, qui est leur langue.
   */
  langue?: Langue
}) {
  const L = textes(params.langue ?? 'fr')
  const lg: Langue = params.langue ?? 'fr'
  const { clientEmail, clientPrenom, adresseDepart, adresseArrivee, datePrevue, typeVehicule, nbPassagers, refCourse, retour, note, etapes } = params
  const arrets = (etapes ?? []).filter(e => e?.trim())
  const lignesArrets = arrets.map((e, i) => row(`${L.arret} ${arrets.length > 1 ? i + 1 : ''}`.trim(), e)).join('')
  // Prix masqué : on neutralise la valeur au lieu de la tester partout, pour
  // qu'aucun futur ajout de ligne tarifaire ne la laisse filtrer par oubli.
  const prixEstime = params.afficherPrix === false ? null : params.prixEstime

  // `arrets` n'apparaît qu'au trajet où l'arrêt a lieu : l'aller.
  const bloc = (titre: string, date: string, depart: string, arrivee: string, arretsBloc = '') => `
    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:14px;">
      ${titre ? `<div style="font-size:11px;letter-spacing:.09em;text-transform:uppercase;color:#C9A84C;font-weight:600;margin-bottom:12px;">${titre}</div>` : ''}
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row(L.date, fmtDate(date, lg))}
        ${row(L.heure, fmtTime(date, lg))}
        ${row(L.depart, depart)}
        ${arretsBloc}
        ${row(L.arrivee, arrivee)}
        ${prixEstime ? row(L.tarif_estime, `${formaterMontant(prixEstime)}`) : ''}
      </table>
    </div>`

  const corps = retour
    ? `
      <div style="background:#F8F6F1;border-radius:10px;padding:16px 24px;margin-bottom:14px;">
        <table width="100%" cellpadding="0" cellspacing="0">
          ${row(L.reference, `#${refCourse}`)}
          ${row(L.vehicule, typeVehicule)}
          ${row(L.passagers_libelle, String(nbPassagers))}
        </table>
      </div>
      ${bloc(L.trajet_aller, datePrevue, adresseDepart, adresseArrivee, lignesArrets)}
      ${bloc(L.trajet_retour, retour.datePrevue, adresseArrivee, retour.adresseArrivee || adresseDepart)}
      ${prixEstime ? `
      <div style="background:#09091A;border-radius:10px;padding:16px 24px;margin-bottom:24px;">
        <table width="100%" cellpadding="0" cellspacing="0"><tr>
          <td style="font-size:13px;color:#EDE8DF;">${L.total_aller_retour}</td>
          <td align="right" style="font-size:18px;color:#C9A84C;font-weight:600;">${formaterMontant((prixEstime * 2))}</td>
        </tr></table>
      </div>` : ''}`
    : `
      <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
        <table width="100%" cellpadding="0" cellspacing="0">
          ${row(L.reference, `#${refCourse}`)}
          ${row(L.date, fmtDate(datePrevue, lg))}
          ${row(L.heure, fmtTime(datePrevue, lg))}
          ${row(L.depart, adresseDepart)}
          ${lignesArrets}
          ${row(L.arrivee, adresseArrivee)}
          ${row(L.vehicule, typeVehicule)}
          ${row(L.passagers_libelle, String(nbPassagers))}
          ${prixEstime ? row(L.tarif_estime, `${formaterMontant(prixEstime)}`) : ''}
        </table>
      </div>`

  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">${retour ? L.mail_titre_ar : L.mail_titre_simple}</h2>
    <p style="margin:0 0 ${note ? '16' : '24'}px;font-size:14px;color:#848499;">${L.mail_salutation} ${clientPrenom}, ${L.mail_bonjour}</p>
    ${note ? `<div style="margin:0 0 24px;padding:12px 16px;border-radius:8px;background:#FDF6E3;border:1px solid rgba(201,168,76,.35);font-size:13px;color:#6B5518;line-height:1.55;">${note}</div>` : ''}
    ${corps}
    <p style="margin:0 0 8px;font-size:13px;color:#555;">${L.mail_chauffeur_a_venir}</p>
    <p style="margin:0;font-size:12px;color:#848499;">${L.mail_question} <a href="mailto:${ADMIN_EMAIL}" style="color:#C9A84C;">${ADMIN_EMAIL}</a></p>
  `, lg)

  const sujet = retour
    ? `${L.mail_sujet_ar} – ${fmtDate(datePrevue, lg)} ${L.mail_sujet_et} ${fmtDate(retour.datePrevue, lg)}`
    : `${L.mail_sujet_simple} – ${fmtDate(datePrevue, lg)} ${L.mail_sujet_a} ${fmtTime(datePrevue, lg)}`

  /* Rendue, et non avalée : l'écran des devis affiche « client prévenu » ou
     « CLIENT NON PRÉVENU » selon cette réponse. */
  return await send(clientEmail, sujet, html)
}

// ── 1b. Lien de paiement — réservation prise par téléphone/WhatsApp ──────────

export async function envoyerLienPaiement(params: {
  clientEmail: string
  clientPrenom: string
  adresseDepart: string
  adresseArrivee: string
  datePrevue: string
  prix: number
  lienPaiement: string
  refCourse: string
}) {
  const { clientEmail, clientPrenom, adresseDepart, adresseArrivee, datePrevue, prix, lienPaiement, refCourse } = params

  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Réglez votre course</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#848499;">Bonjour ${clientPrenom}, voici le lien pour régler votre course en ligne, en toute sécurité.</p>

    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Référence', `#${refCourse}`)}
        ${row('Date', fmtDate(datePrevue))}
        ${row('Heure', fmtTime(datePrevue))}
        ${row('Départ', adresseDepart)}
        ${row('Arrivée', adresseArrivee)}
        ${row('Montant', `${formaterMontant(prix)}`)}
      </table>
    </div>

    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;">
      <tr><td align="center">
        <a href="${lienPaiement}" style="display:inline-block;padding:14px 32px;border-radius:8px;background:#C9A84C;color:#09091A;font-weight:600;font-size:14px;text-decoration:none;">Payer ${formaterMontant(prix)} →</a>
      </td></tr>
    </table>

    <p style="margin:0;font-size:12px;color:#848499;">Paiement sécurisé par Stripe. Pour toute question : <a href="mailto:${ADMIN_EMAIL}" style="color:#C9A84C;">${ADMIN_EMAIL}</a></p>
  `)

  await send(clientEmail, `Lien de paiement – course #${refCourse}`, html)
}

// ── 2b. Notification société sous-traitante — course assignée à l'un de ses chauffeurs ──

export async function envoyerNotificationST(params: {
  stEmail: string
  stNom: string
  contactNom: string | null
  chauffeurPrenom?: string | null
  adresseDepart: string
  adresseArrivee: string
  datePrevue: string
  refCourse: string
}) {
  const { stEmail, stNom, contactNom, chauffeurPrenom, adresseDepart, adresseArrivee, datePrevue, refCourse } = params
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Nouvelle course assignée</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#848499;">
      Bonjour${contactNom ? ` ${contactNom}` : ''}, ${chauffeurPrenom
        ? `une course OWISE vient d'être confiée à l'un de vos chauffeurs.`
        : `votre société a été sélectionnée pour réaliser une course OWISE.`}
    </p>
    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Référence', `#${refCourse}`)}
        ${chauffeurPrenom ? row('Chauffeur', chauffeurPrenom) : ''}
        ${row('Date', fmtDate(datePrevue))}
        ${row('Heure', fmtTime(datePrevue))}
        ${row('Départ', adresseDepart)}
        ${row('Arrivée', adresseArrivee)}
      </table>
    </div>
    <p style="margin:0;font-size:12px;color:#848499;">
      Questions : <a href="mailto:${ADMIN_EMAIL}" style="color:#C9A84C;">${ADMIN_EMAIL}</a>
    </p>
  `)
  await send(stEmail, `[OWISE] Course #${refCourse} – ${fmtDate(datePrevue)} à ${fmtTime(datePrevue)}`, html)
}

// ── 2. Notification chauffeur assigné ────────────────────────────────────────

export async function envoyerNotificationChauffeur(params: {
  chauffeurEmail: string
  chauffeurPrenom: string
  adresseDepart: string
  adresseArrivee: string
  datePrevue: string
  clientNom: string
  clientTel?: string | null
  nbPassagers: number
  notes?: string | null
  refCourse: string
  /** Arrêts en chemin — payés par le client, donc dus par le chauffeur. */
  etapes?: string[] | null
}) {
  const { chauffeurEmail, chauffeurPrenom, adresseDepart, adresseArrivee, datePrevue, clientNom, clientTel, nbPassagers, notes, refCourse, etapes } = params
  const arrets = (etapes ?? []).filter(e => e?.trim())

  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Nouvelle course assignée</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#848499;">Bonjour ${chauffeurPrenom}, une course vous a été assignée.</p>

    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Référence', `#${refCourse}`)}
        ${row('Date', fmtDate(datePrevue))}
        ${row('Heure', fmtTime(datePrevue))}
        ${row('Départ', adresseDepart)}
        ${arrets.map((e, i) => row(`Arrêt ${arrets.length > 1 ? i + 1 : ''}`.trim(), e)).join('')}
        ${row('Arrivée', adresseArrivee)}
        ${row('Client', clientNom)}
        ${clientTel ? row('Tél. client', clientTel) : ''}
        ${row('Passagers', String(nbPassagers))}
        ${notes ? row('Notes', notes) : ''}
      </table>
    </div>

    <p style="margin:0;font-size:12px;color:#848499;">Connectez-vous à l'app chauffeur pour gérer cette course.</p>
  `)

  await send(chauffeurEmail, `Course #${refCourse} – ${fmtDate(datePrevue)} à ${fmtTime(datePrevue)}`, html)
}

// ── 3b. Notification client — chauffeur assigné ──────────────────────────────

export async function envoyerChauffeurAssigne(params: {
  clientEmail: string
  clientPrenom: string
  chauffeurPrenom: string
  chauffeurNom: string
  adresseDepart: string
  datePrevue: string
  refCourse: string
}) {
  const { clientEmail, clientPrenom, chauffeurPrenom, chauffeurNom, adresseDepart, datePrevue, refCourse } = params
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Votre chauffeur est confirmé</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#848499;">Bonjour ${clientPrenom}, votre course est prise en charge.</p>
    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Référence', `#${refCourse}`)}
        ${row('Chauffeur', `${chauffeurPrenom} ${chauffeurNom}`)}
        ${row('Date', fmtDate(datePrevue))}
        ${row('Heure', fmtTime(datePrevue))}
        ${row('Départ', adresseDepart)}
      </table>
    </div>
    <p style="margin:0;font-size:12px;color:#848499;">Votre chauffeur sera à l'heure prévue. Pour toute question : <a href="mailto:${ADMIN_EMAIL}" style="color:#C9A84C;">${ADMIN_EMAIL}</a></p>
  `)
  await send(clientEmail, `Votre chauffeur est confirmé – Course #${refCourse}`, html)
}

// ── 3c. Notification admin — chauffeur a refusé ───────────────────────────────

export async function envoyerRefusChauffeur(params: {
  chauffeurNom: string
  adresseDepart: string
  adresseArrivee: string
  datePrevue: string
  refCourse: string
}) {
  const { chauffeurNom, adresseDepart, adresseArrivee, datePrevue, refCourse } = params
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Course refusée par le chauffeur</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#848499;"><strong>${chauffeurNom}</strong> a refusé la course suivante. Elle est de nouveau en attente d'attribution.</p>
    <div style="background:#FFF5F5;border:1px solid #FECACA;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Référence', `#${refCourse}`)}
        ${row('Date', fmtDate(datePrevue))}
        ${row('Heure', fmtTime(datePrevue))}
        ${row('Départ', adresseDepart)}
        ${row('Arrivée', adresseArrivee)}
      </table>
    </div>
    <a href="${process.env.NEXT_PUBLIC_SITE_URL ?? 'https://owise.fr'}/admin/courses"
       style="display:inline-block;background:#C9A84C;color:#09091A;text-decoration:none;padding:10px 22px;border-radius:8px;font-size:13px;font-weight:600;">
      Réassigner dans l'admin →
    </a>
  `)
  await send(ADMIN_EMAIL, `[OWISE] Course #${refCourse} refusée — à réassigner`, html)
}

// ── 3. Notification admin (nouvelle course) ──────────────────────────────────

export async function envoyerNotificationAdmin(params: {
  adresseDepart: string
  adresseArrivee: string
  datePrevue: string
  clientNom: string
  typeVehicule: string
  refCourse: string
  /** Carte bloquee, en attente de la validation de l'exploitant. */
  aValider?: boolean
}) {
  const { adresseDepart, adresseArrivee, datePrevue, clientNom, typeVehicule, refCourse, aValider } = params

  /* Une reservation bloquee ATTEND une decision. Si elle se presentait comme
     les autres, elle se noierait parmi les courses acquises — et au bout de
     7 jours Stripe libere la somme sans prevenir personne. Le titre et le
     sujet le disent donc d'emblee. */
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">${aValider ? 'À VALIDER — disponibilité à vérifier' : 'Nouvelle course créée'}</h2>
    <p style="margin:0 0 24px;font-size:14px;color:${aValider ? '#B87A14' : '#848499'};">${aValider
      ? "La carte du client est <strong>bloquée, pas débitée</strong>. Vérifiez la disponibilité, puis validez (la somme est encaissée) ou refusez (la retenue est levée). <strong>Sans décision de votre part, la retenue tombe au bout de 7 jours et la réservation est perdue.</strong>"
      : "Une nouvelle course vient d'être enregistrée."}</p>

    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Référence', `#${refCourse}`)}
        ${row('Client', clientNom)}
        ${row('Date', fmtDate(datePrevue))}
        ${row('Heure', fmtTime(datePrevue))}
        ${row('Départ', adresseDepart)}
        ${row('Arrivée', adresseArrivee)}
        ${row('Véhicule', typeVehicule)}
      </table>
    </div>

    <a href="${process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'}/admin/courses"
       style="display:inline-block;background:#C9A84C;color:#09091A;text-decoration:none;padding:10px 22px;border-radius:8px;font-size:13px;font-weight:600;">
      Voir dans l'admin →
    </a>
  `)

  await send(ADMIN_EMAIL, aValider
    ? `[OWISE] A VALIDER sous 7 j — #${refCourse} · ${clientNom}`
    : `[OWISE] Nouvelle course #${refCourse} – ${clientNom}`, html)
}

// ── 4. Reçu de fin de course ─────────────────────────────────────────────────

export async function envoyerRecuClient(params: {
  clientEmail: string
  clientPrenom: string
  adresseDepart: string
  adresseArrivee: string
  datePrevue: string
  prixFinal: number
  chauffeurNom?: string
  refCourse: string
  codeParrainage?: string | null
  /** false pour un collaborateur d'entreprise : le montant ne le regarde pas. */
  afficherPrix?: boolean
}) {
  const { clientEmail, clientPrenom, adresseDepart, adresseArrivee, datePrevue, prixFinal, chauffeurNom, refCourse, codeParrainage } = params
  const afficherPrix = params.afficherPrix !== false

  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Votre course est terminée</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#848499;">Merci de votre confiance, ${clientPrenom}. Voici votre reçu.</p>

    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:20px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Référence', `#${refCourse}`)}
        ${row('Date', fmtDate(datePrevue))}
        ${row('Départ', adresseDepart)}
        ${row('Arrivée', adresseArrivee)}
        ${chauffeurNom ? row('Chauffeur', chauffeurNom) : ''}
      </table>
    </div>

    ${afficherPrix ? `
    <div style="background:#09091A;border-radius:10px;padding:16px 24px;margin-bottom:24px;text-align:center;">
      <div style="font-size:11px;color:#848499;text-transform:uppercase;letter-spacing:.1em;margin-bottom:4px;">Montant</div>
      <div style="font-size:32px;font-weight:700;color:#C9A84C;font-family:'Courier New',monospace;">${formaterMontant(prixFinal)}</div>
    </div>` : `
    <div style="background:#F8F6F1;border-radius:10px;padding:14px 24px;margin-bottom:24px;text-align:center;">
      <div style="font-size:13px;color:#848499;">Cette course est facturée à votre entreprise.</div>
    </div>`}

    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:24px;text-align:center;">
      <div style="font-size:20px;margin-bottom:8px;">⭐⭐⭐⭐⭐</div>
      <div style="font-size:15px;font-weight:600;color:#09091A;margin-bottom:6px;">Votre avis compte pour nous</div>
      <div style="font-size:13px;color:#848499;margin-bottom:16px;">Votre trajet s'est bien passé ? Laissez un avis Google — cela prend 30 secondes et aide d'autres voyageurs à nous trouver.</div>
      <a href="${GOOGLE_REVIEW_URL}"
         style="display:inline-block;background:#C9A84C;color:#09091A;text-decoration:none;padding:12px 28px;border-radius:8px;font-size:13px;font-weight:700;letter-spacing:.02em;">
        Laisser un avis Google →
      </a>
      <div style="margin-top:16px;">
        <img src="https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(GOOGLE_REVIEW_URL)}&bgcolor=ffffff&color=09091A&margin=4"
             alt="QR code avis Google" width="120" height="120"
             style="display:block;margin:0 auto;border-radius:8px;" />
        <div style="font-size:10px;color:#848499;margin-top:6px;">Scanner pour laisser un avis</div>
      </div>
    </div>

    ${codeParrainage ? `
    <div style="background:#F8F6F1;border:1px solid #C9A84C33;border-radius:10px;padding:18px 24px;margin-bottom:24px;text-align:center;">
      <div style="font-size:14px;font-weight:600;color:#09091A;margin-bottom:6px;">Parrainez vos proches, gagnez 10 €</div>
      <div style="font-size:12.5px;color:#848499;margin-bottom:12px;">Partagez votre code : ils bénéficient de -10% sur leur 1ère course, vous recevez 10 € de crédit dès leur paiement.</div>
      <div style="display:inline-block;background:#09091A;color:#C9A84C;font-family:'Courier New',monospace;font-size:16px;font-weight:700;letter-spacing:.15em;padding:8px 18px;border-radius:8px;">${codeParrainage}</div>
    </div>` : ''}

    <p style="margin:0;font-size:12px;color:#848499;text-align:center;">À bientôt sur OWISE — <a href="https://owise.fr" style="color:#C9A84C;text-decoration:none;">owise.fr</a></p>
  `)

  // Le montant figurait aussi dans l'objet : visible dans la liste des mails
  // sans même ouvrir, ce qui annulait le masquage fait dans le corps.
  await send(
    clientEmail,
    afficherPrix ? `Reçu course #${refCourse} – ${formaterMontant(prixFinal)}` : `Reçu de votre course #${refCourse}`,
    html,
  )
}

// ── 5. Demande d'avis Google (clients entreprise — pas de reçu auto) ─────────

export async function envoyerDemandeAvis(params: {
  clientEmail: string
  clientPrenom: string
  adresseDepart: string
  adresseArrivee: string
  datePrevue: string
  refCourse: string
}) {
  const { clientEmail, clientPrenom, adresseDepart, adresseArrivee, datePrevue, refCourse } = params

  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Merci pour votre confiance</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#848499;">Votre course #${refCourse} vient de se terminer, ${clientPrenom}.</p>

    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Date', fmtDate(datePrevue))}
        ${row('Départ', adresseDepart)}
        ${row('Arrivée', adresseArrivee)}
      </table>
    </div>

    <div style="background:#09091A;border-radius:10px;padding:24px;margin-bottom:24px;text-align:center;">
      <div style="font-size:24px;margin-bottom:10px;">⭐⭐⭐⭐⭐</div>
      <div style="font-size:16px;font-weight:600;color:#EDE8DF;margin-bottom:6px;">Votre avis nous aide à grandir</div>
      <div style="font-size:13px;color:#848499;margin-bottom:18px;">
        Avez-vous été satisfait de votre chauffeur ?<br>
        Laissez un avis Google — c'est rapide et ça fait vraiment la différence.
      </div>
      <a href="${GOOGLE_REVIEW_URL}"
         style="display:inline-block;background:#C9A84C;color:#09091A;text-decoration:none;padding:13px 30px;border-radius:8px;font-size:14px;font-weight:700;letter-spacing:.02em;">
        Laisser un avis Google →
      </a>
    </div>

    <p style="margin:0;font-size:12px;color:#848499;text-align:center;">
      Merci d'utiliser OWISE — <a href="https://owise.fr" style="color:#C9A84C;text-decoration:none;">owise.fr</a>
    </p>
  `)

  await send(clientEmail, `Merci pour votre course #${refCourse} – Votre avis compte !`, html)
}

// ── 6. Lien de paiement facture ──────────────────────────────────────────────

export async function envoyerLienPaiementClient(params: {
  clientEmail: string
  clientPrenom: string
  numeroFacture: string
  montantTTC: number
  dateEcheance: string | null
  lienPaiement: string
}) {
  const { clientEmail, clientPrenom, numeroFacture, montantTTC, dateEcheance, lienPaiement } = params

  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Votre facture est disponible</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#848499;">Bonjour ${clientPrenom}, veuillez trouver ci-dessous votre facture OWISE.</p>

    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Facture', numeroFacture)}
        ${row('Montant TTC', `${formaterMontant(montantTTC)}`)}
        ${dateEcheance ? row('Échéance', fmtDate(dateEcheance)) : ''}
      </table>
    </div>

    <div style="text-align:center;margin-bottom:24px;">
      <a href="${lienPaiement}"
         style="display:inline-block;background:#C9A84C;color:#09091A;text-decoration:none;padding:14px 32px;border-radius:8px;font-size:14px;font-weight:700;letter-spacing:.02em;">
        Payer ma facture →
      </a>
    </div>

    <p style="margin:0;font-size:12px;color:#848499;text-align:center;">
      Paiement sécurisé par <strong>Stripe</strong>. Pour toute question : <a href="mailto:${ADMIN_EMAIL}" style="color:#C9A84C;">${ADMIN_EMAIL}</a>
    </p>
  `)

  await send(clientEmail, `Facture ${numeroFacture} – ${formaterMontant(montantTTC)} à régler`, html)
}

// ── 5b. Nouvelle facture auto-générée ────────────────────────────────────────

export async function envoyerNouvelleFacture(params: {
  clientEmail: string
  clientNom: string
  factureNumero: string
  montantHt: number
  montantTtc: number
  tauxTva: number
  dateEcheance: string
  refCourse: string
  lienFacture: string
  /** Facture émise après encaissement : on n'annonce pas une échéance déjà réglée. */
  dejaReglee?: boolean
  modePaiement?: string | null
  /**
   * Identifiant de la facture. Fourni, la facture est jointe au message en PDF.
   * Sans lui, le client ne dispose que du lien vers l'espace client — inutile
   * pour qui ne se connectera jamais (réservation prise par téléphone).
   */
  factureId?: string
  /**
   * PDF déjà constitué, à joindre À LA PLACE de celui que le système produit.
   * Réservé aux factures établies hors du système, dont les prestations ne
   * sont pas des courses en base : le PDF généré ne saurait alors rien en
   * dire. Laissé vide, le comportement normal s'applique.
   */
  pieceJointeFournie?: PieceJointe
  /**
   * EXEMPLAIRE DE CONTROLE, envoyé à la messagerie d'Owise et non au
   * client.
 *
   * Demandé par l'exploitant le 2026-11-09 : « pouvoir les envoyer vers une
   * messagerie avant, la messagerie de l'entreprise, pour les checker avant
   * de les envoyer au client ». Le corps du message et la pièce jointe sont
   * EXACTEMENT ceux que le client recevrait — sinon on validerait un
   * message et on en expédierait un autre. Seul le sujet est préfixé, pour
   * que les deux ne se confondent pas dans la boîte de réception.
   */
  exemplaire?: boolean
  /**
   * Client sans compte sur le site. Le message n'annonce alors ni espace
   * client ni bouton « Voir ma facture » : le lien mènerait à un écran de
   * connexion impossible à franchir, et une facture qu'on ne peut pas ouvrir
   * se règle mal. Le PDF joint devient le seul justificatif, ce qui suffit.
   */
  sansEspaceClient?: boolean
}) {
  const { clientEmail, clientNom, factureNumero, montantHt, montantTtc, tauxTva, dateEcheance, refCourse, lienFacture, dejaReglee, modePaiement, factureId, sansEspaceClient } = params
  const tva = montantTtc - montantHt
  const tauxLabel = (tauxTva % 1 === 0 ? String(tauxTva) : tauxTva.toFixed(1)).replace('.', ',')
  const MODE_LABEL: Record<string, string> = {
    tpe_bord: 'carte bancaire à bord',
    especes:  'espèces',
    virement: 'virement',
    cheque:   'chèque',
    stripe:   'paiement en ligne',
  }
  const regle = dejaReglee
    ? `Réglée${modePaiement ? ` par ${MODE_LABEL[modePaiement] ?? modePaiement}` : ''}`
    : null

  // La facture en pièce jointe : c'est elle le justificatif. Un échec de
  // génération ne doit jamais empêcher l'envoi du message lui-même, mais il
  // doit laisser une trace — sinon le client reçoit un mail muet et personne
  // ne le sait.
  //
  // `pieceJointeFournie` remplace ce PDF quand le document a été établi hors
  // du système. Cas réel : la facture OW-202610-0006 (SKORP Production,
  // 1 090 €) porte cinq transferts avec attentes et arrêts qui n'ont jamais
  // été saisis comme courses. Le PDF produit ici ne peut donc rien en dire —
  // 1,8 Ko, aucun nom de client, aucune ligne — alors que le document remis
  // au client les détaille. Envoyer le PDF du système aurait été envoyer un
  // justificatif plus pauvre que celui que le client attend.
  let pieceJointe: PieceJointe | null = params.pieceJointeFournie ?? null
  if (!pieceJointe && factureId) {
    try {
      const pdf = await genererFacturePdf(factureId)
      if (pdf) pieceJointe = { filename: pdf.nomFichier, content: Buffer.from(pdf.contenu) }
      else console.error(`[FACTURE PDF] facture introuvable : ${factureId}`)
    } catch (e) {
      console.error(`[FACTURE PDF] génération impossible pour ${factureId} :`, e)
    }
  }

  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Votre facture OWISE</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#848499;">
      Bonjour ${clientNom},<br>
      ${dejaReglee
        ? 'Voici votre facture, déjà réglée. Aucun paiement n\'est attendu de votre part — ce document vous sert de justificatif.'
        : sansEspaceClient
          ? 'Voici votre facture, à régler par virement à l\'échéance indiquée ci-dessous. Les coordonnées bancaires figurent sur le document joint.'
          : 'Suite à votre course, voici votre facture. Elle est disponible dans votre espace client.'}
      ${pieceJointe ? '<br><strong style="color:#09091A">Elle est jointe à ce message au format PDF</strong>, vous n\'avez rien à installer ni aucun compte à ouvrir pour la lire.' : ''}
    </p>

    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:20px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Facture', factureNumero)}
        ${refCourse === factureNumero ? '' : row('Course', `#${refCourse}`)}
        ${row('Montant HT', formaterMontant(montantHt))}
        ${tva === 0 ? row('TVA', 'non applicable') : row(`TVA (${tauxLabel}%)`, formaterMontant(tva))}
        ${row('Montant TTC', `<strong style="color:#09091A">${formaterMontant(montantTtc)}</strong>`)}
        ${regle
          ? row('Statut', `<strong style="color:#3DB87A">${regle}</strong>`)
          : row('Échéance', fmtDate(dateEcheance))}
      </table>
    </div>

    ${tva === 0 ? `<p style="margin:0 0 20px;font-size:12.5px;color:#848499;line-height:1.7;">
      <strong style="color:#09091A">TVA non applicable</strong>, article 293 B du Code général des impôts.
      Owise bénéficie de la franchise en base : aucune TVA n'est due ni facturée, et le montant
      indiqué est donc le montant total à régler — il n'y a pas de distinction entre HT et TTC.
    </p>` : ''}

    ${sansEspaceClient ? '' : `<div style="text-align:center;margin-bottom:24px;">
      <a href="${lienFacture}"
         style="display:inline-block;background:#C9A84C;color:#09091A;text-decoration:none;padding:14px 32px;border-radius:8px;font-size:14px;font-weight:700;letter-spacing:.02em;">
        Voir ma facture →
      </a>
    </div>`}
    <p style="margin:0;font-size:12px;color:#848499;text-align:center;">
      Questions : <a href="mailto:${ADMIN_EMAIL}" style="color:#C9A84C;">${ADMIN_EMAIL}</a>
    </p>
  `)
  // Le sujet dit l'essentiel sans ouvrir : une facture acquittée n'appelle
  // aucune action du client.
  const sujet = dejaReglee
    ? `Facture ${factureNumero} – ${formaterMontant(montantTtc)} TTC – réglée`
    : `Facture ${factureNumero} – ${formaterMontant(montantTtc)} TTC`
  await send(clientEmail,
    params.exemplaire ? `[Exemplaire, non envoyé au client] ${sujet}` : sujet,
    html,
    pieceJointe ? [pieceJointe] : undefined)
}

// ── 5c. Relance facture en retard ─────────────────────────────────────────────

export async function envoyerRelanceFacture(params: {
  clientEmail: string
  clientNom: string
  factureNumero: string
  montantTtc: number
  dateEcheance: string
  joursRetard: number
  lienFacture: string
}) {
  const { clientEmail, clientNom, factureNumero, montantTtc, dateEcheance, joursRetard, lienFacture } = params
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#D95454;font-weight:600;">Facture en attente de règlement</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#848499;">
      Bonjour ${clientNom},<br>
      Nous n'avons pas encore reçu le règlement de la facture ci-dessous, échue depuis <strong style="color:#D95454">${joursRetard} jour${joursRetard > 1 ? 's' : ''}</strong>.
    </p>

    <div style="background:#FFF5F5;border:1px solid #FECACA;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Facture', factureNumero)}
        ${row('Montant TTC', `<strong style="color:#D95454">${formaterMontant(montantTtc)}</strong>`)}
        ${row('Échéance', fmtDate(dateEcheance))}
        ${row('Retard', `${joursRetard} jour${joursRetard > 1 ? 's' : ''}`)}
      </table>
    </div>

    <div style="text-align:center;margin-bottom:24px;">
      <a href="${lienFacture}"
         style="display:inline-block;background:#C9A84C;color:#09091A;text-decoration:none;padding:14px 32px;border-radius:8px;font-size:14px;font-weight:700;letter-spacing:.02em;">
        Régler ma facture →
      </a>
    </div>
    <p style="margin:0;font-size:12px;color:#848499;text-align:center;">
      Pour tout arrangement : <a href="mailto:${ADMIN_EMAIL}" style="color:#C9A84C;">${ADMIN_EMAIL}</a>
    </p>
  `)
  await send(clientEmail, `[Relance] Facture ${factureNumero} – ${formaterMontant(montantTtc)} en retard de ${joursRetard}j`, html)
}

// ── 5d. Rappel interne — factures sous-traitants en attente depuis longtemps ─
//
// Contrairement à envoyerRelanceFacture (envoyée AU client qui nous doit de
// l'argent), ici c'est nous qui devons payer le sous-traitant — l'email va
// donc à l'admin, pas au sous-traitant, pour ne pas oublier de régler.

export async function envoyerRappelFacturesST(params: {
  factures: Array<{ stNom: string; periode: string; montantHt: number; jours: number }>
  totalDu: number
}) {
  const { factures, totalDu } = params
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Factures sous-traitants en attente</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#848499;">
      ${factures.length} facture${factures.length > 1 ? 's' : ''} sous-traitant${factures.length > 1 ? 's' : ''} en attente de règlement depuis plus de 14 jours, pour un total de <strong style="color:#09091A">${formaterMontant(totalDu)}</strong>.
    </p>

    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        ${factures.map(f => row(f.stNom, `${formaterMontant(f.montantHt)} · ${f.periode} · en attente depuis ${f.jours}j`)).join('')}
      </table>
    </div>

    <div style="text-align:center;">
      <a href="${process.env.NEXT_PUBLIC_SITE_URL ?? 'https://owise.fr'}/admin/facturation/sous-traitants"
         style="display:inline-block;background:#C9A84C;color:#09091A;text-decoration:none;padding:12px 28px;border-radius:8px;font-size:13px;font-weight:700;">
        Voir et régler →
      </a>
    </div>
  `)

  await send(ADMIN_EMAIL, `[OWISE] ${factures.length} facture${factures.length > 1 ? 's' : ''} sous-traitant${factures.length > 1 ? 's' : ''} en attente – ${formaterMontant(totalDu)}`, html)
}

// ── 6b. Réinitialisation mot de passe ────────────────────────────────────────

export async function envoyerResetPassword(params: { email: string; lien: string }) {
  const { email, lien } = params
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Réinitialisation de votre mot de passe</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#848499;">
      Vous avez demandé à réinitialiser votre mot de passe OWISE.<br>
      Cliquez sur le bouton ci-dessous pour en choisir un nouveau.
    </p>
    <div style="text-align:center;margin-bottom:24px;">
      <a href="${lien}"
         style="display:inline-block;background:#C9A84C;color:#09091A;text-decoration:none;padding:14px 32px;border-radius:8px;font-size:14px;font-weight:700;letter-spacing:.02em;">
        Réinitialiser mon mot de passe →
      </a>
    </div>
    <p style="margin:0;font-size:12px;color:#848499;text-align:center;">
      Ce lien expire dans 1 heure. Si vous n'avez pas fait cette demande, ignorez cet email.
    </p>
  `)
  await send(email, 'Réinitialisation de votre mot de passe OWISE', html)
}

// ── 5d. Nouveau devis vitrine ─────────────────────────────────────────────────

export async function envoyerNouveauDevis(params: {
  nom: string
  tel: string
  email: string
  societe?: string | null
  origin: string
  destination: string
  date_course?: string | null
  heure?: string | null
  pax: number
  vehicle: string
  price?: number | null
  supplements?: string[] | null
  dest_type?: string | null
}) {
  const { nom, tel, email, societe, origin, destination, date_course, heure, pax, vehicle, price, supplements } = params

  // Email admin
  const htmlAdmin = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Nouveau devis reçu 📋</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#848499;">
      Un visiteur vient de soumettre une demande de devis sur <strong>owise.fr</strong>.
    </p>

    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:20px;">
      <p style="margin:0 0 12px;font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:#848499;font-weight:600;">Contact</p>
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Nom', nom)}
        ${row('Téléphone', tel)}
        ${row('Email', email)}
        ${societe ? row('Société', societe) : ''}
      </table>
    </div>

    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:20px;">
      <p style="margin:0 0 12px;font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:#848499;font-weight:600;">Trajet</p>
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Départ', origin)}
        ${row('Destination', destination)}
        ${date_course ? row('Date', fmtDate(date_course)) : ''}
        ${heure ? row('Heure', heure) : ''}
        ${row('Passagers', String(pax))}
        ${row('Véhicule', vehicle)}
        ${price ? row('Estimation', `${price} €`) : ''}
        ${supplements?.length ? row('Suppléments', supplements.join(', ')) : ''}
      </table>
    </div>

    <div style="background:#09091A;border-radius:10px;padding:16px 24px;margin-bottom:24px;text-align:center;">
      <p style="margin:0 0 4px;font-size:11px;color:#848499;text-transform:uppercase;letter-spacing:.1em;">À rappeler dès que possible</p>
      <a href="tel:${tel}" style="font-size:24px;font-weight:700;color:#C9A84C;text-decoration:none;font-family:'Courier New',monospace;">${tel}</a>
    </div>

    <div style="text-align:center;">
      <a href="${process.env.NEXT_PUBLIC_SITE_URL ?? 'https://owise.fr'}/admin"
         style="display:inline-block;background:#C9A84C;color:#09091A;text-decoration:none;padding:12px 28px;border-radius:8px;font-size:13px;font-weight:700;letter-spacing:.02em;">
        Voir dans l'admin →
      </a>
    </div>
  `)
  await send(ADMIN_EMAIL, `[OWISE] Nouveau devis — ${nom}${societe ? ` (${societe})` : ''} · ${origin} → ${destination}`, htmlAdmin)

  // Accusé réception au client
  const htmlClient = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Votre demande de devis a bien été reçue</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#848499;">
      Bonjour ${nom.split(' ')[0]},<br>
      Nous avons bien reçu votre demande de devis. Notre équipe vous recontactera dans les plus brefs délais, généralement sous <strong style="color:#09091A">2 heures</strong> en journée.
    </p>

    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <p style="margin:0 0 12px;font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:#848499;font-weight:600;">Votre demande</p>
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Départ', origin)}
        ${row('Destination', destination)}
        ${date_course ? row('Date', fmtDate(date_course)) : ''}
        ${heure ? row('Heure', heure) : ''}
        ${row('Passagers', String(pax))}
        ${row('Véhicule', vehicle)}
        ${price ? row('Estimation indicative', `${price} €`) : ''}
      </table>
    </div>

    <p style="margin:0 0 24px;font-size:13px;color:#555;text-align:center;">
      Besoin d'une réponse urgente ?
    </p>
    <div style="text-align:center;margin-bottom:24px;">
      <a href="https://wa.me/33619106356"
         style="display:inline-block;background:#25D366;color:#fff;text-decoration:none;padding:12px 28px;border-radius:8px;font-size:13px;font-weight:700;letter-spacing:.02em;margin-right:10px;">
        WhatsApp →
      </a>
      <a href="tel:+33619106356"
         style="display:inline-block;background:#09091A;color:#fff;text-decoration:none;padding:12px 28px;border-radius:8px;font-size:13px;font-weight:700;letter-spacing:.02em;">
        Appeler →
      </a>
    </div>

    <p style="margin:0;font-size:12px;color:#848499;text-align:center;">
      OWISE · Service VTC · Paris & Île-de-France<br>
      <a href="https://owise.fr" style="color:#C9A84C;text-decoration:none;">owise.fr</a>
    </p>
  `)
  await send(email, 'OWISE — Votre demande de devis a bien été reçue', htmlClient)
}

// ── 7. Relances devis non-convertis (séquence J+1 / J+4 / J+7) ──────────────

export async function envoyerRelanceDevisJ1(params: {
  email: string
  nom: string
  origin: string
  destination: string
  price?: number | null
  vehicle?: string | null
  date_course?: string | null
}) {
  const { email, nom, origin, destination, price, vehicle, date_course } = params
  const prenom = nom.split(' ')[0]
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://owise.fr'
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Votre trajet est toujours disponible</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#848499;">
      Bonjour ${prenom},<br>
      Vous avez demandé un tarif hier pour votre transfert VTC.<br>
      Votre estimation est toujours valable — réservez en 2 minutes, avant que votre créneau ne soit pris.
    </p>

    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <p style="margin:0 0 10px;font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:#848499;font-weight:600;">Votre trajet</p>
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Départ', origin)}
        ${row('Arrivée', destination)}
        ${date_course ? row('Date', fmtDate(date_course)) : ''}
        ${vehicle ? row('Véhicule', vehicle) : ''}
        ${price ? row('Estimation', `<strong style="color:#09091A">${price} €</strong> tarif fixe garanti`) : ''}
      </table>
    </div>

    <div style="background:#09091A;border-radius:10px;padding:20px 24px;margin-bottom:24px;text-align:center;">
      <p style="margin:0 0 4px;font-size:12px;color:#848499;">Tarif fixe · Suivi de vol · Disponible 24h/24</p>
      <p style="margin:0 0 16px;font-size:13px;color:#EDE8DF;">Pas de compteur, pas de surprise. Le prix affiché est le prix payé.</p>
      <a href="${siteUrl}/reserver"
         style="display:inline-block;background:#C9A84C;color:#09091A;text-decoration:none;padding:14px 32px;border-radius:8px;font-size:14px;font-weight:700;letter-spacing:.02em;">
        Réserver maintenant →
      </a>
    </div>

    <p style="margin:0 0 12px;font-size:12px;color:#848499;text-align:center;">
      Une question ? <a href="https://wa.me/33619106356" style="color:#25D366;">WhatsApp</a>
      ou <a href="tel:+33619106356" style="color:#C9A84C;">06 19 10 63 56</a>
    </p>
    <p style="margin:0;font-size:11px;color:#CCCCCC;text-align:center;">
      Vous ne souhaitez plus recevoir nos emails ?
      <a href="${siteUrl}/api/desinscription?email=${encodeURIComponent(email)}" style="color:#C9A84C;">Se désinscrire</a>
    </p>
  `)
  await send(email, `${prenom}, votre VTC ${origin.split(',')[0]} → ${destination.split(',')[0]} est disponible`, html)
}

export async function envoyerRelanceDevisJ4(params: {
  email: string
  nom: string
  origin: string
  destination: string
  price?: number | null
  date_course?: string | null
}) {
  const { email, nom, origin, destination, price, date_course } = params
  const prenom = nom.split(' ')[0]
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://owise.fr'
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Votre transfert VTC — avez-vous trouvé une solution ?</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#848499;">
      Bonjour ${prenom},<br>
      Vous avez consulté nos tarifs il y a quelques jours pour ${origin.split(',')[0]} → ${destination.split(',')[0]}.
      Si vous n'avez pas encore réservé, nous sommes toujours disponibles.
    </p>

    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:20px;">
      <p style="margin:0 0 10px;font-size:12px;font-weight:600;color:#09091A;">Pourquoi choisir Owise ?</p>
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Tarif fixe', 'Prix garanti à la réservation, jamais de compteur')}
        ${row('Suivi de vol', 'Votre chauffeur s\'adapte si votre vol est retardé')}
        ${row('Ponctualité', '100% des clients satisfaits · 5⭐ sur Google')}
        ${row('Disponibilité', '24h/24, 7j/7, départs très tôt le matin')}
        ${price ? row('Votre estimation', `${price} € en berline`) : ''}
      </table>
    </div>

    <div style="text-align:center;margin-bottom:24px;">
      <a href="${siteUrl}/reserver"
         style="display:inline-block;background:#C9A84C;color:#09091A;text-decoration:none;padding:14px 32px;border-radius:8px;font-size:14px;font-weight:700;letter-spacing:.02em;">
        Confirmer ma réservation →
      </a>
    </div>

    <p style="margin:0 0 12px;font-size:12px;color:#848499;text-align:center;">
      Vous préférez appeler ? <a href="tel:+33619106356" style="color:#C9A84C;">06 19 10 63 56</a>
    </p>
    <p style="margin:0;font-size:11px;color:#CCCCCC;text-align:center;">
      Vous ne souhaitez plus recevoir nos emails ?
      <a href="${siteUrl}/api/desinscription?email=${encodeURIComponent(email)}" style="color:#C9A84C;">Se désinscrire</a>
    </p>
  `)
  await send(email, `Owise — Avez-vous trouvé un VTC pour ${destination.split(',')[0]} ?`, html)
}

export async function envoyerRelanceDevisJ7(params: {
  email: string
  nom: string
  origin: string
  destination: string
  price?: number | null
}) {
  const { email, nom, origin, destination, price } = params
  const prenom = nom.split(' ')[0]
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://owise.fr'
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Un dernier mot de la part d'Owise</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#848499;">
      Bonjour ${prenom},<br>
      Il y a une semaine, vous nous avez contactés pour un transfert VTC.<br>
      C'est notre dernier message — nous ne voulons pas vous importuner.
    </p>

    <div style="background:#09091A;border-radius:12px;padding:24px;margin-bottom:24px;text-align:center;">
      <p style="margin:0 0 4px;font-size:12px;color:#848499;text-transform:uppercase;letter-spacing:.1em;">Pour vous, une offre directe</p>
      <p style="margin:0 0 16px;font-size:16px;color:#EDE8DF;font-weight:600;">
        ${origin.split(',')[0]} → ${destination.split(',')[0]}
        ${price ? `<br><span style="color:#C9A84C;font-size:22px;">${price} €</span> tarif fixe` : ''}
      </p>
      <p style="margin:0 0 20px;font-size:13px;color:#848499;">
        Réservez via WhatsApp ou téléphone — nous confirmons immédiatement.
      </p>
      <a href="https://wa.me/33619106356?text=Bonjour%2C%20je%20voudrais%20réserver%20un%20VTC%20${encodeURIComponent(origin.split(',')[0])}%20vers%20${encodeURIComponent(destination.split(',')[0])}"
         style="display:inline-block;background:#25D366;color:#fff;text-decoration:none;padding:12px 28px;border-radius:8px;font-size:14px;font-weight:700;margin-bottom:10px;">
        Réserver via WhatsApp →
      </a>
      <br>
      <a href="${siteUrl}/reserver"
         style="display:inline-block;background:transparent;color:#EDE8DF;text-decoration:none;padding:10px 24px;border-radius:8px;font-size:13px;border:1px solid rgba(237,232,223,.2);">
        Réserver en ligne →
      </a>
    </div>

    <p style="margin:0;font-size:11px;color:#CCCCCC;text-align:center;">
      Vous ne souhaitez plus recevoir nos emails ?
      <a href="${siteUrl}/api/desinscription?email=${encodeURIComponent(email)}" style="color:#C9A84C;">Se désinscrire</a>
    </p>
  `)
  await send(email, `Owise — Dernière chance pour votre transfert VTC`, html)
}

// ── 6. Annulation ────────────────────────────────────────────────────────────

export async function envoyerAnnulation(params: {
  destinataireEmail: string
  destinatairePrenom: string
  role: 'client' | 'chauffeur'
  adresseDepart: string
  adresseArrivee: string
  datePrevue: string
  refCourse: string
}) {
  const { destinataireEmail, destinatairePrenom, role, adresseDepart, adresseArrivee, datePrevue, refCourse } = params

  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Course annulée</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#848499;">
      ${role === 'client'
        ? `Bonjour ${destinatairePrenom}, votre course du ${fmtDate(datePrevue)} a été annulée.`
        : `Bonjour ${destinatairePrenom}, la course du ${fmtDate(datePrevue)} qui vous était assignée a été annulée.`
      }
    </p>

    <div style="background:#FFF5F5;border:1px solid #FECACA;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Référence', `#${refCourse}`)}
        ${row('Date', fmtDate(datePrevue))}
        ${row('Heure', fmtTime(datePrevue))}
        ${row('Départ', adresseDepart)}
        ${row('Arrivée', adresseArrivee)}
      </table>
    </div>

    ${role === 'client' ? `<p style="margin:0;font-size:13px;color:#555;">Pour toute question : <a href="mailto:${ADMIN_EMAIL}" style="color:#C9A84C;">${ADMIN_EMAIL}</a></p>` : ''}
  `)

  await send(destinataireEmail, `Course annulée #${refCourse} – ${fmtDate(datePrevue)}`, html)
}

// ── 7. Infos course — chauffeur externe / sous-traitant (envoi manuel) ──────
//
// Le prix n'apparaît que si paiementABord est vrai — sinon le chauffeur
// externe n'a pas à connaître le tarif (paiement géré par la plateforme).

export async function envoyerInfosCourseEmail(params: InfosCourseParams & {
  destinataireEmail: string
  destinataireNom: string | null
  /**
   * Encart affiché en tête, quand cet envoi en REMPLACE un précédent.
   *
   * Sans lui, un chauffeur dont la date ou l'adresse vient de changer reçoit
   * un e-mail qui ressemble trait pour trait au précédent : il le survole et
   * ne voit pas la différence. C'est arrivé le 2026-12-07, où deux courses
   * ont changé de date à trois jours du départ.
   *
   * Même rôle, même apparence et même nom que le `note` de
   * `envoyerConfirmationClient` : une seule façon de dire « ceci remplace un
   * envoi précédent », pas deux.
   */
  note?: string
}) {
  const {
    destinataireEmail, destinataireNom, ref, adresseDepart, adresseArrivee, etapes, datePrevue,
    nbPassagers, typeVehicule, numVolTrain, terminal, heureArriveeVol,
    passagerNom, passagerTel, notes, paiementABord, prix, note,
  } = params

  // Les arrêts intermédiaires manquaient à cet e-mail comme au message texte :
  // un chauffeur externe partait sans savoir qu'il devait s'arrêter en route.
  const arrets = (etapes ?? []).filter(e => e?.trim())

  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Course à effectuer</h2>
    <p style="margin:0 0 ${note ? '16' : '24'}px;font-size:14px;color:#848499;">
      Bonjour${destinataireNom ? ` ${destinataireNom}` : ''}, voici les informations d'une course OWISE.
    </p>
    ${note ? `<div style="margin:0 0 24px;padding:12px 16px;border-radius:8px;background:#FDF6E3;border:1px solid rgba(201,168,76,.35);font-size:13px;color:#6B5518;line-height:1.55;">${note}</div>` : ''}
    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Référence', `#${ref}`)}
        ${row('Date', fmtDate(datePrevue))}
        ${row('Heure', fmtTime(datePrevue))}
        ${row('Départ', adresseDepart)}
        ${arrets.map((e, i) => row(`Étape ${i + 1}`, e)).join('')}
        ${row('Arrivée', adresseArrivee)}
        ${row('Passagers', String(nbPassagers))}
        ${row('Véhicule', TYPE_VEHICULE_LABEL[typeVehicule])}
        ${numVolTrain ? row('Vol / Train', `${numVolTrain}${terminal ? ' — ' + terminal : ''}${heureArriveeVol ? ' — ' + heureArriveeVol : ''}`) : ''}
        ${passagerNom ? row('Client', `${passagerNom}${passagerTel ? ' — ' + passagerTel : ''}`) : ''}
        ${paiementABord && prix != null ? row('Montant à percevoir', `${formaterMontant(prix)} (paiement à bord)`) : ''}
        ${notes ? row('Notes', notes) : ''}
      </table>
    </div>
    <p style="margin:0;font-size:12px;color:#848499;">
      Questions : <a href="mailto:${ADMIN_EMAIL}" style="color:#C9A84C;">${ADMIN_EMAIL}</a>
    </p>
  `)

  /* Le sujet dit lui aussi que quelque chose a change : un chauffeur trie ses
     messages au sujet, pas au corps. Deux e-mails au sujet identique se
     confondent dans une liste. */
  const sujet = note
    ? `[OWISE] MODIFIÉ — Course #${ref} – ${fmtDate(datePrevue)} à ${fmtTime(datePrevue)}`
    : `[OWISE] Course #${ref} – ${fmtDate(datePrevue)} à ${fmtTime(datePrevue)}`
  /* Le verdict de `send` REMONTE jusqu'à l'appelant (ajouté le 2026-12-07).
     Il était avalé ici : l'écran aurait affiché « chauffeur prévenu » sur un
     envoi que Resend avait refusé. C'est la variante exacte du défaut qui a
     créé ce dossier — une adresse morte, et un système qui compte l'envoi
     comme réussi. Un journal ne doit jamais dire plus que ce qui s'est passé. */
  return await send(destinataireEmail, sujet, html)
}

// ── 14. Devis commercial ─────────────────────────────────────────────────────

/**
 * Le devis part d'une adresse à laquelle on peut RÉPONDRE.
 *
 * Tous les autres messages d'Owise sortent de `noreply@owise.fr` : ce sont
 * des notifications. Un devis, lui, attend une réponse — un secrétariat qui
 * écrit à « noreply » écrit dans le vide. Le domaine étant déjà vérifié chez
 * Resend, aucune boîte n'est à créer : `replyTo` redirige vers la messagerie
 * de l'exploitant.
 */
export const FROM_DEVIS = 'OWISE <devis@owise.fr>'

/** L'adresse vers laquelle les réponses au devis sont redirigées. */
export const REPONSE_DEVIS = ADMIN_EMAIL

/**
 * Envoie un devis, le PDF en pièce jointe.
 *
 * Seul envoi du fichier à REMONTER ses erreurs. Les autres les avalent, et
 * c'est voulu : une confirmation de course ne doit pas faire échouer la
 * création de la course. Ici, l'exploitant vient de cliquer « Envoyer » et
 * attend un verdict — un échec silencieux lui ferait croire que le devis est
 * parti, et il n'enverrait rien d'autre.
 */
export async function envoyerDevisClient(params: {
  message: EmailDevis
  pdf?: PieceJointe
}): Promise<void> {
  const { message, pdf } = params

  if (!message.destinataire) {
    throw new Error("Ce devis n'a pas d'adresse e-mail client : renseignez-la avant d'envoyer.")
  }

  /* Le garde-fou qui manquait le 2026-11-02 : un reste de modèle ne part pas. */
  const trou = trouRestant(message.texte)
  if (trou) {
    throw new Error(
      `Le message contient encore « ${trou} » — un reste de modèle. `
      + `Corrigez les notes du devis avant d'envoyer.`)
  }

  if (!resend) {
    throw new Error("L'envoi d'e-mails n'est pas configuré sur ce serveur (RESEND_API_KEY absente).")
  }

  const { error } = await resend.emails.send({
    from: FROM_DEVIS,
    to: message.destinataire,
    replyTo: REPONSE_DEVIS,
    subject: message.sujet,
    html: message.html,
    text: message.texte,
    ...(pdf ? { attachments: [pdf] } : {}),
  })

  if (error) throw new Error(`L'envoi a échoué : ${error.message}`)
}

// ── Refus d'une demande de devis ─────────────────────────────────────────────

/**
 * Dire à un client qu'on ne peut pas assurer son trajet.
 *
 * Pourquoi cet e-mail existe. Jusqu'au 2026-11-07, refuser une demande se
 * faisait avec le bouton « supprimer » : la ligne disparaissait de l'écran et
 * le client n'était prévenu de RIEN. Il attendait une réponse qui ne viendrait
 * jamais — et une demande de transfert se prépare des semaines à l'avance,
 * donc ce silence lui coûtait un vrai rendez-vous manqué.
 *
 * Le `motif` est écrit par l'exploitant, et c'est volontaire : lui seul sait
 * pourquoi il refuse. Sans motif, le message reste sobre et n'invente rien —
 * la règle du projet interdit d'écrire au client une raison qu'on ne connaît
 * pas. On donne toujours le téléphone : un refus par courrier doit laisser
 * une porte ouverte vers quelqu'un.
 */
export async function envoyerRefusDevis(params: {
  clientEmail: string
  clientPrenom: string
  adresseDepart: string
  adresseArrivee: string
  /** Date du trajet demandé. Facultative : un devis peut ne pas en porter. */
  datePrevue?: string | null
  /** Raison écrite par l'exploitant. Rien n'est inventé si elle est absente. */
  motif?: string | null
}): Promise<boolean> {
  const { clientEmail, clientPrenom, adresseDepart, adresseArrivee, datePrevue, motif } = params
  const tel = '+33 6 19 10 63 56'
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Votre demande de transfert</h2>
    <p style="margin:0 0 20px;font-size:14px;color:#09091A;line-height:1.7;">
      Bonjour ${clientPrenom},<br><br>
      Merci de votre demande. Nous ne sommes malheureusement pas en mesure
      d'assurer ce trajet${motif ? ` : ${motif}` : '.'}
    </p>
    <div style="background:#F8F6F1;border:1px solid rgba(201,168,76,.25);border-radius:10px;padding:18px 22px;margin-bottom:24px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Départ', adresseDepart)}
        ${row('Arrivée', adresseArrivee)}
        ${datePrevue ? row('Date', fmtDate(datePrevue)) : ''}
      </table>
    </div>
    <p style="margin:0 0 8px;font-size:14px;color:#09091A;line-height:1.7;">
      Si vos dates ou votre trajet peuvent bouger, appelez-nous : nous trouverons
      peut-être une solution ensemble.
    </p>
    <p style="margin:0;font-size:15px;color:#09091A;font-weight:600;">
      <a href="tel:+33619106356" style="color:#C9A84C;text-decoration:none;">${tel}</a>
    </p>
  `)
  return await send(clientEmail, 'Votre demande de transfert — Owise', html)
}

// ── Réservation bloquée, en attente de validation ────────────────────────────

/**
 * Dire au client que sa carte est BLOQUÉE, pas débitée.
 *
 * Ce message est le seul qu'il recevra avant la réponse de l'exploitant, et
 * c'est lui qui décide s'il passe un bon ou un mauvais moment. Trois choses
 * doivent y être, sans détour :
 *   · sa carte n'est PAS débitée — la somme est seulement retenue ;
 *   · sous combien de temps il aura une réponse ;
 *   · que s'il n'y a pas de véhicule, il ne paiera rien.
 *
 * Il ne doit SURTOUT pas lire « votre course est confirmée » : elle ne l'est
 * pas. Un client qui croit sa course réservée ne cherche pas d'autre
 * solution, et découvre trop tard qu'il n'en avait pas.
 */
export async function envoyerDemandeBloquee(params: {
  clientEmail: string
  clientPrenom: string
  adresseDepart: string
  adresseArrivee: string
  datePrevue: string
  typeVehicule: string
  nbPassagers: number
  montantBloque: number
  refCourse: string
  /** Délai de réponse annoncé, en heures. */
  delaiHeures?: number
}): Promise<boolean> {
  const {
    clientEmail, clientPrenom, adresseDepart, adresseArrivee, datePrevue,
    typeVehicule, nbPassagers, montantBloque, refCourse, delaiHeures = 48,
  } = params
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Votre demande est enregistrée</h2>
    <p style="margin:0 0 20px;font-size:14px;color:#09091A;line-height:1.7;">
      Bonjour ${clientPrenom},<br><br>
      Nous avons bien reçu votre demande. Un véhicule ${nbPassagers} places dépend
      de la disponibilité de nos partenaires : nous la vérifions et nous vous
      répondons <strong>sous ${delaiHeures} heures</strong>.
    </p>
    <div style="background:#FFF8E8;border:1px solid rgba(201,168,76,.45);border-radius:10px;padding:18px 22px;margin-bottom:22px;">
      <p style="margin:0;font-size:14px;color:#09091A;line-height:1.75;">
        <strong>Votre carte n'a pas été débitée.</strong><br>
        La somme de ${formaterMontant(montantBloque)} est simplement retenue par votre banque.
        Elle ne sera prélevée que si nous vous confirmons la course.<br>
        <strong>Si nous ne pouvons pas assurer ce trajet, vous ne paierez rien</strong>
        et la retenue sera levée.
      </p>
    </div>
    <div style="background:#F8F6F1;border:1px solid rgba(0,0,0,.07);border-radius:10px;padding:18px 22px;margin-bottom:22px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Référence', `#${refCourse}`)}
        ${row('Date', fmtDate(datePrevue))}
        ${row('Heure', fmtTime(datePrevue))}
        ${row('Départ', adresseDepart)}
        ${row('Arrivée', adresseArrivee)}
        ${row('Véhicule', typeVehicule)}
        ${row('Passagers', String(nbPassagers))}
        ${row('Montant retenu', formaterMontant(montantBloque))}
      </table>
    </div>
    <p style="margin:0;font-size:13px;color:#848499;line-height:1.7;">
      Une question d'ici là ? Appelez-nous au
      <a href="tel:+33619106356" style="color:#C9A84C;text-decoration:none;font-weight:600;">+33 6 19 10 63 56</a>.
    </p>
  `)
  return await send(clientEmail, `Demande reçue — nous confirmons sous ${delaiHeures} h · #${refCourse}`, html)
}

// ── AUTOCAR : plateforme de mise en relation (AUTOCAR.md § 9) ────────────────
// Owise n'est PAS le transporteur : chaque message destiné à un client le redit.

const MENTION_INTERMEDIAIRE_AUTOCAR = "Owise vous met en relation avec des autocaristes inscrits. Le transport est assuré et facturé par l'autocariste que vous choisissez, seul responsable de son exécution."
const bouton = (href: string, texte: string) =>
  `<a href="${href}" style="display:inline-block;background:#C9A84C;color:#09091A;text-decoration:none;padding:12px 24px;border-radius:8px;font-size:14px;font-weight:600;">${texte}</a>`
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))

/** Le lien privé d'un autocariste : à l'inscription, ou quand il le redemande. */
export async function envoyerLienAutocariste(p: { email: string; raisonSociale: string; lien: string; nouveau: boolean }): Promise<boolean> {
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">${p.nouveau ? 'Bienvenue sur la plateforme autocar' : 'Votre lien d\'accès'}</h2>
    <p style="margin:0 0 20px;font-size:14px;color:#555;line-height:1.6;">Bonjour ${esc(p.raisonSociale)},<br>${p.nouveau
      ? 'votre inscription est enregistrée. Déposez vos pièces (licence, assurance, URSSAF, Kbis) : dès qu\'elles sont vérifiées, vous recevez les demandes de votre zone.'
      : 'voici le lien de votre espace partenaire.'}</p>
    <p style="margin:0 0 24px;">${bouton(p.lien, 'Ouvrir mon espace')}</p>
    <p style="margin:0;font-size:12px;color:#848499;line-height:1.6;">Ce lien est personnel : ne le transférez pas. Il remplace un mot de passe.</p>
  `)
  return send(p.email, p.nouveau ? '[OWISE Autocar] Votre espace partenaire' : '[OWISE Autocar] Votre lien d\'accès', html)
}

/** Alerte à l'exploitant : un autocariste s'est inscrit et attend sa validation. */
export async function envoyerAdminNouvelAutocariste(p: { raisonSociale: string; siren: string; registre: string }): Promise<boolean> {
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Nouvel autocariste à valider</h2>
    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin:16px 0 24px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Entreprise', esc(p.raisonSociale))}
        ${row('SIREN', p.siren)}
        ${row('Registre', esc(p.registre))}
      </table>
    </div>
    ${bouton(`${process.env.NEXT_PUBLIC_SITE_URL ?? 'https://owise.fr'}/admin/autocar`, 'Voir dans l\'administration')}
  `)
  return send(ADMIN_EMAIL, `[OWISE Autocar] À valider — ${p.raisonSociale}`, html)
}

/** Une demande de transport arrive chez un autocariste éligible. Aucune coordonnée du client. */
export async function envoyerDemandeAutocariste(p: { email: string; raisonSociale: string; reference: string; lignes: [string, string][]; lien: string; delaiHeures: number }): Promise<boolean> {
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Nouvelle demande de transport</h2>
    <p style="margin:0 0 16px;font-size:14px;color:#555;">Bonjour ${esc(p.raisonSociale)}, une demande de votre zone attend votre prix. Le client attend une réponse sous ${p.delaiHeures} h à compter de cet envoi.</p>
    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Référence', p.reference)}
        ${p.lignes.map(([k, v]) => row(esc(k), esc(v))).join('')}
      </table>
    </div>
    <p style="margin:0 0 20px;">${bouton(p.lien, 'Répondre avec mon prix')}</p>
    <p style="margin:0 0 12px;font-size:12px;color:#848499;">Les coordonnées du client vous sont transmises s'il accepte votre offre.</p>
    <p style="margin:0;font-size:11.5px;color:#9B9B9B;line-height:1.6;">Pourquoi vous recevez cet e-mail : votre adresse professionnelle provient du <b>registre national des entreprises de transport public routier de personnes</b>, tenu par l'État, et de l'annuaire des entreprises. Owise l'utilise pour vous transmettre les demandes de votre zone, au titre de son intérêt légitime. <b>Vous pouvez demander à ne plus être sollicité à tout moment</b>, et exercer vos droits d'accès, de rectification, d'effacement et d'opposition, en écrivant à owise.entreprise@gmail.com. Le détail est à l'article 11 des conditions des autocaristes.</p>
  `)
  return send(p.email, `[OWISE Autocar] Demande ${p.reference} — ${p.lignes[0]?.[1] ?? ''}`, html)
}

/** Le client reçoit une nouvelle offre sur sa demande. */
export async function envoyerOffreRecueClient(p: { email: string; reference: string; nbOffres: number; lien: string }): Promise<boolean> {
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">${p.nbOffres > 1 ? `${p.nbOffres} offres` : 'Une offre'} pour votre demande</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#555;">Un autocariste a répondu à votre demande ${p.reference}. Comparez les prix, les conditions et les avis, puis choisissez.</p>
    <p style="margin:0 0 24px;">${bouton(p.lien, 'Comparer les offres')}</p>
    <p style="margin:0;font-size:12px;color:#848499;line-height:1.6;">${MENTION_INTERMEDIAIRE_AUTOCAR}</p>
  `)
  return send(p.email, `Nouvelle offre pour votre transport en autocar · ${p.reference}`, html)
}

/** Le client a envoyé sa demande : accusé de réception, lien privé vers ses offres. */
export async function envoyerDemandeRecueClient(p: { email: string; nom: string; reference: string; lien: string; delaiHeures: number; estimation: string | null }): Promise<boolean> {
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Votre demande est enregistrée</h2>
    <p style="margin:0 0 16px;font-size:14px;color:#555;line-height:1.6;">Bonjour ${esc(p.nom)}, votre demande nous est bien parvenue. Nous la préparons pour des autocaristes dont la licence est à jour : dès qu'elle leur est transmise, ils disposent de ${p.delaiHeures} h, à titre indicatif, pour déposer leur prix. Leurs offres s'afficheront sur votre page privée, et vous êtes libre de n'en retenir aucune.</p>
    ${p.estimation ? `<p style="margin:0 0 20px;font-size:14px;color:#555;">Estimation Owise : <strong>${p.estimation} TTC</strong> — indicative ; chaque autocariste propose son propre prix.</p>` : ''}
    <p style="margin:0 0 24px;">${bouton(p.lien, 'Suivre ma demande')}</p>
    <p style="margin:0;font-size:12px;color:#848499;line-height:1.6;">Référence ${p.reference}. ${MENTION_INTERMEDIAIRE_AUTOCAR}</p>
  `)
  return send(p.email, `Demande de transport en autocar ${p.reference} — enregistrée`, html)
}

/** Alerte à l'exploitant : une demande attend d'être envoyée aux autocaristes. */
export async function envoyerAdminNouvelleDemandeAutocar(p: { reference: string; lignes: [string, string][] }): Promise<boolean> {
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Nouvelle demande autocar à solliciter</h2>
    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin:16px 0 24px;">
      <table width="100%" cellpadding="0" cellspacing="0">${row('Référence', p.reference)}${p.lignes.map(([k, v]) => row(esc(k), esc(v))).join('')}</table>
    </div>
    ${bouton(`${process.env.NEXT_PUBLIC_SITE_URL ?? 'https://owise.fr'}/admin/autocar`, 'Solliciter les autocaristes')}
  `)
  return send(ADMIN_EMAIL, `[OWISE Autocar] Demande ${p.reference} à solliciter`, html)
}

/** Le client a choisi une offre : les coordonnées de SON autocariste, qui est son seul vendeur. */
export async function envoyerOffreAccepteeClient(p: { email: string; reference: string; autocariste: string; siren: string; telephone: string | null; emailAutocariste: string; prix: string; voyage: [string, string][]; inclus: string; paiement: string; annulation: string; message: string | null }): Promise<boolean> {
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Vous avez choisi ${esc(p.autocariste)}</h2>
    <p style="margin:0 0 16px;font-size:14px;color:#555;line-height:1.6;">Le contrat de transport est conclu avec l'autocariste aux conditions de son offre. Il vous contacte pour organiser le voyage et vous facturer directement. Vous pouvez aussi le joindre :</p>
    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Autocariste', esc(p.autocariste))}${row('SIREN', p.siren)}${row('E-mail', esc(p.emailAutocariste))}${p.telephone ? row('Téléphone', esc(p.telephone)) : ''}${row('Prix de son offre', `${p.prix} TTC`)}${row('Référence', p.reference)}
      </table>
    </div>
    <h3 style="margin:0 0 8px;font-size:15px;color:#09091A;">L'offre que vous avez acceptée</h3>
    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <table width="100%" cellpadding="0" cellspacing="0">${p.voyage.map(([k, v]) => row(esc(k), esc(v))).join('')}${row('Ce que comprend le prix', esc(p.inclus))}${row('Paiement', esc(p.paiement))}${row('Annulation', esc(p.annulation))}${p.message ? row('À savoir', esc(p.message)) : ''}</table>
    </div>
    <p style="margin:0;font-size:12px;color:#848499;line-height:1.6;">${MENTION_INTERMEDIAIRE_AUTOCAR} Vous payez l'autocariste directement, selon son offre : Owise ne vous demandera jamais de paiement.</p>
  `)
  return send(p.email, `Votre autocariste pour ${p.reference} : ${p.autocariste}`, html)
}

/** L'autocariste est choisi : coordonnées du client, et rappel de la commission. */
export async function envoyerOffreAccepteeAutocariste(p: { email: string; raisonSociale: string; reference: string; client: string; emailClient: string; telephoneClient: string | null; prix: string; commission: string; lignes: [string, string][]; inclus: string; paiement: string; annulation: string; lienVoyage: string }): Promise<boolean> {
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Le client vous a choisi</h2>
    <p style="margin:0 0 16px;font-size:14px;color:#555;line-height:1.6;">Bonjour ${esc(p.raisonSociale)}, le contrat de transport est conclu aux conditions de votre offre. Contactez le client pour organiser le voyage et lui adresser votre facture ou votre demande d'acompte. Vous êtes son seul transporteur et vendeur.</p>
    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Référence', p.reference)}${row('Client', esc(p.client))}${row('E-mail', esc(p.emailClient))}${p.telephoneClient ? row('Téléphone', esc(p.telephoneClient)) : ''}${p.lignes.map(([k, v]) => row(esc(k), esc(v))).join('')}${row('Votre prix', `${p.prix} TTC`)}${row('Ce que comprend le prix', esc(p.inclus))}${row('Paiement', esc(p.paiement))}${row('Annulation', esc(p.annulation))}${row('Commission due si le voyage a lieu', p.commission)}
      </table>
    </div>
    <p style="margin:0 0 8px;font-size:14px;color:#555;line-height:1.6;"><strong>Au plus tard la veille du départ</strong>, indiquez le prénom du conducteur, l'immatriculation du car et un numéro joignable le jour même : le client les reçoit pour rassurer son groupe (article 7 de vos conditions). Gardez ce lien, il vous servira aussi en cas de changement.</p>
    <p style="margin:0 0 20px;">${bouton(p.lienVoyage, 'Indiquer le conducteur et le car')}</p>
    <p style="margin:0;font-size:12px;color:#848499;line-height:1.6;">Client présenté par la plateforme : conclure ce voyage en dehors de la plateforme reste soumis à la commission (article 10 de vos conditions).</p>
    <p style="margin:12px 0 0;font-size:12px;color:#848499;line-height:1.6;">Il vous appartient de déclarer les revenus tirés de ce voyage et d'acquitter les impôts et cotisations correspondants (article 242 bis du Code général des impôts) : <a href="https://www.impots.gouv.fr" style="color:#C9A84C;">impots.gouv.fr</a> · <a href="https://www.urssaf.fr" style="color:#C9A84C;">urssaf.fr</a>.</p>
  `)
  return send(p.email, `[OWISE Autocar] ${p.reference} : le client vous a choisi`, html)
}

/** Prix donné par téléphone : l'autocariste le CONFIRME lui-même avant que le client le voie. */
export async function envoyerConfirmationPrixAutocariste(p: { email: string; raisonSociale: string; reference: string; lignes: [string, string][]; prix: string; lien: string }): Promise<boolean> {
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Confirmez votre prix</h2>
    <p style="margin:0 0 16px;font-size:14px;color:#555;line-height:1.6;">Bonjour ${esc(p.raisonSociale)}, voici le prix que vous nous avez donné. Il ne sera présenté au client qu'après votre confirmation.</p>
    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <table width="100%" cellpadding="0" cellspacing="0">${row('Référence', p.reference)}${p.lignes.map(([k, v]) => row(esc(k), esc(v))).join('')}${row('Votre prix', `${p.prix} TTC`)}</table>
    </div>
    <p style="margin:0 0 20px;">${bouton(p.lien, 'Confirmer ou corriger mon prix')}</p>
  `)
  return send(p.email, `[OWISE Autocar] ${p.reference} : confirmez votre prix`, html)
}


// ── AUTOCAR : relances automatiques de la plateforme ─────────────────────────
// Décidées par src/modules/autocar/relances-plateforme.ts, envoyées par le cron
// /api/cron/autocar-relances. Chaque message ne part qu'une fois.

/** Rappel à un autocariste sollicité qui n'a pas encore répondu. Nouveau lien : l'ancien est remplacé. */
export async function envoyerRappelSollicitationAutocariste(p: { email: string; raisonSociale: string; reference: string; lignes: [string, string][]; lien: string }): Promise<boolean> {
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Une demande attend votre réponse</h2>
    <p style="margin:0 0 16px;font-size:14px;color:#555;line-height:1.6;">Bonjour ${esc(p.raisonSociale)}, le client attend encore des offres pour ce voyage. Vous êtes libre d'y répondre avec le prix de votre choix, ou de la décliner.</p>
    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <table width="100%" cellpadding="0" cellspacing="0">${row('Référence', p.reference)}${p.lignes.map(([k, v]) => row(esc(k), esc(v))).join('')}</table>
    </div>
    <p style="margin:0 0 20px;">${bouton(p.lien, 'Répondre ou décliner')}</p>
    <p style="margin:0;font-size:12px;color:#848499;">Ce lien remplace celui du premier message.</p>
  `)
  return send(p.email, `[OWISE Autocar] Rappel — demande ${p.reference}`, html)
}

/** Rappel : un prix donné par téléphone n'est pas encore confirmé, donc pas montré au client. */
export async function envoyerRappelConfirmationPrix(p: { email: string; raisonSociale: string; reference: string; prix: string; lien: string }): Promise<boolean> {
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Votre prix n'est pas encore visible</h2>
    <p style="margin:0 0 16px;font-size:14px;color:#555;line-height:1.6;">Bonjour ${esc(p.raisonSociale)}, le prix de ${p.prix} TTC que vous nous avez donné pour la demande ${p.reference} ne sera présenté au client qu'après votre confirmation écrite. Vous pouvez aussi le corriger.</p>
    <p style="margin:0 0 20px;">${bouton(p.lien, 'Confirmer ou corriger mon prix')}</p>
    <p style="margin:0;font-size:12px;color:#848499;">Ce lien remplace celui du premier message.</p>
  `)
  return send(p.email, `[OWISE Autocar] ${p.reference} : votre prix attend votre confirmation`, html)
}

/** Alerte à l'exploitant : le délai annoncé au client est passé sans aucune offre visible. */
export async function envoyerAdminDemandeSansOffre(p: { reference: string; lignes: [string, string][] }): Promise<boolean> {
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#D95454;font-weight:600;">Aucune offre dans le délai annoncé</h2>
    <p style="margin:0 0 16px;font-size:14px;color:#555;">Le client n'a encore reçu aucune offre. Relancez des autocaristes par téléphone, ou prévenez le client.</p>
    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin:0 0 24px;">
      <table width="100%" cellpadding="0" cellspacing="0">${row('Référence', p.reference)}${p.lignes.map(([k, v]) => row(esc(k), esc(v))).join('')}</table>
    </div>
    ${bouton(`${process.env.NEXT_PUBLIC_SITE_URL ?? 'https://owise.fr'}/admin/autocar`, 'Ouvrir le pilotage')}
  `)
  return send(ADMIN_EMAIL, `[OWISE Autocar] ${p.reference} : aucune offre dans le délai`, html)
}

/** Le client a des offres, dont une expire bientôt. */
export async function envoyerOffreBientotExpireeClient(p: { email: string; nom: string; reference: string; expireLe: string; lien: string }): Promise<boolean> {
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Une offre expire bientôt</h2>
    <p style="margin:0 0 16px;font-size:14px;color:#555;line-height:1.6;">Bonjour ${esc(p.nom)}, au moins une offre reçue pour votre demande ${p.reference} n'est valable que jusqu'au ${esc(p.expireLe)}. Après cette date, l'autocariste n'est plus tenu par son prix. Vous restez libre de n'en retenir aucune.</p>
    <p style="margin:0 0 24px;">${bouton(p.lien, 'Voir les offres')}</p>
    <p style="margin:0;font-size:12px;color:#848499;line-height:1.6;">${MENTION_INTERMEDIAIRE_AUTOCAR}</p>
  `)
  return send(p.email, `Votre transport en autocar ${p.reference} : une offre expire le ${p.expireLe}`, html)
}

/** Après le retour : le voyage a-t-il eu lieu ? Réponse par simple retour d'e-mail. */
export async function envoyerVoyageADeclarer(p: { email: string; nom: string; reference: string; role: 'client' | 'autocariste'; jourRetour: string; reputeLe: string; lien?: string; dernier?: boolean }): Promise<boolean> {
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">${p.dernier ? 'Dernier rappel : votre voyage a-t-il eu lieu ?' : 'Votre voyage a-t-il eu lieu ?'}</h2>
    <p style="margin:0 0 16px;font-size:14px;color:#555;line-height:1.6;">Bonjour ${esc(p.nom)}, le voyage ${p.reference} était prévu jusqu'au ${esc(p.jourRetour)}. ${p.lien ? 'Dites-nous en deux minutes s’il a eu lieu, si le car et le prix étaient ceux promis, et notez l’autocariste : vos réponses guideront les prochains groupes.' : 'Répondez simplement à cet e-mail par « oui » ou par « non » (en précisant, si besoin, ce qui s’est passé).'}</p>
    ${p.lien ? `<p style="margin:0 0 20px;">${bouton(p.lien, 'Donner mon avis')}</p>` : ''}
    <p style="margin:0;font-size:12px;color:#848499;line-height:1.6;">${p.role === 'autocariste'
      ? `Sans réponse de votre part ni du client d'ici le ${esc(p.reputeLe)}, le voyage est réputé avoir eu lieu et la commission est facturée, sauf preuve contraire de votre part (article 9 de vos conditions).`
      : `Votre réponse sert uniquement à constater que le service a été rendu ; elle ne vous engage à rien. ${MENTION_INTERMEDIAIRE_AUTOCAR}<br><br>Vous pouvez vous opposer à ces invitations à tout moment, et exercer vos droits sur vos données, en écrivant à owise.entreprise@gmail.com.`}</p>
  `)
  return send(p.email, `${p.role === 'autocariste' ? '[OWISE Autocar] ' : ''}Voyage ${p.reference} : ${p.dernier ? `dernier rappel avant le ${p.reputeLe}` : 'a-t-il eu lieu ?'}`, html)
}

/** Commission échue et impayée. La facture est jointe à nouveau. */
export async function envoyerRelanceCommission(p: { email: string; raisonSociale: string; numero: string; montant: number; echeance: string; joursRetard: number; second: boolean; factureId: string }): Promise<boolean> {
  let pieceJointe: PieceJointe | null = null
  try {
    const pdf = await genererFacturePdf(p.factureId)
    if (pdf) pieceJointe = { filename: pdf.nomFichier, content: Buffer.from(pdf.contenu) }
  } catch (e) { console.error(`[FACTURE PDF] relance commission ${p.numero} :`, e) }
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#D95454;font-weight:600;">${p.second ? 'Second rappel : facture impayée' : 'Facture de commission échue'}</h2>
    <p style="margin:0 0 16px;font-size:14px;color:#555;line-height:1.6;">Bonjour ${esc(p.raisonSociale)}, nous n'avons pas reçu le règlement de la facture ci-dessous, échue depuis ${p.joursRetard} jour${p.joursRetard > 1 ? 's' : ''}. Si le virement est parti, merci de ne pas tenir compte de ce message.</p>
    <div style="background:#FFF5F5;border:1px solid #FECACA;border-radius:10px;padding:20px 24px;margin-bottom:20px;">
      <table width="100%" cellpadding="0" cellspacing="0">${row('Facture', p.numero)}${row('Montant', `<strong>${formaterMontant(p.montant)}</strong>`)}${row('Échéance', esc(p.echeance))}</table>
    </div>
    <p style="margin:0;font-size:12px;color:#848499;line-height:1.6;">Règlement par virement : les coordonnées bancaires figurent sur la facture jointe. Conformément à l'article 9 de vos conditions, tout retard entraîne des pénalités au taux de refinancement de la BCE majoré de 10 points et une indemnité forfaitaire de 40 € pour frais de recouvrement (art. L441-10 du Code de commerce)${p.second ? ", et peut conduire à la suspension de la transmission de nouvelles demandes jusqu'au règlement" : ''}.</p>
  `)
  return send(p.email, `[OWISE Autocar] ${p.second ? 'Second rappel' : 'Rappel'} — facture ${p.numero} échue`, html, pieceJointe ? [pieceJointe] : undefined)
}

/** Alerte à l'exploitant : commission impayée depuis longtemps. */
export async function envoyerAdminCommissionImpayee(p: { raisonSociale: string; numero: string; montant: number; joursRetard: number }): Promise<boolean> {
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#D95454;font-weight:600;">Commission impayée depuis ${p.joursRetard} jours</h2>
    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin:16px 0 24px;">
      <table width="100%" cellpadding="0" cellspacing="0">${row('Autocariste', esc(p.raisonSociale))}${row('Facture', p.numero)}${row('Montant', formaterMontant(p.montant))}</table>
    </div>
    <p style="margin:0 0 16px;font-size:13px;color:#555;">Deux rappels sont partis. Décidez d'une suspension motivée (article 12 de ses conditions) ou d'un appel.</p>
    ${bouton(`${process.env.NEXT_PUBLIC_SITE_URL ?? 'https://owise.fr'}/admin/autocar`, 'Ouvrir le pilotage')}
  `)
  return send(ADMIN_EMAIL, `[OWISE Autocar] Commission ${p.numero} impayée — ${p.raisonSociale}`, html)
}

/**
 * Décision touchant un autocariste : suspension, fin de participation (avec ou
 * sans préavis), rétablissement. Le règlement (UE) 2019/1150 (art. 4) impose
 * d'en donner les motifs par écrit au plus tard quand elle prend effet, et
 * 30 jours de préavis pour une fin de participation, sauf exceptions.
 */
export async function envoyerDecisionAutocariste(p: { email: string; raisonSociale: string; decision: 'suspendu' | 'exclu' | 'fin_programmee' | 'retabli'; motif: string; effetLe: string }): Promise<boolean> {
  const titre = { suspendu: 'Suspension de votre accès', exclu: 'Fin de votre participation', fin_programmee: 'Fin programmée de votre participation', retabli: 'Votre accès est rétabli' }[p.decision]
  const corps = {
    suspendu: `votre accès à la plateforme est suspendu à compter du ${esc(p.effetLe)} : vous ne recevez plus de nouvelles demandes. Les voyages déjà acceptés par un client restent dus et doivent être exécutés.`,
    exclu: `votre participation à la plateforme prend fin le ${esc(p.effetLe)}, sans préavis, pour le motif ci-dessous. Les voyages déjà acceptés par un client restent dus et doivent être exécutés.`,
    fin_programmee: `votre participation à la plateforme prendra fin le ${esc(p.effetLe)}, soit après un préavis de 30 jours, pour le motif ci-dessous. Jusqu'à cette date, rien ne change pour vous.`,
    retabli: `votre accès à la plateforme est rétabli à compter du ${esc(p.effetLe)} : vous recevez de nouveau les demandes de votre zone.`,
  }[p.decision]
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">${titre}</h2>
    <p style="margin:0 0 16px;font-size:14px;color:#555;line-height:1.6;">Bonjour ${esc(p.raisonSociale)}, ${corps}</p>
    ${p.decision === 'retabli' ? '' : `<div style="background:#F8F6F1;border-radius:10px;padding:16px 20px;margin-bottom:20px;font-size:14px;color:#09091A;"><strong>Motif :</strong> ${esc(p.motif)}</div>
    <p style="margin:0;font-size:12px;color:#848499;line-height:1.6;">Vous pouvez demander des explications ou contester cette décision en répondant à cet e-mail (article 12 de vos conditions) ; nous vous répondrons par écrit.</p>`}
  `)
  return send(p.email, `[OWISE Autocar] ${titre}`, html)
}

/** Le client a choisi un autre autocariste. On ne dit ni qui, ni à quel prix (conditions des autocaristes, art. 2). */
export async function envoyerOffreNonRetenue(p: { email: string; raisonSociale: string; reference: string }): Promise<boolean> {
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Offre non retenue</h2>
    <p style="margin:0 0 16px;font-size:14px;color:#555;line-height:1.6;">Bonjour ${esc(p.raisonSociale)}, le client de la demande ${p.reference} a choisi une autre offre. Votre offre n'est plus disponible. Merci d'avoir répondu : votre classement et les demandes que vous recevrez n'en dépendent pas.</p>
  `)
  return send(p.email, `[OWISE Autocar] ${p.reference} : offre non retenue`, html)
}

/** Alerte à l'exploitant : le registre national n'a pas pu être relu. Rien n'a été modifié. */
export async function envoyerAdminRegistreIllisible(p: { raison: string }): Promise<boolean> {
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#D95454;font-weight:600;">Registre des transporteurs illisible</h2>
    <p style="margin:0 0 16px;font-size:14px;color:#555;line-height:1.6;">La relecture automatique du registre national a échoué. Aucun statut d'autocariste n'a été modifié. Au-delà de 7 jours sans lecture réussie, plus aucune demande ne doit leur être transmise (article 6 des conditions clients).</p>
    <div style="background:#F8F6F1;border-radius:10px;padding:16px 20px;font-size:13px;color:#09091A;">${esc(p.raison)}</div>
  `)
  return send(ADMIN_EMAIL, '[OWISE Autocar] Registre des transporteurs : lecture impossible', html)
}

// ── AUTOCAR : la veille du départ (lot 1 « Vous savez exactement qui vient ») ──

/** L'autocariste choisi est invité (ou relancé) à donner conducteur, car et numéro du jour. */
export async function envoyerInfosVoyageDemandees(p: { email: string; raisonSociale: string; reference: string; jourDepart: string; lien: string; rappel: boolean }): Promise<boolean> {
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">${p.rappel ? 'Le client attend son conducteur' : 'Qui conduit le ' + esc(p.jourDepart) + ' ?'}</h2>
    <p style="margin:0 0 16px;font-size:14px;color:#555;line-height:1.6;">Bonjour ${esc(p.raisonSociale)}, le voyage ${p.reference} part le ${esc(p.jourDepart)}. ${p.rappel ? 'Nous n’avons pas encore reçu' : 'Indiquez dès que possible'} le prénom du conducteur, l’immatriculation du car et un numéro joignable le jour même : le client les reçoit la veille pour rassurer son groupe (article 7 de vos conditions). Une minute suffit.</p>
    <p style="margin:0 0 20px;">${bouton(p.lien, 'Indiquer le conducteur et le car')}</p>
    <p style="margin:0;font-size:12px;color:#848499;line-height:1.6;">Ce lien remplace les précédents. Il sert aussi à signaler un changement de conducteur ou de car : le client est alors prévenu aussitôt.</p>
  `)
  return send(p.email, `[OWISE Autocar] ${p.reference} : ${p.rappel ? 'rappel — ' : ''}conducteur et car du ${p.jourDepart}`, html)
}

/** Alerte à l'exploitant : départ demain (ou aujourd'hui) et toujours aucun conducteur annoncé. */
export async function envoyerAdminInfosVoyageManquantes(p: { reference: string; raisonSociale: string; telephone: string | null; jourDepart: string }): Promise<boolean> {
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">Conducteur non annoncé</h2>
    <p style="margin:0 0 16px;font-size:14px;color:#555;line-height:1.6;">Le voyage ${p.reference} part le ${esc(p.jourDepart)} et ${esc(p.raisonSociale)} n’a toujours pas indiqué le conducteur ni le car, malgré l’invitation et le rappel. Appelez-le${p.telephone ? ` au ${esc(p.telephone)}` : ''} pour vous assurer que le voyage est bien prévu.</p>
    ${bouton(`${process.env.NEXT_PUBLIC_SITE_URL ?? 'https://owise.fr'}/admin/autocar`, 'Ouvrir le pilotage')}
  `)
  return send(ADMIN_EMAIL, `[Autocar] ${p.reference} : conducteur non annoncé, départ le ${p.jourDepart}`, html)
}

/** Le client reçoit qui vient le chercher : la veille, ou aussitôt en cas de changement. */
export async function envoyerInfosVoyageClient(p: { email: string; nom: string; reference: string; autocariste: string; jourDepart: string; conducteur: string; plaque: string; modele: string | null; telephone: string; lieu: string | null; lien: string; miseAJour: boolean }): Promise<boolean> {
  const html = base(`
    <h2 style="margin:0 0 6px;font-size:22px;color:#09091A;font-weight:600;">${p.miseAJour ? 'Changement pour votre voyage' : 'Voici qui vient vous chercher'}</h2>
    <p style="margin:0 0 16px;font-size:14px;color:#555;line-height:1.6;">Bonjour ${esc(p.nom)}, ${p.miseAJour ? `${esc(p.autocariste)} a modifié les informations de votre voyage du ${esc(p.jourDepart)}. Les voici à jour :` : `votre voyage part le ${esc(p.jourDepart)}. ${esc(p.autocariste)} vous indique :`}</p>
    <div style="background:#F8F6F1;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        ${row('Conducteur', esc(p.conducteur))}${row('Car', esc(p.plaque) + (p.modele ? ' · ' + esc(p.modele) : ''))}${row('Joignable le jour même', esc(p.telephone))}${p.lieu ? row('Prise en charge', esc(p.lieu)) : ''}${row('Référence', p.reference)}
      </table>
    </div>
    <p style="margin:0 0 20px;">${bouton(p.lien, 'Voir mon voyage')}</p>
    <p style="margin:0;font-size:12px;color:#848499;line-height:1.6;">Transférez cet e-mail à votre groupe : chacun saura reconnaître le car. ${MENTION_INTERMEDIAIRE_AUTOCAR}</p>
  `)
  return send(p.email, `Votre voyage ${p.reference} : ${p.miseAJour ? 'changement de conducteur ou de car' : `votre conducteur du ${p.jourDepart}`}`, html)
}
