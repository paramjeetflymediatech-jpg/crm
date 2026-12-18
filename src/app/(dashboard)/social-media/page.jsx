'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid
} from 'recharts';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  RefreshCw,
  Download,
  Upload,
  Plus,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  ThumbsUp,
  Eye,
  Users,
  FileSpreadsheet,
  ExternalLink,
  Search,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Unplug,
  PlugZap,
  ArrowUpRight,
  ArrowDownRight,
  Calendar,
  BarChart3,
  TableProperties,
  Video,
  Settings2,
  Building2
} from 'lucide-react';
import { apiFetch } from '@/lib/clientApi';
import { showSuccess, showError, showConfirm, Toast } from '@/lib/sweetalert';
import ConnectAccountDialog from '@/components/social/ConnectAccountDialog';
import ImportExcelDialog from '@/components/social/ImportExcelDialog';

function formatNumber(n) {
  return Number(n || 0).toLocaleString();
}

function formatDateTime(dt) {
  if (!dt) return 'Never';
  const d = new Date(dt);
  if (isNaN(d.getTime())) return 'Never';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function calcDelta(current, previous) {
  const c = Number(current || 0);
  const p = Number(previous || 0);
  if (p === 0 && c === 0) return { pct: 0, dir: 'flat' };
  if (p === 0) return { pct: 100, dir: 'up' };
  const pct = Math.round(((c - p) / p) * 1000) / 10;
  return { pct, dir: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat' };
}

const PLATFORM_META = {
  facebook: {
    name: 'Facebook',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    accentBorder: 'border-t-blue-600',
    dotClass: 'bg-blue-600'
  },
  instagram: {
    name: 'Instagram',
    badgeClass: 'bg-pink-50 text-pink-700 border-pink-200',
    accentBorder: 'border-t-pink-600',
    dotClass: 'bg-pink-600'
  },
  youtube: {
    name: 'YouTube',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
    accentBorder: 'border-t-red-600',
    dotClass: 'bg-red-600'
  }
};

export default function SocialMediaPage() {
  const [currentUser] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const u = localStorage.getItem('user');
        return u ? JSON.parse(u) : null;
      } catch {
        return null;
      }
    }
    return null;
  });

  const [activeTab, setActiveTab] = useState('overview');
  const [selectedCompanyId, setSelectedCompanyId] = useState(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search).get('companyId');
      if (p) return p;
    }
    return '';
  });
  const [platformFilter, setPlatformFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Dialogs
  const [connectOpen, setConnectOpen] = useState(false);
  const [connectPlatform, setConnectPlatform] = useState('facebook');
  const [editingAccount, setEditingAccount] = useState(null);
  const [importOpen, setImportOpen] = useState(false);

  // Month comparison selectors
  const [compareMonthA, setCompareMonthA] = useState('');
  const [compareMonthB, setCompareMonthB] = useState('');

  // Published Content state
  const [posts, setPosts] = useState([]);
  const [postsLoading, setPostsLoading] = useState(false);
  const [postsSearch, setPostsSearch] = useState('');
  const [postsMediaType, setPostsMediaType] = useState('all');
  const [postsPage, setPostsPage] = useState(1);
  const [postsTotal, setPostsTotal] = useState(0);
  const [postsTotalPages, setPostsTotalPages] = useState(1);

  const isAdmin = currentUser?.role === 'super_admin' || currentUser?.role === 'company_admin';
  const isSuperAdmin = currentUser?.role === 'super_admin';

  const fetchDashboardPayload = useCallback(async () => {
    const params = new URLSearchParams();
    if (selectedCompanyId) params.set('companyId', selectedCompanyId);
    if (platformFilter && platformFilter !== 'all') params.set('platform', platformFilter);
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    const res = await apiFetch(`/api/social/dashboard?${params.toString()}`);
    if (!res.ok) return null;
    return await res.json();
  }, [selectedCompanyId, platformFilter, startDate, endDate]);

  const applyDashboardData = useCallback((data) => {
    if (!data) return;
    setDashboard(data);
    if (!selectedCompanyId && data.company?.id) {
      setSelectedCompanyId(String(data.company.id));
    }
    const months = data.monthlyReport || [];
    if (months.length >= 2) {
      setCompareMonthA((prev) => prev || months[months.length - 1].report_month);
      setCompareMonthB((prev) => prev || months[months.length - 2].report_month);
    } else if (months.length === 1) {
      setCompareMonthA((prev) => prev || months[0].report_month);
      setCompareMonthB((prev) => prev || months[0].report_month);
    }
  }, [selectedCompanyId]);

  const loadDashboard = useCallback(async () => {
    try {
      const data = await fetchDashboardPayload();
      applyDashboardData(data);
    } catch (err) {
      console.error('Failed to load social dashboard:', err);
    } finally {
      setLoading(false);
    }
  }, [fetchDashboardPayload, applyDashboardData]);

  const fetchPostsPayload = useCallback(async () => {
    const params = new URLSearchParams();
    if (selectedCompanyId) params.set('companyId', selectedCompanyId);
    if (platformFilter !== 'all') params.set('platform', platformFilter);
    if (postsMediaType !== 'all') params.set('mediaType', postsMediaType);
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    if (postsSearch.trim()) params.set('search', postsSearch.trim());
    params.set('page', String(postsPage));
    params.set('pageSize', '20');
    const res = await apiFetch(`/api/social/posts?${params.toString()}`);
    if (!res.ok) return null;
    return await res.json();
  }, [selectedCompanyId, platformFilter, postsMediaType, startDate, endDate, postsSearch, postsPage]);

  const loadPosts = useCallback(async () => {
    setPostsLoading(true);
    try {
      const data = await fetchPostsPayload();
      if (data) {
        setPosts(data.posts || []);
        setPostsTotal(data.total || 0);
        setPostsTotalPages(data.totalPages || 1);
      }
    } catch (err) {
      console.error('Failed to load posts:', err);
    } finally {
      setPostsLoading(false);
    }
  }, [fetchPostsPayload]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await fetchDashboardPayload();
        if (!cancelled) applyDashboardData(data);
      } catch (err) {
        console.error('Failed to load social dashboard:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [fetchDashboardPayload, applyDashboardData]);

  useEffect(() => {
    if (activeTab !== 'posts') return;
    let cancelled = false;
    (async () => {
      try {
        const data = await fetchPostsPayload();
        if (!cancelled && data) {
          setPosts(data.posts || []);
          setPostsTotal(data.total || 0);
          setPostsTotalPages(data.totalPages || 1);
        }
      } catch (err) {
        console.error('Failed to load posts:', err);
      } finally {
        if (!cancelled) setPostsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [activeTab, fetchPostsPayload]);

  useEffect(() => {
    const onSocialSynced = () => {
      loadDashboard();
      if (activeTab === 'posts') loadPosts();
    };
    window.addEventListener('social-media-synced', onSocialSynced);
    return () => window.removeEventListener('social-media-synced', onSocialSynced);
  }, [loadDashboard, loadPosts, activeTab]);

  // Surface OAuth callback notifications from URL params
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const connected = params.get('oauth_connected');
    const oauthError = params.get('oauth_error');
    if (connected) {
      showSuccess('Account Connected', `${connected.toUpperCase()} account connected and synchronized.`);
      window.history.replaceState({}, '', '/social-media');
    } else if (oauthError) {
      showError('Connection Error', oauthError);
      window.history.replaceState({}, '', '/social-media');
    }
  }, []);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const close = () => setExportMenuOpen(false);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [exportMenuOpen]);

  const applyPresetRange = (preset) => {
    const today = new Date();
    const toISO = (d) => d.toISOString().slice(0, 10);
    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
    } else if (preset === '30d') {
      const start = new Date(today);
      start.setDate(start.getDate() - 30);
      setStartDate(toISO(start));
      setEndDate(toISO(today));
    } else if (preset === '3m') {
      const start = new Date(today);
      start.setMonth(start.getMonth() - 3);
      setStartDate(toISO(start));
      setEndDate(toISO(today));
    } else if (preset === '6m') {
      const start = new Date(today);
      start.setMonth(start.getMonth() - 6);
      setStartDate(toISO(start));
      setEndDate(toISO(today));
    } else if (preset === 'ytd') {
      setStartDate(`${today.getFullYear()}-01-01`);
      setEndDate(toISO(today));
    }
    setPostsPage(1);
  };

  const handleSyncNow = async (accountId = null, platform = 'all', fullHistory = false, targetCompany = null) => {
    setSyncing(true);
    try {
      const resolvedComp = targetCompany || (selectedCompanyId === 'all' ? 'all' : (selectedCompanyId ? Number(selectedCompanyId) : undefined));
      const res = await apiFetch('/api/social/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company_id: resolvedComp,
          accountId,
          platform,
          fullHistory
        })
      });
      const data = await res.json();
      if (!res.ok) {
        showError('Sync Failed', data.error || 'Could not synchronize social accounts.');
        return;
      }

      if (data.overallStatus === 'no_accounts') {
        showError('No Connected Accounts', 'Connect at least one Facebook, Instagram, or YouTube account first.');
      } else if (data.failures > 0) {
        const failedMsgs = (data.results || [])
          .filter((r) => r.status === 'failed')
          .map((r) => `${r.platform.toUpperCase()}: ${r.error}`)
          .join('\n');
        showError('Partial / Failed Sync', failedMsgs);
      } else {
        const totalSynced = (data.results || []).reduce((s, r) => s + (r.postsSynced || 0), 0);
        Toast.fire({
          icon: 'success',
          title: `Synced ${data.successes} account(s) (${totalSynced} posts/videos updated)`
        });
      }

      await loadDashboard();
      if (activeTab === 'posts') await loadPosts();
    } catch (err) {
      showError('Sync Error', err.message || 'Network error while syncing.');
    } finally {
      setSyncing(false);
    }
  };

  const handleExportExcel = async (type) => {
    setExporting(true);
    try {
      const params = new URLSearchParams();
      params.set('type', type);
      if (selectedCompanyId) params.set('companyId', selectedCompanyId);
      if (platformFilter !== 'all') params.set('platform', platformFilter);
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);

      const res = await apiFetch(`/api/social/export?${params.toString()}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        showError('Export Failed', err.error || 'Could not generate Excel report.');
        return;
      }

      const blob = await res.blob();
      const disposition = res.headers.get('content-disposition') || '';
      const match = disposition.match(/filename="([^"]+)"/);
      const filename = match ? match[1] : `social_report_${type}.xlsx`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      Toast.fire({ icon: 'success', title: `Downloaded ${filename}` });
    } catch (err) {
      showError('Export Error', err.message || 'Failed to download Excel file.');
    } finally {
      setExporting(false);
    }
  };

  const handleIntervalChange = async (newInterval) => {
    try {
      const res = await apiFetch('/api/social/dashboard', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company_id: selectedCompanyId ? Number(selectedCompanyId) : undefined,
          social_sync_interval: newInterval
        })
      });
      if (res.ok) {
        Toast.fire({ icon: 'success', title: `Auto-sync schedule updated to ${newInterval}` });
        await loadDashboard();
      } else {
        const err = await res.json();
        showError('Update Failed', err.error || 'Could not update schedule.');
      }
    } catch (err) {
      showError('Error', err.message);
    }
  };

  const handleDisconnectAccount = async (acc) => {
    const confirmed = await showConfirm({
      title: `Disconnect ${acc.account_name || acc.platform}?`,
      text: 'Automatic synchronization will pause for this account until you reconnect it.',
      confirmButtonText: 'Disconnect',
      isDanger: true
    });
    if (!confirmed) return;

    const res = await apiFetch('/api/social/accounts', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: acc.id,
        company_id: acc.company_id || (selectedCompanyId && selectedCompanyId !== 'all' ? Number(selectedCompanyId) : undefined),
        action: 'disconnect'
      })
    });
    if (res.ok) {
      Toast.fire({ icon: 'success', title: 'Account disconnected' });
      loadDashboard();
    }
  };

  const handleDeleteAccount = async (acc) => {
    const confirmed = await showConfirm({
      title: `Remove ${acc.account_name || acc.platform}?`,
      text: 'This removes the integration credentials. Historical synced posts remain stored unless deleted.',
      confirmButtonText: 'Remove Account',
      isDanger: true
    });
    if (!confirmed) return;

    const params = new URLSearchParams({ id: String(acc.id) });
    if (acc.company_id) params.set('companyId', String(acc.company_id));
    else if (selectedCompanyId && selectedCompanyId !== 'all') params.set('companyId', selectedCompanyId);
    const res = await apiFetch(`/api/social/accounts?${params.toString()}`, { method: 'DELETE' });
    if (res.ok) {
      Toast.fire({ icon: 'success', title: 'Account removed' });
      loadDashboard();
    }
  };

  const monthlyReport = useMemo(() => dashboard?.monthlyReport || [], [dashboard]);

  const monthComparison = useMemo(() => {
    if (!monthlyReport.length) return null;
    const rowA = monthlyReport.find((m) => m.report_month === compareMonthA) || monthlyReport[monthlyReport.length - 1];
    const rowB = monthlyReport.find((m) => m.report_month === compareMonthB) || monthlyReport[Math.max(0, monthlyReport.length - 2)];
    if (!rowA || !rowB) return null;

    const metrics = [
      { label: 'FB Likes', a: rowA.fb_likes, b: rowB.fb_likes },
      { label: 'Insta Likes', a: rowA.insta_likes, b: rowB.insta_likes },
      { label: 'Facebook Views', a: rowA.fb_views, b: rowB.fb_views },
      { label: 'Insta Views', a: rowA.insta_views, b: rowB.insta_views },
      { label: 'YouTube Views', a: rowA.youtube_views, b: rowB.youtube_views },
      { label: 'Posts Published', a: rowA.posts, b: rowB.posts },
      { label: 'FB Followers', a: rowA.fb_followers, b: rowB.fb_followers },
      { label: 'Insta Followers', a: rowA.insta_followers, b: rowB.insta_followers },
      { label: 'YT Subscribers', a: rowA.youtube_subscribers, b: rowB.youtube_subscribers }
    ];
    return { rowA, rowB, metrics };
  }, [monthlyReport, compareMonthA, compareMonthB]);

  if (loading && !dashboard) {
    return (
      <div className="flex h-[calc(100vh-12rem)] items-center justify-center">
        <div className="text-center">
          <Loader2 className="mx-auto h-8 w-8 animate-spin text-indigo-500 mb-3" />
          <p className="text-sm text-slate-500">Loading Social Media Analytics...</p>
        </div>
      </div>
    );
  }

  const companyInfo = dashboard?.company;
  const accounts = dashboard?.accounts || [];
  const summary = dashboard?.summary || {
    overall: { totalLikes: 0, totalViews: 0, totalFollowers: 0, totalPosts: 0 },
    platforms: {
      facebook: { likes: 0, followers: 0, views: 0, posts: 0 },
      instagram: { likes: 0, followers: 0, views: 0, posts: 0 },
      youtube: { likes: 0, subscribers: 0, views: 0, posts: 0 }
    }
  };
  const monthlyTotals = dashboard?.monthlyTotals || {};
  const syncAlerts = dashboard?.syncAlerts || [];
  const insightWarnings = accounts.filter((a) => Boolean(a.insight_warning));
  const syncLogs = dashboard?.syncLogs || [];
  const companies = dashboard?.companies || [];
  const isAllCompanies = Boolean(dashboard?.isAllCompanies);
  const companyBreakdown = dashboard?.companyBreakdown || [];

  return (
    <div className="space-y-6">
      {/* ── Top Page Header ── */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Social Media Analytics &amp; Tracking
            </h1>
            {companyInfo?.company_name && (
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                <Building2 className="h-3 w-3" />
                {companyInfo.company_name}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-slate-400" />
              Last Synchronized: <strong className="text-slate-700">{formatDateTime(companyInfo?.last_social_sync_at)}</strong>
            </span>
            <span>•</span>
            <span>
              Schedule: <strong className="text-slate-700 capitalize">{companyInfo?.social_sync_interval || '6h'}</strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Super Admin Company Switcher */}
          {isSuperAdmin && companies.length > 0 && (
            <select
              value={selectedCompanyId}
              onChange={(e) => {
                setSelectedCompanyId(e.target.value);
                setCompareMonthA('');
                setCompareMonthB('');
                setPostsPage(1);
              }}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">All Companies (Overview)</option>
              {companies.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.company_name}{c.status !== 'active' ? ` (${c.status})` : ''}
                </option>
              ))}
            </select>
          )}

          {isAdmin && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (isAllCompanies) {
                  showError('Select a Company', 'Please select a specific company from the dropdown first to import historical Excel data into that company.');
                  return;
                }
                setImportOpen(true);
              }}
              className="h-9 border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs"
            >
              <Upload className="h-3.5 w-3.5 mr-1.5 text-emerald-600" />
              Import Excel
            </Button>
          )}

          {/* Export Excel Dropdown */}
          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <Button
              variant="outline"
              size="sm"
              disabled={exporting}
              onClick={() => setExportMenuOpen((v) => !v)}
              className="h-9 border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs"
            >
              {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <FileSpreadsheet className="h-3.5 w-3.5 mr-1.5 text-emerald-600" />}
              Export Excel (.xlsx)
            </Button>
            {exportMenuOpen && (
              <div className="absolute right-0 top-10 z-50 w-64 rounded-xl border border-slate-200 bg-white shadow-xl py-1 overflow-hidden">
                {[
                  { type: 'monthly', title: 'Monthly Performance Report', desc: '10-column monthly tracking table' },
                  { type: 'historical', title: 'Complete Historical Activity', desc: 'Monthly + Platform Summary + All Posts' },
                  { type: 'platform', title: 'Platform-Wise Report', desc: 'Separate Facebook, IG & YouTube sheets' },
                  { type: 'posts', title: 'Published Content Detail', desc: 'All posts/videos in selected date range' }
                ].map((opt) => (
                  <button
                    key={opt.type}
                    onClick={() => {
                      setExportMenuOpen(false);
                      handleExportExcel(opt.type);
                    }}
                    className="flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left hover:bg-slate-50 transition-colors"
                  >
                    <Download className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-slate-800">{opt.title}</div>
                      <div className="text-[11px] text-slate-400">{opt.desc}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {isAdmin && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  if (isAllCompanies) {
                    showError('Select a Company', 'Please select a specific company from the dropdown first to connect a social media account.');
                    return;
                  }
                  setEditingAccount(null);
                  setConnectPlatform('facebook');
                  setConnectOpen(true);
                }}
                className="h-9 border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs"
              >
                <Plus className="h-3.5 w-3.5 mr-1.5" />
                Connect Account
              </Button>
              <Button
                size="sm"
                disabled={syncing}
                onClick={() => handleSyncNow()}
                className="h-9 bg-indigo-600 hover:bg-indigo-500 text-white text-xs"
              >
                <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? 'Syncing...' : 'Sync Now'}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* ── Clear Disconnection / Sync Error Alert Banner ── */}
      {syncAlerts.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50/90 p-4 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-red-900">
            <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
            Action Required: Social Media Account Disconnected or Sync Failed
          </div>
          <div className="space-y-1.5">
            {syncAlerts.map((alert) => (
              <div key={alert.accountId} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-lg bg-white/80 border border-red-100 px-3 py-2 text-xs">
                <div className="text-red-800">
                  {alert.companyName && <span className="font-semibold mr-1.5">{alert.companyName} —</span>}
                  <span className="font-bold uppercase mr-1.5">[{alert.platform}]</span>
                  <span className="font-semibold">{alert.accountName}:</span>{' '}
                  <span>{alert.message}</span>
                </div>
                {isAdmin && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const acc = accounts.find((a) => a.id === alert.accountId);
                      if (acc) {
                        setEditingAccount(acc);
                        setConnectPlatform(acc.platform);
                        setConnectOpen(true);
                      }
                    }}
                    className="h-7 text-xs border-red-200 text-red-700 hover:bg-red-100 shrink-0"
                  >
                    <PlugZap className="h-3 w-3 mr-1" /> Reconnect
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Insights Permission Warning Banner (Views / Shares) ── */}
      {insightWarnings.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/90 p-4 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-900">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            Limited Insights Permissions: Views or Shares Could Not Be Fetched
          </div>
          <div className="space-y-1.5">
            {insightWarnings.map((acc) => (
              <div key={acc.id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-lg bg-white/80 border border-amber-100 px-3 py-2 text-xs">
                <div className="text-amber-900">
                  {acc.company_name && <span className="font-semibold mr-1.5">{acc.company_name} —</span>}
                  <span className="font-bold uppercase mr-1.5">[{acc.platform}]</span>
                  <span className="font-semibold">{acc.account_name || acc.external_account_id}:</span>{' '}
                  <span>{acc.insight_warning}</span>
                </div>
                {isAdmin && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingAccount(acc);
                      setConnectPlatform(acc.platform);
                      setConnectOpen(true);
                    }}
                    className="h-7 text-xs border-amber-200 text-amber-800 hover:bg-amber-100 shrink-0"
                  >
                    <PlugZap className="h-3 w-3 mr-1" /> Update Token
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Filter Bar (Date Range & Platform) ── */}
      <Card className="border-slate-200 bg-white">
        <CardContent className="p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-500 flex items-center gap-1 mr-1">
              <Calendar className="h-3.5 w-3.5" /> Date Range:
            </span>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPostsPage(1);
              }}
              className="h-8 w-36 text-xs border-slate-200"
            />
            <span className="text-xs text-slate-400">to</span>
            <Input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPostsPage(1);
              }}
              className="h-8 w-36 text-xs border-slate-200"
            />
            <div className="flex flex-wrap gap-1 ml-1">
              {[
                { key: '30d', label: '30D' },
                { key: '3m', label: '3M' },
                { key: '6m', label: '6M' },
                { key: 'ytd', label: 'YTD' },
                { key: 'all', label: 'All Time' }
              ].map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => applyPresetRange(p.key)}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">Platform:</span>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {['all', 'facebook', 'instagram', 'youtube'].map((plat) => (
                <button
                  key={plat}
                  type="button"
                  onClick={() => {
                    setPlatformFilter(plat);
                    setPostsPage(1);
                  }}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition ${
                    platformFilter === plat
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {plat}
                </button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ── Platform & Total KPI Cards ── */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* Overall Summary */}
        <Card className="border-slate-200 bg-white border-t-4 border-t-indigo-600">
          <CardContent className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-700">All Platforms</span>
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                {formatNumber(summary.overall.totalPosts)} Posts
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <p className="text-[11px] text-slate-400">Total Views</p>
                <p className="text-lg font-bold text-slate-900">{formatNumber(summary.overall.totalViews)}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Total Likes</p>
                <p className="text-lg font-bold text-slate-900">{formatNumber(summary.overall.totalLikes)}</p>
              </div>
              <div className="col-span-2 pt-1 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500">Combined Audience</span>
                <strong className="text-slate-800">{formatNumber(summary.overall.totalFollowers)}</strong>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Facebook Card */}
        <Card className="border-slate-200 bg-white border-t-4 border-t-blue-600">
          <CardContent className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-blue-700">Facebook</span>
              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                {formatNumber(summary.platforms.facebook.posts)} Posts
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <p className="text-[11px] text-slate-400">FB Views</p>
                <p className="text-lg font-bold text-slate-900">{formatNumber(summary.platforms.facebook.views)}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">FB Likes</p>
                <p className="text-lg font-bold text-slate-900">{formatNumber(summary.platforms.facebook.likes)}</p>
              </div>
              <div className="col-span-2 pt-1 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500">FB Followers</span>
                <strong className="text-slate-800">{formatNumber(summary.platforms.facebook.followers)}</strong>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Instagram Card */}
        <Card className="border-slate-200 bg-white border-t-4 border-t-pink-600">
          <CardContent className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-pink-700">Instagram</span>
              <span className="rounded-full bg-pink-50 px-2 py-0.5 text-[11px] font-semibold text-pink-700">
                {formatNumber(summary.platforms.instagram.posts)} Posts
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <p className="text-[11px] text-slate-400">Insta Views</p>
                <p className="text-lg font-bold text-slate-900">{formatNumber(summary.platforms.instagram.views)}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Insta Likes</p>
                <p className="text-lg font-bold text-slate-900">{formatNumber(summary.platforms.instagram.likes)}</p>
              </div>
              <div className="col-span-2 pt-1 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500">Insta Followers</span>
                <strong className="text-slate-800">{formatNumber(summary.platforms.instagram.followers)}</strong>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* YouTube Card */}
        <Card className="border-slate-200 bg-white border-t-4 border-t-red-600">
          <CardContent className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-red-700">YouTube</span>
              <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                {formatNumber(summary.platforms.youtube.posts)} Videos
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <p className="text-[11px] text-slate-400">YouTube Views</p>
                <p className="text-lg font-bold text-slate-900">{formatNumber(summary.platforms.youtube.views)}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Subscribers</p>
                <p className="text-lg font-bold text-slate-900">{formatNumber(summary.platforms.youtube.subscribers)}</p>
              </div>
              <div className="col-span-2 pt-1 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500">Video Likes</span>
                <strong className="text-slate-800">{formatNumber(summary.platforms.youtube.likes)}</strong>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ── Main Dashboard Tabs ── */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="flex flex-wrap w-full md:w-auto border border-slate-200 bg-slate-100 text-slate-500 rounded-lg h-auto p-1 gap-1">
          <TabsTrigger value="overview" className="rounded-md data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-xs px-4 py-1.5 text-xs">
            <BarChart3 className="h-3.5 w-3.5 mr-1.5" /> Overview &amp; Comparisons
          </TabsTrigger>
          <TabsTrigger value="monthly" className="rounded-md data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-xs px-4 py-1.5 text-xs">
            <TableProperties className="h-3.5 w-3.5 mr-1.5" /> Monthly Performance Report
          </TabsTrigger>
          <TabsTrigger value="posts" className="rounded-md data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-xs px-4 py-1.5 text-xs">
            <Video className="h-3.5 w-3.5 mr-1.5" /> Published Content
          </TabsTrigger>
          <TabsTrigger value="integrations" className="rounded-md data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-xs px-4 py-1.5 text-xs">
            <Settings2 className="h-3.5 w-3.5 mr-1.5" /> Integrations &amp; Sync Logs
          </TabsTrigger>
        </TabsList>

        {/* ═══════════════════════════════════════════════════════════════════ */}
        {/* TAB 1: OVERVIEW, CHARTS & MONTH COMPARISON                         */}
        {/* ═══════════════════════════════════════════════════════════════════ */}
        <TabsContent value="overview" className="space-y-6 mt-4">
          {monthlyReport.length === 0 ? (
            <Card className="border-slate-200 bg-white">
              <CardContent className="py-12 text-center space-y-3">
                <BarChart3 className="h-10 w-10 text-slate-300 mx-auto" />
                <h3 className="text-base font-semibold text-slate-800">No Social Media Metrics Yet</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Connect your Facebook Page, Instagram Business Account, or YouTube Channel to automatically pull live metrics, or import an existing Excel sheet to populate historical data.
                </p>
                {isAdmin && (
                  <div className="flex justify-center gap-2 pt-2">
                    <Button size="sm" onClick={() => setConnectOpen(true)} className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs">
                      <Plus className="h-3.5 w-3.5 mr-1.5" /> Connect Social Account
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setImportOpen(true)} className="text-xs border-slate-200">
                      <Upload className="h-3.5 w-3.5 mr-1.5" /> Import Excel
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ) : (
            <>
              {/* Charts Grid */}
              <div className="grid gap-6 lg:grid-cols-2">
                <Card className="border-slate-200 bg-white">
                  <CardHeader>
                    <CardTitle className="text-base font-semibold text-slate-900">Monthly Views Across Platforms</CardTitle>
                    <CardDescription className="text-xs text-slate-500">Facebook, Instagram &amp; YouTube video/reel views by month</CardDescription>
                  </CardHeader>
                  <CardContent className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={monthlyReport} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                        <XAxis dataKey="month" stroke="#64748b" fontSize={11} />
                        <YAxis stroke="#64748b" fontSize={11} />
                        <Tooltip contentStyle={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0', borderRadius: '8px', fontSize: '12px' }} />
                        <Legend iconType="circle" wrapperStyle={{ fontSize: '11px' }} />
                        <Line type="monotone" dataKey="fb_views" name="Facebook Views" stroke="#2563eb" strokeWidth={2.5} dot={{ r: 3 }} />
                        <Line type="monotone" dataKey="insta_views" name="Insta Views" stroke="#db2777" strokeWidth={2.5} dot={{ r: 3 }} />
                        <Line type="monotone" dataKey="youtube_views" name="YouTube Views" stroke="#dc2626" strokeWidth={2.5} dot={{ r: 3 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>

                <Card className="border-slate-200 bg-white">
                  <CardHeader>
                    <CardTitle className="text-base font-semibold text-slate-900">Monthly Likes &amp; Publishing Activity</CardTitle>
                    <CardDescription className="text-xs text-slate-500">Total FB Likes vs Total Insta Likes per month</CardDescription>
                  </CardHeader>
                  <CardContent className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={monthlyReport} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                        <XAxis dataKey="month" stroke="#64748b" fontSize={11} />
                        <YAxis stroke="#64748b" fontSize={11} />
                        <Tooltip contentStyle={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0', borderRadius: '8px', fontSize: '12px' }} />
                        <Legend iconType="circle" wrapperStyle={{ fontSize: '11px' }} />
                        <Bar dataKey="fb_likes" name="FB Likes" fill="#2563eb" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="insta_likes" name="Insta Likes" fill="#db2777" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              </div>

              {/* Super Admin: Per-Company Social Performance Breakdown */}
              {isAllCompanies && companyBreakdown.length > 0 && (
                <Card className="border-slate-200 bg-white">
                  <CardHeader>
                    <CardTitle className="text-base font-semibold text-slate-900">All Companies Social Performance</CardTitle>
                    <CardDescription className="text-xs text-slate-500">
                      Overview of every company tenant&apos;s connected platforms, engagement, and latest sync status
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-0">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-y border-slate-200 bg-slate-50 text-slate-600">
                            <th className="px-4 py-3 text-left font-semibold uppercase tracking-wider">Company</th>
                            <th className="px-4 py-3 text-left font-semibold uppercase tracking-wider">Connected Platforms</th>
                            <th className="px-4 py-3 text-right font-semibold uppercase tracking-wider">Posts</th>
                            <th className="px-4 py-3 text-right font-semibold uppercase tracking-wider">Total Likes</th>
                            <th className="px-4 py-3 text-right font-semibold uppercase tracking-wider">Total Views</th>
                            <th className="px-4 py-3 text-right font-semibold uppercase tracking-wider">Audience</th>
                            <th className="px-4 py-3 text-left font-semibold uppercase tracking-wider">Last Synced</th>
                            <th className="px-4 py-3 text-right font-semibold uppercase tracking-wider">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {companyBreakdown.map((cb) => {
                            const totalLikes = cb.fb_likes + cb.insta_likes;
                            const totalViews = cb.fb_views + cb.insta_views + cb.youtube_views;
                            const totalAudience = cb.fb_followers + cb.insta_followers + cb.youtube_subscribers;
                            return (
                              <tr key={cb.company_id} className="border-b border-slate-100 hover:bg-slate-50/70">
                                <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
                                  {cb.company_name}
                                  {cb.error_count > 0 && (
                                    <span className="ml-2 inline-flex items-center rounded-full bg-red-50 border border-red-200 px-1.5 py-0.5 text-[10px] text-red-700">
                                      {cb.error_count} error
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-3">
                                  {cb.connected_platforms.length === 0 ? (
                                    <span className="text-slate-400">None connected</span>
                                  ) : (
                                    <div className="flex flex-wrap gap-1">
                                      {cb.connected_platforms.map((plat) => (
                                        <span key={plat} className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${PLATFORM_META[plat]?.badgeClass || ''}`}>
                                          {plat}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-right font-mono font-semibold text-indigo-700">{formatNumber(cb.posts)}</td>
                                <td className="px-4 py-3 text-right font-mono text-slate-700">{formatNumber(totalLikes)}</td>
                                <td className="px-4 py-3 text-right font-mono text-slate-700">{formatNumber(totalViews)}</td>
                                <td className="px-4 py-3 text-right font-mono text-slate-700">{formatNumber(totalAudience)}</td>
                                <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{formatDateTime(cb.last_social_sync_at)}</td>
                                <td className="px-4 py-3 text-right">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                      setSelectedCompanyId(String(cb.company_id));
                                      setCompareMonthA('');
                                      setCompareMonthB('');
                                      setPostsPage(1);
                                    }}
                                    className="h-7 px-2.5 text-[11px] border-slate-200"
                                  >
                                    Inspect
                                  </Button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Month-over-Month Comparison Tool */}
              {monthComparison && (
                <Card className="border-slate-200 bg-white">
                  <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <CardTitle className="text-base font-semibold text-slate-900">Month-over-Month Performance Comparison</CardTitle>
                      <CardDescription className="text-xs text-slate-500">Compare engagement, views, and audience growth across any two months</CardDescription>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <select
                        value={monthComparison.rowA.report_month}
                        onChange={(e) => setCompareMonthA(e.target.value)}
                        className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800"
                      >
                        {monthlyReport.map((m) => (
                          <option key={m.report_month} value={m.report_month}>{m.month}</option>
                        ))}
                      </select>
                      <span className="text-slate-400 font-medium">vs</span>
                      <select
                        value={monthComparison.rowB.report_month}
                        onChange={(e) => setCompareMonthB(e.target.value)}
                        className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700"
                      >
                        {monthlyReport.map((m) => (
                          <option key={m.report_month} value={m.report_month}>{m.month}</option>
                        ))}
                      </select>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
                      {monthComparison.metrics.map((m) => {
                        const delta = calcDelta(m.a, m.b);
                        return (
                          <div key={m.label} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1">
                            <p className="text-[11px] font-semibold text-slate-500">{m.label}</p>
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-base font-bold text-slate-900">{formatNumber(m.a)}</span>
                              <span className={`inline-flex items-center text-[11px] font-semibold ${
                                delta.dir === 'up' ? 'text-emerald-600' : delta.dir === 'down' ? 'text-red-600' : 'text-slate-400'
                              }`}>
                                {delta.dir === 'up' && <ArrowUpRight className="h-3 w-3" />}
                                {delta.dir === 'down' && <ArrowDownRight className="h-3 w-3" />}
                                {delta.pct > 0 ? `+${delta.pct}%` : `${delta.pct}%`}
                              </span>
                            </div>
                            <p className="text-[10px] text-slate-400">
                              {monthComparison.rowB.month}: {formatNumber(m.b)}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
              )}
            </>
          )}
        </TabsContent>

        {/* ═══════════════════════════════════════════════════════════════════ */}
        {/* TAB 2: MONTHLY PERFORMANCE REPORT (EXACT 10 COLUMNS)               */}
        {/* ═══════════════════════════════════════════════════════════════════ */}
        <TabsContent value="monthly" className="space-y-4 mt-4">
          <Card className="border-slate-200 bg-white">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <CardTitle className="text-base font-semibold text-slate-900">Monthly Performance Report</CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Automated monthly social tracking across Facebook, Instagram, and YouTube
                </CardDescription>
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={exporting}
                onClick={() => handleExportExcel('monthly')}
                className="h-8 text-xs border-slate-200 text-slate-700"
              >
                <Download className="h-3.5 w-3.5 mr-1.5 text-emerald-600" />
                Download Monthly Excel
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-y border-slate-200 bg-slate-50 text-slate-600">
                      {[
                        'Month',
                        'Total FB Likes',
                        'Total Insta Likes',
                        'Facebook Views',
                        'Insta Views',
                        'Posts',
                        'YouTube Views',
                        'YouTube Subscribers',
                        'Insta Followers',
                        'FB Followers'
                      ].map((col) => (
                        <th key={col} className="px-4 py-3 text-left font-semibold uppercase tracking-wider whitespace-nowrap">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {monthlyReport.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="px-4 py-10 text-center text-slate-400">
                          No monthly performance records found for the selected filters.
                        </td>
                      </tr>
                    ) : (
                      <>
                        {monthlyReport.map((row) => (
                          <tr key={row.report_month} className="border-b border-slate-100 hover:bg-slate-50/70 transition-colors">
                            <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">{row.month}</td>
                            <td className="px-4 py-3 font-mono text-slate-700">{formatNumber(row.fb_likes)}</td>
                            <td className="px-4 py-3 font-mono text-slate-700">{formatNumber(row.insta_likes)}</td>
                            <td className="px-4 py-3 font-mono text-slate-700">{formatNumber(row.fb_views)}</td>
                            <td className="px-4 py-3 font-mono text-slate-700">{formatNumber(row.insta_views)}</td>
                            <td className="px-4 py-3 font-mono font-semibold text-indigo-700">{formatNumber(row.posts)}</td>
                            <td className="px-4 py-3 font-mono text-slate-700">{formatNumber(row.youtube_views)}</td>
                            <td className="px-4 py-3 font-mono text-slate-700">{formatNumber(row.youtube_subscribers)}</td>
                            <td className="px-4 py-3 font-mono text-slate-700">{formatNumber(row.insta_followers)}</td>
                            <td className="px-4 py-3 font-mono text-slate-700">{formatNumber(row.fb_followers)}</td>
                          </tr>
                        ))}
                        <tr className="bg-indigo-50/70 border-t-2 border-indigo-200 font-bold text-slate-900">
                          <td className="px-4 py-3">Total</td>
                          <td className="px-4 py-3 font-mono">{formatNumber(monthlyTotals.fb_likes)}</td>
                          <td className="px-4 py-3 font-mono">{formatNumber(monthlyTotals.insta_likes)}</td>
                          <td className="px-4 py-3 font-mono">{formatNumber(monthlyTotals.fb_views)}</td>
                          <td className="px-4 py-3 font-mono">{formatNumber(monthlyTotals.insta_views)}</td>
                          <td className="px-4 py-3 font-mono text-indigo-700">{formatNumber(monthlyTotals.posts)}</td>
                          <td className="px-4 py-3 font-mono">{formatNumber(monthlyTotals.youtube_views)}</td>
                          <td className="px-4 py-3 font-mono">{formatNumber(monthlyTotals.youtube_subscribers)}</td>
                          <td className="px-4 py-3 font-mono">{formatNumber(monthlyTotals.insta_followers)}</td>
                          <td className="px-4 py-3 font-mono">{formatNumber(monthlyTotals.fb_followers)}</td>
                        </tr>
                      </>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ═══════════════════════════════════════════════════════════════════ */}
        {/* TAB 3: PUBLISHED CONTENT & ENGAGEMENT                              */}
        {/* ═══════════════════════════════════════════════════════════════════ */}
        <TabsContent value="posts" className="space-y-4 mt-4">
          <Card className="border-slate-200 bg-white">
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base font-semibold text-slate-900">Published Content &amp; Engagement</CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  {postsTotal} published item{postsTotal === 1 ? '' : 's'} tracked across connected platforms
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <Input
                    placeholder="Search title, caption, link..."
                    value={postsSearch}
                    onChange={(e) => {
                      setPostsSearch(e.target.value);
                      setPostsPage(1);
                    }}
                    className="pl-8 h-8 text-xs w-52 border-slate-200"
                  />
                </div>
                <select
                  value={postsMediaType}
                  onChange={(e) => {
                    setPostsMediaType(e.target.value);
                    setPostsPage(1);
                  }}
                  className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
                >
                  <option value="all">All Formats</option>
                  <option value="reel">Reels</option>
                  <option value="video">Videos</option>
                  <option value="banner">Banners / Images</option>
                  <option value="carousel">Carousels</option>
                  <option value="post">Posts</option>
                </select>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleExportExcel('posts')}
                  className="h-8 text-xs border-slate-200"
                >
                  <Download className="h-3.5 w-3.5 mr-1 text-emerald-600" /> Export Excel
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-y border-slate-200 bg-slate-50 text-slate-600">
                      {isAllCompanies && <th className="px-4 py-3 text-left font-semibold uppercase tracking-wider">Company</th>}
                      <th className="px-4 py-3 text-left font-semibold uppercase tracking-wider">Published</th>
                      <th className="px-4 py-3 text-left font-semibold uppercase tracking-wider">Platform</th>
                      <th className="px-4 py-3 text-left font-semibold uppercase tracking-wider">Type</th>
                      <th className="px-4 py-3 text-left font-semibold uppercase tracking-wider">Content / Link</th>
                      <th className="px-4 py-3 text-right font-semibold uppercase tracking-wider">Likes</th>
                      <th className="px-4 py-3 text-right font-semibold uppercase tracking-wider">Views</th>
                      <th className="px-4 py-3 text-right font-semibold uppercase tracking-wider">Comments</th>
                      <th className="px-4 py-3 text-right font-semibold uppercase tracking-wider">Shares</th>
                    </tr>
                  </thead>
                  <tbody>
                    {postsLoading ? (
                      <tr>
                        <td colSpan={isAllCompanies ? 9 : 8} className="px-4 py-12 text-center">
                          <Loader2 className="h-6 w-6 animate-spin text-indigo-500 mx-auto" />
                        </td>
                      </tr>
                    ) : posts.length === 0 ? (
                      <tr>
                        <td colSpan={isAllCompanies ? 9 : 8} className="px-4 py-12 text-center text-slate-400">
                          No published content found matching your filters.
                        </td>
                      </tr>
                    ) : (
                      posts.map((post) => {
                        const pm = PLATFORM_META[post.platform] || PLATFORM_META.facebook;
                        return (
                          <tr key={post.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                            {isAllCompanies && (
                              <td className="px-4 py-3 whitespace-nowrap font-semibold text-slate-700">
                                {post.company_name || `#${post.company_id}`}
                              </td>
                            )}
                            <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                              {new Date(post.published_at).toLocaleDateString('en-GB', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric'
                              })}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${pm.badgeClass}`}>
                                <span className={`h-1.5 w-1.5 rounded-full ${pm.dotClass}`} />
                                {pm.name}
                              </span>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap capitalize text-slate-600">
                              <div className="flex items-center gap-1.5">
                                <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium">
                                  {post.media_type}
                                </span>
                                {post.is_boosted && (
                                  <span
                                    title={post.boost_breakdown
                                      ? `Meta Boosted${post.is_dark_post ? ' (Ad Only)' : ''} • Likes: ${formatNumber(post.boost_breakdown.organic_likes)} organic + ${formatNumber(post.boost_breakdown.paid_likes)} boosted • Views: ${formatNumber(post.boost_breakdown.organic_views)} organic + ${formatNumber(post.boost_breakdown.paid_views)} boosted • Comments: ${formatNumber(post.boost_breakdown.organic_comments)} + ${formatNumber(post.boost_breakdown.paid_comments)} • Shares: ${formatNumber(post.boost_breakdown.organic_shares)} + ${formatNumber(post.boost_breakdown.paid_shares)}`
                                      : 'Meta Boosted'}
                                    className="rounded bg-amber-50 border border-amber-200 text-amber-700 px-1.5 py-0.5 text-[10px] font-semibold normal-case"
                                  >
                                    {post.is_dark_post ? 'Ad Post' : 'Boosted'}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 max-w-xs">
                              <div className="font-medium text-slate-800 truncate">{post.title || 'Published Post'}</div>
                              {post.post_url && (
                                <a
                                  href={post.post_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] text-indigo-600 hover:underline truncate max-w-[260px]"
                                >
                                  View on {pm.name} <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                                </a>
                              )}
                            </td>
                            <td
                              className="px-4 py-3 text-right font-mono text-slate-800"
                              title={post.boost_breakdown ? `Organic: ${formatNumber(post.boost_breakdown.organic_likes)} | Boosted: ${formatNumber(post.boost_breakdown.paid_likes)}` : undefined}
                            >
                              {formatNumber(post.likes_count)}
                            </td>
                            <td
                              className="px-4 py-3 text-right font-mono text-slate-800"
                              title={post.boost_breakdown ? `Organic: ${formatNumber(post.boost_breakdown.organic_views)} | Boosted: ${formatNumber(post.boost_breakdown.paid_views)}` : undefined}
                            >
                              {post.is_banner && !post.views_count ? (
                                <span className="rounded bg-amber-50 text-amber-700 border border-amber-200 px-1.5 py-0.5 text-[10px] font-sans">
                                  Banner
                                </span>
                              ) : (
                                formatNumber(post.views_count)
                              )}
                            </td>
                            <td
                              className="px-4 py-3 text-right font-mono text-slate-600"
                              title={post.boost_breakdown ? `Organic: ${formatNumber(post.boost_breakdown.organic_comments)} | Boosted: ${formatNumber(post.boost_breakdown.paid_comments)}` : undefined}
                            >
                              {formatNumber(post.comments_count)}
                            </td>
                            <td
                              className="px-4 py-3 text-right font-mono text-slate-600"
                              title={post.boost_breakdown ? `Organic: ${formatNumber(post.boost_breakdown.organic_shares)} | Boosted: ${formatNumber(post.boost_breakdown.paid_shares)}` : undefined}
                            >
                              {formatNumber(post.shares_count)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {postsTotal > 0 && (
                <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 text-xs">
                  <span className="text-slate-500">
                    Page {postsPage} of {postsTotalPages} • {postsTotal} total posts
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={postsPage <= 1}
                      onClick={() => setPostsPage((p) => Math.max(1, p - 1))}
                      className="h-7 w-7 p-0 border-slate-200"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={postsPage >= postsTotalPages}
                      onClick={() => setPostsPage((p) => Math.min(postsTotalPages, p + 1))}
                      className="h-7 w-7 p-0 border-slate-200"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ═══════════════════════════════════════════════════════════════════ */}
        {/* TAB 4: INTEGRATIONS, SCHEDULE & SYNC LOGS                          */}
        {/* ═══════════════════════════════════════════════════════════════════ */}
        <TabsContent value="integrations" className="space-y-6 mt-4">
          {/* Auto-Sync Schedule Card */}
          <Card className="border-slate-200 bg-white">
            <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Automated Background Synchronization</h3>
                <p className="text-xs text-slate-500">
                  CRM automatically fetches updated Likes, Views, Followers, Subscribers, and Posts via official APIs on this schedule.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <label className="text-xs font-medium text-slate-600">Sync Frequency:</label>
                <select
                  disabled={!isAdmin || isAllCompanies}
                  value={companyInfo?.social_sync_interval || '6h'}
                  onChange={(e) => handleIntervalChange(e.target.value)}
                  className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 disabled:opacity-60"
                >
                  <option value="1h">Every 1 Hour</option>
                  <option value="6h">Every 6 Hours (Recommended)</option>
                  <option value="12h">Every 12 Hours</option>
                  <option value="24h">Once Daily</option>
                  <option value="manual">Manual Only</option>
                </select>
                {isAdmin && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={syncing}
                    onClick={() => handleSyncNow(null, 'all', true)}
                    className="h-8 text-xs border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${syncing ? 'animate-spin' : ''}`} />
                    Sync Full History
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Connected Accounts Grid */}
          <div className="grid gap-4 md:grid-cols-3">
            {['facebook', 'instagram', 'youtube'].map((plat) => {
              const pm = PLATFORM_META[plat];
              const platAccounts = accounts.filter((a) => a.platform === plat);

              return (
                <Card key={plat} className={`border-slate-200 bg-white border-t-4 ${pm.accentBorder}`}>
                  <CardHeader className="pb-3 flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="text-sm font-bold text-slate-900">{pm.name}</CardTitle>
                      <CardDescription className="text-[11px] text-slate-500">
                        {plat === 'youtube' ? 'Views, Subscribers & Videos' : 'Likes, Followers, Views & Posts'}
                      </CardDescription>
                    </div>
                    {isAdmin && !isAllCompanies && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingAccount(null);
                          setConnectPlatform(plat);
                          setConnectOpen(true);
                        }}
                        className="h-7 px-2.5 text-xs border-slate-200"
                      >
                        <Plus className="h-3 w-3 mr-1" /> Add
                      </Button>
                    )}
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {platAccounts.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center space-y-2">
                        <p className="text-xs text-slate-500">No {pm.name} account connected.</p>
                        {isAdmin && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditingAccount(null);
                              setConnectPlatform(plat);
                              setConnectOpen(true);
                            }}
                            className="h-7 text-xs border-slate-200"
                          >
                            Connect {pm.name}
                          </Button>
                        )}
                      </div>
                    ) : (
                      platAccounts.map((acc) => (
                        <div key={acc.id} className="rounded-lg border border-slate-200 p-3 space-y-2.5 bg-slate-50/40">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              {isAllCompanies && acc.company_name && (
                                <span className="inline-block mb-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                                  {acc.company_name}
                                </span>
                              )}
                              <p className="text-xs font-bold text-slate-900 truncate">{acc.account_name || acc.external_account_id}</p>
                              <p className="text-[11px] text-slate-400 font-mono truncate">{acc.account_handle || acc.external_account_id}</p>
                            </div>
                            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold shrink-0 ${
                              acc.status === 'connected'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : acc.status === 'error'
                                  ? 'bg-red-50 text-red-700 border border-red-200'
                                  : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}>
                              {acc.status === 'connected' && <CheckCircle2 className="h-2.5 w-2.5" />}
                              {acc.status === 'error' && <XCircle className="h-2.5 w-2.5" />}
                              {acc.status}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 bg-white rounded border border-slate-100 p-2">
                            <div>
                              <span className="text-slate-400 block">{plat === 'youtube' ? 'Subscribers' : 'Followers'}</span>
                              <strong className="text-slate-800">{formatNumber(acc.followers_count)}</strong>
                            </div>
                            <div>
                              <span className="text-slate-400 block">Last Sync</span>
                              <strong className="text-slate-800">{acc.last_synced_at ? new Date(acc.last_synced_at).toLocaleDateString('en-GB') : 'Never'}</strong>
                            </div>
                          </div>

                          {acc.last_error_message && (
                            <div className="rounded bg-red-50 border border-red-200 p-2 text-[11px] text-red-700">
                              {acc.last_error_message}
                            </div>
                          )}

                          {!acc.last_error_message && acc.insight_warning && (
                            <div className="rounded bg-amber-50 border border-amber-200 p-2 text-[11px] text-amber-800">
                              {acc.insight_warning}
                            </div>
                          )}

                          {isAdmin && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                <Button
                                size="sm"
                                variant="outline"
                                disabled={syncing}
                                onClick={() => handleSyncNow(acc.id, acc.platform, false, acc.company_id)}
                                className="h-7 px-2 text-[11px] border-slate-200 bg-white"
                              >
                                <RefreshCw className="h-3 w-3 mr-1" /> Sync
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setEditingAccount(acc);
                                  setConnectPlatform(acc.platform);
                                  setConnectOpen(true);
                                }}
                                className="h-7 px-2 text-[11px] border-slate-200 bg-white"
                              >
                                <PlugZap className="h-3 w-3 mr-1" /> Reconnect
                              </Button>
                              {acc.status !== 'disconnected' && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => handleDisconnectAccount(acc)}
                                  className="h-7 px-2 text-[11px] text-amber-700 hover:bg-amber-50"
                                >
                                  <Unplug className="h-3 w-3 mr-1" /> Disconnect
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleDeleteAccount(acc)}
                                className="h-7 px-2 text-[11px] text-red-600 hover:bg-red-50 ml-auto"
                              >
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Synchronization Logs Table */}
          <Card className="border-slate-200 bg-white">
            <CardHeader>
              <CardTitle className="text-base font-semibold text-slate-900">Synchronization History &amp; Error Logs</CardTitle>
              <CardDescription className="text-xs text-slate-500">Latest 20 scheduled, manual, and import synchronization events</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-y border-slate-200 bg-slate-50 text-slate-600">
                      <th className="px-4 py-2.5 text-left font-semibold uppercase tracking-wider">Time</th>
                      {isAllCompanies && <th className="px-4 py-2.5 text-left font-semibold uppercase tracking-wider">Company</th>}
                      <th className="px-4 py-2.5 text-left font-semibold uppercase tracking-wider">Platform</th>
                      <th className="px-4 py-2.5 text-left font-semibold uppercase tracking-wider">Trigger</th>
                      <th className="px-4 py-2.5 text-left font-semibold uppercase tracking-wider">Status</th>
                      <th className="px-4 py-2.5 text-right font-semibold uppercase tracking-wider">Items Synced</th>
                      <th className="px-4 py-2.5 text-left font-semibold uppercase tracking-wider">Details / Error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {syncLogs.length === 0 ? (
                      <tr>
                        <td colSpan={isAllCompanies ? 7 : 6} className="px-4 py-8 text-center text-slate-400">
                          No synchronization runs recorded yet.
                        </td>
                      </tr>
                    ) : (
                      syncLogs.map((log) => (
                        <tr key={log.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                          <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">{formatDateTime(log.started_at)}</td>
                          {isAllCompanies && <td className="px-4 py-2.5 whitespace-nowrap font-semibold text-slate-700">{log.company_name || `#${log.company_id}`}</td>}
                          <td className="px-4 py-2.5 capitalize font-medium text-slate-800">{log.platform}</td>
                          <td className="px-4 py-2.5 capitalize text-slate-500">{log.trigger_type}</td>
                          <td className="px-4 py-2.5">
                            <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              log.status === 'success'
                                ? 'bg-emerald-50 text-emerald-700'
                                : log.status === 'partial'
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-red-50 text-red-700'
                            }`}>
                              {log.status}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-slate-700">{formatNumber(log.posts_synced)}</td>
                          <td className="px-4 py-2.5 text-slate-600 max-w-md truncate" title={log.error_message || 'Completed cleanly'}>
                            {log.error_message || 'Completed cleanly'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Dialogs */}
      {connectOpen && (
        <ConnectAccountDialog
          key={`${connectPlatform}-${editingAccount?.id || 'new'}`}
          open={connectOpen}
          onOpenChange={setConnectOpen}
          initialPlatform={connectPlatform}
          editingAccount={editingAccount}
          companyId={editingAccount?.company_id || (selectedCompanyId !== 'all' ? selectedCompanyId : null)}
          companyFacebookSettings={{
            hasCreds: Boolean(companyInfo?.has_facebook_lead_ads_creds),
            pageId: companyInfo?.facebook_page_id || ''
          }}
          oauthConfigured={dashboard?.oauthConfigured}
          onSaved={() => {
            loadDashboard();
            if (activeTab === 'posts') loadPosts();
          }}
        />
      )}

      <ImportExcelDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        companyId={selectedCompanyId}
        onImported={() => {
          loadDashboard();
          if (activeTab === 'posts') loadPosts();
        }}
      />
    </div>
  );
}
