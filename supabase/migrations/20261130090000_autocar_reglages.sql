-- Module AUTOCAR — base commune des réglages (2026-11-30).
-- Voir C:\websitebuilding\AUTOCAR.md. Module détachable : toutes ses tables
-- portent le préfixe autocar_ et ne référencent AUCUNE table d'Owise, pour
-- pouvoir partir dans une autre base le jour où l'activité devient un site à part.
-- Fermées au public : RLS activée, aucune politique ; lues et écrites par la clé
-- de service (serveur) et l'administration.
-- Les montants sont les « réglages de départ, haut de fourchette » validés par
-- l'exploitant le 2026-11-30 (AUTOCAR.md § 4). Les LIMITES LÉGALES (conduite,
-- repos, amplitude) ne sont PAS ici : ce sont des règles de droit, écrites et
-- sourcées dans le code du module (reglementation.ts), pas des prix.

-- ── Catégories de véhicules ────────────────────────────────────────────────
create table public.autocar_categories (
  code              text primary key,
  nom               text not null,
  places_min        integer not null check (places_min >= 1),
  places_max        integer not null,
  essieux           integer not null check (essieux in (2, 3)),
  prise_en_charge   numeric(10,2) not null check (prise_en_charge >= 0),
  prix_km           numeric(10,2) not null check (prix_km >= 0),      -- par km ROULÉ, à vide compris
  prix_heure        numeric(10,2) not null check (prix_heure >= 0),   -- heure de conducteur, dépôt → dépôt
  minimum_journee   numeric(10,2) not null check (minimum_journee >= 0),
  minimum_court     numeric(10,2) not null check (minimum_court >= 0),
  ordre             integer not null default 0,
  actif             boolean not null default true,
  updated_at        timestamptz not null default now(),
  check (places_max >= places_min)
);
comment on table public.autocar_categories is
  'Module autocar : catégories de véhicules et leurs prix HT. Le client donne le nombre de passagers, le moteur choisit la catégorie (2026-11-30).';

insert into public.autocar_categories
  (code, nom, places_min, places_max, essieux, prise_en_charge, prix_km, prix_heure, minimum_journee, minimum_court, ordre) values
  ('minibus',         'Minibus',          9, 19, 2, 180, 1.80, 45,  750, 550, 1),
  ('midibus',         'Midibus',         20, 35, 2, 220, 2.20, 50,  850, 600, 2),
  ('standard',        'Autocar',         36, 55, 2, 280, 2.50, 50,  950, 650, 3),
  ('grand_tourisme',  'Grand tourisme',  56, 63, 3, 300, 2.60, 50, 1100, 800, 4);

-- ── Hébergement et repas du conducteur, selon le lieu ──────────────────────
-- Le moteur prend la PREMIÈRE règle (priorite croissante) dont toutes les
-- conditions renseignées sont vraies ; « defaut » n'a aucune condition.
create table public.autocar_lieux (
  code              text primary key,
  nom               text not null,
  nuit_conducteur   numeric(10,2) not null check (nuit_conducteur >= 0),
  pays              text[] not null default '{}',   -- codes ISO, ex. {FR}
  prefixes_postaux  text[] not null default '{}',   -- ex. {75,92,93,94}
  communes          text[] not null default '{}',   -- noms, comparés sans accents ni casse
  altitude_min      integer,                        -- mètres
  mois              integer[] not null default '{}',-- 1-12 ; vide = toute l'année
  priorite          integer not null,
  actif             boolean not null default true,
  updated_at        timestamptz not null default now()
);
comment on table public.autocar_lieux is
  'Module autocar : prix de la nuit du conducteur selon le lieu et la saison ; première règle vérifiée par priorité (2026-11-30).';

insert into public.autocar_lieux (code, nom, nuit_conducteur, pays, prefixes_postaux, communes, altitude_min, mois, priorite) values
  ('station_ski', 'Station de ski en saison', 180, '{}', '{}', '{}', 1000, '{12,1,2,3,4}', 10),
  ('paris',       'Paris et petite couronne', 150, '{FR}', '{75,92,93,94}', '{}', null, '{}', 20),
  ('lourdes',     'Lourdes',                   75, '{FR}', '{65100}', '{Lourdes}', null, '{}', 30),
  ('grande_ville','Grande ville',             110, '{FR}', '{}', '{Lyon,Marseille,Bordeaux,Lille,Toulouse,Nice,Nantes,Strasbourg,Montpellier,Rennes}', null, '{}', 40),
  ('etranger',    'Étranger (défaut)',        110, '{ES,IT,DE,BE,NL,CH,AT,PT,GB,LU}', '{}', '{}', null, '{}', 50),
  ('defaut',      'Province (défaut)',         90, '{}', '{}', '{}', null, '{}', 1000);

-- ── Pays : péages et redevances des autocars ───────────────────────────────
create table public.autocar_pays (
  code              text primary key,                -- ISO 3166-1 alpha-2
  nom               text not null,
  mode_peage        text not null check (mode_peage in ('coef_voiture', 'par_km', 'aucun')),
  peage_classe3     numeric(10,4) not null default 0, -- coefficient (coef_voiture) ou €/km HT (par_km), 2 essieux
  peage_classe4     numeric(10,4) not null default 0, -- idem, 3 essieux
  taxe_par_jour     numeric(10,2) not null default 0, -- redevance forfaitaire par jour de présence (Suisse)
  tva_pct           numeric(5,2),                     -- TVA sur les km du pays ; null = non vérifiée
  note              text,
  updated_at        timestamptz not null default now()
);
comment on table public.autocar_pays is
  'Module autocar : péages et taxes des autocars par pays. Valeurs sourcées dans AUTOCAR.md § 2-3 (2026-11-30).';

insert into public.autocar_pays (code, nom, mode_peage, peage_classe3, peage_classe4, taxe_par_jour, tva_pct, note) values
  ('FR', 'France',   'coef_voiture', 2.5,    3.4,    0,  10, 'Classe 3 = ×2,2-2,6 et classe 4 = ×2,8-3,4 le tarif voiture (APRR, Vinci, 2026). TVA 10 % sur les km français (CGI 259 A).'),
  ('ES', 'Espagne',  'par_km',       0.1324, 0.1891, 0,  null, 'Autoroutes de l''État SEITT 2025 +2 % (BOE-A-2025-25961), appliqué aux km d''autoroute ; concessions privées non vérifiées. IVA non vérifiée.'),
  ('AT', 'Autriche', 'par_km',       0.2642, 0.3680, 0,  null, 'GO-Maut bus EURO VI 2026, HT (ASFINAG).'),
  ('CH', 'Suisse',   'aucun',        0,      0,      0,  null, 'RPLF par jour de présence : montant journalier NON VÉRIFIÉ (application Via) — à saisir avant tout devis suisse.');

-- ── Réglages généraux (une seule ligne) ────────────────────────────────────
create table public.autocar_parametres (
  id                              integer primary key default 1 check (id = 1),
  repas_conducteur                numeric(10,2) not null default 25,
  deuxieme_conducteur_minimum     numeric(10,2) not null default 500,  -- par trajet simple, HT
  coef_temps_car                  numeric(5,3)  not null default 1.15, -- temps voiture Google × coef = temps autocar
  stationnement_par_jour          numeric(10,2) not null default 0,
  equipement_hiver_par_jour       numeric(10,2) not null default 0,
  majoration_haute_saison_pct     numeric(5,2)  not null default 20,
  mois_haute_saison               integer[]     not null default '{}', -- à choisir par l'exploitant
  majoration_tardive_pct          numeric(5,2)  not null default 15,
  delai_tardif_jours              integer       not null default 28,
  marge_pct                       numeric(5,2)  not null default 0,    -- en plus des prix ci-dessus
  arrondi_euros                   integer       not null default 10,
  acompte_pct                     numeric(5,2)  not null default 30,
  acompte_total_si_moins_de_jours integer       not null default 30,
  age_max_vehicule_ans            integer       not null default 6,
  updated_at                      timestamptz   not null default now()
);
comment on table public.autocar_parametres is
  'Module autocar : réglages généraux (une ligne). Montants HT (2026-11-30).';
insert into public.autocar_parametres (id) values (1);

alter table public.autocar_categories enable row level security;
alter table public.autocar_lieux      enable row level security;
alter table public.autocar_pays       enable row level security;
alter table public.autocar_parametres enable row level security;
