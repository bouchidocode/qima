# Qima — Guide de partage de données pour les partenaires

> Brouillon. Les passages marqués **[à confirmer]** sont des engagements commerciaux ou juridiques à valider avant envoi à un partenaire.

## Pourquoi ce partage

Qima estime le prix des voitures d'occasion au Maroc. La précision dépend des **prix réels du marché**. Vos données de reprise et de vente nous permettent de proposer une cote fiable, version par version, et d'en mesurer l'erreur.

En contrepartie : **[à confirmer]** accès gratuit à l'API d'estimation Qima (B2B) et un rapport trimestriel des prix de marché pour vos modèles.

## Ce que nous demandons

Un fichier **CSV** (export Excel « CSV ; » ou « CSV , » accepté), une ligne par véhicule, avec ces colonnes. Les en-têtes en français ci-dessous sont reconnus tels quels.

| Colonne | Obligatoire | Exemple | Remarque |
| --- | --- | --- | --- |
| Référence | oui | `R-2026-0412` | Votre identifiant interne de la ligne (pas l'immatriculation). Sert à mettre à jour une ligne déjà envoyée. |
| Marque | oui | `Dacia` | |
| Modèle | oui | `Logan` / `Sandero Stepway` | |
| Finition (ou Motorisation) | conseillé | `1.5 dCi 85 Ambiance` | Aide à reconnaître la version exacte. |
| Année | oui | `2019` | Année de première mise en circulation. |
| Kilométrage | oui | `120 000` | Sans kilométrage, la ligne ne peut pas servir de comparable. |
| Carburant | conseillé | `Diesel`, `Essence`, `Hybride`, `Électrique` | |
| Boîte | conseillé | `Manuelle`, `Automatique` (`BVA`, `EDC`, `DSG`…) | |
| Ville | facultatif | `Casablanca`, `Fès`… | |
| Origine | facultatif | `Maroc`, `Dédouanée`, `WW` | |
| Prix (DH) | oui | `85 000` | Montant en dirhams, entier. |
| Type prix | oui* | `Reprise`, `Vente`, `Annonce` | Voir ci-dessous. *Peut être fixé pour tout le fichier. |
| Date vente | conseillé | `15/10/2026` | Date de la reprise, de la vente ou de l'annonce. |

### Type de prix

| Valeur | Signification |
| --- | --- |
| `Reprise` | Prix que vous avez **payé** pour reprendre le véhicule. |
| `Vente` | Prix auquel vous avez **réellement vendu** le véhicule à un client. |
| `Annonce` | Prix **affiché** (pas forcément le prix final). |

Les prix réels (reprise, vente) ont le plus de valeur. Qima les ramène automatiquement au niveau d'un prix entre particuliers.

### Exemple (données fictives)

```csv
Référence;Marque;Modèle;Finition;Année;Kilométrage;Carburant;Boîte;Ville;Prix (DH);Type prix;Date vente
EX-1;Dacia;Logan;1.5 dCi 85 Ambiance;2019;120 000;Diesel;Manuelle;Casablanca;72 000;Reprise;15/10/2026
EX-2;Renault;Clio;1.5 dCi 115;2021;64 000;Diesel;Manuelle;Rabat;158 000;Vente;02/10/2026
```

## Ce qu'il ne faut PAS envoyer

Aucune donnée personnelle (loi 09-08, CNDP) :

- noms, prénoms, CIN, téléphones, e-mails, adresses du vendeur ou de l'acheteur ;
- **immatriculation, numéro de châssis (VIN)** : ils permettent de retrouver le propriétaire ;
- commentaires libres, liens d'annonces.

Un fichier qui contient une de ces colonnes est **refusé en entier** par notre outil d'import, avant tout enregistrement. Supprimez simplement ces colonnes avant l'export.

## Envoi et retour

- Fréquence : **[à confirmer]** mensuelle (toutes les reprises et ventes du mois).
- Transmission : **[à confirmer]** canal sécurisé (pas de pièce jointe e-mail non chiffrée).
- À chaque envoi, nous vous renvoyons un **rapport d'import** : lignes refusées (avec la raison, ex. « Type prix "Leasing" inconnu ») et lignes non reconnues (version introuvable), pour corriger les envois suivants.
- Renvoyer une ligne avec la même Référence la met à jour ; elle n'est pas comptée deux fois.

## Utilisation des données

- **[à confirmer]** Les données servent uniquement à calculer et vérifier les estimations Qima. Elles ne sont jamais publiées ligne par ligne ni revendues.
- **[à confirmer]** Seuls des indicateurs agrégés (par modèle et année, avec un minimum de véhicules) peuvent apparaître publiquement.
- **[à confirmer]** Durée de conservation, suppression sur demande, et convention de partage signée.

## Contact

**[à compléter]**
