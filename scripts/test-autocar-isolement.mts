/**
 * test-autocar-isolement.mts — le module autocar reste-t-il DÉTACHABLE ?
 *
 *   npx tsx scripts/test-autocar-isolement.mts
 *
 * L'exploitant pourra sortir l'activité autocar dans un site à part
 * (AUTOCAR.md § 6). Ce contrôle échoue si :
 *   1. un fichier de src/modules/autocar importe le reste du projet ;
 *   2. le mot « Owise » y est écrit (la marque est un réglage) ;
 *   3. une migration autocar_ référence une table qui n'est pas autocar_.
 * Lecture seule.
 */
import { readFileSync, readdirSync, statSync } from 'fs'
import { join } from 'path'

const RACINE = 'src/modules/autocar'
let ok = 0, ko = 0
const verifier = (c: boolean, m: string) => { if (c) ok++; else ko++; console.log(`${c ? '\x1b[32m✓' : '\x1b[31m✗'}\x1b[0m ${m}`) }

const fichiers = (d: string): string[] => readdirSync(d).flatMap(f => {
  const p = join(d, f).replace(/\\/g, '/')
  return statSync(p).isDirectory() ? fichiers(p) : [p]
})
const code = fichiers(RACINE).filter(f => /\.(ts|tsx)$/.test(f))
verifier(code.length > 0, `${code.length} fichier(s) de code dans ${RACINE}`)

/* 1. Imports : bibliothèques externes, ou chemins relatifs QUI RESTENT dans le module. */
for (const f of code) {
  const src = readFileSync(f, 'utf8')
  const imports = [...src.matchAll(/(?:import|export)[^'"]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)].map(m => m[1] ?? m[2])
  const interdits = imports.filter(i => {
    if (i.startsWith('@/')) return true
    if (!i.startsWith('.')) return false                       // bibliothèque externe
    const cible = join(f, '..', i).replace(/\\/g, '/')
    return !cible.startsWith(RACINE)
  })
  verifier(interdits.length === 0, `${f} : ${interdits.length ? 'importe hors du module → ' + interdits.join(', ') : 'imports internes ou externes seulement'}`)
}

/* 2. La marque n'est écrite nulle part. */
for (const f of fichiers(RACINE)) {
  const src = readFileSync(f, 'utf8')
  const lignes = src.split(/\r?\n/).map((l, i) => [i + 1, l] as const).filter(([, l]) => /owise/i.test(l))
  verifier(lignes.length === 0, `${f} : ${lignes.length ? 'marque écrite en dur, lignes ' + lignes.map(([i]) => i).join(', ') : 'aucune marque écrite en dur'}`)
}

/* 3. Les migrations du module ne touchent que des tables autocar_. */
const migrations = readdirSync('supabase/migrations').filter(f => /autocar/.test(f))
verifier(migrations.length > 0, `${migrations.length} migration(s) autocar`)
for (const m of migrations) {
  const sql = readFileSync(join('supabase/migrations', m), 'utf8').replace(/--.*$/gm, '')
  /* Seules les instructions qui NOMMENT une table : le texte entre apostrophes
     (commentaires « comment on table … is '…' », valeurs insérées) est retiré. */
  const sansTextes = sql.replace(/'(?:[^']|'')*'/g, "''")
  const tables = [...sansTextes.matchAll(/\b(?:create\s+table|alter\s+table|insert\s+into|update|references|comment\s+on\s+table|drop\s+table)\s+(?:if\s+(?:not\s+)?exists\s+)?(?:public\.)?([a-z_][a-z0-9_]*)/gi)].map(x => x[1].toLowerCase())
  /* Seule exception : créer le bucket de fichiers du module, qui doit s'appeler « autocar-… »
     (storage.buckets est la table de Supabase où l'on déclare un bucket). */
  const bucketsAutocar = [...sql.matchAll(/insert\s+into\s+storage\.buckets[^;]*?values\s*\(\s*'([^']*)'/gi)].map(x => x[1])
  const bucketsOk = bucketsAutocar.length > 0 && bucketsAutocar.every(b => b.startsWith('autocar-'))
  const etrangeres = [...new Set(tables.filter(t => !t.startsWith('autocar_') && !(t === 'storage' && bucketsOk)))]
  verifier(etrangeres.length === 0, `${m} : ${etrangeres.length ? 'touche des tables hors module → ' + etrangeres.join(', ') : 'tables autocar_ seulement'}`)
}

console.log(`\n${ko === 0 ? '\x1b[32m' : '\x1b[31m'}\x1b[1m${ok} contrôle(s) réussi(s), ${ko} échec(s)\x1b[0m`)
process.exit(ko === 0 ? 0 : 1)
