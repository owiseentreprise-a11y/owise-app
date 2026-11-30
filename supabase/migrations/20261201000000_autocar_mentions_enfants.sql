-- Module AUTOCAR — mentions du devis et jours interdits aux groupes d'enfants (2026-12-01).
--
-- 1. Les mentions légales et commerciales imprimées sur chaque devis, alignées sur
--    les conditions publiées des grands groupes (SAVAC, Transdev, Keolis, RATP Dev),
--    lues le 2026-11-30. Modifiables par l'exploitant.
create table public.autocar_mentions (
  code       text primary key,
  texte      text not null,
  ordre      integer not null default 0,
  actif      boolean not null default true,
  note       text,
  updated_at timestamptz not null default now()
);
comment on table public.autocar_mentions is
  'Module autocar : mentions imprimées sur chaque devis (révision carburant, retard de paiement, sous-traitance…).';

insert into public.autocar_mentions (code, texte, ordre, note) values
  ('responsabilite',
   'Le transporteur signataire du présent devis est seul responsable envers le client de la bonne exécution de l''ensemble du transport, y compris lorsqu''il en confie tout ou partie à un autre transporteur inscrit au registre des transporteurs.',
   1, 'Demande expresse de l''exploitant : la responsabilité envers le client ne se partage jamais avec un sous-traitant. Même principe chez SAVAC, Keolis Seine-Maritime, Transdev Martin.'),
  ('carburant',
   'Le prix pourra être révisé, sur justification, en cas de variation significative des charges du transporteur entre la date du devis et celle du service, notamment du prix du carburant.',
   2, 'Clause du contrat type du transport occasionnel, reprise par SAVAC, Transdev et Keolis.'),
  ('retard_paiement',
   'Tout retard de paiement entraîne de plein droit des pénalités égales à trois fois le taux d''intérêt légal et, pour un client professionnel, une indemnité forfaitaire de 40 € pour frais de recouvrement (Code de commerce, art. L441-10 et D441-5).',
   3, 'Montants fixés par la loi, appliqués par Transdev, Keolis et Voyages Dupas Lebeda (RATP Dev).');

-- 2. Jours où le transport en commun d'enfants (moins de 18 ans, véhicule de plus
--    de 9 places) est interdit de 0 h à 24 h, sauf trajet dans le département de
--    départ ou vers un département voisin. Arrêté publié chaque année.
create table public.autocar_jours_interdits_enfants (
  jour       date primary key,
  source_url text not null,
  note       text
);
comment on table public.autocar_jours_interdits_enfants is
  'Module autocar : jours de transport d''enfants interdit (arrêté annuel). Un groupe d''enfants hors départements voisins est refusé ces jours-là.';

insert into public.autocar_jours_interdits_enfants (jour, source_url, note) values
  ('2026-08-01', 'https://www.bison-fute.gouv.fr/',
   'Arrêté du 23 février 2026 : samedi 1er août 2026, 0 h - 24 h. Paris, 92, 93 et 94 comptent pour un seul département ; CDG est rattaché au 95, 93 et 77 ; Orly au 94 et 91. Dates 2027 pas encore publiées au 2026-11-30.');

alter table public.autocar_mentions                enable row level security;
alter table public.autocar_jours_interdits_enfants enable row level security;
