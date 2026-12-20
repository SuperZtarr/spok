/* Bloc « Confiance et parrainage » de la fiche d'administration d'un utilisateur (UserProfileModal, mode admin).
   Pourquoi : savoir qui est un inscrit. Confiance (bouton, effet immédiat), note libre (enregistrée à part) et parrain
   (recherche parmi les comptes). Repères informatifs, aucun droit associé (règle user-trust-sponsor).
   Prop : user (détail admin, GET /admin/users/:id). Textes d'aide : fiche admin-users. Réservé aux écrans /admin. */
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Save, ShieldCheck, X } from 'lucide-react';
import { ADMIN_NOTE_MAX, type AdminUserDetail, type UpdateUserTrustInput } from '@spok/shared';
import { adminApi } from '../../lib/api';
import { HelpHint } from '../../help/HelpHint';
import { pageHint } from '../../help/pageHint';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';

export function UserTrustPanel({ user }: { user: AdminUserDetail }) {
  const queryClient = useQueryClient();
  const [note, setNote] = useState(user.adminNote ?? '');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => setNote(user.adminNote ?? ''), [user.id, user.adminNote]);
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const mutation = useMutation({
    mutationFn: (data: UpdateUserTrustInput) => adminApi.users.setTrust(user.id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'user', user.id] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
  });

  const { data: found } = useQuery({
    queryKey: ['admin', 'users', 'sponsor-search', query],
    queryFn: () => adminApi.users.list({ search: query, pageSize: 8 }),
    enabled: query.length >= 2,
  });
  const candidates = query.length >= 2 ? (found?.data ?? []).filter((u) => u.id !== user.id) : [];
  const noteChanged = note.trim() !== (user.adminNote ?? '');

  return (
    <div className="pt-4 border-t border-border space-y-3">
      <div>
        <h3 className="font-medium">Confiance et parrainage</h3>
        <p className="text-xs text-muted-foreground">{pageHint('admin-users', 'trustBlock')}</p>
      </div>

      <HelpHint text={pageHint('admin-users', user.trustedAt ? 'trustRevoke' : 'trustGrant')}>
        <Button size="sm" variant="bordered" disabled={mutation.isPending} onClick={() => mutation.mutate({ trusted: !user.trustedAt })}>
          <ShieldCheck className="w-4 h-4 mr-1" />
          {user.trustedAt ? 'Retirer la confiance' : 'Marquer de confiance'}
        </Button>
      </HelpHint>
      {user.trustedAt && (
        <p className="text-xs text-muted-foreground">De confiance depuis le {new Date(user.trustedAt).toLocaleDateString('fr-FR')}</p>
      )}

      <div>
        <label htmlFor="admin-user-note" className="block text-sm font-medium mb-1">Note</label>
        <div className="flex items-center gap-2">
          <Input id="admin-user-note" value={note} maxLength={ADMIN_NOTE_MAX} onChange={(e) => setNote(e.target.value)} placeholder="Qui est-ce ?" />
          <Button size="sm" disabled={!noteChanged || mutation.isPending} onClick={() => mutation.mutate({ note: note.trim() || null })}>
            {mutation.isPending ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Save className="w-4 h-4 mr-1" />}
            Enregistrer la note
          </Button>
        </div>
      </div>

      <div>
        <p className="text-sm font-medium">Parrain</p>
        <p className="text-xs text-muted-foreground mb-1">{pageHint('admin-users', 'sponsor')}</p>
        <div className="flex items-center gap-2 text-sm mb-2">
          <span>{user.sponsoredBy?.name ?? 'Inscrit seul'}</span>
          {user.sponsoredBy && (
            <HelpHint text={pageHint('admin-users', 'sponsorClear')}>
              <button
                type="button"
                aria-label="Effacer le parrain"
                disabled={mutation.isPending}
                onClick={() => mutation.mutate({ sponsorId: null })}
                className="p-1 rounded text-muted-foreground hover:bg-accent"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </HelpHint>
          )}
        </div>
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Choisir un autre parrain (nom ou e-mail)..." aria-label="Choisir un parrain" />
        {candidates.length > 0 && (
          <ul className="mt-1 border border-border rounded max-h-40 overflow-y-auto">
            {candidates.map((u) => (
              <li key={u.id}>
                <button
                  type="button"
                  disabled={mutation.isPending}
                  onClick={() => { mutation.mutate({ sponsorId: u.id }); setSearch(''); setQuery(''); }}
                  className="w-full text-left px-2 py-1.5 text-sm hover:bg-accent"
                >
                  {u.name} <span className="text-xs text-muted-foreground">{u.email}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {mutation.isError && <p className="text-sm text-destructive">{(mutation.error as Error).message}</p>}
    </div>
  );
}
