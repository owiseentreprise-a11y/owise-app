-- Module AUTOCAR — conditions commerciales (2026-11-30).
-- Demande de l'exploitant : « mets ce qui se fait chez les plus gros acteurs,
-- mais je dois pouvoir tout modifier ». Valeurs de départ tirées de l'étude des
-- CGV publiées (Transdev, Keolis, Faure, Bardy, Busmoov, louerunbus, Catteau,
-- C2V) et du CONTRAT TYPE du transport occasionnel (annexe à D3112-3), qui
-- s'applique par défaut à tout ce que les CGV n'écrivent pas (art. 1).
-- Sources détaillées : AUTOCAR.md § 6 ter.

-- ── Échéancier et validité ─────────────────────────────────────────────────
alter table public.autocar_parametres
  add column solde_jours_avant_depart   integer not null default 7,   -- solde dû au plus tard J-7
  add column validite_devis_jours       integer not null default 30,  -- devis valable 30 jours, sous réserve de disponibilité
  add column depassement_heure_jour     numeric(10,2) not null default 55,  -- HT par heure, 6 h - 21 h (60 € TTC)
  add column depassement_heure_nuit     numeric(10,2) not null default 82,  -- HT par heure, 21 h - 6 h (90 € TTC)
  add column depassement_pas_minutes    integer not null default 30,  -- facturation par tranche entamée
  add column nettoyage_exceptionnel_heure numeric(10,2) not null default 55; -- HT par heure (60 € TTC, Catteau)
comment on column public.autocar_parametres.depassement_heure_jour is 'Heure de dépassement HT, de 6 h à 21 h. Le km de dépassement = prix_km de la catégorie.';

-- Cohérence : si le solde est dû à J-7, une réservation à moins de 7 jours se paie en entier.
update public.autocar_parametres set acompte_total_si_moins_de_jours = 7 where id = 1;

-- ── Barème d'annulation par le client ──────────────────────────────────────
-- Un palier s'applique quand le nombre de jours avant le départ est compris
-- entre jours_min et jours_max (inclus). Le pourcentage porte sur le prix TTC.
create table public.autocar_annulation (
  id          serial primary key,
  jours_min   integer not null check (jours_min >= 0),
  jours_max   integer,                                  -- null = au-delà, sans limite
  pourcentage numeric(5,2) not null check (pourcentage >= 0 and pourcentage <= 100),
  check (jours_max is null or jours_max >= jours_min)
);
comment on table public.autocar_annulation is
  'Module autocar : barème d''annulation par le client, en % du prix TTC, selon les jours avant le départ. Départ : barème du contrat type (art. 11), repris par Transdev, Keolis, Catteau (2026-11-30).';

insert into public.autocar_annulation (jours_min, jours_max, pourcentage) values
  (31, null, 0),
  (21, 30, 30),
  (8, 20, 50),
  (3, 7, 75),
  (1, 2, 90),
  (0, 0, 100);

-- ── Options et suppléments ─────────────────────────────────────────────────
create table public.autocar_options (
  code        text primary key,
  nom         text not null,
  prix_ht     numeric(10,2),        -- null = sur devis ou au réel
  unite       text not null check (unite in ('voyage', 'vehicule', 'jour_vehicule', 'au_reel', 'sur_devis')),
  actif       boolean not null default true,
  ordre       integer not null default 0,
  note        text,
  updated_at  timestamptz not null default now()
);
comment on table public.autocar_options is
  'Module autocar : options proposées au devis et frais facturés au réel (2026-11-30).';

insert into public.autocar_options (code, nom, prix_ht, unite, ordre, note) values
  ('parking',        'Stationnement payant',                    null, 'au_reel',      1, 'Facturé au réel sur justificatif (Bardy, C2V, Busmoov ; contrat type art. 9).'),
  ('ferry_tunnel',   'Ferries, tunnels, ponts à péage',         null, 'au_reel',      2, 'Au réel (contrat type art. 9).'),
  ('vignettes',      'Vignettes et taxes étrangères',           null, 'au_reel',      3, 'Au réel (C2V, Busmoov).'),
  ('wifi',           'Wi-Fi à bord',                              14, 'jour_vehicule', 4, '10-20 € HT/jour (1001bus.fr, article commercial) — confiance faible.'),
  ('pmr',            'Autocar accessible (élévateur PMR)',        91, 'jour_vehicule', 5, '+100 € TTC/jour par rapport à un car standard (louerunbus.com, 2026) — confiance faible.'),
  ('remorque',       'Remorque à bagages',                      null, 'sur_devis',    6, 'Aucun prix publié trouvé.'),
  ('accompagnateur', 'Accompagnateur / guide',                  null, 'sur_devis',    7, 'Aucun prix publié trouvé.'),
  ('siege_enfant',   'Siège enfant / rehausseur',               null, 'sur_devis',    8, 'Aucun prix publié trouvé.');

alter table public.autocar_annulation enable row level security;
alter table public.autocar_options    enable row level security;
