# Albatros Golf 3D

Jeu de golf en 3D pour iPhone (iOS 27), **jouable entièrement hors ligne**, inspiré des jeux de golf arcade-simulation comme Let's Golf.

▶️ **Jouer : https://6wsgzsgzmy-ui.github.io/albatros-golf/** (une fois GitHub Pages activé, voir ci-dessous)

## Mettre le jeu en ligne (GitHub Pages)

Le dépôt a été créé en **privé**. GitHub Pages gratuit nécessite un dépôt public :

1. Sur github.com (Safari) : **Settings → General → Danger Zone → Change visibility → Public**.
2. **Settings → Pages → Build and deployment** : *Source* = **Deploy from a branch**, *Branch* = **main** / **(root)** → **Save**.
3. Après une à deux minutes, le jeu est disponible à l'adresse ci-dessus.

## Installer sur l'iPhone

1. Ouvrez le lien ci-dessus dans **Safari**.
2. Touchez **Partager** → **Sur l'écran d'accueil**.
3. Lancez *Albatros Golf* depuis l'écran d'accueil **une première fois avec une connexion** : le jeu s'ouvre en plein écran et tout est mis en cache (≈ 1 Mo). Il fonctionne ensuite **sans connexion** (mode avion compris).

Le jeu se joue en paysage comme en portrait. La progression (carrière, défis, statistiques) est enregistrée sur l'appareil.

## Contenu

- **10 parcours de 9 trous** (90 trous), chacun avec son ambiance :
  Domaine des Chênes (parc), Pinède Océane (forêt de pins), Jardins Sakura (Japon), Érables d'Automne (Québec), Lagon Turquoise (Polynésie, green en île), Royal Saint-Ronan (links écossais), Canyon Rouge (désert de l'Arizona), Fjord Nordique (Norvège), Pics Alpins (altitude) et Côte Volcanique (Hawaï).
- **Mode Carrière** : 10 tournois contre 7 adversaires simulés, classement trou par trou, dotations et primes (birdie, eagle, trou en un), rangs (Amateur → Légende) et **boutique d'équipement** (bois, fers, wedges, putter, balles) qui améliore puissance, précision et effet.
- **Mode Défis** : 30 défis notés de 1 à 3 étoiles (drive le plus long, approche au drapeau, sortie de bunker, green en île, putts, par imposé…), débloqués progressivement.
- **Partie rapide** : n'importe quel parcours, 9 trous, 3 trous ou un seul trou, vent calme/normal/fort.
- **Éditeur de parcours** : créez vos propres parcours (jusqu'à 9 trous) et partagez-les par un lien.

## Éditeur de parcours

Menu principal → **🛠️ Éditeur de parcours** → **＋ Nouveau parcours**, puis choisissez l'un des 10 décors.

- **Tracé** : faites glisser le départ (D), les points de passage et le green (⚑). L'outil ⛳ *Tracé* ajoute des points pour dessiner des doglegs. Longueur de 70 à 640 m ; le par est calculé automatiquement (ou imposé dans ⚙️ *Réglages du trou*).
- **Obstacles** : bunkers, plans d'eau, arbres et ruisseaux se posent d'une touche ; touchez un élément pour régler sa taille, sa forme, son orientation ou sa profondeur. L'outil 🧽 *Gomme* supprime.
- **Green** : taille, forme, ondulations, orientation, hauteur, **green en île** et bunkers de green automatiques. Le drapeau rouge se déplace pour choisir la position du trou.
- **Réglages du trou** : largeur et début du fairway, relief du terrain, densité des arbres et dégagement autour du fairway, dénivelé départ/green.
- **▶ Tester** joue le trou en 3D, puis revient à l'éditeur. **▶ Jouer** (dans la liste) joue tout le parcours ; le meilleur score est conservé tant que le parcours n'est pas modifié.
- **📤 Partager** : un lien `…#parcours=…` ouvre le jeu dans Safari et propose d'importer le parcours. Sur iPhone, l'app installée sur l'écran d'accueil a son propre stockage : dans ce cas, copiez le lien et collez-le dans **📥 Importer**. Tout est enregistré sur l'appareil, hors ligne.
- Sur iPhone, la carte se lit de gauche à droite en paysage et de bas en haut en portrait ; pincez pour zoomer, glissez pour vous déplacer, ↶ annule.

## Physique

- **Vol de balle** : gravité, traînée et portance (effet Magnus) calibrées sur des données de vol réelles (distances, hauteur et angle d'arrivée de chaque club), rotation qui décroît, **vent** dont la force augmente avec l'altitude (profil logarithmique), densité de l'air variable (la balle vole plus loin en montagne).
- **14 clubs** (driver, bois, hybride, fers 5 à 9, 4 wedges, putter) avec vitesse, angle de départ et effet propres.
- **Impact au sol** : modèle de cratère dans le gazon, restitution qui dépend de la vitesse, frottement : la balle « mord » sur le green, peut revenir avec du rétro, roule plus sur un links ferme, s'enfonce dans le sable.
- **Roulé** sur les pentes du terrain (greens ondulés, plateaux), résistance différente selon la surface (green, avant-green, fairway, rough, gros rough, bunker).
- **Lie** : rough, gros rough et bunker réduisent distance et effet et ajoutent de l'aléa ; les balles en montée/descente ou en dévers changent l'angle de départ et la direction.
- **Obstacles** : arbres (troncs et feuillages qui freinent et dévient la balle), rochers, mât du drapeau, bord du trou (la balle peut tourner autour), eau (pénalité et balle replacée), hors-limites (on rejoue avec pénalité).

## Commandes

- **Glisser horizontalement** sur la scène : viser. **Glisser verticalement** : régler la distance visée (l'anneau jaune indique le point de chute sans vent).
- **SWING** en 3 touches : départ, puissance (repère blanc = puissance pour la cible), impact dans la zone blanche (trop tôt/tard = hook/slice).
- **Balle « Effet »** : lift, rétro, effets latéraux.
- 🎥 change de vue (vue de la cible, vue de dessus du green), ⛳ revise le drapeau, ☰ pause.
- Sur ordinateur : espace = swing, flèches = viser, Q/E = clubs, V = vue.

## Technique

- JavaScript (modules ES) + [three.js](https://threejs.org) r188 embarqué dans `vendor/` (aucune dépendance en ligne).
- Terrains, végétation, ciel, eau et sons entièrement **procéduraux** (aucun fichier image/son à télécharger).
- `sw.js` : service worker qui met tout le jeu en cache (régénéré par `node tools/build-sw.mjs`).
- Outils de développement dans `tools/` : calibrage de la physique, validation des 90 trous, tests automatisés dans Chrome sans écran.

```
node tools/calibrate.mjs     # vérifie les distances des clubs
node tools/validate.mjs      # génère et contrôle les 90 trous
node tools/build-sw.mjs      # met à jour la liste de fichiers hors ligne
```
