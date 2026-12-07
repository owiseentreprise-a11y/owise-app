/**
 * ÉPROUVE LE PANNEAU « CE QUI A CHANGÉ / QUI PRÉVENIR » SUR UN ALLER-RETOUR
 * D'ESSAI, FABRIQUÉ ET DÉTRUIT PAR CE SCRIPT.
 *
 * POURQUOI FABRIQUER PLUTÔT QUE RÉUTILISER
 * ─────────────────────────────────────────
 * Le 2026-12-07, la base ne contenait que DEUX courses actives : les deux
 * vraies réservations d'un vrai client, à huit jours du départ. Modifier
 * l'une d'elles pour vérifier une présentation serait disproportionné — et
 * un clic de travers enverrait un message à quelqu'un.
 *
 * LA BORNE, ET POURQUOI ELLE EXISTE
 * ──────────────────────────────────
 * Ce script ne supprime QUE les deux identifiants qu'il vient lui-même de
 * créer, relevés avant tout le reste. Il ne supprime jamais « les courses
 * d'essai », jamais « celles d'après telle date », jamais un lot.
 *
 * Sur un autre projet de ce poste, le 2026-11-30, un ménage sans borne a
 * détruit la commande #702 d'un vrai client. La règle en est sortie : un
 * script de ménage n'efface que ce qu'il a créé.
 *
 * AUCUN E-MAIL
 * ─────────────
 * Les courses sont insérées DIRECTEMENT en base : aucune action serveur n'est
 * traversée, donc aucune notification de création ne part. L'adresse portée
 * par l'essai est celle de l'exploitant lui-même, jamais celle d'un client.
 *
 *   npx tsx scripts/essai-panneau-avis.mts            (crée, affiche, attend)
 *   npx tsx scripts/essai-panneau-avis.mts --nettoyer <id> <id>
 */
import { readFileSync } from 'fs'
import { join } from 'path'

for (const ligne of readFileSync(join(process.cwd(), '.env.local'), 'utf8').split('\n')) {
  const i = ligne.indexOf('=')
  if (i > 0) process.env[ligne.slice(0, i).trim()] ??= ligne.slice(i + 1).trim().replace(/^["'](.*)["']$/, '$1')
}
const { createAdminClient } = await import('../src/lib/supabase/admin')
const supabase = createAdminClient()

const args = process.argv.slice(2)
const NETTOYER = args.includes('--nettoyer')
const ids = args.filter(a => !a.startsWith('--'))

/* ── MÉNAGE : uniquement les identifiants donnés, un par un ─────────────── */
if (NETTOYER) {
  if (ids.length === 0) {
    console.log('ARRÊT — aucun identifiant. Ce script ne supprime JAMAIS par lot ni par filtre.')
    process.exit(1)
  }
  for (const id of ids) {
    const { data: avant } = await supabase
      .from('courses').select('id, passager_email, passager_nom').eq('id', id).single()
    if (!avant) { console.log(`  ${id.slice(0, 8)} : déjà absente`); continue }
    /* Double sécurité : on refuse de supprimer ce qui ne porte pas la marque
       de l'essai. Un identifiant mal recopié ne doit pas détruire une vraie
       réservation. */
    if (avant.passager_nom !== 'ESSAI-PANNEAU') {
      console.log(`  ${id.slice(0, 8)} : REFUS — ce n'est pas une course d'essai (${avant.passager_nom}).`)
      process.exitCode = 1
      continue
    }
    const { error } = await supabase.from('courses').delete().eq('id', id)
    console.log(`  ${id.slice(0, 8)} : ${error ? 'ÉCHEC ' + error.message : 'supprimée'}`)
  }
  const { data: restes } = await supabase
    .from('courses').select('id').eq('passager_nom', 'ESSAI-PANNEAU')
  console.log(`\ncourses d'essai restantes en base : ${restes?.length ?? 0}`)
  process.exit(process.exitCode ?? 0)
}

/* ── CRÉATION ───────────────────────────────────────────────────────────── */
const MAISON = '12 rue d’Essai, 60100 Creil, France'
const GARE   = 'Gare de Creil, 60100 Creil, France'
const EXPLOITANT = process.env.ADMIN_EMAIL ?? 'owise.entreprise@gmail.com'

/* Un chauffeur réel, pour que la case « prévenir le chauffeur » apparaisse.
   Rien ne lui est envoyé : seul un clic sur le second bouton le ferait. */
const { data: chauffeur } = await supabase
  .from('chauffeurs').select('id').limit(1).single()

const demain = new Date(Date.now() + 30 * 86_400_000)
const dansDeuxMois = new Date(Date.now() + 60 * 86_400_000)

const commun = {
  statut: 'acceptee',
  type_vehicule: 'berline',
  nb_passagers: 2,
  passager_prenom: 'ESSAI',
  passager_nom: 'ESSAI-PANNEAU',
  passager_tel: '0600000000',
  passager_email: EXPLOITANT,
  prix_estime: 49,
  chauffeur_id: chauffeur?.id ?? null,
  notes: 'Course d’essai créée par scripts/essai-panneau-avis.mts — à supprimer.',
}

const { data: crees, error } = await supabase.from('courses').insert([
  { ...commun, date_prevue: demain.toISOString(),       adresse_depart: MAISON, adresse_arrivee: GARE },
  { ...commun, date_prevue: dansDeuxMois.toISOString(), adresse_depart: GARE,   adresse_arrivee: MAISON },
]).select('id, date_prevue, adresse_depart, adresse_arrivee')

if (error || !crees || crees.length !== 2) {
  console.log(`ÉCHEC de la création : ${error?.message ?? 'réponse inattendue'}`)
  process.exit(1)
}

const [aller, retour] = crees.sort(
  (a, b) => new Date(a.date_prevue).getTime() - new Date(b.date_prevue).getTime())

console.log('\nALLER-RETOUR D’ESSAI CRÉÉ — à supprimer après usage')
console.log(`  aller  ${aller.id}   ${String(aller.date_prevue).slice(0, 16)}`)
console.log(`         ${aller.adresse_depart} -> ${aller.adresse_arrivee}`)
console.log(`  retour ${retour.id}   ${String(retour.date_prevue).slice(0, 16)}`)
console.log(`         ${retour.adresse_depart} -> ${retour.adresse_arrivee}`)
console.log(`  chauffeur affecté : ${chauffeur?.id ? 'oui' : 'AUCUN — la case chauffeur n’apparaîtra pas'}`)
console.log(`  adresse portée    : ${EXPLOITANT}  (l’exploitant, jamais un client)`)
console.log('\nLA BORNE, à recopier pour le ménage :')
console.log(`  npx tsx scripts/essai-panneau-avis.mts --nettoyer ${aller.id} ${retour.id}`)
