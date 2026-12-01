/**
 * Relecture du registre national des transporteurs — deux fois par semaine.
 *
 * L'État publie le registre le lundi et le jeudi ; ce cron le relit le mardi et le
 * vendredi matin. Les RÈGLES sont dans src/modules/autocar/registre.ts
 * (decisionsRegistre) : un autocariste vérifié qui n'est plus autorisé est SUSPENDU,
 * et seule une suspension due au registre est levée quand il réapparaît.
 *
 * Chaque changement de statut est NOTIFIÉ à l'autocariste, avec son motif : le
 * règlement (UE) 2019/1150 (art. 4) l'impose au plus tard quand la décision prend
 * effet (conditions des autocaristes, art. 12). Si le registre est illisible, rien
 * n'est écrit et l'exploitant est prévenu : les conditions promettent qu'aucune
 * demande n'est transmise sur une lecture de plus de 7 jours.
 */
import { NextResponse } from 'next/server'
import { aujourdhuiParis } from '@/lib/heure'
import { envoyerDecisionAutocariste, envoyerAdminRegistreIllisible } from '@/lib/email'
import { telechargerRegistre, appliquerRegistre } from '@/modules/autocar/adaptateurs/registre-etat'
import { admin } from '@/app/autocar/serveur'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

const fr = (j: string) => j.split('-').reverse().join('/')

export async function GET(req: Request) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const db = admin()
  const jour = aujourdhuiParis()

  let reg
  try {
    reg = await telechargerRegistre()
  } catch (e) {
    const raison = e instanceof Error ? e.message : String(e)
    console.error('[AUTOCAR REGISTRE] lecture impossible :', raison)
    await envoyerAdminRegistreIllisible({ raison })
    return NextResponse.json({ ok: false, raison }, { status: 502 })
  }

  /* Statuts AVANT : pour ne notifier que ce qui change vraiment. */
  const { data: avant } = await db.from('autocar_transporteurs').select('id, statut, email, raison_sociale')
  const parId = new Map((avant ?? []).map(t => [t.id, t]))
  const decisions = await appliquerRegistre(db as never, reg, jour, true)

  const notifiees: string[] = []
  for (const d of decisions) {
    const t = parId.get(d.id)
    if (!t || !d.statut || d.statut === t.statut) continue
    const parti = await envoyerDecisionAutocariste({
      email: t.email, raisonSociale: t.raison_sociale,
      decision: d.statut === 'suspendu' ? 'suspendu' : 'retabli',
      motif: d.motif_statut ?? '',
      effetLe: fr(jour),
    })
    if (parti) notifiees.push(d.id)
    else console.error(`[AUTOCAR REGISTRE] notification non partie pour ${t.raison_sociale}`)
  }

  return NextResponse.json({
    ok: true, situationAu: reg.situation_au, entreprises: reg.entreprises.size, anomalies: reg.anomalies.length,
    autocaristes: decisions.length,
    suspendus: decisions.filter(d => d.statut === 'suspendu' && parId.get(d.id)?.statut !== 'suspendu').length,
    retablis: decisions.filter(d => d.statut === 'verifie' && parId.get(d.id)?.statut !== 'verifie').length,
    notifiees: notifiees.length,
  })
}
