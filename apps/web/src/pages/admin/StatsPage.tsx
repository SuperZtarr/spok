/* Admin statistiques (/admin/stats) : compteurs par entité et activité (lecture seule).
   Comptage (élément SPOK cmx5x80dj0435yzo5mywiw127, 2026-12-09) : la page lit le dernier comptage gardé par l'API, fait
   une fois par semaine ; « Recompter maintenant » (POST /admin/stats/recount) le refait sur ordre. Date du comptage et du
   prochain affichées sous le titre. Périodes : registre @spok/shared ADMIN_STATS_PERIODS, jamais recopiées.
   Aide utilisateur : fiche pages/help/admin-stats.help.ts — « ? » (PageHelpButton), rappel sur le bouton (pageHint).
   Couleur d'un type : getTypeHex (registre des types), jamais de table locale. */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ADMIN_STATS_PERIODS, ADMIN_STATS_DEFAULT_PERIOD } from '@spok/shared';
import { RefreshCw, FileText, MessageSquare, Users, FolderKanban, TrendingUp, TrendingDown, Minus } from 'lucide-react';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from 'recharts';
import { adminApi } from '../../lib/api';
import { PageHelpButton } from '../../help/PageHelpButton';
import { getTypeHex } from '../../constants/ui';
import { Button } from '../../components/ui/Button';
import { HelpHint } from '../../help/HelpHint';
import { pageHint } from '../../help/pageHint';

const fmtDate = (iso: string) => new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

function StatCard({ label, value, icon: Icon, trend }: { label: string; value: number; icon: typeof FileText; trend?: number }) {
  return (
    <div className="flex items-center gap-4 p-4 border border-border rounded-lg bg-card">
      <div className="p-2.5 rounded-lg bg-accent/50">
        <Icon className="w-5 h-5 text-muted-foreground" />
      </div>
      <div className="flex-1">
        <p className="text-2xl font-bold tabular-nums">{value.toLocaleString('fr-FR')}</p>
        <div className="flex items-center gap-2">
          <p className="text-sm text-muted-foreground">{label}</p>
          {trend !== undefined && trend !== 0 && (
            <span className={`inline-flex items-center gap-0.5 text-xs font-medium ${
              trend > 0 ? 'text-green-600' : 'text-red-500'
            }`}>
              {trend > 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
              {trend > 0 ? '+' : ''}{trend}%
            </span>
          )}
          {trend === 0 && (
            <span className="inline-flex items-center gap-0.5 text-xs text-muted-foreground">
              <Minus className="w-3 h-3" />
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export function StatsPage() {
  const [period, setPeriod] = useState<string>(ADMIN_STATS_DEFAULT_PERIOD);
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'stats', period],
    queryFn: () => adminApi.stats.get(period),
  });
  const recount = useMutation({
    mutationFn: () => adminApi.stats.recount(period),
    onSuccess: (fresh) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] });
      queryClient.setQueryData(['admin', 'stats', period], fresh);
    },
  });

  return (
    <div className="p-6 max-w-6xl mx-auto">
      {/* Header sticky */}
      <div className="sticky top-0 z-10 bg-background pb-4 -mx-6 px-6 -mt-6 pt-6">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold">Statistiques</h1>
              <PageHelpButton pageKey="admin-stats" />
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">Vue d'ensemble de l'activite</p>
            {data && (
              <p className="text-xs text-muted-foreground mt-0.5" data-tour="admin-stats-recount" data-help-zone="admin-stats:comptage">
                Comptés le {fmtDate(data.computedAt)} · prochain comptage automatique le {fmtDate(data.nextComputeAt)}
              </p>
            )}
          </div>
          <div className="flex items-center gap-3">
          <HelpHint text={pageHint('admin-stats', 'recount')}>
            <Button variant="bordered" size="sm" disabled={recount.isPending} onClick={() => recount.mutate()}>
              <RefreshCw className={`w-4 h-4 mr-1 ${recount.isPending ? 'animate-spin' : ''}`} /> Recompter maintenant
            </Button>
          </HelpHint>
          <div className="flex items-center gap-1 bg-muted/50 rounded-lg p-1" data-tour="admin-stats-period" data-help-zone="admin-stats:periode">
            {ADMIN_STATS_PERIODS.map((p) => (
              <button
                key={p.value}
                onClick={() => setPeriod(p.value)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  period === p.value
                    ? 'bg-primary text-primary-foreground'
                    : 'hover:bg-accent text-muted-foreground'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          </div>
        </div>
      </div>

      {isLoading && (
        <div className="text-center py-12 text-muted-foreground">
          <RefreshCw className="w-8 h-8 animate-spin mx-auto mb-3 text-primary" />
          Chargement des statistiques...
        </div>
      )}

      {data && (
        <>
          {/* Totals */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6" data-tour="admin-stats-content" data-help-zone="admin-stats:indicateurs">
            <StatCard label="Items" value={data.totals.items} icon={FileText} />
            <StatCard label="Contributions" value={data.totals.contributions} icon={MessageSquare} />
            <StatCard label="Utilisateurs" value={data.totals.users} icon={Users} />
            <StatCard label="Espaces" value={data.totals.spaces} icon={FolderKanban} />
          </div>

          {/* Activity chart */}
          <div className="border border-border rounded-lg bg-card p-4 mb-6">
            <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-4">
              Activite sur la periode
            </h2>
            {data.timeSeries.length > 0 ? (
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={data.timeSeries}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(d: string) => {
                      const [, m, day] = d.split('-');
                      return `${day}/${m}`;
                    }}
                    className="text-xs"
                    tick={{ fill: 'currentColor', fontSize: 11 }}
                  />
                  <YAxis tick={{ fill: 'currentColor', fontSize: 11 }} />
                  <Tooltip
                    labelFormatter={(d) => {
                      const date = new Date(String(d));
                      return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
                    }}
                    contentStyle={{
                      backgroundColor: 'hsl(var(--card))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '0.5rem',
                      color: 'hsl(var(--foreground))',
                    }}
                  />
                  <Legend />
                  <Line type="monotone" dataKey="itemsCreated" name="Creations" stroke="#3b82f6" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="itemsModified" name="Modifications" stroke="#f59e0b" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="contributions" name="Contributions" stroke="#10b981" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-center py-8 text-sm text-muted-foreground">Aucune donnee pour cette periode</p>
            )}
          </div>

          {/* Bottom row: by type + top spaces */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* By type */}
            <div className="border border-border rounded-lg bg-card p-4">
              <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-4">
                Repartition par type
              </h2>
              {data.byType.length > 0 ? (
                <ResponsiveContainer width="100%" height={250}>
                  <BarChart data={data.byType} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                    <XAxis type="number" tick={{ fill: 'currentColor', fontSize: 11 }} />
                    <YAxis
                      type="category"
                      dataKey="type"
                      width={80}
                      tick={{ fill: 'currentColor', fontSize: 11 }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'hsl(var(--card))',
                        border: '1px solid hsl(var(--border))',
                        borderRadius: '0.5rem',
                        color: 'hsl(var(--foreground))',
                      }}
                    />
                    <Bar
                      dataKey="count"
                      name="Items"
                      radius={[0, 4, 4, 0]}
                      fill="#3b82f6"
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      shape={(props: any) => {
                        const { x, y, width, height, payload } = props;
                        const color = getTypeHex(payload.type);
                        return <rect x={x} y={y} width={width} height={height} rx={4} fill={color} />;
                      }}
                    />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <p className="text-center py-8 text-sm text-muted-foreground">Aucun item</p>
              )}
            </div>

            {/* Top spaces */}
            <div className="border border-border rounded-lg bg-card p-4">
              <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-4">
                Top 10 espaces les plus actifs
              </h2>
              {data.topSpaces.length > 0 ? (
                <div className="space-y-2.5">
                  {data.topSpaces.map((space, i) => {
                    const total = space.itemCount + space.contributionCount;
                    const maxTotal = data.topSpaces[0].itemCount + data.topSpaces[0].contributionCount;
                    const pct = maxTotal > 0 ? (total / maxTotal) * 100 : 0;

                    return (
                      <div key={space.spaceId} className="flex items-center gap-3">
                        <span className="text-xs text-muted-foreground w-5 text-right font-medium">{i + 1}.</span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-sm font-medium truncate">{space.spaceName}</span>
                            <span className="text-xs text-muted-foreground ml-2 flex-shrink-0 tabular-nums">
                              {space.itemCount} items · {space.contributionCount} contribs
                            </span>
                          </div>
                          <div className="w-full bg-accent/50 rounded-full h-1.5">
                            <div
                              className="bg-primary rounded-full h-1.5 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-center py-8 text-sm text-muted-foreground">Aucun espace</p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
