# Contributing · Contribuer

**[English](#english) · [Français](#français)**

---

## English

Thanks for your interest! By participating you agree to the [Code of Conduct](CODE_OF_CONDUCT.md). Using AI tools? Read the [AI policy](AI_POLICY.md).
Issues and pull requests are welcome in English or French.

### Setup

```bash
corepack enable
yarn install
yarn build   # lint, translations, type check, tests, then dist/fosse-pit-card.js
yarn start   # test page at http://localhost:5050/ (?dark&lang=fr&width=320&only=editor)
```

The test page draws several pits from a mock Home Assistant, whose sensors report error values now and then,
with a slider to fill them.

### Conventions

* **Interface text**: `src/localize/languages/en.json` is the reference: `yarn lint` checks that `fr.json`
  has the same keys and `{placeholders}`.
* **Documentation** is bilingual, English then French.
* **Calculations**: `src/pit.ts` (heights and volumes, in metres) and `src/history.ts` (filtering) have their
  own tests; a change to them comes with one.
* **Commits**: `[Topic] What changed`, one topic each (for example `[Card]`, `[Docs]`, `[Tooling]`).

---

## Français

Merci de votre intérêt! En participant, vous acceptez le [code de conduite](CODE_OF_CONDUCT.md). Vous utilisez l’IA? Lisez la [politique sur l’IA](AI_POLICY.md).
Les issues et les demandes de tirage sont bienvenues en anglais ou en français.

### Installation

```bash
corepack enable
yarn install
yarn build   # lint, traductions, vérification des types, tests, puis dist/fosse-pit-card.js
yarn start   # page de test sur http://localhost:5050/ (?dark&lang=fr&width=320&only=editor)
```

La page de test dessine plusieurs fosses à partir d’un Home Assistant simulé, dont les capteurs donnent parfois
des valeurs d’erreur, avec un curseur pour les remplir.

### Conventions

* **Textes de l’interface** : `src/localize/languages/en.json` est la référence : `yarn lint` vérifie que
  `fr.json` a les mêmes clés et les mêmes `{variables}`.
* **La documentation** est bilingue, l’anglais puis le français.
* **Calculs** : `src/pit.ts` (hauteurs et volumes, en mètres) et `src/history.ts` (filtrage) ont leurs propres
  tests; un changement vient avec le sien.
* **Commits** : `[Sujet] Ce qui a changé`, un sujet par commit (par exemple `[Card]`, `[Docs]`, `[Tooling]`).
