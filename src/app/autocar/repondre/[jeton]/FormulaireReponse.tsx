'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { repondreSollicitationAction, declinerSollicitationAction } from '../actions'

export default function FormulaireReponse({ jeton, demain, jourDepart }: { jeton: string; demain: string; jourDepart: string }) {
  const router = useRouter()
  const [e, setE] = useState<string[]>([]); const [en, setEn] = useState(false); const [decline, setDecline] = useState(false)
  if (decline) return <p className="ac-note">C&apos;est noté : vous ne donnerez pas suite à cette demande. Merci.</p>
  return (
    <form className="ac-champs" onSubmit={async ev => {
      ev.preventDefault(); const fd = new FormData(ev.currentTarget); setEn(true); setE([])
      const r = await repondreSollicitationAction(jeton, { prix_ttc_euros: String(fd.get('prix')), valable_jusqu_au: String(fd.get('validite')), message: String(fd.get('message') ?? ''), accepte: fd.get('cgu') === 'on' })
      setEn(false); if (r.ok) router.refresh(); else setE(r.erreurs)
    }} noValidate>
      <h2>Votre offre</h2>
      <div className="ac-champs ac-champs-2">
        <label>Votre prix TTC (€), tout compris<input name="prix" inputMode="decimal" placeholder="1 850" required /></label>
        <label>Offre valable jusqu&apos;au<input name="validite" type="date" min={demain} max={jourDepart} required /></label>
      </div>
      <label>Ce que comprend votre prix<textarea name="message" maxLength={2000} placeholder="Car de 2024, 57 places, 2 conducteurs, péages et parkings compris, hôtel du conducteur à notre charge." /></label>
      <p className="ac-petit" style={{ margin: 0 }}>Vous fixez librement votre prix. Pas de coordonnées dans le message : elles sont échangées quand le client vous choisit.</p>
      <label className="ac-coche"><input type="checkbox" name="cgu" required /><span>J&apos;accepte les <Link href="/autocar/conditions-autocaristes" style={{ color: 'var(--gold, #C9A84C)' }}>conditions des autocaristes partenaires</Link> : je suis seul vendeur et responsable du transport ; je dois la commission si le client me choisit et que le voyage a lieu.</span></label>
      {e.length > 0 && <div className="ac-erreurs" role="alert"><ul>{e.map(x => <li key={x}>{x}</li>)}</ul></div>}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button type="submit" className="ac-btn ac-btn-or" disabled={en}>{en ? 'Envoi…' : 'Envoyer mon offre'}</button>
        <button type="button" className="ac-btn ac-btn-ligne" onClick={async () => { await declinerSollicitationAction(jeton); setDecline(true) }}>Je ne suis pas disponible</button>
      </div>
    </form>
  )
}
