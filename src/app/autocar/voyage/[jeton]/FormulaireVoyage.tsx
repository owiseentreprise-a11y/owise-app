'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { enregistrerInfosVoyageAction } from '../actions'
import type { InfosVoyage } from '@/modules/autocar/plateforme'

export default function FormulaireVoyage({ jeton, valeurs, dejaDonne, clientPrevenu }: { jeton: string; valeurs: InfosVoyage; dejaDonne: boolean; clientPrevenu: boolean }) {
  const router = useRouter()
  const [e, setE] = useState<string[]>([]); const [en, setEn] = useState(false); const [msg, setMsg] = useState<string | null>(null)
  return (
    <form className="ac-champs" onSubmit={async ev => {
      ev.preventDefault(); const fd = new FormData(ev.currentTarget); setEn(true); setE([]); setMsg(null)
      const v = (k: string) => String(fd.get(k) ?? '')
      const r = await enregistrerInfosVoyageAction(jeton, { conducteur: v('conducteur'), plaque: v('plaque'), modele: v('modele'), telephone: v('telephone'), lieu: v('lieu') })
      setEn(false)
      if (!r.ok) { setE(r.erreurs); return }
      setMsg(r.clientPrevenu ? 'Enregistré. Le client vient d’en être prévenu par e-mail.' : 'Enregistré. Le client les recevra la veille du départ.')
      router.refresh()
    }}>
      <h2>{dejaDonne ? 'Vos informations' : 'Vos informations pour le client'}</h2>
      {dejaDonne && <p className="ac-petit" style={{ margin: 0 }}>{clientPrevenu ? 'Le client les a reçues. Toute modification lui est envoyée aussitôt.' : 'Le client les recevra la veille du départ. Vous pouvez encore les modifier.'}</p>}
      <div className="ac-champs ac-champs-2">
        <label>Prénom du conducteur<input name="conducteur" required maxLength={60} autoComplete="off" defaultValue={valeurs.conducteur} placeholder="Karim" /></label>
        <label>Immatriculation du car<input name="plaque" required maxLength={20} autoComplete="off" defaultValue={valeurs.plaque} placeholder="AB-123-CD" style={{ textTransform: 'uppercase' }} /></label>
        <label>Téléphone joignable le jour même<input name="telephone" type="tel" required maxLength={25} defaultValue={valeurs.telephone} placeholder="06 12 34 56 78" /></label>
        <label>Modèle du car (facultatif)<input name="modele" maxLength={80} defaultValue={valeurs.modele} placeholder="Setra 517 HD, 57 places" /></label>
      </div>
      <label>Lieu précis de prise en charge (facultatif)<textarea name="lieu" maxLength={300} defaultValue={valeurs.lieu} placeholder="Parking de la gare, côté dépose-minute" style={{ minHeight: 60 }} /></label>
      {e.length > 0 && <div className="ac-erreurs" role="alert"><ul>{e.map(x => <li key={x}>{x}</li>)}</ul></div>}
      {msg && <div className="ac-ok" role="status">{msg}</div>}
      <div><button type="submit" className="ac-btn ac-btn-or" disabled={en}>{en ? 'Envoi…' : dejaDonne ? 'Mettre à jour' : 'Envoyer au client'}</button></div>
    </form>
  )
}
