import type { Metadata } from 'next'
import { aujourdhuiParis, decalerJour } from '@/lib/heure'
import { reglagesPlateforme, couvertureMoteur } from './serveur'
import ParcoursDemande from './ParcoursDemande'
import PreuveMoteur from './PreuveMoteur'

export const metadata: Metadata = {
  title: 'Location d’autocar avec chauffeur — estimation immédiate | Owise',
  description: 'Estimation immédiate et détaillée de votre transport en autocar : temps de conduite, second conducteur, péages, hôtel du conducteur. Offres fermes d’autocaristes vérifiés.',
  /* Pas d'indexation tant que la plateforme n'est pas ouverte. */
  robots: { index: false, follow: false },
}

/* LUE À CHAQUE VISITE, et c’est une correction mesurée le 2026-12-08.
   Sans cette ligne, Next fabriquait la page UNE fois, à la mise en ligne :
   les réglages changés depuis l’écran de pilotage (délai, commission…)
   n’arrivaient jamais ici avant le déploiement suivant — on a lu « sous
   24 h » en ligne alors que la base disait 48 h. La date « demain » du
   calendrier restait aussi celle du jour de la mise en ligne. */
export const dynamic = 'force-dynamic'

export default async function PageAutocar() {
  const [rp, couverture] = await Promise.all([reglagesPlateforme(), couvertureMoteur()])
  return (
    <main className="ac-pile">
      <div>
        <p className="ac-sur">Location d&apos;autocar avec chauffeur</p>
        <h1>Votre groupe, <em>chiffré tout de suite.</em></h1>
        {/* CHAPÔ COURT, et c'est une correction mesurée le 2026-12-08.
            L'ancienne version faisait six lignes : sur un téléphone de 390 px,
            la première question tombait SOUS la ligne de flottaison. Le point
            fort du site — l'outil visible dès l'arrivée — était perdu là où la
            plupart des visiteurs arrivent.

            Rien n'est perdu : le détail de ce que compte l'estimation est dans
            la carte « Ce que l'estimation compte », juste à côté, et le délai
            de réponse y est repris. */}
        <p className="ac-intro">
          Une estimation complète en quelques secondes, puis les offres fermes d&apos;autocaristes à la licence vérifiée.
        </p>
      </div>
      <ParcoursDemande
        demain={decalerJour(aujourdhuiParis(), 1)}
        delaiHeures={rp.delai_reponse_heures}
        delaiCircuitHeures={rp.delai_reponse_circuit_heures}
      />
      {/* APRÈS le parcours, jamais avant : le 2026-12-08 on a mesuré qu'un
          chapô trop long poussait la première question sous la ligne de
          flottaison d'un téléphone de 390 px. L'outil reste le premier servi. */}
      <PreuveMoteur c={couverture} />
      <p className="ac-petit" style={{ maxWidth: '70ch' }}>
        Owise vous met en relation avec des autocaristes inscrits. Le transport est assuré et facturé par l&apos;autocariste que vous choisissez, seul responsable de son exécution.
        L&apos;estimation est indicative : chaque autocariste propose librement son prix.
      </p>
    </main>
  )
}
