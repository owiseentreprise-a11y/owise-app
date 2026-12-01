import Link from 'next/link'
import type { TexteContractuel } from './textes'

/** Rendu d'un texte contractuel : sommaire, articles, version. Le texte lui-même vit dans textes.ts. */
export default function TexteConditions({ t, autre }: { t: TexteContractuel; autre: { href: string; libelle: string } }) {
  const ancre = (i: number) => `art-${i + 1}`
  return (
    <main style={{ maxWidth: 760 }}>
      <p className="ac-sur">Version du {t.enVigueurLe}</p>
      <h1 style={{ fontSize: 'clamp(30px,4.4vw,44px)' }}>{t.titre}</h1>
      <p className="ac-intro" style={{ marginBottom: 20 }}>{t.chapeau}</p>

      <nav aria-label="Sommaire" className="ac-carte" style={{ marginBottom: 24 }}>
        <ol style={{ margin: 0, paddingLeft: 18, columns: '2 260px', columnGap: 28, fontSize: 13, lineHeight: 1.9 }}>
          {t.articles.map((a, i) => (
            <li key={a.titre} style={{ listStyle: 'none', marginLeft: -18 }}>
              <a href={`#${ancre(i)}`} style={{ color: 'var(--text-2, #A3A3B8)', textDecoration: 'none' }}>{a.titre}</a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="ac-pile" style={{ gap: 26 }}>
        {t.articles.map((a, i) => (
          <section key={a.titre} id={ancre(i)} aria-labelledby={`${ancre(i)}-t`} style={{ scrollMarginTop: 24 }}>
            <h2 id={`${ancre(i)}-t`} style={{ fontSize: 22, margin: '0 0 8px' }}>{a.titre}</h2>
            {a.blocs.map((b, j) => typeof b === 'string'
              ? <p key={j} style={{ margin: '0 0 10px', lineHeight: 1.7, color: 'var(--text, #EDE8DF)', fontSize: 15 }}>{b}</p>
              : 'liste' in b
                ? <ul key={j} style={{ margin: '0 0 10px', paddingLeft: 20, lineHeight: 1.7, fontSize: 15 }}>{b.liste.map(x => <li key={x} style={{ marginBottom: 4 }}>{x}</li>)}</ul>
                /* Clause « très apparente » (art. 48 CPC) : encadrée, en gras. */
                : <p key={j} style={{ margin: '6px 0 10px', padding: '14px 16px', border: '1px solid var(--gold, #C9A84C)', borderRadius: 10, fontWeight: 700, lineHeight: 1.6, fontSize: 15, color: 'var(--text, #EDE8DF)' }}>{b.encadre}</p>)}
          </section>
        ))}
      </div>

      <hr className="ac-separe" />
      <p className="ac-petit">
        Version {t.version}, en vigueur le {t.enVigueurLe}. Voir aussi : <Link href={autre.href} style={{ color: 'var(--gold, #C9A84C)' }}>{autre.libelle}</Link>
        {' · '}<Link href="/mentions-legales" style={{ color: 'var(--gold, #C9A84C)' }}>Mentions légales</Link>
      </p>
    </main>
  )
}
