// Textes lus par le visiteur : on parle de « chauffeur privé », pas de « VTC ».
// Décision de l'exploitant du 2026-12-09 : seulement ce qui est AFFICHÉ.
// Les titres lus par Google (metaTitle, description), les adresses des pages
// et les mentions légales gardent « VTC ».
//
// Sont protégés, car ce sont des statuts légaux ou des comparaisons :
// « carte professionnelle VTC », « carte VTC », « certifiés VTC »,
// « registre VTC », et toute phrase qui compare au taxi.

const PROTEGES: RegExp[] = [
  /carte (?:professionnelle )?VTC/gi,
  /certifi[ée]s? VTC/gi,
  /registre (?:des )?VTC/gi,
  /licence VTC/gi,
  /statut (?:de )?VTC/gi,
  /examen (?:de )?VTC/gi,
  /[Tt]axi(?:s)?\s*(?:vs\.?|ou|et|contre|\/|ou un|ou le)\s*(?:un |le )?VTC/g,
  /VTC\s*(?:vs\.?|ou|et|contre|\/)\s*(?:un |le )?[Tt]axi/g,
]

// Remplacements, dans l'ordre. Chacun a été éprouvé sur les phrases réelles
// du site (scripts releve-mot-vtc.mjs et essai-libelle-visible.mjs).
const REGLES: [RegExp, string][] = [
  [/[Cc]hauffeur [Pp]rivé VTC/g, 'Chauffeur privé'],
  [/\b([Cc])hauffeur VTC/g, '$1hauffeur privé'],
  [/\b([Cc])hauffeurs VTC/g, '$1hauffeurs privés'],
  [/\bVTC certifiée?s?/g, 'Chauffeurs certifiés'],
  [/Guides VTC/g, 'Guides'],
  [/\b[Tt]ransferts? en VTC\b/g, 'transfert avec chauffeur privé'],
  [/\b([Tt]ransferts?) VTC\b/g, '$1 avec chauffeur privé'],
  [/\b([Ss]olutions?|[Ss]ervices?|[Oo]ffres?) VTC\b/g, '$1 de chauffeur privé'],
  [/\b([Tt]arifs?|[Pp]rix|[Ff]orfaits?) VTC\b/g, '$1 chauffeur privé'],
  [/\b([Tt]rajets?|[Cc]ourses?|[Vv]oyages?|[Dd]éplacements?) VTC\b/g, '$1 avec chauffeur privé'],
  [/\b([Mm]on) VTC\b/g, '$1 chauffeur'],
  [/\b([Vv]otre|[Nn]otre|[Uu]n|[Ll]e|[Dd]u|[Aa]u|[Cc]e) VTC\b/g, '$1 chauffeur privé'],
  [/\b([Dd]['’]un) VTC\b/g, '$1 chauffeur privé'],
  [/\b[Ll]es VTC\b/g, 'les chauffeurs privés'],
  [/\b[Ee]n VTC\b/g, 'avec chauffeur privé'],
  [/\bVTC Owise\b/g, 'chauffeur privé Owise'],
  [/\bOwise VTC\b/g, 'Owise'],
  // En tête d'un titre : « VTC Senlis & Environs » → « Chauffeur privé Senlis & Environs »
  [/^VTC\s+/g, 'Chauffeur privé '],
  // Après une flèche ou un séparateur, dans un titre composé
  [/(→|—|·|\|)\s*VTC\s+/g, '$1 Chauffeur privé '],
  [/\b([Tt]ransport) VTC\b/g, '$1 avec chauffeur privé'],
  [/\b([Ss]upplément(?: de)?) nuit VTC\b/g, '$1 de nuit'],
  // Dernier recours : tout « VTC » restant (non protégé) devient « chauffeur privé ».
  [/(^|[.!?:]\s+)VTC\b/g, '$1Chauffeur privé'],
  [/\bVTC\b/g, 'chauffeur privé'],
  // Jamais deux fois de suite (« tarif fixe VTC chauffeur privé »).
  [/([Cc]hauffeurs? privés?) chauffeurs? privés?/g, '$1'],
  // « VTC Chantilly — Chauffeur Privé » ne doit pas devenir
  // « Chauffeur privé Chantilly — Chauffeur Privé ».
  [/^([Cc]hauffeur privé .+?)\s*[—–]\s*[Cc]hauffeur [Pp]rivé\s*$/g, '$1'],
]

/** Texte affiché au visiteur : « VTC » devient « chauffeur privé », sauf les mentions légales. */
export function chauffeurPrive(texte: string): string
export function chauffeurPrive(texte: string | null | undefined): string | null | undefined
export function chauffeurPrive(texte: string | null | undefined) {
  if (!texte || !texte.includes('VTC')) return texte
  const gardes: string[] = []
  let t = texte
  for (const re of PROTEGES) {
    t = t.replace(re, (m) => {
      gardes.push(m)
      return `\u0000${gardes.length - 1}\u0000`
    })
  }
  for (const [re, par] of REGLES) {
    t = t.replace(re, par)
  }
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => gardes[Number(i)])
}

/** Pour une liste de liens : on retire simplement « VTC » en tête (« VTC Paris → » devient « Paris → »). */
export function libelleLien(texte: string): string {
  return chauffeurPrive(texte.replace(/^VTC\s+/, '').replace(/\s*[—–]\s*[Cc]hauffeur [Pp]rivé\s*$/, ''))
}
