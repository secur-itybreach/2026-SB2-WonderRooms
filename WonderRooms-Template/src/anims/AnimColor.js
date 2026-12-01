// Animation par défaut d'un bouton : sa section de montagne prend la couleur du bouton
// tant que l'effet est actif, et redevient grise ensuite.
//
// C'est aussi le modèle à suivre pour l'animation d'un autre bouton (AnimOrange,
// AnimPink…) : une classe avec ce constructeur et ces trois méthodes, dans son propre
// dossier (ex. src/anims/orange/AnimOrange.js), puis `Anim: AnimOrange` sur la ligne
// du bouton dans App.createStations (et son import en haut de App.js).
//
// Le constructeur reçoit :
//   scene     : la scène three.js
//   mountain  : le MountainModel (group, ready, heightAt, getSectionBounds,
//               getSectionMaterials, setSectionColor…)
//   sectionId : l'id de la section pilotée par ce bouton (= la couleur du bouton)
//   color     : la couleur du bouton
//   theme     : { background, floor } de la scène
export default class AnimColor {
  constructor({ mountain, sectionId, color }) {
    this.mountain = mountain;
    this.sectionId = sectionId;
    this.color = color;
  }

  // Appelé à chaque mise à jour Firebase : `active` = la scène de cette couleur maintient
  // enfoncé le bouton de notre couleur.
  setActive(active) {
    this.mountain.setSectionColor(this.sectionId, active ? this.color : null);
  }

  // Appelé à chaque image ; `delta` = secondes écoulées depuis l'image précédente.
  update() {}

  // Appelé quand l'application s'arrête : libérer ce que l'animation a créé.
  dispose() {}
}
