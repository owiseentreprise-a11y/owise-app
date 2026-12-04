/**
 * Relances de la plateforme autocar (src/modules/autocar/relances-plateforme.ts).
 * Pur : aucune base, aucun e-mail. Usage : npx tsx scripts/test-autocar-relances-plateforme.mts
 *
 * Chaque relance est vue au jour où elle doit partir, la veille (rien), quand
 * elle est déjà partie (rien), et quand la situation la rend inutile (rien).
 */
import { relancesDues, type PhotoRelances } from '../src/modules/autocar/relances-plateforme'

let ok = 0
const echecs: string[] = []
const verifier = (c: boolean, m: string) => { if (c) ok++; else echecs.push(m) }

const base = (): PhotoRelances => ({
  aujourdhui: '2027-03-10',
  confirmationTaciteJours: 7,
  demandes: [],
  sollicitations: [],
  prixAConfirmer: [],
  voyages: [],
  commissions: [],
  dejaEnvoyees: new Set(),
})
const cles = (p: PhotoRelances) => relancesDues(p).map(r => r.cle).sort()
type Demande = PhotoRelances['demandes'][number]
function dem(o: Partial<Demande> = {}): Demande {
  return { id: 'D', etat: 'ouverte', creeLe: '2027-03-08', jourDepart: '2027-04-01', delaiHeures: 24, validitesOffresVisibles: [], ...o }
}

/* ── Sollicitation sans réponse ── */
{
  const p = base(); p.demandes = [dem({ validitesOffresVisibles: ['2027-03-30'] })]
  p.sollicitations = [{ id: 'S', demandeId: 'D', canal: 'email', envoyeeLe: '2027-03-09', repondu: false }]
  verifier(cles(p).includes('soll:S:rappel'), 'sollicitation de la veille sans réponse → rappel')
  p.sollicitations[0].envoyeeLe = '2027-03-10'
  verifier(!cles(p).includes('soll:S:rappel'), 'sollicitation du jour → pas encore de rappel')
  p.sollicitations[0].envoyeeLe = '2027-03-09'; p.sollicitations[0].repondu = true
  verifier(!cles(p).includes('soll:S:rappel'), 'autocariste qui a répondu → pas de rappel')
  p.sollicitations[0].repondu = false; p.sollicitations[0].canal = 'telephone'
  verifier(!cles(p).includes('soll:S:rappel'), 'sollicitation par téléphone → pas de rappel e-mail')
  p.sollicitations[0].canal = 'email'; p.dejaEnvoyees = new Set(['soll:S:rappel'])
  verifier(!cles(p).includes('soll:S:rappel'), 'rappel déjà parti → ne repart pas')
  p.dejaEnvoyees = new Set(); p.demandes[0].etat = 'offre_acceptee'
  verifier(!cles(p).includes('soll:S:rappel'), 'demande attribuée → plus de rappel')
  p.demandes[0].etat = 'ouverte'; p.demandes[0].jourDepart = '2027-03-10'
  verifier(cles(p).length === 0, 'départ aujourd’hui → plus aucune relance sur la demande')
}

/* ── Prix à confirmer ── */
{
  const p = base(); p.demandes = [dem({ validitesOffresVisibles: ['2027-03-30'] })]
  p.prixAConfirmer = [{ offreId: 'O', demandeId: 'D', saisiLe: '2027-03-09' }]
  verifier(cles(p).includes('conf:O:rappel'), 'prix saisi la veille, non confirmé → rappel')
  p.prixAConfirmer[0].saisiLe = '2027-03-10'
  verifier(!cles(p).includes('conf:O:rappel'), 'prix saisi le jour même → pas encore')
}

/* ── Demande sans offre / offre bientôt expirée ── */
{
  const p = base(); p.demandes = [dem({ creeLe: '2027-03-09' })]
  verifier(cles(p).includes('dem:D:sans_offre'), '24 h passées sans offre → alerte exploitant')
  p.demandes[0].creeLe = '2027-03-10'
  verifier(!cles(p).includes('dem:D:sans_offre'), 'demande du jour → pas d’alerte')
  p.demandes[0].creeLe = '2027-03-09'; p.demandes[0].delaiHeures = 48
  verifier(!cles(p).includes('dem:D:sans_offre'), 'délai de 48 h pas encore passé → pas d’alerte')
  p.demandes[0].creeLe = '2027-03-08'
  verifier(cles(p).includes('dem:D:sans_offre'), 'délai de 48 h passé → alerte')
  p.demandes[0].validitesOffresVisibles = ['2027-03-05']
  verifier(cles(p).includes('dem:D:sans_offre'), 'seule offre déjà expirée → compte comme aucune offre')
  p.demandes[0].validitesOffresVisibles = ['2027-03-12', '2027-03-25']
  verifier(cles(p).join() === 'dem:D:choix', 'offre expirant dans 2 jours → le client est prévenu, pas d’alerte')
  p.demandes[0].validitesOffresVisibles = ['2027-03-13']
  verifier(!cles(p).includes('dem:D:choix'), 'offre expirant dans 3 jours → rien')
  p.demandes[0].validitesOffresVisibles = ['2027-03-10']
  verifier(cles(p).includes('dem:D:choix'), 'offre expirant aujourd’hui → prévenu')
}

/* ── Après le voyage ── */
{
  const p = base(); p.commissions = [{ id: 'C', jourRetour: '2027-03-09', etat: 'attente_voyage', transporteurDit: null, clientDit: null, echeance: null }]
  verifier(cles(p).join() === 'voy:C:autocariste,voy:C:client', 'lendemain du retour → les deux parties sont interrogées')
  p.commissions[0].jourRetour = '2027-03-10'
  verifier(cles(p).length === 0, 'jour du retour → rien')
  p.commissions[0].jourRetour = '2027-03-09'; p.commissions[0].transporteurDit = 'realise'
  verifier(cles(p).join() === 'voy:C:client', 'l’autocariste a répondu → seul le client est interrogé')
  p.commissions[0].transporteurDit = null; p.commissions[0].jourRetour = '2027-03-03'
  verifier(cles(p).length === 0, 'délai tacite écoulé → plus de question (réputé réalisé)')
}

/* ── Commission impayée ── */
{
  const p = base(); const c = { id: 'C', jourRetour: '2027-01-20', etat: 'facturee', transporteurDit: 'realise', clientDit: null, echeance: '2027-03-09' }
  p.commissions = [c]
  verifier(cles(p).join() === 'com:C:r1', 'lendemain de l’échéance → premier rappel')
  c.echeance = '2027-03-10'
  verifier(cles(p).length === 0, 'jour de l’échéance → rien')
  c.echeance = '2027-02-23'
  verifier(cles(p).join() === 'com:C:alerte,com:C:r2', '15 jours après l’échéance → second rappel et alerte exploitant')
  c.echeance = '2027-02-24'
  verifier(cles(p).join() === 'com:C:r1', '14 jours après → toujours le premier rappel seulement')
  c.etat = 'payee'; c.echeance = '2027-02-01'
  verifier(cles(p).length === 0, 'commission payée → rien')
}

/* ── La veille du départ : conducteur, car, numéro du jour (lot 1) ── */
{
  /* Aujourd'hui = 10 mars ; départ le 13 → J-3. */
  const p = base(); const v = { offreId: 'O', jourDepart: '2027-03-13', infosDonnees: false }
  p.voyages = [v]
  verifier(cles(p).join() === 'veil:O:demande', 'J-3 sans informations → l’autocariste est invité à les donner')
  v.jourDepart = '2027-03-14'
  verifier(cles(p).length === 0, 'J-4 → rien encore')
  v.jourDepart = '2027-03-12'
  verifier(cles(p).join() === 'veil:O:demande', 'J-2, rien envoyé → l’invitation part d’abord (pas d’invitation et de rappel le même jour)')
  p.dejaEnvoyees = new Set(['veil:O:demande'])
  verifier(cles(p).join() === 'veil:O:rappel', 'J-2, invitation déjà partie → rappel')
  v.jourDepart = '2027-03-11'; p.dejaEnvoyees = new Set(['veil:O:demande', 'veil:O:rappel'])
  verifier(cles(p).join() === 'veil:O:alerte', 'J-1 toujours rien → alerte à l’exploitant')
  v.infosDonnees = true
  verifier(cles(p).join() === 'veil:O:client', 'J-1, informations données → le client les reçoit')
  p.dejaEnvoyees = new Set(['veil:O:client'])
  verifier(cles(p).length === 0, 'client déjà prévenu → rien de plus')
  v.jourDepart = '2027-03-13'; p.dejaEnvoyees = new Set()
  verifier(cles(p).length === 0, 'J-3, informations déjà données → ni invitation ni envoi au client (trop tôt)')
  v.jourDepart = '2027-03-10'; v.infosDonnees = false; p.dejaEnvoyees = new Set(['veil:O:demande'])
  verifier(cles(p).join() === 'veil:O:alerte', 'jour du départ, toujours rien → alerte à l’exploitant')
  v.jourDepart = '2027-03-09'
  verifier(cles(p).length === 0, 'départ passé → plus aucune relance')
  const q = base(); q.voyages = [{ offreId: 'O', jourDepart: '2027-03-11', infosDonnees: false }]
  verifier(cles(q).join() === 'veil:O:demande', 'offre acceptée la veille → invitation seulement, pas d’alerte avant que l’autocariste l’ait reçue')
}

let jete = false
try { relancesDues({ ...base(), aujourdhui: '10/03/2027' }) } catch { jete = true }
verifier(jete, 'un jour mal écrit est refusé')

console.log(`${ok} contrôles au vert${echecs.length ? `, ${echecs.length} ÉCHEC(S)` : ''}`)
for (const e of echecs) console.log('  ✗ ' + e)
process.exit(echecs.length ? 1 : 0)
