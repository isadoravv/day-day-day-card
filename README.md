# Day day day 🌱

Une carte Home Assistant pour planifier ses journées en douceur, inspirée de Tiimo et pensée pour les cerveaux neurodivergents.

- **Les jours en cartes** sur une frise horizontale : hier en grisé, aujourd'hui au centre, puis les jours suivants. En bas de chaque carte, le temps total (agenda + tâches) avec une jauge de charge qui reste bienveillante.
- **La réserve** est fermée par défaut pour ne pas encombrer la tête. On y trouve des listes toutes prêtes (urgent et important, rapide, peu d'énergie, dehors, loin de l'ordi, pas physique, créatif) et des filtres par étiquette : 1 appui pour « avec », 2 appuis pour « sans ». Les tâches sont classées par priorité, de l'urgent et important jusqu'à « quand tu veux ».
- **Glisser-déposer** : appui long au doigt, ou glisser directement à la souris. Un appui court ouvre la fiche de la tâche (jour, minuteur, étapes, modifier).
- **Juste aujourd'hui** : un mode qui n'affiche que la journée en cours. La réserve reste accessible juste en dessous, fermée par défaut (on ne voit que son en-tête). Une fois ouverte, tout fonctionne comme d'habitude : filtres, glisser vers aujourd'hui, fiche. Si la journée est vide, la carte propose « Ouvre la réserve pour choisir une tâche » avec un bouton qui l'ouvre directement, ou « Glisse une tâche ici » quand elle est déjà ouverte.
- **Routines (tâches récurrentes)** : dans le formulaire, « Répétition » → *Tous les jours* ou *Certains jours* (lun., mar.…), avec un moment de la journée facultatif (matin, midi, après-midi, soir). Une routine apparaît toute seule dans chaque jour concerné, dans une petite zone « 🔁 Routines » au-dessus des autres tâches, triée par moment. Sa durée compte dans le total du jour.
  - La cocher la marque comme faite **pour ce jour-là seulement** : le lendemain, elle revient toute neuve. Dans Home Assistant, l'élément ne passe jamais à « terminé ».
  - Un jour où elle n'est pas faite, rien ne s'accumule : pas de doublon, pas de retard, et elle ne va pas dans la réserve.
  - Dans sa fiche, **« 🙅 Pas aujourd'hui »** la met de côté pour la journée, sans la supprimer ni la marquer comme ratée.
  - Toutes les routines se retrouvent dans la réserve, dans la section repliée **« 🔁 Mes routines »**, pour les modifier ou les supprimer. Une tâche existante peut devenir une routine, et inversement (✏️ Modifier).
  - La carte « Hier » montre les routines faites hier.
- **Minuteur de concentration** : un anneau visuel qui se vide, avec pause, +5 min et vibration à la fin. Il peut aussi faire clignoter une lampe.
- **Petites étapes** (sous-tâches) : on les saisit dès la création, dans le formulaire (ajouter, renommer, monter/descendre, supprimer), avec une durée facultative par étape. Sans durée fixée à la main, la durée de la tâche est la somme des étapes, et c'est indiqué ; une durée fixée à la main reste prioritaire.
  - Dans les jours et la réserve, une tâche avec étapes affiche sa progression (« 2/5 » et une mini barre). Un appui sur ce petit bouton **déplie les étapes sur place** pour les cocher sans ouvrir la fiche.
  - Quand la dernière étape est cochée, la carte propose gentiment de marquer la tâche comme faite, sans le faire d'office.
  - Pendant le minuteur, le bloc « En ce moment » met en avant **l'étape en cours**, avec un bouton « Étape suivante ». On peut aussi lancer le minuteur sur une seule étape (▶ dans la fiche).
  - Pour une routine, les étapes se décochent chaque jour.
  - Le bouton « ✨ Découpe-moi ça » ajoute des étapes via l'intégration IA de Home Assistant (facultatif).
- **« 🎲 Je ne sais pas par où commencer »** propose une seule petite tâche prioritaire, ou une routine d'aujourd'hui pas encore faite. Ce bouton est toujours visible, même réserve fermée.
- **Le soir**, une invitation à préparer demain, sans insister : « Pas ce soir » la fait disparaître jusqu'au lendemain.
- **Aucune culpabilité** : une tâche non faite retourne tranquillement dans la réserve, sans badge rouge ni retard affiché. La carte d'hier ne montre que ce qui a été fait.
- **Repères dans le temps** : une ligne « il est 19:45, environ 2 h 15 avant 22 h », et les rendez-vous qui arrivent dans moins de 30 minutes sont signalés.

Démo : `demo/index.html` (fausses données).

## Installation

1. Créer une liste de tâches : **Paramètres → Appareils et services → Ajouter une intégration → To-do list locale** (par exemple « Mes tâches », qui donne `todo.mes_taches`).
2. HACS → ⋮ → **Dépôts personnalisés** → l'URL de ce dépôt, catégorie **Tableau de bord** → télécharger, puis recharger la page.
   Sans HACS : copier `day-day-day-card.js` dans `/config/www/`, puis ajouter la ressource `/local/day-day-day-card.js` (type module) dans **Paramètres → Tableaux de bord → ⋮ → Ressources**.
3. Ajouter la carte (manuel / YAML) :

```yaml
type: custom:day-day-day-card
entity: todo.mes_taches
calendars:              # facultatif : agendas Google déjà intégrés à HA
  - calendar.mon_agenda
days: 7                 # nombre de jours affichés à partir d'aujourd'hui
day_capacity_hours: 6   # au-delà, la jauge passe en « journée pleine »
evening_hour: 19        # heure de l'invitation à préparer demain
day_end_hour: 22        # pour « environ X h avant 22 h »
focus_light: light.petit_salon   # facultatif : clignote à la fin du minuteur
ai_task_entity: ai_task.xxx      # facultatif : active « Découpe-moi ça »
```

Astuce : dans un tableau de bord en vue **Panneau** (une seule carte), la carte prend toute la largeur sur le téléphone.

## Étiquettes personnalisées

On peut remplacer la liste par défaut avec `tags:` :

```yaml
tags:
  - { id: jardin, label: Jardin, icon: "🌿", color: "#9BD3A8" }
  - { id: ordi, label: "Devant l'ordi", icon: "💻", color: "#9CC5F0" }
```

Les listes toutes prêtes utilisent les identifiants `jardin`, `sortie`, `ordi`, `physique`, `creatif` et `calme`.

## Comment c'est stocké

Chaque tâche est un élément de la liste To-do. La durée, les étiquettes, le jour prévu et les étapes sont rangés sur la dernière ligne de la description (`ddd:{...}`). Les tâches restent donc visibles dans l'appli Home Assistant et utilisables dans les automatisations.

| Clé | Contenu |
| --- | --- |
| `d` | durée en minutes, fixée à la main (absente = somme des étapes) |
| `u`, `i` | urgent, important |
| `t` | étiquettes |
| `day` | jour prévu |
| `done` | jour où la tâche a été faite |
| `s` | étapes : `{ "n": nom, "d": durée facultative, "ok": cochée }` |
| `r` | répétition : `"d"` (tous les jours) ou liste de jours (`0` = dimanche, `1` = lundi…) |
| `m` | moment de la journée : `matin`, `midi`, `aprem`, `soir` |
| `h` | historique court des routines (`1` = faite, `0` = mise de côté), limité à deux semaines |

Les tâches créées avec une version précédente fonctionnent telles quelles.

## Pour plus tard

Alarme de départ (trajet Waze), routines guidées pas à pas, créer un événement Google Agenda en posant une tâche sur une heure, minuteur côté serveur (pour qu'il sonne même écran éteint).
