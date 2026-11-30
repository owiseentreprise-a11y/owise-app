-- Module AUTOCAR — aéroports, et attente à l'arrivée d'un vol ou d'un train (2026-12-01).
-- Demande de l'exploitant : « il y a aussi un parking et de l'attente aux aéroports et aux gares ».
-- Tarifs lus le 2026-11-30 sur les sources officielles citées. Montants publics repris en HT (fourchette haute).

-- CDG et Orly : parkings pro « hors gabarit » de Groupe ADP, tarif au ticket (sans abonnement).
-- Grille : < 10 min gratuit ; 3 € (20 min) ; 6 € (30) ; 10 € (40) ; 14 € (50) ; 18 € (1 h) ;
-- +10 € par 30 min jusqu'à 3 h ; 75 € de 3 h à 24 h ; puis 75 € par 24 h.
insert into public.autocar_stationnements
  (code, nom, commune, code_postal, mode, prix_ht, paliers, reservation_obligatoire, source_url, verifie_le, note) values
  ('cdg', 'Aéroport Paris-Charles-de-Gaulle (parking pro hors gabarit)', 'Roissy-en-France', '95700', 'paliers', null,
   '[{"heures": 0.1667, "prix_ht": 0}, {"heures": 0.3334, "prix_ht": 3}, {"heures": 0.5, "prix_ht": 6}, {"heures": 0.6667, "prix_ht": 10}, {"heures": 0.8334, "prix_ht": 14}, {"heures": 1, "prix_ht": 18}, {"heures": 1.5, "prix_ht": 28}, {"heures": 2, "prix_ht": 38}, {"heures": 2.5, "prix_ht": 48}, {"heures": 3, "prix_ht": 58}, {"heures": 24, "prix_ht": 75}]', false,
   'https://parkingpro.groupe-adp.com/offres-et-tarifs', '2026-11-30',
   'Parkings pro « hors gabarit » T1, T2 EF, T3 (dépose et reprise). Tarif au ticket, TTC repris en HT. De 3 à 7 jours : 350 € (non modélisé). Abonnement possible : 75 €/mois ou 450 €/an, 2 h incluses par passage.'),
  ('orly', 'Aéroport Paris-Orly (parking pro hors gabarit)', 'Orly', '94390', 'paliers', null,
   '[{"heures": 0.1667, "prix_ht": 0}, {"heures": 0.3334, "prix_ht": 3}, {"heures": 0.5, "prix_ht": 6}, {"heures": 0.6667, "prix_ht": 10}, {"heures": 0.8334, "prix_ht": 14}, {"heures": 1, "prix_ht": 18}, {"heures": 1.5, "prix_ht": 28}, {"heures": 2, "prix_ht": 38}, {"heures": 2.5, "prix_ht": 48}, {"heures": 3, "prix_ht": 58}, {"heures": 24, "prix_ht": 75}]', false,
   'https://parkingpro.groupe-adp.com/offres-et-tarifs', '2026-11-30',
   'Même grille que CDG (page commune ADP). La gare routière d''Orly est réservée aux lignes régulières, pas aux cars de groupe.'),
  ('beauvais_aeroport', 'Aéroport Paris-Beauvais (pôle multimodal)', 'Tillé', '60000', 'forfait_passage', 19.90, '[]', true,
   'https://www.aeroportparisbeauvais.com/fileadmin/user_upload/redaction/Professionnels/BtoB/Regles_d_acces_au_pole_multimodal_2023_v1.0.pdf', '2026-11-30',
   '19,90 € HT par passage, 1 h au maximum (30 min sur le quai). Convention et badge préalables avec la SAGEB (lettre recommandée). Prise en charge hors enceinte : pénalité de 250 € HT. Pour un car de tourisme, pôle multimodal ou parking bus privé (règles de 2018 : 40 € HT 4 h, 50 € HT 24 h) : À CONFIRMER auprès de la SAGEB.'),
  ('lyon_saint_exupery', 'Aéroport Lyon-Saint-Exupéry (gare routière)', 'Colombier-Saugnieu', '69124', 'forfait_passage', 50, '[]', true,
   'https://transports.lyonaeroports.com/sites/default/files/2024-11/regles-acces-gare-routiere-2025.pdf', '2026-11-30',
   'Service occasionnel : 50 € TTC (41,67 € HT) par passage, sur demande d''accès. Pénalité de 80 € : écart de plus de 15 min, stationnement de plus de 40 min, annulation à moins de 48 h. Régulation gratuite 2 h au parking minute de la gare SNCF. Règles 2025 (version 2026 introuvable).'),
  ('bruxelles_zaventem', 'Aéroport de Bruxelles (parking bus P14)', 'Zaventem', '1930', 'paliers', null,
   '[{"heures": 2, "prix_ht": 0}, {"heures": 3, "prix_ht": 70}, {"heures": 4, "prix_ht": 140}, {"heures": 5, "prix_ht": 210}, {"heures": 6, "prix_ht": 280}, {"heures": 8, "prix_ht": 420}, {"heures": 12, "prix_ht": 700}]', false,
   'https://www.brusselsairport.be/en/passenger/mobility/bus/', '2026-11-30',
   '2 h gratuites au P14, puis 70 € de l''heure. Sans réservation. Page non datée. La Belgique n''est pas encore dans les pays des réglages.'),
  ('schiphol', 'Aéroport d''Amsterdam-Schiphol (Koepelstraat)', 'Schiphol', '1118', 'forfait_passage', 33.30, '[]', false,
   'https://www.schiphol.nl/en/work-at-schiphol/coaches-at-schiphol', '2026-11-30',
   'Reprise au passage des arrivées : 19,95 € les 25 premières minutes puis 13,35 € par quart d''heure (forfait retenu : 40 min, 33,30 €). Attente gratuite au P41 jusqu''à 6 h. Les Pays-Bas ne sont pas encore dans les pays des réglages.');

-- Attente comprise à l'arrivée d'un vol ou d'un train : un groupe met du temps à sortir
-- (bagages, contrôle). Aucune attente gratuite n'est d'usage chez les autocaristes
-- (C2V, NTK, Abscisse facturent l'attente dès l'horaire dépassé) : cette attente est donc
-- COMPTÉE dans le prix (heures et parking), pas offerte. Au-delà : tarif du dépassement.
alter table public.autocar_parametres
  add column attente_arrivee_minutes integer not null default 60 check (attente_arrivee_minutes >= 0);
comment on column public.autocar_parametres.attente_arrivee_minutes is
  'Attente prévue et chiffrée au devis après l''heure d''arrivée d''un vol ou d''un train (min). Au-delà : dépassement d''horaire.';
