-- Module AUTOCAR — Beauvais : un autocar de tourisme va au parking « dépose bus », pas au pôle multimodal (2026-12-01).
-- Recherche du 2026-11-30 sur les documents de l'aéroport :
--  * Conditions générales de stationnement SAGEB du 28/09/2017, art. 2.2.1 : « En l'absence de convention,
--    les transporteurs seront automatiquement dirigés vers le parking dépose bus », réservé « aux autocars
--    et autobus non conventionnés […] ou occasionnels ». Le pôle multimodal (19,90 € HT) suppose une
--    convention par saison, demandée 60 jours avant : hors de portée d'un transfert ponctuel.
--  * Règles du parking (seul document lié depuis la page officielle « Gares routières ») : entre P2 et P4,
--    sans réservation, ouvert de 6 h à 23 h ; 40 € HT 4 h, 50 € HT 24 h, 69 € 2 j, 104 € 3 j, 138 € 4 j,
--    173 € 5 j (puis 30 €/j) ; dépose et reprise IMPÉRATIVEMENT dans l'enceinte, sinon 250 € HT de pénalité.
-- Ce tarif date de 2018 et l'aéroport a changé d'exploitant (Bellova, depuis le 01/10/2024) : à faire
-- confirmer par écrit. Au-delà de 5 jours, le moteur répète le dernier palier (173 € les 5 j) : plus cher
-- que 30 €/j, donc du côté haut.
update public.autocar_stationnements set
  nom = 'Aéroport Paris-Beauvais (parking dépose bus, entre P2 et P4)',
  mode = 'paliers',
  prix_ht = null,
  paliers = '[{"heures": 4, "prix_ht": 40}, {"heures": 24, "prix_ht": 50}, {"heures": 48, "prix_ht": 69}, {"heures": 72, "prix_ht": 104}, {"heures": 96, "prix_ht": 138}, {"heures": 120, "prix_ht": 173}]',
  reservation_obligatoire = false,
  source_url = 'https://www.aeroportparisbeauvais.com/fileadmin/user_upload/Regles_parking_bus_transport_prive.pdf',
  verifie_le = '2026-11-30',
  note = 'Parking des autocars non conventionnés ou occasionnels (CG de stationnement 28/09/2017, art. 2.2.1). Sans réservation, 6 h-23 h, fermé le 25/12 : un vol arrivant après 23 h pose problème. Dépose et reprise dans l''enceinte uniquement, sinon 250 € HT. Ticket perdu : 250 € HT. Tarif de 2018, exploitant devenu Bellova le 01/10/2024 : À CONFIRMER par écrit. Nouvelle gare routière prévue en mai 2027 : revoir alors. Pôle multimodal (19,90 € HT/passage) réservé aux transporteurs sous convention saisonnière.'
where code = 'beauvais_aeroport';
