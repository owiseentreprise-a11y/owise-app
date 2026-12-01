/**
 * autocar-maj-registre.mts — relit le registre national et met à jour les autocaristes inscrits.
 *
 *   npx tsx scripts/autocar-maj-registre.mts            SIMULATION : télécharge, lit, dit ce qui changerait
 *   npx tsx scripts/autocar-maj-registre.mts --ecrire   écrit en base (statuts, licences, date du registre)
 *
 * En production, la même chose tournera automatiquement le lundi et le jeudi (lot 5).
 */
import { readFileSync } from 'node:fs'
for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const i = l.indexOf('='); if (i > 0 && !process.env[l.slice(0, i).trim()]) process.env[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["'](.*)["']$/, '$1') }
const { createClient } = await import('@supabase/supabase-js')
const { telechargerRegistre, appliquerRegistre } = await import('../src/modules/autocar/adaptateurs/registre-etat')
const { etatAutocariste } = await import('../src/modules/autocar/registre')

const ecrire = process.argv.includes('--ecrire')
const jour = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())
const reg = await telechargerRegistre()
const autorises = [...reg.entreprises.keys()].filter(s => etatAutocariste(reg, s, jour).autorise).length
console.log(`Registre au ${reg.situation_au} : ${reg.entreprises.size} entreprises, ${autorises} autorisées pour l'autocar, ${reg.anomalies.length} anomalie(s) de saisie.`)
for (const a of reg.anomalies) console.log('  · ' + a)

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const d = await appliquerRegistre(db as never, reg, jour, ecrire)
console.log(`${d.length} autocariste(s) inscrit(s) ; ${d.filter(x => x.statut === 'suspendu').length} suspendu(s), ${d.filter(x => x.statut === 'verifie').length} réactivé(s).`)
for (const x of d.filter(x => x.statut)) console.log(`  · ${x.id} → ${x.statut} ${x.motif_statut ?? ''}`)
console.log(ecrire ? 'Écrit en base.' : 'SIMULATION : rien n\'a été écrit (ajouter --ecrire).')
