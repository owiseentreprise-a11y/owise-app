/**
 * test-autocar-relances.mts — le suivi d'un dossier envoie-t-il la BONNE relance, le bon jour, une seule fois ?
 *
 *   npx tsx scripts/test-autocar-relances.mts            (calendrier de départ, recopié de la migration)
 *   npx tsx scripts/test-autocar-relances.mts --base     (+ le calendrier RÉEL lu en base)
 *
 * Lecture seule. Chaque cas dit, en clair, ce qu'un client ou l'exploitant doit recevoir.
 */
const { planDuJour, normaliserRelances, problemesRelances } = await import('../src/modules/autocar/relances')
type Dossier = Parameters<typeof planDuJour>[1]

let ok = 0, ko = 0
const verifier = (c: boolean, m: string) => { if (c) ok++; else ko++; console.log(`${c ? '\x1b[32m✓' : '\x1b[31m✗'}\x1b[0m ${m}`) }

/* Recopié de la migration 20261201010000. */
const L = (code: string, famille: string, ancre: string, decalage_jours: number, destinataire: string, etats: string[], ordre: number, extra: Record<string, unknown> = {}) =>
  ({ code, nom: code, famille, ancre, decalage_jours, destinataire, etats, montant_min_ttc: null, ouvertures_min: null, clients: 'tous', actif: true, ordre, ...extra })
const BRUT = [
  L('devis_rappel', 'devis', 'envoi', 2, 'client', ['devis_envoye'], 10),
  L('devis_ouvert', 'alerte_devis_ouvert', 'envoi', 0, 'exploitant', ['devis_envoye'], 20, { ouvertures_min: 3 }),
  L('devis_appel', 'alerte_devis', 'envoi', 5, 'exploitant', ['devis_envoye'], 30),
  L('devis_expire_bientot', 'devis', 'expiration', -3, 'client', ['devis_envoye'], 40),
  L('devis_raison_perte', 'perte', 'expiration', 1, 'client', ['expire'], 50),
  L('acompte_rappel', 'acompte', 'acceptation', 2, 'client', ['accepte'], 60, { clients: 'prive' }),
  L('acompte_alerte', 'alerte_acompte', 'acceptation', 5, 'exploitant', ['accepte'], 70, { clients: 'prive' }),
  L('bon_commande_alerte', 'alerte_public', 'acceptation', 0, 'exploitant', ['accepte'], 80, { clients: 'public' }),
  L('solde_annonce', 'solde', 'echeance_solde', -7, 'client', ['acompte_paye'], 90, { clients: 'prive' }),
  L('solde_rappel', 'solde', 'echeance_solde', -3, 'client', ['acompte_paye'], 100, { clients: 'prive' }),
  L('solde_dernier', 'solde', 'echeance_solde', 0, 'client', ['acompte_paye'], 110, { clients: 'prive' }),
  L('solde_alerte', 'alerte_solde', 'echeance_solde', 1, 'exploitant', ['acompte_paye'], 120, { clients: 'prive' }),
  L('feuille_route', 'feuille_route', 'depart', -2, 'client', ['solde_paye'], 130),
  L('merci_avis', 'apres', 'retour', 1, 'client', ['realise', 'supplements_dus'], 140),
  L('supplements_rappel', 'supplements', 'facture_supplements', 7, 'client', ['supplements_dus'], 150),
  L('supplements_relance', 'supplements', 'facture_supplements', 15, 'client', ['supplements_dus'], 160),
  L('supplements_alerte', 'alerte_supplements', 'facture_supplements', 15, 'exploitant', ['supplements_dus'], 170),
]
const FIXE = normaliserRelances(BRUT)

/* Un dossier : devis envoyé le 1er février, valable 30 jours, départ le 10 mai, solde à J-7 (3 mai). */
const base: Dossier = {
  etat: 'devis_envoye', envoyeLe: '2027-02-01', valableJusquAu: '2027-03-03', accepteLe: null, jourSolde: '2027-05-03',
  jourDepart: '2027-05-10', jourRetour: '2027-05-10', factureSupplementsLe: null, totalTtcCentimes: 138600,
  clientPublic: false, ouvertures: 0, faites: [],
}
const plan = (d: Partial<Dossier>, jour: string) => planDuJour(FIXE, { ...base, ...d }, jour)
const codes = (p: ReturnType<typeof plan>) => p.aEnvoyer.map(x => x.code).sort().join(',') || '(rien)'

console.log('\x1b[1m1. Le calendrier de départ est cohérent\x1b[0m')
verifier(problemesRelances(FIXE).length === 0, `aucun problème${problemesRelances(FIXE).length ? ' : ' + problemesRelances(FIXE).join(' | ') : ''}`)

console.log('\n\x1b[1m2. Devis envoyé, pas encore accepté\x1b[0m')
verifier(codes(plan({}, '2027-02-02')) === '(rien)', 'lendemain de l’envoi : rien')
verifier(codes(plan({}, '2027-02-03')) === 'devis_rappel', `J+2 : rappel au client (${codes(plan({}, '2027-02-03'))})`)
verifier(codes(plan({ faites: ['devis_rappel'] }, '2027-02-06')) === 'devis_appel', 'J+5 : alerte « à appeler » pour l’exploitant')
verifier(plan({ faites: ['devis_rappel'] }, '2027-02-06').aEnvoyer[0]?.destinataire === 'exploitant', '… adressée à l’exploitant, pas au client')
verifier(codes(plan({ ouvertures: 3 }, '2027-02-02')) === 'devis_ouvert', 'devis ouvert 3 fois : alerte « à appeler » tout de suite')
verifier(codes(plan({ ouvertures: 2 }, '2027-02-02')) === '(rien)', 'ouvert 2 fois : pas encore')
verifier(codes(plan({ faites: ['devis_rappel', 'devis_appel'] }, '2027-02-28')) === 'devis_expire_bientot', '3 jours avant la fin de validité : « votre devis expire »')
verifier(plan({}, '2027-03-03').expirer === false && plan({}, '2027-03-04').expirer === true, 'le devis expire le lendemain de sa date de validité, pas avant')
verifier(codes(plan({ etat: 'expire', faites: ['devis_rappel', 'devis_appel', 'devis_expire_bientot'] }, '2027-03-04')) === 'devis_raison_perte', 'devis expiré : on demande pourquoi (un clic)')
/* Une relance déjà faite ne repart jamais. */
verifier(codes(plan({ faites: ['devis_rappel'] }, '2027-02-04')) === '(rien)', 'rappel déjà envoyé : il ne repart pas le lendemain')
/* Rattrapage : le serveur n'a pas tourné entre J+2 et J+28 — un seul message client, le plus récent. */
const r = plan({}, '2027-02-28')
verifier(codes(r) === 'devis_appel,devis_expire_bientot' && r.aSauter.map(x => x.code).join() === 'devis_rappel', `rattrapage : le rappel de J+2 est sauté, seul « expire bientôt » part au client (${codes(r)} ; sautés : ${r.aSauter.map(x => x.code)})`)

console.log('\n\x1b[1m3. Accepté : l’acompte\x1b[0m')
const acc = { etat: 'accepte' as const, accepteLe: '2027-02-10', faites: ['devis_rappel'] }
verifier(codes(plan(acc, '2027-02-12')) === 'acompte_rappel', 'J+2 après acceptation : rappel d’acompte')
verifier(codes(plan({ ...acc, faites: ['acompte_rappel'] }, '2027-02-15')) === 'acompte_alerte', 'J+5 : alerte à l’exploitant')
verifier(codes(plan({ ...acc, clientPublic: true }, '2027-02-10')) === 'bon_commande_alerte', 'client public (école, mairie) : alerte « bon de commande » le jour même')
verifier(!plan({ ...acc, clientPublic: true }, '2027-02-15').aEnvoyer.some(x => x.code.startsWith('acompte')), 'client public : jamais de relance d’acompte')
verifier(codes(plan({ ...acc, faites: ['acompte_rappel'] }, '2027-02-11')) === '(rien)', 'plus de relance de devis une fois accepté')

console.log('\n\x1b[1m4. Réservé : le solde (échéance le 3 mai)\x1b[0m')
const res = { etat: 'acompte_paye' as const, accepteLe: '2027-02-10', faites: ['devis_rappel', 'acompte_rappel'] }
verifier(codes(plan(res, '2027-04-25')) === '(rien)', '25 avril : rien encore')
verifier(codes(plan(res, '2027-04-26')) === 'solde_annonce', '26 avril (J-14 du départ) : annonce du solde')
verifier(codes(plan({ ...res, faites: [...res.faites, 'solde_annonce'] }, '2027-04-30')) === 'solde_rappel', '30 avril (J-10) : rappel')
verifier(codes(plan({ ...res, faites: [...res.faites, 'solde_annonce', 'solde_rappel'] }, '2027-05-03')) === 'solde_dernier', '3 mai (échéance) : dernier rappel')
const impaye = plan({ ...res, faites: [...res.faites, 'solde_annonce', 'solde_rappel', 'solde_dernier'] }, '2027-05-04')
verifier(codes(impaye) === 'solde_alerte' && impaye.aEnvoyer[0].destinataire === 'exploitant', '4 mai, toujours impayé : ALERTE à l’exploitant')
verifier(codes(plan({ ...res, etat: 'solde_paye' }, '2027-05-04')) === '(rien)', 'solde payé : aucune alerte')
/* Réservé tard (le 28 avril) : l'annonce de J-14 est dépassée, on n'envoie que le rappel. */
const tard = plan({ ...res, faites: [] }, '2027-04-30')
verifier(codes(tard) === 'solde_rappel' && tard.aSauter.some(x => x.code === 'solde_annonce'), `réservation tardive : un seul message de solde (${codes(tard)})`)
verifier(plan({ ...res, clientPublic: true }, '2027-05-04').aEnvoyer.length === 0, 'client public : pas de relance de solde (il paie sur facture)')

console.log('\n\x1b[1m5. Avant et après le voyage\x1b[0m')
verifier(codes(plan({ etat: 'solde_paye' }, '2027-05-08')) === 'feuille_route', '8 mai (J-2) : feuille de route au client')
verifier(codes(plan({ etat: 'realise' }, '2027-05-11')) === 'merci_avis', 'lendemain du retour : merci et avis')
const sup = { etat: 'supplements_dus' as const, factureSupplementsLe: '2027-05-12', faites: ['merci_avis'] }
verifier(codes(plan(sup, '2027-05-19')) === 'supplements_rappel', 'facture de suppléments + 7 jours : rappel')
verifier(codes(plan({ ...sup, faites: [...sup.faites, 'supplements_rappel'] }, '2027-05-27')) === 'supplements_alerte,supplements_relance', '+ 15 jours : relance au client ET alerte à l’exploitant')
verifier(codes(plan({ ...sup, etat: 'clos' }, '2027-05-27')) === '(rien)', 'dossier clos : plus rien')

console.log('\n\x1b[1m6. Garde-fous du calendrier\x1b[0m')
{
  const sans = FIXE.map(e => e.code === 'solde_alerte' ? { ...e, actif: false } : e)
  verifier(problemesRelances(sans).some(p => /solde impayé/.test(p)), 'désactiver l’alerte de solde impayé est refusé')
  const double = [...FIXE, FIXE[0]]
  verifier(problemesRelances(double).some(p => /double/.test(p)), 'un code en double est signalé')
  const mauvais = FIXE.map((e, i) => i === 0 ? { ...e, etats: ['inconnu' as any] } : e)
  verifier(problemesRelances(mauvais).some(p => /états/.test(p)), 'un état inconnu est signalé')
}

if (process.argv.includes('--base')) {
  console.log('\n\x1b[1m7. Le calendrier réel, lu en base\x1b[0m')
  const { readFileSync } = await import('node:fs')
  for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const i = l.indexOf('='); if (i > 0 && !process.env[l.slice(0, i).trim()]) process.env[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["'](.*)["']$/, '$1') }
  const { createClient } = await import('@supabase/supabase-js')
  const c = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
  const { data, error } = await c.from('autocar_relances').select('*')
  verifier(!error && !!data, `lecture de autocar_relances${error ? ' : ' + error.message : ''}`)
  if (data) {
    const reel = normaliserRelances(data)
    verifier(problemesRelances(reel).length === 0, `calendrier en base cohérent${problemesRelances(reel).length ? ' : ' + problemesRelances(reel).join(' | ') : ''}`)
    const sansNom = (x: typeof FIXE) => JSON.stringify(x.map(({ nom, ...reste }) => reste))
    verifier(sansNom(reel) === sansNom(FIXE), `le calendrier en base est celui de départ (${reel.length} relances)`)
  }
}

console.log(`\n${ko === 0 ? '\x1b[32m' : '\x1b[31m'}\x1b[1m${ok} contrôle(s) réussi(s), ${ko} échec(s)\x1b[0m`)
process.exit(ko === 0 ? 0 : 1)
