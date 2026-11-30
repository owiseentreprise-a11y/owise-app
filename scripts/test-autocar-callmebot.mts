/**
 * test-autocar-callmebot.mts — les alertes WhatsApp ne laissent-elles JAMAIS partir une donnée personnelle ?
 *
 *   npx tsx scripts/test-autocar-callmebot.mts            (aucun réseau : un faux CallMeBot)
 *   npx tsx scripts/test-autocar-callmebot.mts --envoyer  (envoie UN vrai message d'essai à CALLMEBOT_PHONE, lu dans .env.local)
 */
const { envoyerAlerteWhatsApp, texteAlerte, donneesInterdites } = await import('../src/modules/autocar/adaptateurs/callmebot')

let ok = 0, ko = 0
const verifier = (c: boolean, m: string) => { if (c) ok++; else ko++; console.log(`${c ? '\x1b[32m✓' : '\x1b[31m✗'}\x1b[0m ${m}`) }

/* Un faux CallMeBot qui note l'adresse appelée. */
let appels: string[] = []
const faux = (reponse: string, status = 200) => async (url: string) => { appels.push(url); return { ok: status < 400, status, text: async () => reponse } }
const cfg = (f: any) => ({ phone: '+33600000000', apikey: 'CLE-ESSAI', fetch: f })

console.log('\x1b[1m1. Ce qui part chez CallMeBot\x1b[0m')
const t = texteAlerte('ALERTE : solde impayé — le car ne part pas impayé', 'AC-2027-0012')
verifier(donneesInterdites(t).length === 0, `le texte d’une alerte ne contient aucune donnée interdite : « ${t.replace(/\n/g, ' / ')} »`)
appels = []
const r = await envoyerAlerteWhatsApp(t, cfg(faux('Message queued. You will receive it in a few seconds.')))
verifier(r.ok && appels.length === 1, 'envoi accepté, une seule requête')
const u = new URL(appels[0] ?? 'http://x')
verifier(u.origin === 'https://api.callmebot.com' && u.pathname === '/whatsapp.php', `adresse appelée : ${u.origin}${u.pathname}`)
verifier(u.searchParams.get('text') === t && u.searchParams.get('phone') === '+33600000000' && u.searchParams.get('apikey') === 'CLE-ESSAI', 'texte, numéro et clé transmis intacts (accents, tirets, retours à la ligne encodés)')

console.log('\n\x1b[1m2. Données personnelles : refusées AVANT tout envoi\x1b[0m')
for (const [texte, quoi] of [
  ['Solde impayé — Mme Dupont, dupont@example.fr', 'une adresse e-mail'],
  ['Rappeler le client au 06 12 34 56 78', 'un téléphone (06 …)'],
  ['Rappeler le +33612345678', 'un téléphone (+33…)'],
  ['Solde impayé : 1 386,00 €', 'un montant en euros'],
  ['Solde impayé : 970 euros', 'un montant en toutes lettres'],
  ['Prise en charge 12 rue de la Paix', 'une adresse postale'],
] as const) {
  appels = []
  const x = await envoyerAlerteWhatsApp(texte, cfg(faux('ok')))
  verifier(!x.ok && appels.length === 0, `${quoi} → refusé, rien n’est envoyé${x.ok ? '' : ' (' + x.raison + ')'}`)
}
for (const n of ['À appeler : devis ouvert 3 fois sans réponse', 'À appeler : devis sans réponse depuis 5 jours', 'Acompte non payé 5 jours après l’acceptation', 'Client public : obtenir le bon de commande', 'ALERTE : solde impayé — le car ne part pas impayé', 'Suppléments impayés depuis 15 jours']) {
  verifier(donneesInterdites(texteAlerte(n, 'AC-2027-0012')).length === 0, `l’alerte « ${n} » peut partir`)
}
verifier(donneesInterdites('Dossier AC-2027-0012').length === 0, 'un numéro de dossier n’est pas pris pour un téléphone')
verifier(donneesInterdites('Devis du 2027-05-10, 50 passagers').length === 0, 'une date et un nombre de passagers passent')

console.log('\n\x1b[1m3. Pannes : jamais d’exception, toujours une raison\x1b[0m')
const e1 = await envoyerAlerteWhatsApp(t, cfg(faux('APIKey is invalid')))
verifier(!e1.ok && /refusé/.test(e1.raison), 'clé invalide (réponse 200 trompeuse) → échec signalé')
const e2 = await envoyerAlerteWhatsApp(t, cfg(faux('Server error', 503)))
verifier(!e2.ok && /503/.test(e2.raison), 'serveur en panne → échec signalé')
const e3 = await envoyerAlerteWhatsApp(t, cfg(async () => { throw new Error('ENOTFOUND') }))
verifier(!e3.ok && /réseau/.test(e3.raison), 'réseau coupé → échec signalé')
const e4 = await envoyerAlerteWhatsApp(t, { ...cfg((_u: string, i?: { signal?: AbortSignal }) => new Promise((_, rej) => i?.signal?.addEventListener('abort', () => rej(new Error('abort'))))), delaiMs: 50 })
verifier(!e4.ok && /délai/.test(e4.raison), 'CallMeBot muet → abandon après le délai')
const e5 = await envoyerAlerteWhatsApp(t, { phone: '', apikey: '', fetch: faux('ok') })
verifier(!e5.ok && /non réglé/.test(e5.raison), 'réglages absents → échec signalé, aucun appel')
const e6 = await envoyerAlerteWhatsApp(t, cfg(faux('ok')) as any && { phone: '06 12 34 56 78', apikey: 'x', fetch: faux('ok') })
verifier(!e6.ok && /\+33/.test(e6.raison), 'numéro mal écrit → échec signalé')

if (process.argv.includes('--envoyer')) {
  console.log('\n\x1b[1m4. Vrai message d’essai\x1b[0m')
  const { readFileSync } = await import('node:fs')
  for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const i = l.indexOf('='); if (i > 0 && !process.env[l.slice(0, i).trim()]) process.env[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["'](.*)["']$/, '$1') }
  const v = await envoyerAlerteWhatsApp(texteAlerte('Essai : les alertes WhatsApp fonctionnent', 'ESSAI'))
  verifier(v.ok, v.ok ? 'message d’essai envoyé : regardez WhatsApp' : `échec : ${v.raison}`)
}

console.log(`\n${ko === 0 ? '\x1b[32m' : '\x1b[31m'}\x1b[1m${ok} contrôle(s) réussi(s), ${ko} échec(s)\x1b[0m`)
process.exit(ko === 0 ? 0 : 1)
