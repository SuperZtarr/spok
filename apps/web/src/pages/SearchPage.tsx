/*
 * Recherche avancée (/search?q=...). Catégories (boutons, titres, noms au pluriel, sections gardées sous filtre d'item,
 * réservées aux connectés) : registre SEARCH_CATEGORY_REGISTRY (@spok/shared), icônes via constants/viewIcons — ne pas
 * les réénumérer ici (centralisation des référentiels, 2026-11-18).
 * Catégorie Utilisateurs masquée sans connexion ; e-mail, rôle et compteurs affichés seulement si l'API les renvoie, en mode admin (règle search-users-scope).
 * Portée par défaut = espace/communauté d'où la recherche est lancée (?spaceId= / ?communityId=,
 * posés par lib/searchScope) ; l'utilisateur élargit explicitement (« Toute la communauté », « Partout »).
 * Tout l'état vit dans l'URL ; modifier plusieurs paramètres → updateParams (un seul setSearchParams).
 * Plusieurs mots : une pastille par mot (dès 2 mots) règle sa présence, obligatoire / au moins un / exclu (?any= et ?not=
 * répétables). Découpage et règles dans searchWords (@spok/shared), le même que l'API : ne pas redécouper ici.
 * Une ligne d'aide (FieldHelp) annonce ce choix dès l'arrivée, avant les 2 mots, et l'explique sur téléphone, où l'infobulle
 * des pastilles ne s'affiche pas au survol : ne pas la remplacer par une infobulle seule.
 * Spec SPOK « Recherche [SearchPage] » : dès 1 caractère, 10 résultats par page. Pagination PAR SECTION :
 * plusieurs sections → les 10 premiers de chacune, titre « 10 sur N » et bouton « Voir les M autres … » (SeeAll) qui
 * bascule sur cette section en gardant les catégories d'avant dans ?from= ; un bandeau propose alors
 * « Toutes les catégories » (les restaure). Cocher/décocher une catégorie à la main efface ?from= ;
 * une seule section → chevrons. Filtres d'items (type, statut, tags) : l'API ne renvoie plus que Items et
 * Contributions (itemFiltersActive). Filtre Contenu (?contentKind=, 2026-12-17) : éléments ayant au moins un contenu de
 * cette sorte, options tirées du registre ITEM_CONTENT_KIND_DEFS (@spok/shared) — ne pas réécrire la liste ici.
 * Recherche par filtres seuls (2026-12-10) : sans mot, un type, un statut, un tag ou un contenu
 * lance la recherche (searchCanRun) et seuls les items sont listés (listedWithoutWords du registre). Filtre Tag toujours actif, valeur = NOM du tag (?tagIds=nom) : tags visibles
 * de l'espace choisi, sinon tags utilisés dans les espaces lisibles de la communauté ou de partout (GET /search/tags).
 * Items et contributions regroupés sous des en-têtes « Communauté › Espace » (groupBySpace) : l'API les trie
 * dans cet ordre, les groupes sont donc consécutifs — ne pas retrier côté client.
 * Catégories en vraies cases à cocher (<input type="checkbox">, sans cadre de bouton) après « Chercher dans : »
 * (2026-12-18) : un cadre de bouton ne se lisait pas comme sélectionnable. Section Contenus (2026-12-17) :
 * un contenu trouvé (icône de sa sorte, constants/itemContentIcons), « dans » son élément, clic = fiche de l'élément.
 * Mobile (< sm) : seul le champ de saisie reste collé (l'en-tête passe en `contents` pour que le collage vaille
 * sur toute la page), types sur une ligne défilante, filtres repliés derrière « Filtres » (filtersOpen).
 * Desktop : tout l'en-tête reste collé, filtres toujours dépliés. Ne pas recoller tout l'en-tête en mobile :
 * il prenait 70 % de l'écran et masquait les résultats.
 */
import { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, X, Building2, FolderKanban, Globe, Shield, ChevronLeft, ChevronRight, ChevronDown, Tag, SlidersHorizontal, FileText } from 'lucide-react';
import { ITEM_CONTENT_ICONS } from '../constants/itemContentIcons';
import {
  ITEM_TYPES, DEFAULT_TYPE_LABELS, DEFAULT_STATUSES, nextSearchWordMode, resolveSearchWords,
  SEARCH_CATEGORY_REGISTRY, DEFAULT_SEARCH_TYPES, getSearchCategory, searchCategoriesShown, searchCategoriesPhrase,
  searchCanRun, ITEM_CONTENT_KIND_DEFS, itemContentKindDef,
} from '@spok/shared';
import type { SearchWord, SearchWordMode, SearchCategory } from '@spok/shared';
import { getViewIcon } from '../constants/viewIcons';
import { searchApi, communitiesApi, spacesApi, tagsApi } from '../lib/api';
import { PageHelpButton } from '../help/PageHelpButton';
import { HelpHint } from '../help/HelpHint';
import { FieldHelp } from '../help/FieldHelp';
import { pageHint } from '../help/pageHint';
import { useAuthStore } from '../stores/auth';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Select } from '../components/ui/Select';

/** Catégories de recherche : registre SEARCH_CATEGORY_REGISTRY (@spok/shared) ; icône résolue par constants/viewIcons. */
type EntityType = SearchCategory;
const entityOf = (type: EntityType) => {
  const category = getSearchCategory(type);
  return { ...category, icon: getViewIcon(category.icon) };
};

const PAGE_SIZE = 10;

/** Pastille d'un mot selon sa présence demandée : libellé, style, clé de l'infobulle (hints de la fiche « search »). */
const WORD_MODES: Record<SearchWordMode, { label: string; className: string; hint: string }> = {
  required: { label: 'obligatoire', className: 'bg-primary text-primary-foreground border-primary', hint: 'wordRequired' },
  any: { label: 'au moins un', className: 'bg-background text-primary border-primary border-dashed', hint: 'wordAny' },
  excluded: { label: 'exclu', className: 'bg-destructive/10 text-destructive border-destructive/40', hint: 'wordExcluded' },
};

/** Réécrit ?any= et ?not= d'après les mots : ne garde que les mots présents dans q et non obligatoires. */
function writeWordModes(params: URLSearchParams, words: SearchWord[]) {
  params.delete('any');
  params.delete('not');
  for (const { text, mode } of words) {
    if (mode === 'any') params.append('any', text);
    if (mode === 'excluded') params.append('not', text);
  }
}

/** Regroupe des résultats déjà triés communauté › espace (API) en groupes consécutifs « Communauté › Espace ». */
function groupBySpace<T extends { spaceId: string; spaceName: string; communityName: string | null }>(rows: T[]) {
  const groups: { spaceId: string; spaceName: string; communityName: string; rows: T[] }[] = [];
  for (const row of rows) {
    const last = groups[groups.length - 1];
    if (last && last.spaceId === row.spaceId) last.rows.push(row);
    else groups.push({ spaceId: row.spaceId, spaceName: row.spaceName, communityName: row.communityName ?? 'Espaces personnels', rows: [row] });
  }
  return groups;
}

/** En-tête d'un groupe de résultats : communauté › espace (lien vers l'espace). */
function GroupHeader({ communityName, spaceName, spaceId }: { communityName: string; spaceName: string; spaceId: string }) {
  return (
    <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-3 mb-1.5 first:mt-0">
      <Building2 className="w-3.5 h-3.5" />
      <span>{communityName}</span>
      <ChevronRight className="w-3 h-3" />
      <Link to={`/spaces/${spaceId}`} className="font-medium text-foreground hover:underline">{spaceName}</Link>
    </div>
  );
}

const typeLabel = (t: string) => DEFAULT_TYPE_LABELS[t]?.labelShort ?? t;
const statusLabel = (s: string) => DEFAULT_STATUSES.find((st) => st.id === s)?.label ?? s;

function formatRelativeDate(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return "Aujourd'hui";
  if (diffDays === 1) return 'Hier';
  if (diffDays < 7) return `Il y a ${diffDays}j`;
  if (diffDays < 30) return `Il y a ${Math.floor(diffDays / 7)} sem.`;
  return date.toLocaleDateString('fr-FR');
}

/** Surligne chaque occurrence des mots cherchés ; les plus longs d'abord, pour qu'un mot inclus dans un autre ne le coupe pas. */
function Highlight({ text, words }: { text: string | null; words: string[] }) {
  if (!text || words.length === 0) return <>{text}</>;
  const alternatives = [...words]
    .sort((a, b) => b.length - a.length)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  // split avec groupe capturant : les indices impairs sont les occurrences trouvées
  const parts = text.split(new RegExp(`(${alternatives.join('|')})`, 'gi'));
  return (
    <>
      {parts.map((part, i) => i % 2 === 1
        ? <mark key={i} className="bg-primary/20 text-foreground rounded px-0.5">{part}</mark>
        : part)}
    </>
  );
}

export function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const user = useAuthStore(s => s.user);

  // All state lives in URL params — local search input synced via debounce
  const qParam = searchParams.get('q') || '';
  const typesParam = searchParams.get('types') || DEFAULT_SEARCH_TYPES;
  const communityIdParam = searchParams.get('communityId') || '';
  const spaceIdParam = searchParams.get('spaceId') || '';
  const itemTypeParam = searchParams.get('itemType') || '';
  const itemStatusParam = searchParams.get('itemStatus') || '';
  const tagIdsParam = searchParams.get('tagIds') || '';
  const contentKindParam = searchParams.get('contentKind') || '';
  const pageParam = parseInt(searchParams.get('page') || '1', 10);
  // Clés de cache et d'effet stables : getAll renvoie un nouveau tableau à chaque rendu
  const anyKey = searchParams.getAll('any').join('\n');
  const notKey = searchParams.getAll('not').join('\n');

  const words = useMemo(
    () => resolveSearchWords(qParam, anyKey ? anyKey.split('\n') : [], notKey ? notKey.split('\n') : []),
    [qParam, anyKey, notKey],
  );
  const highlightWords = useMemo(() => words.filter(w => w.mode !== 'excluded').map(w => w.text), [words]);

  const [search, setSearch] = useState(qParam);
  // Mobile seulement : filtres repliés par défaut (desktop : toujours dépliés, cf. sm:flex)
  const [filtersOpen, setFiltersOpen] = useState(false);
  const searchRef = useRef(search);
  searchRef.current = search;

  // Debounce: update URL q param after 300ms of typing
  useEffect(() => {
    const timer = setTimeout(() => {
      const current = searchRef.current;
      if (current !== qParam) {
        setSearchParams(prev => {
          const params = new URLSearchParams(prev);
          if (current) params.set('q', current);
          else params.delete('q');
          // Un mot retiré du texte perd sa présence demandée (sinon elle reviendrait s'il est ressaisi)
          writeWordModes(params, resolveSearchWords(current, params.getAll('any'), params.getAll('not')));
          params.set('page', '1');
          return params;
        }, { replace: true });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep local input in sync if URL changes externally
  useEffect(() => {
    if (qParam !== searchRef.current) {
      setSearch(qParam);
    }
  }, [qParam]);

  const enabledTypes = useMemo(() => new Set(typesParam.split(',').filter(Boolean)), [typesParam]);

  const toggleType = (type: EntityType) => {
    const next = new Set(enabledTypes);
    if (next.has(type)) next.delete(type);
    else next.add(type);
    if (next.size === 0) return;
    setSearchParams(prev => {
      const params = new URLSearchParams(prev);
      params.set('types', Array.from(next).join(','));
      params.delete('from'); // choix manuel : plus de retour « Toutes les catégories »
      params.set('page', '1');
      return params;
    }, { replace: true });
  };

  // Plusieurs clés en UN SEUL setSearchParams : deux appels successifs ne se composent pas
  // en react-router v6 (le second repart de l'URL d'avant le premier et l'écrase).
  const updateParams = (changes: Record<string, string>) => {
    setSearchParams(prev => {
      const params = new URLSearchParams(prev);
      for (const [key, value] of Object.entries(changes)) {
        if (value) params.set(key, value);
        else params.delete(key);
      }
      params.set('page', '1');
      return params;
    }, { replace: true });
  };
  const updateParam = (key: string, value: string) => updateParams({ [key]: value });

  const cycleWordMode = (index: number) => {
    const next = words.map((w, i) => (i === index ? { ...w, mode: nextSearchWordMode(words, index) } : w));
    setSearchParams(prev => {
      const params = new URLSearchParams(prev);
      writeWordModes(params, next);
      params.set('page', '1');
      return params;
    }, { replace: true });
  };

  const setPage = (p: number) => {
    setSearchParams(prev => {
      const params = new URLSearchParams(prev);
      params.set('page', p.toString());
      return params;
    }, { replace: true });
  };

  // Fetch communities/spaces for scope selectors
  const { data: communities } = useQuery({
    queryKey: ['communities'],
    queryFn: communitiesApi.list,
    enabled: !!user,
  });
  const { data: allSpaces } = useQuery({
    queryKey: ['spaces', 'all'],
    queryFn: () => spacesApi.list(),
    enabled: !!user,
  });

  // Espace de portée et sa communauté : arriver avec ?spaceId= seul (depuis un espace)
  // suffit, la communauté est déduite de l'espace.
  const scopeSpace = useMemo(
    () => (spaceIdParam ? allSpaces?.find(s => s.id === spaceIdParam) ?? null : null),
    [allSpaces, spaceIdParam],
  );
  const effectiveCommunityId = communityIdParam || scopeSpace?.communityId || '';
  const scopeCommunity = effectiveCommunityId ? communities?.find(c => c.id === effectiveCommunityId) ?? null : null;

  const scopeSpaces = useMemo(() => {
    if (!allSpaces) return [];
    if (effectiveCommunityId) return allSpaces.filter(s => s.communityId === effectiveCommunityId);
    return allSpaces;
  }, [allSpaces, effectiveCommunityId]);

  // Tags proposés (par nom, le filtre de l'API accepte un nom) : ceux de l'espace choisi, sinon ceux utilisés
  // dans les espaces lisibles de la communauté choisie, sinon de tous les espaces lisibles
  const { data: spaceTags } = useQuery({
    queryKey: ['tags', spaceIdParam],
    queryFn: () => tagsApi.list(spaceIdParam),
    enabled: !!user && !!spaceIdParam,
  });
  const { data: searchTags } = useQuery({
    queryKey: ['search-tags', effectiveCommunityId],
    queryFn: () => searchApi.tags(effectiveCommunityId || undefined),
    enabled: !!user && !spaceIdParam,
  });
  const tagNames = useMemo(() => {
    const names = spaceIdParam ? (spaceTags ?? []).map(t => t.name) : (searchTags ?? []);
    const unique = [...new Set(names)].sort((a, b) => a.localeCompare(b, 'fr'));
    // Tag déjà choisi mais absent de la nouvelle portée : reste affiché pour pouvoir le retirer
    if (tagIdsParam && !unique.includes(tagIdsParam)) unique.unshift(tagIdsParam);
    return unique;
  }, [spaceIdParam, spaceTags, searchTags, tagIdsParam]);

  // Sections réellement affichées : les filtres d'items ne laissent que Items et Contributions
  const itemFiltersActive = !!(itemTypeParam || itemStatusParam || tagIdsParam || contentKindParam);
  const activeFilterCount = [effectiveCommunityId, spaceIdParam, itemTypeParam, itemStatusParam, tagIdsParam, contentKindParam].filter(Boolean).length;
  // Recherche par filtres seuls (2026-12-10) : sans mot, un filtre d'item suffit ; seuls les items sont listés
  const hasWords = words.length > 0;
  const canSearch = searchCanRun({ hasWords, itemFiltersActive });
  const shownTypes = useMemo(
    () => searchCategoriesShown(enabledTypes, { itemFiltersActive, signedIn: !!user, hasWords }),
    [enabledTypes, itemFiltersActive, user, hasWords],
  );
  // Pagination par section : une seule section → page de l'URL ; plusieurs → 10 premiers de chacune
  const singleSection = shownTypes.length === 1;
  const effectivePage = singleSection ? pageParam : 1;

  // Search query
  const { data, isLoading } = useQuery({
    queryKey: ['advanced-search', qParam, anyKey, notKey, typesParam, effectiveCommunityId, spaceIdParam, itemTypeParam, itemStatusParam, tagIdsParam, contentKindParam, effectivePage],
    queryFn: () => searchApi.advanced({
      q: qParam,
      any: words.filter(w => w.mode === 'any').map(w => w.text),
      not: words.filter(w => w.mode === 'excluded').map(w => w.text),
      types: typesParam,
      communityId: effectiveCommunityId || undefined,
      spaceId: spaceIdParam || undefined,
      itemType: itemTypeParam || undefined,
      itemStatus: itemStatusParam || undefined,
      tagIds: tagIdsParam || undefined,
      contentKind: contentKindParam || undefined,
      page: effectivePage,
      pageSize: PAGE_SIZE,
    }),
    enabled: canSearch,
  });

  const totalResults = data ? Object.values(data.totals).reduce((a, b) => a + b, 0) : 0;
  const totalPages = data && singleSection
    ? Math.max(1, Math.ceil((data.totals[shownTypes[0]] ?? 0) / PAGE_SIZE))
    : 1;

  /** Section tronquée : plusieurs sections affichées et plus de résultats que la page. */
  const isTruncated = (total: number) => !singleSection && total > PAGE_SIZE;

  /** Titre de section : « Items — 10 sur 21 » si tronquée, sinon « Items (21) ». */
  const SectionTitle = ({ type, shown, total }: { type: EntityType; shown: number; total: number }) => {
    const { label, icon: Icon } = entityOf(type);
    return (
      <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3 flex items-center gap-2">
        <Icon className="w-4 h-4" /> {label}{' '}
        {isTruncated(total)
          ? <span className="normal-case tracking-normal font-normal">— {shown} sur {total}</span>
          : `(${total})`}
      </h2>
    );
  };

  /** Bouton sous une section tronquée : bascule sur cette seule catégorie, en gardant les catégories d'avant (?from=). */
  const SeeAll = ({ type, total }: { type: EntityType; total: number }) =>
    isTruncated(total) ? (
      <button
        type="button"
        data-help-zone="search:suite"
        onClick={() => updateParams({ types: type, from: typesParam })}
        className="mt-3 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-primary text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
      >
        Voir les {total - PAGE_SIZE} autres {entityOf(type).noun}
        <ChevronRight className="w-4 h-4" />
      </button>
    ) : null;

  // Catégories d'avant la bascule « Voir les … autres » : bandeau de retour tant qu'une seule est affichée
  const fromParam = searchParams.get('from') || '';
  const showBackBanner = singleSection && !!fromParam && fromParam !== typesParam;

  return (
    <div className="p-4 sm:p-6 max-w-5xl mx-auto w-full">
      {/* Header — collé en entier sur desktop ; en mobile `contents` : seul le champ ci-dessous se colle */}
      <div className="contents sm:block sm:sticky sm:top-0 sm:z-10 sm:bg-background sm:pb-4 sm:-mx-6 sm:px-6 sm:-mt-6 sm:pt-6">
        <div className="flex items-center gap-2 mb-1">
          <h1 className="text-xl sm:text-2xl font-bold">Recherche avancée</h1>
          <div className="ml-auto"><PageHelpButton pageKey="search" /></div>
        </div>
        <p className="hidden sm:block text-sm text-muted-foreground mb-4">Recherchez dans les {searchCategoriesPhrase()}</p>

        {/* Search input — seul élément collé en mobile */}
        <div className="sticky top-0 z-10 bg-background -mx-4 px-4 py-2 mb-2 sm:static sm:z-auto sm:mx-0 sm:px-0 sm:py-0 sm:mb-4">
        <div className="relative" data-tour="search-input" data-help-zone="search:terme">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Rechercher..."
            className="w-full pl-11 pr-10 py-3 text-lg border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary/50"
            autoFocus
          />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
        </div>

        {/* Présence de chaque mot : l'explication reste visible dès l'arrivée et au toucher (l'infobulle ne suffit pas) ;
            pastilles dès 2 mots, un clic passe à l'état suivant */}
        <div className="mb-3 sm:mb-4" data-tour="search-words" data-help-zone="search:mots">
        {words.length >= 2 && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">Mots :</span>
            {words.map((word, index) => {
              const mode = WORD_MODES[word.mode];
              return (
                <HelpHint key={word.text} text={pageHint('search', mode.hint)}>
                  <button
                    type="button"
                    onClick={() => cycleWordMode(index)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium transition-colors ${mode.className}`}
                  >
                    <span className={word.mode === 'excluded' ? 'line-through' : undefined}>{word.text}</span>
                    <span className="font-normal opacity-80">{mode.label}</span>
                  </button>
                </HelpHint>
              );
            })}
          </div>
        )}
        {words.length >= 2
          ? <FieldHelp page="search" field="wordsChoice" />
          : <FieldHelp page="search" field="words" />}
        </div>

        {/* Portée : par défaut l'espace / la communauté d'où la recherche a été lancée,
            élargissement explicite par l'utilisateur */}
        {user && (spaceIdParam || effectiveCommunityId) && (
          <div className="flex flex-wrap items-center gap-2 mb-4 text-sm" data-tour="search-scope" data-help-zone="search:portee">
            <span className="text-muted-foreground">Recherche dans :</span>
            {spaceIdParam ? (
              <span className="inline-flex items-center gap-1.5 font-medium">
                <FolderKanban className="w-4 h-4 text-blue-500" />
                {scopeSpace?.name ?? 'Espace'}
                <span className="font-normal text-muted-foreground">(et ses sous-espaces)</span>
                {scopeCommunity && <span className="font-normal text-muted-foreground">· {scopeCommunity.name}</span>}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Building2 className="w-4 h-4 text-primary" />
                {scopeCommunity?.name ?? 'Communauté'}
              </span>
            )}
            <span className="flex items-center gap-1 ml-auto">
              {spaceIdParam && effectiveCommunityId && (
                <Button variant="bordered" size="sm" className="h-7 text-xs"
                  onClick={() => updateParams({ communityId: effectiveCommunityId, spaceId: '' })}>
                  Toute la communauté
                </Button>
              )}
              <Button variant="bordered" size="sm" className="h-7 text-xs"
                onClick={() => updateParams({ communityId: '', spaceId: '' })}>
                Partout
              </Button>
            </span>
          </div>
        )}

        {/* Catégories cherchées : cases à cocher (choix multiple, retour Thomas 2026-12-18 — les boutons pleins ne
            montraient pas qu'on pouvait les (dé)sélectionner). Gris, actif foncé : ce n'est pas une action (le bleu est
            réservé à Ajouter, constants/actionColors). Mobile : une seule ligne défilante ; desktop : retour à la ligne. */}
        <div className="flex flex-nowrap sm:flex-wrap items-center gap-2 mb-3 sm:mb-4 overflow-x-auto no-scrollbar sm:overflow-visible -mx-4 px-4 sm:mx-0 sm:px-0" data-tour="search-types" data-help-zone="search:categories">
          <span className="shrink-0 text-xs text-muted-foreground">Chercher dans <span className="italic">(décochez ce que vous ne voulez pas)</span> :</span>
          {/* Catégories réservées aux connectés masquées (signedInOnly, règle search-users-scope) */}
          {SEARCH_CATEGORY_REGISTRY.filter((c) => user || !c.signedInOnly).map(({ id: key, label }) => {
            const Icon = entityOf(key).icon;
            const checked = enabledTypes.has(key);
            return (
            <label
              key={key}
              className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-1 py-1 rounded cursor-pointer select-none text-sm hover:bg-accent/50 ${
                checked ? 'text-foreground' : 'text-muted-foreground'
              }`}
            >
              {/* Vraie case à cocher (forme reconnue de tous) ; accent-foreground = case cochée foncée, pas le bleu d'« Ajouter » */}
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggleType(key)}
                className="w-4 h-4 cursor-pointer accent-foreground"
              />
              <Icon className="w-3.5 h-3.5" />
              {label}
              {data && data.totals[key] > 0 && (
                <span className="text-xs px-1.5 py-0.5 rounded-full bg-muted-foreground/15">
                  {data.totals[key]}
                </span>
              )}
            </label>
          ); })}
        </div>

        {/* Scope filters — repliés en mobile derrière « Filtres », toujours dépliés sur desktop */}
        <div data-tour="search-filters" data-help-zone="search:filtres">
        <button
          type="button"
          onClick={() => setFiltersOpen(o => !o)}
          aria-expanded={filtersOpen}
          className="sm:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border text-sm text-muted-foreground hover:bg-muted"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Filtres
          {activeFilterCount > 0 && (
            <span className="text-xs px-1.5 py-0.5 rounded-full bg-primary text-primary-foreground">{activeFilterCount}</span>
          )}
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${filtersOpen ? 'rotate-180' : ''}`} />
        </button>
        <div className={`${filtersOpen ? 'flex' : 'hidden'} sm:flex flex-wrap gap-3 mt-3 sm:mt-0`}>
          {user && communities && (
            <div className="flex items-center gap-2">
              <label className="text-xs text-muted-foreground">Communaute :</label>
              <Select
                value={effectiveCommunityId}
                onChange={e => updateParams({ communityId: e.target.value, spaceId: '' })}
                options={[{ value: '', label: 'Toutes' }, ...communities.map(c => ({ value: c.id, label: c.name }))]}
                className="w-48 h-8 text-sm"
              />
            </div>
          )}
          {user && scopeSpaces.length > 0 && (
            <div className="flex items-center gap-2">
              <label className="text-xs text-muted-foreground">Espace :</label>
              <Select
                value={spaceIdParam}
                onChange={e => updateParam('spaceId', e.target.value)}
                options={[{ value: '', label: 'Tous' }, ...scopeSpaces.map(s => ({ value: s.id, label: s.name }))]}
                className="w-48 h-8 text-sm"
              />
            </div>
          )}
          {enabledTypes.has('items') && (
            <div className="flex items-center gap-2">
              <label className="text-xs text-muted-foreground">Type item :</label>
              <Select
                value={itemTypeParam}
                onChange={e => updateParam('itemType', e.target.value)}
                options={[{ value: '', label: 'Tous' }, ...ITEM_TYPES.map(t => ({ value: t, label: typeLabel(t) }))]}
                className="w-36 h-8 text-sm"
              />
            </div>
          )}
          {enabledTypes.has('items') && (
            <div className="flex items-center gap-2">
              <label className="text-xs text-muted-foreground">Statut :</label>
              <Select
                value={itemStatusParam}
                onChange={e => updateParam('itemStatus', e.target.value)}
                options={[{ value: '', label: 'Tous' }, ...DEFAULT_STATUSES.map(s => ({ value: s.id, label: s.label }))]}
                className="w-36 h-8 text-sm"
              />
            </div>
          )}
          {enabledTypes.has('items') && user && (
            <div className="flex items-center gap-2">
              <label className="text-xs text-muted-foreground">Tag :</label>
              <Select
                value={tagIdsParam}
                onChange={e => updateParam('tagIds', e.target.value)}
                options={[{ value: '', label: 'Tous' }, ...tagNames.map(name => ({ value: name, label: name }))]}
                className="w-40 h-8 text-sm"
              />
            </div>
          )}
          {enabledTypes.has('items') && (
            <div className="flex items-center gap-2">
              <label className="text-xs text-muted-foreground">Contenu :</label>
              <Select
                value={contentKindParam}
                onChange={e => updateParam('contentKind', e.target.value)}
                options={[{ value: '', label: 'Tous' }, ...ITEM_CONTENT_KIND_DEFS.map(k => ({ value: k.id, label: k.label }))]}
                className="w-36 h-8 text-sm"
              />
            </div>
          )}
        </div>
        </div>
        {itemFiltersActive && shownTypes.length < enabledTypes.size && (
          <p className="mt-2 text-xs text-muted-foreground">
            {hasWords ? 'Filtres d\'items actifs' : 'Recherche par filtres seuls'} : seuls les {searchCategoriesPhrase(c => (shownTypes as string[]).includes(c.id))} sont recherchés.
          </p>
        )}
      </div>

      {/* Results */}
      {!canSearch ? (
        <div className="text-center py-16 text-muted-foreground">
          <Search className="w-12 h-12 mx-auto mb-4 opacity-30" />
          <p>Saisissez un terme ou choisissez un type, un statut, un tag ou un contenu</p>
        </div>
      ) : isLoading ? (
        <div className="text-center py-16 text-muted-foreground">Recherche en cours...</div>
      ) : !data || totalResults === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Search className="w-12 h-12 mx-auto mb-4 opacity-30" />
          <p>{hasWords ? `Aucun resultat pour "${qParam}"` : 'Aucun élément ne correspond à ces filtres'}</p>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Total */}
          <p className="text-sm text-muted-foreground">{totalResults} resultat{totalResults > 1 ? 's' : ''}</p>

          {/* Retour après « Voir les … autres » : restaure les catégories cochées avant la bascule */}
          {showBackBanner && (
            <div data-help-zone="search:suite" className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-lg bg-muted/50 text-sm">
              <span className="text-muted-foreground">Seulement les {entityOf(shownTypes[0]).noun}</span>
              <button
                type="button"
                onClick={() => updateParams({ types: fromParam, from: '' })}
                className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
              >
                <ChevronLeft className="w-4 h-4" />
                Toutes les catégories
              </button>
            </div>
          )}

          {/* Communities */}
          {enabledTypes.has('communities') && data.communities.length > 0 && (
            <section>
              <SectionTitle type="communities" shown={data.communities.length} total={data.totals.communities} />
              <div className="space-y-2">
                {data.communities.map(c => (
                  <Link key={c.id} to={`/communities/${c.id}`} className="flex items-center gap-3 p-3 border border-border rounded-lg hover:bg-accent/50 transition-colors overflow-hidden">
                    {c.avatarUrl ? (
                      <img src={c.avatarUrl} alt="" className="w-10 h-10 rounded-lg object-cover flex-shrink-0" />
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                        <Building2 className="w-5 h-5 text-primary" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm"><Highlight text={c.name} words={highlightWords} /></span>
                        {c.visibility !== 'PRIVATE' && <Globe className="w-3 h-3 text-muted-foreground" />}
                      </div>
                      {c.description && <p className="text-xs text-muted-foreground line-clamp-1"><Highlight text={c.description} words={highlightWords} /></p>}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground flex-shrink-0">
                      <span>{c.memberCount} membres</span>
                      <span>{c.spaceCount} espaces</span>
                    </div>
                  </Link>
                ))}
              </div>
              <SeeAll type="communities" total={data.totals.communities} />
            </section>
          )}

          {/* Spaces */}
          {enabledTypes.has('spaces') && data.spaces.length > 0 && (
            <section>
              <SectionTitle type="spaces" shown={data.spaces.length} total={data.totals.spaces} />
              <div className="space-y-2">
                {data.spaces.map(s => (
                  <Link key={s.id} to={`/spaces/${s.id}`} className="flex items-center gap-3 p-3 border border-border rounded-lg hover:bg-accent/50 transition-colors overflow-hidden">
                    <FolderKanban className={`w-5 h-5 flex-shrink-0 ${s.type === 'GROUP' ? 'text-green-500' : 'text-blue-500'}`} />
                    <div className="flex-1 min-w-0">
                      <span className="font-medium text-sm"><Highlight text={s.name} words={highlightWords} /></span>
                      {s.communityName && <span className="text-xs text-muted-foreground ml-2">{s.communityName}</span>}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground flex-shrink-0">
                      <span>{s.memberCount} membres</span>
                      <span>{s.itemCount} items</span>
                    </div>
                  </Link>
                ))}
              </div>
              <SeeAll type="spaces" total={data.totals.spaces} />
            </section>
          )}

          {/* Items */}
          {enabledTypes.has('items') && data.items.length > 0 && (
            <section>
              <SectionTitle type="items" shown={data.items.length} total={data.totals.items} />
              {groupBySpace(data.items).map(group => (
              <div key={group.spaceId} className="mb-2">
              <GroupHeader communityName={group.communityName} spaceName={group.spaceName} spaceId={group.spaceId} />
              <div className="space-y-2">
                {group.rows.map(item => (
                  <Link key={item.id} to={`/spaces/${item.spaceId}?item=${item.id}`} className="block p-3 border border-border rounded-lg hover:bg-accent/50 transition-colors overflow-hidden">
                    <div className="flex items-center gap-2 mb-1">
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0">{typeLabel(item.type)}</Badge>
                      <span className="font-medium text-sm"><Highlight text={item.title} words={highlightWords} /></span>
                      {item.status && <Badge variant="secondary" className="text-[10px] px-1.5 py-0">{statusLabel(item.status)}</Badge>}
                      {item.priority != null && item.priority > 0 && (
                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0">P{item.priority}</Badge>
                      )}
                    </div>
                    {item.description && (
                      <p className="text-xs text-muted-foreground line-clamp-2 mb-1"><Highlight text={item.description} words={highlightWords} /></p>
                    )}
                    <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                      <span>{formatRelativeDate(item.createdAt)}</span>
                      {item.tags.length > 0 && (
                        <span className="flex items-center gap-1">
                          <Tag className="w-3 h-3" />
                          {item.tags.map(t => t.name).join(', ')}
                        </span>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
              </div>
              ))}
              <SeeAll type="items" total={data.totals.items} />
            </section>
          )}

          {/* Contents : un contenu trouvé, « dans » son élément ; clic = fiche de l'élément (2026-12-17) */}
          {enabledTypes.has('contents') && data.contents.length > 0 && (
            <section>
              <SectionTitle type="contents" shown={data.contents.length} total={data.totals.contents} />
              {groupBySpace(data.contents).map(group => (
              <div key={group.spaceId} className="mb-2">
              <GroupHeader communityName={group.communityName} spaceName={group.spaceName} spaceId={group.spaceId} />
              <div className="space-y-2">
                {group.rows.map(c => {
                  const KindIcon = ITEM_CONTENT_ICONS[c.kind as keyof typeof ITEM_CONTENT_ICONS] ?? FileText;
                  const kindLabel = itemContentKindDef(c.kind)?.singular ?? c.kind;
                  return (
                  <Link key={c.id} to={`/spaces/${c.spaceId}?item=${c.itemId}`} className="block p-3 border border-border rounded-lg hover:bg-accent/50 transition-colors overflow-hidden">
                    <div className="flex items-center gap-2 mb-1 min-w-0">
                      <KindIcon className="w-4 h-4 flex-shrink-0 text-muted-foreground" />
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0">{kindLabel}</Badge>
                      <span className="font-medium text-sm truncate"><Highlight text={c.name || c.value || c.url || kindLabel} words={highlightWords} /></span>
                    </div>
                    {c.excerpt && (
                      <p className="text-xs text-muted-foreground line-clamp-2 mb-1"><Highlight text={c.excerpt} words={highlightWords} /></p>
                    )}
                    <div className="flex items-center gap-3 text-[11px] text-muted-foreground min-w-0">
                      <span className="truncate">dans {typeLabel(c.itemType)} « {c.itemTitle} »</span>
                      <span className="flex-shrink-0">{formatRelativeDate(c.createdAt)}</span>
                    </div>
                  </Link>
                  );
                })}
              </div>
              </div>
              ))}
              <SeeAll type="contents" total={data.totals.contents} />
            </section>
          )}

          {/* Users */}
          {enabledTypes.has('users') && data.users.length > 0 && (
            <section>
              <SectionTitle type="users" shown={data.users.length} total={data.totals.users} />
              <div className="space-y-2">
                {data.users.map(u => (
                  <div key={u.id} className="flex items-center gap-3 p-3 border border-border rounded-lg overflow-hidden">
                    {u.avatarUrl ? (
                      <img src={u.avatarUrl} alt="" className="w-9 h-9 rounded-full object-cover flex-shrink-0" />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0 text-xs font-medium text-primary">
                        {(u.name || '?').charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm"><Highlight text={u.name} words={highlightWords} /></span>
                        {u.globalRole === 'ADMIN' && (
                          <Badge variant="default" className="text-[10px] px-1.5 py-0"><Shield className="w-3 h-3 mr-0.5" />Admin</Badge>
                        )}
                      </div>
                      {u.email && <p className="text-xs text-muted-foreground"><Highlight text={u.email} words={highlightWords} /></p>}
                    </div>
                    {u.communityCount !== undefined && (
                      <div className="flex items-center gap-3 text-xs text-muted-foreground flex-shrink-0">
                        <span>{u.communityCount} comm.</span>
                        <span>{u.spaceCount} esp.</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <SeeAll type="users" total={data.totals.users} />
            </section>
          )}

          {/* Contributions */}
          {enabledTypes.has('contributions') && data.contributions.length > 0 && (
            <section>
              <SectionTitle type="contributions" shown={data.contributions.length} total={data.totals.contributions} />
              {groupBySpace(data.contributions).map(group => (
              <div key={group.spaceId} className="mb-2">
              <GroupHeader communityName={group.communityName} spaceName={group.spaceName} spaceId={group.spaceId} />
              <div className="space-y-2">
                {group.rows.map(c => (
                  <Link key={c.id} to={`/spaces/${c.spaceId}?item=${c.itemId}`} className="block p-3 border border-border rounded-lg hover:bg-accent/50 transition-colors overflow-hidden">
                    {c.content && (
                      <p className="text-sm line-clamp-2 mb-1"><Highlight text={c.content} words={highlightWords} /></p>
                    )}
                    <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                      <span className="font-medium">{c.authorName}</span>
                      <span>sur {c.itemTitle}</span>
                      <span>{formatRelativeDate(c.createdAt)}</span>
                    </div>
                  </Link>
                ))}
              </div>
              </div>
              ))}
              <SeeAll type="contributions" total={data.totals.contributions} />
            </section>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <p className="text-sm text-muted-foreground">Page {pageParam} sur {totalPages}</p>
              <div className="flex items-center gap-1">
                <Button variant="bordered" size="sm" onClick={() => setPage(Math.max(1, pageParam - 1))} disabled={pageParam === 1} className="h-8 w-8 p-0">
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <span className="text-sm px-3">{pageParam} / {totalPages}</span>
                <Button variant="bordered" size="sm" onClick={() => setPage(Math.min(totalPages, pageParam + 1))} disabled={pageParam >= totalPages} className="h-8 w-8 p-0">
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
