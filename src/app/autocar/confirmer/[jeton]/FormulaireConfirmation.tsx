'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { confirmerPrixAction } from '../../repondre/actions'

export default function FormulaireConfirmation({ jeton, prix, validite, demain, jourDepart }: { jeton: string; prix: string; validite: string; demain: string; jourDepart: string }) {
  const router = useRouter()
  const [e, setE] = useState<string[]>([]); const [en, setEn] = useState(false)
  return (
    <form className="ac-champs" onSubmit={async ev => {
      ev.preventDefault(); const fd = new FormData(ev.currentTarget); setEn(true); setE([])
      const r = await confirmerPrixAction(jeton, { prix_ttc_euros: String(fd.get('prix')), valable_jusqu_au: String(fd.get('validite')), accepte: fd.get('cgu') === 'on' })
      setEn(false); if (r.ok) router.refresh(); else setE(r.erreurs)
    }} noValidate>
      <div className="ac-champs ac-champs-2">
        <label>Votre prix TTC (€)<input name="prix" inputMode="decimal" defaultValue={prix} required /></label>
        <label>Valable jusqu&apos;au<input name="validite" type="date" min={demain} max={jourDepart} defaultValue={validite} required /></label>
      </div>
      <label className="ac-coche"><input type="checkbox" name="cgu" required /><span>Je confirme ce prix, fixé par moi, et j&apos;accepte les conditions des autocaristes partenaires (je suis seul vendeur et responsable du transport ; commission due si le client me choisit et que le voyage a lieu).</span></label>
      {e.length > 0 && <div className="ac-erreurs" role="alert"><ul>{e.map(x => <li key={x}>{x}</li>)}</ul></div>}
      <div><button type="submit" className="ac-btn ac-btn-or" disabled={en}>{en ? 'Envoi…' : 'Je confirme mon prix'}</button></div>
    </form>
  )
}
