-- Durees de conservation promises par les conditions (clients art. 12,
-- autocaristes art. 11). Une demande aboutie, un autocariste parti : leurs
-- lignes restent (commissions, factures y renvoient) mais les donnees
-- personnelles sont effacees ; cette date le prouve et evite de recommencer.
alter table public.autocar_demandes add column if not exists donnees_effacees_le timestamptz;
alter table public.autocar_transporteurs add column if not exists donnees_effacees_le timestamptz;
