/* Modale profil utilisateur : infos, avatar, préférence de thème, changement de mot de passe, jetons d'accès Claude (PersonalTokensSection, profil propre uniquement).
   Mot de passe : compte créé par Google (user.hasPassword === false) → « Définir un mot de passe », sans l'ancien
   (PATCH /user/password l'accepte pour ce seul cas) ; undefined = ancienne session, traitée comme « avec mot de passe ».
   Profil propre (2026-11-11, réorganisé 2026-11-18) : modale `large` à hauteur fixe ; en-tête (avatar, nom, rôle,
   Déconnexion) toujours visible, puis onglets Compte (identité + Accès Claude) / Communautés / Préférences /
   Notifications / Administration (admin seulement). Chaque ouverture repart sur Compte.
   Aide : fiche components/help/profile.help.ts — une zone data-help-zone="profile:<clé>" par fonction, rappels des
   actions à effet par pageHint('profile', …), textes à lire avant d'agir par FieldHelp. Le tour vise les fonctions de
   Compte et, pour les autres onglets, leurs boutons (data-tour profile-tab-<id>) : ne pas viser un contenu caché.
   Mode admin (AdminUserProfileModal, ouvert depuis la liste des utilisateurs) : accès aux communautés et espaces par
   UserAccessManager — colonnes Sans accès → Membre → Propriétaire (2026-10-29), partagé avec UserDetailModal. */
import { useState, useRef, useEffect, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Modal } from './ui/Modal';
import { User, Mail, Shield, Hash, Building2, Sun, Moon, Camera, Trash2, Loader2, Check, Lock, CheckCircle, Bell, RotateCcw, LogOut, Save } from 'lucide-react';
import { authApi, communitiesApi, userApi, adminApi } from '../lib/api';
import { useAuthStore } from '../stores/auth';
import { usePasteUpload } from '../hooks/usePasteUpload';
import { UserAccessManager } from './admin/UserAccessManager';
import type { AuthUser, NotificationType, NotificationChannel, GlobalRole } from '@spok/shared';
import { useThemeStore } from '../stores/theme';
import { AdminModeToggle, DevModeToggle, DevDbStatus } from './DevDbStatus';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { Select } from './ui/Select';
import { PersonalTokensSection } from './PersonalTokensSection';
import { PageHelpButton } from '../help/PageHelpButton';
import { HelpHint } from '../help/HelpHint';
import { FieldHelp } from '../help/FieldHelp';
import { pageHint } from '../help/pageHint';

interface UserProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: AuthUser | null;
  targetUserId?: string;
}

const ROLE_LABELS: Record<string, string> = {
  USER: 'Utilisateur',
  ADMIN: 'Administrateur',
};

const COMMUNITY_ROLE_LABELS: Record<string, string> = {
  OWNER: 'Propriétaire',
  MEMBER: 'Membre',
};

// =============================================================================
// Mode admin — édition d'un utilisateur quelconque
// =============================================================================

function AdminUserProfileModal({ isOpen, onClose, userId }: { isOpen: boolean; onClose: () => void; userId: string }) {
  const queryClient = useQueryClient();

  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [editGlobalRole, setEditGlobalRole] = useState<GlobalRole>('USER');

  const { data: user, isLoading } = useQuery({
    queryKey: ['admin', 'user', userId],
    queryFn: () => adminApi.users.get(userId),
    enabled: isOpen,
  });

  useEffect(() => {
    if (user) {
      setEditName(user.name);
      setEditEmail(user.email);
      setEditGlobalRole(user.globalRole);
      setEditPassword('');
    }
  }, [user]);

  const updateMutation = useMutation({
    mutationFn: (data: { name?: string; email?: string; password?: string; globalRole?: GlobalRole }) =>
      adminApi.users.update(userId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'user', userId] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
  });

  const hasInfoChanges = user && (
    editName !== user.name ||
    editEmail !== user.email ||
    editGlobalRole !== user.globalRole ||
    editPassword.length > 0
  );

  const handleSaveInfo = () => {
    const updates: { name?: string; email?: string; password?: string; globalRole?: GlobalRole } = {};
    if (editName !== user?.name) updates.name = editName;
    if (editEmail !== user?.email) updates.email = editEmail;
    if (editGlobalRole !== user?.globalRole) updates.globalRole = editGlobalRole;
    if (editPassword) updates.password = editPassword;
    if (Object.keys(updates).length > 0) updateMutation.mutate(updates);
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Profil utilisateur" size="xl" devName="UserProfileModal">
      {isLoading ? (
        <div className="py-8 text-center text-muted-foreground"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>
      ) : user ? (
        <div className="space-y-6">

          {/* Header avatar + infos */}
          <div className="flex items-center gap-4 p-4 bg-muted rounded-lg">
            <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center overflow-hidden flex-shrink-0">
              {user.avatarUrl ? (
                <img src={user.avatarUrl} alt={user.name} className="w-full h-full object-cover" />
              ) : (
                <User className="w-8 h-8 text-primary" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-semibold truncate">{user.name}</p>
              <p className="text-sm text-muted-foreground">{user.email}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{ROLE_LABELS[user.globalRole] || user.globalRole}</p>
            </div>
          </div>

          {/* Informations éditables */}
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium mb-1">Nom</label>
                <Input value={editName} onChange={(e) => setEditName(e.target.value)} />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Email</label>
                <Input type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium mb-1">Nouveau mot de passe</label>
                <Input
                  type="password"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder="Laisser vide pour ne pas changer"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Rôle global</label>
                <Select
                  value={editGlobalRole}
                  onChange={(e) => setEditGlobalRole(e.target.value as GlobalRole)}
                  options={[{ value: 'USER', label: 'Utilisateur' }, { value: 'ADMIN', label: 'Administrateur' }]}
                />
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Button
                size="sm"
                onClick={handleSaveInfo}
                disabled={!hasInfoChanges || updateMutation.isPending}
                className={!hasInfoChanges ? 'opacity-40' : ''}
              >
                {updateMutation.isPending ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Save className="w-4 h-4 mr-1" />}
                Enregistrer
              </Button>
              {updateMutation.isError && (
                <p className="text-sm text-destructive">{(updateMutation.error as any)?.message}</p>
              )}
            </div>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Hash className="w-3.5 h-3.5" />
              <span className="font-mono text-xs bg-muted px-2 py-0.5 rounded">{user.id}</span>
            </div>
          </div>

          {/* Accès : colonnes Sans accès → Membre → Propriétaire (gestion des membres inversée, 2026-10-29) */}
          <div className="pt-4 border-t border-border">
            <UserAccessManager userId={userId} userName={user.name} user={user} />
          </div>

        </div>
      ) : (
        <div className="py-8 text-center text-muted-foreground">Utilisateur non trouvé</div>
      )}
    </Modal>
  );
}

// =============================================================================
// Mode self — profil de l'utilisateur courant
// =============================================================================

type ProfileTabId = 'account' | 'communities' | 'preferences' | 'notifications' | 'admin';

/** Onglets du profil, dans l'ordre d'affichage. `adminOnly` : visible seulement pour un administrateur
    (les bascules admin/dev ne rendent rien pour les autres). Les ids servent au tour d'aide (data-tour profile-tab-<id>).
    L'Accès Claude n'a plus d'onglet : il est dans Compte (2026-11-18). */
const PROFILE_TABS: { id: ProfileTabId; label: string; adminOnly?: boolean }[] = [
  { id: 'account', label: 'Compte' },
  { id: 'communities', label: 'Communautés' },
  { id: 'preferences', label: 'Préférences' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'admin', label: 'Administration', adminOnly: true },
];

export function UserProfileModal({ isOpen, onClose, user, targetUserId }: UserProfileModalProps) {
  if (targetUserId) {
    return <AdminUserProfileModal isOpen={isOpen} onClose={onClose} userId={targetUserId} />;
  }

  return <SelfUserProfileModal isOpen={isOpen} onClose={onClose} user={user} />;
}

function SelfUserProfileModal({ isOpen, onClose, user }: { isOpen: boolean; onClose: () => void; user: AuthUser | null }) {
  const { theme, setTheme } = useThemeStore();
  const { updateUser, updateTokens, logout, refreshToken } = useAuthStore();
  const navigate = useNavigate();

  const handleLogout = async () => {
    try { if (refreshToken) await authApi.logout(refreshToken); } catch { /* ignore */ }
    logout();
    onClose();
    navigate('/');
  };

  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameValue, setNameValue] = useState(user?.name || '');
  const [savingName, setSavingName] = useState(false);
  const [emailValue, setEmailValue] = useState(user?.email || '');
  const [savingEmail, setSavingEmail] = useState(false);
  const [editingPassword, setEditingPassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<ProfileTabId>('account');

  // Chaque ouverture repart sur l'onglet Compte (l'onglet n'est pas mémorisé)
  useEffect(() => {
    if (isOpen) setActiveTab('account');
  }, [isOpen]);

  useEffect(() => {
    if (user) {
      setNameValue(user.name);
      setEmailValue(user.email);
    }
  }, [user?.name, user?.email]);

  const { data: communities } = useQuery({
    queryKey: ['communities'],
    queryFn: communitiesApi.list,
    enabled: isOpen,
  });

  const uploadFile = useCallback(async (file: File) => {
    setError(null);
    setUploading(true);
    try {
      const result = await userApi.uploadAvatar(file);
      updateUser({ avatarUrl: result.avatarUrl });
    } catch (err: any) {
      setError(err.message || 'Erreur lors de l\'upload');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }, [updateUser]);

  usePasteUpload(isOpen, uploadFile);

  if (!user) return null;

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) uploadFile(file);
  };

  const handleSaveName = async () => {
    const trimmed = nameValue.trim();
    if (!trimmed || trimmed === user.name) { setNameValue(user.name); return; }
    setError(null);
    setSavingName(true);
    try {
      const result = await userApi.updateProfile({ name: trimmed });
      updateUser({ name: result.name });
    } catch (err: any) {
      setError(err.message || 'Erreur lors de la modification du nom');
    } finally {
      setSavingName(false);
    }
  };

  const handleSaveEmail = async () => {
    const trimmed = emailValue.trim();
    if (!trimmed || trimmed === user.email) { setEmailValue(user.email); return; }
    setError(null);
    setSavingEmail(true);
    try {
      const result = await userApi.updateProfile({ email: trimmed });
      updateUser({
        email: result.email,
        ...(result.emailVerified !== undefined && { emailVerified: result.emailVerified }),
      });
      if (result.tokens) updateTokens(result.tokens.accessToken, result.tokens.refreshToken);
    } catch (err: any) {
      setError(err.message || 'Erreur lors de la modification de l\'email');
    } finally {
      setSavingEmail(false);
    }
  };

  // Compte créé par Google sans mot de passe : « Définir » sans ancien mot de passe (undefined = session antérieure, a un mot de passe)
  const hasPassword = user.hasPassword !== false;

  const handleChangePassword = async () => {
    if ((hasPassword && !currentPassword) || newPassword.length < 8) return;
    setError(null);
    setPasswordSuccess(false);
    setSavingPassword(true);
    try {
      await userApi.changePassword(hasPassword ? { currentPassword, newPassword } : { newPassword });
      if (!hasPassword) updateUser({ hasPassword: true });
      setPasswordSuccess(true);
      setCurrentPassword('');
      setNewPassword('');
      setTimeout(() => { setEditingPassword(false); setPasswordSuccess(false); }, 1500);
    } catch (err: any) {
      setError(err.message || 'Erreur lors du changement de mot de passe');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleDelete = async () => {
    setError(null);
    setUploading(true);
    try {
      await userApi.deleteAvatar();
      updateUser({ avatarUrl: undefined });
    } catch (err: any) {
      setError(err.message || 'Erreur lors de la suppression');
    } finally {
      setUploading(false);
    }
  };

  const themeOptions: { value: 'light' | 'dark'; label: string; icon: typeof Sun }[] = [
    { value: 'light', label: 'Clair', icon: Sun },
    { value: 'dark', label: 'Sombre', icon: Moon },
  ];

  const avatarSrc = user.avatarUrl || null;
  const isAdmin = user.globalRole === 'ADMIN';
  const tabs = PROFILE_TABS.filter((tab) => !tab.adminOnly || isAdmin);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Profil utilisateur" size="large" devName="UserProfileModal">
      <div className="flex flex-col flex-1 min-h-0 gap-4">
        <div className="flex justify-end -mt-2"><PageHelpButton pageKey="profile" /></div>
        <div className="flex items-center gap-3 p-3 bg-muted rounded-lg flex-shrink-0">
          <div className="relative group" data-help-zone="profile:avatar">
            <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center overflow-hidden">
              {avatarSrc ? (
                <img src={avatarSrc} alt={user.name} className="w-full h-full object-cover" />
              ) : (
                <User className="w-8 h-8 text-primary" />
              )}
              {uploading && (
                <div className="absolute inset-0 bg-black/50 rounded-full flex items-center justify-center">
                  <Loader2 className="w-6 h-6 text-white animate-spin" />
                </div>
              )}
            </div>
            <HelpHint text={pageHint('profile', 'avatarChange')} className="absolute -bottom-1 -right-1">
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="w-7 h-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center hover:bg-primary/90 transition-colors shadow-sm"
                aria-label="Changer l'avatar"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
            </HelpHint>
            <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={handleUpload} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1" data-help-zone="profile:nom">
              <input
                type="text"
                value={nameValue}
                onChange={(e) => setNameValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveName();
                  if (e.key === 'Escape') { setNameValue(user.name); (e.target as HTMLInputElement).blur(); }
                }}
                onBlur={handleSaveName}
                disabled={savingName}
                className="flex-1 min-w-0 px-2 py-1 text-lg font-medium border border-transparent rounded-md bg-transparent hover:border-border focus:border-border focus:bg-background focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
              />
              {savingName && <Loader2 className="w-4 h-4 animate-spin text-primary" />}
            </div>
            <p className="text-sm text-muted-foreground">{ROLE_LABELS[user.globalRole] || user.globalRole}</p>
            {user.avatarUrl && (
              <HelpHint text={pageHint('profile', 'avatarDelete')} className="inline-flex mt-1">
                <button onClick={handleDelete} disabled={uploading} className="text-xs text-destructive hover:underline flex items-center gap-1">
                  <Trash2 className="w-3 h-3" />Supprimer l'avatar
                </button>
              </HelpHint>
            )}
          </div>
          <HelpHint text={pageHint('profile', 'logout')} className="flex-shrink-0">
            <button onClick={handleLogout} data-help-zone="profile:deconnexion" className="flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium bg-red-600 text-white hover:bg-red-700 transition-colors">
              <LogOut className="w-4 h-4" />Déconnexion
            </button>
          </HelpHint>
        </div>

        {error && <div className="text-sm text-destructive bg-destructive/10 p-2 rounded-md flex-shrink-0">{error}</div>}

        <div className="flex gap-1 border-b border-border overflow-x-auto flex-shrink-0" role="tablist">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              role="tab"
              aria-selected={activeTab === tab.id}
              data-tour={`profile-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${
                activeTab === tab.id
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto space-y-6 pr-1" role="tabpanel">
        {activeTab === 'account' && (<>
        <div className="space-y-3">
          <div data-help-zone="profile:email">
          <div className="flex items-center gap-3 text-sm">
            <Mail className="w-4 h-4 text-muted-foreground flex-shrink-0" />
            <div className="flex items-center gap-1 flex-1 min-w-0">
              <input
                type="email"
                value={emailValue}
                onChange={(e) => setEmailValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveEmail();
                  if (e.key === 'Escape') { setEmailValue(user.email); (e.target as HTMLInputElement).blur(); }
                }}
                onBlur={handleSaveEmail}
                disabled={savingEmail}
                className="flex-1 min-w-0 px-2 py-0.5 text-sm border border-transparent rounded-md bg-transparent hover:border-border focus:border-border focus:bg-background focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
              />
              {savingEmail && <Loader2 className="w-3.5 h-3.5 animate-spin text-primary flex-shrink-0" />}
              {user.emailVerified ? (
                <span className="text-xs text-green-600 dark:text-green-400 flex items-center gap-0.5 flex-shrink-0" title="Email vérifié"><CheckCircle className="w-3 h-3" /></span>
              ) : (
                <span className="text-xs text-amber-600 dark:text-amber-400 flex-shrink-0" title="Email non vérifié">Non vérifié</span>
              )}
            </div>
          </div>
          <FieldHelp page="profile" field="email" className="text-xs text-muted-foreground mt-1 ml-7" />
          </div>

          <div className="flex items-center gap-3 text-sm" data-help-zone="profile:motdepasse">
            <Lock className="w-4 h-4 text-muted-foreground flex-shrink-0" />
            {editingPassword ? (
              <div className="flex-1 space-y-2">
                {hasPassword && (
                  <input type="password" placeholder="Mot de passe actuel" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} disabled={savingPassword} className="w-full px-2 py-1 text-sm border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
                )}
                <input
                  type="password"
                  placeholder="Nouveau mot de passe (min. 8 car.)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleChangePassword();
                    if (e.key === 'Escape') { setEditingPassword(false); setCurrentPassword(''); setNewPassword(''); }
                  }}
                  disabled={savingPassword}
                  className="w-full px-2 py-1 text-sm border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-primary"
                />
                <div className="flex items-center gap-2">
                  <HelpHint text={pageHint('profile', hasPassword ? 'passwordSave' : 'passwordSet')} className="inline-flex">
                    <button onClick={handleChangePassword} disabled={savingPassword || (hasPassword && !currentPassword) || newPassword.length < 8} className="px-3 py-1 text-xs bg-primary text-primary-foreground rounded-md hover:bg-primary/90 disabled:opacity-50 flex items-center gap-1">
                      {savingPassword ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}Valider
                    </button>
                  </HelpHint>
                  <button onClick={() => { setEditingPassword(false); setCurrentPassword(''); setNewPassword(''); }} disabled={savingPassword} className="px-3 py-1 text-xs text-muted-foreground hover:bg-accent rounded-md">Annuler</button>
                  {passwordSuccess && <span className="text-xs text-green-600">{hasPassword ? 'Mot de passe modifié' : 'Mot de passe défini'}</span>}
                </div>
              </div>
            ) : hasPassword ? (
              <button onClick={() => setEditingPassword(true)} className="text-sm text-primary hover:underline">Changer le mot de passe</button>
            ) : (
              <div className="min-w-0">
                <button onClick={() => setEditingPassword(true)} className="text-sm text-primary hover:underline">Définir un mot de passe</button>
                <FieldHelp page="profile" field="passwordSet" className="text-xs text-muted-foreground mt-0.5" />
              </div>
            )}
          </div>

          <div className="space-y-3" data-help-zone="profile:role">
          <div className="flex items-center gap-3 text-sm">
            <Shield className="w-4 h-4 text-muted-foreground" />
            <span className="text-muted-foreground">Rôle :</span>
            <span className="font-medium">{ROLE_LABELS[user.globalRole] || user.globalRole}</span>
          </div>

          <div className="flex items-center gap-3 text-sm">
            <Hash className="w-4 h-4 text-muted-foreground" />
            <span className="text-muted-foreground">ID :</span>
            <span className="font-mono text-xs bg-muted px-2 py-1 rounded">{user.id}</span>
          </div>
          </div>
        </div>

        <div className="pt-4 border-t border-border" data-help-zone="profile:claude"><PersonalTokensSection /></div>
        </>)}

        {activeTab === 'communities' && (
        <div data-help-zone="profile:communautes">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-muted-foreground" />
            <span className="text-sm font-medium">Communautés</span>
          </div>
          <FieldHelp page="profile" field="communities" className="text-xs text-muted-foreground mt-1 mb-3" />
          {communities && communities.length > 0 ? (
            <div className="space-y-2">
              {communities.map((community) => (
                <div key={community.id} className="flex items-center justify-between p-2 bg-muted rounded-md text-sm">
                  <span>{community.name}</span>
                  <span className="text-xs text-muted-foreground">{community.role ? (COMMUNITY_ROLE_LABELS[community.role] || community.role) : ''}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Aucune communauté</p>
          )}
        </div>
        )}

        {activeTab === 'preferences' && (<>
        <div data-help-zone="profile:theme">
          <span className="text-sm font-medium" data-tour="profile-theme">Thème</span>
          <div className="flex gap-2 mt-2">
            {themeOptions.map(({ value, label, icon: Icon }) => (
              <button key={value} onClick={() => setTheme(value)} className={`flex items-center gap-2 px-3 py-2 rounded-md text-sm transition-colors ${theme === value ? 'bg-primary text-primary-foreground' : 'bg-muted hover:bg-accent'}`}>
                <Icon className="w-4 h-4" />{label}
              </button>
            ))}
          </div>
        </div>

        <div className="pt-4 border-t border-border" data-help-zone="profile:tutoriels">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm font-medium">Tutoriels</span>
            </div>
            <HelpHint text={pageHint('profile', 'tutorialsReset')} className="inline-flex">
            <button
              data-tour="profile-tutorials"
              onClick={() => {
                const keys = Object.keys(localStorage).filter(k => k.startsWith('spok-onboarding') || k.startsWith('spok-view-tour') || k.startsWith('spok-page-tour') || k.startsWith('spok-dashboard-tour'));
                keys.forEach(k => localStorage.removeItem(k));
                // Le tutoriel d'accueil est suivi par compte : sa proposition reviendra à la prochaine visite
                userApi.updateHelpState({ onboardingDone: false }).catch(() => {});
                alert(`${keys.length} tutoriel(s) réinitialisé(s). Ils se relanceront à la prochaine visite.`);
              }}
              className="text-xs px-2 py-1 rounded bg-muted hover:bg-accent transition-colors"
            >
              Réinitialiser tous les tutoriels
            </button>
            </HelpHint>
          </div>
        </div>
        </>)}

        {activeTab === 'notifications' && (
          <div data-help-zone="profile:notifications"><NotificationPreferencesSection /></div>
        )}

        {activeTab === 'admin' && isAdmin && (
          <div className="space-y-2" data-help-zone="profile:administration">
            <AdminModeToggle />
            <DevModeToggle />
            <DevDbStatus />
          </div>
        )}
        </div>
      </div>
    </Modal>
  );
}

// =============================================================================
// Préférences de notifications
// =============================================================================

const NOTIF_TYPE_LABELS: Record<NotificationType, string> = {
  INVITATION: 'Invitations',
  ASSIGNMENT: 'Assignations',
  CONTRIBUTION: 'Contributions',
  MENTION: 'Mentions',
  EMAIL_VERIFICATION: 'Vérification email',
  NEW_USER: 'Nouveaux utilisateurs',
  AUDIT_ALERT: 'Alertes audit',
  MCP_ACCESS_REQUEST: "Demandes d'accès Claude (MCP)",
  MCP_ACCESS_DENIED: "Tentatives d'accès Claude refusées",
};

const CHANNEL_OPTIONS: { value: NotificationChannel; label: string }[] = [
  { value: 'all', label: 'App + Email' },
  { value: 'in_app', label: 'App seule' },
  { value: 'none', label: 'Désactivé' },
];

function NotificationPreferencesSection() {
  const queryClient = useQueryClient();

  const { data: prefs } = useQuery({
    queryKey: ['notification-preferences'],
    queryFn: userApi.getNotificationPreferences,
  });

  const mutation = useMutation({
    mutationFn: userApi.updateNotificationPreferences,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notification-preferences'] }),
  });

  if (!prefs) return null;

  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <Bell className="w-4 h-4 text-muted-foreground" />
        <span className="text-sm font-medium">Notifications</span>
      </div>
      <div className="space-y-2">
        {(Object.keys(NOTIF_TYPE_LABELS) as NotificationType[]).map((type) => (
          <div key={type} className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">{NOTIF_TYPE_LABELS[type]}</span>
            <div className="flex gap-1">
              {CHANNEL_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => mutation.mutate({ [type]: opt.value })}
                  className={`px-2 py-0.5 rounded text-xs transition-colors ${(prefs as any)[type] === opt.value ? 'bg-primary text-primary-foreground' : 'bg-muted hover:bg-accent'}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
