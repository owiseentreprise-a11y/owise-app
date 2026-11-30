/**
 * Alertes à l'exploitant sur WhatsApp, par CallMeBot (choix de l'exploitant, 2026-12-01).
 *
 * CallMeBot est un service gratuit tenu par une seule personne, sans lien avec
 * WhatsApp/Meta : une simple requête HTTP, rien d'installé. Il ne dit pas ce qu'il
 * fait du contenu des messages. D'où la règle de ce fichier : AUCUNE donnée
 * personnelle ne part chez lui — ni nom, ni téléphone, ni e-mail, ni adresse, ni
 * montant. Le message dit le type d'alerte et le numéro du dossier ; le détail
 * reste dans l'administration.
 *
 * Il ne remplace pas l'écran d'administration : si CallMeBot est en panne, l'alerte
 * y reste affichée. Un envoi raté ne lève jamais d'erreur, il le dit.
 *
 * Réglages (jamais dans le code) : CALLMEBOT_PHONE (ex. +33612345678) et
 * CALLMEBOT_APIKEY, dans .env.local et dans les variables Vercel.
 */

export type ResultatEnvoi = { ok: true } | { ok: false; raison: string }

/** Ce qui ressemble à une donnée personnelle ou à un montant : refusé avant tout envoi. */
const INTERDITS: [RegExp, string][] = [
  [/[\w.+-]+@[\w-]+\.[\w.]+/, 'adresse e-mail'],
  [/(\+|00)\d[\d\s.-]{7,}|\b0[1-9](?:[\s.-]?\d{2}){4}\b/, 'numéro de téléphone'],
  [/\d[\d\s]*(?:[.,]\d{1,2})?\s*(?:€|eur\b|euros?\b)/i, 'montant'],
  [/\b\d{1,4}\s*(?:bis\s+)?(?:rue|avenue|av\.|boulevard|bd|chemin|allée|place|impasse|route)\b/i, 'adresse postale'],
]

export function donneesInterdites(texte: string): string[] {
  return INTERDITS.filter(([re]) => re.test(texte)).map(([, nom]) => nom)
}

/** Le texte d'une alerte : son intitulé et la référence du dossier, rien d'autre. */
export function texteAlerte(intitule: string, referenceDossier: string): string {
  return `Autocar — ${intitule}\nDossier ${referenceDossier}\nDétail dans l'administration.`
}

type Fetch = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>

export async function envoyerAlerteWhatsApp(
  texte: string,
  cfg: { phone?: string; apikey?: string; fetch?: Fetch; delaiMs?: number } = {},
): Promise<ResultatEnvoi> {
  const phone = cfg.phone ?? process.env.CALLMEBOT_PHONE
  const apikey = cfg.apikey ?? process.env.CALLMEBOT_APIKEY
  if (!phone || !apikey) return { ok: false, raison: 'CALLMEBOT_PHONE ou CALLMEBOT_APIKEY non réglé' }
  if (!/^\+\d{8,15}$/.test(phone)) return { ok: false, raison: 'CALLMEBOT_PHONE doit s’écrire +33… sans espace' }
  const interdits = donneesInterdites(texte)
  if (interdits.length) return { ok: false, raison: `envoi refusé : le texte contient ${interdits.join(', ')}` }
  const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(phone)}&text=${encodeURIComponent(texte)}&apikey=${encodeURIComponent(apikey)}`
  const controle = new AbortController()
  const minuterie = setTimeout(() => controle.abort(), cfg.delaiMs ?? 15000)
  try {
    const r = await (cfg.fetch ?? (fetch as unknown as Fetch))(url, { signal: controle.signal })
    const corps = await r.text()
    /* CallMeBot répond 200 même pour certaines erreurs (clé invalide, numéro non activé) : on lit le texte. */
    if (!r.ok || /error|invalid|not\s+(?:activated|registered)|apikey is not/i.test(corps)) {
      return { ok: false, raison: `CallMeBot a refusé (HTTP ${r.status}) : ${corps.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160)}` }
    }
    return { ok: true }
  } catch (e) {
    return { ok: false, raison: controle.signal.aborted ? 'CallMeBot ne répond pas (délai dépassé)' : `réseau : ${(e as Error).message}` }
  } finally {
    clearTimeout(minuterie)
  }
}
