<p align="center">
  <img src="https://raw.githubusercontent.com/olivierouellet/Fosse-Pit-Card/main/images/icon.svg" alt="Fosse-Pit Card logo" width="128" height="128">
</p>

<h1 align="center">Fosse-Pit Card</h1>

<p align="center"><b><a href="#english">English</a> · <a href="#français">Français</a></b></p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/olivierouellet/Fosse-Pit-Card/main/images/screenshot-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/olivierouellet/Fosse-Pit-Card/main/images/screenshot-light.png">
    <img src="https://raw.githubusercontent.com/olivierouellet/Fosse-Pit-Card/main/images/screenshot-light.png" alt="Fosse-Pit Card: a pit over 7 days, and another over 90 days with its volumes" width="800">
  </picture>
</p>

---

## English

A Home Assistant dashboard card that shows the height of a manure pit, **now and over time**, from a distance sensor above it.

- Reads the **distance sensor directly**: the card works out the manure's height, so no template sensor is needed.
- **Leaves out the error values** some sensors report (500 or 9999 on an HRXL-MaxSonar), in the current value and all through the graph.
- A graph over as many **days** as you like: past what the recorder keeps, it uses Home Assistant's long-term statistics.
- Height, fill, height left, change over the period, distance and, with the pit's shape, volumes.
- A **freeboard** to keep empty under the rim, and a warning colour when the pit is nearly full.
- Metric or imperial, with a unit for each length if you like (feet for the pit, millimetres for the sensor).
- A visual editor that shows what your settings give with the sensor's current value. **English and French.** Follows your theme.

### Installation

**With HACS (recommended)**

[![Open your Home Assistant instance and open this repository in HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=olivierouellet&repository=Fosse-Pit-Card&category=plugin)

1. In Home Assistant, open **HACS** → **⋮** (top right) → **Custom repositories**.
2. Repository: `https://github.com/olivierouellet/Fosse-Pit-Card`, type: **Dashboard**, then **Add**. (The button above does steps 1 and 2 for you.)
3. Search for **Fosse-Pit Card**, open it and click **Download**.
4. Reload your browser (or restart the Home Assistant app).

**Manual**

1. Download `fosse-pit-card.js` from the latest release (or build it: `yarn install && yarn build`, then use `dist/fosse-pit-card.js`).
2. Copy it to `config/www/`.
3. *Settings → Dashboards → ⋮ → Resources → Add resource*: URL `/local/fosse-pit-card.js`, type **JavaScript module**.

Then add the card from the card picker (search for “Fosse”).

### Measuring your pit

```text
          ▄▄▄  sensor
  ───┐     ╎    ┌───  rim    ─┐      sensor_offset: from the rim to the sensor's face
     │ ─ ─ ╎ ─ ─│─ freeboard  │
     │     ╎    │             │ pit_depth
     │▒▒▒▒▒▒▒▒▒▒│             │
     └──────────┘  floor     ─┘
```

- `pit_depth`: from the rim down to the floor.
- `sensor_offset`: from the rim to the sensor's **face**, where it measures from. Add up what is in between: a 41.5 mm box and a 3 mm seal make 44.5 mm. Set `sensor_position` to say whether the face is `below` the rim or `above` it.

The manure's height is then `pit_depth − sensor_offset − distance` (or `+ sensor_offset`, above the rim). Under its settings, the editor shows the height this gives with the sensor's current value: compare it with a measuring stick.

### Error values

- `too_close_value`: what the sensor reports when the manure is too close to measure, 500 for an HRXL-MaxSonar in millimetres. The card then draws the pit full, in the warning colour, and says **Too close / Full** instead of a height.
  Manure can only get that close by rising past the heights just below. So when the last valid height was more than `too_close_margin` (50 cm) under the sensor's blind zone, a cobweb or condensation is more likely: the card says **Too close / Check sensor** and keeps that last height, greyed.
- `too_far_value`: what it reports when nothing is in range or no echo comes back, 9999 for the same sensor. The card says **Too far / No return** and keeps the last valid height, greyed: it doesn't mean the pit is empty.
- `exclude_values`: any other values to ignore: `[0, 9998]`.
- `min_reading` and `max_reading`: anything under or over is ignored too.

Enter the values **as the sensor reports them in Home Assistant**.

None of these reach the graph. If the sensor is reporting an ignored value now, the card shows the last valid reading, greyed, and says what it is ignoring. A dashed line on the graph joins two readings far apart.

> [!WARNING]
> While the sensor is blocked, the card can't see the pit filling up: clean it soon. Mount the sensor so that the highest manure level stays out of that zone.

Long-term statistics only keep each hour's mean, minimum and maximum, and one error value spoils the mean. For such an hour, the card uses the minimum or maximum that is a real reading; when neither is, it leaves the hour out.

### Options

| Option | Default | Description |
|---|---|---|
| `entity` | — | **Required.** The sensor, in any length unit (mm, cm, m, in, ft): the card reads it from Home Assistant. |
| `sensor_unit` | `unit` | The sensor's unit, only for a sensor without one in Home Assistant. |
| `measure` | `distance` | `distance`: from the sensor down to the manure. `level`: the manure's height. |
| `too_close_value` | — | What the sensor reports, in its own unit, when the manure is too close to measure: `500`. Shown as *Too close / Full*, or *Check sensor*. With `measure: distance`. |
| `too_close_margin` | 50 cm | *Full* only when the last valid height was within this of the sensor's blind zone, or of full. Without any valid height in the last 90 days, the card says *Full*. |
| `too_far_value` | — | What it reports when nothing is in range: `9999`. Shown as *Too far / No return*, with the last valid height. With `measure: distance`. |
| `exclude_values` | — | Other values to ignore, in the sensor's unit: `[0, 9998]`. |
| `min_reading`, `max_reading` | — | Ignore readings under or over these. |
| `unit` | `m` | In YAML, the unit of the lengths that don't have their own: `m`, `cm`, `mm`, `ft` or `in`. The editor has a unit beside each length instead. |
| `pit_depth_unit`, `sensor_offset_unit`, `freeboard_unit`, `min_reading_unit`, `max_reading_unit`, `too_close_margin_unit`, `diameter_unit`, `length_unit`, `width_unit` | `unit` | A length's own unit, when it isn't the default one. |
| `pit_depth` | — | **Required.** From the rim down to the floor. |
| `sensor_offset` | `0` | Between the rim and the sensor's face. |
| `sensor_position` | `below` | The sensor's face is `below` or `above` the rim. |
| `freeboard` | `0` | Height to keep empty under the rim: the pit is 100 % full below it. |
| `shape` | `none` | `round` (with `diameter`) or `rectangular` (with `length` and `width`), for the volumes. Inside dimensions, straight walls. |
| `high_level` | `90` | Fill (%) from which the manure is drawn in the warning colour. `0` turns it off. |
| `show_graph` | `true` | Show the graph. |
| `days` | `7` | Days on the graph. |
| `graph_scale` | `pit` | Height axis: the whole `pit`, or `auto`, fitted to the readings. |
| `graph_height` | `150` | Height of the graph, in pixels. |
| `title` | device name | Card title. |
| `icon` | `mdi:waves-arrow-up` | Header icon. |
| `color` | brown | Manure colour: a theme colour name or any CSS colour. |
| `primary` | `level` | The big value: `level`, `percent`, `room`, `volume`, `room_volume`, `distance` or `none`. |
| `rows` | `[percent, room, change, updated]` | The lines beside the pit, in this order: the values above, `change` (over the graph's days) and `updated` (the last valid reading). |
| `labels` | `text` | `text` or `icons`. A very narrow card always shows icons. |
| `display_unit` | that of `pit_depth` | Unit the card shows lengths in. Feet are shown with inches: 8′ 10″. |
| `volume_unit` | `m3` | `m3`, `L`, `ft3`, `gal` (US) or `gal_imp` (imperial). |
| `show_pit` | `true` | Draw the pit. |
| `stale_after` | — | Grey the card when the last valid reading is older than this: minutes (`90`), or `{hours: 6}`… Home Assistant may not update a sensor whose value doesn't change. |
| `language` | `auto` | `auto` (Home Assistant's language), `en` or `fr`. |

Tap the card to open the sensor's own history, which Home Assistant draws with the error values.

### Example

A 16 ft pit with an HRXL-MaxSonar under its lid, over 30 days:

```yaml
type: custom:fosse-pit-card
entity: sensor.pit_distance
too_close_value: 500
too_far_value: 9999
unit: ft
pit_depth: 16
sensor_offset: 44.5      # 41.5 mm box + 3 mm seal
sensor_offset_unit: mm
freeboard: 1
days: 30
```

### Automations

The card's numbers are only on the dashboard. For an automation, [`examples/home-assistant/template.yaml`](examples/home-assistant/template.yaml) makes a sensor of the manure's height that ignores the error values as well.

### Development

- `yarn install`, then `yarn build` (lint, translations, type check, tests, bundle to `dist/`).
- `yarn start` rebuilds on change and serves a test page with a mock Home Assistant at `http://localhost:5050/` (`?dark&lang=fr&width=320&only=editor`).
- See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

---

## Français

Une carte de tableau de bord Home Assistant qui montre la hauteur du lisier dans une fosse, **maintenant et dans le temps**, à partir d’un capteur de distance placé au-dessus.

- Lit **directement le capteur de distance** : la carte calcule la hauteur du lisier, sans capteur « template ».
- **Ignore les valeurs d’erreur** de certains capteurs (500 ou 9999 pour un HRXL-MaxSonar), dans la valeur actuelle et dans tout le graphique.
- Un graphique sur autant de **jours** que vous voulez : au-delà de ce que garde l’enregistreur, il utilise les statistiques à long terme de Home Assistant.
- Hauteur, remplissage, hauteur libre, variation sur la période, distance et, avec la forme de la fosse, volumes.
- Une **marge de sécurité** à garder libre sous le bord, et une couleur d’avertissement quand la fosse est presque pleine.
- Métrique ou impérial, avec une unité pour chaque longueur au besoin (des pieds pour la fosse, des millimètres pour le capteur).
- Un éditeur visuel qui montre ce que donnent vos réglages avec la valeur actuelle du capteur. **Français et anglais.** Respecte votre thème.

### Installation

**Avec HACS (recommandé)**

[![Ouvrir votre instance Home Assistant et ce dépôt dans HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=olivierouellet&repository=Fosse-Pit-Card&category=plugin)

1. Dans Home Assistant, ouvrez **HACS** → **⋮** (en haut à droite) → **Dépôts personnalisés**.
2. Dépôt : `https://github.com/olivierouellet/Fosse-Pit-Card`, type : **Dashboard** (tableau de bord), puis **Ajouter**. (Le bouton ci-dessus fait les étapes 1 et 2 pour vous.)
3. Cherchez **Fosse-Pit Card**, ouvrez-la et cliquez sur **Télécharger**.
4. Rechargez votre navigateur (ou redémarrez l’application Home Assistant).

**Manuelle**

1. Téléchargez `fosse-pit-card.js` depuis la dernière version publiée (ou compilez-le : `yarn install && yarn build`, puis prenez `dist/fosse-pit-card.js`).
2. Copiez-le dans `config/www/`.
3. *Paramètres → Tableaux de bord → ⋮ → Ressources → Ajouter une ressource* : URL `/local/fosse-pit-card.js`, type **Module JavaScript**.

Ajoutez ensuite la carte depuis le sélecteur de cartes (cherchez « Fosse »).

### Mesurer votre fosse

```text
          ▄▄▄  capteur
  ───┐     ╎    ┌───  bord   ─┐      sensor_offset : du bord à la face du capteur
     │ ─ ─ ╎ ─ ─│─ freeboard  │      (marge de sécurité)
     │     ╎    │             │ pit_depth (profondeur)
     │▒▒▒▒▒▒▒▒▒▒│             │
     └──────────┘  fond      ─┘
```

- `pit_depth` : du bord jusqu’au fond.
- `sensor_offset` : du bord à la **face** du capteur, d’où il mesure. Additionnez ce qui les sépare : un boîtier de 41,5 mm et un anneau d’étanchéité de 3 mm font 44,5 mm. Avec `sensor_position`, dites si la face est sous le bord (`below`) ou au-dessus (`above`).

La hauteur du lisier est alors `pit_depth − sensor_offset − distance` (ou `+ sensor_offset`, au-dessus du bord). Sous ses réglages, l’éditeur montre la hauteur obtenue avec la valeur actuelle du capteur : comparez-la à une mesure à la perche.

### Valeurs d’erreur

- `too_close_value` : ce que le capteur donne quand le lisier est trop proche pour être mesuré, 500 pour un HRXL-MaxSonar en millimètres. La carte dessine alors la fosse pleine, dans la couleur d’avertissement, et affiche **Trop proche / Plein** à la place de la hauteur.
  Le lisier n’arrive si près qu’en passant par les hauteurs juste en dessous. Si la dernière hauteur valide était à plus de `too_close_margin` (50 cm) sous la zone aveugle du capteur, une toile d’araignée ou de la condensation est plus probable : la carte affiche **Trop proche / Vérifier le capteur** et garde cette dernière hauteur, grisée.
- `too_far_value` : ce qu’il donne quand rien n’est à portée ou qu’aucun écho ne revient, 9999 pour le même capteur. La carte affiche **Trop loin / Aucun retour** et garde la dernière hauteur valide, grisée : cela ne veut pas dire que la fosse est vide.
- `exclude_values` : toute autre valeur à ignorer : `[0, 9998]`.
- `min_reading` et `max_reading` : tout ce qui est en dessous ou au-dessus est ignoré aussi.

Entrez les valeurs **telles que le capteur les donne dans Home Assistant**.

Aucune de ces valeurs n’arrive dans le graphique. Si le capteur donne une valeur ignorée en ce moment, la carte montre la dernière mesure valide, grisée, et dit ce qu’elle ignore. Une ligne pointillée relie deux mesures éloignées dans le temps.

> [!WARNING]
> Tant que le capteur est bloqué, la carte ne voit pas la fosse se remplir : nettoyez-le sans tarder. Installez le capteur pour que le niveau le plus haut du lisier reste hors de cette zone.

Les statistiques à long terme ne gardent que la moyenne, le minimum et le maximum de chaque heure, et une seule valeur d’erreur fausse la moyenne. Pour une telle heure, la carte prend le minimum ou le maximum qui est une vraie mesure; si aucun ne l’est, elle laisse l’heure de côté.

### Options

| Option | Défaut | Description |
|---|---|---|
| `entity` | — | **Obligatoire.** Le capteur, dans toute unité de longueur (mm, cm, m, po, pi) : la carte la lit dans Home Assistant. |
| `sensor_unit` | `unit` | L’unité du capteur, seulement s’il n’en a pas dans Home Assistant. |
| `measure` | `distance` | `distance` : du capteur jusqu’au lisier. `level` : la hauteur du lisier. |
| `too_close_value` | — | Ce que le capteur donne, dans son unité, quand le lisier est trop proche pour être mesuré : `500`. Affiché *Trop proche / Plein*, ou *Vérifier le capteur*. Avec `measure: distance`. |
| `too_close_margin` | 50 cm | *Plein* seulement si la dernière hauteur valide était à cette distance ou moins de la zone aveugle du capteur, ou du plein. Sans hauteur valide depuis 90 jours, la carte affiche *Plein*. |
| `too_far_value` | — | Ce qu’il donne quand rien n’est à portée : `9999`. Affiché *Trop loin / Aucun retour*, avec la dernière hauteur valide. Avec `measure: distance`. |
| `exclude_values` | — | Autres valeurs à ignorer, dans l’unité du capteur : `[0, 9998]`. |
| `min_reading`, `max_reading` | — | Ignorer les mesures en dessous ou au-dessus. |
| `unit` | `m` | En YAML, l’unité des longueurs qui n’ont pas la leur : `m`, `cm`, `mm`, `ft` (pieds) ou `in` (pouces). L’éditeur a plutôt une unité à côté de chaque longueur. |
| `pit_depth_unit`, `sensor_offset_unit`, `freeboard_unit`, `min_reading_unit`, `max_reading_unit`, `too_close_margin_unit`, `diameter_unit`, `length_unit`, `width_unit` | `unit` | L’unité propre d’une longueur, si ce n’est pas celle par défaut. |
| `pit_depth` | — | **Obligatoire.** Du bord jusqu’au fond. |
| `sensor_offset` | `0` | Entre le bord et la face du capteur. |
| `sensor_position` | `below` | La face du capteur est sous le bord (`below`) ou au-dessus (`above`). |
| `freeboard` | `0` | Marge de sécurité, à garder libre sous le bord : la fosse est pleine à 100 % en dessous. |
| `shape` | `none` | `round` (ronde, avec `diameter`) ou `rectangular` (rectangulaire, avec `length` et `width`), pour les volumes. Dimensions intérieures, murs droits. |
| `high_level` | `90` | Remplissage (%) à partir duquel le lisier est dessiné dans la couleur d’avertissement. `0` le désactive. |
| `show_graph` | `true` | Afficher le graphique. |
| `days` | `7` | Jours du graphique. |
| `graph_scale` | `pit` | Axe des hauteurs : toute la fosse (`pit`), ou ajusté aux mesures (`auto`). |
| `graph_height` | `150` | Hauteur du graphique, en pixels. |
| `title` | nom de l’appareil | Titre de la carte. |
| `icon` | `mdi:waves-arrow-up` | Icône de l’en-tête. |
| `color` | brun | Couleur du lisier : un nom de couleur du thème ou toute couleur CSS. |
| `primary` | `level` | La grande valeur : `level` (hauteur), `percent` (remplissage), `room` (hauteur libre), `volume`, `room_volume` (volume libre), `distance` ou `none` (aucune). |
| `rows` | `[percent, room, change, updated]` | Les lignes à côté de la fosse, dans cet ordre : les valeurs ci-dessus, `change` (variation sur les jours du graphique) et `updated` (dernière mesure valide). |
| `labels` | `text` | `text` ou `icons`. Une carte très étroite affiche toujours les icônes. |
| `display_unit` | celle de `pit_depth` | Unité des longueurs affichées. Les pieds s’affichent avec les pouces : 8′ 10″. |
| `volume_unit` | `m3` | `m3`, `L`, `ft3`, `gal` (américains) ou `gal_imp` (impériaux). |
| `show_pit` | `true` | Dessiner la fosse. |
| `stale_after` | — | Griser la carte quand la dernière mesure valide est plus vieille que ce délai : en minutes (`90`), ou `{hours: 6}`… Home Assistant peut ne pas mettre à jour un capteur dont la valeur ne change pas. |
| `language` | `auto` | `auto` (langue de Home Assistant), `en` ou `fr`. |

Touchez la carte pour ouvrir l’historique du capteur lui-même, que Home Assistant dessine avec les valeurs d’erreur.

### Exemple

Une fosse de 16 pi avec un HRXL-MaxSonar sous son couvercle, sur 30 jours :

```yaml
type: custom:fosse-pit-card
entity: sensor.fosse_distance
too_close_value: 500
too_far_value: 9999
unit: ft
pit_depth: 16
sensor_offset: 44.5      # boîtier de 41,5 mm + anneau de 3 mm
sensor_offset_unit: mm
freeboard: 1
days: 30
```

### Automatisations

Les valeurs de la carte ne sont que sur le tableau de bord. Pour une automatisation, [`examples/home-assistant/template.yaml`](examples/home-assistant/template.yaml) crée un capteur de la hauteur du lisier qui ignore aussi les valeurs d’erreur.

### Développement

- `yarn install`, puis `yarn build` (analyse, traductions, vérification des types, tests et paquet dans `dist/`).
- `yarn start` recompile à chaque modification et sert une page de test avec un Home Assistant simulé à `http://localhost:5050/` (`?dark&lang=fr&width=320&only=editor`).
- Voir [CONTRIBUTING.md](CONTRIBUTING.md) et [SECURITY.md](SECURITY.md).
