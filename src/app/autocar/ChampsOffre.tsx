/**
 * Les conditions d'une offre, saisies de la même façon aux QUATRE endroits où une offre
 * naît : espace autocariste, lien de réponse, prix donné au téléphone (exploitant), et
 * confirmation de ce prix par l'autocariste. Ce qui est écrit ici est montré au client
 * AVANT le bouton « commande avec obligation de paiement » (L.221-14 C. conso ;
 * conditions clients art. 5 et 7, autocaristes art. 5). Les règles : erreursOffre().
 */

export type ConditionsOffre = { inclus: string; paiement: string; annulation: string; message: string }

/** Lit les quatre champs d'un formulaire qui contient <ChampsOffre />. */
export function lireConditionsOffre(fd: FormData): ConditionsOffre {
  const v = (k: string) => String(fd.get(k) ?? '')
  return { inclus: v('inclus'), paiement: v('paiement'), annulation: v('annulation'), message: v('message') }
}

export default function ChampsOffre({ horsFrance, valeurs, pourAutrui = false }: { horsFrance: boolean; valeurs?: Partial<ConditionsOffre>; pourAutrui?: boolean }) {
  const son = pourAutrui ? 'son' : 'votre'
  const ses = pourAutrui ? 'ses' : 'vos'
  return (<>
    <label>Ce que comprend {son} prix, et ce qu&apos;il ne comprend pas
      <textarea name="inclus" required maxLength={1500} defaultValue={valeurs?.inclus ?? ''}
        placeholder="Car de 57 places, 2 conducteurs, carburant, péages et parkings prévus, repas et hôtel des conducteurs. Non compris : heures au-delà du programme (90 € l’heure)." />
    </label>
    <label>Paiement : acompte, solde, moyens acceptés
      <textarea name="paiement" required maxLength={1000} defaultValue={valeurs?.paiement ?? ''}
        placeholder="30 % à la commande, solde 8 jours avant le départ. Virement ou chèque." />
    </label>
    <label>Conditions d&apos;annulation{horsFrance ? '' : ' (facultatif)'}
      <textarea name="annulation" required={horsFrance} maxLength={1500} defaultValue={valeurs?.annulation ?? ''}
        placeholder={horsFrance ? 'Voyage hors de France : indiquez vos conditions.' : 'Laissez vide pour appliquer le barème du contrat type (30 % à 100 % selon la date).'} />
    </label>
    <label>Autre information (facultatif)
      <textarea name="message" maxLength={2000} defaultValue={valeurs?.message ?? ''} placeholder="Car de 2024, Wi-Fi, prises USB." />
    </label>
    <p className="ac-petit" style={{ margin: 0 }}>Ces conditions sont montrées au client avant qu&apos;il accepte : elles font partie du contrat. Pas d&apos;e-mail, de téléphone ni de site dans {ses} textes : les coordonnées sont échangées quand le client choisit.</p>
  </>)
}
