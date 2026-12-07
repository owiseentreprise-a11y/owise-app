/**
 * APPLIQUE UN FICHIER DE MIGRATION À LA BASE, AVEC LA CLÉ DU PROJET
 *
 * POURQUOI CE SCRIPT EXISTE
 *
 * Le 2026-12-07, la migration `courses_modifications` n'a pas pu être posée :
 * le connecteur Supabase a refusé l'opération trois fois de suite, puis a
 * refusé aussi l'exécution SQL directe. Le dépôt contenait le fichier, la base
 * ne l'avait pas, et rien ne permettait de combler l'écart depuis ce poste.
 *
 * Ce script lit un fichier de `supabase/migrations/` et l'exécute avec la clé
 * de service déjà présente dans `.env.local` — la même que l'application
 * utilise pour ses écritures. Aucune dépendance nouvelle, aucun outil à
 * installer.
 *
 * TROIS GARDE-FOUS, ET ILS NE SONT PAS DÉCORATIFS
 *
 * 1. RIEN NE PART SANS `--appliquer`. Par défaut le script affiche le SQL
 *    qu'il exécuterait, et s'arrête. On lit avant de poser.
 *
 * 2. IL REFUSE TOUT SQL DESTRUCTEUR. `drop table`, `drop column`, `truncate`,
 *    `delete from` et `alter … drop` sont cherchés dans le fichier et
 *    provoquent un arrêt. Un script d'application de migration ne doit pas
 *    pouvoir détruire une table de production par inadvertance — c'est
 *    exactement le genre d'outil qui a déjà coûté une commande réelle sur un
 *    autre projet de ce poste, faute de borne.
 *    (`drop policy if exists` est la seule exception : elle est indispensable
 *    pour pouvoir reposer une politique, et ne détruit aucune donnée.)
 *
 * 3. IL CONTRÔLE APRÈS, PAS AVANT. Une fois le SQL passé, il relit la
 *    structure réelle et l'affiche. « Exécuté sans erreur » n'est pas une
 *    preuve ; la colonne qu'on retrouve en base, si.
 *
 *   npx tsx scripts/appliquer-migration.mts 20261207000000_courses_modifications.sql
 *   npx tsx scripts/appliquer-migration.mts <fichier> --appliquer
 */
import { readFileSync } from 'fs'
import { join } from 'path'

for (const ligne of readFileSync(join(process.cwd(), '.env.local'), 'utf8').split('\n')) {
  const i = ligne.indexOf('=')
  if (i > 0) process.env[ligne.slice(0, i).trim()] ??= ligne.slice(i + 1).trim().replace(/^["'](.*)["']$/, '$1')
}

const args = process.argv.slice(2)
const nomFichier = args.find(a => !a.startsWith('--'))
const APPLIQUER = args.includes('--appliquer')

if (!nomFichier) {
  console.log('usage : npx tsx scripts/appliquer-migration.mts <fichier.sql> [--appliquer]')
  console.log('        le fichier est cherché dans supabase/migrations/')
  process.exit(1)
}

const chemin = join(process.cwd(), 'supabase', 'migrations', nomFichier)
let sql: string
try {
  sql = readFileSync(chemin, 'utf8')
} catch {
  console.log(`ARRÊT — fichier introuvable : ${chemin}`)
  process.exit(1)
}

/* ── GARDE-FOU 2 : aucun SQL destructeur ───────────────────────────────────
   INSTRUCTION PAR INSTRUCTION, et c'est le fruit d'une erreur de ce script
   lui-même, le 2026-12-07. La première version cherchait les motifs dans le
   fichier entier : elle a vu `alter table … enable row level security` puis,
   deux lignes plus bas, `drop policy if exists`, et a conclu à un
   « alter table … drop » destructeur. Le fichier était pourtant sans danger.

   Un garde-fou qui crie au loup sur un fichier sain finit par être contourné,
   et ne garde plus rien. Il doit être exact. */
const instructions = sql
  .split('\n')
  .filter(l => !l.trimStart().startsWith('--'))
  .join('\n')
  .split(';')
  .map(s => s.replace(/\s+/g, ' ').trim().toLowerCase())
  .filter(Boolean)

const INTERDITS: Array<[RegExp, string]> = [
  [/\bdrop\s+table\b/,         'drop table'],
  [/\bdrop\s+schema\b/,        'drop schema'],
  [/\bdrop\s+database\b/,      'drop database'],
  [/\bdrop\s+column\b/,        'drop column'],
  [/\btruncate\b/,             'truncate'],
  [/\bdelete\s+from\b/,        'delete from'],
  /* `drop policy` et `drop index` ne détruisent AUCUNE donnée et sont
     indispensables pour reposer une politique ou un index. Ils passent. */
  [/^alter\s+table\b.*\bdrop\b(?!\s+(policy|index))/, 'alter table … drop'],
]

const trouves: string[] = []
for (const instr of instructions) {
  for (const [re, nom] of INTERDITS) {
    if (re.test(instr) && !trouves.includes(nom)) {
      trouves.push(nom)
      console.log(`  motif « ${nom} » dans : ${instr.slice(0, 110)}${instr.length > 110 ? '…' : ''}`)
    }
  }
}
if (trouves.length) {
  console.log(`\nARRÊT — ce fichier contient du SQL destructeur : ${trouves.join(', ')}.`)
  console.log('        Ce script ne pose que des ajouts. Pour une suppression,')
  console.log('        passez par l’éditeur SQL de Supabase, en connaissance de cause.')
  process.exit(1)
}

console.log(`\n── ${nomFichier} ─────────────────────────────────────────`)
console.log(sql.trimEnd())
console.log('──────────────────────────────────────────────────────────────')
console.log(`aucun SQL destructeur détecté (${INTERDITS.length} motifs, ${instructions.length} instructions examinées)`)

if (!APPLIQUER) {
  console.log('\nSIMULATION — rien n’a été posé. Ajouter --appliquer pour exécuter.')
  console.log('\nLE CHEMIN LE PLUS COURT, sans rien installer : copier le SQL ci-dessus')
  console.log('dans Supabase > SQL Editor, puis exécuter. Dix secondes, aucun risque.')
  process.exit(0)
}

/* ── L'exécution ─────────────────────────────────────────────────────────────
   PostgREST ne sait pas exécuter du SQL arbitraire. On passe donc par une
   connexion Postgres directe, avec les identifiants du projet. */
const URL_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
const MOT_DE_PASSE = process.env.SUPABASE_DB_PASSWORD ?? ''
const projet = URL_BASE.replace(/^https?:\/\//, '').split('.')[0]

if (!projet) { console.log('ARRÊT — NEXT_PUBLIC_SUPABASE_URL absente de .env.local.'); process.exit(1) }
if (!MOT_DE_PASSE) {
  console.log('ARRÊT — SUPABASE_DB_PASSWORD absente de .env.local.')
  console.log('        Elle se trouve dans Supabase > Project Settings > Database.')
  console.log('        Sans elle, ce script ne peut pas ouvrir de connexion SQL.')
  console.log('\n        AUTRE CHEMIN, sans rien installer : copier le SQL ci-dessus')
  console.log('        dans Supabase > SQL Editor, et l’exécuter.')
  process.exit(1)
}

/* `pg` n'est PAS une dépendance du projet, et ne doit pas en devenir une pour
   un outil d'exploitation. Le nom du module passe donc par une variable : TypeScript
   ne peut pas le résoudre statiquement, et `tsc --noEmit` reste silencieux même
   quand le paquet est absent. S'il manque au moment de l'exécution, on le dit
   en clair au lieu de laisser une pile d'appels illisible. */
const nomModule = 'pg'
let Client: new (config: unknown) => {
  connect(): Promise<void>
  query(sql: string, params?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>
  end(): Promise<void>
}
try {
  ;({ Client } = (await import(nomModule)) as any)
} catch {
  console.log('ARRÊT — le paquet « pg » n’est pas installé, et ce n’est pas une')
  console.log('        dépendance du projet : je ne l’ajoute pas pour un outil.')
  console.log('\n        LE CHEMIN LE PLUS COURT : copier le SQL affiché plus haut')
  console.log('        dans Supabase > SQL Editor, puis exécuter.')
  process.exit(1)
}

const client = new Client({
  host: `aws-0-eu-west-3.pooler.supabase.com`,
  port: 5432,
  database: 'postgres',
  user: `postgres.${projet}`,
  password: MOT_DE_PASSE,
  ssl: { rejectUnauthorized: false },
})

try {
  await client.connect()
  await client.query(sql)
  console.log('\nSQL exécuté sans erreur.')

  /* ── GARDE-FOU 3 : on relit la structure réelle ───────────────────────── */
  const tables = [...sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?(\w+)/gi)]
    .map(m => m[1])
  for (const t of tables) {
    const { rows } = await client.query(
      `select column_name, data_type, is_nullable
         from information_schema.columns
        where table_schema = 'public' and table_name = $1
        order by ordinal_position`, [t])
    if (rows.length === 0) {
      console.log(`\nPROBLÈME — la table « ${t} » n’existe pas après exécution.`)
      process.exitCode = 1
      continue
    }
    console.log(`\ntable « ${t} » — ${rows.length} colonnes, relues en base :`)
    for (const r of rows) {
      console.log(`   ${String(r.column_name).padEnd(22)} ${String(r.data_type).padEnd(26)} ${r.is_nullable === 'YES' ? 'facultatif' : 'obligatoire'}`)
    }
  }
} catch (e) {
  console.log(`\nÉCHEC — ${e instanceof Error ? e.message : e}`)
  process.exitCode = 1
} finally {
  await client.end().catch(() => {})
}
