/* Aide utilisateur de la page de connexion (/login, LoginPage), écrite en éléments d'aide (help/elements.ts) : un
   élément par fonction, repris par le « ? » (PageHelpButton), le tour et le mode Aide — registre help/pageHelp.ts.
   - formulaire : email + mot de passe (zone login:formulaire).
   - google : « Continuer avec Google » (zone login:google, absente si la connexion Google n'est pas configurée —
     l'étape du tour est alors sautée). Règles vérifiées dans apps/api/src/routes/auth.ts (POST /auth/google).
   - fields.google : rappel en ligne sous le bouton Google (le bouton est une fenêtre Google, sans infobulle SPOK). */
import type { HelpEntry } from '../../help/types';
import { elementTourSteps, helpFromElements, type HelpElements } from '../../help/elements';

const elements: HelpElements = {
  formulaire: {
    title: 'Email, mot de passe',
    short: 'Connexion avec votre adresse et votre mot de passe.',
    text: 'Saisissez l\'adresse et le mot de passe de votre compte SPOK. « Mot de passe oublié ? » vous envoie un lien pour en choisir un nouveau — ou pour en définir un si votre compte a été créé avec Google. Votre adresse est retenue pour la prochaine fois sur ce navigateur ; le mot de passe ne l\'est jamais par SPOK.',
    target: '[data-tour="login-form"]',
    side: 'bottom',
  },
  google: {
    title: 'Continuer avec Google',
    short: 'Connexion avec votre compte Google, sans mot de passe SPOK.',
    text: 'Google vérifie votre identité, SPOK ne voit jamais votre mot de passe Google. Si un compte SPOK utilise déjà la même adresse, c\'est lui qui s\'ouvre, avec tous vos espaces ; sinon un compte SPOK est créé avec votre nom Google (modifiable dans le profil) et votre espace personnel. Un compte créé ainsi n\'a pas de mot de passe : vous pourrez en définir un dans votre profil.',
    target: '[data-tour="login-google"]',
    side: 'top',
    changes: [{ id: 'auth-google', kind: 'new', text: 'Vous pouvez vous connecter avec votre compte Google : il ouvre votre compte SPOK de même adresse, ou en crée un.', date: '2026-12-02' }],
  },
};

export const help: HelpEntry = {
  title: 'Connexion',
  summary: 'Connectez-vous avec votre email et votre mot de passe, ou avec votre compte Google.',
  ...helpFromElements(elements),
  fields: {
    google: 'Même adresse qu\'un compte SPOK : ce compte s\'ouvre. Sinon, un compte est créé.',
  },
  tour: elementTourSteps('login', elements),
};
