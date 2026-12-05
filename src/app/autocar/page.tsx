import type { Metadata } from 'next'
import { aujourdhuiParis, decalerJour } from '@/lib/heure'
import { reglagesPlateforme } from './serveur'
import FormulaireDemande from './FormulaireDemande'

export const metadata: Metadata = {
  title: 'Location d’autocar avec chauffeur — estimation immédiate | Owise',
  description: 'Estimation immédiate et détaillée de votre transport en autocar : temps de conduite, second conducteur, péages, hôtel du conducteur. Offres fermes d’autocaristes vérifiés.',
  /* Pas d'indexation tant que la plateforme n'est pas ouverte. */
  robots: { index: false, follow: false },
}

export default async function PageAutocar() {
  const rp = await reglagesPlateforme()
  return (
    <main className="ac-pile">
      <div>
        <p className="ac-sur">Location d&apos;autocar avec chauffeur</p>
        <h1>Votre groupe, <em>chiffré tout de suite.</em></h1>
        <p className="ac-intro">
          Une estimation complète en quelques secondes — temps de conduite légal, second conducteur, péages, hôtel du conducteur, parkings —
          puis les offres fermes d&apos;autocaristes à la licence vérifiée, invités à répondre sous {rp.delai_reponse_heures} h ({rp.delai_reponse_circuit_heures} h pour un voyage de plusieurs jours) — délai indicatif, qui court à compter de la transmission de votre demande.
        </p>
      </div>
      <FormulaireDemande demain={decalerJour(aujourdhuiParis(), 1)} />
      <p className="ac-petit" style={{ maxWidth: '70ch' }}>
        Owise vous met en relation avec des autocaristes inscrits. Le transport est assuré et facturé par l&apos;autocariste que vous choisissez, seul responsable de son exécution.
        L&apos;estimation est indicative : chaque autocariste propose librement son prix.
      </p>
    </main>
  )
}
