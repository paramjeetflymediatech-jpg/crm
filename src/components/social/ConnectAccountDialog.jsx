'use client';

import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Loader2,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  ExternalLink,
  PlugZap,
  ChevronDown,
  ChevronUp,
  BookOpen,
  Lightbulb
} from 'lucide-react';
import { apiFetch } from '@/lib/clientApi';
import { showError, Toast } from '@/lib/sweetalert';

const PLATFORM_HELP = {
  facebook: {
    label: 'Facebook Page',
    idLabel: 'Facebook Page ID *',
    idPlaceholder: 'e.g. 102938475610293',
    tokenLabel: 'Long-Lived Page Access Token *',
    tokenPlaceholder: 'EAAGm0PX4ZCps...',
    prerequisites: [
      'You must have Admin / Full Control access to the Facebook Page in Meta Business Suite.',
      'A Meta Developer App (Business type) created at developers.facebook.com.'
    ],
    steps: [
      {
        title: '1. Find your Facebook Page ID',
        detail: 'Open your Facebook Page → About → Page Transparency (or Settings → Page Setup). Copy the numeric Page ID (e.g. 102938475610293).'
      },
      {
        title: '2. Open Graph API Explorer & select your App',
        detail: 'Go to developers.facebook.com/tools/explorer, choose your Meta App in the top-right "Meta App" dropdown, and switch "User or Page" to your Facebook Page.'
      },
      {
        title: '3. Add required permissions',
        detail: 'Under Permissions, add: pages_show_list, pages_read_engagement, pages_read_user_content, and read_insights (plus instagram_basic & instagram_manage_insights if auto-linking Instagram).'
      },
      {
        title: '4. Generate & extend to a Long-Lived Page Token',
        detail: 'Click "Generate Access Token" and approve the Page. Click the blue (i) icon next to the token → "Open in Access Token Tool" → click "Extend Access Token" so it does not expire in 1 hour (long-lived Page tokens remain valid indefinitely unless revoked).'
      },
      {
        title: '5. Verify & Save in CRM',
        detail: 'Paste the Page ID and Page Access Token below, keep "Auto-discover linked Instagram" checked if applicable, click "Test Connection", then click "Save & Sync Now".'
      }
    ],
    tips: [
      'Use a Page Access Token (not a User Access Token) — otherwise posts and insights will fail with permission errors.',
      'When connected, the CRM automatically syncs up to 5,000 previous Page posts, likes, comments, shares, and video/reel views.'
    ],
    links: [
      { label: 'Meta Graph API Explorer', url: 'https://developers.facebook.com/tools/explorer/' },
      { label: 'Access Token Debugger', url: 'https://developers.facebook.com/tools/debug/accesstoken/' }
    ]
  },
  instagram: {
    label: 'Instagram Business Account',
    idLabel: 'Instagram Business Account ID *',
    idPlaceholder: 'e.g. 17841405793187218',
    tokenLabel: 'Long-Lived Page / Instagram Access Token *',
    tokenPlaceholder: 'EAAGm0PX4ZCps...',
    prerequisites: [
      'Your Instagram profile must be switched to a Professional Account (Business or Creator) — personal IG accounts are not supported by Meta API.',
      'The Instagram Business account must be linked to a Facebook Page (Instagram Settings → Sharing / Linked Accounts, or Meta Business Suite).'
    ],
    steps: [
      {
        title: '1. Quickest Option — Auto-Discover via Facebook Page',
        detail: 'If you already have your Facebook Page ID & Token, switch to the "Facebook" tab above and connect your Page with "Auto-discover & connect linked Instagram Business Account" checked. The CRM will add Instagram automatically.'
      },
      {
        title: '2. Find your Instagram Business Account ID (17-digit ID)',
        detail: 'In Graph API Explorer, query GET /{your-facebook-page-id}?fields=instagram_business_account{id,username} using your Page Access Token. Copy the numeric "id" inside instagram_business_account (starts with 1784...).'
      },
      {
        title: '3. Verify required Meta permissions',
        detail: 'Ensure the token includes instagram_basic, instagram_manage_insights, pages_show_list, and pages_read_engagement.'
      },
      {
        title: '4. Test & Sync Historical Reels/Posts',
        detail: 'Paste the 17-digit Instagram Business Account ID and Long-Lived Access Token below, click "Test Connection" to confirm your @handle and follower count, then click "Save & Sync Now".'
      }
    ],
    tips: [
      'Do NOT paste your Instagram @username in the ID field — Meta Graph API requires the numeric 17-digit Instagram Business Account ID.',
      'Media views (plays/views) are only returned for Reels and Videos; static image/carousel banners are automatically tracked as "banner" for views.'
    ],
    links: [
      { label: 'Meta Graph API Explorer', url: 'https://developers.facebook.com/tools/explorer/' },
      { label: 'Meta Business Suite', url: 'https://business.facebook.com/settings/instagram-accounts' }
    ]
  },
  youtube: {
    label: 'YouTube Channel',
    idLabel: 'YouTube Channel ID, @Handle, or Channel URL *',
    idPlaceholder: 'e.g. UC_x5XG1OV2P6uZZ5FSM9Ttw or @ChannelHandle',
    tokenLabel: 'YouTube Data API v3 Key (or OAuth Access Token)',
    tokenPlaceholder: 'AIzaSy...',
    prerequisites: [
      'A Google account with access to Google Cloud Console (console.cloud.google.com).',
      'Your YouTube Channel must be public so channel statistics and uploaded videos can be read.'
    ],
    steps: [
      {
        title: '1. Enable YouTube Data API v3 in Google Cloud',
        detail: 'Go to console.cloud.google.com → create or select a project → open "APIs & Services" → "Library" → search for "YouTube Data API v3" → click "Enable".'
      },
      {
        title: '2. Create an API Key',
        detail: 'Go to "APIs & Services" → "Credentials" → click "+ Create Credentials" → "API Key". Copy the generated key (starts with AIzaSy...). Optional: restrict the key to "YouTube Data API v3" under API restrictions.'
      },
      {
        title: '3. Find your Channel ID or @Handle',
        detail: 'Open youtube.com/account_advanced to copy your Channel ID (starts with UC...), OR simply copy your channel @handle (e.g. @DrRajivGrover) or full channel URL (https://www.youtube.com/@handle).'
      },
      {
        title: '4. Test & Sync All Videos',
        detail: 'Enter your Channel ID/@handle and API Key below, click "Test Connection" to verify channel title, subscriber count, and total views, then click "Save & Sync Now" to import all uploaded videos.'
      }
    ],
    tips: [
      'A YouTube Data API v3 Key never expires and works for public subscriber counts, total channel views, and all uploaded video metrics without re-login.',
      'Note: YouTube hides exact subscriber counts if the channel has fewer than 1,000 or rounds large counts publicly (standard YouTube API behavior).'
    ],
    links: [
      { label: 'Google Cloud Console', url: 'https://console.cloud.google.com/apis/library/youtube.googleapis.com' },
      { label: 'Find YouTube Channel ID', url: 'https://www.youtube.com/account_advanced' }
    ]
  }
};

export default function ConnectAccountDialog({
  open,
  onOpenChange,
  initialPlatform = 'facebook',
  editingAccount = null,
  companyId = null,
  companyFacebookSettings = { hasCreds: false, pageId: '' },
  oauthConfigured = { meta: false, youtube: false },
  onSaved
}) {
  const [platform, setPlatform] = useState(editingAccount?.platform || initialPlatform);
  const [externalId, setExternalId] = useState(editingAccount?.external_account_id || '');
  const [accountName, setAccountName] = useState(editingAccount?.account_name || '');
  const [secretValue, setSecretValue] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [autoLinkIg, setAutoLinkIg] = useState(true);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [guideExpanded, setGuideExpanded] = useState(true);
  const [reusingFbSettings, setReusingFbSettings] = useState(false);

  const help = PLATFORM_HELP[platform] || PLATFORM_HELP.facebook;

  const buildPayload = (extra = {}) => {
    const payload = {
      platform,
      external_account_id: externalId.trim(),
      account_name: accountName.trim(),
      company_id: companyId ? Number(companyId) : undefined,
      ...extra
    };
    if (platform === 'youtube') {
      if (secretValue.trim().startsWith('ya29.')) {
        payload.access_token = secretValue.trim();
      } else if (secretValue.trim()) {
        payload.api_key = secretValue.trim();
      }
    } else if (secretValue.trim()) {
      payload.access_token = secretValue.trim();
    }
    return payload;
  };

  const handleTest = async () => {
    setErrorMsg('');
    setTestResult(null);
    if (!externalId.trim()) {
      setErrorMsg(`Please enter ${help.idLabel.replace(' *', '')}.`);
      return;
    }
    if (!secretValue.trim() && !editingAccount) {
      setErrorMsg(`Please enter ${help.tokenLabel}.`);
      return;
    }

    setTesting(true);
    try {
      const res = await apiFetch('/api/social/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload({ testOnly: true }))
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Connection verification failed.');
      } else {
        setTestResult(data.profile);
        if (!accountName && data.profile?.account_name) {
          setAccountName(data.profile.account_name);
        }
      }
    } catch (err) {
      setErrorMsg(err.message || 'Network error during connection test.');
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!externalId.trim()) {
      setErrorMsg(`Please enter ${help.idLabel.replace(' *', '')}.`);
      return;
    }

    setSaving(true);
    try {
      const isEdit = Boolean(editingAccount?.id);
      const res = await apiFetch('/api/social/accounts', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          isEdit
            ? {
                ...buildPayload({
                  id: editingAccount.id,
                  action: 'reconnect',
                  verify: true,
                  syncNow: true
                })
              }
            : buildPayload({
                autoLinkInstagram: platform === 'facebook' && autoLinkIg,
                syncNow: true
              })
        )
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to save social account.');
        return;
      }

      Toast.fire({
        icon: 'success',
        title: `${help.label} connected and synced!`
      });
      onOpenChange(false);
      if (onSaved) onSaved(data);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to save account.');
    } finally {
      setSaving(false);
    }
  };

  const handleOAuthConnect = async () => {
    setOauthLoading(true);
    setErrorMsg('');
    try {
      const provider = platform === 'youtube' ? 'youtube' : 'meta';
      const res = await apiFetch(`/api/social/oauth/${provider}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ company_id: companyId ? Number(companyId) : undefined })
      });
      const data = await res.json();
      if (!res.ok || !data.url) {
        showError('OAuth Unavailable', data.error || 'Could not start OAuth flow.');
        return;
      }
      window.location.href = data.url;
    } catch (err) {
      setErrorMsg(err.message || 'OAuth initialization failed.');
    } finally {
      setOauthLoading(false);
    }
  };

  const handleReuseFacebookLeadAds = async () => {
    setErrorMsg('');
    setTestResult(null);
    setReusingFbSettings(true);
    try {
      const res = await apiFetch('/api/social/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: 'facebook',
          external_account_id: companyFacebookSettings.pageId || externalId.trim(),
          account_name: accountName.trim(),
          company_id: companyId ? Number(companyId) : undefined,
          useCompanyFacebookSettings: true,
          autoLinkInstagram: autoLinkIg,
          syncNow: true
        })
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(
          `${data.error || 'Could not reuse saved Facebook token.'} Note: If your Lead Ads token lacks pages_read_engagement or read_insights permissions, generate an updated token with those permissions in Meta Graph API Explorer.`
        );
        return;
      }
      Toast.fire({
        icon: 'success',
        title: data.linkedInstagram
          ? 'Facebook & linked Instagram connected using saved Settings credentials!'
          : 'Facebook Page connected using saved Settings credentials!'
      });
      onOpenChange(false);
      if (onSaved) onSaved(data);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to reuse saved Facebook settings.');
    } finally {
      setReusingFbSettings(false);
    }
  };

  const canOAuth =
    (platform === 'youtube' && oauthConfigured?.youtube) ||
    ((platform === 'facebook' || platform === 'instagram') && oauthConfigured?.meta);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-slate-200 bg-white text-slate-800 sm:max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl shadow-2xl p-6">
        <DialogHeader>
          <DialogTitle className="text-lg font-bold text-slate-900">
            {editingAccount ? `Reconnect ${help.label}` : `Connect ${help.label}`}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Verify credentials with the official {platform.toUpperCase()} API and enable automated metric tracking.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {!editingAccount && (
            <div className="grid grid-cols-3 gap-2">
              {['facebook', 'instagram', 'youtube'].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setPlatform(p);
                    setTestResult(null);
                    setErrorMsg('');
                  }}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold capitalize transition ${
                    platform === p
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          )}

          {!editingAccount && platform === 'facebook' && companyFacebookSettings?.hasCreds && (
            <div className="rounded-lg border border-blue-200 bg-blue-50/80 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div className="text-xs text-blue-950">
                <p className="font-semibold">Saved Facebook Lead Ads Token Detected</p>
                <p className="text-[11px] text-blue-800">
                  Page ID <code className="bg-blue-100 px-1 rounded font-mono">{companyFacebookSettings.pageId}</code> is already saved in Settings. Try connecting directly with it (requires <code className="bg-blue-100 px-1 rounded">pages_read_engagement</code> &amp; <code className="bg-blue-100 px-1 rounded">read_insights</code>).
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                disabled={reusingFbSettings || saving || testing}
                onClick={handleReuseFacebookLeadAds}
                className="bg-blue-600 hover:bg-blue-500 text-white shrink-0 text-xs"
              >
                {reusingFbSettings ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <PlugZap className="h-3.5 w-3.5 mr-1" />}
                Use Saved Token
              </Button>
            </div>
          )}

          {canOAuth && (
            <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 p-3 flex items-center justify-between gap-3">
              <div className="text-xs text-indigo-900">
                <p className="font-semibold">One-Click OAuth Available</p>
                <p className="text-[11px] text-indigo-700">Authorize directly via {platform === 'youtube' ? 'Google' : 'Meta'} without copying tokens.</p>
              </div>
              <Button
                type="button"
                size="sm"
                disabled={oauthLoading}
                onClick={handleOAuthConnect}
                className="bg-indigo-600 hover:bg-indigo-500 text-white shrink-0 text-xs"
              >
                {oauthLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <ExternalLink className="h-3.5 w-3.5 mr-1" />}
                Connect OAuth
              </Button>
            </div>
          )}

          <div className="rounded-xl bg-slate-50 border border-slate-200 overflow-hidden">
            <button
              type="button"
              onClick={() => setGuideExpanded((v) => !v)}
              className="w-full flex items-center justify-between px-3.5 py-2.5 text-left hover:bg-slate-100/70 transition"
            >
              <span className="inline-flex items-center gap-2 text-xs font-bold text-slate-800">
                <BookOpen className="h-3.5 w-3.5 text-indigo-600" />
                Detailed {help.label} Setup Guide
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600">
                {guideExpanded ? 'Hide Guide' : 'Show Step-by-Step Guide'}
                {guideExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </span>
            </button>

            {guideExpanded && (
              <div className="border-t border-slate-200 px-3.5 py-3 space-y-3 text-[11px] text-slate-600 bg-white/70">
                {/* Prerequisites */}
                <div className="space-y-1">
                  <p className="font-bold text-slate-800 uppercase tracking-wider text-[10px]">Prerequisites</p>
                  <ul className="list-disc pl-4 space-y-0.5 text-slate-600">
                    {help.prerequisites.map((req, idx) => (
                      <li key={idx}>{req}</li>
                    ))}
                  </ul>
                </div>

                {/* Step-by-step instructions */}
                <div className="space-y-2">
                  <p className="font-bold text-slate-800 uppercase tracking-wider text-[10px]">Step-by-Step Instructions</p>
                  <div className="space-y-1.5">
                    {help.steps.map((step, idx) => (
                      <div key={idx} className="rounded-lg bg-white border border-slate-200/80 p-2.5">
                        <p className="font-semibold text-slate-900">{step.title}</p>
                        <p className="text-slate-600 mt-0.5 leading-relaxed">{step.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Tips */}
                <div className="rounded-lg bg-amber-50/80 border border-amber-200 p-2.5 space-y-1 text-amber-900">
                  <p className="font-semibold flex items-center gap-1.5 text-amber-950">
                    <Lightbulb className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                    Important Notes &amp; Troubleshooting
                  </p>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                    {help.tips.map((tip, idx) => (
                      <li key={idx}>{tip}</li>
                    ))}
                  </ul>
                </div>

                {/* Quick Portal Links */}
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Quick Links:</span>
                  {help.links.map((lnk) => (
                    <a
                      key={lnk.url}
                      href={lnk.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100"
                    >
                      {lnk.label} <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700">{help.idLabel}</label>
            <Input
              required
              value={externalId}
              onChange={(e) => setExternalId(e.target.value)}
              placeholder={help.idPlaceholder}
              className="border-slate-200 bg-slate-50 text-slate-900 font-mono text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700">
              {help.tokenLabel} {editingAccount && <span className="font-normal text-slate-400">(leave blank to keep saved token)</span>}
            </label>
            <div className="relative">
              <Input
                type={showSecret ? 'text' : 'password'}
                required={!editingAccount}
                value={secretValue}
                onChange={(e) => setSecretValue(e.target.value)}
                placeholder={editingAccount ? 'Enter new token / API key to replace...' : help.tokenPlaceholder}
                className="border-slate-200 bg-slate-50 text-slate-900 font-mono text-xs pr-9"
              />
              <button
                type="button"
                onClick={() => setShowSecret((v) => !v)}
                className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700"
              >
                {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700">Display Label <span className="font-normal text-slate-400">(optional — auto-filled from API)</span></label>
            <Input
              value={accountName}
              onChange={(e) => setAccountName(e.target.value)}
              placeholder="e.g. Official Brand Page"
              className="border-slate-200 bg-slate-50 text-slate-900 text-xs"
            />
          </div>

          {!editingAccount && platform === 'facebook' && (
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoLinkIg}
                onChange={(e) => setAutoLinkIg(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              Auto-discover &amp; connect linked Instagram Business Account (if attached to Page)
            </label>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {testResult && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Verified: {testResult.account_name}
              </div>
              <div className="text-[11px] text-emerald-700 flex flex-wrap gap-3">
                <span>Followers/Subscribers: <strong>{Number(testResult.followers_count || 0).toLocaleString()}</strong></span>
                {testResult.linked_instagram && (
                  <span>Linked IG: <strong>@{testResult.linked_instagram.username}</strong></span>
                )}
              </div>
            </div>
          )}

          <DialogFooter className="pt-3 border-t border-slate-100 flex-row justify-between sm:justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={testing || saving}
              onClick={handleTest}
              className="text-xs border-slate-200"
            >
              {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <PlugZap className="h-3.5 w-3.5 mr-1.5" />}
              Test Connection
            </Button>

            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} className="text-xs text-slate-500">
                Cancel
              </Button>
              <Button type="submit" disabled={saving || testing} className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs">
                {saving ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                    Connecting &amp; Syncing...
                  </>
                ) : (
                  'Save & Sync Now'
                )}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
