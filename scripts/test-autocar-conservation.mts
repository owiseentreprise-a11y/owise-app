/**
 * Durées de conservation de la plateforme autocar (src/modules/autocar/conservation.ts).
 * Pur. Usage : npx tsx scripts/test-autocar-conservation.mts
 */
import { decisionsConservation, ilYA, CONSERVATION_SANS_SUITE_ANS, CONSERVATION_ABOUTIE_ANS, CONSERVATION_AUTOCARISTE_ANS, CONSERVATION_INFOS_VOYAGE_JOURS, type PhotoConservation } from '../src/modules/autocar/conservation'

let ok = 0
const echecs: string[] = []
const verifier = (c: boolean, m: string) => { if (c) ok++; else echecs.push(m) }
const AUJ = '2031-06-15'
const photo = (o: Partial<PhotoConservation> = {}): PhotoConservation => ({ aujourdhui: AUJ, demandes: [], transporteurs: [], ...o })
type D = PhotoConservation['demandes'][number]
type T = PhotoConservation['transporteurs'][number]
const dem = (o: Partial<D>): D => ({ id: 'D', etat: 'close_sans_suite', creeLe: '2028-01-10', jourRetour: '2028-02-01', effacee: false, ...o })
const tr = (o: Partial<T>): T => ({ id: 'T', statut: 'exclu', finParticipation: null, aFaitUneOffre: false, derniereSollicitation: null, effacee: false, ...o })

verifier(CONSERVATION_SANS_SUITE_ANS === 3 && CONSERVATION_ABOUTIE_ANS === 5 && CONSERVATION_AUTOCARISTE_ANS === 5, 'durées : 3 ans sans suite, 5 ans aboutie, 5 ans autocariste')
verifier(ilYA('2031-06-15', 3) === '2028-06-15' && ilYA('2032-02-29', 1) === '2031-02-28', 'calcul « il y a N ans » (29 février compris)')

/* Demandes sans suite : 3 ans après le dernier échange. */
verifier(decisionsConservation(photo({ demandes: [dem({ jourRetour: '2028-06-14' })] })).demandesASupprimer.join() === 'D', 'sans suite, voyage prévu il y a 3 ans et 1 jour : supprimée')
verifier(decisionsConservation(photo({ demandes: [dem({ jourRetour: '2028-06-15' })] })).demandesASupprimer.length === 0, 'sans suite, il y a 3 ans pile : gardée')
verifier(decisionsConservation(photo({ demandes: [dem({ creeLe: '2029-01-01', jourRetour: '2028-02-01' })] })).demandesASupprimer.length === 0, 'compté depuis le PLUS TARDIF de la création et du voyage')
verifier(decisionsConservation(photo({ demandes: [dem({ etat: 'ouverte', jourRetour: '2027-01-01' })] })).demandesASupprimer.join() === 'D', 'restée « ouverte » mais voyage passé depuis longtemps : supprimée')
verifier(decisionsConservation(photo({ demandes: [dem({ etat: 'ouverte', creeLe: '2027-01-01', jourRetour: '2032-01-01' })] })).demandesASupprimer.length === 0, 'demande ouverte pour un voyage À VENIR : jamais touchée')

/* Demandes abouties : jamais supprimées (commission et facture y renvoient), effacées 5 ans après le voyage. */
const ab = dem({ etat: 'offre_acceptee', jourRetour: '2026-06-14' })
const rAb = decisionsConservation(photo({ demandes: [ab] }))
verifier(rAb.demandesAEffacer.join() === 'D' && rAb.demandesASupprimer.length === 0, 'aboutie, voyage il y a 5 ans et 1 jour : données effacées, ligne GARDÉE')
verifier(decisionsConservation(photo({ demandes: [{ ...ab, jourRetour: '2026-06-15' }] })).demandesAEffacer.length === 0, 'aboutie, il y a 5 ans pile : gardée')
verifier(decisionsConservation(photo({ demandes: [{ ...ab, effacee: true }] })).demandesAEffacer.length === 0, 'déjà effacée : rien à refaire')
verifier(decisionsConservation(photo({ demandes: [dem({ etat: 'offre_acceptee', jourRetour: '2020-01-01' })] })).demandesASupprimer.length === 0, 'aboutie, même très ancienne : JAMAIS supprimée')

/* Autocaristes. */
verifier(decisionsConservation(photo({ transporteurs: [tr({ aFaitUneOffre: true, finParticipation: '2026-06-14' })] })).transporteursAEffacer.join() === 'T', 'parti il y a 5 ans et 1 jour, avec des offres : effacé, gardé')
verifier(decisionsConservation(photo({ transporteurs: [tr({ aFaitUneOffre: true, finParticipation: '2026-06-14' })] })).transporteursASupprimer.length === 0, 'autocariste avec des offres : JAMAIS supprimé')
verifier(decisionsConservation(photo({ transporteurs: [tr({ aFaitUneOffre: true, statut: 'verifie', finParticipation: null })] })).transporteursAEffacer.length === 0, 'autocariste actif : jamais touché')
verifier(decisionsConservation(photo({ transporteurs: [tr({ statut: 'en_attente', derniereSollicitation: '2026-06-14' })] })).transporteursASupprimer.join() === 'T', 'sollicité sans jamais répondre, il y a 5 ans et 1 jour : supprimé')
verifier(decisionsConservation(photo({ transporteurs: [tr({ statut: 'en_attente', derniereSollicitation: '2026-06-15' })] })).transporteursASupprimer.length === 0, 'sollicité il y a 5 ans pile : gardé')
verifier(decisionsConservation(photo({ transporteurs: [tr({ statut: 'verifie', derniereSollicitation: '2020-01-01' })] })).transporteursASupprimer.length === 0, 'autocariste validé : jamais supprimé, même sans offre')

/* Informations du conducteur (lot 1) : effacées 30 jours après le retour. */
{
  const iv = (jourRetour: string) => photo({ infosVoyage: [{ offreId: 'O', jourRetour }] })
  verifier(CONSERVATION_INFOS_VOYAGE_JOURS === 30, 'durée : 30 jours pour les informations du conducteur')
  verifier(decisionsConservation(iv('2031-05-15')).infosVoyageAEffacer.join() === 'O', 'retour il y a 31 jours : prénom et téléphone du conducteur effacés')
  verifier(decisionsConservation(iv('2031-05-16')).infosVoyageAEffacer.length === 0, 'retour il y a 30 jours pile : gardés')
  verifier(decisionsConservation(iv('2031-07-01')).infosVoyageAEffacer.length === 0, 'voyage à venir : jamais touchés')
  verifier(decisionsConservation(photo()).infosVoyageAEffacer.length === 0, 'rien à effacer : liste vide')
}

console.log(`${ok} contrôles au vert${echecs.length ? `, ${echecs.length} ÉCHEC(S)` : ''}`)
for (const e of echecs) console.log('  ✗ ' + e)
process.exit(echecs.length ? 1 : 0)
