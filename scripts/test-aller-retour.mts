/**
 * CONTRÔLE DE L'APPARIEMENT ALLER-RETOUR — sans base, sans réseau.
 *
 *   npx tsx scripts/test-aller-retour.mts
 *
 * Ce qui est éprouvé ici n'est pas un détail de présentation : un appariement
 * trop généreux annoncerait à un vrai client un trajet qu'il n'a pas réservé,
 * et un appariement trop strict lui laisserait croire que son retour a été
 * oublié. Les deux erreurs sont graves, et de sens opposé.
 */
import {
  memeLieu, estLeRetourDe, choisirRetour,
  type CoursePourAppariement,
} from '../src/lib/aller-retour'

let vert = 0, rouge = 0
const verifier = (t: string, ok: boolean, d?: string) => {
  if (ok) { vert++; console.log(`  vert   ${t}`) }
  else { rouge++; console.log(`  ROUGE  ${t}${d ? `\n           ${d}` : ''}`) }
}
const titre = (t: string) => console.log(`\n${t}`)

const MAISON = '6 Allée de Bruxelles, 60180 Nogent-sur-Oise, France'
const CDG    = 'Terminal 2E Gates K, Aéroport de Paris-Charles de Gaulle (CDG), France'

const aller: CoursePourAppariement = {
  id: 'aller-1',
  date_prevue: '2026-12-15T17:45:00.000Z',
  adresse_depart: MAISON,
  adresse_arrivee: CDG,
  passager_email: 'manubood1@hotmail.fr',
  client_id: '1b32f8a9-0000-0000-0000-000000000000',
  statut: 'acceptee',
}

const retourVrai: CoursePourAppariement = {
  id: 'retour-1',
  date_prevue: '2027-01-12T18:45:00.000Z',
  adresse_depart: CDG,
  adresse_arrivee: MAISON,
  passager_email: 'manubood1@hotmail.fr',
  client_id: null,     // le cas réel : le retour n'a pas de compte
  statut: 'acceptee',
}

titre('1. Le miroir, c’est-à-dire le cas normal')
{
  verifier('le retour du dossier réel est reconnu', estLeRetourDe(aller, retourVrai))
  const r = choisirRetour(aller, [retourVrai])
  verifier('il est rendu avec sa date et son arrivée',
    r?.datePrevue === retourVrai.date_prevue && r?.adresseArrivee === MAISON, JSON.stringify(r))
  verifier('et son identifiant, pour pouvoir le retrouver', r?.id === 'retour-1')
}

titre('2. Ce qui N’EST PAS un retour')
{
  verifier('la course elle-même', !estLeRetourDe(aller, aller))

  verifier('une course ANTÉRIEURE (un retour ne précède pas son aller)',
    !estLeRetourDe(aller, { ...retourVrai, date_prevue: '2026-12-01T10:00:00.000Z' }))

  verifier('une course à la même seconde',
    !estLeRetourDe(aller, { ...retourVrai, date_prevue: aller.date_prevue }))

  verifier('un retour ANNULÉ — l’annoncer serait pire que se taire',
    !estLeRetourDe(aller, { ...retourVrai, statut: 'annulee' }))

  // Le piège central : même client, même jour, mais ailleurs.
  verifier('un autre trajet du même client vers un autre endroit',
    !estLeRetourDe(aller, {
      ...retourVrai,
      adresse_depart: CDG,
      adresse_arrivee: '14 rue de Senlis, 60300 Senlis',
    }))

  verifier('un trajet qui repart du même endroit que l’aller (pas un miroir)',
    !estLeRetourDe(aller, { ...retourVrai, adresse_depart: MAISON, adresse_arrivee: CDG }))
}

titre('3. La casse et les espaces ne doivent pas rompre le miroir')
{
  verifier('mêmes lieux écrits différemment',
    memeLieu('  6 Allée de Bruxelles, 60180 Nogent-sur-Oise, FRANCE  ', MAISON))
  verifier('le retour reste reconnu malgré la casse',
    estLeRetourDe(aller, {
      ...retourVrai,
      adresse_depart: CDG.toUpperCase(),
      adresse_arrivee: `  ${MAISON.toLowerCase()} `,
    }))
  verifier('une adresse absente n’apparie rien', !memeLieu(null, MAISON))
  verifier('deux adresses absentes non plus', !memeLieu(null, undefined))
}

titre('4. Deux voyages distincts : on prend le retour le PLUS PROCHE')
{
  const retourLointain: CoursePourAppariement = {
    ...retourVrai, id: 'retour-mars', date_prevue: '2027-03-20T18:45:00.000Z',
  }
  // Volontairement dans le désordre : le tri doit faire le travail.
  const r = choisirRetour(aller, [retourLointain, retourVrai])
  verifier('celui de janvier, pas celui de mars', r?.id === 'retour-1', JSON.stringify(r))

  // Et si le proche est annulé, c'est le lointain qui vaut.
  const r2 = choisirRetour(aller, [retourLointain, { ...retourVrai, statut: 'annulee' }])
  verifier('si le proche est annulé, on prend le suivant', r2?.id === 'retour-mars', JSON.stringify(r2))
}

titre('5. Aucun candidat, aucun appariement')
{
  verifier('liste vide', choisirRetour(aller, []) === null)
  verifier('que des courses hors miroir',
    choisirRetour(aller, [{ ...retourVrai, adresse_arrivee: 'Ailleurs' }]) === null)
}

titre('6. Un aller sans aucune identité ne peut rien apparier')
{
  // `trouverRetour` rend null sans interroger la base : rien à chercher.
  const orphelin: CoursePourAppariement = {
    ...aller, passager_email: null, client_id: null,
  }
  // On éprouve la décision pure, sans base : aucun candidat ne lui est fourni.
  verifier('sans compte ni adresse, rien n’est apparié',
    choisirRetour(orphelin, []) === null)
  // Mais si on LUI fournit le miroir, la règle reste la règle.
  verifier('la règle du miroir ne dépend pas de l’identité',
    estLeRetourDe(orphelin, retourVrai))
}

console.log(`\n${'─'.repeat(60)}`)
console.log(`${vert} vert · ${rouge} rouge`)
console.log('─'.repeat(60))
process.exit(rouge === 0 ? 0 : 1)
