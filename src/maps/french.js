// Menu words in English and French, so that a request in one language finds the command of an app whose menus are in the other (a Mac
// in English with an app in French, or the other way round). Words of menus only; words.js takes the accents and the endings off.
const PAIRS = `file fichier; edit edition modifier; view affichage presentation; window fenetre; help aide; new nouveau nouvelle; open ouvrir; close fermer; save enregistrer; print imprimer;
undo annuler; redo retablir; cut couper; copy copier; paste coller; delete supprimer effacer; select selectionner selection; find rechercher; replace remplacer; duplicate dupliquer; rename renommer;
settings reglages parametres preferences; import importer; export exporter exportation; share partager; send envoyer; insert inserer; add ajouter; show afficher; hide masquer; move deplacer; group associer grouper;
ungroup dissocier degrouper; layer calque; picture image; colour couleur; text texte; font police; size taille; table tableau; chart graphique; line ligne; column colonne; row ligne; cell cellule;
folder dossier; tab onglet; bookmark signet; history historique; zoom agrandir; turn pivoter rotation; flip symetrie retourner; crop recadrer rogner; align aligner; arrange disposer; front premier; back arriere;
sound son; video video; music musique; play lecture lire; stop arreter; record enregistrement; speed vitesse; volume gain; project projet; sequence sequence; bin chutier; clip element clip plan;
track piste; marker marque repere; caption legende sous-titres; title titre; graphic graphique; matte cache; mask masque; adjustment effets; effect effet; nest imbriquer; split coupe fractionner;
trim raccord; render rendu; frame image; freeze arret; enable activer; disable desactiver; link lier; synchronise synchroniser; workspace espace travail; shape forme;
in entree; out sortie; next suivant; previous precedent; first premier; last dernier; all tout; none aucun; mail courriel message; reply repondre; forward transferer; event evenement; reminder rappel;
search recherche; sort trier; update actualiser; cancel annuler; keyboard clavier; shortcut raccourci; screen ecran; full plein; dark sombre; light clair; language langue; spelling orthographe`;
/** Groups of words that mean the same: [["file", "fichier"], ...]. */
export const FRENCH = PAIRS.split(";").map((g) => g.trim().split(/[\s-]+/)).filter((g) => g.length > 1 && g[0] !== g[1]);

const APP = /^(?:Fichier|Édition|Edition|Présentation|Affichage|Fenêtre)(?: >|$)/, ASKED = /[éèêàçùœ]|\b(?:le|la|les|une|des|du|dans|avec|mon|ma|mes|ouvre|mets|fais)\b/i;
/** Are the menus of this map in French? */
export const frenchMenus = (menus = []) => menus.some(([p]) => APP.test(p));
/** Does the request sound French? */
export const frenchWords = (words) => ASKED.test(String(words));
