'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { confirmerPrixAction } from '../../repondre/actions'
import ChampsOffre, { lireConditionsOffre, lireDetailOffre, type ConditionsOffre } from '../../ChampsOffre'
import type { DetailPrix } from '@/modules/autocar/plateforme'

export default function FormulaireConfirmation({ jeton, detail, equipements, validite, demain, jourDepart, annulationRequise, conditions }: { jeton: string; detail: DetailPrix; equipements: string[]; validite: string; demain: string; jourDepart: string; annulationRequise: boolean; conditions: ConditionsOffre }) {
  const router = useRouter()
  const [e, setE] = useState<string[]>([]); const [en, setEn] = useState(false)
  return (
    <form className="ac-champs" onSubmit={async ev => {
      ev.preventDefault(); const fd = new FormData(ev.currentTarget); setEn(true); setE([])
      const r = await confirmerPrixAction(jeton, { valable_jusqu_au: String(fd.get('validite')), ...lireConditionsOffre(fd), ...lireDetailOffre(fd), accepte: fd.get('cgu') === 'on' })
      setEn(false); if (r.ok) router.refresh(); else setE(r.erreurs)
    }} noValidate>
      <p className="ac-note" style={{ margin: 0 }}>Le prix noté au téléphone est repris sur la première ligne : répartissez-le, ou corrigez-le. Le client verra ce détail.</p>
      <ChampsOffre annulationRequise={annulationRequise} valeurs={conditions} detail={detail} equipements={equipements} />
      <label>Valable jusqu&apos;au<input name="validite" type="date" min={demain} max={jourDepart} defaultValue={validite} required /></label>
      <label className="ac-coche"><input type="checkbox" name="cgu" required /><span>Je confirme ce prix et ces conditions, fixés par moi, et j&apos;accepte les conditions des autocaristes (je suis seul vendeur et responsable du transport ; commission due si le client me choisit et que le voyage a lieu).</span></label>
      {e.length > 0 && <div className="ac-erreurs" role="alert"><ul>{e.map(x => <li key={x}>{x}</li>)}</ul></div>}
      <div><button type="submit" className="ac-btn ac-btn-or" disabled={en}>{en ? 'Envoi…' : 'Je confirme mon prix'}</button></div>
    </form>
  )
}
