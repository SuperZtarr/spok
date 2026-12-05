/* Liste des communautés avec leurs espaces en arborescence (accueil/communautés).
   Couverture : CoverImage (seul rendu cadré des couvertures, components/ui/CoverImage.tsx).
   Visibilité de chaque carte : VisibilityPill sur la cover (lue sur visibility, jamais isPublic).
   Groupes de communautés (2026-11-27) : CommunityGroupSelector en tête ; chaque section ne montre que les communautés
   du groupe actif (même filtre et même groupe actif que la sidebar, lib/communityGroupFilter). */
import { useState, useMemo, forwardRef, useImperativeHandle, useRef } from 'react';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Users, Globe, Lock, Crown, User, Eye, X, AlertTriangle, Search, ArrowRight, Clock, LogIn, Mail, ShieldCheck } from 'lucide-react';
import { communitiesApi } from '../../lib/api';
import { useAuthStore } from '../../stores/auth';
import { CommunityCard } from '../ui/CommunityCard';
import { VisibilityPill } from '../ui/VisibilityPill';
import { DevModalBadge } from '../ui/DevModalBadge';
import { FieldHelp } from '../../help/FieldHelp';
import { CommunityGroupSelector } from '../CommunityGroupSelector';
import { useCommunityGroups } from '../../hooks/useCommunityGroups';
import { useCommunityGroupFilterStore } from '../../stores/communityGroupFilter';
import { filterCommunitiesByGroup } from '../../lib/communityGroupFilter';
import { CoverImage } from '../ui/CoverImage';

type CreateStep = 'awareness' | 'form';

export interface CommunityListViewHandle {
  openCreate: () => void;
}

export const CommunityListView = forwardRef<CommunityListViewHandle>(function CommunityListView(_props, ref) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore(s => s.user);
  const [showCreate, setShowCreate] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(dialogRef, showCreate);
  const [step, setStep] = useState<CreateStep>('awareness');
  const [searchExisting, setSearchExisting] = useState('');
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [wantPublic, setWantPublic] = useState(false);

  useImperativeHandle(ref, () => ({
    openCreate: () => setShowCreate(true),
  }));

  const { data: communities, isLoading } = useQuery({
    queryKey: ['communities', user?.id || 'public'],
    queryFn: communitiesApi.list,
  });

  const { data: publicCommunities } = useQuery({
    queryKey: ['communities-public'],
    queryFn: communitiesApi.listPublic,
  });

  const filteredPublicCommunities = useMemo(() => {
    if (!publicCommunities || !searchExisting.trim()) return publicCommunities || [];
    const q = searchExisting.toLowerCase();
    return publicCommunities.filter(c =>
      c.name.toLowerCase().includes(q) || c.description?.toLowerCase().includes(q)
    );
  }, [publicCommunities, searchExisting]);

  const createMutation = useMutation({
    mutationFn: (data: { name: string; description: string; visibility: 'OPEN' | 'PRIVATE' }) =>
      communitiesApi.create(data),
    onSuccess: (community) => {
      queryClient.invalidateQueries({ queryKey: ['communities'] });
      queryClient.invalidateQueries({ queryKey: ['communities-public'] });
      closeCreate();
      navigate(`/communities/${community.id}/settings`);
    },
  });

  const joinMutation = useMutation({
    mutationFn: (id: string) => communitiesApi.join(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['communities'] });
      queryClient.invalidateQueries({ queryKey: ['communities-public'] });
      queryClient.invalidateQueries({ queryKey: ['sidebar-spaces'] });
    },
  });

  const leaveMutation = useMutation({
    mutationFn: (id: string) => communitiesApi.leave(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['communities'] });
      queryClient.invalidateQueries({ queryKey: ['communities-public'] });
      queryClient.invalidateQueries({ queryKey: ['sidebar-spaces'] });
    },
  });

  const muteMutation = useMutation({
    mutationFn: ({ id, muted }: { id: string; muted: boolean }) =>
      communitiesApi.setMuted(id, muted),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['communities'] });
    },
  });

  const { groups: personalGroups } = useCommunityGroups();
  const activeGroup = useCommunityGroupFilterStore((s) => s.active);

  const joinableCommunities = useMemo(() => {
    if (!publicCommunities) return [];
    if (!communities) return publicCommunities;
    const myIds = new Set(communities.map(c => c.id));
    return publicCommunities.filter(c => !myIds.has(c.id));
  }, [publicCommunities, communities]);

  const closeCreate = () => {
    setShowCreate(false);
    setStep('awareness');
    setSearchExisting('');
    setNewName('');
    setNewDescription('');
    setWantPublic(false);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (newName.trim() && newDescription.trim()) {
      createMutation.mutate({
        name: newName.trim(),
        description: newDescription.trim(),
        visibility: wantPublic ? 'OPEN' : 'PRIVATE',
      });
    }
  };

  if (isLoading) {
    return <div className="p-8 text-center text-muted-foreground">Chargement...</div>;
  }

  const ownerCommunities    = (communities || []).filter(c => c.role === 'OWNER');
  const memberCommunities   = (communities || []).filter(c => c.role === 'MEMBER');
  const viewerCommunities   = (communities || []).filter(c => c.role === 'VIEWER');
  const invitedCommunities  = (communities || []).filter(c => c.role === 'INVITED');
  const publicNonMember     = (communities || []).filter(c => c.role === null);
  const adminViewCommunities = (communities || []).filter(c => c.role === 'ADMIN_VIEW');

  const renderJoinableCard = (community: any) => (
    <div
      key={community.id}
      className="relative border border-dashed border-border rounded-xl overflow-hidden hover:border-primary/50 hover:shadow-md transition-all bg-card"
    >
      <div className="relative">
        {community.coverUrl ? (
          <div className="aspect-[3/1] overflow-hidden">
            <CoverImage src={community.coverUrl} position={(community as any).coverPosition} positionX={(community as any).coverPositionX} zoom={(community as any).coverZoom} className="w-full h-full" />
          </div>
        ) : (
          <div className="aspect-[3/1] bg-gradient-to-r from-primary/10 to-primary/5" />
        )}
        <VisibilityPill visibility={community.visibility} className="absolute top-2 left-2" />
        <div className="absolute -bottom-4 left-4">
          {community.avatarUrl ? (
            <img src={community.avatarUrl} alt="" className="w-12 h-12 rounded-xl border-4 border-background object-cover shadow" />
          ) : community.coverUrl ? (
            <img src={community.coverUrl} alt="" className="w-12 h-12 rounded-xl border-4 border-background object-cover shadow" style={{ objectPosition: 'top right' }} />
          ) : (
            <div className="w-12 h-12 rounded-xl border-4 border-background bg-primary/10 flex items-center justify-center shadow">
              <Users className="w-5 h-5 text-primary" />
            </div>
          )}
        </div>
      </div>
      <div className="pt-8 px-4 pb-4">
        <div className="flex items-center gap-2">
          <h3 className="font-semibold truncate">{community.name}</h3>
        </div>
        {community.description && (
          <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{community.description}</p>
        )}
        <div className="flex items-center gap-3 mt-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1"><Users className="w-3.5 h-3.5" />{community.memberCount} membre{community.memberCount > 1 ? 's' : ''}</span>
        </div>
        <button
          type="button"
          onClick={() => joinMutation.mutate(community.id)}
          disabled={joinMutation.isPending}
          className="flex items-center gap-1.5 mt-3 px-3 py-1.5 text-xs font-medium bg-primary text-primary-foreground rounded-md hover:bg-primary/90 disabled:opacity-50"
        >
          <LogIn className="w-3.5 h-3.5" />
          Rejoindre
        </button>
      </div>
    </div>
  );

  type SectionDef = { title: string; icon: typeof Crown; iconColor: string; items: any[]; renderCard: (c: any) => React.ReactNode };
  const sections: SectionDef[] = [
    { title: 'Propriétaire',        icon: Crown,       iconColor: 'text-amber-500',          items: ownerCommunities,    renderCard: (c) => <CommunityCard key={c.id} community={c} onMute={(muted) => muteMutation.mutate({ id: c.id, muted })} isMutePending={muteMutation.isPending} /> },
    { title: 'Membre',              icon: User,        iconColor: 'text-foreground',          items: memberCommunities,   renderCard: (c) => <CommunityCard key={c.id} community={c} onMute={(muted) => muteMutation.mutate({ id: c.id, muted })} isMutePending={muteMutation.isPending} onLeave={() => { if (confirm(`Quitter la communauté "${c.name}" ?`)) leaveMutation.mutate(c.id); }} isLeavePending={leaveMutation.isPending} /> },
    { title: 'Visiteur',            icon: Eye,         iconColor: 'text-muted-foreground',    items: viewerCommunities,   renderCard: (c) => <CommunityCard key={c.id} community={c} onMute={(muted) => muteMutation.mutate({ id: c.id, muted })} isMutePending={muteMutation.isPending} /> },
    { title: 'Invitations en attente', icon: Mail,     iconColor: 'text-orange-500',          items: invitedCommunities,  renderCard: (c) => <CommunityCard key={c.id} community={c} /> },
    { title: 'Communautés publiques',  icon: Globe,    iconColor: 'text-green-500',           items: [...publicNonMember, ...joinableCommunities.filter(jc => !publicNonMember.some((p: any) => p.id === jc.id))], renderCard: (c) => c.role === null ? <CommunityCard key={c.id} community={c} /> : renderJoinableCard(c) },
    { title: 'Autres communautés',  icon: ShieldCheck, iconColor: 'text-purple-500',          items: adminViewCommunities, renderCard: (c) => <CommunityCard key={c.id} community={c} /> },
  ];
  const allCommunityIds = [...new Set(sections.flatMap(s => s.items.map((c: { id: string }) => c.id)))];
  for (const section of sections) section.items = filterCommunitiesByGroup(section.items, personalGroups, activeGroup);

  return (
    <div className="p-4 md:p-6 flex-1 overflow-auto" data-tour="communities-grid" data-help-zone="communities:grille">
      {user && allCommunityIds.length > 0 && (
        <CommunityGroupSelector communityIds={allCommunityIds} className="max-w-sm mb-6" />
      )}
      {sections.every(s => s.items.length === 0) ? (
        <div className="flex items-center justify-center py-16">
          <div className="text-center">
            <Users className="w-12 h-12 mx-auto mb-4 text-muted-foreground opacity-50" />
            <p className="text-lg font-medium">Aucune communauté</p>
            <p className="text-sm text-muted-foreground">Vous ne faites partie d'aucune communauté pour le moment.</p>
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          {sections.map(({ title, icon: Icon, iconColor, items, renderCard }) => {
            if (items.length === 0) return null;
            return (
              <section key={title}>
                <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-3 flex items-center gap-2">
                  <Icon className={`w-4 h-4 ${iconColor}`} />
                  {title}
                  <span className="text-xs font-normal">({items.length})</span>
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {items.map(renderCard)}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Modale de création */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={closeCreate}>
          <div ref={dialogRef} className="outline-none bg-card border border-border rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 py-4 border-b border-border">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                {step === 'awareness' ? 'Créer une communauté' : 'Informations'}
                <DevModalBadge name="CommunityListView (création)" />
              </h2>
              <button onClick={closeCreate} title="Fermer" aria-label="Fermer" className="p-1 rounded-md hover:bg-accent">
                <X className="w-5 h-5" />
              </button>
            </div>

            {step === 'awareness' ? (
              <div className="px-6 py-5 space-y-5">
                <div className="flex gap-3 p-4 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
                  <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
                  <div className="text-sm space-y-2">
                    <p className="font-medium text-amber-800 dark:text-amber-200">Créer une communauté est un engagement</p>
                    <p className="text-amber-700 dark:text-amber-300">Une communauté regroupe des personnes autour d'un sujet commun. En tant que créateur, vous en serez le propriétaire et devrez :</p>
                    <ul className="list-disc pl-4 text-amber-700 dark:text-amber-300 space-y-1">
                      <li>Rédiger une description claire de son objet</li>
                      <li>Inviter et accueillir les membres</li>
                      <li>Organiser les espaces et le contenu</li>
                      <li>Administrer régulièrement (modération, mises à jour)</li>
                    </ul>
                  </div>
                </div>

                <div className="space-y-3">
                  <p className="text-sm font-medium">Vérifiez d'abord qu'elle n'existe pas déjà :</p>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <input
                      value={searchExisting}
                      onChange={(e) => setSearchExisting(e.target.value)}
                      placeholder="Rechercher parmi les communautés publiques..."
                      className="w-full pl-9 pr-3 py-2 text-sm border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-primary/50"
                      autoFocus
                    />
                  </div>
                  {filteredPublicCommunities.length > 0 ? (
                    <div className="border border-border rounded-md divide-y divide-border max-h-48 overflow-y-auto">
                      {filteredPublicCommunities.map(c => (
                        <div key={c.id} className="flex items-center justify-between px-3 py-2 text-sm">
                          <div className="min-w-0">
                            <span className="font-medium truncate block">{c.name}</span>
                            {c.description && <span className="text-xs text-muted-foreground truncate block">{c.description}</span>}
                          </div>
                          <span className="text-xs text-muted-foreground flex-shrink-0 ml-2">
                            {c.memberCount} membre{c.memberCount > 1 ? 's' : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : searchExisting.trim() ? (
                    <p className="text-xs text-muted-foreground italic">Aucune communauté publique trouvée.</p>
                  ) : null}
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    onClick={() => { if (searchExisting.trim() && !newName) setNewName(searchExisting.trim()); setStep('form'); }}
                    className="flex items-center gap-2 px-4 py-2 text-sm bg-primary text-primary-foreground rounded-md hover:bg-primary/90"
                  >
                    Je comprends, continuer
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCreate} className="px-6 py-5 space-y-4">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Nom <span className="text-destructive">*</span></label>
                  <input
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Ex : Équipe Marketing, Club Photo..."
                    className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-primary/50"
                    required
                    autoFocus
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Description <span className="text-destructive">*</span></label>
                  <textarea
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    placeholder="Décrivez l'objet de cette communauté, ses membres cibles, ses objectifs..."
                    rows={3}
                    className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-primary/50 resize-none"
                    required
                  />
                  <FieldHelp page="communities" field="description" className="text-xs text-muted-foreground" />
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">Visibilité</label>
                  <div className="space-y-2">
                    <label className="flex items-start gap-3 p-3 rounded-lg border border-border hover:bg-accent/50 cursor-pointer transition-colors">
                      <input type="radio" name="visibility" checked={!wantPublic} onChange={() => setWantPublic(false)} className="mt-0.5 accent-primary" />
                      <div>
                        <div className="flex items-center gap-1.5 text-sm font-medium"><Lock className="w-3.5 h-3.5" />Privée</div>
                        <p className="text-xs text-muted-foreground mt-0.5">Accessible uniquement sur invitation. Vous pourrez la rendre publique plus tard.</p>
                      </div>
                    </label>
                    <label className="flex items-start gap-3 p-3 rounded-lg border border-border hover:bg-accent/50 cursor-pointer transition-colors">
                      <input type="radio" name="visibility" checked={wantPublic} onChange={() => setWantPublic(true)} className="mt-0.5 accent-primary" />
                      <div>
                        <div className="flex items-center gap-1.5 text-sm font-medium"><Globe className="w-3.5 h-3.5" />Publique</div>
                        <p className="text-xs text-muted-foreground mt-0.5">Visible par tous, n'importe qui peut la rejoindre.</p>
                      </div>
                    </label>
                  </div>
                  {wantPublic && (
                    <div className="flex gap-2 p-3 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-xs text-blue-700 dark:text-blue-300">
                      <Clock className="w-4 h-4 flex-shrink-0 mt-0.5" />
                      <p>La communauté sera créée en <strong>privé</strong> et une demande de publication sera envoyée à un administrateur pour validation. Vous pourrez commencer à l'organiser immédiatement.</p>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2">
                  <button type="button" onClick={() => setStep('awareness')} className="text-sm text-muted-foreground hover:text-foreground">Retour</button>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={closeCreate} className="px-3 py-2 text-sm border border-border rounded-md hover:bg-accent">Annuler</button>
                    <button
                      type="submit"
                      disabled={!newName.trim() || !newDescription.trim() || createMutation.isPending}
                      className="px-4 py-2 text-sm bg-primary text-primary-foreground rounded-md hover:bg-primary/90 disabled:opacity-50"
                    >
                      {createMutation.isPending ? 'Création...' : 'Créer la communauté'}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
});
