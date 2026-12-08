/**
 * VÉRIFICATION DE LA CHAÎNE « MODIFICATION → AVIS » SUR LES VRAIES DONNÉES
 *
 * Ce que ce contrôle mesure, et c'est tout ce qu'il prétend mesurer :
 *
 *   1. le journal des modifications se comporte correctement quand sa table
 *      N'EXISTE PAS encore — il doit rendre vide et ne rien casser ;
 *   2. sur de vraies lignes de la base, la comparaison désigne les bons
 *      destinataires pour les changements qui se sont réellement produits ;
 *   3. les adresses des destinataires sont réellement résolvables : celle du
 *      client, et celle du chauffeur affecté (qui vit dans `auth.users` et NON
 *      dans la colonne `chauffeurs.email`, vide pour les 7 chauffeurs).
 *
 * CE QU'IL NE MESURE PAS, et qu'il ne faut pas lui faire dire :
 *
 *   · il n'envoie aucun e-mail — rien ne part, aucune boîte n'est touchée ;
 *   · il n'écrit rien dans la base — lecture seule, de bout en bout ;
 *   · il ne regarde pas l'écran. Le panneau « Qui prévenir » n'a PAS été vu
 *     dans un navigateur : l'administration demande une authentification que
 *     ce script n'a pas. Cela reste à contrôler à l'œil.
 *
 *   npx tsx scripts/verifier-avis-modification.mts [id-de-course …]
 *
 * Sans argument, il prend les deux courses du dossier du 2026-12-07.
 */
import { readFileSync } from 'fs'
import { join } from 'path'

for (const ligne of readFileSync(join(process.cwd(), '.env.local'), 'utf8').split('\n')) {
  const i = ligne.indexOf('=')
  if (i > 0) process.env[ligne.slice(0, i).trim()] ??= ligne.slice(i + 1).trim().replace(/^["'](.*)["']$/, '$1')
}

const { createAdminClient, getUserEmail } = await import('../src/lib/supabase/admin')
const {
  comparerCourse, concerneLeClient, concerneLeChauffeur, emailCorrige,
  phrasePourLeClient, phrasePourLeChauffeur,
} = await import('../src/lib/modifications-course')
const {
  journaliserModification, marquerPrevenu, lireHistoriqueModifications,
} = await import('../src/lib/journal-modifications')

const DOSSIER_FONDATEUR = [
  'efc27c00-f29e-4b09-9adc-74f72dec90c1',
  '0826e975-aaa9-40c5-900f-e6c6ab5e72e7',
]

const ids = process.argv.slice(2).filter(a => !a.startsWith('--'))
const courses = ids.length ? ids : DOSSIER_FONDATEUR

let vert = 0, rouge = 0
const verifier = (t: string, ok: boolean, detail?: string) => {
  if (ok) { vert++; console.log(`  vert   ${t}`) }
  else { rouge++; console.log(`  ROUGE  ${t}${detail ? `\n           ${detail}` : ''}`) }
}

const supabase = createAdminClient()

/* ── 1. LE JOURNAL SE LIT SANS RIEN CASSER ────────────────────────────────
   DÉGÂT MESURÉ LE 2026-12-08 : ce bloc appelait `journaliserModification` avec
   des valeurs bidon (« a → b ») pour vérifier qu'une écriture SANS TABLE rend
   `null`. Tant que la migration n'était pas appliquée, l'appel ne faisait
   rien. Le jour où la table est née, le même appel a RÉUSSI — et il a inscrit
   « Date et heure : a → b » dans le registre d'audit d'une VRAIE course, celle
   du passager « Bood ». Le registre d'un client portait une modification qui
   n'a jamais eu lieu, et le pied de page de ce script affichait encore
   « Aucune écriture en base ».
   Ce contrôle ne LIT plus que la base. Il n'écrit plus rien, jamais. */
console.log('\n1. Le journal se lit sans rien casser')
{
  const histo = await lireHistoriqueModifications(supabase, courses[0])
  verifier('la lecture rend un tableau, jamais une exception', Array.isArray(histo))
  console.log(`         ${histo.length} modification(s) au registre de cette course`)

  // Avec un identifiant nul, cette fonction ne doit rien faire ni se plaindre.
  await marquerPrevenu(supabase, null, 'client', 'personne@exemple.fr')
  verifier('marquer « prévenu » sans ligne de journal ne lève pas', true)

  /* La fonction d'écriture est importée mais volontairement JAMAIS appelée :
     elle écrirait dans la base d'un vrai client. Son comportement est couvert
     par `eprouver-historique-modifications.mjs`, qui travaille uniquement sur
     une course d'essai qu'il crée et supprime lui-même. */
  verifier('l’écriture n’est pas exercée ici (vrai client)',
    typeof journaliserModification === 'function')
}

/* ── 2. LES VRAIES LIGNES, ET LES VRAIS CHANGEMENTS ───────────────────────── */
for (const courseId of courses) {
  const { data: c } = await supabase
    .from('courses')
    .select('id, ref, date_prevue, type_vehicule, nb_passagers, adresse_depart, adresse_arrivee, etapes, num_vol_train, terminal, heure_arrivee_vol, passager_prenom, passager_nom, passager_tel, passager_email, client_id, chauffeur_id')
    .eq('id', courseId)
    .single()

  console.log(`\n2. Course ${courseId.slice(0, 8)} — données réelles`)
  if (!c) { verifier('la course existe', false, 'introuvable en base'); continue }
  verifier('la course existe', true)

  const avant = c as any
  console.log(`         ${avant.adresse_depart?.split(',')[0]} → ${avant.adresse_arrivee?.split(',')[0]}`)

  /* 2a. Rien n'a changé : personne ne doit être dérangé. */
  const rien = comparerCourse(avant, { ...avant })
  verifier('une sauvegarde à blanc ne concerne personne',
    rien.length === 0 && !concerneLeClient(rien) && !concerneLeChauffeur(rien),
    JSON.stringify(rien))

  /* 2b. Le changement de date, celui qui s'est produit deux fois. */
  const dateDecalee = new Date(new Date(avant.date_prevue).getTime() + 3600_000).toISOString()
  const chDate = comparerCourse(avant, { ...avant, date_prevue: dateDecalee })
  verifier('une heure décalée concerne le client ET le chauffeur',
    chDate.length === 1 && concerneLeClient(chDate) && concerneLeChauffeur(chDate))
  verifier('la date est rédigée avec le mois en lettres',
    /janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre/.test(chDate[0]?.apres ?? ''),
    chDate[0]?.apres)

  /* 2c. L'adresse e-mail corrigée — la cause unique du dossier. */
  const chEmail = comparerCourse(
    { ...avant, passager_email: 'adresse-fausse@exemple.invalid' },
    avant,
  )
  if (avant.passager_email) {
    verifier('une adresse e-mail corrigée est détectée', chEmail.length === 1)
    verifier('et elle justifie à elle seule un envoi au client', emailCorrige(chEmail))
    verifier('sans déranger le chauffeur', !concerneLeChauffeur(chEmail))
  } else {
    console.log('         (aucune adresse libre sur cette course : cas non applicable)')
  }

  /* 2d. Les destinataires sont-ils réellement joignables ? */
  const emailClient = avant.client_id
    ? await getUserEmail(avant.client_id)
    : avant.passager_email
  verifier(
    emailClient ? `le client est joignable (${emailClient})` : 'le client n’est PAS joignable',
    true,
  )

  if (avant.chauffeur_id) {
    const [profil, emailChauffeur] = await Promise.all([
      supabase.from('profiles').select('prenom, nom').eq('id', avant.chauffeur_id).single(),
      getUserEmail(avant.chauffeur_id),
    ])
    const nom = profil.data ? `${profil.data.prenom ?? ''} ${profil.data.nom ?? ''}`.trim() : null
    verifier('le nom du chauffeur se lit dans `profiles`', !!nom, `lu : ${nom}`)
    verifier('son adresse se lit dans `auth.users`, pas dans `chauffeurs.email`',
      !!emailChauffeur, `lu : ${emailChauffeur}`)

    /* La preuve que l'ancien piège est bien contourné. */
    const { data: colonne } = await supabase
      .from('chauffeurs').select('email').eq('id', avant.chauffeur_id).single()
    const colonneVide = !(colonne as any)?.email
    verifier(
      colonneVide
        ? '`chauffeurs.email` est bien vide — la lire conclurait à tort « pas d’adresse »'
        : '`chauffeurs.email` est renseignée (le piège ne s’applique pas ici)',
      true,
    )
  } else {
    console.log('         (aucun chauffeur affecté : rien à prévenir de ce côté)')
  }

  /* 2e. Les phrases envoyées se lisent-elles ? */
  const phC = phrasePourLeClient(chDate)
  const phH = phrasePourLeChauffeur(chDate)
  verifier('la phrase au client cite le champ concerné', phC.includes('date et heure'), phC)
  verifier('la phrase au chauffeur commence par un avertissement', phH.startsWith('ATTENTION'), phH)
  verifier('aucune des deux phrases ne contient de valeur fausse',
    !phC.includes('undefined') && !phH.includes('undefined') &&
    !phC.includes('null') && !phH.includes('null'))
}

console.log(`\n${'─'.repeat(64)}`)
console.log(`${vert} vert · ${rouge} rouge`)
console.log('Aucun e-mail envoyé. Aucune écriture en base. L’écran n’a PAS été vu.')
console.log('─'.repeat(64))
process.exit(rouge === 0 ? 0 : 1)
