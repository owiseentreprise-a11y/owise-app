'use client'
/**
 * Les conditions d'une offre, saisies de la même façon aux QUATRE endroits où une offre
 * naît : espace autocariste, lien de réponse, prix donné au téléphone (exploitant), et
 * confirmation de ce prix par l'autocariste. Ce qui est écrit ici est montré au client
 * AVANT le bouton « commande avec obligation de paiement » (L.221-14 C. conso ;
 * conditions clients art. 5 et 7, autocaristes art. 5). Les règles : erreursOffre(),
 * erreursDetailPrix(), erreursEquipements().
 *
 * Lot 1 (2026-12-02) : l'autocariste répartit SON prix sur des lignes imposées ; le prix
 * de l'offre est leur somme, recalculée par le serveur. L'exploitant qui note un prix
 * donné au téléphone ne saisit pas de détail (`avecDetail={false}`) : l'autocariste le
 * donne en confirmant.
 */
import { useState } from 'react'
import { formaterMontant } from '@/lib/montant'
import { POSTES_PRIX, LIBELLE_POSTE, EQUIPEMENTS, LIBELLE_EQUIPEMENT, sommeDetail, detailDepuisSaisie, type DetailPrix } from '@/modules/autocar/plateforme'

export type ConditionsOffre = { inclus: string; paiement: string; annulation: string; message: string }
export type SaisieDetail = { detail: Record<string, string>; equipements: string[] }

/** Lit les champs d'un formulaire qui contient <ChampsOffre />. */
export function lireConditionsOffre(fd: FormData): ConditionsOffre {
  const v = (k: string) => String(fd.get(k) ?? '')
  return { inclus: v('inclus'), paiement: v('paiement'), annulation: v('annulation'), message: v('message') }
}
export function lireDetailOffre(fd: FormData): SaisieDetail {
  const detail: Record<string, string> = {}
  for (const p of POSTES_PRIX) detail[p] = String(fd.get(`detail_${p}`) ?? '')
  return { detail, equipements: fd.getAll('equipement').map(String) }
}

const AIDE: Record<string, string> = {
  transport: 'Le car, ses conducteurs, le carburant.',
  peages: 'Les péages du programme.',
  stationnements: 'Parkings, accès d’aéroport, dépose minute.',
  frais_conducteurs: 'Repas et nuits des conducteurs pendant le voyage.',
  autres: 'Tout autre frais déjà prévu (écrivez lequel dans « ce que comprend le prix »).',
}

function DetailPrixChamps({ initial }: { initial?: DetailPrix }) {
  const [v, setV] = useState<Record<string, string>>(() =>
    Object.fromEntries(POSTES_PRIX.map(p => [p, initial?.[p] ? String(initial[p]! / 100).replace('.', ',') : ''])))
  const detail = detailDepuisSaisie(v)
  const illisible = Object.values(detail).some(c => Number.isNaN(c))
  const total = illisible ? null : sommeDetail(detail)
  return (
    <fieldset className="ac-detail">
      <legend>Votre prix, ligne par ligne (TTC)</legend>
      <p className="ac-petit" style={{ margin: '0 0 8px' }}>Vous fixez chaque montant. Le client voit ce détail : il sait d’avance qu’aucun frais prévu ne s’ajoutera. Laissez vide une ligne sans frais.</p>
      {POSTES_PRIX.map(p => (
        <label key={p} className="ac-detail-ligne">
          <span>{LIBELLE_POSTE[p]}{p === 'transport' ? ' *' : ''}<small>{AIDE[p]}</small></span>
          <input name={`detail_${p}`} inputMode="decimal" placeholder={p === 'transport' ? '1 500' : '0'} value={v[p]} required={p === 'transport'}
            onChange={e => setV(x => ({ ...x, [p]: e.target.value }))} aria-label={`${LIBELLE_POSTE[p]}, en euros TTC`} />
        </label>
      ))}
      <p className="ac-detail-total" aria-live="polite">
        <span>Prix TTC de votre offre</span>
        <span className="ac-chiffre">{total === null ? 'montant illisible' : formaterMontant(total / 100)}</span>
      </p>
    </fieldset>
  )
}

function EquipementsChamps({ initial }: { initial?: string[] }) {
  return (
    <fieldset className="ac-detail">
      <legend>Équipements du car proposé</legend>
      <div className="ac-equipements">
        {EQUIPEMENTS.map(eq => (
          <label key={eq} className="ac-coche"><input type="checkbox" name="equipement" value={eq} defaultChecked={initial?.includes(eq)} /><span>{LIBELLE_EQUIPEMENT[eq]}</span></label>
        ))}
      </div>
      <p className="ac-petit" style={{ margin: '6px 0 0' }}>Cochez seulement ce que le car qui fera le voyage possède vraiment : c’est un engagement envers le client.</p>
    </fieldset>
  )
}

export default function ChampsOffre({ annulationRequise, valeurs, pourAutrui = false, avecDetail = true, detail, equipements }: {
  annulationRequise: boolean; valeurs?: Partial<ConditionsOffre>; pourAutrui?: boolean
  /** false pour l'exploitant qui note un prix donné au téléphone. */
  avecDetail?: boolean; detail?: DetailPrix; equipements?: string[]
}) {
  const son = pourAutrui ? 'son' : 'votre'
  const ses = pourAutrui ? 'ses' : 'vos'
  return (<>
    {avecDetail && <DetailPrixChamps initial={detail} />}
    {avecDetail && <EquipementsChamps initial={equipements} />}
    <label>Ce que comprend {son} prix, et ce qu&apos;il ne comprend pas
      <textarea name="inclus" required maxLength={1500} defaultValue={valeurs?.inclus ?? ''}
        placeholder="Car de 57 places, 2 conducteurs, carburant, péages et parkings prévus, repas et hôtel des conducteurs. Non compris : heures au-delà du programme (90 € l’heure)." />
    </label>
    <label>Paiement : acompte, solde, moyens acceptés
      <textarea name="paiement" required maxLength={1000} defaultValue={valeurs?.paiement ?? ''}
        placeholder="30 % à la commande, solde 8 jours avant le départ. Virement ou chèque." />
    </label>
    <label>Conditions d&apos;annulation{annulationRequise ? '' : ' (facultatif)'}
      <textarea name="annulation" required={annulationRequise} maxLength={1500} defaultValue={valeurs?.annulation ?? ''}
        placeholder={annulationRequise ? 'Indiquez vos conditions : le contrat type français ne s\u2019applique pas ici.' : 'Laissez vide pour appliquer le barème du contrat type (30 % à 100 % selon la date).'} />
    </label>
    <label>Autre information (facultatif)
      <textarea name="message" maxLength={2000} defaultValue={valeurs?.message ?? ''} placeholder="Car de 2024, sièges inclinables, soutes spacieuses." />
    </label>
    <p className="ac-petit" style={{ margin: 0 }}>Ces conditions sont montrées au client avant qu&apos;il accepte : elles font partie du contrat. Pas d&apos;e-mail, de téléphone ni de site dans {ses} textes : les coordonnées sont échangées quand le client choisit.</p>
  </>)
}
