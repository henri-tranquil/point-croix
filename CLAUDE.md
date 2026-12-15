# Grille point de croix : générateur et éditeur de grilles

## Objectif

Application web locale pour créer des grilles de point de croix. Elle doit combler ce qui manque au logiciel Kreuz : générer une grille depuis une image, éditer, mettre en page et imprimer en A4.

Le parcours doit rester cumulatif : on importe une image, on règle la génération, on applique, puis on retouche point par point. On peut revenir à l'import à tout moment sans perdre l'historique (annuler / rétablir).

## Fonctionnalités (périmètre v1)

1. **Import d'image** (PNG, JPG, WebP, SVG ; glisser-déposer ou sélecteur de fichier).
   - L'image est redimensionnée à 1600 px maximum dès l'import.
   - La transparence est gardée.
2. **Génération en direct.** Chaque réglage recalcule l'aperçu tout de suite (limité à une fois par frame avec `requestAnimationFrame`). Réglages :
   - largeur et hauteur de la grille en points, avec option « garder les proportions » ;
   - zoom de l'image (en %) par rapport à la grille ;
   - déplacement de l'image (X/Y en points, par glisser à la souris ou avec des curseurs).
3. **Couleurs DMC.** Chaque couleur de la grille est un code DMC, jamais du RGB libre.
4. **Précision des couleurs.**
   - Nombre maximal de couleurs (2 à 60).
   - Fusion des couleurs rares : une couleur qui a moins de N points est fusionnée avec la plus proche.
5. **Le vide est une couleur à part entière** (case = tissu non brodé).
   - Les pixels transparents deviennent du vide.
   - Option « retirer le fond » avec une tolérance (en distance Lab). La couleur de fond est la couleur dominante sur la bordure de l'image.
   - Dans la palette, chaque couleur a une action « tout passer en vide ».
6. **Édition manuelle.**
   - Outils : crayon (avec interpolation de Bresenham pendant le glisser), vide (gomme), remplissage (flood fill en 4-connexité), pipette, main (déplacer la vue).
   - Zoom à la molette, centré sur le curseur ; pincement au doigt sur mobile.
   - Annuler / rétablir (Ctrl+Z / Ctrl+Y), avec une pile de clichés limitée à environ 80.
7. **Palette.**
   - Liste des couleurs utilisées : symbole, code DMC, nom, nombre de points.
   - Recherche dans les 489 couleurs DMC (par code ou par nom).
   - Actions : ajouter, remplacer une couleur par une autre (fusion si la cible est déjà dans la palette), retirer les couleurs inutilisées.
8. **Grille.**
   - Nouvelle grille vide (W × H).
   - Redimensionner la toile, avec ancrage en haut à gauche ou au centre.
   - Décaler le motif de 1 point dans chaque direction.
   - Affichage au choix : couleurs, symboles, ou couleurs + symboles. Couleur du tissu réglable.
   - Taille finie en cm selon le comptage de la toile (11 / 14 / 16 / 18 ct) : `cm = points / ct × 2,54`.
9. **Export PDF A4 imprimable** (voir la section dédiée).
10. **Fichiers.**
    - Enregistrer et ouvrir un projet `.json`, avec l'image de référence et ses réglages en option.
    - Export PNG de la grille.
    - Sauvegarde automatique dans `localStorage`, dans un `try/catch`. Si le quota est dépassé, sauvegarder sans l'image.

Hors périmètre v1 :
- demi-points, quarts de point, points arrière ;
- import des fichiers Kreuz (`.krz`) et Pfaff (`.pcs`). Leurs formats ne sont pas documentés, il faudrait les rétro-concevoir à partir de fichiers d'exemple.

## Stack

- Angular (composants standalone, signals) pour l'interface et les panneaux.
- Rendu de la grille sur un `<canvas>` en TypeScript pur, dans un service, sans passer par la détection de changements d'Angular.
- `jspdf` pour le PDF.
- Aucun backend : tout tourne dans le navigateur.

## Modèle de données

```ts
interface Dmc { code: string; name: string; hex: string; rgb: [number, number, number]; lab: [number, number, number]; light: boolean }
interface Pattern { w: number; h: number; cells: Int16Array; pal: Dmc[] } // cells[y*w+x] = index dans pal, -1 = vide
```

- Le symbole d'une couleur dépend de son index dans `pal` (`SYMS[i]`). L'ordre de `pal` doit donc rester stable, sauf action explicite de tri.
- Format projet :

```json
{ "format": "grille-point-de-croix", "version": 1, "title": "", "w": 0, "h": 0,
  "palette": ["321", "815"], "cells": "-1x40,0x3,1,...",
  "fabric": "#ffffff", "ct": 14, "image": { "src": "data:...", "params": {} } }
```

- `cells` est encodé en RLE (`valeur` ou `valeurxrépétitions`, séparés par des virgules).
- Un code DMC inconnu au chargement est remplacé par la couleur DMC la plus proche, et un message le signale.

## Données DMC

- Source : paquet npm `craft-color-codes`, fichier `data/json/dmc-floss.json`. Il contient les 489 couleurs du Mouliné Spécial art. 117 et leurs valeurs RGB vérifiées par recoupement.
- Licence : CC BY 4.0, à créditer dans l'application.
- Ce sont des valeurs d'écran approximatives, pas des mesures faites sur les écheveaux. Le dire dans l'interface.
- Il faut pré-calculer le Lab (D65) de chaque couleur au chargement.

## Algorithme de génération

1. Dessiner l'image dans un canvas de taille `cols×K` par `rows×K` (K = 4, `imageSmoothingQuality = 'high'`), puis faire la moyenne de chaque bloc K×K, pondérée par l'alpha.
   - Un `drawImage` direct vers W×H ne fait pas de vraie moyenne par zone : il crée de l'aliasing.
   - Si l'alpha moyen est inférieur à 50 %, la case est vide.
2. Convertir en Lab, puis appliquer le retrait du fond s'il est activé.
3. Si le mapping direct de chaque case vers le DMC le plus proche donne au plus k couleurs, le garder (cache par clé RGB sur 6 bits par canal).
4. Sinon :
   - faire un k-means en Lab : initialisation k-means++ avec une graine fixe (pour éviter le scintillement en direct), 10 itérations, et un sous-échantillon d'environ 8000 points si l'image est grande ;
   - remplacer chaque centroïde par le DMC le plus proche, puis dédoublonner ;
   - réassigner chaque case au DMC le plus proche parmi ceux retenus.
5. Fusionner les couleurs rares, puis trier la palette par nombre de points décroissant.
6. Distance : CIE76 (Lab euclidien) pour commencer. Passer à CIEDE2000 si les correspondances sont décevantes, au prix de plus de calcul.

## Rendu canvas

- Les couleurs sont dans un canvas hors écran de W×H pixels, mis à jour pixel par pixel à chaque édition (`putImageData` avec un rectangle sale). On l'affiche à l'échelle avec `imageSmoothingEnabled = false`. C'est ce qui rend le rendu rapide.
- Ne dessiner la grille et les symboles que sur la zone visible.
  - Lignes fines à partir d'un zoom de 4 px par case, ligne épaisse toutes les 10 cases.
  - Symboles à partir de 8 px par case.
- La couleur des lignes et des symboles dépend de la luminance du tissu ou de la case.
- L'image de référence peut être affichée en surimpression (opacité réglable), en mode import comme en édition.

## Export PDF A4

- Format A4 portrait, en millimètres. Marges de 10 mm, bandeau d'en-tête de 9 mm, bande de numéros de 7 mm.
- Taille de case réglable de 2 à 6 mm (3 mm par défaut).
- Points par page : arrondir à un multiple de 10 pour que les lignes épaisses tombent juste.
- Page 1 :
  - titre, dimensions, nombre de couleurs, taille finie ;
  - aperçu en couleurs (image PNG agrandie en plus proche voisin), avec par-dessus le découpage des pages et leurs numéros ;
  - début de la légende.
- Légende sur 2 colonnes : pastille avec symbole, code DMC, nom, nombre de points. Ajouter la mention « case vide = tissu non brodé ».
- Pages de grille :
  - en-tête avec « Colonnes a-b · Lignes c-d » ;
  - numéros toutes les 10 cases (coordonnées globales) ;
  - lignes fines de 0,08 mm et épaisses de 0,3 mm toutes les 10 cases ;
  - flèches qui marquent le centre du motif.
- Trois rendus : symboles noir et blanc, couleur + symboles, couleur seule.
- Pagination « i / n » ajoutée à la fin, avec `setPage`.
- Indiquer dans l'interface qu'il faut imprimer à 100 %, pas en « ajuster à la page ».

## Contraintes

- **Polices PDF** : les polices standard de jsPDF ne couvrent que WinAnsi (Latin-1). Les symboles et les textes doivent donc rester dans ce jeu, par exemple :

  ```
  +×#%&@=?$*<>/^~ABCDEFGHJKLMNPRSTUVWXYZ23456789abdefghknqrstuy÷§£¥µøþð
  ```

  - Éviter les caractères qui se confondent : O/0, I/1/l.
  - Au-delà de la longueur de la liste, les symboles se répètent : avertir l'utilisateur.
  - Pour s'en affranchir, il faudrait embarquer une police TTF dans jsPDF.
- **Performances** : génération en direct sur 200 × 200 points (40 000 cases) sans saccade. Pas de `fillRect` par case dans la boucle de rendu.
- **Sécurité** : échapper tout texte injecté en HTML (symboles `<`, `>`, `&`, noms de projets importés).
- **Interface** : entièrement en français.

## Pistes v2

- Demi-points et quarts de point.
- Tramage (Floyd-Steinberg) en option.
- Restriction à une palette personnelle (les fils qu'on possède déjà).
- Estimation du nombre d'échevettes.
- Import `.pcs` si le format peut être documenté.
