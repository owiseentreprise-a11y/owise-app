-- Une facture adressee a une entreprise qui n'a PAS de compte client Owise.
--
-- Cas : la facture de commission de la plateforme autocar, adressee a un
-- autocariste (il n'est pas client : il paie une commission). Lui creer un
-- compte d'authentification pour pouvoir le facturer aurait mis des
-- transporteurs dans le CRM des clients VTC.
--
-- La facture reste dans la MEME table et la MEME numerotation continue
-- (article 242 nonies A de l'annexe II du CGI) ; seul le bloc « Client » du
-- document est lu ici quand client_id est vide. Forme :
--   { "nom": "...", "adresse": "..., SIREN ...", "email": "..." }
-- Lue par src/lib/facture-document.ts, et nulle part ailleurs.
alter table public.factures add column if not exists destinataire jsonb;
comment on column public.factures.destinataire is
  'Bloc Client d''une facture sans compte client (ex. commission autocariste) : {nom, adresse, email}. Lu par facture-document.ts quand client_id est vide.';
