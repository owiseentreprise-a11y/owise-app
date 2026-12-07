/**
 * Renvoie à un client la confirmation de sa réservation, telle que le système
 * la rédige — jamais un message écrit à la main.
 *
 * POURQUOI CE SCRIPT EXISTE
 *
 * L'écran d'administration n'envoie la confirmation qu'en marge d'autre chose :
 * `validerReservationAction` l'envoie après avoir ENCAISSÉ le paiement, et
 * `refuserReservationAction` après un refus. Il n'existe aucun bouton
 * « renvoyer la confirmation » pour une course déjà acceptée dont le client
 * dit n'avoir rien reçu — le cas réel du 2026-12-07, où l'adresse e-mail
 * enregistrée comportait une faute de frappe.
 *
 * Il n'existe pas non plus de moyen de se faire envoyer la confirmation à
 * soi-même pour la relire avant de la transmettre. C'est ce que permet
 * `--a <adresse>`.
 *
 * CE QU'IL NE REFAIT PAS
 *
 * Aucun texte, aucune mise en forme, aucun format de date ou de montant n'est
 * réécrit ici. Le contenu vient en entier de `envoyerConfirmationClient`,
 * exactement comme lors d'un envoi par l'écran. Ce script lit la base et
 * passe les valeurs à la fonction du projet, rien de plus. C'est la règle du
 * projet : jamais un message écrit à la main à un vrai client.
 *
 * L'ALLER-RETOUR
 *
 * Deux courses réservées à quelques secondes d'intervalle, de A vers B puis
 * de B vers A, sont un aller-retour. `envoyerConfirmationClient` sait les
 * présenter en UN seul message grâce à son paramètre `retour` — et c'est
 * important : sans lui, le client reçoit une confirmation qui ne parle que de
 * l'aller et croit que son retour n'est pas réservé. Le script les apparie
 * donc tout seul, et dit ce qu'il a trouvé avant d'envoyer quoi que ce soit.
 *
 * RIEN NE PART SANS `--envoyer`. Par défaut, simulation.
 *
 *   npx tsx scripts/renvoyer-confirmation.mts <id-course>
 *   npx tsx scripts/renvoyer-confirmation.mts <id-course> --a moi@exemple.fr
 *   npx tsx scripts/renvoyer-confirmation.mts <id-course> --a moi@exemple.fr --envoyer
 *   npx tsx scripts/renvoyer-confirmation.mts <id-course> --envoyer   (au client)
 *
 *   --note "..."   encart en tête, pour dire que cette confirmation en
 *                  remplace une précédente (adresse corrigée, par exemple).
 *   --sans-retour  traiter la course seule, même si un retour existe.
 */
import { readFileSync } from 'fs'
import { join } from 'path'

for (const ligne of readFileSync(join(process.cwd(), '.env.local'), 'utf8').split('\n')) {
  const i = ligne.indexOf('=')
  if (i > 0) process.env[ligne.slice(0, i).trim()] ??= ligne.slice(i + 1).trim().replace(/^["'](.*)["']$/, '$1')
}

const { createAdminClient }         = await import('../src/lib/supabase/admin')
const { envoyerConfirmationClient } = await import('../src/lib/email')

const args = process.argv.slice(2)
const [courseId] = args.filter(a => !a.startsWith('--'))
const ENVOYER = args.includes('--envoyer')
const SANS_RETOUR = args.includes('--sans-retour')
const valeur = (nom: string) => { const i = args.indexOf(nom); return i >= 0 ? args[i + 1] : undefined }
const DESTINATAIRE = valeur('--a')
/* `--note-fichier` plutôt que `--note` dès qu'il y a un accent : PowerShell
   mange les accents des arguments passés à un programme, et le client
   recevrait « votre adresse a ete mise a jour ». Mesuré le 2026-12-07, sur un
   envoi réel. Le fichier est lu en UTF-8, donc rien ne se perd. */
const NOTE = valeur('--note-fichier')
  ? readFileSync(valeur('--note-fichier') as string, 'utf8').trim()
  : valeur('--note')

if (!courseId) {
  console.log('usage : npx tsx scripts/renvoyer-confirmation.mts <id-course> [--a adresse] [--note "..."] [--sans-retour] [--envoyer]')
  process.exit(1)
}
if (DESTINATAIRE && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(DESTINATAIRE)) {
  console.log(`ARRET — « ${DESTINATAIRE} » n'est pas une adresse e-mail.`)
  process.exit(1)
}

const admin = createAdminClient()
const CHAMPS = 'id, ref, statut, date_prevue, adresse_depart, adresse_arrivee, etapes, nb_passagers, type_vehicule, prix_estime, prix_final, passager_prenom, passager_nom, passager_email, client_id, created_at'

const { data: course, error } = await admin.from('courses').select(CHAMPS).eq('id', courseId).single()
if (error || !course) { console.log(`ARRET — aucune course « ${courseId} » (${error?.message ?? 'introuvable'}).`); process.exit(1) }

/* L'adresse du client : celle de la course, sinon celle de son compte. */
let email: string | null = course.passager_email ?? null
if (!email && course.client_id) {
  const { data: cl } = await admin.from('clients').select('email').eq('id', course.client_id).single()
  email = cl?.email ?? null
}
if (!email) { console.log('ARRET — aucune adresse e-mail sur cette course ni sur son compte.'); process.exit(1) }

/* ── L'aller-retour ───────────────────────────────────────────────────────
   La regle vit dans UN SEUL endroit : `src/lib/aller-retour.ts`, que l'ecran
   d'administration appelle aussi.

   Elle etait ecrite ici, en ligne, et l'ecran ne l'avait pas du tout : le
   panneau « prevenir le client » livre le 2026-12-07 envoyait une
   confirmation ne parlant que d'un trajet. Deux endroits, deux comportements,
   et le plus utilise etait le mauvais.

   La version qui vivait ici avait deux faiblesses, corrigees au passage :
   elle ne cherchait que sur `passager_email` (donc rien pour une course
   rattachee a un compte), et elle prenait le premier miroir trouve au lieu du
   plus proche — deux voyages Creil->CDG a trois mois d'ecart s'y melangeaient. */
const { trouverRetour } = await import('../src/lib/aller-retour')
const retour = SANS_RETOUR ? null : await trouverRetour(admin, course as any)

const fr = (d: string) => new Date(d).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'full', timeStyle: 'short' })
const prenom = course.passager_prenom ?? 'Madame, Monsieur'

console.log('\n── CE QUI SERA ENVOYÉ ──────────────────────────────────────')
console.log(` destinataire   : ${DESTINATAIRE ?? email}${DESTINATAIRE ? `   (copie — le client est ${email})` : '   (LE CLIENT)'}`)
console.log(` nom            : ${prenom} ${course.passager_nom ?? ''}`.trimEnd())
console.log(` référence      : #${course.ref ?? String(course.id).slice(0, 8)}`)
console.log(` aller          : ${fr(course.date_prevue as string)}`)
console.log(`                  ${course.adresse_depart}`)
console.log(`               -> ${course.adresse_arrivee}`)
if (retour) {
  console.log(` retour         : ${fr(retour.datePrevue)}`)
  console.log(`                  ${course.adresse_arrivee}`)
  console.log(`               -> ${retour.adresseArrivee}`)
} else {
  console.log(` retour         : aucun apparié${SANS_RETOUR ? ' (--sans-retour)' : ''}`)
}
console.log(` véhicule       : ${course.type_vehicule} · ${course.nb_passagers ?? 1} passager(s)`)
console.log(` prix affiché   : ${course.prix_estime ?? '—'} €${retour ? ' par trajet' : ''}`)
if (NOTE) console.log(` encart en tête : « ${NOTE} »`)
console.log('────────────────────────────────────────────────────────────')

if (!ENVOYER) {
  console.log('\nSIMULATION — rien n\'est parti. Ajouter --envoyer pour envoyer réellement.')
  process.exit(0)
}

const parti = await envoyerConfirmationClient({
  clientEmail: DESTINATAIRE ?? email,
  clientPrenom: prenom,
  adresseDepart: course.adresse_depart as string,
  adresseArrivee: course.adresse_arrivee as string,
  datePrevue: course.date_prevue as string,
  typeVehicule: course.type_vehicule as string,
  nbPassagers: (course.nb_passagers as number) ?? 1,
  prixEstime: course.prix_estime ? Number(course.prix_estime) : null,
  refCourse: (course.ref as string) ?? String(course.id).slice(0, 8),
  retour,
  note: NOTE,
  etapes: Array.isArray(course.etapes)
    ? (course.etapes as unknown[]).filter((e): e is string => typeof e === 'string' && !!e.trim())
    : null,
})

console.log(parti
  ? `\nENVOYÉ à ${DESTINATAIRE ?? email}.`
  : `\nÉCHEC — la fonction d'envoi a répondu non. Rien n'est parti à ${DESTINATAIRE ?? email}.`)
process.exit(parti ? 0 : 1)
