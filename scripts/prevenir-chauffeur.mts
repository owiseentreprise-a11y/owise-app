/**
 * Prévient le chauffeur affecté à une course, avec les informations à jour.
 *
 * POURQUOI CE SCRIPT EXISTE
 *
 * Quand une course change de date ou d'adresse APRÈS avoir été affectée, rien
 * ne repart vers le chauffeur : `envoyerNotificationChauffeur` n'est déclenchée
 * qu'à l'affectation, et l'écran d'administration n'a de bouton d'envoi que
 * vers un destinataire qu'on saisit à la main. Le 2026-12-07, deux courses ont
 * changé de date à trois jours du départ et le chauffeur ne pouvait pas le
 * savoir.
 *
 * CE QU'IL NE REFAIT PAS
 *
 * Aucun texte n'est écrit ici. Le contenu vient en entier de
 * `envoyerInfosCourseEmail`, la même fonction que l'écran d'administration.
 * On lui passe `note`, l'encart prévu pour dire qu'un envoi en remplace un
 * précédent — et qui fait aussi porter « MODIFIÉ » au sujet du message, pour
 * qu'il ne se confonde pas avec le précédent dans une liste.
 *
 * On n'emploie PAS `envoyerNotificationChauffeur` : elle s'intitule
 * « Nouvelle course assignée », et le chauffeur croirait avoir une course de
 * plus.
 *
 * RIEN NE PART SANS `--envoyer`. Par défaut, simulation.
 *
 *   npx tsx scripts/prevenir-chauffeur.mts <id-course> [--id-course2 <id>]
 *   npx tsx scripts/prevenir-chauffeur.mts <id> --a moi@exemple.fr --envoyer
 *
 *   --note-fichier <chemin>  l'encart, lu en UTF-8 (PowerShell mange les
 *                            accents des arguments : mesuré le 2026-12-07).
 *   --a <adresse>            s'envoyer la copie à soi pour la relire avant.
 */
import { readFileSync } from 'fs'
import { join } from 'path'

for (const ligne of readFileSync(join(process.cwd(), '.env.local'), 'utf8').split('\n')) {
  const i = ligne.indexOf('=')
  if (i > 0) process.env[ligne.slice(0, i).trim()] ??= ligne.slice(i + 1).trim().replace(/^["'](.*)["']$/, '$1')
}

const { createAdminClient, getUserEmail } = await import('../src/lib/supabase/admin')
const { envoyerInfosCourseEmail }         = await import('../src/lib/email')

const args = process.argv.slice(2)
const ids = args.filter(a => !a.startsWith('--') && /^[0-9a-f-]{36}$/i.test(a))
const ENVOYER = args.includes('--envoyer')
const valeur = (nom: string) => { const i = args.indexOf(nom); return i >= 0 ? args[i + 1] : undefined }
const DESTINATAIRE = valeur('--a')
const NOTE = valeur('--note-fichier')
  ? readFileSync(valeur('--note-fichier') as string, 'utf8').trim()
  : valeur('--note')

if (!ids.length) {
  console.log('usage : npx tsx scripts/prevenir-chauffeur.mts <id-course> [<id-course2>…] [--a adresse] [--note-fichier f] [--envoyer]')
  process.exit(1)
}
if (DESTINATAIRE && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(DESTINATAIRE)) {
  console.log(`ARRET — « ${DESTINATAIRE} » n'est pas une adresse e-mail.`); process.exit(1)
}

const admin = createAdminClient()
const fr = (d: string) => new Date(d).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'full', timeStyle: 'short' })

for (const id of ids) {
  const { data: c, error } = await admin.from('courses')
    .select('id, ref, adresse_depart, adresse_arrivee, etapes, date_prevue, nb_passagers, type_vehicule, num_vol_train, terminal, heure_arrivee_vol, notes, paiement_a_bord, prix_estime, prix_final, chauffeur_id, passager_prenom, passager_nom, passager_tel')
    .eq('id', id).single()
  if (error || !c) { console.log(`ARRET — course « ${id} » introuvable (${error?.message ?? ''}).`); process.exit(1) }

  if (!c.chauffeur_id) { console.log(`ARRET — aucun chauffeur affecté à la course ${id}.`); process.exit(1) }
  /* L'adresse du chauffeur ne vit PAS dans `chauffeurs.email` — cette colonne
     existe mais est vide pour les sept chauffeurs de la base (mesuré le
     2026-12-07). Le nom vient de `profiles`, et l'adresse du compte lui-même,
     exactement comme l'écran d'administration les lit. Une première version
     de ce script interrogeait `chauffeurs.email` et concluait à tort
     « ce chauffeur n'a pas d'adresse e-mail ». */
  const { data: prof } = await admin.from('profiles').select('prenom, nom, telephone').eq('id', c.chauffeur_id).single()
  const email = await getUserEmail(c.chauffeur_id as string)
  const ch = { prenom: prof?.prenom ?? null, nom: prof?.nom ?? null, email }
  if (!ch.email) { console.log(`ARRET — aucune adresse e-mail pour le chauffeur de la course ${id}.`); process.exit(1) }

  const passagerNom = `${c.passager_prenom ?? ''} ${c.passager_nom ?? ''}`.trim() || null
  const vers = DESTINATAIRE ?? ch.email

  console.log('\n── CE QUI SERA ENVOYÉ ──────────────────────────────────────')
  console.log(` destinataire : ${vers}${DESTINATAIRE ? `   (copie — le chauffeur est ${ch.email})` : `   (LE CHAUFFEUR : ${ch.prenom ?? ''} ${ch.nom ?? ''})`.trimEnd()}`)
  console.log(` référence    : #${c.ref ?? String(c.id).slice(0, 8)}`)
  console.log(` quand        : ${fr(c.date_prevue as string)}`)
  console.log(` départ       : ${c.adresse_depart}`)
  console.log(` arrivée      : ${c.adresse_arrivee}`)
  console.log(` client       : ${passagerNom ?? '—'}${c.passager_tel ? ' — ' + c.passager_tel : ''}`)
  if (NOTE) console.log(` encart       : « ${NOTE} »`)
  console.log('────────────────────────────────────────────────────────────')

  if (!ENVOYER) { console.log('SIMULATION — rien n\'est parti.'); continue }

  await envoyerInfosCourseEmail({
    destinataireEmail: vers,
    destinataireNom: ch.prenom ?? null,
    ref: (c.ref as string) ?? String(c.id).slice(0, 8),
    adresseDepart: c.adresse_depart as string,
    adresseArrivee: c.adresse_arrivee as string,
    etapes: Array.isArray(c.etapes)
      ? (c.etapes as unknown[]).filter((e): e is string => typeof e === 'string' && !!e.trim())
      : null,
    datePrevue: c.date_prevue as string,
    nbPassagers: (c.nb_passagers as number) ?? 1,
    typeVehicule: c.type_vehicule as never,
    numVolTrain: (c.num_vol_train as string) ?? null,
    terminal: (c.terminal as string) ?? null,
    heureArriveeVol: (c.heure_arrivee_vol as string) ?? null,
    passagerNom,
    passagerTel: (c.passager_tel as string) ?? null,
    notes: (c.notes as string) ?? null,
    paiementABord: !!c.paiement_a_bord,
    prix: c.prix_final != null ? Number(c.prix_final) : c.prix_estime != null ? Number(c.prix_estime) : null,
    note: NOTE,
  })
  console.log(`ENVOYÉ à ${vers}.`)
}

if (!ENVOYER) console.log('\nAjouter --envoyer pour envoyer réellement.')
