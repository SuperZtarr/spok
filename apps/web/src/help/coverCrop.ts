/* Texte d'aide du cadrage de la couverture (CoverPositionEditor), écrit une seule fois et repris par les fiches
 * des paramètres de communauté et d'espace (champ `coverCrop`, affiché par FieldHelp sous « Cadrage de la couverture »).
 * Les bornes du zoom viennent de COVER_ZOOM (@spok/shared) : ne jamais les écrire en dur. */
import { COVER_ZOOM } from '@spok/shared';

export const COVER_CROP_HELP =
  `Glissez le cadre blanc pour choisir la partie affichée, molette ou curseur pour zoomer (${COVER_ZOOM.min} à ${COVER_ZOOM.max} %). ` +
  'Sous 100 %, le cadre peut dépasser l\'image : elle tient alors entière dans le bandeau et les bords sont remplis par un flou de la même image. ' +
  'L\'aperçu montre le rendu exact ; rien ne change avant « Enregistrer le cadrage ».';
