/**
 * « D'OÙ SORT VOTRE PRIX » — la preuve, en direct, par ce que le moteur contient.
 *
 * Chantier demandé par l'exploitant le 2026-12-07 : « montrer que la machine
 * tourne, uniquement des chiffres réels tirés de la base, jamais un chiffre
 * inventé. »
 *
 * La mesure du 2026-12-08 a imposé un virage : `autocar_demandes` = 0,
 * `autocar_offres` = 0, `autocar_transporteurs` = 0. Un compteur d'activité
 * aurait affiché « 0 demande traitée » sur la page qui doit convaincre. Ce bloc
 * ne prétend donc à AUCUNE fréquentation : il montre la matière du calcul.
 * C'est aussi le vrai écart avec le concurrent, qui n'offre qu'un formulaire.
 *
 * Tout vient de `couvertureMoteur()`. Rien n'est écrit en dur : le jour où un
 * dix-huitième site est tarifé, le chiffre et la liste bougent seuls.
 *
 * Composant SERVEUR : aucun état, aucun effet, aucun JavaScript envoyé.
 */
import type { CouvertureMoteur } from './serveur'

/** « 2026-11-30 » → « 30 novembre 2026 ». Midi : aucun fuseau ne décale le jour. */
function enClair(jour: string): string {
  const d = new Date(`${jour}T12:00:00`)
  if (Number.isNaN(d.getTime())) return jour
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
}

/** Les destinations d'abord, les aéroports ensuite. Ordre alphabétique dans
 *  chaque groupe. Règle d'affichage uniquement : aucun site n'est retiré. */
function ordonner(noms: string[]): string[] {
  const estAeroport = (n: string) => /^a[ée]roport\b/i.test(n)
  const alpha = (a: string, b: string) => a.localeCompare(b, 'fr')
  return [
    ...noms.filter(n => !estAeroport(n)).sort(alpha),
    ...noms.filter(estAeroport).sort(alpha),
  ]
}

function Chiffre({ valeur, quoi }: { valeur: number; quoi: string }) {
  return (
    <div className="ac-pm-chiffre">
      <b>{valeur}</b>
      <span>{quoi}</span>
    </div>
  )
}

export default function PreuveMoteur({ c }: { c: CouvertureMoteur }) {
  /* Si la base ne rend rien, on n'affiche RIEN plutôt qu'une rangée de zéros.
     Une preuve vide est pire que pas de preuve. */
  if (c.sites === 0 && c.trajetsPeage === 0) return null

  return (
    <section className="ac-carte ac-pm" aria-labelledby="ac-pm-titre">
      <p className="ac-sur">D&apos;où sort votre prix</p>
      <h2 id="ac-pm-titre">Des tarifs relevés un par un, pas une fourchette.</h2>
      <p className="ac-note" style={{ maxWidth: '58ch', marginTop: 6 }}>
        Le stationnement au Mont-Saint-Michel n&apos;est pas celui de Versailles, et un
        péage en classe autocar n&apos;est pas celui d&apos;une voiture. Votre estimation
        est construite sur ces montants-là.
      </p>

      <div className="ac-pm-chiffres">
        <Chiffre valeur={c.sites}        quoi="sites dont le stationnement autocar est tarifé" />
        <Chiffre valeur={c.trajetsPeage} quoi="trajets autoroutiers au péage classe autocar" />
        <Chiffre valeur={c.supplements}  quoi="suppléments chiffrés, des vignettes à l’élévateur PMR" />
      </div>

      {c.sitesNoms.length > 0 && (
        /* La liste ENTIÈRE, pas un échantillon : c'est elle, la preuve.
           Seul l'ORDRE est choisi, et par une règle, pas au cas par cas :
           les aéroports passent en fin de liste. Rangés par ordre
           alphabétique, les six aéroports arrivaient tous les premiers et
           l'œil tombait sur « Aéroport d'Amsterdam-Schiphol » là où il
           fallait lire « Mont-Saint-Michel ». Rien n'est caché : les
           dix-sept sont affichés. */
        <ul className="ac-pm-liste">
          {ordonner(c.sitesNoms).map(n => <li key={n}>{n}</li>)}
        </ul>
      )}

      <p className="ac-petit" style={{ marginTop: 14 }}>
        Chaque montant porte sa source.
        {c.verifieLe ? ` Dernière vérification le ${enClair(c.verifieLe)}.` : ''}
        {' '}Les autres postes — temps de conduite, second conducteur, hôtel du
        conducteur — suivent la réglementation, pas une estimation au doigt mouillé.
      </p>
    </section>
  )
}
