/* Aide utilisateur de la page d'inscription (/register, RegisterPage), écrite en éléments d'aide (help/elements.ts) :
   un élément par fonction, repris par le « ? » (PageHelpButton), le tour et le mode Aide — registre help/pageHelp.ts.
   - formulaire : nom, email, mot de passe → compte + email de vérification (zone register:formulaire).
   - google : « Continuer avec Google » (zone register:google, absente si la connexion Google n'est pas configurée).
     Règles vérifiées dans apps/api/src/routes/auth.ts (POST /auth/register, POST /auth/google).
   - fields.google : rappel en ligne sous le bouton Google. */
import type { HelpEntry } from '../../help/types';
import { elementTourSteps, helpFromElements, type HelpElements } from '../../help/elements';

const elements: HelpElements = {
  formulaire: {
    title: 'Créer un compte',
    short: 'Nom, email et mot de passe.',
    text: 'Choisissez un nom (il doit être libre), votre adresse et un mot de passe de 8 caractères au moins. Le compte est créé tout de suite, avec votre espace personnel ; un email vous demande de vérifier votre adresse.',
    target: '[data-tour="register-form"]',
    side: 'bottom',
  },
  google: {
    title: 'Continuer avec Google',
    short: 'Créer votre compte avec Google, sans mot de passe.',
    text: 'Google vérifie votre identité : le compte SPOK est créé avec votre nom Google (complété d\'un chiffre s\'il est déjà pris, modifiable dans le profil), votre adresse déjà vérifiée et votre espace personnel. Il n\'a pas de mot de passe : vous pourrez en définir un dans votre profil. Si un compte SPOK utilise déjà cette adresse, c\'est lui qui s\'ouvre.',
    target: '[data-tour="register-google"]',
    side: 'top',
  },
};

export const help: HelpEntry = {
  title: 'Inscription',
  summary: 'Créez votre compte SPOK avec un mot de passe, ou en un clic avec votre compte Google.',
  ...helpFromElements(elements),
  fields: {
    google: 'Crée votre compte sans mot de passe. Si un compte SPOK utilise déjà cette adresse, il s\'ouvre.',
  },
  tour: elementTourSteps('register', elements),
};
