# Cahier de recettes

Une recette est un parcours **manuel** : une personne suit les étapes dans l'application démarrée, et compare ce qu'elle voit à l'attendu. Elle complète les tests automatisés ; elle ne les remplace pas. Elle prouve ce qu'aucun test unitaire ne montre : que l'écran, l'API, la file et la base, assemblés, rendent bien le service décrit par la user story.

Chaque recette se dérive des critères d'acceptation d'une user story, et la cite. Le cahier grandit avec chaque lot (journal, 11/11/2026). Les recettes des lots 1 et 2, écrits avant cette règle, sont à rattraper : elles prendront les numéros suivants.

## Conventions

- **`REC-xx`** est un identifiant stable, comme `US-xx` : il ne se renumérote pas et ne se réattribue pas.
- **Dernier passage** porte la date, le résultat (`OK` ou `KO`) et, en cas d'échec, ce qui a été vu. Une recette jamais passée le dit.
- Une recette qui exige un plafond abaissé l'indique dans son préalable : on ne fabrique pas une archive de 3 Go pour vérifier un refus.

## Préparer l'environnement

```bash
docker compose up -d
npm run db:deploy
npm run db:seed
npm run dev
```

L'application répond sur `http://localhost:4200`. Les comptes sont ceux du seed, mot de passe `ProboDemo2026!` :

| Compte              | Rôle                | Établissement                     |
| ------------------- | ------------------- | --------------------------------- |
| `charge@probo.test` | chargé d'admissions | École Supérieure de Démonstration |
| `admin@probo.test`  | administrateur      | École Supérieure de Démonstration |
| `admin@voisin.test` | administrateur      | Institut Voisin                   |

Il faut au moins une **campagne active** dans l'École Supérieure de Démonstration, et une campagne **en brouillon**.

## Lot 3 — Import d'une archive

### REC-01 · Déposer une archive par glisser-déposer

_US-07 — le dépôt accepte le glisser-déposer ; l'écran affiche l'avancement._

**Préalable.** Connecté avec `charge@probo.test`. Une archive valide de quelques PDF :

```bash
mkdir -p lot/dupont_lea && cp cv.pdf lettre.pdf lot/dupont_lea/ && (cd lot && zip -r ../candidatures.zip .)
```

**Étapes.**

1. Ouvrir la campagne active, puis **Importer un lot**.
2. Faire glisser `candidatures.zip` sur la zone de dépôt.

**Attendu.**

- Une barre indique l'envoi en pourcentage.
- À la fin de l'envoi, l'écran du lot s'ouvre seul, à une adresse `/imports/…`.
- Les compteurs d'entrées examinées, retenues et refusées avancent, puis l'écran annonce la fin de la décompression.

**Dernier passage.** 14/12/2026 — OK (navigateur intégré ; les fichiers sont remis à la page par un script, la fenêtre de sélection de macOS n'étant pas pilotable).

### REC-02 · Déposer une archive par sélection de fichier

_US-07 — le dépôt accepte la sélection de fichier._

**Préalable.** Comme REC-01.

**Étapes.**

1. Ouvrir la campagne active, puis **Importer un lot**.
2. Cliquer sur **Choisir un fichier** et sélectionner `candidatures.zip`.

**Attendu.** Le même déroulé que REC-01.

**Dernier passage.** 14/12/2026 — OK, par le champ « Choisir un fichier » (navigateur intégré ; les fichiers sont remis à la page par un script, la fenêtre de sélection de macOS n'étant pas pilotable).

### REC-03 · Refuser dans le navigateur un fichier qui n'est pas un .zip

_US-07 — un fichier hors types autorisés est rejeté et listé à l'écran, jamais ignoré en silence._

**Préalable.** Connecté avec `charge@probo.test`. Un fichier `cv.pdf`.

**Étapes.**

1. Ouvrir l'écran **Importer un lot** d'une campagne active.
2. Déposer `cv.pdf`.

**Attendu.**

- Le message « Seule une archive .zip est acceptée. » s'affiche.
- Rien n'est envoyé : aucune barre d'envoi, aucune requête `POST …/imports` dans l'onglet Réseau.

**Dernier passage.** 14/12/2026 — OK : message affiché, aucune requête d'envoi dans l'onglet Réseau.

### REC-04 · Refuser une archive au-dessus de la taille maximale

_US-07 — un fichier dépassant la taille maximale est rejeté et le refus affiché._

**Préalable.** Abaisser le plafond dans `.env` : `INGESTION_MAX_ARCHIVE_SIZE_MB=1`, puis relancer `npm run dev`. Une archive de plus d'1 Mo :

```bash
head -c 2000000 /dev/urandom > bruit.bin && zip lourd.zip bruit.bin
```

**Étapes.**

1. Ouvrir l'écran **Importer un lot** d'une campagne active.
2. Déposer `lourd.zip`.

**Attendu.**

- Le message annonce que l'archive dépasse **1 Mo**, la taille lue sur le serveur, et invite à découper le lot.
- Rien n'est envoyé.

**Après.** Remettre `INGESTION_MAX_ARCHIVE_SIZE_MB=3072`.

**Dernier passage.** 14/12/2026 — OK : plafond lu sur le serveur, « 1 Mo » affiché, aucune requête d'envoi. Plafond passé en variable d'environnement au lancement, plutôt qu'en modifiant `.env`.

### REC-05 · Refuser un fichier renommé en .zip

_US-07 — le serveur ne se fie pas au nom du fichier._

**Préalable.** Un faux `.zip` :

```bash
cp cv.pdf faux.zip
```

**Étapes.**

1. Ouvrir l'écran **Importer un lot** d'une campagne active.
2. Déposer `faux.zip`.

**Attendu.**

- L'envoi part : le navigateur ne voit qu'un nom en `.zip`.
- Le serveur le refuse, et l'écran affiche « Ce fichier n'est pas une archive ZIP lisible. »
- Aucun lot n'apparaît dans la liste des imports de la campagne.

**Dernier passage.** 14/12/2026 — OK : le serveur répond 400, 14 lots avant et après.

### REC-06 · N'accepter un import que dans une campagne active

_US-07 — le dépôt se fait dans une campagne active._

**Préalable.** Connecté avec `charge@probo.test`. Une campagne en brouillon.

**Étapes.**

1. Ouvrir la campagne en brouillon.
2. Ouvrir à la main l'adresse `/campaigns/<id-de-la-campagne>/import`.

**Attendu.**

- La page de la campagne ne propose pas **Importer un lot**.
- À l'adresse directe, l'écran indique « Seule une campagne active accepte un import. » La zone de dépôt est grisée, et y déposer une archive n'envoie rien.

**Dernier passage.** 14/12/2026 — OK : zone grisée, bouton désactivé, aucune requête vers la campagne en brouillon.

### Les archives des recettes suivantes

Les recettes REC-07 à REC-11 déposent des archives qu'un outil ordinaire refuse de fabriquer — un nom en `../`, un lien symbolique, une bombe. Un script les écrit octet par octet :

```bash
npm run recette:archives
```

Il les place dans `recette-archives/`, ignoré par git, et affiche pour chacune le résultat attendu. Chacune a été vérifiée contre l'API le 14/12/2026 : elle produit le refus qu'elle prétend tester, et pas un autre. Une première bombe faite d'un seul fichier de 100 Mo était écartée par le plafond **par fichier**, et le lot continuait : la recette aurait passé, que la vérification du rapport fonctionne ou non.

### REC-07 · Suivre la décompression, puis retrouver le lot

_US-07 — l'écran affiche l'avancement ; la décompression continue sur le serveur._

**Préalable.** Connecté avec `charge@probo.test`. L'archive `candidatures.zip`.

**Étapes.**

1. Déposer `candidatures.zip` dans une campagne active.
2. Sur l'écran du lot, attendre la fin de la décompression.
3. Recharger la page.

**Attendu.**

- Pendant la décompression : « Import en cours », et les compteurs avancent.
- À la fin : « Décompression terminée », **4** documents retenus, **0** entrée refusée.
- Après rechargement, le même écran, à la même adresse.

**Dernier passage.** 14/12/2026 — OK. Les compteurs ont été vus avancer (0, 1, 3) sur `trop-de-fichiers.zip` : 4 fichiers se décompressent trop vite pour être suivis.

### REC-08 · Lister chaque entrée refusée, sans interrompre le lot

_US-07 — les fichiers trop gros ou hors types autorisés sont rejetés et listés à l'écran ; une entrée qui sort du répertoire de destination est rejetée ; un lien symbolique est rejeté ; un rejet n'interrompt pas l'import ; chaque entrée refusée est consultable avec son chemin, sa taille et son motif._

**Préalable.** Connecté avec `charge@probo.test`. L'archive `refus.zip`.

**Étapes.**

1. Déposer `refus.zip` dans une campagne active.
2. Attendre la fin de la décompression.

**Attendu.**

- « Décompression terminée » : **1** document retenu, **5** entrées refusées.
- Le tableau des entrées refusées porte cinq lignes, chacune avec son chemin, sa taille et son motif. Le lien symbolique affiche « — » pour taille : il n'a pas de contenu, et n'est jamais lu.

| Entrée                         | Motif affiché                                               |
| ------------------------------ | ----------------------------------------------------------- |
| `dupont_lea/portfolio.pdf`     | Dépasse la taille maximale par fichier (20 Mo)              |
| `../../etc/cron.d/tache.pdf`   | Chemin sortant du répertoire de destination                 |
| `dupont_lea/diplome.pdf`       | Lien symbolique ou entrée spéciale, pas un fichier régulier |
| `dupont_lea/photo.jpg`         | Format non accepté — PDF uniquement                         |
| `__MACOSX/dupont_lea/._cv.pdf` | Entrée système, sans contenu exploitable                    |

- Les deux lignes du chemin sortant et du lien symbolique, **et elles seules**, sont surlignées, et l'écran indique qu'elles ont été inscrites au journal d'audit.

**Dernier passage.** 14/12/2026 — OK : 1 retenu, 5 refusés, seules les lignes du chemin sortant et du lien symbolique surlignées.

### REC-09 · Arrêter une zip bomb en cours d'extraction

_US-07 — une archive dont le rapport de décompression dépasse le plafond est interrompue en cours d'extraction, sans attendre la fin ; un plafond d'archive dépassé interrompt tout._

**Préalable.** Connecté avec `charge@probo.test`. L'archive `bombe.zip` : dix fichiers de 15 Mo de zéros, 150 Mo une fois décompressés, pour environ 150 Ko d'archive.

**Étapes.**

1. Déposer `bombe.zip` dans une campagne active.

**Attendu.**

- « Archive refusée — aucun fichier n'a été importé ».
- Le rapport constaté dépasse à peine **× 100**, pour un plafond de × 100 : l'extraction s'est arrêtée dès le franchissement.
- L'extrait avant interruption est de l'ordre de **15 Mo**, loin des 150 Mo de l'archive entière : la preuve qu'elle n'a pas attendu la fin.
- Aucun document retenu. L'écran indique que l'incident a été inscrit au journal d'audit, et dit quoi faire.

**Dernier passage.** 14/12/2026 — OK : rapport × 100,1, 14,7 Mo extraits avant l'arrêt pour une archive de 150,8 ko.

### REC-10 · Arrêter une archive de plus de 4 000 fichiers

_US-07 — un plafond d'archive dépassé interrompt tout._

**Préalable.** Connecté avec `charge@probo.test`. L'archive `trop-de-fichiers.zip`, de 4 001 fichiers.

**Étapes.**

1. Déposer `trop-de-fichiers.zip` dans une campagne active.

**Attendu.**

- « Archive refusée — aucun fichier n'a été importé ».
- Le message parle de plus de **4 000** fichiers, le nombre maximal par archive.
- Aucun document retenu : les 4 000 premiers fichiers, déjà extraits, ont été supprimés.

**Dernier passage.** 14/12/2026 — OK : plafond de 4 000 fichiers, 112,2 ko extraits puis supprimés.

### REC-11 · Arrêter une archive trop volumineuse une fois décompressée

_US-07 — un plafond d'archive dépassé interrompt tout._

**Préalable.** Abaisser le plafond dans `.env` : `INGESTION_MAX_EXTRACTED_SIZE_MB=10`, puis relancer `npm run dev`. L'archive `trop-volumineux.zip` : trois fichiers de 5 Mo, incompressibles.

**Étapes.**

1. Déposer `trop-volumineux.zip` dans une campagne active.

**Attendu.**

- « Archive refusée — aucun fichier n'a été importé ».
- Le message cite **10 Mo**, la taille totale qu'une archive peut occuper une fois décompressée.
- Le rapport constaté est inférieur à 1 : c'est bien la taille, et non le rapport, qui a arrêté le lot.

**Après.** Remettre `INGESTION_MAX_EXTRACTED_SIZE_MB=4096`.

**Dernier passage.** 14/12/2026 — OK : 10 Mo extraits puis supprimés, rapport × 0,7. Plafond passé en variable d'environnement au lancement.

### REC-12 · Retrouver les lots d'une campagne

_US-07 — chaque entrée refusée est consultable ; elle doit pouvoir se retrouver sans garder l'adresse du lot._

**Préalable.** REC-07 à REC-10 passées dans la même campagne.

**Étapes.**

1. Ouvrir la campagne.
2. Cliquer sur une ligne de la liste « Lots importés ».

**Attendu.**

- La liste montre chaque lot, **le plus récent en haut**, avec l'archive, la personne qui l'a importé, son état et ses compteurs de retenus et de refusés.
- Les lots arrêtés par un plafond sont marqués « Archive refusée ».
- Un clic ouvre l'écran du lot.

**Dernier passage.** 14/12/2026 — OK : 18 lots, du plus récent au plus ancien ; un clic ouvre le lot.

### REC-13 · Garder attribué le lot d'un compte désactivé

_US-02 — les lots importés par un compte désactivé restent visibles et attribués._

**Préalable.** Au moins un lot importé par `charge@probo.test` (Dominique Rey).

**Étapes.**

1. Se connecter avec `admin@probo.test`, et désactiver le compte de Dominique Rey.
2. Ouvrir la campagne où il a importé.

**Attendu.**

- Ses lots sont toujours listés, attribués à « Dominique Rey · compte désactivé ».

**Après.** Réactiver le compte.

**Dernier passage.** 14/12/2026 — OK : « Dominique Rey · compte désactivé » ; compte réactivé ensuite.

### REC-14 · Ne jamais montrer le lot d'un autre établissement

_US-03 — un utilisateur ne voit jamais les données d'un autre établissement._

**Préalable.** L'adresse d'un lot de l'École Supérieure de Démonstration (`/imports/<id>`), et celle de sa campagne.

**Étapes.**

1. Se connecter avec `admin@voisin.test`, de l'Institut Voisin.
2. Ouvrir l'adresse du lot, puis celle de la campagne.

**Attendu.**

- Aucune information du lot ni de la campagne ne s'affiche : ni nom d'archive, ni compteur, ni nom de personne.
- Dans l'onglet Réseau, `GET /api/imports/<id>` et `GET /api/campaigns/<id>/imports` répondent **404**, et non 403 : l'API ne confirme même pas que le lot existe.

**Dernier passage.** 14/12/2026 — OK : trois 404 et rien d'affiché. L'écran du lot reste blanc au lieu de dire que le lot est introuvable — défaut d'affichage, sans fuite.
