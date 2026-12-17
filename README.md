# ranu-clust

Visualisation de graphes et clustering (Louvain / Louvain 2-mod) — backend Flask en Python 3.

## Backend (Python 3)

```
run.bat
```

ou manuellement :

```
py -3 -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe main.py
```

Le serveur écoute sur http://localhost:5000 (API sous `/api/v1/...`). Il sert aussi
l'application compilée (`frontend/dist`) ; sans build, `/` affiche comment la construire.

Adresses de l'application :

* `/` ouvre le dernier graphe consulté (avec ses paramètres), sinon la démo
  `attributed_two_cities`. Les anciens liens `/?graph_key=K&method=louvain|2ml` ouvrent le
  graphe K avec ce clustering ; une adresse inconnue ramène à `/`.
* `/viewGraph/<clé>?params=<JSON>&method=louvain|2modLouvain` : graphe, paramètres du
  générateur et clustering sont dans l'URL (rechargement et partage de lien).
* Une adresse d'API inconnue ou un fichier absent répond 404 (JSON sous `/api/`).

Pour voir les traces détaillées de Louvain 2-mod (`louvainPara.py`, sur stderr,
très verbeuses et lentes) : `set LOUVAINPARA_DEBUG=1` avant de lancer le serveur.

### Importer des graphes

Page « Liste des graphes » → « Importer un graphe » (API : `POST /api/v1/import`, multipart
`file`, `nodes` facultatif, `name` facultatif). Formats : GraphML, GEXF, GML, Pajek (`.net`),
JSON node-link, liste de liens CSV/TSV `source,target[,weight]` avec un second CSV facultatif
d'attributs de nœuds `id,attr1,attr2,...`. Les graphes deviennent non orientés et simples
(liens multiples fusionnés, poids additionnés) ; les attributs numériques des nœuds servent
à Louvain 2-mod. Limites : 10 Mo, 2 000 nœuds, 20 000 liens ; XML avec DOCTYPE/entités refusé.

### Graphes à attributs de la bibliothèque

* `attributed_two_cities` : démo (2 villes × 2 tranches d'âge) — Louvain trouve les villes,
  Louvain 2-mod les 4 groupes.
* `anc_graph` : générateur ANC (Largeron, Mougel, Rabbany, Zaïane, *Generating Attributed
  Networks with Communities*, PLoS ONE 2015), réimplémenté en Python dans `anc.py` ; la
  vraie communauté est l'attribut texte `community` (infobulle), ignoré par le clustering.

### Stockage des graphes

* Par défaut (local) : fichier SQLite `local_data/graphs.sqlite3` (chemin modifiable avec `GRAPH_DB_PATH`).
* Sur App Engine, ou si `DATASTORE_EMULATOR_HOST` est défini : Cloud Datastore via `google-cloud-ndb`.

### Déploiement App Engine

```
gcloud app deploy app.yaml
```

## Langues (i18n)

Interface en anglais, français, espagnol et allemand (ngx-translate). La langue est choisie
dans la barre du haut, mémorisée dans le navigateur, et sinon déduite de la langue du navigateur.

* Traductions : `frontend/src/app/i18n/<code>.ts` ; `en.ts` est la référence (clés manquantes → anglais).
* Ajouter une langue : copier `en.ts`, traduire, puis l'ajouter à `LANGUAGES` et `TRANSLATIONS`
  dans `frontend/src/app/i18n/translations.ts`.
* Les erreurs de l'API renvoient `{error, code, params}` : le frontend traduit `errors.<code>`.

## Frontend (Angular 22)

Composants autonomes, signaux, sans zone.js. Nécessite Node 22.22+, 24.15+ ou 26+.

```
frontend.bat
```

ou manuellement :

```
cd frontend
npm install
npx ng serve        # http://localhost:4200, proxy /api (et anciennes pages Flask) -> :5000
npx ng build        # build dans frontend/dist/frontend/browser, servi par Flask sur :5000
```

Bibliothèques : ngx-translate 18, AG Grid 36 (page d'édition, chargée à la demande), D3 7,
Font Awesome 5 ; Bootstrap 4 est chargé par CDN dans `src/index.html`. Les notifications
sont un petit service maison (`src/app/notifications/`).
