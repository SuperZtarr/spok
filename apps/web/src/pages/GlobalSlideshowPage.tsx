/*
 * Page « Diaporama » (/slideshow, clé global-slideshow ; libellé dans MENU_REGISTRY, lu par menuLabel ; élément SPOK
 * cmxcacdnx00cgoiib8n1vhzj2) : les images (contenus Image) des espaces cochés, en diaporama plein écran (ui/Slideshow).
 * - Choix des espaces : cases à cocher rangées par communauté (lib/spaceScope) ; cocher un espace inclut ses
 *   sous-espaces (affichés cochés, grisés). Seuls les espaces lisibles sont proposés (GET /spaces) et l'API
 *   recoupe toujours avec eux. Choix, durée et ordre retenus dans le navigateur (localStorage, clés STORE_*).
 * - Communautés repliées par défaut, ouvertes au clic sur leur nom (plusieurs à la fois, retenues dans le navigateur) ;
 *   le nombre d'espaces retenus reste affiché sur le titre replié, pour qu'aucun choix ne soit caché.
 * - Données : GET /user/tasks?contentKind=IMAGE&spaceId=a,b,… par pages de PAGE_SIZE, TOUTES chargées
 *   automatiquement (aucune image écartée en silence) ; le total d'éléments restant est affiché pendant le chargement.
 *   Une image = un contenu Image (un élément à 3 images = 3 images).
 * - Ordre : chronologique (création de l'élément, puis position du contenu) ou aléatoire (mélangé à chaque choix).
 * - Lancer : depuis la première image, ou depuis la vignette cliquée.
 * - Largeur : toute la place disponible (pas de largeur maximale) ; le nombre de vignettes par ligne suit la place.
 * Aide : pages/help/global-slideshow.help.ts (zones data-help-zone="global-slideshow:<clé>").
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Building2, ChevronDown, ChevronRight, ImageIcon, Play, Presentation } from 'lucide-react';
import { menuLabel } from '@spok/shared';
import { spacesApi, userTasksApi } from '../lib/api';
import { groupSpacesByCommunity, withDescendants, type SpaceScopeGroup } from '../lib/spaceScope';
import { PageHelpButton } from '../help/PageHelpButton';
import { HelpHint } from '../help/HelpHint';
import { Slideshow, type SlideshowImage } from '../components/ui/Slideshow';
import { help } from './help/global-slideshow.help';

const PAGE_SIZE = 500;
const INTERVALS = [3, 5, 10, 20] as const;
type Order = 'date' | 'random';
const STORE_SPACES = 'spok-slideshow-spaces';
const STORE_INTERVAL = 'spok-slideshow-interval';
const STORE_ORDER = 'spok-slideshow-order';
const STORE_OPEN = 'spok-slideshow-open-communities';
const H = help.hints!;

function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch { return fallback; }
}

/** Clé de repli d'un groupe : la communauté, sinon le libellé (« Espaces personnels », « Sans communauté »). */
const groupKey = (g: SpaceScopeGroup) => g.communityId ?? g.label;

/** Mélange de Fisher-Yates (copie). */
function shuffle<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const SELECT = 'px-2 py-1.5 text-sm border border-border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-primary/50';

export function GlobalSlideshowPage() {
  const [checked, setChecked] = useState<string[]>(() => readStored<string[]>(STORE_SPACES, []));
  const [intervalSec, setIntervalSec] = useState<number>(() => readStored<number>(STORE_INTERVAL, 5));
  const [order, setOrder] = useState<Order>(() => readStored<Order>(STORE_ORDER, 'date'));
  const [openGroups, setOpenGroups] = useState<string[]>(() => readStored<string[]>(STORE_OPEN, []));
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const [startAt, setStartAt] = useState<number | null>(null);

  useEffect(() => { localStorage.setItem(STORE_SPACES, JSON.stringify(checked)); }, [checked]);
  useEffect(() => { localStorage.setItem(STORE_INTERVAL, JSON.stringify(intervalSec)); }, [intervalSec]);
  useEffect(() => { localStorage.setItem(STORE_ORDER, JSON.stringify(order)); }, [order]);
  useEffect(() => { localStorage.setItem(STORE_OPEN, JSON.stringify(openGroups)); }, [openGroups]);

  const { data: allSpaces } = useQuery({ queryKey: ['spaces', 'all'], queryFn: () => spacesApi.list() });
  const groups = useMemo(() => groupSpacesByCommunity(allSpaces || []), [allSpaces]);

  // Espaces cochés encore lisibles, étendus à leurs sous-espaces
  const { scopeIds, included } = useMemo(() => {
    const spaces = allSpaces || [];
    const valid = checked.filter((id) => spaces.some((s) => s.id === id));
    const ids = new Set<string>();
    for (const id of valid) for (const d of withDescendants(spaces, id)) ids.add(d);
    // « inclus » = couverts par un ancêtre coché (affichés cochés, grisés)
    const inc = new Set<string>();
    for (const id of valid) for (const d of withDescendants(spaces, id).slice(1)) inc.add(d);
    return { scopeIds: Array.from(ids).sort(), included: inc };
  }, [checked, allSpaces]);

  const toggle = (id: string) =>
    setChecked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const toggleGroup = (key: string) =>
    setOpenGroups((prev) => (prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]));

  const { data, isLoading, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ['global-slideshow', scopeIds],
    queryFn: ({ pageParam }) => userTasksApi.list({ contentKind: 'IMAGE', spaceId: scopeIds.join(','), page: pageParam, pageSize: PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    enabled: scopeIds.length > 0,
  });

  // Toutes les pages chargées d'office : le diaporama porte sur toutes les images du périmètre
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage) fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const chronological = useMemo<SlideshowImage[]>(() => {
    const items = (data?.pages.flatMap((p) => p.data) || []) as any[];
    return [...items]
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
      .flatMap((item) => (item.contents ?? [])
        .filter((c: any) => c.kind === 'IMAGE' && c.url)
        .map((c: any) => ({
          key: c.id,
          url: c.url,
          title: c.name || item.title,
          itemId: item.id,
          itemTitle: item.title,
          spaceId: item.spaceId,
          spaceName: item.spaceName,
        })));
  }, [data]);

  const images = useMemo(
    () => (order === 'random' ? shuffle(chronological) : chronological),
    // shuffleSeed : nouveau mélange à chaque choix de « Au hasard »
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chronological, order, shuffleSeed],
  );

  const loadedItems = data?.pages.reduce((n, p) => n + p.data.length, 0) ?? 0;
  const remaining = Math.max(0, (data?.pages[0]?.total ?? 0) - loadedItems);
  const loading = scopeIds.length > 0 && (isLoading || remaining > 0);
  const closeSlideshow = useCallback(() => setStartAt(null), []);

  return (
    <div className="flex-1 overflow-auto p-6">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-3">
            <Presentation className="w-6 h-6 text-primary" />
            <h1 className="text-2xl font-bold">{menuLabel('global-slideshow')}</h1>
            <span className="text-sm text-muted-foreground">
              ({images.length} image{images.length > 1 ? 's' : ''}{loading ? ' +' : ''})
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2" data-help-zone="global-slideshow:reglages">
              <HelpHint text={H.reglages}>
                <select value={intervalSec} onChange={(e) => setIntervalSec(Number(e.target.value))} aria-label="Durée de chaque image" className={SELECT}>
                  {INTERVALS.map((s) => <option key={s} value={s}>{s} secondes</option>)}
                </select>
              </HelpHint>
              <select
                value={order}
                onChange={(e) => { setOrder(e.target.value as Order); setShuffleSeed((n) => n + 1); }}
                aria-label="Ordre de passage"
                className={SELECT}
              >
                <option value="date">Plus ancienne d'abord</option>
                <option value="random">Au hasard</option>
              </select>
            </div>
            <span data-help-zone="global-slideshow:lancer">
              <HelpHint text={H.lancer}>
                <button
                  type="button"
                  onClick={() => setStartAt(0)}
                  disabled={images.length === 0 || loading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium border border-border rounded-md bg-card hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Play className="w-4 h-4" />Lancer
                </button>
              </HelpHint>
            </span>
            <PageHelpButton pageKey="global-slideshow" />
          </div>
        </div>

        <div className="flex flex-col md:flex-row gap-6">
          <aside
            className="md:w-72 flex-shrink-0 md:max-h-[calc(100vh-12rem)] overflow-auto rounded-lg border border-border bg-card/50 p-3"
            data-help-zone="global-slideshow:espaces"
            aria-label="Espaces à montrer"
          >
            {groups.length === 0 && <p className="text-sm text-muted-foreground">Chargement des espaces…</p>}
            {groups.map((g) => {
              const key = groupKey(g);
              const open = openGroups.includes(key);
              const Chevron = open ? ChevronDown : ChevronRight;
              const selected = g.spaces.filter(({ space }) => scopeIds.includes(space.id)).length;
              return (
              <div key={key} className="mb-1 last:mb-0">
                <button
                  type="button"
                  onClick={() => toggleGroup(key)}
                  aria-expanded={open}
                  className="flex w-full items-center gap-1.5 px-1 py-1 rounded text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:bg-accent"
                >
                  <Chevron className="w-3.5 h-3.5 flex-shrink-0" />
                  <Building2 className="w-3.5 h-3.5 flex-shrink-0" />
                  <span className="flex-1 min-w-0 truncate">{g.label}</span>
                  {selected > 0 && (
                    <span className="flex-shrink-0 text-foreground" aria-label={`${selected} espace${selected > 1 ? 's' : ''} retenu${selected > 1 ? 's' : ''}`}>
                      {selected}
                    </span>
                  )}
                </button>
                {open && g.spaces.map(({ space, depth }) => {
                  const inc = included.has(space.id);
                  return (
                    <label
                      key={space.id}
                      className={`flex items-center gap-2 py-0.5 pr-1 rounded text-sm hover:bg-accent ${inc ? 'text-muted-foreground' : ''}`}
                      style={{ paddingLeft: `${0.25 + depth * 1}rem` }}
                    >
                      <input
                        type="checkbox"
                        checked={inc || checked.includes(space.id)}
                        disabled={inc}
                        onChange={() => toggle(space.id)}
                      />
                      <span className="truncate">{space.name}</span>
                    </label>
                  );
                })}
              </div>
              );
            })}
          </aside>

          <section className="flex-1 min-w-0" data-help-zone="global-slideshow:vignettes">
            {scopeIds.length === 0 ? (
              <div className="text-center py-16 text-muted-foreground">
                <Presentation className="w-12 h-12 mx-auto mb-4 opacity-40" />
                <p>Cochez un ou plusieurs espaces pour voir leurs images.</p>
              </div>
            ) : loading && images.length === 0 ? (
              <div className="text-center py-16 text-muted-foreground">Chargement…</div>
            ) : images.length === 0 ? (
              <div className="text-center py-16 text-muted-foreground">
                <ImageIcon className="w-12 h-12 mx-auto mb-4 opacity-40" />
                <p>{help.empty}</p>
              </div>
            ) : (
              <>
                {loading && (
                  <p className="mb-3 text-xs text-muted-foreground">
                    Chargement : {remaining} élément{remaining > 1 ? 's' : ''} restant{remaining > 1 ? 's' : ''}…
                  </p>
                )}
                <div className="grid grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2">
                  {images.map((img, i) => (
                    <button
                        key={img.key}
                        type="button"
                        onClick={() => setStartAt(i)}
                        disabled={loading}
                        aria-label={`Démarrer le diaporama à « ${img.title} »`}
                        className="block w-full aspect-square overflow-hidden rounded-md border border-border bg-muted hover:ring-2 hover:ring-primary/50 disabled:cursor-wait"
                      >
                        <img src={img.url} alt={img.title} loading="lazy" className="w-full h-full object-cover" />
                      </button>
                  ))}
                </div>
              </>
            )}
          </section>
        </div>
      </div>

      {startAt !== null && images.length > 0 && (
        <Slideshow images={images} startIndex={startAt} intervalSec={intervalSec} onClose={closeSlideshow} />
      )}
    </div>
  );
}
