-- Module AUTOCAR — rendre exécutables les promesses des conditions du 2026-12-03.
--
-- POURQUOI. La relecture juridique du 2026-12-04 (reports/Etat juridique autocar au
-- 2026-12-04.md) a mesuré que la réécriture des conditions avait écrit sept
-- engagements précis que le logiciel ne savait pas accomplir. Quatre d'entre eux
-- exigent la base. Une protection écrite qu'on ne peut pas tenir est pire que pas de
-- protection : sans la clause il n'y a qu'une lacune, avec la clause il y a une
-- promesse non tenue (L.121-2 C. conso) et une clause dont le professionnel se
-- réserve en fait l'inexécution (L.442-1 I 2° C. com.).
--
-- Que des AJOUTS, tous protégés par « if not exists ». Un seul élargissement de
-- contrainte : l'état « annulee » d'une commission, que l'article 9 promet déjà.
-- Aucune colonne existante n'est supprimée ni rétrécie. Accès fermé (RLS sans
-- politique), comme le reste du module.

/* ───── 1. Le taux de commission, figé au dépôt de l'offre ─────
   Conditions autocaristes, art. 8 : « Le taux applicable à une offre est celui de la
   grille au moment où l'offre est déposée ou confirmée ; il est affiché à
   l'autocariste avant qu'il ne réponde et ne change plus ensuite. »
   Jusqu'ici le taux n'existait que sur la commission, calculé À L'ACCEPTATION du
   client : une modification de la grille entre les deux faisait diverger le taux
   facturé du taux affiché. */
alter table public.autocar_offres add column if not exists taux numeric(5,2) check (taux > 0 and taux <= 50);
comment on column public.autocar_offres.taux is 'Taux de commission affiché à l''autocariste et figé au dépôt de l''offre (art. 8). Null pour les offres antérieures au 2026-12-04 : la commission retombe alors sur la grille du jour.';

/* ───── 2. Une facture de commission peut être annulée ─────
   Conditions autocaristes, art. 9 : la preuve qu'un voyage n'a pas eu lieu « peut être
   apportée jusqu'à l'échéance de la facture et entraîne alors son annulation ».
   L'état « annulee » n'était pas permis : la promesse était inexécutable, et
   relances-plateforme.ts testait déjà cet état — une branche morte. */
alter table public.autocar_commissions drop constraint if exists autocar_commissions_etat_check;
alter table public.autocar_commissions add constraint autocar_commissions_etat_check check (
  etat in ('attente_voyage','a_confirmer','due','facturee','payee','echec_paiement','sans_objet','litige','annulee')
);
alter table public.autocar_commissions add column if not exists annulee_le timestamptz;
alter table public.autocar_commissions add column if not exists annulee_motif text;
comment on column public.autocar_commissions.annulee_motif is 'Pourquoi la facture de commission a été annulée. Jamais de suppression dure : la facture reste, son état change (art. 9).';

/* ───── 3. Les données fiscales de plateforme, recueillies à l'inscription ─────
   Conditions autocaristes, art. 11 : l'autocariste fournit « à l'inscription…
   l'adresse de son siège, son numéro de TVA intracommunautaire ».
   L'adresse du siège existait déjà (facture, art. L441-9 C. com.) ; le numéro de TVA
   n'existait nulle part. Sans lui, la déclaration DAC7 (1649 ter A et s. CGI) ne peut
   pas être établie le jour où elle est due. */
alter table public.autocar_transporteurs add column if not exists tva_intracom text;
comment on column public.autocar_transporteurs.tva_intracom is 'Numéro de TVA intracommunautaire, recueilli à l''inscription pour la déclaration de plateforme (DAC7, 1649 ter A et s. CGI). Facultatif : un autocariste en franchise peut ne pas en avoir.';

/* ───── 4. Le préavis de 15 jours avant qu'une version des conditions s'applique ─────
   Conditions autocaristes, art. 15 : « Owise informe l'autocariste de toute
   modification des présentes conditions par e-mail, support durable, au moins 15 jours
   avant son entrée en vigueur. Cela vaut aussi pour toute hausse de la grille des taux
   de commission (article 8). » Exigé par le règlement (UE) 2019/1150, art. 3 § 2.

   Jusqu'ici changer `cgu_transporteur_version` prenait effet À LA SECONDE, et
   coupait aussitôt la réception des demandes jusqu'à acceptation : l'inverse exact de
   la promesse. Désormais une version future est ANNONCÉE, avec sa date d'entrée en
   vigueur ; la version en vigueur reste l'ancienne jusqu'à cette date. */
alter table public.autocar_plateforme add column if not exists cgu_transporteur_version_suivante text;
alter table public.autocar_plateforme add column if not exists cgu_transporteur_version_en_vigueur_le date;
alter table public.autocar_plateforme add column if not exists cgu_transporteur_version_annoncee_le date;

-- Une version annoncée sans date d'entrée en vigueur n'a aucun sens, et une date
-- sans version non plus : les trois colonnes vont ensemble ou pas du tout.
alter table public.autocar_plateforme drop constraint if exists autocar_plateforme_version_suivante;
alter table public.autocar_plateforme add constraint autocar_plateforme_version_suivante check (
  (cgu_transporteur_version_suivante is null
    and cgu_transporteur_version_en_vigueur_le is null
    and cgu_transporteur_version_annoncee_le is null)
  or (cgu_transporteur_version_suivante is not null
    and cgu_transporteur_version_en_vigueur_le is not null
    and cgu_transporteur_version_annoncee_le is not null
    -- Le préavis de 15 jours, verrouillé en base et non pas seulement dans le code.
    and cgu_transporteur_version_en_vigueur_le >= cgu_transporteur_version_annoncee_le + 15)
);
comment on column public.autocar_plateforme.cgu_transporteur_version_en_vigueur_le is 'Date à laquelle la version annoncée remplace la version en vigueur. La contrainte impose au moins 15 jours après l''annonce (art. 15 ; règlement (UE) 2019/1150 art. 3 § 2).';

/* ───── 5. L'assiette corrigible, et sa trace ─────
   Conditions autocaristes, art. 8 : « Si le voyage n'est exécuté qu'en partie et que
   l'autocariste rembourse une partie du prix, la commission est calculée sur le prix
   qu'il conserve, sur présentation de la facture rectificative. »
   Jusqu'ici l'assiette était figée à l'acceptation du client et aucune action ne la
   changeait : la clause favorable à l'autocariste était inexécutable. */
alter table public.autocar_commissions add column if not exists assiette_motif text;
comment on column public.autocar_commissions.assiette_motif is 'Sur quoi l''exploitant s''appuie pour avoir corrigé l''assiette (facture rectificative de l''autocariste…). La trace de la preuve apportée, art. 8.';

/* ───── 6. ATTENTION — la seule ligne qui touche une table PARTAGÉE ─────
   « annulee » doit devenir un statut possible d'une facture Owise, sinon l'annulation
   promise à l'article 9 échoue au moment de l'écriture.

   La table `factures` et le type `statut_facture` servent AUSSI à la facturation VTC,
   qui est EN SERVICE. Cet ajout est purement additif : aucune ligne existante ne
   change, aucun comportement VTC n'est modifié, et les trois écrans qui affichent un
   statut savent désormais nommer « Annulée » (même commit).

   `add value` ne peut pas s'exécuter dans la même transaction que son premier usage :
   si l'outil de migration refuse, passer cette seule instruction à part. */
alter type public.statut_facture add value if not exists 'annulee';
