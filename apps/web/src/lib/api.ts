/*
 * Client API REST : fetch typé + gestion des tokens (refresh proactif < 1 min et retry sur 401 —
 * ne pas simplifier, cf. zones fragiles CLAUDE.md) + tous les endpoints groupés par domaine.
 * 401 sans session (visiteur anonyme) : simple ApiError, jamais d'expiration forcée (hasSession).
 * Plusieurs onglets partagent les jetons (localStorage) : refresh sérialisé entre onglets (verrou Web Locks), un
 * onglet reprend les jetons renouvelés par un autre, et une déconnexion dans un onglet déconnecte les autres
 * (écouteur `storage`). Un onglet qui se croit connecté sans jeton n'appelle jamais l'API en anonyme : il tente
 * le refresh puis expire (bug cmx4ge1c201tkyzo5seoqsfzi, 2026-12-02, règle session-shared-tabs).
 * Uploads de fichiers : toujours via uploadFile (passe par fetchApi → header admin + refresh).
 * liveSessionsApi + getValidAccessToken / LIVE_API_URL : séances live (le flux SSE est dans lib/liveStream.ts).
 * spaceAiApi : actions IA sur un espace (résumé par Mistral AI) — appelée par components/AiSummaryButton.tsx.
 * processApi : canevas d'un élément Process (via hooks/useProcessCanvas, pas d'appel direct dans les vues).
 * questionsApi : question (type QUESTION) — via hooks/useQuestion, pas d'appel direct dans les composants.
 * itemContentsApi : contenus d'un élément (images, fichiers, liens, schémas) — via hooks/useItemContents.
 * itemsApi.links : liens d'un item pour la vue Loupe (via hooks/useItemLinks, pas d'appel direct dans les vues).
 * adminApi.tags : tags globaux et doublons de tags (page /admin/tags, AdminTag).
 * itemsApi.location : espace d'un élément par son identifiant, pour le lien court /items/:id (ItemLinkPage).
 * itemsApi.bulkTags : ajout / retrait de tags sur plusieurs éléments (vue Tags, via useSpaceActions.handleBulkTags).
 * communityGroupsApi : groupes personnels de communautés — via hooks/useCommunityGroups.
 * searchApi.advanced : totaux typés par le registre des catégories de recherche (SearchCategory, @spok/shared).
 */
import type {
  SearchCategory,
  DescriptionSplitRequest,
  ItemContent,
  ItemSecretSummary,
  ItemSecretRevealed,
  ItemSecretVisibility,
  AuthResponse,
  LoginInput,
  RegisterInput,
  ThemePreference,
  UpdatePreferencesInput,
  SpaceWithRole,
  CreateSpaceInput,
  Item,
  ItemWithRelations,
  CreateItemInput,
  UpdateItemInput,
  Tag,
  CreateTagInput,
  PaginatedResponse,
  ItemFilterParams,
  SpaceMember,
  CreateRelationInput,
  AdminUser,
  AdminUserDetail,
  AccessTreeNode,
  CreateUserInput,
  UpdateUserInput,
  GlobalRole,
  Role,
  SpaceReferentiels,
  ReferentielsResponse,
  AuditLog,
  AuditLogFilters,
  AuditLogListResponse,
  Community,
  CommunityWithRole,
  CommunityMember,
  CreateCommunityInput,
  UpdateCommunityInput,
  InviteCommunityMemberInput,
  AdminCommunity,
  AdminCommunityDetail,
  CommunityEmailSummary,
  CommunityEmailDetail,
  CommunityRole,
  ContributionWithAuthor,
  CreateContributionInput,
  UpdateContributionInput,
  SunburstNode,
  Notification,
  NotificationPreferences,
  Invitation,
  HorizonBucket,
  ItemTemplate,
  ItemTemplateNode,
  AssignmentReceipt,
  LiveSessionState,
  LiveSessionSummary,
  LiveSessionEntry,
  LiveDisplayedItem,
  LiveAgendaItem,
  LivePendingChild,
  LiveAgendaSource,
  LivePrivateNotes,
  LiveSessionOngoing,
  LiveInvitee,
  LiveInviteCandidate,
  ArticleView,
  ProcessCanvasView,
  ArticleCandidate,
  ArticleBatchSource,
  ArticleBatchPreview,
  ArticleBrowseSpace,
  ArticleBrowseItem,
  ArticleBlockView,
  ArticleLayoutEntry,
  QuestionView,
  QuestionOptionsInput,
  QuestionOutcomeInput,
} from '@spok/shared';
import { useAuthStore } from '../stores/auth';

// API URL is injected at build time via VITE_API_URL environment variable
const API_URL = import.meta.env.VITE_API_URL || '/api';

class ApiError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public details?: unknown,
    public code?: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/**
 * Messages d'erreur explicites selon le code HTTP
 */
const HTTP_ERROR_MESSAGES: Record<number, string> = {
  400: 'Requête invalide. Vérifiez les données envoyées.',
  401: 'Non authentifié. Veuillez vous connecter.',
  403: 'Accès refusé. Vous n\'avez pas les permissions nécessaires.',
  404: 'Ressource non trouvée.',
  409: 'Conflit. Cette ressource existe déjà.',
  422: 'Données invalides. Vérifiez le format des champs.',
  429: 'Trop de requêtes. Veuillez patienter avant de réessayer.',
  500: 'Erreur serveur. Veuillez réessayer plus tard.',
  502: 'Le serveur API est inaccessible. Vérifiez qu\'il est démarré.',
  503: 'Service temporairement indisponible. Veuillez réessayer.',
  504: 'Le serveur API ne répond pas. Vérifiez la connexion.',
};

/**
 * Vérifie si la réponse est du JSON valide
 */
function isJsonResponse(response: Response): boolean {
  const contentType = response.headers.get('content-type');
  return contentType !== null && contentType.includes('application/json');
}

/**
 * Decode JWT payload without external lib (no signature verification needed client-side)
 */
function decodeJwtExp(token: string): number | null {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    return typeof payload.exp === 'number' ? payload.exp : null;
  } catch {
    return null;
  }
}

/**
 * Check if access token is expired or expires within `marginSec` seconds
 */
function isTokenExpired(marginSec = 30): boolean {
  const token = localStorage.getItem('accessToken');
  if (!token) return true;
  const exp = decodeJwtExp(token);
  if (!exp) return true;
  return Date.now() / 1000 > exp - marginSec;
}

let refreshPromise: Promise<boolean> | null = null;

/** État d'auth rangé dans le stockage partagé par tous les onglets (clé du store persisté). */
function storedAuthState(): { refreshToken?: string | null; user?: { id?: string } | null } | null {
  try {
    return JSON.parse(localStorage.getItem('auth-storage') || '{}')?.state ?? null;
  } catch {
    return null;
  }
}

/**
 * Contrôle de session à la reprise (onglet visible, fenêtre au premier plan, réseau revenu) : la sortie de
 * veille ne déclenche pas toujours visibilitychange (onglet resté visible), d'où focus et online aussi.
 */
function checkSessionOnResume() {
  if (document.visibilityState !== 'visible') return;
  const authenticated = useAuthStore.getState().isAuthenticated;
  if (!localStorage.getItem('accessToken') && !authenticated) return; // visiteur anonyme
  if (!isTokenExpired(60)) return; // still valid for > 60s, skip

  if (!refreshPromise) {
    refreshPromise = tryRefreshToken().finally(() => { refreshPromise = null; });
  }
  refreshPromise.then(ok => {
    if (!ok) clearAuth();
  });
}
document.addEventListener('visibilitychange', checkSessionOnResume);
window.addEventListener('focus', checkSessionOnResume);
window.addEventListener('online', checkSessionOnResume);

/**
 * Un autre onglet a changé les jetons partagés : déconnexion → on se déconnecte aussi ; renouvellement → on
 * reprend les nouveaux jetons en mémoire ; autre utilisateur connecté → rechargement (repart du stockage).
 */
window.addEventListener('storage', (event) => {
  if (event.key !== 'auth-storage' && event.key !== null) return; // null = localStorage.clear()
  const state = useAuthStore.getState();
  if (!state.isAuthenticated) return;
  const stored = storedAuthState();
  if (!stored?.refreshToken) {
    clearAuth();
    return;
  }
  if (stored.user?.id && state.user?.id && stored.user.id !== state.user.id) {
    window.location.reload();
    return;
  }
  adoptStoredTokens();
});

/** Recopie en mémoire les jetons rangés par un autre onglet. Retourne false s'il n'y en a pas. */
function adoptStoredTokens(): boolean {
  const accessToken = localStorage.getItem('accessToken');
  const refreshToken = storedAuthState()?.refreshToken;
  if (!accessToken || !refreshToken) return false;
  const state = useAuthStore.getState();
  if (state.accessToken !== accessToken || state.refreshToken !== refreshToken) {
    state.updateTokens(accessToken, refreshToken);
  }
  return true;
}

/**
 * Rafraîchit les jetons. Sérialisé entre onglets par un verrou (Web Locks) : le jeton de rafraîchissement est à
 * usage unique côté API, deux onglets qui l'envoient en même temps feraient échouer le second. Si un autre
 * onglet l'a renouvelé entre-temps, on reprend ses jetons au lieu d'en redemander.
 */
async function tryRefreshToken(): Promise<boolean> {
  const expected = storedAuthState()?.refreshToken;
  if (!expected) return false;
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (!locks) return refreshWith(expected);
  try {
    return await locks.request('spok-auth-refresh', () => refreshWith(expected));
  } catch {
    return refreshWith(expected);
  }
}

async function refreshWith(expected: string): Promise<boolean> {
  const authStorage = localStorage.getItem('auth-storage');
  if (!authStorage) return false;

  try {
    const { state } = JSON.parse(authStorage);
    const refreshToken = state?.refreshToken;
    if (!refreshToken) return false;
    if (refreshToken !== expected) return adoptStoredTokens(); // renouvelé par un autre onglet

    const response = await fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });

    if (!response.ok) {
      // Refusé parce qu'un autre onglet (sans verrou) l'a consommé entre-temps : on reprend ses jetons
      const current = storedAuthState()?.refreshToken;
      if (current && current !== expected) return adoptStoredTokens();
      return false;
    }

    const data = await response.json();
    const newAccessToken = data.tokens.accessToken;
    const newRefreshToken = data.tokens.refreshToken;

    // Update localStorage + Zustand store in memory
    localStorage.setItem('accessToken', newAccessToken);
    const newState = {
      ...state,
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
    };
    localStorage.setItem('auth-storage', JSON.stringify({ state: newState }));
    useAuthStore.getState().updateTokens(newAccessToken, newRefreshToken);

    return true;
  } catch {
    return false;
  }
}

/**
 * Une session existe-t-elle (jeton d'accès ou de rafraîchissement) ? Sans session, un 401 n'est pas une
 * expiration : un visiteur anonyme qui touche une route réservée reçoit une simple erreur, sans
 * clearAuth ni auth:logout (sinon renvoi vers /login depuis une page publique — bug 2026-10-21).
 */
function hasSession(accessToken: string | null): boolean {
  if (accessToken) return true;
  try {
    return !!JSON.parse(localStorage.getItem('auth-storage') || '{}')?.state?.refreshToken;
  } catch {
    return false;
  }
}

let isLoggingOut = false;
function clearAuth() {
  if (isLoggingOut) return; // prevent re-entrant logout loop
  isLoggingOut = true;
  localStorage.removeItem('accessToken');
  localStorage.removeItem('auth-storage');
  // Dispatch event to notify the app to logout
  window.dispatchEvent(new CustomEvent('auth:logout'));
  // Reset flag after a tick to allow future logouts (e.g. after re-login)
  setTimeout(() => { isLoggingOut = false; }, 100);
}

/** En-tête X-Admin-Mode quand un admin global a activé le mode admin — pour tout appel hors fetchApi (flux SSE des
 *  séances, liveStream.ts). L'API relit le rôle en base : l'en-tête seul ne donne aucun droit. */
export function adminModeHeaders(): Record<string, string> {
  const { user } = useAuthStore.getState();
  return user?.globalRole === 'ADMIN' && localStorage.getItem('spok-admin-mode') === 'true' ? { 'X-Admin-Mode': 'true' } : {};
}

async function fetchApi<T>(
  endpoint: string,
  options: RequestInit = {},
  isRetry = false
): Promise<T> {
  let token = localStorage.getItem('accessToken');
  // Onglet qui se croit connecté sans jeton (effacé par un autre onglet) : jamais d'appel anonyme silencieux
  const lostToken = !token && useAuthStore.getState().isAuthenticated && !endpoint.startsWith('/auth/');

  // Proactive token refresh: if token exists but is expired, refresh BEFORE making the request
  if ((token || lostToken) && isTokenExpired(30) && !isRetry && !endpoint.startsWith('/auth/refresh')) {
    if (!refreshPromise) {
      refreshPromise = tryRefreshToken().finally(() => { refreshPromise = null; });
    }
    const refreshed = await refreshPromise;
    if (refreshed) {
      token = localStorage.getItem('accessToken');
    } else {
      clearAuth();
      throw new ApiError(401, 'Session expirée. Veuillez vous reconnecter.', undefined, 'SESSION_EXPIRED');
    }
  }

  const headers: Record<string, string> = {
    ...((options.headers as Record<string, string>) || {}),
  };

  // Only set Content-Type: application/json when there is a body
  // (FormData : le navigateur pose lui-même le multipart avec sa boundary)
  if (options.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  // Send admin mode header when the toggle is active
  Object.assign(headers, adminModeHeaders());

  let response: Response;

  try {
    response = await fetch(`${API_URL}${endpoint}`, {
      ...options,
      headers,
    });
  } catch (networkError) {
    // Erreur réseau (pas de connexion, DNS, etc.)
    const message = `Impossible de contacter le serveur API (${API_URL}). ` +
      'Vérifiez que le serveur est démarré et accessible.';
    throw new ApiError(0, message, { originalError: String(networkError) }, 'NETWORK_ERROR');
  }

  if (!response.ok) {
    // Handle 401 Unauthorized - try to refresh token (only when a session exists, cf. hasSession)
    if (response.status === 401 && !isRetry && hasSession(token) && !endpoint.startsWith('/auth/login') && !endpoint.startsWith('/auth/refresh') && !endpoint.startsWith('/auth/register')) {
      // Coalesce concurrent refresh attempts into a single promise
      if (!refreshPromise) {
        refreshPromise = tryRefreshToken().finally(() => {
          refreshPromise = null;
        });
      }

      const refreshed = await refreshPromise;

      if (refreshed) {
        // Retry the original request with new token
        return fetchApi<T>(endpoint, options, true);
      } else {
        // Refresh failed, clear auth (ProtectedRoute will redirect)
        clearAuth();
        throw new ApiError(401, 'Session expirée. Veuillez vous reconnecter.', undefined, 'SESSION_EXPIRED');
      }
    }

    // Vérifier si la réponse est du JSON
    if (!isJsonResponse(response)) {
      // La réponse n'est pas du JSON - probablement le mauvais serveur (frontend au lieu de l'API)
      const text = await response.text().catch(() => '');
      const isHtmlResponse = text.includes('<!DOCTYPE html>') || text.includes('<html');

      if (isHtmlResponse) {
        const message = `L'API n'est pas accessible sur ${API_URL}. ` +
          'Le port semble être occupé par un autre service (probablement le frontend). ' +
          'Vérifiez que l\'API est bien démarrée sur le bon port.';
        throw new ApiError(response.status, message, { receivedHtml: true }, 'WRONG_SERVER');
      }

      const defaultMessage = HTTP_ERROR_MESSAGES[response.status] ||
        `Erreur ${response.status}: ${response.statusText}`;
      throw new ApiError(response.status, defaultMessage, { rawResponse: text });
    }

    // Parser l'erreur JSON du serveur
    const error = await response.json().catch(() => ({}));

    // Construire un message explicite
    let message = error.message || error.error || HTTP_ERROR_MESSAGES[response.status];

    // Ajouter des détails si disponibles
    if (error.details && typeof error.details === 'string') {
      message = `${message} (${error.details})`;
    }

    // Ajouter le champ en erreur pour les erreurs de validation
    if (error.field) {
      message = `${message} [Champ: ${error.field}]`;
    }

    throw new ApiError(
      response.status,
      message || `Erreur ${response.status}`,
      error,
      error.code
    );
  }

  // 204 No Content (DELETE) : pas de corps à parser
  if (response.status === 204) {
    return undefined as T;
  }

  // Vérifier que la réponse réussie est bien du JSON
  if (!isJsonResponse(response)) {
    const text = await response.text().catch(() => '');
    if (text.includes('<!DOCTYPE html>') || text.includes('<html')) {
      throw new ApiError(
        200,
        `L'API a retourné une page HTML au lieu de JSON. ` +
        `Vérifiez que l'API est bien démarrée sur ${API_URL}.`,
        { receivedHtml: true },
        'WRONG_SERVER'
      );
    }
  }

  return response.json();
}

// Upload multipart d'un fichier (champ "file") via fetchApi : hérite du header X-Admin-Mode
// et du refresh sur 401. Ne pas réécrire un fetch direct pour les uploads (403 en mode admin).
function uploadFile<T>(endpoint: string, file: File): Promise<T> {
  const formData = new FormData();
  formData.append('file', file);
  return fetchApi<T>(endpoint, { method: 'POST', body: formData });
}

// Auth
export const authApi = {
  register: (data: RegisterInput) =>
    fetchApi<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  login: (data: LoginInput) =>
    fetchApi<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // Connexion Google : identifiant client public (null = non configurée, bouton masqué) puis échange de
  // l'attestation Google contre les jetons SPOK (mêmes jetons que login — compte retrouvé, rattaché ou créé)
  googleConfig: () => fetchApi<{ clientId: string | null }>('/auth/google/config'),

  google: (credential: string) =>
    fetchApi<AuthResponse>('/auth/google', {
      method: 'POST',
      body: JSON.stringify({ credential }),
    }),

  refresh: (refreshToken: string) =>
    fetchApi<{ tokens: { accessToken: string; refreshToken: string } }>('/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    }),

  me: () => fetchApi<{ id: string; email: string; emailVerified: boolean; name: string; globalRole: GlobalRole; themePreference: ThemePreference; avatarUrl?: string; hasPassword?: boolean }>('/auth/me'),

  logout: (refreshToken: string) =>
    fetchApi<{ success: boolean }>('/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    }),

  verifyEmail: (token: string) =>
    fetchApi<{ success: boolean; message: string }>('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),

  resendVerification: () =>
    fetchApi<{ success: boolean; message: string }>('/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify({}),
    }),
};

// User preferences & avatar
export const userApi = {
  getPreferences: () =>
    fetchApi<{ themePreference: ThemePreference }>('/user/preferences'),

  updatePreferences: (data: UpdatePreferencesInput) =>
    fetchApi<{ themePreference: ThemePreference }>('/user/preferences', {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  getHelpState: () =>
    fetchApi<{ onboardingDone: boolean; handled: string[] }>('/user/help-state'),

  updateHelpState: (data: { onboardingDone?: boolean; add?: string[]; remove?: string[] }) =>
    fetchApi<{ onboardingDone: boolean; handled: string[] }>('/user/help-state', {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  updateProfile: (data: { name?: string; email?: string }) =>
    fetchApi<{ name: string; email: string; emailVerified?: boolean; tokens?: { accessToken: string; refreshToken: string } }>('/user/profile', {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  // currentPassword omis = premier mot de passe d'un compte créé par Google
  changePassword: (data: { currentPassword?: string; newPassword: string }) =>
    fetchApi<{ success: boolean }>('/user/password', {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  uploadAvatar: (file: File) => uploadFile<{ avatarUrl: string }>('/user/avatar', file),

  deleteAvatar: () =>
    fetchApi<{ success: boolean }>('/user/avatar', { method: 'DELETE' }),

  getNotificationPreferences: () =>
    fetchApi<NotificationPreferences>('/user/notification-preferences'),

  updateNotificationPreferences: (data: Partial<NotificationPreferences>) =>
    fetchApi<NotificationPreferences>('/user/notification-preferences', {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
};

// User Tasks (global across spaces)
/** Tag vu de l'administration (/admin/tags) : portée global / communauté (space = ancien tag d'espace à migrer) */
export interface AdminTag {
  id: string;
  name: string;
  color: string | null;
  scope: 'global' | 'community' | 'space';
  communityId: string | null;
  communityName: string | null;
  spaceId: string | null;
  spaceName: string | null;
  itemCount: number;
}

export interface GlobalTaskFilters {
  type?: string;
  /** Éléments qui portent au moins un contenu de cette sorte (LINK, IMAGE, FILE, DIAGRAM), quel que soit leur type */
  contentKind?: string;
  status?: string;
  priority?: string;
  spaceId?: string;
  communityId?: string;
  search?: string;
  dueDateFrom?: string;
  dueDateTo?: string;
  noDueDate?: boolean;
  assignedToMe?: boolean;
  myTasks?: boolean;
  updatedAfter?: string;
  sortBy?: 'dueDate' | 'status' | 'spaceName' | 'assignedToName' | 'createdAt' | 'updatedAt' | 'priority' | 'title';
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export interface GlobalTask {
  id: string;
  title: string;
  type: string;
  status: string | null;
  priority: number | null;
  dueDate: string | null;
  startDate: string | null;
  endDate: string | null;
  manualHorizon: HorizonBucket | null;
  horizonSetAt: string | null;
  createdAt: string;
  updatedAt: string;
  spaceId: string;
  createdById: string;
  assignedToId: string | null;
  parentId: string | null;
  description: string | null;
  url: string | null;
  spaceName: string;
  spaceParentId: string | null;
  communityId: string | null;
  communityName: string | null;
  createdByName: string;
  assignedToName: string | null;
  /** Accusé de lecture à l'assignation : null = pas d'indicateur ; seenAt null = pas encore vu */
  assignmentReceipt: AssignmentReceipt;
  space: { id: string; name: string };
  createdBy: { id: string; name: string };
  assignedTo: { id: string; name: string } | null;
  parent: { id: string; title: string } | null;
  tags: { id: string; name: string; color: string | null }[];
}

export interface PersonalToken {
  id: string;
  name: string;
  tokenPrefix: string;
  scope: 'read' | 'write';
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

/** Jetons personnels (MCP distant). Le jeton en clair n'est présent que dans la réponse de create. */
export const personalTokensApi = {
  list: () => fetchApi<PersonalToken[]>('/user/tokens'),
  create: (data: { name: string; scope: 'read' | 'write'; expiresInDays: 30 | 90 | 365 | null }) =>
    fetchApi<PersonalToken & { token: string }>('/user/tokens', { method: 'POST', body: JSON.stringify(data) }),
  revoke: (id: string) => fetchApi<void>(`/user/tokens/${id}`, { method: 'DELETE' }),
  /** Droit d'utiliser le MCP (accordé par un admin ; viaAdminRole = admin global, toujours accordé). */
  mcpAccess: () =>
    fetchApi<{ granted: boolean; grantedAt: string | null; requestedAt: string | null; viaAdminRole: boolean }>('/user/mcp-access'),
  requestMcpAccess: () => fetchApi<{ requestedAt: string }>('/user/mcp-access/request', { method: 'POST' }),
};

/** URL publique du serveur MCP distant (absolue, à coller dans la config Claude de l'utilisateur). */
export function getMcpServerUrl(): string {
  const base = API_URL.startsWith('http') ? API_URL : `${window.location.origin}${API_URL}`;
  return `${base.replace(/\/$/, '')}/mcp`;
}

export const userTasksApi = {
  list: (params?: GlobalTaskFilters) => {
    const sp = new URLSearchParams();
    if (params?.type) sp.set('type', params.type);
    if (params?.contentKind) sp.set('contentKind', params.contentKind);
    if (params?.status) sp.set('status', params.status);
    if (params?.priority) sp.set('priority', params.priority);
    if (params?.spaceId) sp.set('spaceId', params.spaceId);
    if (params?.communityId) sp.set('communityId', params.communityId);
    if (params?.search) sp.set('search', params.search);
    if (params?.dueDateFrom) sp.set('dueDateFrom', params.dueDateFrom);
    if (params?.dueDateTo) sp.set('dueDateTo', params.dueDateTo);
    if (params?.noDueDate) sp.set('noDueDate', 'true');
    if (params?.assignedToMe) sp.set('assignedToMe', 'true');
    if (params?.myTasks) sp.set('myTasks', 'true');
    if (params?.updatedAfter) sp.set('updatedAfter', params.updatedAfter);
    if (params?.sortBy) sp.set('sortBy', params.sortBy);
    if (params?.sortDir) sp.set('sortDir', params.sortDir);
    if (params?.page) sp.set('page', params.page.toString());
    if (params?.pageSize) sp.set('pageSize', params.pageSize.toString());
    const query = sp.toString();
    return fetchApi<PaginatedResponse<GlobalTask>>(`/user/tasks${query ? `?${query}` : ''}`);
  },
};

// --- Ma journée (/today) ---
export interface CalendarFeedDto {
  id: string; name: string; url: string; color: string; enabled: boolean;
  lastFetchedAt: string | null; lastError: string | null;
}
export interface AgendaEventSource {
  kind: 'feed' | 'spok';
  feedId?: string; name?: string; color?: string;
  spaceId?: string; spaceName?: string;
}
export interface AgendaEvent {
  id: string; title: string; start: string; end: string | null; allDay: boolean;
  location?: string; source: AgendaEventSource;
}
export interface DayPlanItemDto {
  id: string; title: string; type: string; status: string | null; priority: number | null;
  dueDate: string | null; spaceId: string; space: { id: string; name: string };
}
export interface DayPlanEntryDto {
  id: string; date: string; itemId: string; position: number; source: 'auto' | 'manual';
  plannedStart: string | null; plannedDuration: number | null;
  item: DayPlanItemDto;
}
export interface AgendaResponse {
  events: AgendaEvent[];
  feedErrors: { feedId: string; name: string }[];
  plan: DayPlanEntryDto[];
  suggestions: DayPlanItemDto[];
}

/** Filtres appliqués aux suggestions de l'agenda (sous-ensemble de GlobalTaskFilters). */
export interface AgendaFilters {
  type?: string;
  spaceId?: string;
  communityId?: string;
  status?: string;
  priority?: string;
  search?: string;
}

export const agendaApi = {
  get: (date: string, from: string, to: string, filters?: AgendaFilters) => {
    const sp = new URLSearchParams({ date, from, to });
    if (filters?.type) sp.set('type', filters.type);
    if (filters?.spaceId) sp.set('spaceId', filters.spaceId);
    if (filters?.communityId) sp.set('communityId', filters.communityId);
    if (filters?.status) sp.set('status', filters.status);
    if (filters?.priority) sp.set('priority', filters.priority);
    if (filters?.search) sp.set('search', filters.search);
    return fetchApi<AgendaResponse>(`/user/agenda?${sp.toString()}`);
  },
  listFeeds: () => fetchApi<CalendarFeedDto[]>('/user/calendar-feeds'),
  createFeed: (data: { name: string; url: string; color?: string }) =>
    fetchApi<CalendarFeedDto>('/user/calendar-feeds', { method: 'POST', body: JSON.stringify(data) }),
  updateFeed: (id: string, data: Partial<Pick<CalendarFeedDto, 'name' | 'url' | 'color' | 'enabled'>>) =>
    fetchApi<CalendarFeedDto>(`/user/calendar-feeds/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteFeed: (id: string) => fetchApi<void>(`/user/calendar-feeds/${id}`, { method: 'DELETE' }),
  addToPlan: (data: { date: string; itemId: string; source: 'auto' | 'manual'; plannedStart?: string; plannedDuration?: number }) =>
    fetchApi<DayPlanEntryDto>('/user/day-plan', { method: 'POST', body: JSON.stringify(data) }),
  removeFromPlan: (id: string) => fetchApi<void>(`/user/day-plan/${id}`, { method: 'DELETE' }),
  updatePlanEntry: (id: string, data: { position?: number; plannedStart?: string | null; plannedDuration?: number }) =>
    fetchApi<DayPlanEntryDto>(`/user/day-plan/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  createFromEvent: (data: { date: string; title: string; dueDate?: string }) =>
    fetchApi<DayPlanEntryDto>('/user/day-plan/from-event', { method: 'POST', body: JSON.stringify(data) }),
};

/*
 * File d'attente de revue (horizons temporels) : items sans horizon manuel (toTriage)
 * et items en retard de revue (overdue). Consommé par la vue de revue de rattrapage.
 */
export interface ReviewQueueItem {
  id: string; title: string; type: string; status: string | null; priority: number | null;
  manualHorizon: HorizonBucket | null; horizonSetAt: string | null; createdAt: string;
  spaceId: string; space: { id: string; name: string };
}
export interface ReviewQueueResponse { toTriage: ReviewQueueItem[]; overdue: ReviewQueueItem[] }

export const reviewQueueApi = {
  get: () => fetchApi<ReviewQueueResponse>('/user/review-queue'),
};

// Actions IA sur un espace (routes/space-ai.ts, registre shared aiActions.ts) : réponse en Markdown, rien n'est écrit
export const spaceAiApi = {
  run: (spaceId: string, action: import('@spok/shared').AiActionId) =>
    fetchApi<import('@spok/shared').AiActionResult>(`/spaces/${encodeURIComponent(spaceId)}/ai`, { method: 'POST', body: JSON.stringify({ action }) }),
  /** Analyses restantes aujourd'hui (compteur affiché avant de lancer ; ne consomme rien) */
  quota: (spaceId: string) =>
    fetchApi<import('@spok/shared').AiQuotaStatus>(`/spaces/${encodeURIComponent(spaceId)}/ai/quota`),
};

// Spaces
export const spacesApi = {
  list: (communityId?: string, parentId?: string) => {
    const params = new URLSearchParams();
    if (communityId !== undefined) params.set('communityId', communityId);
    if (parentId !== undefined) params.set('parentId', parentId);
    const query = params.toString();
    return fetchApi<SpaceWithRole[]>(`/spaces${query ? `?${query}` : ''}`);
  },

  get: (id: string) => fetchApi<SpaceWithRole & { itemCount: number }>(`/spaces/${id}`),

  create: (data: CreateSpaceInput) =>
    fetchApi<SpaceWithRole>('/spaces', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  update: (id: string, data: { name?: string; communityId?: string | null; parentId?: string | null }) =>
    fetchApi<SpaceWithRole>(`/spaces/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  /** Ordre manuel des frères d'un parent (parentId) ou de la racine d'une communauté (parentId null + communityId) */
  reorder: (data: { parentId: string | null; communityId: string | null; orderedIds: string[] }) =>
    fetchApi<{ order: string[] }>('/spaces/reorder', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  deletePreview: (id: string) =>
    fetchApi<{
      childSpaces: Array<{ id: string; name: string; itemCount: number }>;
      directItemCount: number;
      totalItemCount: number;
      totalContributionCount: number;
    }>(`/spaces/${id}/delete-preview`),

  delete: (id: string, deleteChildren = false) =>
    fetchApi<{ success: boolean }>(`/spaces/${id}${deleteChildren ? '?deleteChildren=true' : ''}`, {
      method: 'DELETE',
    }),

  join: (id: string) =>
    fetchApi<{ success: boolean }>(`/spaces/${id}/join`, {
      method: 'POST',
    }),

  leave: (id: string) =>
    fetchApi<{ success: boolean }>(`/spaces/${id}/leave`, {
      method: 'POST',
    }),

  getMembers: (id: string) => fetchApi<SpaceMember[]>(`/spaces/${id}/members`),

  getAvailableUsers: (id: string) =>
    fetchApi<{ id: string; email: string; name: string }[]>(`/spaces/${id}/available-users`),

  addMember: (id: string, data: { userId: string; role: string }) =>
    fetchApi<SpaceMember>(`/spaces/${id}/members`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  invite: (id: string, data: { email: string; role: string; message?: string }) =>
    fetchApi<Invitation>(`/spaces/${id}/invite`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getInvitations: (id: string) =>
    fetchApi<Invitation[]>(`/spaces/${id}/invitations`),

  removeMember: (id: string, memberId: string) =>
    fetchApi<{ success: boolean }>(`/spaces/${id}/members/${memberId}`, {
      method: 'DELETE',
    }),

  updateMemberRole: (id: string, memberId: string, role: string) =>
    fetchApi<SpaceMember>(`/spaces/${id}/members/${memberId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),

  uploadAvatar: (id: string, file: File) =>
    uploadFile<{ avatarUrl: string }>(`/spaces/${id}/avatar`, file),

  deleteAvatar: (id: string) =>
    fetchApi<{ success: boolean }>(`/spaces/${id}/avatar`, { method: 'DELETE' }),

  uploadCover: (id: string, file: File) =>
    uploadFile<{ coverUrl: string }>(`/spaces/${id}/cover`, file),

  deleteCover: (id: string) =>
    fetchApi<{ success: boolean }>(`/spaces/${id}/cover`, { method: 'DELETE' }),

  transferOwnership: (id: string, targetMemberId: string) =>
    fetchApi<{ success: boolean }>(`/spaces/${id}/transfer-ownership`, {
      method: 'POST',
      body: JSON.stringify({ targetMemberId }),
    }),

  sendEmail: (id: string, data: { subject: string; html: string; recipientIds: string[] }) =>
    fetchApi<{ sent: number; failed: number }>(`/spaces/${id}/send-email`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getFavorites: () =>
    fetchApi<string[]>('/spaces/favorites'),

  addFavorite: (id: string) =>
    fetchApi<{ success: boolean }>(`/spaces/${id}/favorite`, { method: 'POST' }),

  removeFavorite: (id: string) =>
    fetchApi<{ success: boolean }>(`/spaces/${id}/favorite`, { method: 'DELETE' }),
};

// Item Bookmarks
export const bookmarksApi = {
  list: () =>
    fetchApi<(Item & { bookmarkedAt: string; space: { id: string; name: string } })[]>('/user/bookmarks'),

  listIds: () =>
    fetchApi<string[]>('/user/bookmark-ids'),

  add: (itemId: string) =>
    fetchApi<{ success: boolean }>(`/user/bookmarks/${itemId}`, { method: 'POST' }),

  remove: (itemId: string) =>
    fetchApi<{ success: boolean }>(`/user/bookmarks/${itemId}`, { method: 'DELETE' }),
};

// Communities
export const communitiesApi = {
  list: () => fetchApi<CommunityWithRole[]>('/communities'),

  reorder: (communityIds: string[]) =>
    fetchApi<{ success: boolean }>('/communities/reorder', {
      method: 'PUT',
      body: JSON.stringify({ communityIds }),
    }),

  create: (data: CreateCommunityInput) =>
    fetchApi<CommunityWithRole>('/communities', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  get: (id: string) => fetchApi<CommunityWithRole>(`/communities/${id}`),

  update: (id: string, data: UpdateCommunityInput) =>
    fetchApi<CommunityWithRole>(`/communities/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  deletePreview: (id: string) =>
    fetchApi<{
      spaces: Array<{ id: string; name: string; itemCount: number }>;
      totalItemCount: number;
      totalMemberCount: number;
    }>(`/communities/${id}/delete-preview`),

  delete: (id: string, deleteChildren = false) =>
    fetchApi<{ success: boolean }>(`/communities/${id}${deleteChildren ? '?deleteChildren=true' : ''}`, {
      method: 'DELETE',
    }),

  getMembers: (id: string) => fetchApi<CommunityMember[]>(`/communities/${id}/members`),

  getAvailableUsers: (id: string) =>
    fetchApi<{ id: string; email: string; name: string }[]>(`/communities/${id}/available-users`),

  addMember: (id: string, data: { userId: string; role: string }) =>
    fetchApi<CommunityMember>(`/communities/${id}/members`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  invite: (id: string, data: InviteCommunityMemberInput & { message?: string }) =>
    fetchApi<Invitation>(`/communities/${id}/invite`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getInvitations: (id: string) =>
    fetchApi<Invitation[]>(`/communities/${id}/invitations`),

  removeMember: (id: string, memberId: string) =>
    fetchApi<{ success: boolean }>(`/communities/${id}/members/${memberId}`, {
      method: 'DELETE',
    }),

  updateMemberRole: (id: string, memberId: string, role: CommunityRole) =>
    fetchApi<CommunityMember>(`/communities/${id}/members/${memberId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),

  transferOwnership: (id: string, targetMemberId: string) =>
    fetchApi<{ success: boolean }>(`/communities/${id}/transfer-ownership`, {
      method: 'POST',
      body: JSON.stringify({ targetMemberId }),
    }),

  listPublic: () =>
    fetchApi<Array<Community & { memberCount: number; spaceCount: number }>>('/communities/public'),

  join: (id: string) =>
    fetchApi<{ success: boolean }>(`/communities/${id}/join`, {
      method: 'POST',
    }),

  leave: (id: string) =>
    fetchApi<{ success: boolean }>(`/communities/${id}/leave`, {
      method: 'POST',
    }),

  uploadAvatar: (id: string, file: File) =>
    uploadFile<{ avatarUrl: string }>(`/communities/${id}/avatar`, file),

  deleteAvatar: (id: string) =>
    fetchApi<{ success: boolean }>(`/communities/${id}/avatar`, { method: 'DELETE' }),

  uploadCover: (id: string, file: File) =>
    uploadFile<{ coverUrl: string }>(`/communities/${id}/cover`, file),

  deleteCover: (id: string) =>
    fetchApi<{ success: boolean }>(`/communities/${id}/cover`, { method: 'DELETE' }),

  // Community tags
  getTags: (id: string) =>
    fetchApi<Array<Tag & { itemCount: number }>>(`/communities/${id}/tags`),

  createTag: (id: string, data: { name: string; color?: string }) =>
    fetchApi<Tag>(`/communities/${id}/tags`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateTag: (id: string, tagId: string, data: { name?: string; color?: string | null }) =>
    fetchApi<Tag>(`/communities/${id}/tags/${tagId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  deleteTag: (id: string, tagId: string) =>
    fetchApi<{ success: boolean }>(`/communities/${id}/tags/${tagId}`, {
      method: 'DELETE',
    }),

  sendEmail: (id: string, data: { subject: string; html: string; recipientIds: string[] }) =>
    fetchApi<{ sent: number; failed: number }>(`/communities/${id}/send-email`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  listEmails: (id: string) =>
    fetchApi<CommunityEmailSummary[]>(`/communities/${id}/emails`),

  getEmail: (id: string, emailId: string) =>
    fetchApi<CommunityEmailDetail>(`/communities/${id}/emails/${emailId}`),

  resendEmail: (id: string, emailId: string, recipientIds: string[]) =>
    fetchApi<{ sent: number; failed: number }>(`/communities/${id}/emails/${emailId}/resend`, {
      method: 'POST',
      body: JSON.stringify({ recipientIds }),
    }),

  setMuted: (id: string, muted: boolean) =>
    fetchApi<{ muted: boolean }>(`/communities/${id}/mute`, {
      method: 'PATCH',
      body: JSON.stringify({ muted }),
    }),
};

// Canevas (types Process et Schéma) : places et couloirs (routes/item-process.ts) ; place : container / width / height = conteneur d'un Schéma
// Place du canevas d'un Process, désignée par son id (2026-12-09) ; itemId renvoyé par l'API, inutile à l'envoi groupé
type ProcessNodePosition = { id: string; itemId?: string; x: number; y: number; laneId?: string | null };
type ProcessLaneRow = { id: string; itemId: string; position: number; x?: number | null; y?: number | null };

// Article (type ARTICLE) : blocs = références vers des éléments existants (routes/item-article.ts côté API).
// addBlock : ApiError code LESS_VISIBLE (409) → demander confirmation puis renvoyer confirmLessVisible ; DUPLICATE_REFERENCE (409).
// Question (type QUESTION, 2026-11-08) : décompte, options, issue, vote — cf. apps/api/src/routes/item-question.ts
export const questionsApi = {
  get: (spaceId: string, itemId: string) =>
    fetchApi<QuestionView>(`/spaces/${spaceId}/items/${itemId}/question`),
  saveOptions: (spaceId: string, itemId: string, body: QuestionOptionsInput) =>
    fetchApi<QuestionView>(`/spaces/${spaceId}/items/${itemId}/question/options`, { method: 'PUT', body: JSON.stringify(body) }),
  setOutcome: (spaceId: string, itemId: string, body: QuestionOutcomeInput) =>
    fetchApi<QuestionView>(`/spaces/${spaceId}/items/${itemId}/question/outcome`, { method: 'PUT', body: JSON.stringify(body) }),
  vote: (spaceId: string, itemId: string, optionIds: string[]) =>
    fetchApi<QuestionView>(`/spaces/${spaceId}/items/${itemId}/question/vote`, { method: 'PUT', body: JSON.stringify({ optionIds }) }),
  // Inviter les membres à répondre (notification + mail, 2026-12-09)
  // body (2026-12-18) : canal (notification seule / + mail) et relance des non-répondants
  invite: (spaceId: string, itemId: string, body: import('@spok/shared').QuestionInviteRequest = {}) =>
    fetchApi<import('@spok/shared').QuestionInviteResult>(`/spaces/${spaceId}/items/${itemId}/question/invite`, { method: 'POST', body: JSON.stringify(body) }),
};

/** Contenus d'un élément (contenus multiples, routes item-contents.ts) — réservé à useItemContents */
export type ItemContentInput =
  | { kind: 'LINK'; url: string; name?: string | null }
  | { kind: 'IMAGE'; url: string; name?: string | null }
  | { kind: 'DIAGRAM'; xml: string; url?: string | null; name?: string | null }
  // Coordonnée (2026-11-25) : valeur en clair, format vérifié par l'API
  | { kind: 'PHONE' | 'EMAIL' | 'ADDRESS'; value: string; name?: string | null };

export const itemContentsApi = {
  add: (spaceId: string, itemId: string, body: ItemContentInput) =>
    fetchApi<ItemContent>(`/spaces/${spaceId}/items/${itemId}/contents`, { method: 'POST', body: JSON.stringify(body) }),
  /** Envoi d'une image ou d'un fichier ; previewOf = id d'un schéma dont l'image devient l'aperçu */
  upload: (spaceId: string, itemId: string, kind: 'image' | 'file', file: File | Blob, previewOf?: string) => {
    const formData = new FormData();
    formData.append('file', file, file instanceof File ? file.name : 'diagram.png');
    const query = `kind=${kind}${previewOf ? `&previewOf=${encodeURIComponent(previewOf)}` : ''}`;
    return fetchApi<ItemContent>(`/spaces/${spaceId}/items/${itemId}/contents/upload?${query}`, { method: 'POST', body: formData });
  },
  update: (spaceId: string, itemId: string, contentId: string, body: { name?: string | null; url?: string | null; xml?: string; value?: string }) =>
    fetchApi<ItemContent>(`/spaces/${spaceId}/items/${itemId}/contents/${contentId}`, { method: 'PATCH', body: JSON.stringify(body) }),
  remove: (spaceId: string, itemId: string, contentId: string) =>
    fetchApi<void>(`/spaces/${spaceId}/items/${itemId}/contents/${contentId}`, { method: 'DELETE' }),
  /** Lien : relance la récupération de l'image du site ; previewFound = une image a été trouvée */
  refreshPreview: (spaceId: string, itemId: string, contentId: string) =>
    fetchApi<ItemContent & { previewFound: boolean }>(`/spaces/${spaceId}/items/${itemId}/contents/${contentId}/preview`, { method: 'POST' }),
  /** Déplace le contenu vers un autre élément (droits d'écriture sur les deux) */
  move: (spaceId: string, itemId: string, contentId: string, targetItemId: string) =>
    fetchApi<ItemContent>(`/spaces/${spaceId}/items/${itemId}/contents/${contentId}/move`, { method: 'POST', body: JSON.stringify({ targetItemId }) }),
  /** Ordre complet des contenus d'UNE sorte */
  reorder: (spaceId: string, itemId: string, ids: string[]) =>
    fetchApi<ItemContent[]>(`/spaces/${spaceId}/items/${itemId}/contents/order`, { method: 'PUT', body: JSON.stringify({ ids }) }),
};

/** Données sécurisées d'un élément (2026-11-20, routes/item-secrets.ts) : la liste ne porte jamais de valeur ;
 *  reveal est la seule réponse qui en porte une — ne jamais la mettre en cache (useMutation, état local du composant). */
export interface ItemSecretInput { label: string; login?: string | null; value: string; visibility?: ItemSecretVisibility }
export const itemSecretsApi = {
  list: (spaceId: string, itemId: string) =>
    fetchApi<ItemSecretSummary[]>(`/spaces/${spaceId}/items/${itemId}/secrets`),
  add: (spaceId: string, itemId: string, body: ItemSecretInput) =>
    fetchApi<ItemSecretSummary>(`/spaces/${spaceId}/items/${itemId}/secrets`, { method: 'POST', body: JSON.stringify(body) }),
  update: (spaceId: string, itemId: string, secretId: string, body: Partial<ItemSecretInput>) =>
    fetchApi<ItemSecretSummary>(`/spaces/${spaceId}/items/${itemId}/secrets/${secretId}`, { method: 'PATCH', body: JSON.stringify(body) }),
  remove: (spaceId: string, itemId: string, secretId: string) =>
    fetchApi<void>(`/spaces/${spaceId}/items/${itemId}/secrets/${secretId}`, { method: 'DELETE' }),
  move: (spaceId: string, itemId: string, secretId: string, targetItemId: string) =>
    fetchApi<ItemSecretSummary>(`/spaces/${spaceId}/items/${itemId}/secrets/${secretId}/move`, { method: 'POST', body: JSON.stringify({ targetItemId }) }),
  reveal: (spaceId: string, itemId: string, secretId: string) =>
    fetchApi<ItemSecretRevealed>(`/spaces/${spaceId}/items/${itemId}/secrets/${secretId}/reveal`, { method: 'POST' }),
};

export const articlesApi = {
  get: (spaceId: string, articleId: string) =>
    fetchApi<ArticleView>(`/spaces/${spaceId}/items/${articleId}/article`),

  // Ajout groupé (grappe ou processus) : aperçu puis insertion ; ApiError TOO_MANY / EMPTY (400), LESS_VISIBLE (409)
  previewBatch: (spaceId: string, articleId: string, source: ArticleBatchSource) =>
    fetchApi<ArticleBatchPreview>(`/spaces/${spaceId}/items/${articleId}/article/batch/preview`, { method: 'POST', body: JSON.stringify({ source }) }),

  addBatch: (spaceId: string, articleId: string, body: { source: ArticleBatchSource; position?: number; confirmLessVisible?: boolean }) =>
    fetchApi<{ blocks: ArticleBlockView[] }>(`/spaces/${spaceId}/items/${articleId}/article/batch`, { method: 'POST', body: JSON.stringify(body) }),

  // Sélecteur à parcourir : espaces de la portée (nombre d'éléments, processus) et éléments d'un espace (500 max)
  browseSpaces: (spaceId: string, articleId: string, scope: 'community' | 'all') =>
    fetchApi<ArticleBrowseSpace[]>(`/spaces/${spaceId}/items/${articleId}/article/browse/spaces?scope=${scope}`),

  browseItems: (spaceId: string, articleId: string, browsedSpaceId: string) =>
    fetchApi<{ items: ArticleBrowseItem[]; truncated: boolean }>(
      `/spaces/${spaceId}/items/${articleId}/article/browse/items?${new URLSearchParams({ spaceId: browsedSpaceId }).toString()}`,
    ),

  // Recherche du sélecteur : classée par pertinence ; portée 'space' (avec spaceId), 'community' ou 'all'
  candidates: (spaceId: string, articleId: string, params: { q: string; scope: 'space' | 'community' | 'all'; spaceId?: string }) =>
    fetchApi<{ items: ArticleCandidate[] }>(
      `/spaces/${spaceId}/items/${articleId}/article/candidates?${new URLSearchParams({ q: params.q, scope: params.scope, ...(params.spaceId ? { spaceId: params.spaceId } : {}) }).toString()}`,
    ),

  addBlock: (spaceId: string, articleId: string, body: { itemId: string; position?: number; confirmLessVisible?: boolean }) =>
    fetchApi<ArticleBlockView>(`/spaces/${spaceId}/items/${articleId}/article/blocks`, { method: 'POST', body: JSON.stringify(body) }),

  // title : demandé par « Texte » du panneau (2026-12-10) ; absent → « Texte » côté API
  addText: (spaceId: string, articleId: string, position?: number, title?: string) =>
    fetchApi<ArticleBlockView>(`/spaces/${spaceId}/items/${articleId}/article/texts`, {
      method: 'POST',
      body: JSON.stringify({ ...(position === undefined ? {} : { position }), ...(title ? { title } : {}) }),
    }),

  // Disposition complète (ordre, lignes, largeurs) : tous les blocs, une fois chacun (2026-11-26)
  setLayout: (spaceId: string, articleId: string, blocks: ArticleLayoutEntry[]) =>
    fetchApi<ArticleView>(`/spaces/${spaceId}/items/${articleId}/article/layout`, { method: 'PUT', body: JSON.stringify({ blocks }) }),

  removeBlock: (spaceId: string, articleId: string, blockId: string) =>
    fetchApi<void>(`/spaces/${spaceId}/items/${articleId}/article/blocks/${blockId}`, { method: 'DELETE' }),
};

export const processApi = {
  // Canevas d'un élément Process (routes/item-process.ts) : places, couloirs, relations entre éléments montrés
  get: (spaceId: string, processId: string) =>
    fetchApi<ProcessCanvasView>(`/spaces/${spaceId}/items/${processId}/process`),

  // laneId : couloir (x/y relatifs), null = libre (x/y absolus), absent = couloir inchangé.
  // Nouvelle place (2026-12-09 : un élément peut être posé plusieurs fois sur un Process) : ApiError 409 LESS_VISIBLE →
  // confirmer puis renvoyer confirmLessVisible ; 409 IS_LANE ; 409 ALREADY_PLACED (Schéma) ; 403 illisible
  placeNew: (spaceId: string, processId: string, itemId: string, p: { x: number; y: number; laneId?: string | null; container?: boolean; width?: number | null; height?: number | null; confirmLessVisible?: boolean }) =>
    fetchApi<ProcessNodePosition>(`/spaces/${spaceId}/items/${processId}/process/nodes`, { method: 'POST', body: JSON.stringify({ itemId, ...p }) }),

  // Déplace une place existante, désignée par son id
  move: (spaceId: string, processId: string, nodeId: string, p: { x: number; y: number; laneId?: string | null; container?: boolean; width?: number | null; height?: number | null }) =>
    fetchApi<ProcessNodePosition>(`/spaces/${spaceId}/items/${processId}/process/nodes/${nodeId}`, { method: 'PUT', body: JSON.stringify(p) }),

  // Retire une place (les autres places du même élément restent)
  remove: (spaceId: string, processId: string, nodeId: string) =>
    fetchApi<void>(`/spaces/${spaceId}/items/${processId}/process/nodes/${nodeId}`, { method: 'DELETE' }),

  // Enregistrement groupé des places existantes (Réorganiser, retrait d'un couloir) : un seul appel
  placeMany: (spaceId: string, processId: string, positions: ProcessNodePosition[]) =>
    fetchApi<ProcessNodePosition[]>(`/spaces/${spaceId}/items/${processId}/process/nodes`, { method: 'PUT', body: JSON.stringify({ positions }) }),

  // Couloirs (bandes nommées par un élément) ; même contrôle LESS_VISIBLE qu'une nouvelle place
  createLane: (spaceId: string, processId: string, itemId: string, confirmLessVisible?: boolean) =>
    fetchApi<ProcessLaneRow>(`/spaces/${spaceId}/items/${processId}/process/lanes`, { method: 'POST', body: JSON.stringify({ itemId, confirmLessVisible }) }),

  reorderLanes: (spaceId: string, processId: string, ids: string[]) =>
    fetchApi<void>(`/spaces/${spaceId}/items/${processId}/process/lanes/order`, { method: 'PUT', body: JSON.stringify({ ids }) }),

  // Position libre des couloirs (x/y null = remis dans la pile)
  layoutLanes: (spaceId: string, processId: string, lanes: Array<{ id: string; x: number | null; y: number | null }>) =>
    fetchApi<void>(`/spaces/${spaceId}/items/${processId}/process/lanes/layout`, { method: 'PUT', body: JSON.stringify({ lanes }) }),

  deleteLane: (spaceId: string, processId: string, laneId: string) =>
    fetchApi<void>(`/spaces/${spaceId}/items/${processId}/process/lanes/${laneId}`, { method: 'DELETE' }),
};

// Items
/** Item lié renvoyé par GET /spaces/:spaceId/items/:id/links, avec son espace (il peut être hors de l'espace courant). */
export interface LinkedItem {
  id: string;
  title: string;
  type: string;
  status: string | null;
  spaceId: string;
  spaceName: string;
  url?: string | null;
  priority?: number | null;
  dueDate?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  assigneeName?: string | null;
  childCount?: number;
  /** Contenus sans xml (vignette : miniature et pastilles) */
  contents?: Pick<ItemContent, 'kind' | 'url' | 'name'>[];
}

export interface ItemLink {
  kind: 'parent' | 'child' | 'relation';
  /** Relation seulement : 'from' = l'item source de la relation, 'to' = l'item cible */
  direction?: 'from' | 'to';
  relationType?: string;
  relationLabel?: string | null;
  item: LinkedItem;
}

export interface ItemLinksResponse {
  item: LinkedItem & { description: string | null };
  links: ItemLink[];
}

export const itemsApi = {
  list: (spaceId: string, params?: ItemFilterParams & { include?: string }) => {
    const searchParams = new URLSearchParams();
    if (params?.page) searchParams.set('page', params.page.toString());
    if (params?.pageSize) searchParams.set('pageSize', params.pageSize.toString());
    if (params?.type) searchParams.set('type', params.type);
    if (params?.status) searchParams.set('status', params.status);
    if (params?.parentId !== undefined) searchParams.set('parentId', params.parentId || '');
    if (params?.search) searchParams.set('search', params.search);
    if (params?.additionalSpaceIds?.length) searchParams.set('additionalSpaceIds', params.additionalSpaceIds.join(','));
    if (params?.include) searchParams.set('include', params.include);

    const query = searchParams.toString();
    return fetchApi<PaginatedResponse<Item>>(`/spaces/${spaceId}/items${query ? `?${query}` : ''}`);
  },

  get: (spaceId: string, id: string) =>
    fetchApi<ItemWithRelations>(`/spaces/${spaceId}/items/${id}`),

  /** Espace d'un élément connu par son seul identifiant (lien court /items/:id, pages/ItemLinkPage) */
  location: (id: string) => fetchApi<{ spaceId: string }>(`/items/${id}/location`),

  create: (spaceId: string, data: CreateItemInput) =>
    fetchApi<Item>(`/spaces/${spaceId}/items`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  update: (spaceId: string, id: string, data: UpdateItemInput) =>
    fetchApi<Item>(`/spaces/${spaceId}/items/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  delete: (spaceId: string, id: string, options?: { deleteChildren?: boolean }) =>
    fetchApi<{ success: boolean }>(`/spaces/${spaceId}/items/${id}${options?.deleteChildren ? '?deleteChildren=true' : ''}`, {
      method: 'DELETE',
    }),

  /** Parent, enfants et relations d'un item, avec leur espace (vue Loupe) ; les relations vers un espace illisible sont retirées par l'API. */
  links: (spaceId: string, id: string) =>
    fetchApi<ItemLinksResponse>(`/spaces/${spaceId}/items/${id}/links`),
  createRelation: (spaceId: string, id: string, data: CreateRelationInput) =>
    fetchApi<{ id: string }>(`/spaces/${spaceId}/items/${id}/relations`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateRelation: (spaceId: string, itemId: string, relationId: string, data: { type?: string; label?: string | null }) =>
    fetchApi<{ id: string; type: string; label: string | null }>(`/spaces/${spaceId}/items/${itemId}/relations/${relationId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  deleteRelation: (spaceId: string, itemId: string, relationId: string) =>
    fetchApi<{ success: boolean }>(`/spaces/${spaceId}/items/${itemId}/relations/${relationId}`, {
      method: 'DELETE',
    }),

  cascadeShift: (spaceId: string, itemId: string, data: { deltaDays: number; dependentIds: string[] }) =>
    fetchApi<{ success: boolean; shiftedCount: number }>(`/spaces/${spaceId}/items/${itemId}/cascade-shift`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // Reactions
  react: (spaceId: string, itemId: string, reactionType: string) =>
    fetchApi<{ reaction: any; summary: import('@spok/shared').ReactionSummary[] }>(`/spaces/${spaceId}/items/${itemId}/reactions`, {
      method: 'POST',
      body: JSON.stringify({ reactionType }),
    }),

  removeReaction: (spaceId: string, itemId: string) =>
    fetchApi<{ summary: import('@spok/shared').ReactionSummary[] }>(`/spaces/${spaceId}/items/${itemId}/reactions`, {
      method: 'DELETE',
    }),

  reactToContribution: (spaceId: string, itemId: string, contributionId: string, reactionType: string) =>
    fetchApi<{ reaction: any; summary: import('@spok/shared').ReactionSummary[] }>(`/spaces/${spaceId}/items/${itemId}/contributions/${contributionId}/reactions`, {
      method: 'POST',
      body: JSON.stringify({ reactionType }),
    }),

  removeContributionReaction: (spaceId: string, itemId: string, contributionId: string) =>
    fetchApi<{ summary: import('@spok/shared').ReactionSummary[] }>(`/spaces/${spaceId}/items/${itemId}/contributions/${contributionId}/reactions`, {
      method: 'DELETE',
    }),

  // Historique de la fiche (règle item-history-members) : lignes libellées par l'API, page suivante via before = nextCursor
  history: (spaceId: string, itemId: string, before?: string) =>
    fetchApi<import('@spok/shared').ItemHistoryResponse>(`/spaces/${spaceId}/items/${itemId}/history${before ? `?before=${encodeURIComponent(before)}` : ''}`),

  move: (spaceId: string, id: string, data: { parentId?: string | null; position: number }) =>
    fetchApi<{ success: boolean }>(`/spaces/${spaceId}/items/${id}/move`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  // Tags de plusieurs éléments en une transaction (vue Tags, 2026-11-11)
  bulkTags: (spaceId: string, data: { itemIds: string[]; addTagIds?: string[]; removeTagIds?: string[] }) =>
    fetchApi<{ updated: number }>(`/spaces/${spaceId}/items/bulk-tags`, { method: 'POST', body: JSON.stringify(data) }),

  bulkMove: (
    spaceId: string,
    // targetParentId : un seul item, rattaché sous ce parent de l'espace cible (dépôt MindMap entre espaces)
    data: { itemIds: string[]; targetSpaceId: string; includeChildren?: boolean; targetParentId?: string }
  ) =>
    fetchApi<{ success: boolean; movedCount: number; targetSpaceId: string }>(
      `/spaces/${spaceId}/items/bulk-move`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    ),

  reorder: (spaceId: string, groups: { parentId: string | null; itemIds: string[] }[]) =>
    fetchApi<{ success: boolean }>(`/spaces/${spaceId}/items/reorder`, {
      method: 'POST',
      body: JSON.stringify({ groups }),
    }),

  bulkDuplicate: (
    spaceId: string,
    data: { itemIds: string[]; targetSpaceId: string; includeChildren?: boolean; iterations?: number; offsetUnit?: 'day' | 'week' | 'month' | 'year' }
  ) =>
    // copies : copie de chaque élément demandé (pas des descendants) — sert au glisser « Dupliquer » (statut de colonne)
    fetchApi<{ success: boolean; duplicatedCount: number; targetSpaceId: string; copies: { sourceId: string; copyId: string }[] }>(
      `/spaces/${spaceId}/items/bulk-duplicate`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    ),

  convertToSpace: (spaceId: string, itemId: string, data: { spaceName: string; communityId?: string; parentSpaceId?: string }) =>
    fetchApi<{ space: { id: string; name: string }; movedCount: number }>(
      `/spaces/${spaceId}/items/${itemId}/convert-to-space`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    ),

  // Merge
  merge: (spaceId: string, itemId: string, data: {
    targetItemId: string;
    keep: {
      title: 'source' | 'target';
      type: 'source' | 'target';
      status: 'source' | 'target';
      priority: 'source' | 'target';
      assignedToId: 'source' | 'target';
      startDate: 'source' | 'target';
      endDate: 'source' | 'target';
      dueDate: 'source' | 'target';
      description: 'source' | 'target' | 'concat';
    };
  }) =>
    fetchApi<Item>(`/spaces/${spaceId}/items/${itemId}/merge`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // Contenus après fusion de itemId dans targetItemId (même calcul que merge : cumul, doublons, plafond)
  mergePreview: (spaceId: string, itemId: string, targetItemId: string) =>
    fetchApi<{ contents: { target: number; source: number; duplicates: number; total: number; max: number; tooMany: boolean } }>(
      `/spaces/${spaceId}/items/${itemId}/merge-preview?targetItemId=${encodeURIComponent(targetItemId)}`,
    ),

  // childIds : enfants directs choisis dans la modale (ItemPartsPickModal) ; absent = tous
  absorbChildren: (spaceId: string, itemId: string, childIds?: string[]) =>
    fetchApi<Item>(`/spaces/${spaceId}/items/${itemId}/absorb-children`, {
      method: 'POST',
      body: JSON.stringify(childIds ? { childIds } : {}),
    }),

  // choice : H2, H3 et destinations de contenus choisis dans la modale (ItemPartsPickModal) ; absent = tous les H2,
  // H3 embarqués, contenus laissés sur l'élément
  splitByHeadings: (spaceId: string, itemId: string, choice?: DescriptionSplitRequest) =>
    fetchApi<{ children: Item[]; preContent: string | null }>(`/spaces/${spaceId}/items/${itemId}/split`, {
      method: 'POST',
      body: JSON.stringify(choice ?? {}),
    }),

  // Contributions
  listContributions: (spaceId: string, itemId: string) =>
    fetchApi<ContributionWithAuthor[]>(`/spaces/${spaceId}/items/${itemId}/contributions`),

  createContribution: (spaceId: string, itemId: string, data: CreateContributionInput) =>
    fetchApi<ContributionWithAuthor>(`/spaces/${spaceId}/items/${itemId}/contributions`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateContribution: (spaceId: string, itemId: string, contributionId: string, data: UpdateContributionInput) =>
    fetchApi<ContributionWithAuthor>(`/spaces/${spaceId}/items/${itemId}/contributions/${contributionId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  deleteContribution: (spaceId: string, itemId: string, contributionId: string) =>
    fetchApi<{ success: boolean }>(`/spaces/${spaceId}/items/${itemId}/contributions/${contributionId}`, {
      method: 'DELETE',
    }),
};

// Modèles de structures d'items (portée globale)
export const itemTemplatesApi = {
  list: () => fetchApi<ItemTemplate[]>('/item-templates'),

  create: (data: { name: string; description?: string; structure: ItemTemplateNode }) =>
    fetchApi<ItemTemplate>('/item-templates', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  delete: (id: string) =>
    fetchApi<{ success: boolean }>(`/item-templates/${id}`, { method: 'DELETE' }),

  createFromTemplate: (spaceId: string, data: { templateId: string; parentId?: string }) =>
    fetchApi<Item>(`/spaces/${spaceId}/items/from-template`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

/** Groupe personnel de communautés (filtre de la sidebar et de la liste des communautés). */
export interface CommunityGroup {
  id: string;
  name: string;
  order: number;
  communityIds: string[];
}

// Groupes personnels de communautés — via hooks/useCommunityGroups, pas d'appel direct dans les composants
export const communityGroupsApi = {
  list: () => fetchApi<CommunityGroup[]>('/community-groups'),
  create: (name: string) =>
    fetchApi<CommunityGroup>('/community-groups', { method: 'POST', body: JSON.stringify({ name }) }),
  rename: (id: string, name: string) =>
    fetchApi<{ id: string; name: string }>(`/community-groups/${id}`, { method: 'PATCH', body: JSON.stringify({ name }) }),
  reorder: (ids: string[]) =>
    fetchApi<{ success: boolean }>('/community-groups/order', { method: 'PUT', body: JSON.stringify({ ids }) }),
  delete: (id: string) =>
    fetchApi<{ success: boolean }>(`/community-groups/${id}`, { method: 'DELETE' }),
  assign: (communityId: string, groupId: string | null) =>
    fetchApi<{ success: boolean }>('/community-groups/assign', { method: 'PUT', body: JSON.stringify({ communityId, groupId }) }),
};

// Tags
export const tagsApi = {
  list: (spaceId: string) => fetchApi<(Tag & { itemCount: number })[]>(`/spaces/${spaceId}/tags`),

  create: (spaceId: string, data: CreateTagInput) =>
    fetchApi<Tag>(`/spaces/${spaceId}/tags`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  update: (spaceId: string, id: string, data: Partial<CreateTagInput>) =>
    fetchApi<Tag>(`/spaces/${spaceId}/tags/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  delete: (spaceId: string, id: string) =>
    fetchApi<{ success: boolean }>(`/spaces/${spaceId}/tags/${id}`, {
      method: 'DELETE',
    }),
};

// Search
interface SearchResults {
  items: Array<{
    id: string;
    title: string;
    type: string;
    status: string;
    spaceId: string;
    spaceName: string;
    createdAt: string;
    description: string | null;
  }>;
  contributions: Array<{
    id: string;
    content: string | null;
    itemId: string;
    itemTitle: string;
    spaceId: string;
    spaceName: string;
    authorName: string;
    createdAt: string;
  }>;
  totalItems: number;
  totalContributions: number;
}

export interface AdvancedSearchParams {
  q: string;
  /** Mots dont au moins un doit être présent (les autres mots de q sont obligatoires) */
  any?: string[];
  /** Mots exclus */
  not?: string[];
  types?: string;
  communityId?: string;
  spaceId?: string;
  itemType?: string;
  itemStatus?: string;
  itemPriority?: string;
  tagIds?: string;
  /** Sorte de contenu (registre ITEM_CONTENT_KIND_DEFS) : éléments qui en ont au moins un */
  contentKind?: string;
  page?: number;
  pageSize?: number;
}

export interface AdvancedSearchResponse {
  communities: Array<{ id: string; name: string; description: string | null; avatarUrl: string | null; visibility: 'OPEN' | 'READONLY' | 'PRIVATE'; memberCount: number; spaceCount: number }>;
  spaces: Array<{ id: string; name: string; type: string; communityId: string | null; communityName: string | null; memberCount: number; itemCount: number }>;
  items: Array<{ id: string; title: string; type: string; status: string | null; priority: number | null; description: string | null; spaceId: string; spaceName: string; communityName: string | null; createdAt: string; tags: Array<{ id: string; name: string; color: string | null }> }>;
  // Catégorie Contenus (2026-12-17) : un contenu d'élément trouvé (xml des schémas jamais renvoyé)
  contents: Array<{ id: string; kind: string; name: string | null; url: string | null; value: string | null; excerpt: string | null; itemId: string; itemTitle: string; itemType: string; spaceId: string; spaceName: string; communityName: string | null; createdAt: string }>;
  // email, globalRole et compteurs : renvoyés en mode admin seulement (règle search-users-scope)
  users: Array<{ id: string; name: string; email?: string | null; avatarUrl: string | null; globalRole?: string; communityCount?: number; spaceCount?: number }>;
  contributions: Array<{ id: string; content: string | null; authorName: string; itemId: string; itemTitle: string; spaceId: string; spaceName: string; communityName: string | null; createdAt: string }>;
  // Une entrée par catégorie du registre SEARCH_CATEGORY_REGISTRY (@spok/shared)
  totals: Record<SearchCategory, number>;
  pagination: { page: number; pageSize: number };
  // Filtres d'items actifs : l'API n'a cherché que les items et les contributions
  itemFiltersActive?: boolean;
}

export const searchApi = {
  search: (q: string, page?: number, pageSize?: number) =>
    fetchApi<SearchResults>(
      `/search?q=${encodeURIComponent(q)}&page=${page || 1}&pageSize=${pageSize || 20}`
    ),

  advanced: (params: AdvancedSearchParams) => {
    const sp = new URLSearchParams();
    sp.set('q', params.q);
    params.any?.forEach((word) => sp.append('any', word));
    params.not?.forEach((word) => sp.append('not', word));
    if (params.types) sp.set('types', params.types);
    if (params.communityId) sp.set('communityId', params.communityId);
    if (params.spaceId) sp.set('spaceId', params.spaceId);
    if (params.itemType) sp.set('itemType', params.itemType);
    if (params.itemStatus) sp.set('itemStatus', params.itemStatus);
    if (params.itemPriority) sp.set('itemPriority', params.itemPriority);
    if (params.tagIds) sp.set('tagIds', params.tagIds);
    if (params.contentKind) sp.set('contentKind', params.contentKind);
    if (params.page) sp.set('page', params.page.toString());
    if (params.pageSize) sp.set('pageSize', params.pageSize.toString());
    return fetchApi<AdvancedSearchResponse>(`/search/advanced?${sp.toString()}`);
  },

  /** Noms des tags utilisés dans les espaces lisibles (filtre Tag de la Recherche sans espace choisi) */
  tags: (communityId?: string) =>
    fetchApi<string[]>(`/search/tags${communityId ? `?communityId=${encodeURIComponent(communityId)}` : ''}`),
};

// Health check (no auth required)
export const healthApi = {
  check: async (): Promise<{
    status: string;
    database: string;
    databaseError?: string;
    timestamp: string;
    env?: string;
  }> => {
    try {
      const response = await fetch(`${API_URL}/health`);

      // Vérifier si on reçoit du JSON
      if (!isJsonResponse(response)) {
        const text = await response.text().catch(() => '');
        if (text.includes('<!DOCTYPE html>') || text.includes('<html')) {
          throw new ApiError(
            0,
            `L'API n'est pas disponible sur ${API_URL}. ` +
              'Le serveur retourne une page HTML au lieu de JSON. ' +
              'Vérifiez que l\'API Fastify est démarrée (pnpm dev:api).',
            { receivedHtml: true },
            'WRONG_SERVER'
          );
        }
        throw new ApiError(0, 'Réponse invalide du serveur', { rawResponse: text });
      }

      return response.json();
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }

      // Erreur réseau
      throw new ApiError(
        0,
        `Impossible de contacter l'API sur ${API_URL}. ` +
          'Le serveur est-il démarré ? Essayez: pnpm dev:api',
        { originalError: String(error) },
        'NETWORK_ERROR'
      );
    }
  },
};

// Admin - Users
interface AdminUsersListParams {
  page?: number;
  pageSize?: number;
  search?: string;
  anomaly?: string;
}

interface AdminUsersListResponse {
  data: AdminUser[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

// Admin - Spaces
interface AdminSpacesListParams {
  page?: number;
  pageSize?: number;
  search?: string;
  type?: 'PERSONAL' | 'GROUP';
  anomaly?: string;
  /** id de communauté, ou 'none' pour les espaces hors communauté */
  communityId?: string;
}

interface AdminSpace {
  id: string;
  name: string;
  type: 'PERSONAL' | 'GROUP';
  communityId: string | null;
  community: { id: string; name: string } | null;
  parentId: string | null;
  parent: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
  memberCount: number;
  itemCount: number;
  owner: { id: string; name: string; email: string } | null;
}

interface AdminSpaceDetail extends AdminSpace {
  members: AdminSpaceMember[];
}

interface AdminSpaceMember {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: string;
  joinedAt: string;
}

interface AdminSpacesListResponse {
  data: AdminSpace[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

// Admin - Communities
interface AdminCommunitiesListParams {
  page?: number;
  pageSize?: number;
  search?: string;
}

interface AdminCommunitiesListResponse {
  data: AdminCommunity[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export const adminApi = {
  users: {
    list: (params?: AdminUsersListParams) => {
      const searchParams = new URLSearchParams();
      if (params?.page) searchParams.set('page', params.page.toString());
      if (params?.pageSize) searchParams.set('pageSize', params.pageSize.toString());
      if (params?.search) searchParams.set('search', params.search);
      if (params?.anomaly) searchParams.set('anomaly', params.anomaly);
      const query = searchParams.toString();
      return fetchApi<AdminUsersListResponse>(`/admin/users${query ? `?${query}` : ''}`);
    },

    get: (id: string) => fetchApi<AdminUserDetail>(`/admin/users/${id}`),

    create: (data: CreateUserInput) =>
      fetchApi<AdminUser>('/admin/users', {
        method: 'POST',
        body: JSON.stringify(data),
      }),

    update: (id: string, data: UpdateUserInput) =>
      fetchApi<AdminUser>(`/admin/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),

    delete: (id: string) =>
      fetchApi<{ success: boolean }>(`/admin/users/${id}`, {
        method: 'DELETE',
      }),

    disable: (id: string) =>
      fetchApi<{ success: boolean }>(`/admin/users/${id}/disable`, {
        method: 'POST',
      }),

    enable: (id: string) =>
      fetchApi<{ success: boolean }>(`/admin/users/${id}/enable`, {
        method: 'POST',
      }),

    /** Accorde ou retire l'accès MCP distant (efface la demande en attente). */
    setMcpAccess: (id: string, granted: boolean) =>
      fetchApi<{ mcpAccessGrantedAt: string | null; mcpAccessRequestedAt: null }>(`/admin/users/${id}/mcp-access`, {
        method: 'POST',
        body: JSON.stringify({ granted }),
      }),

    addToCommunity: (userId: string, data: { communityId: string; role: CommunityRole }) =>
      fetchApi<{ id: string; role: string; joinedAt: string; community: { id: string; name: string } }>(
        `/admin/users/${userId}/communities`,
        {
          method: 'POST',
          body: JSON.stringify(data),
        }
      ),

    removeFromCommunity: (userId: string, communityId: string) =>
      fetchApi<{ success: boolean }>(`/admin/users/${userId}/communities/${communityId}`, {
        method: 'DELETE',
      }),

    addToSpace: (userId: string, data: { spaceId: string; role: Role }) =>
      fetchApi<{ id: string; role: string; joinedAt: string; space: { id: string; name: string; type: string } }>(
        `/admin/users/${userId}/spaces`,
        {
          method: 'POST',
          body: JSON.stringify(data),
        }
      ),

    removeFromSpace: (userId: string, spaceId: string) =>
      fetchApi<{ success: boolean }>(`/admin/users/${userId}/spaces/${spaceId}`, {
        method: 'DELETE',
      }),

    /** Rôle Membre ↔ Propriétaire (fiche utilisateur en colonnes) — 409 si dernier propriétaire rétrogradé. */
    setCommunityRole: (userId: string, communityId: string, role: 'OWNER' | 'MEMBER') =>
      fetchApi<{ id: string; role: string }>(`/admin/users/${userId}/communities/${communityId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      }),

    setSpaceRole: (userId: string, spaceId: string, role: 'OWNER' | 'MEMBER') =>
      fetchApi<{ id: string; role: string }>(`/admin/users/${userId}/spaces/${spaceId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      }),

    accessTree: (userId: string) =>
      fetchApi<{ tree: AccessTreeNode[] }>(`/admin/users/${userId}/access-tree`),
  },

  spaces: {
    list: (params?: AdminSpacesListParams) => {
      const searchParams = new URLSearchParams();
      if (params?.page) searchParams.set('page', params.page.toString());
      if (params?.pageSize) searchParams.set('pageSize', params.pageSize.toString());
      if (params?.search) searchParams.set('search', params.search);
      if (params?.type) searchParams.set('type', params.type);
      if (params?.anomaly) searchParams.set('anomaly', params.anomaly);
      if (params?.communityId) searchParams.set('communityId', params.communityId);
      const query = searchParams.toString();
      return fetchApi<AdminSpacesListResponse>(`/admin/spaces${query ? `?${query}` : ''}`);
    },

    get: (id: string) => fetchApi<AdminSpaceDetail>(`/admin/spaces/${id}`),

    update: (id: string, data: { name?: string; type?: 'PERSONAL' | 'GROUP'; communityId?: string | null; parentId?: string | null }) =>
      fetchApi<AdminSpace>(`/admin/spaces/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),

    deletePreview: (id: string) =>
      fetchApi<{
        childSpaces: Array<{ id: string; name: string; itemCount: number }>;
        directItemCount: number;
        totalItemCount: number;
        totalContributionCount: number;
      }>(`/admin/spaces/${id}/delete-preview`),

    delete: (id: string, deleteChildren = false) =>
      fetchApi<{ success: boolean }>(`/admin/spaces/${id}${deleteChildren ? '?deleteChildren=true' : ''}`, {
        method: 'DELETE',
      }),

    getMembers: (id: string) => fetchApi<AdminSpaceMember[]>(`/admin/spaces/${id}/members`),

    addMember: (id: string, data: { userId: string; role: string }) =>
      fetchApi<AdminSpaceMember>(`/admin/spaces/${id}/members`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),

    updateMember: (spaceId: string, memberId: string, data: { role: string }) =>
      fetchApi<AdminSpaceMember>(`/admin/spaces/${spaceId}/members/${memberId}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),

    removeMember: (spaceId: string, memberId: string) =>
      fetchApi<{ success: boolean }>(`/admin/spaces/${spaceId}/members/${memberId}`, {
        method: 'DELETE',
      }),
  },

  communities: {
    list: (params?: AdminCommunitiesListParams) => {
      const searchParams = new URLSearchParams();
      if (params?.page) searchParams.set('page', params.page.toString());
      if (params?.pageSize) searchParams.set('pageSize', params.pageSize.toString());
      if (params?.search) searchParams.set('search', params.search);
      const query = searchParams.toString();
      return fetchApi<AdminCommunitiesListResponse>(`/admin/communities${query ? `?${query}` : ''}`);
    },

    get: (id: string) => fetchApi<AdminCommunityDetail>(`/admin/communities/${id}`),

    create: (data: CreateCommunityInput & { ownerEmail?: string }) =>
      fetchApi<AdminCommunity>('/admin/communities', {
        method: 'POST',
        body: JSON.stringify(data),
      }),

    update: (id: string, data: UpdateCommunityInput) =>
      fetchApi<AdminCommunity>(`/admin/communities/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),

    deletePreview: (id: string) =>
      fetchApi<{
        spaces: Array<{ id: string; name: string; itemCount: number }>;
        totalItemCount: number;
        totalMemberCount: number;
      }>(`/admin/communities/${id}/delete-preview`),

    delete: (id: string, deleteChildren = false) =>
      fetchApi<{ success: boolean }>(`/admin/communities/${id}${deleteChildren ? '?deleteChildren=true' : ''}`, {
        method: 'DELETE',
      }),

    addMember: (id: string, data: { email: string; role: CommunityRole }) =>
      fetchApi<CommunityMember>(`/admin/communities/${id}/members`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),

    approvePublic: (id: string) =>
      fetchApi<AdminCommunity>(`/admin/communities/${id}/approve-public`, { method: 'POST' }),

    rejectPublic: (id: string) =>
      fetchApi<AdminCommunity>(`/admin/communities/${id}/reject-public`, { method: 'POST' }),

    pendingCount: () =>
      fetchApi<{ count: number }>('/admin/communities/pending-count'),
  },

  tests: {
    run: () =>
      fetchApi<{
        tests: Array<{
          key: string;
          label: string;
          group: string;
          status: 'pass' | 'fail' | 'warning';
          message: string;
          count: number;
          durationMs: number;
        }>;
        summary: { total: number; passed: number; failed: number; warnings: number };
        totalDurationMs: number;
        executedAt: string;
      }>('/admin/tests'),
  },

  referentiels: {
    summary: () =>
      fetchApi<{
        defaults: {
          statuses: Array<{
            id: string;
            label: string;
            color: string;
            borderColor: string;
            order: number;
            visible: boolean;
          }>;
          typeLabels: Record<string, {
            label: string;
            labelShort: string;
            color: string;
            bgHover: string;
            visible: boolean;
            order: number;
          }>;
        };
        customizedCommunities: Array<{
          id: string;
          name: string;
          spaceCount: number;
          customStatusCount: number;
          customTypeCount: number;
        }>;
        totalCommunities: number;
        customizedCount: number;
      }>('/admin/referentiels'),
  },

  stats: {
    // Comptage gardé (hebdomadaire, 2026-12-09) : get le lit, recount le refait sur ordre
    get: (period: string) =>
      fetchApi<import('@spok/shared').AdminStatsResponse>(`/admin/stats?period=${period}`),
    recount: (period: string) =>
      fetchApi<import('@spok/shared').AdminStatsResponse>(`/admin/stats/recount?period=${period}`, { method: 'POST' }),
  },

  anomalies: {
    summary: () =>
      fetchApi<{
        categories: Array<{
          key: string;
          label: string;
          group: string;
          severity: 'error' | 'warning' | 'info';
          count: number;
        }>;
        totalAnomalies: number;
        checkedAt: string;
      }>('/admin/anomalies'),

    detail: (category: string, params?: { page?: number; pageSize?: number }) => {
      const searchParams = new URLSearchParams();
      if (params?.page) searchParams.set('page', params.page.toString());
      if (params?.pageSize) searchParams.set('pageSize', params.pageSize.toString());
      const query = searchParams.toString();
      return fetchApi<{
        category: string;
        severity: 'error' | 'warning' | 'info';
        items: Array<{
          id: string;
          title: string;
          spaceId?: string | null;
          spaceName?: string | null;
          detail?: string;
        }>;
        pagination: {
          page: number;
          pageSize: number;
          total: number;
          totalPages: number;
        };
      }>(`/admin/anomalies/${category}${query ? `?${query}` : ''}`);
    },
  },

  duplicates: {
    list: () =>
      fetchApi<{
        groups: Array<{
          key: string;
          reason: 'title' | 'url' | 'filename';
          items: Array<{
            id: string;
            title: string;
            type: string;
            url: string | null;
            status: string | null;
            priority: number | null;
            createdAt: string;
            spaceId: string;
            spaceName: string;
            communityId: string | null;
            communityName: string | null;
            ancestors: Array<{ id: string; title: string }>;
          }>;
        }>;
        total: number;
      }>('/admin/duplicates'),
  },

  // Tags globaux et doublons de tags (routes/admin/tags.ts, 2026-11-11)
  tags: {
    list: () => fetchApi<AdminTag[]>('/admin/tags'),
    duplicates: () => fetchApi<Array<{ key: string; tags: Array<AdminTag & { communityIds: Array<string | null> }> }>>('/admin/tags/duplicates'),
    create: (data: { name: string; color?: string }) =>
      fetchApi<AdminTag>('/admin/tags', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: { name?: string; color?: string | null }) =>
      fetchApi<AdminTag>(`/admin/tags/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    delete: (id: string) => fetchApi<{ success: boolean }>(`/admin/tags/${id}`, { method: 'DELETE' }),
    promote: (id: string) => fetchApi<AdminTag>(`/admin/tags/${id}/promote`, { method: 'POST' }),
    /** Destination : un espace ({ spaceId }) ou une communauté ({ communityId }) — 2026-11-25 */
    move: (id: string, dest: { spaceId: string } | { communityId: string }) =>
      fetchApi<AdminTag & { copiedItems: number }>(`/admin/tags/${id}/move`, { method: 'POST', body: JSON.stringify(dest) }),
    /** Bilan avant déplacement : éléments hors de la nouvelle portée (ils garderont un tag du même nom) */
    movePreview: (id: string, dest: { spaceId: string } | { communityId: string }) =>
      fetchApi<{ outsideCount: number; spaces: string[] }>(`/admin/tags/${id}/move-preview?${new URLSearchParams(dest).toString()}`),
    merge: (targetId: string, sourceIds: string[]) =>
      fetchApi<{ tag: AdminTag; itemCount: number; removed: number }>('/admin/tags/merge', {
        method: 'POST', body: JSON.stringify({ targetId, sourceIds }),
      }),
  },

  auditLogs: {
    list: (params?: {
      entity?: string;
      action?: string;
      userId?: string;
      spaceId?: string;
      communityId?: string;
      batchId?: string;
      from?: string;
      to?: string;
      page?: number;
      pageSize?: number;
    }) => {
      const searchParams = new URLSearchParams();
      if (params?.entity) searchParams.set('entity', params.entity);
      if (params?.action) searchParams.set('action', params.action);
      if (params?.userId) searchParams.set('userId', params.userId);
      if (params?.spaceId) searchParams.set('spaceId', params.spaceId);
      if (params?.communityId) searchParams.set('communityId', params.communityId);
      if (params?.batchId) searchParams.set('batchId', params.batchId);
      if (params?.from) searchParams.set('from', params.from);
      if (params?.to) searchParams.set('to', params.to);
      if (params?.page) searchParams.set('page', params.page.toString());
      if (params?.pageSize) searchParams.set('pageSize', params.pageSize.toString());
      const query = searchParams.toString();
      return fetchApi<{
        data: Array<{
          id: string;
          action: string;
          entity: string;
          entityId: string;
          spaceId: string | null;
          batchId: string | null;
          userId: string;
          changes: Record<string, unknown>;
          createdAt: string;
          user: { id: string; name: string; email: string };
          space: { id: string; name: string } | null;
        }>;
        total: number;
        page: number;
        pageSize: number;
        totalPages: number;
      }>(`/admin/audit-logs${query ? `?${query}` : ''}`);
    },

    stats: () =>
      fetchApi<{
        totalCount: number;
        entityBreakdown: Array<{ entity: string; count: number }>;
        actionBreakdown: Array<{ action: string; count: number }>;
        batchCount: number;
        dailyActivity: Record<string, number>;
        estimatedSizeMB: number;
      }>('/admin/audit-logs/stats'),

    restore: (id: string, fieldsToRestore?: string[]) =>
      fetchApi<{ success: boolean; restored: unknown; entity: string; restoredFields?: string[]; lostFiles?: number; message?: string }>(`/admin/audit-logs/${id}/restore`, {
        method: 'POST',
        body: JSON.stringify(fieldsToRestore ? { fieldsToRestore } : {}),
      }),

    batchRestore: (batchId: string) =>
      fetchApi<{
        success: boolean;
        batchId: string;
        summary: { restored: number; skipped: number; errors: number; total: number };
        details: Array<{ logId: string; entity: string; entityId: string; status: string; message?: string }>;
      }>(`/admin/audit-logs/batch/${batchId}/restore`, {
        method: 'POST',
      }),

    purge: (olderThanDays: number) =>
      fetchApi<{ success: boolean; purged: number; olderThan: string }>(`/admin/audit-logs/purge?olderThanDays=${olderThanDays}`, {
        method: 'DELETE',
      }),

    purgeOverflow: (keep = 10000) =>
      fetchApi<{ success: boolean; purged: number; kept: number; cutoffDate?: string; message?: string }>(`/admin/audit-logs/purge-overflow?keep=${keep}`, {
        method: 'DELETE',
      }),
  },
};

// Referentiels
export const referentielsApi = {
  // Lecture via espace (résout via communauté côté API)
  get: (spaceId: string) =>
    fetchApi<ReferentielsResponse>(`/spaces/${spaceId}/referentiels`),

  // Lecture/écriture via communauté
  getCommunity: (communityId: string) =>
    fetchApi<ReferentielsResponse>(`/communities/${communityId}/referentiels`),

  updateCommunity: (communityId: string, data: Partial<SpaceReferentiels>) =>
    fetchApi<ReferentielsResponse>(`/communities/${communityId}/referentiels`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  resetCommunity: (communityId: string) =>
    fetchApi<ReferentielsResponse>(`/communities/${communityId}/referentiels/reset`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  checkStatusUsageCommunity: (communityId: string, statusId: string) =>
    fetchApi<{ statusId: string; itemCount: number; isUsed: boolean }>(
      `/communities/${communityId}/referentiels/check-status-usage/${statusId}`
    ),
};

// Audit Logs
export const auditLogsApi = {
  list: (spaceId: string, params?: AuditLogFilters) => {
    const searchParams = new URLSearchParams();
    if (params?.page) searchParams.set('page', params.page.toString());
    if (params?.pageSize) searchParams.set('pageSize', params.pageSize.toString());
    if (params?.entity) searchParams.set('entity', params.entity);
    if (params?.action) searchParams.set('action', params.action);
    if (params?.entityId) searchParams.set('entityId', params.entityId);
    if (params?.userId) searchParams.set('userId', params.userId);
    if (params?.from) searchParams.set('from', params.from);
    if (params?.to) searchParams.set('to', params.to);

    const query = searchParams.toString();
    return fetchApi<AuditLogListResponse>(`/spaces/${spaceId}/audit-logs${query ? `?${query}` : ''}`);
  },

  get: (spaceId: string, logId: string) =>
    fetchApi<AuditLog>(`/spaces/${spaceId}/audit-logs/${logId}`),

  restore: (spaceId: string, logId: string) =>
    fetchApi<{ success: boolean; restored: unknown; message: string }>(
      `/spaces/${spaceId}/audit-logs/${logId}/restore`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      }
    ),
};

// Graph
export const graphApi = {
  space: (spaceId: string, linkTypes: string[], additionalSpaceIds?: string[]) => {
    const params = new URLSearchParams({ linkTypes: linkTypes.join(',') });
    if (additionalSpaceIds && additionalSpaceIds.length > 0) {
      params.set('additionalSpaceIds', additionalSpaceIds.join(','));
    }
    return fetchApi<{ nodes: any[]; links: any[] }>(`/spaces/${spaceId}/graph?${params.toString()}`);
  },

  community: (communityId: string, linkTypes: string[]) =>
    fetchApi<{ nodes: any[]; links: any[] }>(`/communities/${communityId}/graph?linkTypes=${linkTypes.join(',')}`),

  global: (linkTypes: string[], communityIds?: string[]) => {
    const params = new URLSearchParams({ linkTypes: linkTypes.join(',') });
    if (communityIds && communityIds.length > 0) {
      params.set('communityIds', communityIds.join(','));
    }
    return fetchApi<{ nodes: any[]; links: any[] }>(`/graph/global?${params.toString()}`);
  },

  sunburst: (communityIds?: string[], spaceId?: string, additionalSpaceIds?: string[]) => {
    const params = new URLSearchParams();
    if (communityIds && communityIds.length > 0) {
      params.set('communityIds', communityIds.join(','));
    }
    if (spaceId) {
      params.set('spaceId', spaceId);
    }
    if (additionalSpaceIds && additionalSpaceIds.length > 0) {
      params.set('additionalSpaceIds', additionalSpaceIds.join(','));
    }
    const query = params.toString();
    return fetchApi<SunburstNode>(`/graph/sunburst${query ? `?${query}` : ''}`);
  },
};

export const notificationsApi = {
  list: (limit = 20, offset = 0) =>
    fetchApi<Notification[]>(`/notifications?limit=${limit}&offset=${offset}`),

  unreadCount: () =>
    fetchApi<{ count: number }>('/notifications/unread-count'),

  markRead: (id: string) =>
    fetchApi<Notification>(`/notifications/${id}/read`, { method: 'PATCH' }),
  markUnread: (id: string) =>
    fetchApi<Notification>(`/notifications/${id}/unread`, { method: 'PATCH' }),

  markAllRead: () =>
    fetchApi<{ updated: number }>('/notifications/read-all', { method: 'PATCH' }),

  delete: (id: string) =>
    fetchApi<{ success: boolean }>(`/notifications/${id}`, { method: 'DELETE' }),
};

export const invitationsApi = {
  getByToken: (token: string) =>
    fetchApi<Invitation>(`/invitations/by-token/${token}`),

  my: () =>
    fetchApi<Invitation[]>('/invitations/my'),

  accept: (token: string) =>
    fetchApi<{ success: boolean; status: string }>(`/invitations/${token}/accept`, {
      method: 'POST',
    }),

  decline: (token: string) =>
    fetchApi<{ success: boolean; status: string }>(`/invitations/${token}/decline`, {
      method: 'POST',
    }),

  cancel: (id: string) =>
    fetchApi<{ success: boolean }>(`/invitations/${id}`, {
      method: 'DELETE',
    }),
};

export interface ActivityItem {
  id: string;
  title: string;
  type: string;
  status: string | null;
  priority: number | null;
  updatedAt: string;
  activityAt: string;
  spaceId: string;
  updatedBy: { id: string; name: string; avatarUrl: string | null } | null;
  createdBy: { id: string; name: string; avatarUrl: string | null };
  tags: { tag: { id: string; name: string; color: string | null } }[];
}

export interface ActivityGroup {
  community: { id: string; name: string };
  spaces: Array<{
    space: { id: string; name: string };
    items: ActivityItem[];
  }>;
}

export const activityApi = {
  feed: () =>
    fetchApi<{ groups: ActivityGroup[]; total: number }>('/activity'),

  markViewed: (itemId: string) =>
    fetchApi<void>(`/activity/items/${itemId}/view`, { method: 'POST' }),
  /** « Marquer comme non lu » : réapparaît dans /activity et clignote jusqu'à la prochaine ouverture */
  markUnread: (itemId: string) =>
    fetchApi<void>(`/activity/items/${itemId}/unread`, { method: 'POST' }),
};

// Unified menu API
export const menuApi = {
  getAll: () => fetchApi<import('@spok/shared').MenuItemConfig[]>('/menu'),
};

/** Entrée de menu vue par l'admin : défaut du code (MENU_REGISTRY) + valeur effective (surcharge). */
export type AdminMenuEntry = import('@spok/shared').MenuItemConfig & { defaultVisible: boolean; defaultAccess: import('@spok/shared').MenuAccess; overridden: boolean };

// Admin : surcharges du menu (visible / accès par clé) — écran /admin/views
export const adminMenuApi = {
  getAll: () => fetchApi<AdminMenuEntry[]>('/admin/menu'),
  saveOverrides: (overrides: import('@spok/shared').MenuOverride[]) =>
    fetchApi<{ overrides: import('@spok/shared').MenuOverride[] }>('/admin/menu/overrides', { method: 'PUT', body: JSON.stringify({ overrides }) }),
};

/** Surcharge de publication d'une annonce (AppConfig 'news_overrides') : masquée et/ou date qui remplace celle du code. */
export interface NewsOverride { id: string; hidden?: boolean; date?: string }

// Publication des nouveautés — lecture publique (/news se lit sans connexion), écriture admin (/admin/news)
export const newsApi = {
  getOverrides: () => fetchApi<NewsOverride[]>('/news/overrides'),
  saveOverrides: (overrides: NewsOverride[]) =>
    fetchApi<{ overrides: NewsOverride[] }>('/admin/news/overrides', { method: 'PUT', body: JSON.stringify({ overrides }) }),
};

export interface PerfEntry {
  timestamp: string;
  method: string;
  url: string;
  status: number;
  ms: number;
  kb: number;
  slow: boolean;
  heavy: boolean;
}

export interface PerfStats {
  totalRequests: number;
  slowCount: number;
  heavyCount: number;
  avgMs: number;
}

export interface PerfTopEntry {
  endpoint: string;
  count: number;
  avgMs: number;
  avgKb: number;
  slowCount: number;
  heavyCount: number;
}

export interface PerfData {
  stats: PerfStats;
  topSlow: PerfTopEntry[];
  entries: PerfEntry[];
}

export const adminPerfApi = {
  get: (params?: { slow?: boolean; heavy?: boolean; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.slow) qs.set('slow', 'true');
    if (params?.heavy) qs.set('heavy', 'true');
    if (params?.limit) qs.set('limit', String(params.limit));
    return fetchApi<PerfData>(`/admin/perf${qs.toString() ? '?' + qs : ''}`);
  },
  clear: () => fetchApi<{ ok: boolean }>('/admin/perf', { method: 'DELETE' }),
};

/** Volumétrie des données (2026-11-18) : taille, lignes, croissance et niveau de chaque table (lecture seule) */
export const adminVolumetryApi = {
  get: () => fetchApi<import('@spok/shared').VolumetryReport>('/admin/volumetry'),
  // Stockage de fichiers et corbeille du stockage (2026-11-26, apps/api/src/routes/admin/volumetry.ts)
  storage: () => fetchApi<import('@spok/shared').StorageReport>('/admin/volumetry/storage'),
  trash: () => fetchApi<import('@spok/shared').StorageTrashEntry[]>('/admin/volumetry/storage/trash'),
  purgeTrash: (ids: string[]) =>
    fetchApi<{ purged: number }>('/admin/volumetry/storage/trash/purge', { method: 'POST', body: JSON.stringify({ ids }) }),
  orphans: () => fetchApi<import('@spok/shared').StorageOrphan[]>('/admin/volumetry/storage/orphans'),
  trashOrphans: (keys: string[]) =>
    fetchApi<{ trashed: number }>('/admin/volumetry/storage/orphans/trash', { method: 'POST', body: JSON.stringify({ keys }) }),
};

export function isConflictError(error: unknown): error is ApiError & { details: { code: 'CONFLICT_DETECTED'; conflicts: Array<{ field: string; label: string; serverValue: unknown; clientValue: unknown }>; serverUpdatedAt: string } } {
  return error instanceof ApiError && error.statusCode === 409 && (error.details as any)?.code === 'CONFLICT_DETECTED';
}

// Contact form
export const contactApi = {
  submit: (data: { name: string; email: string; category: string; message: string }) =>
    fetchApi<{ success: boolean; itemId: string }>('/contact', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

export { ApiError };

/** Token d'accès valide (refresh proactif si expiré) — pour les flux hors fetchApi (SSE des séances). */
export async function getValidAccessToken(): Promise<string | null> {
  const token = localStorage.getItem('accessToken');
  if (token && !isTokenExpired(30)) return token;
  if (!refreshPromise) refreshPromise = tryRefreshToken().finally(() => { refreshPromise = null; });
  const ok = await refreshPromise;
  return ok ? localStorage.getItem('accessToken') : null;
}

export { API_URL as LIVE_API_URL };

export const liveSessionsApi = {
  /** Crée une séance préparée ; agenda = préparation initiale ; invitees = membres de la communauté sans accès au parent. */
  create: (parentSpaceId: string, name?: string, agenda?: Array<{ sourceItemId: string; includeChildren?: boolean }>, invitees?: string[], lockAll = false) =>
    fetchApi<LiveSessionState>('/live-sessions', { method: 'POST', body: JSON.stringify({ parentSpaceId, name, agenda, invitees, lockAll }) }),
  inviteCandidates: (parentSpaceId: string) =>
    fetchApi<LiveInviteCandidate[]>(`/live-sessions/invite-candidates?parentSpaceId=${encodeURIComponent(parentSpaceId)}`),
  invitees: (id: string) => fetchApi<LiveInvitee[]>(`/live-sessions/${id}/invitees`),
  invite: (id: string, userIds: string[]) =>
    fetchApi<LiveInvitee[]>(`/live-sessions/${id}/invitees`, { method: 'POST', body: JSON.stringify({ userIds }) }),
  uninvite: (id: string, userId: string) =>
    fetchApi<LiveInvitee[]>(`/live-sessions/${id}/invitees/${userId}`, { method: 'DELETE' }),
  listForParent: (parentSpaceId: string) =>
    fetchApi<LiveSessionSummary[]>(`/live-sessions?parentSpaceId=${encodeURIComponent(parentSpaceId)}`),
  // null : l'espace n'est pas une séance
  getBySpace: (spaceId: string) => fetchApi<LiveSessionState | null>(`/live-sessions/by-space/${spaceId}`),
  /** Séances en cours auxquelles je suis convié (bouton de l'en-tête). */
  ongoing: () => fetchApi<LiveSessionOngoing[]>('/live-sessions/ongoing'),
  join: (id: string) => fetchApi<LiveSessionState>(`/live-sessions/${id}/join`, { method: 'POST' }),
  setPresenters: (id: string, userIds: string[]) =>
    fetchApi<{ roles: LiveSessionState['roles'] }>(`/live-sessions/${id}/presenters`, { method: 'PUT', body: JSON.stringify({ userIds }) }),
  /** Afficher : une ligne de la préparation ({ agendaItemId }) ou un item ({ sourceItemId, sourceSpaceId? }). */
  display: (id: string, body: { agendaItemId: string } | { sourceItemId: string; sourceSpaceId?: string }) =>
    fetchApi<{ entry: LiveSessionEntry; displayed: LiveDisplayedItem }>(`/live-sessions/${id}/display`, {
      method: 'POST', body: JSON.stringify(body),
    }),
  /** Terminer : renvoie aussi le compte-rendu créé à la clôture (null si sa génération a échoué). */
  end: (id: string) => fetchApi<{ endedAt: string; reportItemId: string | null }>(`/live-sessions/${id}/end`, { method: 'POST' }),
  /** Compte-rendu d'une séance terminée (animateur) : crée la Note ou la régénère en gardant la section « Décisions ». */
  report: (id: string) => fetchApi<{ reportItemId: string }>(`/live-sessions/${id}/report`, { method: 'POST' }),
  start: (id: string) => fetchApi<{ liveAt: string }>(`/live-sessions/${id}/start`, { method: 'POST' }),
  /** Suite d'une séance terminée : nouvelle séance préparée (préparation non présentée + éléments présentés recopiés). */
  createSuite: (id: string, name?: string) =>
    fetchApi<LiveSessionState>(`/live-sessions/${id}/suite`, { method: 'POST', body: JSON.stringify({ name }) }),
  /** presenterNote (2026-12-05) : ajouté comme note du présentateur (jamais affichée). */
  addToAgenda: (id: string, sourceItemId: string, sourceSpaceId?: string, includeChildren = false, presenterNote = false, lockAll = false) =>
    fetchApi<LiveAgendaItem[]>(`/live-sessions/${id}/agenda`, { method: 'POST', body: JSON.stringify({ sourceItemId, sourceSpaceId, includeChildren, presenterNote, lockAll }) }),
  /** Ajout groupé d'éléments de l'espace parent en fin de préparation (panneau Préparation → « Ajouter des éléments »). */
  /** Ajout groupé ; sourceSpaceId = espace des éléments (absent = espace parent de la séance, 2026-12-04). */
  addToAgendaBulk: (id: string, items: Array<{ sourceItemId: string; includeChildren?: boolean }>, sourceSpaceId?: string, presenterNote = false, lockAll = false) =>
    fetchApi<LiveAgendaItem[]>(`/live-sessions/${id}/agenda/bulk`, { method: 'POST', body: JSON.stringify({ items, sourceSpaceId, presenterNote, lockAll }) }),
  sourceChildren: (id: string, sourceItemId: string) =>
    fetchApi<{ count: number }>(`/live-sessions/${id}/source-children?sourceItemId=${encodeURIComponent(sourceItemId)}`),
  removeFromAgenda: (id: string, agendaId: string) =>
    fetchApi<LiveAgendaItem[]>(`/live-sessions/${id}/agenda/${agendaId}`, { method: 'DELETE' }),
  reorderAgenda: (id: string, ids: string[]) =>
    fetchApi<LiveAgendaItem[]>(`/live-sessions/${id}/agenda/order`, { method: 'PUT', body: JSON.stringify({ ids }) }),
  /** Diffusion d'une ligne (2026-12-05) : élément source (description, contenus) — auteur de la ligne ou animateur. */
  agendaSource: (id: string, agendaId: string) => fetchApi<LiveAgendaSource>(`/live-sessions/${id}/agenda/${agendaId}/source`),
  /** Diffusion d'une ligne : description copiée ou non, contenus non copiés à l'affichage. */
  setAgendaShare: (id: string, agendaId: string, share: { shareDescription: boolean; hiddenContentIds: string[]; presenterNote?: boolean; noteSharedContentIds?: string[] }) =>
    fetchApi<LiveAgendaItem[]>(`/live-sessions/${id}/agenda/${agendaId}/share`, { method: 'PUT', body: JSON.stringify(share) }),
  /** Réservé (non diffusé) de l'élément affiché : description, contenus, notes — animateur / présentateurs. */
  privateNotes: (id: string) => fetchApi<LivePrivateNotes>(`/live-sessions/${id}/private-notes`),
  /** En direct : publie la description et/ou des contenus réservés de l'élément affiché (2026-12-06, « Tout
   *  verrouiller ») — l'affichage arrive par le flux. */
  publish: (id: string, body: { description?: boolean; contentIds?: string[] }) =>
    fetchApi<unknown>(`/live-sessions/${id}/publish`, { method: 'POST', body: JSON.stringify(body) }),
  pendingChildren: (id: string) => fetchApi<LivePendingChild[]>(`/live-sessions/${id}/pending-children`),
  reveal: (id: string, sourceItemId: string) =>
    fetchApi<{ child: Item }>(`/live-sessions/${id}/reveal`, { method: 'POST', body: JSON.stringify({ sourceItemId }) }),
};
