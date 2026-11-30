-- Module AUTOCAR — lieux où un autocar paie pour stationner (2026-11-30).
-- Demande de l'exploitant : « rajoute au moins les lieux connus où il y a un
-- stationnement payant : Parc Astérix, Disneyland, Paris, Mont-Saint-Michel ».
--
-- Règle : un prix n'entre ici que s'il a été LU sur une source, avec son adresse
-- et sa date. Sinon le lieu est « au_reel » : refacturé sur justificatif, jamais
-- deviné. Le montant public est repris tel quel en HT (fourchette haute, voulue
-- par l'exploitant) : modifiable dans les réglages.
create table public.autocar_stationnements (
  code                    text primary key,
  nom                     text not null,
  commune                 text not null,
  code_postal             text,
  mode                    text not null check (mode in ('forfait_passage', 'forfait_24h', 'par_heure', 'paliers', 'gratuit', 'au_reel')),
  prix_ht                 numeric(10,2) check (prix_ht >= 0),
  paliers                 jsonb not null default '[]'::jsonb,   -- [{ "heures": 2, "prix_ht": 109.5 }, …], durées croissantes
  prix_haute_ht           numeric(10,2) check (prix_haute_ht >= 0),
  mois_haute              integer[] not null default '{}',
  plafond_jour_ht         numeric(10,2) check (plafond_jour_ht >= 0),
  reservation_obligatoire boolean not null default false,
  source_url              text,
  verifie_le              date,
  actif                   boolean not null default true,
  note                    text,
  updated_at              timestamptz not null default now()
);
comment on table public.autocar_stationnements is
  'Module autocar : stationnement payant des autocars par lieu, refacturé au client. Un prix sans source datée reste au réel.';

insert into public.autocar_stationnements
  (code, nom, commune, code_postal, mode, prix_ht, paliers, reservation_obligatoire, source_url, verifie_le, note) values
  ('mont_saint_michel', 'Mont-Saint-Michel (parking autocars)', 'Beauvoir', '50170', 'paliers', null,
   '[{"heures": 1, "prix_ht": 112.5}, {"heures": 24, "prix_ht": 225}]', true,
   'https://fntv.fr/uploads/media/68ee54a5d0b1e_communique-dispositif-jours-rouges-2026-au-mont-saint-michel.pdf', '2026-11-30',
   'Tarif autocar classique des « jours rouges » 2026 (0-1 h 112,50 € ; 1-24 h 225 €), appliqué toute l''année : c''est le plus haut publié. Hors jours rouges, le tarif officiel n''a pas été trouvé (environ 150 € les 24 h, déduit, NON confirmé). Double étage : 168,75 € / 337,50 €. Créneau obligatoire les jours rouges (avant 9 h 30 ou après 15 h).'),
  ('versailles_place_armes', 'Château de Versailles (place d''Armes)', 'Versailles', '78000', 'forfait_passage', 60, '[]', false,
   'https://en.versailles-tourisme.com/where-to-park-in-versailles', '2026-11-30',
   'Plus de 25 places, sans abonnement : 60 €. Moins de 25 places : 15 € ; double étage : 70 €. Page non datée, unité non précisée (lue comme un forfait par stationnement). Dépose : 10 min maximum. Réservation recommandée.'),
  ('bruges_bargeweg', 'Bruges (parking autocars Bargeweg)', 'Bruges', '8000', 'paliers', null,
   '[{"heures": 1, "prix_ht": 29}, {"heures": 5, "prix_ht": 44}, {"heures": 12, "prix_ht": 55}, {"heures": 24, "prix_ht": 55}]', false,
   'https://www.interparking.be/en/parkings/bruges/busparking', '2026-11-30',
   'Tarif normal de l''exploitant (Interparking), non daté, TVA non précisée. La Belgique n''est pas encore dans les pays des réglages : un voyage en Belgique est refusé tant qu''elle n''y est pas.');

insert into public.autocar_stationnements
  (code, nom, commune, code_postal, mode, reservation_obligatoire, source_url, verifie_le, note) values
  ('parc_asterix', 'Parc Astérix (P BUS)', 'Plailly', '60128', 'gratuit', false,
   'https://www.parcasterix.fr/en/associations', '2026-11-30',
   'Parking autocars gratuit. Conducteur : entrée et repas offerts sur présentation de la feuille de route, à partir de 20 passagers.'),
  ('giverny', 'Giverny (parking de la Prairie)', 'Giverny', '27620', 'gratuit', false,
   'https://claudemonetgiverny.fr/wp-content/uploads/2026/01/Monet-Tarifs-conditions-groupes-2026.pdf', '2026-11-30',
   'Stationnement des cars gratuit, ouvert du 1er avril au 1er novembre 2026. Dépose interdite sur la route : sur le parking, à 5 min à pied. Visite réservée obligatoirement dès 20 personnes.'),
  ('honfleur', 'Honfleur (parking autocars, bassin Carnot)', 'Honfleur', '14600', 'gratuit', false,
   'https://www.ot-honfleur.fr/en/?p=551', '2026-11-30',
   'Gratuit ; dépose quai Tostain. Traversée du centre soumise à autorisation de la mairie (week-ends et fériés d''avril à juin et en septembre-octobre, tous les jours en juillet-août).'),
  ('paris_centre', 'Paris, zone centrale (1er-11e, Étoile)', 'Paris', null, 'au_reel', true,
   'https://www.passautocar.paris.fr/fr/identification/?p=documents&c=documents', '2026-11-30',
   'PASS Autocar obligatoire, acheté à l''avance. Nouvelle grille au 1er mai 2026, NON lue (le document refuse la lecture automatique). Grille précédente (mai 2024) : 2 h 109,50 € ; 3 h 165 € ; 4 h 213,50 € ; 6 h 267,50 € ; nuit 158 €. À passer en « paliers » une fois la grille 2026 relevée.'),
  ('paris_peripherie', 'Paris, zone périphérique (12e-20e)', 'Paris', null, 'au_reel', true,
   'https://www.passautocar.paris.fr/fr/identification/?p=documents&c=documents', '2026-11-30',
   'PASS Autocar obligatoire. Grille 2026 NON lue. Grille précédente (mai 2024) : 4 h 109,50 € ; 6 h 134 € ; 12 h 158 € ; 24 h 267,50 €.'),
  ('disneyland_paris', 'Disneyland Paris (parking autocars)', 'Chessy', '77700', 'au_reel', false, null, null,
   'Aucun tarif officiel lisible (page refusée) ; sources non officielles contradictoires (25 à 40 €).'),
  ('chantilly_chateau', 'Château de Chantilly', 'Chantilly', '60500', 'au_reel', false, null, null,
   'Aucun tarif autocar trouvé.'),
  ('etretat', 'Étretat (parking du Grand Val)', 'Étretat', '76790', 'au_reel', false, null, null,
   'Seules des sources non officielles : 30 min gratuites, puis 100 € la demi-journée, 200 € la journée. À confirmer auprès de la mairie.');

alter table public.autocar_stationnements enable row level security;
