-- Module AUTOCAR — saisons et majorations (2026-11-30).
-- Demande de l'exploitant : « plusieurs saisons, plusieurs tarifs de majoration,
-- toujours modifiables ». Remplace les deux colonnes de autocar_parametres qui
-- ne permettaient qu'UNE haute saison (laissées en place, inutilisées).
-- Règle : une période se répète chaque année, du jour `debut` au jour `fin`
-- (format MM-JJ, une période peut passer le 31 décembre). Si plusieurs périodes
-- s'appliquent au même jour, on retient la PLUS FORTE majoration (pas de cumul).
-- Le jour qui compte est celui du DÉPART du voyage.
-- Valeurs de départ (AUTOCAR.md § 3) : seules les périodes « printemps » et
-- « décembre » sont appuyées par une source (forte demande : printemps et
-- décembre, culture-rh.com ; mars-août plus demandé, liligo.fr). Les autres sont
-- des hypothèses à confirmer par l'exploitant, et le disent dans leur note.

create table public.autocar_saisons (
  code            text primary key,
  nom             text not null,
  debut           text not null check (debut ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'),
  fin             text not null check (fin   ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'),
  jours_semaine   integer[] not null default '{}',   -- 1 = lundi … 7 = dimanche ; vide = tous les jours
  majoration_pct  numeric(5,2) not null check (majoration_pct >= -50 and majoration_pct <= 200),
  actif           boolean not null default true,
  note            text,
  updated_at      timestamptz not null default now()
);
comment on table public.autocar_saisons is
  'Module autocar : périodes annuelles et leur majoration ; la plus forte s''applique au jour du départ (2026-11-30).';

insert into public.autocar_saisons (code, nom, debut, fin, majoration_pct, note) values
  ('printemps', 'Printemps (sorties scolaires, mariages, séminaires)', '04-01', '06-30', 20, 'Source : printemps = pic de demande (culture-rh.com) ; mars-août plus demandé (liligo.fr).'),
  ('ete',       'Été',                                                 '07-01', '08-31', 10, 'Hypothèse à confirmer : demande touristique, écoles fermées.'),
  ('rentree',   'Septembre-octobre (séminaires, mariages)',            '09-01', '10-31', 10, 'Hypothèse à confirmer.'),
  ('decembre',  'Décembre (fêtes, marchés de Noël)',                   '12-01', '12-31', 20, 'Source : décembre = pic de demande (culture-rh.com).');

alter table public.autocar_saisons enable row level security;

-- Les colonnes majoration_haute_saison_pct et mois_haute_saison de
-- autocar_parametres ne sont plus lues : elles restent en base, inutilisées
-- (aucune suppression sans accord explicite).
comment on column public.autocar_parametres.majoration_haute_saison_pct is 'INUTILISÉE depuis le 2026-11-30 : voir autocar_saisons.';
comment on column public.autocar_parametres.mois_haute_saison is 'INUTILISÉE depuis le 2026-11-30 : voir autocar_saisons.';
