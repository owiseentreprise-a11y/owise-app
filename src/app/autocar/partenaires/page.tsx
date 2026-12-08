import type { Metadata } from 'next'
import { reglagesPlateforme } from '../serveur'
import FormulaireInscription from './FormulaireInscription'

export const metadata: Metadata = {
  title: 'Autocaristes partenaires — recevez des demandes de groupes | Owise',
  description: 'Recevez gratuitement les demandes de transport de groupes de votre zone. Vous fixez votre prix et vos conditions ; commission seulement si le voyage a lieu.',
  robots: { index: false, follow: false },
}

/* LUE À CHAQUE VISITE, et c’est une correction mesurée le 2026-12-08.
   Sans cette ligne, Next fabriquait la page UNE fois, à la mise en ligne :
   les réglages changés depuis l’écran de pilotage (délai, commission…)
   n’arrivaient jamais ici avant le déploiement suivant — on a lu « sous
   24 h » en ligne alors que la base disait 48 h. La date « demain » du
   calendrier restait aussi celle du jour de la mise en ligne. */
export const dynamic = 'force-dynamic'

export default async function PagePartenaires() {
  const r = await reglagesPlateforme()
  const taux = String(r.commission_taux_defaut).replace('.', ',')
  return (
    <main>
      <p className="ac-sur">Autocaristes</p>
      <h1>Des groupes de votre zone, <em>sans démarcher.</em></h1>
      <p className="ac-intro">
        Clubs, entreprises, écoles, mariages : les demandes de transport arrivent dans votre boîte, triées par département et par taille de véhicule.
        Vous répondez avec votre prix et vos conditions. Le client signe et paie directement chez vous.
      </p>
      <div className="ac-grille ac-grille-2">
        <section className="ac-carte" aria-labelledby="t-inscription">
          <h2 id="t-inscription">Inscription</h2>
          <p className="ac-note" style={{ marginTop: 0 }}>Deux minutes. Votre licence est vérifiée automatiquement dans le registre national des transporteurs.</p>
          <FormulaireInscription />
        </section>
        <aside className="ac-pile">
          <section className="ac-carte">
            <h3>Ce que ça vous coûte</h3>
            <p style={{ margin: '6px 0 0' }}>
              <span className="ac-chiffre" style={{ fontSize: 34, color: 'var(--gold, #E8713C)' }}>{taux} %</span>
              <span className="ac-note"> du prix TTC, uniquement si le client vous choisit et que le voyage a lieu.</span>
            </p>
            <p className="ac-petit">Inscription et réception des demandes gratuites. Facturée après le voyage, payable par virement à 30 jours.</p>
          </section>
          <section className="ac-carte">
            <h3>Comment ça marche</h3>
            <ol className="ac-etapes" style={{ marginTop: 12 }}>
              <li><span>Vous déposez vos pièces : licence, assurance, attestation URSSAF, Kbis.</span></li>
              <li><span>Vous recevez les demandes de vos départements que vos cars peuvent transporter.</span></li>
              <li><span>Vous répondez avec votre prix ; {r.offres_max} offres au plus par demande.</span></li>
              <li><span>Le client choisit : vous recevez ses coordonnées et traitez directement avec lui.</span></li>
            </ol>
          </section>
          <section className="ac-carte">
            <h3>Les règles du jeu</h3>
            {/* LES ESPACES SONT ÉCRITS À LA MAIN, ET C'EST OBLIGATOIRE ICI.

                Mesuré le 2026-12-05 : écrit « après {r.exclusion_avis_min} avis », la page
                rendait « après 3avis ». L'espace qui OUVRE un texte placé juste après une
                expression est supprimé à la compilation, en silence — aucune erreur, aucun
                avertissement. Un commentaire posé au milieu du paragraphe produit le même
                effet, parce qu'il coupe le texte en deux.

                D'où la règle appliquée ici : une phrase entière par expression, et un
                {' '} explicite à chaque jointure. Le contrôle a balayé les cinq pages
                autocar : c'était la seule occurrence du défaut. */}
            <p className="ac-note" style={{ margin: '6px 0 0' }}>
              Classement par prix, puis par note des clients — personne ne paie pour être mieux placé.{' '}
              {`Une moyenne sous ${String(r.exclusion_note_min).replace('.', ',')}/5 après ${r.exclusion_avis_min} avis peut entraîner l’exclusion.`}{' '}
              Votre prix couvre tout le voyage décrit : ce qu&apos;il ne comprend pas figure par écrit dans votre offre.
            </p>
          </section>
        </aside>
      </div>
    </main>
  )
}
