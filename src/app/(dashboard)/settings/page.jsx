'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { 
  Card, 
  CardHeader, 
  CardTitle, 
  CardDescription, 
  CardContent, 
  CardFooter 
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { 
  Building2, 
  Key, 
  User, 
  Users,
  Copy, 
  Check, 
  Plus, 
  Settings,
  RefreshCw,
  Loader2,
  Volume2,
  VolumeX,
  Play,
  Trash2,
  Mail,
  Link2,
  Eye,
  EyeOff,
  CheckCircle2,
  Shield,
  PhoneCall,
  Camera,
  Upload,
  Image as ImageIcon,
  MessageCircle,
  Globe,
  ExternalLink
} from 'lucide-react';
import { apiFetch as fetch } from '@/lib/clientApi';
import { showAlert, showSuccess, showError, showConfirm, Toast } from '@/lib/sweetalert';

export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState('company');
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedJd, setCopiedJd] = useState(false);
  const [copiedWaWidget, setCopiedWaWidget] = useState(false);
  const [copiedWaApi, setCopiedWaApi] = useState(false);
  const [copiedWaWebhook, setCopiedWaWebhook] = useState(false);
  const [copiedVoipWebhook, setCopiedVoipWebhook] = useState(false);

  // WhatsApp Widget Settings
  const [waPhone, setWaPhone] = useState('');
  const [waBrandName, setWaBrandName] = useState('');
  const [waWelcomeMsg, setWaWelcomeMsg] = useState('Hi there! 👋 How can we help you today?');
  const [waPrefill, setWaPrefill] = useState('Hi, I visited your website and would like to know more about your services.');
  const [waPosition, setWaPosition] = useState('bottom-right');

  // Team Members tab state
  const [teamMembers, setTeamMembers] = useState([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [memberForm, setMemberForm] = useState({ name: '', email: '', phone: '', password: '', role: 'staff' });
  const [memberSaving, setMemberSaving] = useState(false);
  const [selectedMember, setSelectedMember] = useState(null);
  const [viewMemberOpen, setViewMemberOpen] = useState(false);
  const [editMemberForm, setEditMemberForm] = useState({ name: '', email: '', phone: '', password: '', role: 'staff' });
  const [editMemberSaving, setEditMemberSaving] = useState(false);

  const refreshTeam = async () => {
    const res = await fetch('/api/users');
    if (res.ok) {
      const d = await res.json();
      setTeamMembers(d.users || []);
    }
  };

  // User States
  const [userProfile, setUserProfile] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    avatar: ''
  });
  const [userLoading, setUserLoading] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [companyLogoUploading, setCompanyLogoUploading] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState(false);

  // Sound settings states
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [soundVolume, setSoundVolume] = useState(0.8);
  const [isPlayingTest, setIsPlayingTest] = useState(false);

  // Company States
  const [company, setCompany] = useState({
    company_name: '',
    website: '',
    email: '',
    phone: '',
    api_key: '',
    subscription_plan: ''
  });
  const [companyLoading, setCompanyLoading] = useState(false);

  // Facebook Ads integration states
  const [fbSettings, setFbSettings] = useState({ facebook_page_id: '', facebook_access_token: '' });
  const [fbLoading, setFbLoading] = useState(false);
  const [fbSaved, setFbSaved] = useState(false);
  const [showFbToken, setShowFbToken] = useState(false);

  // WhatsApp Cloud API Auto-Reply states
  const [waAutoReply, setWaAutoReply] = useState({
    whatsapp_auto_reply_enabled: false,
    whatsapp_phone_number_id: '',
    whatsapp_access_token: '',
    whatsapp_template_name: '',
    whatsapp_template_language: 'en_US',
    whatsapp_welcome_message: 'Hi {{name}}, thank you for contacting {{company}}! Our team has received your enquiry and will connect with you shortly.',
    whatsapp_default_country_code: '91',
    whatsapp_lead_forward_enabled: false,
    whatsapp_lead_forward_numbers: '',
    whatsapp_lead_forward_template_name: ''
  });
  const [waAutoSaving, setWaAutoSaving] = useState(false);
  const [waAutoSaved, setWaAutoSaved] = useState(false);
  const [showWaToken, setShowWaToken] = useState(false);
  const [waTestPhone, setWaTestPhone] = useState('');
  const [waTestMode, setWaTestMode] = useState('template');
  const [waTesting, setWaTesting] = useState(false);

  // Telegram Instant Lead Alerts states
  const [tgForward, setTgForward] = useState({
    telegram_lead_forward_enabled: false,
    telegram_bot_token: '',
    telegram_chat_ids: ''
  });
  const [tgSaving, setTgSaving] = useState(false);
  const [tgSaved, setTgSaved] = useState(false);
  const [showTgToken, setShowTgToken] = useState(false);
  const [tgDetecting, setTgDetecting] = useState(false);
  const [tgTesting, setTgTesting] = useState(false);

  // Custom Cloud VoIP states (only visible when Super Admin enables voip_enabled)
  const [voipSettings, setVoipSettings] = useState({
    voip_enabled: false,
    voip_provider: 'freeswitch',
    voip_server_url: '',
    voip_api_key: '',
    voip_webhook_secret: '',
    voip_did_number: '',
    voip_dialplan_context: 'crm-outbound'
  });
  const [voipSaving, setVoipSaving] = useState(false);
  const [voipSaved, setVoipSaved] = useState(false);

  // Custom configuration states
  const [statuses, setStatuses] = useState([]);
  const [sources, setSources] = useState([]);
  const [newStatus, setNewStatus] = useState({ name: '', color: '#2563eb' });
  const [newSource, setNewSource] = useState('');

  const [currentUser, setCurrentUser] = useState(null);

  // Sound settings handlers
  const handleToggleSound = (enabled) => {
    setSoundEnabled(enabled);
    localStorage.setItem('crm_sound_enabled', enabled ? 'true' : 'false');
  };

  const handleVolumeChange = (val) => {
    const vol = parseFloat(val);
    setSoundVolume(vol);
    localStorage.setItem('crm_sound_volume', vol.toString());
  };

  const handlePlayTestSound = () => {
    if (isPlayingTest) return;
    setIsPlayingTest(true);
    try {
      const audio = new Audio('/sounds/ringtone.wav');
      audio.volume = soundVolume;
      audio.play().catch(err => {
        console.warn('Test playback blocked or failed:', err);
      });
      audio.onended = () => {
        setIsPlayingTest(false);
      };
    } catch (err) {
      console.warn('Test playback exception:', err);
      setIsPlayingTest(false);
    }
  };

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const storedUser = localStorage.getItem('user');
        let currentRole = 'staff';
        if (storedUser) {
          const u = JSON.parse(storedUser);
          currentRole = u.role || 'staff';
          setCurrentUser(u);
          if (typeof window !== 'undefined') {
            const params = new URLSearchParams(window.location.search);
            const tab = params.get('tab');
            if (tab) {
              setActiveTab(tab);
            } else if (u.role === 'staff') {
              setActiveTab('profile');
            }
          }
          setUserProfile({
            name: u.name || '',
            email: u.email || '',
            phone: u.phone || '',
            password: '',
            avatar: u.avatar || ''
          });
        }

        // Fetch fresh profile from server
        try {
          const resProfile = await fetch('/api/settings/profile');
          if (resProfile.ok) {
            const pData = await resProfile.json();
            if (pData?.user) {
              const fresh = pData.user;
              setUserProfile(prev => ({
                ...prev,
                name: fresh.name || '',
                email: fresh.email || '',
                phone: fresh.phone || '',
                avatar: fresh.avatar || ''
              }));
              setCurrentUser(prev => {
                const merged = { ...prev, ...fresh };
                localStorage.setItem('user', JSON.stringify(merged));
                return merged;
              });
            }
          }
        } catch (pErr) {
          console.warn('Could not fetch fresh profile:', pErr);
        }

        // Initialize sound preferences from localStorage
        const enabled = localStorage.getItem('crm_sound_enabled') !== 'false';
        const vol = localStorage.getItem('crm_sound_volume');
        setSoundEnabled(enabled);
        if (vol !== null) {
          setSoundVolume(parseFloat(vol));
        }

        // If admin/super_admin, fetch company settings
        if (currentRole !== 'staff') {
          try {
            const resCompany = await fetch('/api/settings/company');
            if (resCompany.ok) {
              const d = await resCompany.json();
              if (d?.company) {
                setCompany({
                  id: d.company.id,
                  company_name: d.company.company_name || '',
                  website: d.company.website || '',
                  email: d.company.email || '',
                  phone: d.company.phone || '',
                  logo: d.company.logo || '',
                  api_key: d.company.api_key || '',
                  subscription_plan: d.company.subscription_plan || ''
                });
                setFbSettings({
                  facebook_page_id: d.company.facebook_page_id || '',
                  facebook_access_token: d.company.facebook_access_token || ''
                });
                setWaAutoReply({
                  whatsapp_auto_reply_enabled: Boolean(d.company.whatsapp_auto_reply_enabled),
                  whatsapp_phone_number_id: d.company.whatsapp_phone_number_id || '',
                  whatsapp_access_token: d.company.whatsapp_access_token || '',
                  whatsapp_template_name: d.company.whatsapp_template_name || '',
                  whatsapp_template_language: d.company.whatsapp_template_language || 'en_US',
                  whatsapp_welcome_message: d.company.whatsapp_welcome_message || 'Hi {{name}}, thank you for contacting {{company}}! Our team has received your enquiry and will connect with you shortly.',
                  whatsapp_default_country_code: d.company.whatsapp_default_country_code || '91',
                  whatsapp_lead_forward_enabled: Boolean(d.company.whatsapp_lead_forward_enabled),
                  whatsapp_lead_forward_numbers: d.company.whatsapp_lead_forward_numbers || '',
                  whatsapp_lead_forward_template_name: d.company.whatsapp_lead_forward_template_name || ''
                });
                setTgForward({
                  telegram_lead_forward_enabled: Boolean(d.company.telegram_lead_forward_enabled),
                  telegram_bot_token: d.company.telegram_bot_token || '',
                  telegram_chat_ids: d.company.telegram_chat_ids || ''
                });
                setVoipSettings({
                  voip_enabled: Boolean(d.company.voip_enabled),
                  voip_provider: d.company.voip_provider || 'freeswitch',
                  voip_server_url: d.company.voip_server_url || '',
                  voip_api_key: d.company.voip_api_key || '',
                  voip_webhook_secret: d.company.voip_webhook_secret || '',
                  voip_did_number: d.company.voip_did_number || '',
                  voip_dialplan_context: d.company.voip_dialplan_context || 'crm-outbound'
                });
                if (d.company.phone) {
                  setWaPhone(prev => prev || d.company.phone);
                }
                if (d.company.company_name) {
                  setWaBrandName(prev => prev || d.company.company_name);
                }
              }
            }
          } catch (cErr) {
            console.warn('Could not fetch company settings:', cErr);
          }
        }

        // Fetch lead statuses and sources (and team members if not staff)
        const fetchPromises = [
          fetch('/api/leads/statuses'),
          fetch('/api/leads/sources')
        ];
        if (currentRole !== 'staff') {
          fetchPromises.push(fetch('/api/users'));
        }

        const [resStatuses, resSources, resTeam] = await Promise.all(fetchPromises);

        if (resStatuses?.ok) {
          const d = await resStatuses.json();
          setStatuses(d.statuses || []);
        }
        if (resSources?.ok) {
          const d = await resSources.json();
          setSources(d.sources || []);
        }
        if (resTeam?.ok) {
          const d = await resTeam.json();
          setTeamMembers(d.users || []);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    fetchSettings();
  }, []);

  // Copy API Key
  const handleCopyKey = () => {
    navigator.clipboard.writeText(company.api_key);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Regenerate API Key
  const handleRegenerateKey = async () => {
    const confirmed = await showConfirm({
      title: 'Regenerate API Key?',
      text: 'Regenerating will break existing WordPress integrations using the current key.',
      confirmButtonText: 'Yes, regenerate key',
      isDanger: true
    });
    if (!confirmed) return;

    try {
      const res = await fetch('/api/settings/company', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company_id: company.id || currentUser?.companyId || currentUser?.company_id
        })
      });
      if (res.ok) {
        const d = await res.json();
        setCompany(prev => ({ ...prev, api_key: d.api_key }));
        showSuccess('Key Regenerated', 'Your WordPress API key has been regenerated.');
      } else {
        const err = await res.json();
        showError('Regeneration Failed', err.error || 'Failed to regenerate key.');
      }
    } catch (err) {
      console.error(err);
      showError('Error', 'An unexpected error occurred while regenerating API key.');
    }
  };

  // Save Facebook Ads settings
  const handleFbSubmit = async (e) => {
    e.preventDefault();
    setFbLoading(true);
    setFbSaved(false);
    try {
      const res = await fetch('/api/settings/company', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...company,
          ...fbSettings,
          company_id: company.id || currentUser?.companyId || currentUser?.company_id
        })
      });
      if (res.ok) {
        setFbSaved(true);
        setTimeout(() => setFbSaved(false), 3000);
        Toast.fire({ icon: 'success', title: 'Facebook settings saved successfully' });
      } else {
        const err = await res.json();
        showError('Save Failed', err.error || 'Failed to save Facebook settings.');
      }
    } catch (err) {
      console.error(err);
      showError('Error', 'An unexpected error occurred while saving Facebook settings.');
    } finally {
      setFbLoading(false);
    }
  };

  // Save Meta WhatsApp Cloud API Auto-Reply settings
  const handleWaAutoReplySubmit = async (e) => {
    e.preventDefault();
    setWaAutoSaving(true);
    setWaAutoSaved(false);
    try {
      const res = await fetch('/api/settings/company', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...company,
          ...waAutoReply,
          company_id: company.id || currentUser?.companyId || currentUser?.company_id
        })
      });
      if (res.ok) {
        setWaAutoSaved(true);
        setTimeout(() => setWaAutoSaved(false), 3000);
        Toast.fire({ icon: 'success', title: 'WhatsApp auto-reply settings saved' });
      } else {
        const err = await res.json();
        showError('Save Failed', err.error || 'Failed to save WhatsApp auto-reply settings.');
      }
    } catch (err) {
      console.error(err);
      showError('Error', 'An unexpected error occurred while saving WhatsApp settings.');
    } finally {
      setWaAutoSaving(false);
    }
  };

  // Send a test WhatsApp Cloud API message
  const handleWaTestSend = async () => {
    if (waTestMode !== 'forward' && !waTestPhone.trim()) {
      showError('Phone Required', 'Enter a WhatsApp number (with country code or 10 digits) to test.');
      return;
    }
    if (waTestMode === 'forward' && !waTestPhone.trim() && !waAutoReply.whatsapp_lead_forward_numbers.trim()) {
      showError('Phone Required', 'Enter Team Forwarding WhatsApp number(s) or a test phone number first.');
      return;
    }
    setWaTesting(true);
    try {
      const res = await fetch('/api/settings/whatsapp-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company_id: company.id || currentUser?.companyId || currentUser?.company_id,
          test_phone: waTestPhone.trim(),
          mode: waTestMode,
          ...waAutoReply
        })
      });
      const data = await res.json();
      if (res.ok) {
        showSuccess('Test Message Sent', data.message || 'WhatsApp message dispatched via Meta Cloud API.');
      } else {
        showError('Send Failed', data.error || 'Meta WhatsApp Cloud API rejected the test message.');
      }
    } catch (err) {
      showError('Error', err.message || 'Failed to send test WhatsApp message.');
    } finally {
      setWaTesting(false);
    }
  };

  // Save Telegram Instant Lead Alert settings
  const handleTgForwardSubmit = async (e) => {
    e.preventDefault();
    setTgSaving(true);
    setTgSaved(false);
    try {
      const res = await fetch('/api/settings/company', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...company,
          ...tgForward,
          company_id: company.id || currentUser?.companyId || currentUser?.company_id
        })
      });
      if (res.ok) {
        setTgSaved(true);
        setTimeout(() => setTgSaved(false), 3000);
        Toast.fire({ icon: 'success', title: 'Telegram lead alerts saved' });
      } else {
        const err = await res.json();
        showError('Save Failed', err.error || 'Failed to save Telegram alert settings.');
      }
    } catch (err) {
      showError('Error', err.message || 'Failed to save Telegram alert settings.');
    } finally {
      setTgSaving(false);
    }
  };

  const handleTgDetectChats = async () => {
    if (!tgForward.telegram_bot_token.trim()) {
      showError('Bot Token Required', 'Paste your Telegram Bot Token from @BotFather first.');
      return;
    }
    setTgDetecting(true);
    try {
      const cid = company.id || currentUser?.companyId || currentUser?.company_id || '';
      const res = await fetch(`/api/settings/telegram-test?companyId=${encodeURIComponent(cid)}&botToken=${encodeURIComponent(tgForward.telegram_bot_token.trim())}`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.chats) && data.chats.length > 0) {
        const existingIds = tgForward.telegram_chat_ids
          .split(/[\n,;]+/)
          .map(s => s.trim())
          .filter(Boolean);
        const merged = Array.from(new Set([...existingIds, ...data.chats.map(c => c.id)]));
        setTgForward(prev => ({ ...prev, telegram_chat_ids: merged.join(', ') }));
        showSuccess('Chat ID(s) Detected', `Added: ${data.chats.map(c => `${c.label} (${c.id})`).join(', ')}`);
      } else if (res.ok) {
        showAlert('No Messages Found Yet', 'Open your bot in Telegram, tap Start (or send "Hi"), then click Auto-Detect again.');
      } else {
        showError('Detection Failed', data.error || 'Could not reach Telegram Bot API.');
      }
    } catch (err) {
      showError('Error', err.message || 'Failed detecting Telegram chats.');
    } finally {
      setTgDetecting(false);
    }
  };

  const handleTgTestSend = async () => {
    if (!tgForward.telegram_bot_token.trim() || !tgForward.telegram_chat_ids.trim()) {
      showError('Missing Fields', 'Enter both Bot Token and Chat ID(s) before testing.');
      return;
    }
    setTgTesting(true);
    try {
      const res = await fetch('/api/settings/telegram-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company_id: company.id || currentUser?.companyId || currentUser?.company_id,
          ...tgForward
        })
      });
      const data = await res.json();
      if (res.ok) {
        showSuccess('Telegram Alert Sent', data.message || 'Check your Telegram for the test lead + 1-tap WhatsApp button!');
      } else {
        showError('Send Failed', data.error || 'Telegram API rejected the test message.');
      }
    } catch (err) {
      showError('Error', err.message || 'Failed to send test Telegram alert.');
    } finally {
      setTgTesting(false);
    }
  };

  // Save Company settings
  const handleCompanySubmit = async (e) => {
    e.preventDefault();
    setCompanyLoading(true);
    try {
      const res = await fetch('/api/settings/company', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...company,
          company_id: company.id || currentUser?.companyId || currentUser?.company_id
        })
      });
      if (res.ok) {
        const d = await res.json();
        if (d?.company) {
          const updatedUser = {
            ...currentUser,
            companyName: d.company.company_name,
            companyLogo: d.company.logo
          };
          localStorage.setItem('user', JSON.stringify(updatedUser));
          setCurrentUser(updatedUser);
          window.dispatchEvent(new CustomEvent('user-profile-updated', { detail: updatedUser }));
        }
        showSuccess('Company Settings Saved', 'Your company branding and details have been updated.');
      } else {
        const err = await res.json();
        showError('Update Failed', err.error || 'Failed to update company settings.');
      }
    } catch (err) {
      console.error(err);
      showError('Error', 'An unexpected error occurred while saving company settings.');
    } finally {
      setCompanyLoading(false);
    }
  };

  // Avatar & Logo Upload Handlers
  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      showError('File Too Large', 'Please upload an image smaller than 5MB.');
      return;
    }

    setAvatarUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData
      });

      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Upload failed');

      const uploadedUrl = d.url;
      setUserProfile(prev => ({ ...prev, avatar: uploadedUrl }));

      // Automatically persist avatar to database immediately
      const saveRes = await fetch('/api/settings/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...userProfile,
          avatar: uploadedUrl
        })
      });

      if (saveRes.ok) {
        const savedData = await saveRes.json();
        const updatedUser = { ...currentUser, ...savedData.user, avatar: uploadedUrl };
        localStorage.setItem('user', JSON.stringify(updatedUser));
        setCurrentUser(updatedUser);
        window.dispatchEvent(new CustomEvent('user-profile-updated', { detail: updatedUser }));
        Toast.fire({ icon: 'success', title: 'Profile image updated and saved!' });
      } else {
        Toast.fire({ icon: 'info', title: 'Image uploaded. Click "Update Profile" to save.' });
      }
    } catch (err) {
      showError('Upload Failed', err.message);
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setUserProfile(p => ({ ...p, avatar: '' }));
    try {
      const saveRes = await fetch('/api/settings/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...userProfile,
          avatar: ''
        })
      });
      if (saveRes.ok) {
        const savedData = await saveRes.json();
        const updatedUser = { ...currentUser, ...savedData.user, avatar: null };
        localStorage.setItem('user', JSON.stringify(updatedUser));
        setCurrentUser(updatedUser);
        window.dispatchEvent(new CustomEvent('user-profile-updated', { detail: updatedUser }));
        Toast.fire({ icon: 'success', title: 'Profile image removed' });
      }
    } catch (err) {
      console.warn('Could not auto-save avatar removal:', err);
    }
  };

  const handleCompanyLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      showError('File Too Large', 'Please upload an image smaller than 5MB.');
      return;
    }

    setCompanyLogoUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData
      });

      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Upload failed');

      const uploadedUrl = d.url;
      setCompany(prev => ({ ...prev, logo: uploadedUrl }));

      // Automatically persist logo to company settings immediately
      const targetCid = company.id || currentUser?.companyId || currentUser?.company_id;
      const saveRes = await fetch('/api/settings/company', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...company,
          logo: uploadedUrl,
          company_id: targetCid
        })
      });

      if (saveRes.ok) {
        const savedData = await saveRes.json();
        const updatedUser = {
          ...currentUser,
          companyName: savedData.company?.company_name || currentUser?.companyName,
          companyLogo: uploadedUrl
        };
        localStorage.setItem('user', JSON.stringify(updatedUser));
        setCurrentUser(updatedUser);
        window.dispatchEvent(new CustomEvent('user-profile-updated', { detail: updatedUser }));
        Toast.fire({ icon: 'success', title: 'Company logo updated and saved!' });
      } else {
        Toast.fire({ icon: 'info', title: 'Logo uploaded. Click "Save Settings" to save.' });
      }
    } catch (err) {
      showError('Upload Failed', err.message);
    } finally {
      setCompanyLogoUploading(false);
    }
  };

  const handleRemoveCompanyLogo = async () => {
    setCompany(prev => ({ ...prev, logo: '' }));
    try {
      const targetCid = company.id || currentUser?.companyId || currentUser?.company_id;
      const saveRes = await fetch('/api/settings/company', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company_id: targetCid,
          logo: null
        })
      });
      if (saveRes.ok) {
        const updatedUser = {
          ...currentUser,
          companyLogo: null
        };
        localStorage.setItem('user', JSON.stringify(updatedUser));
        setCurrentUser(updatedUser);
        window.dispatchEvent(new CustomEvent('user-profile-updated', { detail: updatedUser }));
        Toast.fire({ icon: 'success', title: 'Company logo removed' });
      }
    } catch (err) {
      console.warn('Could not auto-save company logo removal:', err);
    }
  };

  // Save User settings
  const handleUserSubmit = async (e) => {
    e.preventDefault();
    setUserLoading(true);
    setProfileSuccess(false);
    try {
      const res = await fetch('/api/settings/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(userProfile)
      });
      if (res.ok) {
        const d = await res.json();
        // Update local state and trigger global sync across header and sidebar
        const updatedUser = { ...currentUser, ...d.user };
        localStorage.setItem('user', JSON.stringify(updatedUser));
        setCurrentUser(updatedUser);
        setUserProfile(prev => ({
          ...prev,
          name: d.user?.name || prev.name,
          email: d.user?.email || prev.email,
          phone: d.user?.phone || prev.phone,
          avatar: d.user?.avatar || prev.avatar,
          password: ''
        }));
        window.dispatchEvent(new CustomEvent('user-profile-updated', { detail: updatedUser }));
        setProfileSuccess(true);
        setTimeout(() => setProfileSuccess(false), 4000);
        showSuccess('Profile Saved', 'Your profile details and image have been updated successfully.');
      } else {
        const err = await res.json();
        showError('Update Failed', err.error || 'Failed to update profile.');
      }
    } catch (err) {
      console.error(err);
      showError('Error', 'An unexpected error occurred while saving profile.');
    } finally {
      setUserLoading(false);
    }
  };

  // Add custom Status
  const handleAddStatus = async (e) => {
    e.preventDefault();
    if (!newStatus.name) return;
    try {
      const res = await fetch('/api/leads/statuses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newStatus)
      });
      if (res.ok) {
        const d = await res.json();
        setStatuses(prev => [...prev, d.status]);
        setNewStatus({ name: '', color: '#2563eb' });
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Add custom Source
  const handleAddSource = async (e) => {
    e.preventDefault();
    if (!newSource) return;
    try {
      const res = await fetch('/api/leads/sources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source_name: newSource })
      });
      if (res.ok) {
        const d = await res.json();
        setSources(prev => [...prev, d.source]);
        setNewSource('');
      }
    } catch (err) {
      console.error(err);
    }
  };

  if (loading) {
    return (
      <div className="flex h-[calc(100vh-12rem)] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">CRM Configurations</h1>
        <p className="text-sm text-slate-500 mt-1">Manage profile, subscription keys, and pipelines.</p>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="flex w-full md:w-auto border border-slate-200 bg-slate-100 text-slate-500 rounded-lg h-10 p-0.5 mb-6 gap-0.5">
          {currentUser?.role !== 'staff' && (
            <TabsTrigger value="company" className="rounded-md data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm px-4">
              <Building2 className="h-4 w-4 mr-1.5" /> Company Profile
            </TabsTrigger>
          )}
          {currentUser?.role !== 'staff' && (
            <TabsTrigger value="team" className="rounded-md data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm px-4">
              <Users className="h-4 w-4 mr-1.5" /> Team Members
            </TabsTrigger>
          )}
          {currentUser?.role !== 'staff' && (
            <TabsTrigger value="integration" className="rounded-md data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm px-4">
              <Key className="h-4 w-4 mr-1.5" /> WP Integration
            </TabsTrigger>
          )}
          {currentUser?.role !== 'staff' && (
            <TabsTrigger value="facebook" className="rounded-md data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm px-4">
              <Link2 className="h-4 w-4 mr-1.5" /> Facebook Ads
            </TabsTrigger>
          )}
          {currentUser?.role !== 'staff' && (
            <TabsTrigger value="justdial" className="rounded-md data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm px-4">
              <PhoneCall className="h-4 w-4 mr-1.5 text-orange-500" /> Justdial
            </TabsTrigger>
          )}
          {currentUser?.role !== 'staff' && (
            <TabsTrigger value="whatsapp" className="rounded-md data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm px-4">
              <MessageCircle className="h-4 w-4 mr-1.5 text-emerald-600" /> WhatsApp Widget
            </TabsTrigger>
          )}
          {currentUser?.role !== 'staff' && voipSettings.voip_enabled && (
            <TabsTrigger value="voip" className="rounded-md data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm px-4">
              <PhoneCall className="h-4 w-4 mr-1.5 text-indigo-600" /> Cloud VoIP
            </TabsTrigger>
          )}
          <TabsTrigger value="profile" className="rounded-md data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm px-4">
            <User className="h-4 w-4 mr-1.5" /> My Profile
          </TabsTrigger>
        </TabsList>

        {/* 1. Company Tab */}
        {currentUser?.role !== 'staff' && (
          <TabsContent value="company" className="space-y-6">
            <div className="grid gap-6 md:grid-cols-2">
              <Card className="border-slate-200 bg-white text-slate-700">
                <CardHeader>
                  <CardTitle className="text-base text-slate-900">Branding & details</CardTitle>
                  <CardDescription className="text-xs text-slate-500">Edit company metadata and workspace info</CardDescription>
                </CardHeader>
                <form onSubmit={handleCompanySubmit}>
                  <CardContent className="space-y-4">
                    {/* Company Logo Upload */}
                    <div className="space-y-2 pb-2 border-b border-slate-100">
                      <label className="text-xs font-semibold text-slate-500">Company Logo</label>
                      <div className="flex items-center gap-3">
                        <div className="h-12 w-12 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center shrink-0 p-0.5">
                          {company.logo ? (
                            <img src={company.logo} alt="Company Logo" className="h-full w-full object-contain" />
                          ) : (
                            <Building2 className="h-6 w-6 text-slate-400" />
                          )}
                        </div>
                        <div className="flex flex-col gap-1.5 flex-1 min-w-0">
                          <input
                            type="file"
                            id="company-logo-file-input"
                            accept="image/*"
                            onChange={handleCompanyLogoUpload}
                            className="hidden"
                          />
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={companyLogoUploading}
                              onClick={() => document.getElementById('company-logo-file-input')?.click()}
                              className="text-xs h-8"
                            >
                              <Upload className="h-3.5 w-3.5 mr-1" />
                              {companyLogoUploading ? 'Uploading...' : 'Upload Logo'}
                            </Button>
                            {company.logo && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={handleRemoveCompanyLogo}
                                className="text-xs h-8 text-red-600 hover:text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="h-3.5 w-3.5 mr-1" /> Remove
                              </Button>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-400">PNG, JPG, SVG or WebP. Appears on sidebar brand banner.</span>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-400">Company Name</label>
                      <Input
                        required
                        value={company.company_name}
                        onChange={(e) => setCompany({ ...company, company_name: e.target.value })}
                        className="border-slate-200 bg-slate-50 text-slate-900"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-400">Website Address</label>
                      <Input
                        value={company.website || ''}
                        onChange={(e) => setCompany({ ...company, website: e.target.value })}
                        className="border-slate-200 bg-slate-50 text-slate-900"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-400">Notification Email</label>
                      <Input
                        type="email"
                        value={company.email || ''}
                        onChange={(e) => setCompany({ ...company, email: e.target.value })}
                        className="border-slate-200 bg-slate-50 text-slate-900"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-400">Office Phone</label>
                      <Input
                        value={company.phone || ''}
                        onChange={(e) => setCompany({ ...company, phone: e.target.value })}
                        className="border-slate-200 bg-slate-50 text-slate-900"
                      />
                    </div>
                  </CardContent>
                  <CardFooter className="border-t border-slate-100 pt-4">
                    <Button type="submit" disabled={companyLoading} className="bg-indigo-650 hover:bg-indigo-500 text-white">
                      {companyLoading ? 'Saving...' : 'Save Settings'}
                    </Button>
                  </CardFooter>
                </form>
              </Card>

              {/* Configure Lead Statuses and Sources */}
              <div className="space-y-6">
                {/* Pipeline customizer */}
                <Card className="border-slate-200 bg-white text-slate-700">
                  <CardHeader>
                    <CardTitle className="text-base text-slate-900">Customize Pipeline Stages</CardTitle>
                    <CardDescription className="text-xs text-slate-500">Add custom stages to track leads</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex gap-2">
                      <Input 
                        placeholder="Stage Name (e.g. In Review)" 
                        value={newStatus.name}
                        onChange={(e) => setNewStatus({ ...newStatus, name: e.target.value })}
                        className="border-slate-200 bg-slate-50 text-slate-900"
                      />
                      <input 
                        type="color" 
                        value={newStatus.color} 
                        onChange={(e) => setNewStatus({ ...newStatus, color: e.target.value })}
                        className="h-9 w-12 rounded border border-slate-200 bg-white cursor-pointer"
                      />
                      <Button onClick={handleAddStatus} className="bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 shadow-sm">
                        <Plus className="h-4 w-4" />
                      </Button>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-2">
                      {statuses.map(s => (
                        <span 
                          key={s.id} 
                          className="inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold bg-slate-50 text-slate-700 border border-slate-200"
                        >
                          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
                          {s.name}
                        </span>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                {/* Sources customizer */}
                <Card className="border-slate-200 bg-white text-slate-700">
                  <CardHeader>
                    <CardTitle className="text-base text-slate-900">Acquisition Sources</CardTitle>
                    <CardDescription className="text-xs text-slate-500">Track channels where leads enter</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex gap-2">
                      <Input 
                        placeholder="Source Name (e.g. Email Campaign)" 
                        value={newSource}
                        onChange={(e) => setNewSource(e.target.value)}
                        className="border-slate-200 bg-slate-50 text-slate-900"
                      />
                      <Button onClick={handleAddSource} className="bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 shadow-sm">
                        <Plus className="h-4 w-4" />
                      </Button>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-2">
                      {sources.map(s => (
                        <span 
                          key={s.id} 
                          className="inline-flex items-center rounded px-2.5 py-1 text-xs font-semibold bg-slate-50 text-slate-700 border border-slate-200"
                        >
                          {s.source_name}
                        </span>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>
          </TabsContent>
        )}

        {/* 2. Team Members Tab */}
        {currentUser?.role !== 'staff' && (
          <TabsContent value="team" className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">Team Members</h2>
                <p className="text-xs text-slate-500 mt-0.5">Manage staff accounts for your CRM workspace</p>
              </div>
              <Button onClick={() => setAddMemberOpen(true)} className="bg-indigo-600 hover:bg-indigo-500 text-white">
                <Plus className="h-4 w-4 mr-2" /> Add Staff Member
              </Button>
            </div>

            <Card className="border-slate-200 bg-white text-slate-700">
              <Table>
                <TableHeader className="bg-slate-50">
                  <TableRow className="border-slate-200">
                    <TableHead className="text-slate-800 font-bold text-sm">Name</TableHead>
                    <TableHead className="text-slate-800 font-bold text-sm">Email</TableHead>
                    <TableHead className="text-slate-800 font-bold text-sm">Role</TableHead>
                    <TableHead className="text-slate-800 font-bold text-sm">Phone</TableHead>
                    <TableHead className="text-slate-800 font-bold text-sm">Joined</TableHead>
                    <TableHead className="text-slate-800 font-bold text-sm text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {teamMembers.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center text-sm text-slate-400 py-12 italic">
                        No team members yet. Add your first staff member.
                      </TableCell>
                    </TableRow>
                  ) : (
                    teamMembers.map(member => (
                      <TableRow key={member.id} className="border-slate-200 hover:bg-slate-50">
                        <TableCell className="text-sm font-bold text-black">
                          <span className="flex items-center gap-2">
                            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-indigo-100 text-indigo-700 text-xs font-bold">
                              {member.name?.charAt(0).toUpperCase()}
                            </span>
                            {member.name}
                          </span>
                        </TableCell>
                        <TableCell className="text-sm text-black">
                          <span className="flex items-center gap-1.5">
                            <Mail className="h-3.5 w-3.5 text-slate-400" />
                            {member.email}
                          </span>
                        </TableCell>
                        <TableCell>
                          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider ${
                            member.role === 'super_admin' ? 'bg-purple-50 text-purple-700 border border-purple-100' :
                            member.role === 'company_admin' ? 'bg-indigo-50 text-indigo-700 border border-indigo-100' :
                            'bg-slate-100 text-slate-600 border border-slate-200'
                          }`}>
                            <Shield className="h-3 w-3" />
                            {member.role === 'company_admin' ? 'Admin' : member.role === 'super_admin' ? 'Super Admin' : 'Staff'}
                          </span>
                        </TableCell>
                        <TableCell className="text-sm text-black">{member.phone || <span className="text-slate-400 italic">—</span>}</TableCell>
                        <TableCell className="text-sm text-black">
                          {member.created_at || member.createdAt
                            ? new Date(member.created_at || member.createdAt).toLocaleDateString()
                            : '—'}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setSelectedMember(member);
                                setEditMemberForm({ name: member.name, email: member.email, phone: member.phone || '', password: '', role: member.role });
                                setViewMemberOpen(true);
                              }}
                              className="h-7 px-2.5 text-xs border-slate-200 text-slate-700 hover:bg-slate-100"
                            >
                              <User className="h-3 w-3 mr-1" /> View
                            </Button>
                            {currentUser?.id !== member.id && (
                              <Button
                                size="sm"
                                onClick={async () => {
                                  const confirmed = await showConfirm({
                                    title: `Delete ${member.name}?`,
                                    text: 'This user account will be permanently deleted and cannot be restored.',
                                    confirmButtonText: 'Yes, delete member',
                                    isDanger: true
                                  });
                                  if (!confirmed) return;

                                  const res = await fetch(`/api/users/${member.id}`, { method: 'DELETE' });
                                  if (res.ok) {
                                    refreshTeam();
                                    Toast.fire({ icon: 'success', title: `${member.name} deleted successfully` });
                                  } else {
                                    const err = await res.json();
                                    showError('Delete Failed', err.error || 'Failed to delete member.');
                                  }
                                }}
                                className="h-7 px-2.5 text-xs bg-red-50 border border-red-100 text-red-700 hover:bg-red-100"
                              >
                                <Trash2 className="h-3 w-3 mr-1" /> Delete
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </Card>

            {/* View / Edit Member Dialog */}
            <Dialog open={viewMemberOpen} onOpenChange={setViewMemberOpen}>
              <DialogContent className="border-slate-200 bg-white text-slate-800 max-w-md rounded-xl shadow-2xl">
                <DialogHeader>
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-indigo-100 text-indigo-700 text-lg font-bold">
                      {selectedMember?.name?.charAt(0).toUpperCase()}
                    </span>
                    <div>
                      <DialogTitle className="text-lg font-bold text-slate-900">{selectedMember?.name}</DialogTitle>
                      <p className="text-xs text-slate-500 mt-0.5">{selectedMember?.email}</p>
                    </div>
                  </div>
                </DialogHeader>
                <form onSubmit={async (e) => {
                  e.preventDefault();
                  setEditMemberSaving(true);
                  try {
                    const res = await fetch(`/api/users/${selectedMember?.id}`, {
                      method: 'PUT',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(editMemberForm)
                    });
                    if (res.ok) {
                      setViewMemberOpen(false);
                      refreshTeam();
                      Toast.fire({ icon: 'success', title: 'Member updated successfully' });
                    } else {
                      const err = await res.json();
                      showError('Update Failed', err.error || 'Failed to update member.');
                    }
                  } catch (err) {
                    console.error(err);
                  } finally {
                    setEditMemberSaving(false);
                  }
                }} className="space-y-4 pt-2">
                  {/* Info row */}
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <p className="text-slate-400 font-semibold uppercase tracking-wider">Member ID</p>
                      <p className="text-slate-800 font-bold mt-0.5">#{selectedMember?.id}</p>
                    </div>
                    <div>
                      <p className="text-slate-400 font-semibold uppercase tracking-wider">Joined</p>
                      <p className="text-slate-800 font-bold mt-0.5">
                        {selectedMember?.created_at || selectedMember?.createdAt
                          ? new Date(selectedMember.created_at || selectedMember.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
                          : '—'}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-500">Full Name</label>
                      <Input
                        required
                        value={editMemberForm.name}
                        onChange={(e) => setEditMemberForm({ ...editMemberForm, name: e.target.value })}
                        className="border-slate-200 bg-slate-50 text-slate-900"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-500">Phone</label>
                      <Input
                        value={editMemberForm.phone}
                        onChange={(e) => setEditMemberForm({ ...editMemberForm, phone: e.target.value })}
                        className="border-slate-200 bg-slate-50 text-slate-900"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-500">Email Address</label>
                    <Input
                      required
                      type="email"
                      value={editMemberForm.email}
                      onChange={(e) => setEditMemberForm({ ...editMemberForm, email: e.target.value })}
                      className="border-slate-200 bg-slate-50 text-slate-900"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-500">Role</label>
                    <Select value={editMemberForm.role} onValueChange={(val) => setEditMemberForm({ ...editMemberForm, role: val })}>
                      <SelectTrigger className="border-slate-200 bg-slate-50 text-slate-700">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="border-slate-200 bg-white text-slate-800">
                        <SelectItem value="staff">Staff (Limited Access)</SelectItem>
                        <SelectItem value="company_admin">Admin (Full Access)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-500">New Password <span className="text-slate-400 font-normal">(leave blank to keep current)</span></label>
                    <Input
                      type="password"
                      placeholder="Enter new password..."
                      value={editMemberForm.password}
                      onChange={(e) => setEditMemberForm({ ...editMemberForm, password: e.target.value })}
                      className="border-slate-200 bg-slate-50 text-slate-900"
                    />
                  </div>
                  <DialogFooter className="pt-4 border-t border-slate-100">
                    <Button type="button" variant="ghost" onClick={() => setViewMemberOpen(false)} className="text-slate-500">
                      Cancel
                    </Button>
                    <Button type="submit" disabled={editMemberSaving} className="bg-indigo-600 hover:bg-indigo-500 text-white">
                      {editMemberSaving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Saving...</> : 'Save Changes'}
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>

            {/* Add Member Dialog */}
            <Dialog open={addMemberOpen} onOpenChange={setAddMemberOpen}>
              <DialogContent className="border-slate-200 bg-white text-slate-800 max-w-md rounded-xl shadow-2xl">
                <DialogHeader>
                  <DialogTitle className="text-lg font-bold text-slate-900">Add Staff Member</DialogTitle>
                </DialogHeader>
                <form onSubmit={async (e) => {
                  e.preventDefault();
                  setMemberSaving(true);
                  try {
                    const res = await fetch('/api/users', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(memberForm)
                    });
                    if (res.ok) {
                      setAddMemberOpen(false);
                      setMemberForm({ name: '', email: '', phone: '', password: '', role: 'staff' });
                      refreshTeam();
                      Toast.fire({ icon: 'success', title: 'New staff member added successfully' });
                    } else {
                      const err = await res.json();
                      showError('Creation Failed', err.error || 'Failed to create user.');
                    }
                  } catch (err) {
                    console.error(err);
                  } finally {
                    setMemberSaving(false);
                  }
                }} className="space-y-4 pt-2">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-500">Full Name *</label>
                      <Input
                        required
                        placeholder="e.g. Jane Doe"
                        value={memberForm.name}
                        onChange={(e) => setMemberForm({ ...memberForm, name: e.target.value })}
                        className="border-slate-200 bg-slate-50 text-slate-900"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-500">Phone</label>
                      <Input
                        placeholder="+1 555 0199"
                        value={memberForm.phone}
                        onChange={(e) => setMemberForm({ ...memberForm, phone: e.target.value })}
                        className="border-slate-200 bg-slate-50 text-slate-900"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-500">Email Address *</label>
                    <Input
                      required
                      type="email"
                      placeholder="jane@company.com"
                      value={memberForm.email}
                      onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })}
                      className="border-slate-200 bg-slate-50 text-slate-900"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-500">Login Password *</label>
                    <Input
                      required
                      type="password"
                      placeholder="Minimum 6 characters"
                      value={memberForm.password}
                      onChange={(e) => setMemberForm({ ...memberForm, password: e.target.value })}
                      className="border-slate-200 bg-slate-50 text-slate-900"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-500">Role</label>
                    <Select value={memberForm.role} onValueChange={(val) => setMemberForm({ ...memberForm, role: val })}>
                      <SelectTrigger className="border-slate-200 bg-slate-50 text-slate-700">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="border-slate-200 bg-white text-slate-800">
                        <SelectItem value="staff">Staff (Limited Access)</SelectItem>
                        <SelectItem value="company_admin">Admin (Full Access)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <DialogFooter className="pt-4 border-t border-slate-100">
                    <Button type="button" variant="ghost" onClick={() => setAddMemberOpen(false)} className="text-slate-500">
                      Cancel
                    </Button>
                    <Button type="submit" disabled={memberSaving} className="bg-indigo-600 hover:bg-indigo-500 text-white">
                      {memberSaving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Creating...</> : 'Add Member'}
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          </TabsContent>
        )}

        {/* 3. WordPress Sync */}
        {currentUser?.role !== 'staff' && (
          <TabsContent value="integration">
            <Card className="border-slate-200 bg-white text-slate-700 max-w-3xl">
              <CardHeader>
                <CardTitle className="text-base text-slate-900">WordPress Integration API Credentials</CardTitle>
                <CardDescription className="text-xs text-slate-500">Use these details inside your plugins to sync contact forms</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                
                {/* Api key display card */}
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-4">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Bearer Security Token</span>
                  <div className="flex items-center justify-between gap-3 mt-1 bg-white rounded border border-slate-200 p-2.5">
                    <span className="font-mono text-xs text-slate-800 select-all truncate flex-1">
                      {company.api_key}
                    </span>
                    <div className="flex gap-1.5 shrink-0">
                      <Button size="icon" variant="ghost" onClick={handleCopyKey} className="h-8 w-8 text-slate-500 hover:text-slate-800 hover:bg-slate-100">
                        {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                      </Button>
                      <Button size="icon" variant="ghost" onClick={handleRegenerateKey} className="h-8 w-8 text-slate-500 hover:text-red-650 hover:bg-slate-100">
                        <RefreshCw className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">Sync API Target</h4>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-655">
                    <p className="font-bold text-slate-500">Endpoint URL:</p>
                    <p className="font-mono text-indigo-650 mt-1 select-all">
                      {typeof window !== 'undefined' ? `${window.location.origin}/api/leads/create` : 'https://yourcrm.com/api/leads/create'}
                    </p>
                    <p className="font-bold text-slate-500 mt-3">Method Type:</p>
                    <p className="font-mono text-slate-600 mt-0.5">POST</p>
                    <p className="font-bold text-slate-500 mt-3">Auth Header:</p>
                    <p className="font-mono text-slate-600 mt-0.5">Authorization: Bearer <span className="text-indigo-650">{`YOUR_API_KEY`}</span></p>
                  </div>
                </div>

                <div className="space-y-2 text-xs text-slate-600 leading-relaxed bg-indigo-50 border border-indigo-100 rounded-lg p-4">
                  <p className="font-semibold text-slate-900">💡 Pro Tip:</p>
                  <p>You can check the API documentation at the bottom of the portal instructions to copy sample PHP code snippets for **Contact Form 7**, **Elementor Forms**, **WPForms**, and **Gravity Forms** to paste into WordPress theme functions.php files.</p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {/* 4. Facebook Lead Ads Tab */}
        {currentUser?.role !== 'staff' && (
          <TabsContent value="facebook" className="space-y-6">
            <Card className="border-slate-200 bg-white text-slate-700 max-w-2xl">
              <CardHeader>
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 border border-blue-100">
                    <Link2 className="h-5 w-5 text-blue-600" />
                  </div>
                  <div>
                    <CardTitle className="text-base text-slate-900">Facebook Lead Ads Integration</CardTitle>
                    <CardDescription className="text-xs text-slate-500">Connect your Facebook Page to automatically import lead ad submissions</CardDescription>
                  </div>
                </div>
              </CardHeader>
              <form onSubmit={handleFbSubmit}>
                <CardContent className="space-y-6">

                  {/* How it works info box */}
                  <div className="rounded-lg bg-blue-50 border border-blue-100 p-4 text-xs text-blue-700 space-y-2">
                    <p className="font-bold text-blue-800">🔌 How It Works</p>
                    <ol className="list-decimal pl-4 space-y-1 leading-relaxed">
                      <li>Create a Facebook App at <strong>developers.facebook.com</strong></li>
                      <li>Add the <strong>Leads Access</strong> product to your app</li>
                      <li>Set the webhook URL below in your Facebook App webhook settings</li>
                      <li>Use verify token: <code className="bg-blue-100 px-1 rounded">crm_fb_webhook_verify_2026</code></li>
                      <li>Subscribe to <strong>leadgen</strong> events on your page</li>
                      <li>Enter your Page ID and Page Access Token below</li>
                    </ol>
                  </div>

                  {/* Webhook URL */}
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Your CRM Webhook URL</label>
                    <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5">
                      <span className="font-mono text-xs text-indigo-700 select-all flex-1 break-all">
                        {typeof window !== 'undefined' ? `${window.location.origin}/api/leads/facebook` : 'https://yourcrm.com/api/leads/facebook'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const url = `${window.location.origin}/api/leads/facebook`;
                          navigator.clipboard.writeText(url);
                        }}
                        className="text-slate-400 hover:text-slate-700 shrink-0"
                        title="Copy webhook URL"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-400">Paste this URL in your Facebook App → Webhooks → Callback URL</p>
                  </div>

                  <hr className="border-slate-100" />

                  {/* Facebook Page ID */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-500">Facebook Page ID</label>
                    <Input
                      placeholder="e.g. 123456789012345"
                      value={fbSettings.facebook_page_id}
                      onChange={(e) => setFbSettings({ ...fbSettings, facebook_page_id: e.target.value })}
                      className="border-slate-200 bg-slate-50 text-slate-900 font-mono"
                    />
                    <p className="text-[10px] text-slate-400">Find this in your Facebook Page settings → About → Page ID</p>
                  </div>

                  {/* Page Access Token */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-500">Page Access Token</label>
                    <div className="relative">
                      <Input
                        type={showFbToken ? 'text' : 'password'}
                        placeholder="Enter long-lived page access token"
                        value={fbSettings.facebook_access_token}
                        onChange={(e) => setFbSettings({ ...fbSettings, facebook_access_token: e.target.value })}
                        className="border-slate-200 bg-slate-50 text-slate-900 pr-10 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowFbToken(v => !v)}
                        className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700"
                      >
                        {showFbToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-400">Generate via Facebook Graph API Explorer or your app&apos;s Access Token settings. Use a <strong>long-lived token</strong> for production.</p>
                  </div>

                  {/* Current status indicator */}
                  <div className={`rounded-lg border p-3 text-xs flex items-center gap-2 ${
                    fbSettings.facebook_page_id && fbSettings.facebook_access_token
                      ? 'bg-emerald-50 border-emerald-100 text-emerald-700'
                      : 'bg-amber-50 border-amber-100 text-amber-700'
                  }`}>
                    {fbSettings.facebook_page_id && fbSettings.facebook_access_token ? (
                      <><CheckCircle2 className="h-4 w-4 shrink-0" /> <span>Facebook integration is <strong>configured</strong>. Leads will be imported automatically from webhook events.</span></>
                    ) : (
                      <><Link2 className="h-4 w-4 shrink-0" /> <span>Enter your Page ID and Access Token above to activate Facebook Lead Ads import.</span></>
                    )}
                  </div>
                </CardContent>
                <CardFooter className="border-t border-slate-100 pt-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Button type="submit" disabled={fbLoading} className="bg-blue-600 hover:bg-blue-500 text-white">
                      {fbLoading ? 'Saving...' : 'Save Facebook Settings'}
                    </Button>
                    {fbSaved && (
                      <span className="flex items-center gap-1.5 text-sm text-emerald-600 font-medium">
                        <CheckCircle2 className="h-4 w-4" /> Saved!
                      </span>
                    )}
                  </div>
                  <Link href="/social-media?tab=integrations" className="text-xs font-medium text-indigo-600 hover:underline flex items-center gap-1">
                    Manage Facebook, Instagram &amp; YouTube Analytics <ExternalLink className="h-3 w-3" />
                  </Link>
                </CardFooter>
              </form>
            </Card>
          </TabsContent>
        )}

        {/* 5. Justdial Integration Tab */}
        {currentUser?.role !== 'staff' && (
          <TabsContent value="justdial" className="space-y-6">
            <Card className="border-slate-200 bg-white text-slate-700 max-w-3xl">
              <CardHeader>
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-orange-50 border border-orange-100">
                    <PhoneCall className="h-5 w-5 text-orange-600" />
                  </div>
                  <div>
                    <CardTitle className="text-base text-slate-900">Justdial Lead Ingestion Integration</CardTitle>
                    <CardDescription className="text-xs text-slate-500">
                      Receive customer enquiries directly from Justdial in real-time
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-6">
                
                {/* How to activate box */}
                <div className="rounded-lg bg-orange-50/70 border border-orange-100 p-4 text-xs text-orange-900 space-y-2">
                  <p className="font-bold text-orange-950">⚡ How to Setup with Justdial</p>
                  <ol className="list-decimal pl-4 space-y-1.5 leading-relaxed text-orange-800">
                    <li>Contact your <strong>Justdial Account Manager / Relationship Manager</strong> or Justdial Business Support.</li>
                    <li>Ask them to configure <strong>Real-Time Lead Forwarding (Webhook / API Push)</strong> for your listing.</li>
                    <li>Provide them with the <strong>CRM Webhook URL</strong> shown below.</li>
                    <li>Ask them to send leads via <strong>POST (JSON or Form-Data)</strong> or <strong>GET</strong>.</li>
                  </ol>
                </div>

                {/* Webhook Endpoint with API Key embedded */}
                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                    Your Justdial Webhook URL (with API Key)
                  </label>
                  <div className="flex items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <span className="font-mono text-xs text-orange-700 select-all break-all flex-1">
                      {typeof window !== 'undefined'
                        ? `${window.location.origin}/api/leads/justdial?apiKey=${company?.api_key || 'YOUR_API_KEY'}`
                        : `https://yourcrm.com/api/leads/justdial?apiKey=${company?.api_key || 'YOUR_API_KEY'}`}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const url = `${window.location.origin}/api/leads/justdial?apiKey=${company?.api_key || ''}`;
                        navigator.clipboard.writeText(url);
                        setCopiedJd(true);
                        setTimeout(() => setCopiedJd(false), 2000);
                      }}
                      className="shrink-0 h-8 px-3 text-xs border-slate-200 text-slate-700 hover:bg-slate-100"
                    >
                      {copiedJd ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600 mr-1" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 mr-1" /> Copy URL
                        </>
                      )}
                    </Button>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Give this exact URL to Justdial. Any enquiry submitted on Justdial will automatically appear as a lead in your CRM with full customer details.
                  </p>
                </div>

                {/* Supported Parameters Reference */}
                <div className="space-y-3">
                  <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                    Supported Justdial Parameters
                  </h4>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs text-slate-700 space-y-2">
                    <p className="text-slate-500">The webhook auto-detects standard Justdial fields including:</p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono text-[11px] pt-1">
                      <div className="bg-white p-1.5 rounded border border-slate-200"><code>name / caller_name</code></div>
                      <div className="bg-white p-1.5 rounded border border-slate-200"><code>mobile / phone</code></div>
                      <div className="bg-white p-1.5 rounded border border-slate-200"><code>email / email_id</code></div>
                      <div className="bg-white p-1.5 rounded border border-slate-200"><code>category / service</code></div>
                      <div className="bg-white p-1.5 rounded border border-slate-200"><code>city / area / pincode</code></div>
                      <div className="bg-white p-1.5 rounded border border-slate-200"><code>leadid / leadtype</code></div>
                    </div>
                  </div>
                </div>

                {/* Sample Test Payload */}
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                    Sample JSON Webhook Payload for Testing
                  </h4>
                  <pre className="bg-slate-900 text-slate-100 rounded-lg p-4 font-mono text-xs overflow-x-auto">
{`{
  "leadid": "JD998877",
  "name": "Rajesh Kumar",
  "mobile": "9876543210",
  "email": "rajesh@example.com",
  "category": "Digital Marketing Services",
  "city": "Mumbai",
  "area": "Andheri West",
  "pincode": "400053",
  "leadtype": "Hot"
}`}
                  </pre>
                </div>

              </CardContent>
            </Card>
          </TabsContent>
        )}

        {/* WhatsApp Widget & Cloud Auto-Reply Integration Tab */}
        {currentUser?.role !== 'staff' && (
          <TabsContent value="whatsapp" className="space-y-6">
            {/* Zero-Approval Instant Lead Alerts via Telegram + 1-Tap Chat on WhatsApp Button */}
            <Card className="border-sky-200 bg-white text-slate-700 max-w-4xl shadow-xs">
              <CardHeader className="border-b border-slate-100 pb-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 border border-sky-200 text-sky-600 shadow-xs">
                      <MessageCircle className="h-6 w-6" />
                    </div>
                    <div>
                      <CardTitle className="text-lg text-slate-900 font-bold flex items-center gap-2">
                        Instant Lead Alerts + 1-Tap WhatsApp Button (Telegram)
                        <span className="text-[11px] font-semibold bg-sky-100 text-sky-800 px-2 py-0.5 rounded-full">
                          100% Free • Zero Meta Approval
                        </span>
                      </CardTitle>
                      <CardDescription className="text-xs text-slate-500 mt-0.5">
                        Receive every new CRM lead instantly on your phone with a 1-tap &ldquo;Chat on WhatsApp&rdquo; button — no templates or Meta sandbox limits.
                      </CardDescription>
                    </div>
                  </div>
                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    tgForward.telegram_lead_forward_enabled
                      ? 'bg-sky-50 text-sky-700 border border-sky-200'
                      : 'bg-slate-100 text-slate-600 border border-slate-200'
                  }`}>
                    {tgForward.telegram_lead_forward_enabled ? 'Alerts Active' : 'Disabled'}
                  </span>
                </div>
              </CardHeader>
              <form onSubmit={handleTgForwardSubmit}>
                <CardContent className="space-y-4 pt-5">
                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">Enable Instant Lead Alerts with 1-Tap WhatsApp Link</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Sends Name, Phone, Source &amp; Message immediately to your Telegram + a button that opens WhatsApp directly to message the lead.
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0 ml-4">
                      <input
                        type="checkbox"
                        checked={tgForward.telegram_lead_forward_enabled}
                        onChange={(e) => setTgForward(prev => ({ ...prev, telegram_lead_forward_enabled: e.target.checked }))}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-sky-600"></div>
                    </label>
                  </div>

                  <div className="rounded-lg bg-sky-50/70 border border-sky-200 p-3.5 text-[11px] text-sky-950 space-y-1">
                    <p className="font-bold text-xs">60-Second Setup (Works 24/7 Forever):</p>
                    <ol className="list-decimal pl-4 space-y-0.5 text-sky-900">
                      <li>Open Telegram, search <strong>@BotFather</strong>, send <code>/newbot</code>, and paste the Bot Token below.</li>
                      <li>Open your new bot in Telegram and tap <strong>Start</strong> (or add the bot to your sales Telegram group and send &ldquo;Hi&rdquo;).</li>
                      <li>Click <strong>Auto-Detect Chat ID</strong> below, then click <strong>Save</strong> and <strong>Send Test Alert</strong>.</li>
                    </ol>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="font-semibold text-slate-700">Telegram Bot Token *</label>
                        <button
                          type="button"
                          onClick={() => setShowTgToken(!showTgToken)}
                          className="text-[11px] text-indigo-600 hover:text-indigo-700 flex items-center gap-1 cursor-pointer"
                        >
                          {showTgToken ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                          {showTgToken ? 'Hide' : 'Show'}
                        </button>
                      </div>
                      <Input
                        type={showTgToken ? 'text' : 'password'}
                        value={tgForward.telegram_bot_token}
                        onChange={(e) => setTgForward(prev => ({ ...prev, telegram_bot_token: e.target.value }))}
                        placeholder="123456789:AAH..."
                        className="bg-white font-mono text-xs h-9"
                        required={tgForward.telegram_lead_forward_enabled}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="font-semibold text-slate-700">Telegram Chat ID(s) *</label>
                        <button
                          type="button"
                          disabled={tgDetecting}
                          onClick={handleTgDetectChats}
                          className="text-[11px] font-semibold text-sky-600 hover:text-sky-700 flex items-center gap-1 cursor-pointer"
                        >
                          {tgDetecting ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                          Auto-Detect Chat ID
                        </button>
                      </div>
                      <Input
                        value={tgForward.telegram_chat_ids}
                        onChange={(e) => setTgForward(prev => ({ ...prev, telegram_chat_ids: e.target.value }))}
                        placeholder="e.g. 987654321, -1001234567890"
                        className="bg-white font-mono text-xs h-9"
                        required={tgForward.telegram_lead_forward_enabled}
                      />
                      <p className="text-[11px] text-slate-400">Personal Chat ID or Group ID (supports multiple comma-separated IDs).</p>
                    </div>
                  </div>
                </CardContent>
                <CardFooter className="border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/40 py-3">
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={tgTesting}
                      onClick={handleTgTestSend}
                      className="h-8 text-xs border-sky-300 text-sky-700 hover:bg-sky-50"
                    >
                      {tgTesting ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <MessageCircle className="h-3.5 w-3.5 mr-1.5" />}
                      Send Test Lead Alert
                    </Button>
                    {tgSaved && (
                      <span className="flex items-center gap-1 text-xs text-emerald-600 font-medium">
                        <CheckCircle2 className="h-4 w-4" /> Saved!
                      </span>
                    )}
                  </div>
                  <Button type="submit" disabled={tgSaving} className="bg-sky-600 hover:bg-sky-700 text-white text-xs">
                    {tgSaving && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                    Save Telegram Alert Settings
                  </Button>
                </CardFooter>
              </form>
            </Card>

            {/* Instant Auto-Reply via Official Meta WhatsApp Cloud API */}
            <Card className="border-slate-200 bg-white text-slate-700 max-w-4xl shadow-xs">
              <CardHeader className="border-b border-slate-100 pb-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600 shadow-xs">
                      <MessageCircle className="h-6 w-6" />
                    </div>
                    <div>
                      <CardTitle className="text-lg text-slate-900 font-bold flex items-center gap-2">
                        WhatsApp Instant Lead Auto-Reply (Meta Cloud API)
                      </CardTitle>
                      <CardDescription className="text-xs text-slate-500 mt-0.5">
                        Automatically send a WhatsApp greeting to every new lead from Website Forms, Facebook Ads, Justdial, or WhatsApp
                      </CardDescription>
                    </div>
                  </div>
                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    waAutoReply.whatsapp_auto_reply_enabled
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-slate-100 text-slate-600 border border-slate-200'
                  }`}>
                    {waAutoReply.whatsapp_auto_reply_enabled ? 'Auto-Reply Active' : 'Disabled'}
                  </span>
                </div>
              </CardHeader>
              <form onSubmit={handleWaAutoReplySubmit}>
                <CardContent className="space-y-5 pt-5">
                  {/* Enable/Disable Switch */}
                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">Enable Automatic WhatsApp Reply on New Leads</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Dispatches an instant WhatsApp message via Meta Cloud API whenever a new lead with a phone number enters the CRM.
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0 ml-4">
                      <input
                        type="checkbox"
                        checked={waAutoReply.whatsapp_auto_reply_enabled}
                        onChange={(e) => setWaAutoReply(prev => ({ ...prev, whatsapp_auto_reply_enabled: e.target.checked }))}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                    </label>
                  </div>

                  {/* Enable/Disable Switch: Forward New Leads to Your Team WhatsApp */}
                  <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">Forward New Leads to Your WhatsApp Number(s)</p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Instantly forwards Lead Name, Phone, Source &amp; Message to your business/sales WhatsApp numbers whenever any new lead enters the CRM.
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0 ml-4">
                      <input
                        type="checkbox"
                        checked={waAutoReply.whatsapp_lead_forward_enabled}
                        onChange={(e) => setWaAutoReply(prev => ({ ...prev, whatsapp_lead_forward_enabled: e.target.checked }))}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                    </label>
                  </div>

                  {waAutoReply.whatsapp_lead_forward_enabled && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-emerald-200/80 bg-emerald-50/20 p-4 text-xs">
                      <div className="space-y-1.5">
                        <label className="font-semibold text-slate-700">Receive Leads on WhatsApp Number(s) *</label>
                        <Input
                          value={waAutoReply.whatsapp_lead_forward_numbers}
                          onChange={(e) => setWaAutoReply(prev => ({ ...prev, whatsapp_lead_forward_numbers: e.target.value }))}
                          placeholder="e.g. 9888484310, 919876543210"
                          className="bg-white font-mono text-xs h-9"
                          required={waAutoReply.whatsapp_lead_forward_enabled}
                        />
                        <p className="text-[11px] text-slate-500">Comma-separated mobile/WhatsApp numbers of owners or sales reps.</p>
                      </div>
                      <div className="space-y-1.5">
                        <label className="font-semibold text-slate-700">Lead Alert Template Name (Optional, Recommended for 24/7 Delivery)</label>
                        <Input
                          value={waAutoReply.whatsapp_lead_forward_template_name}
                          onChange={(e) => setWaAutoReply(prev => ({ ...prev, whatsapp_lead_forward_template_name: e.target.value }))}
                          placeholder="Leave blank for formatted text (or e.g. new_lead_alert)"
                          className="bg-white font-mono text-xs h-9"
                        />
                        <p className="text-[11px] text-slate-500">
                          If set, passes <code>{'{{1}}'}</code> Name, <code>{'{{2}}'}</code> Phone, <code>{'{{3}}'}</code> Source, <code>{'{{4}}'}</code> Details (works 24/7). If blank, sends formatted text (requires your team number to message your API number once every 24h).
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Meta Compliance Info */}
                  <div className="rounded-lg bg-blue-50/80 border border-blue-200 p-3.5 text-xs text-blue-950 space-y-1.5">
                    <p className="font-bold">How Meta WhatsApp Cloud API Rules Work:</p>
                    <ul className="list-disc pl-4 space-y-1 text-blue-900 text-[11px]">
                      <li><strong>Website Form, Facebook Ads, Justdial, Widget &amp; Manual Leads:</strong> Meta requires an <strong>Approved Template Name</strong> (e.g. <code>welcome_lead</code> or Meta&apos;s starter <code>hello_world</code>) to start a conversation. Parameters <code>{'{{1}}'}</code> (Lead Name) and <code>{'{{2}}'}</code> (Company Name) are automatically filled.</li>
                      <li><strong>Direct Inbound WhatsApp Messages (Cloud API Webhook):</strong> Automatically replies using your <strong>Inbound Welcome Message</strong> text inside Meta&apos;s free 24-hour service window.</li>
                    </ul>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div className="space-y-1.5">
                      <label className="font-semibold text-slate-700">WhatsApp Phone Number ID *</label>
                      <Input
                        value={waAutoReply.whatsapp_phone_number_id}
                        onChange={(e) => setWaAutoReply(prev => ({ ...prev, whatsapp_phone_number_id: e.target.value }))}
                        placeholder="e.g. 109876543210123"
                        className="bg-white font-mono text-xs h-9"
                        required={waAutoReply.whatsapp_auto_reply_enabled || waAutoReply.whatsapp_lead_forward_enabled}
                      />
                      <p className="text-[11px] text-slate-400">Found in Meta App &rarr; WhatsApp &rarr; API Setup.</p>
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-semibold text-slate-700">Default Country Code</label>
                      <Input
                        value={waAutoReply.whatsapp_default_country_code}
                        onChange={(e) => setWaAutoReply(prev => ({ ...prev, whatsapp_default_country_code: e.target.value }))}
                        placeholder="91"
                        className="bg-white font-mono text-xs h-9"
                      />
                      <p className="text-[11px] text-slate-400">Prepended automatically to 10-digit numbers (e.g. 91 for India).</p>
                    </div>

                    <div className="space-y-1.5 sm:col-span-2">
                      <div className="flex items-center justify-between">
                        <label className="font-semibold text-slate-700">WhatsApp Cloud API Access Token (System User / Permanent) *</label>
                        <button
                          type="button"
                          onClick={() => setShowWaToken(!showWaToken)}
                          className="text-[11px] text-indigo-600 hover:text-indigo-700 flex items-center gap-1 cursor-pointer"
                        >
                          {showWaToken ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                          {showWaToken ? 'Hide' : 'Show'}
                        </button>
                      </div>
                      <Input
                        type={showWaToken ? 'text' : 'password'}
                        value={waAutoReply.whatsapp_access_token}
                        onChange={(e) => setWaAutoReply(prev => ({ ...prev, whatsapp_access_token: e.target.value }))}
                        placeholder="EAA..."
                        className="bg-white font-mono text-xs h-9"
                        required={waAutoReply.whatsapp_auto_reply_enabled || waAutoReply.whatsapp_lead_forward_enabled}
                      />
                      <p className="text-[11px] text-slate-400">Needs <code>whatsapp_business_messaging</code> &amp; <code>whatsapp_business_management</code> permissions.</p>
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-semibold text-slate-700">Approved Template Name (For Forms / Ads / Justdial)</label>
                      <Input
                        value={waAutoReply.whatsapp_template_name}
                        onChange={(e) => setWaAutoReply(prev => ({ ...prev, whatsapp_template_name: e.target.value }))}
                        placeholder="e.g. welcome_lead or hello_world"
                        className="bg-white font-mono text-xs h-9"
                      />
                      <p className="text-[11px] text-slate-400">Must be approved in WhatsApp Manager &rarr; Message Templates.</p>
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-semibold text-slate-700">Template Language Code</label>
                      <Input
                        value={waAutoReply.whatsapp_template_language}
                        onChange={(e) => setWaAutoReply(prev => ({ ...prev, whatsapp_template_language: e.target.value }))}
                        placeholder="en_US"
                        className="bg-white font-mono text-xs h-9"
                      />
                      <p className="text-[11px] text-slate-400">Usually <code>en_US</code> or <code>en</code> matching your Meta template.</p>
                    </div>

                    <div className="space-y-1.5 sm:col-span-2">
                      <label className="font-semibold text-slate-700">Inbound WhatsApp Chat Welcome Message (Free-Form Reply)</label>
                      <textarea
                        rows={3}
                        value={waAutoReply.whatsapp_welcome_message}
                        onChange={(e) => setWaAutoReply(prev => ({ ...prev, whatsapp_welcome_message: e.target.value }))}
                        placeholder="Hi {{name}}, thank you for contacting {{company}}! Our team will respond shortly."
                        className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <p className="text-[11px] text-slate-400">
                        Supports placeholders <code>{'{{name}}'}</code> and <code>{'{{company}}'}</code>. Sent automatically when a lead messages your Cloud API WhatsApp number.
                      </p>
                    </div>
                  </div>

                  {/* Quick Test Box */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-2.5">
                    <p className="text-xs font-bold text-slate-800 uppercase tracking-wider">Test WhatsApp Cloud API Delivery</p>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <Input
                        value={waTestPhone}
                        onChange={(e) => setWaTestPhone(e.target.value)}
                        placeholder="Enter test number e.g. 9876543210"
                        className="bg-white text-xs h-9 flex-1 font-mono"
                      />
                      <select
                        value={waTestMode}
                        onChange={(e) => setWaTestMode(e.target.value)}
                        className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
                      >
                        <option value="forward">Test Lead Forward to My WhatsApp</option>
                        <option value="template">Test Customer Approved Template</option>
                        <option value="text">Test Welcome Text (24h Window)</option>
                      </select>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={waTesting}
                        onClick={handleWaTestSend}
                        className="h-9 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50 shrink-0"
                      >
                        {waTesting ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <MessageCircle className="h-3.5 w-3.5 mr-1.5" />}
                        Send Test WhatsApp
                      </Button>
                    </div>
                  </div>
                </CardContent>
                <CardFooter className="border-t border-slate-100 flex items-center justify-between bg-slate-50/40 py-3">
                  {waAutoSaved ? (
                    <span className="flex items-center gap-1.5 text-xs text-emerald-600 font-medium">
                      <CheckCircle2 className="h-4 w-4" /> WhatsApp auto-reply settings saved!
                    </span>
                  ) : (
                    <span />
                  )}
                  <Button type="submit" disabled={waAutoSaving} className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs">
                    {waAutoSaving && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                    Save Auto-Reply Settings
                  </Button>
                </CardFooter>
              </form>
            </Card>

            <Card className="border-slate-200 bg-white text-slate-700 max-w-4xl shadow-xs">
              <CardHeader className="border-b border-slate-100 pb-5">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600 shadow-xs">
                    <MessageCircle className="h-6 w-6" />
                  </div>
                  <div>
                    <CardTitle className="text-lg text-slate-900 font-bold flex items-center gap-2">
                      Website WhatsApp Lead Widget & API
                      <span className="text-[11px] font-semibold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                        Recommended
                      </span>
                    </CardTitle>
                    <CardDescription className="text-xs text-slate-500 mt-0.5">
                      Capture visitor Name & WhatsApp Number into the CRM before redirecting them to WhatsApp chat
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-6 pt-5">
                
                {/* Feature highlight banner */}
                <div className="rounded-xl bg-gradient-to-r from-emerald-50/90 via-teal-50/70 to-emerald-50/90 border border-emerald-200 p-4 text-xs text-emerald-950 space-y-2 shadow-2xs">
                  <p className="font-bold text-emerald-900 text-sm flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    How the Multi-Website WhatsApp Flow Works
                  </p>
                  <p className="text-emerald-800 leading-relaxed">
                    Paste this lightweight script onto your client's website. A modern WhatsApp floating button will appear. When visitors click it, they enter their <strong>Name and WhatsApp Number</strong>. The lead is instantaneously saved to your CRM account and your sales team receives real-time alerts. The visitor is then seamlessly redirected to WhatsApp to chat with you!
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
                    <div className="bg-white/90 p-2.5 rounded-lg border border-emerald-200/80">
                      <p className="font-bold text-emerald-900">Zero Meta API Fees</p>
                      <p className="text-[11px] text-emerald-700 mt-0.5">Works with any regular or WhatsApp Business number.</p>
                    </div>
                    <div className="bg-white/90 p-2.5 rounded-lg border border-emerald-200/80">
                      <p className="font-bold text-emerald-900">100% Lead Capture</p>
                      <p className="text-[11px] text-emerald-700 mt-0.5">Captures the contact even if the visitor closes WhatsApp without hitting send.</p>
                    </div>
                    <div className="bg-white/90 p-2.5 rounded-lg border border-emerald-200/80">
                      <p className="font-bold text-emerald-900">Isolated Multi-Tenant</p>
                      <p className="text-[11px] text-emerald-700 mt-0.5">Linked directly to your company ID via your unique API Key.</p>
                    </div>
                  </div>
                </div>

                {/* Widget Customizer Inputs */}
                <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 space-y-4">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    1. Customize Your Widget Settings
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div className="space-y-1.5">
                      <label className="font-semibold text-slate-700">
                        Your WhatsApp Business Number <span className="text-red-500">*</span>
                      </label>
                      <Input
                        type="text"
                        placeholder="e.g. 919876543210 (with country code)"
                        value={waPhone}
                        onChange={(e) => setWaPhone(e.target.value)}
                        className="bg-white text-xs h-9 font-mono"
                      />
                      <p className="text-[11px] text-slate-400">Include country code without + or spaces (e.g. 91 for India).</p>
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-semibold text-slate-700">Brand / Company Display Name</label>
                      <Input
                        type="text"
                        placeholder="e.g. Acme Customer Support"
                        value={waBrandName}
                        onChange={(e) => setWaBrandName(e.target.value)}
                        className="bg-white text-xs h-9"
                      />
                      <p className="text-[11px] text-slate-400">Shown in the header of the chat popup widget.</p>
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-semibold text-slate-700">Welcome Greeting</label>
                      <Input
                        type="text"
                        placeholder="Hi there! 👋 How can we help you today?"
                        value={waWelcomeMsg}
                        onChange={(e) => setWaWelcomeMsg(e.target.value)}
                        className="bg-white text-xs h-9"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-semibold text-slate-700">Widget Button Position</label>
                      <Select value={waPosition} onValueChange={setWaPosition}>
                        <SelectTrigger className="bg-white text-xs h-9">
                          <SelectValue placeholder="Select position" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="bottom-right">Bottom Right (Standard)</SelectItem>
                          <SelectItem value="bottom-left">Bottom Left</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-1.5 text-xs">
                    <label className="font-semibold text-slate-700">Pre-filled Message in WhatsApp</label>
                    <Input
                      type="text"
                      placeholder="Hi, I visited your website and would like to know more about your services."
                      value={waPrefill}
                      onChange={(e) => setWaPrefill(e.target.value)}
                      className="bg-white text-xs h-9"
                    />
                    <p className="text-[11px] text-slate-400">The message text automatically typed into the customer's WhatsApp chat screen.</p>
                  </div>
                </div>

                {/* Generated Embed Script */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                      2. Copy Your Ready-to-Use Website Embed Script
                    </label>
                    <span className="text-[11px] text-slate-500">Paste before &lt;/body&gt; on any website</span>
                  </div>

                  {(() => {
                    const crmOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://demo.socialflymediatech.com';
                    const embedSnippet = `<script\n  src="${crmOrigin}/widget.js"\n  data-company-key="${company?.api_key || 'YOUR_COMPANY_API_KEY'}"\n  data-whatsapp-number="${(waPhone || company?.phone || '919876543210').replace(/[^0-9]/g, '')}"\n  data-brand-name="${waBrandName || company?.company_name || 'Customer Support'}"\n  data-welcome-message="${waWelcomeMsg}"\n  data-prefill-text="${waPrefill}"\n  data-position="${waPosition}"\n  defer>\n</script>`;

                    return (
                      <div className="space-y-2">
                        <div className="relative bg-slate-900 rounded-xl p-4 text-emerald-400 font-mono text-xs overflow-x-auto border border-slate-800 shadow-inner">
                          <pre className="whitespace-pre-wrap leading-relaxed">{embedSnippet}</pre>
                          <div className="absolute top-3 right-3">
                            <Button
                              size="sm"
                              onClick={() => {
                                navigator.clipboard.writeText(embedSnippet);
                                setCopiedWaWidget(true);
                                setTimeout(() => setCopiedWaWidget(false), 2000);
                              }}
                              className="h-8 px-3 text-xs bg-emerald-600 hover:bg-emerald-500 text-white font-semibold shadow-xs"
                            >
                              {copiedWaWidget ? (
                                <>
                                  <Check className="h-3.5 w-3.5 mr-1" /> Copied Code!
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5 mr-1" /> Copy Script
                                </>
                              )}
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Direct REST API / Webhook Endpoint */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <label className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    3. Direct REST API / Webhook Endpoint (For Custom Forms & Webhooks)
                  </label>
                  <p className="text-xs text-slate-500">
                    If you already have a custom contact form or external webhook, send a <code>POST</code> request directly to:
                  </p>
                  <div className="flex items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <span className="font-mono text-xs text-emerald-800 select-all break-all flex-1">
                      {typeof window !== 'undefined'
                        ? `${window.location.origin}/api/leads/whatsapp?apiKey=${company?.api_key || 'YOUR_API_KEY'}`
                        : `https://demo.socialflymediatech.com/api/leads/whatsapp?apiKey=${company?.api_key || 'YOUR_API_KEY'}`}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const url = `${window.location.origin}/api/leads/whatsapp?apiKey=${company?.api_key || ''}`;
                        navigator.clipboard.writeText(url);
                        setCopiedWaApi(true);
                        setTimeout(() => setCopiedWaApi(false), 2000);
                      }}
                      className="shrink-0 h-8 px-3 text-xs border-slate-200 text-slate-700 hover:bg-slate-100"
                    >
                      {copiedWaApi ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600 mr-1" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 mr-1" /> Copy URL
                        </>
                      )}
                    </Button>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-600">
                    <span className="font-semibold text-slate-800">Accepted JSON Payload Parameters:</span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px] pt-1.5">
                      <div className="bg-white p-1 rounded border border-slate-200"><code>name / full_name</code></div>
                      <div className="bg-white p-1 rounded border border-slate-200"><code>phone / whatsapp</code></div>
                      <div className="bg-white p-1 rounded border border-slate-200"><code>email (optional)</code></div>
                      <div className="bg-white p-1 rounded border border-slate-200"><code>message / enquiry</code></div>
                    </div>
                  </div>
                </div>

                {/* Installation Instructions */}
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                    4. Fast Setup Instructions for Client Websites
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="p-3 rounded-lg border border-slate-200 bg-white space-y-1">
                      <p className="font-bold text-slate-800">WordPress & WooCommerce</p>
                      <p className="text-slate-500 text-[11px] leading-relaxed">
                        Install the free <strong>WPCode</strong> or <strong>Insert Headers and Footers</strong> plugin, then paste the script into the <em>Footer</em> box.
                      </p>
                    </div>
                    <div className="p-3 rounded-lg border border-slate-200 bg-white space-y-1">
                      <p className="font-bold text-slate-800">Shopify</p>
                      <p className="text-slate-500 text-[11px] leading-relaxed">
                        Go to <strong>Online Store &rarr; Themes &rarr; Edit Code</strong>. Open <code>theme.liquid</code> and paste the script right above the <code>&lt;/body&gt;</code> tag.
                      </p>
                    </div>
                    <div className="p-3 rounded-lg border border-slate-200 bg-white space-y-1">
                      <p className="font-bold text-slate-800">HTML / React / Next.js / Wix</p>
                      <p className="text-slate-500 text-[11px] leading-relaxed">
                        Paste the <code>&lt;script&gt;</code> tag before the closing <code>&lt;/body&gt;</code> tag in your main layout or HTML page.
                      </p>
                    </div>
                  </div>
                </div>

              </CardContent>
            </Card>

            {/* Meta Boosted Post & Click-to-WhatsApp (CTWA) Integration Card */}
            <Card className="border-slate-200 bg-white text-slate-700 max-w-4xl shadow-xs">
              <CardHeader className="border-b border-slate-100 pb-5">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 border border-blue-200 text-blue-600 shadow-xs">
                    <svg className="h-5 w-5 fill-blue-600" viewBox="0 0 24 24">
                      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
                    </svg>
                  </div>
                  <div>
                    <CardTitle className="text-lg text-slate-900 font-bold flex items-center gap-2">
                      Meta Boosted Post & Click-to-WhatsApp Ads
                      <span className="text-[11px] font-semibold bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full">
                        Ad Campaigns
                      </span>
                    </CardTitle>
                    <CardDescription className="text-xs text-slate-500 mt-0.5">
                      Automatically capture incoming leads into CRM when users click WhatsApp from your Facebook or Instagram boosted posts
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-6 pt-5">
                
                {/* How it works info */}
                <div className="rounded-xl bg-gradient-to-r from-blue-50/90 via-indigo-50/70 to-blue-50/90 border border-blue-200 p-4 text-xs text-blue-950 space-y-2 shadow-2xs">
                  <p className="font-bold text-blue-900 text-sm flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-blue-600" />
                    How Boosted Post to WhatsApp Redirection Works
                  </p>
                  <p className="text-blue-800 leading-relaxed">
                    When you boost a post with a <strong>"Send WhatsApp Message"</strong> CTA button or redirect ad traffic to WhatsApp, the CRM can ingest the lead immediately with its <strong>Campaign Name, Ad Headline, Ad ID, and Customer Contact Details</strong>.
                  </p>
                </div>

                {/* Scenario 1: Direct Meta Cloud API Webhook */}
                <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/60 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-white text-xs font-bold">1</span>
                      <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                        Official Meta WhatsApp Cloud API Webhook (Direct)
                      </h4>
                    </div>
                    <span className="text-[11px] font-medium bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded">
                      Auto-Extracts Ad ID & Headline
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    If your business WhatsApp number uses Meta WhatsApp Cloud API, configure this Webhook in your Meta App Dashboard under <strong>WhatsApp &rarr; Configuration &rarr; Webhook</strong>:
                  </p>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg p-2.5">
                      <div className="flex-1 min-w-0">
                        <span className="text-[10px] font-semibold text-slate-400 block uppercase">Callback URL:</span>
                        <span className="font-mono text-xs text-blue-800 select-all break-all">
                          {typeof window !== 'undefined'
                            ? `${window.location.origin}/api/leads/whatsapp?apiKey=${company?.api_key || 'YOUR_API_KEY'}`
                            : `https://demo.socialflymediatech.com/api/leads/whatsapp?apiKey=${company?.api_key || 'YOUR_API_KEY'}`}
                        </span>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const url = `${window.location.origin}/api/leads/whatsapp?apiKey=${company?.api_key || ''}`;
                          navigator.clipboard.writeText(url);
                          setCopiedWaWebhook(true);
                          setTimeout(() => setCopiedWaWebhook(false), 2000);
                        }}
                        className="shrink-0 h-8 px-3 text-xs border-slate-200 text-slate-700 hover:bg-slate-100"
                      >
                        {copiedWaWebhook ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-blue-600 mr-1" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5 mr-1" /> Copy Webhook URL
                          </>
                        )}
                      </Button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-600">
                      <div className="bg-white p-2 rounded border border-slate-200">
                        <strong className="text-slate-800">Verify Token:</strong> <code>{company?.api_key || 'YOUR_API_KEY'}</code> (or any string)
                      </div>
                      <div className="bg-white p-2 rounded border border-slate-200">
                        <strong className="text-slate-800">Webhook Fields:</strong> Subscribe to <code>messages</code>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Scenario 2: WhatsApp Tools & No-Code Webhooks (WATI, Interakt, AiSensy, Twilio, Zapier, Make) */}
                <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/60 space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-800 text-white text-xs font-bold">2</span>
                    <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                      Third-Party WhatsApp Platforms (WATI, Interakt, AiSensy, Twilio, Make / Zapier)
                    </h4>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    If you use an official WhatsApp BSP tool (like WATI, Interakt, AiSensy, or Gupshup), set up an automated Webhook or Zapier workflow to trigger whenever a new inbound chat arrives from a Facebook Ad:
                  </p>

                  <div className="bg-white border border-slate-200 rounded-lg p-3 font-mono text-[11px] text-slate-700 space-y-1 overflow-x-auto">
                    <p className="text-slate-500 font-sans font-semibold text-xs mb-1">Send a POST request with JSON:</p>
                    <pre className="text-blue-800">{`POST ${typeof window !== 'undefined' ? window.location.origin : 'https://demo.socialflymediatech.com'}/api/leads/whatsapp?apiKey=${company?.api_key || 'YOUR_API_KEY'}
Content-Type: application/json

{
  "name": "Customer Name",
  "phone": "+919876543210",
  "campaign": "Boosted Post - Summer Sale",
  "ad_headline": "50% Off On All Services",
  "ad_id": "1202029384829",
  "message": "Hi, I saw your boosted post on Instagram"
}`}</pre>
                  </div>
                </div>

                {/* Scenario 3: Boost Post -> Landing Page -> WhatsApp Widget (100% Capture) */}
                <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/60 space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-white text-xs font-bold">3</span>
                    <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                      Boost Post Redirecting to Website / Landing Page (100% Capture Rate)
                    </h4>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    If your boosted post links to a landing page (e.g. <code>https://yourdomain.com?utm_source=facebook&amp;utm_campaign=boost_post</code>), install the <strong>WhatsApp Lead Widget</strong> (from Section 1 above).
                  </p>
                  <div className="bg-white p-3 rounded-lg border border-slate-200 text-xs text-slate-600 space-y-1.5">
                    <p className="font-semibold text-slate-800">Why this is recommended for Boosted Posts:</p>
                    <ul className="list-disc pl-4 space-y-1 text-slate-600 text-[11px]">
                      <li>Captures the visitor's Name &amp; Phone <strong>before</strong> WhatsApp opens, guaranteeing you never lose a lead even if the user closes WhatsApp without hitting send.</li>
                      <li>Automatically extracts UTM parameters (<code>utm_campaign</code>, <code>utm_source</code>) and tags the lead with the exact campaign name in your CRM!</li>
                    </ul>
                  </div>
                </div>

              </CardContent>
            </Card>
          </TabsContent>
        )}

        {/* 5b. Cloud VoIP Tab (visible only when enabled by Super Admin) */}
        {currentUser?.role !== 'staff' && voipSettings.voip_enabled && (
          <TabsContent value="voip" className="space-y-6">
            <Card className="border-slate-200 bg-white text-slate-700 max-w-4xl shadow-xs">
              <CardHeader className="border-b border-slate-100 pb-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-600 shadow-xs">
                      <PhoneCall className="h-5 w-5" />
                    </div>
                    <div>
                      <CardTitle className="text-lg text-slate-900">Self-Hosted Cloud VoIP (Your Telephony Engine)</CardTitle>
                      <CardDescription className="text-xs text-slate-500 mt-0.5">
                        2-legged Click-to-Call, inbound DID routing, and automatic stereo call recordings via FreeSWITCH / Asterisk.
                      </CardDescription>
                    </div>
                  </div>
                  <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                    Active
                  </span>
                </div>
              </CardHeader>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setVoipSaving(true);
                  setVoipSaved(false);
                  try {
                    const res = await fetch('/api/settings/company', {
                      method: 'PUT',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        company_id: company.id,
                        voip_provider: voipSettings.voip_provider,
                        voip_server_url: voipSettings.voip_server_url,
                        voip_api_key: voipSettings.voip_api_key,
                        voip_webhook_secret: voipSettings.voip_webhook_secret,
                        voip_did_number: voipSettings.voip_did_number,
                        voip_dialplan_context: voipSettings.voip_dialplan_context
                      })
                    });
                    if (res.ok) {
                      setVoipSaved(true);
                      Toast.fire({ icon: 'success', title: 'Cloud VoIP settings saved' });
                    } else {
                      const err = await res.json();
                      showError('Save Failed', err.error || 'Could not update Cloud VoIP settings.');
                    }
                  } catch (err) {
                    showError('Error', err.message || 'Network error');
                  } finally {
                    setVoipSaving(false);
                  }
                }}
              >
                <CardContent className="space-y-4 pt-5">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-600">VoIP Engine</label>
                      <select
                        value={voipSettings.voip_provider}
                        onChange={(e) => setVoipSettings(prev => ({ ...prev, voip_provider: e.target.value }))}
                        className="w-full h-9 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs text-slate-800"
                      >
                        <option value="freeswitch">Self-Hosted FreeSWITCH</option>
                        <option value="asterisk">Self-Hosted Asterisk</option>
                        <option value="custom_webhook">Custom SIP HTTP Bridge</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-600">Assigned Virtual DID Number</label>
                      <Input
                        value={voipSettings.voip_did_number}
                        onChange={(e) => setVoipSettings(prev => ({ ...prev, voip_did_number: e.target.value }))}
                        placeholder="e.g. +911615001234"
                        className="bg-slate-50 text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-600">VoIP Bridge Server URL</label>
                      <Input
                        value={voipSettings.voip_server_url}
                        onChange={(e) => setVoipSettings(prev => ({ ...prev, voip_server_url: e.target.value }))}
                        placeholder="e.g. https://voip.yourdomain.com:4050"
                        className="bg-slate-50 text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-600">Dialplan Context</label>
                      <Input
                        value={voipSettings.voip_dialplan_context}
                        onChange={(e) => setVoipSettings(prev => ({ ...prev, voip_dialplan_context: e.target.value }))}
                        placeholder="crm-outbound"
                        className="bg-slate-50 text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-600">Bridge API Key</label>
                      <Input
                        type="password"
                        value={voipSettings.voip_api_key}
                        onChange={(e) => setVoipSettings(prev => ({ ...prev, voip_api_key: e.target.value }))}
                        placeholder="API key sent to VoIP bridge"
                        className="bg-slate-50 text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-600">Webhook Secret (`x-voip-secret`)</label>
                      <Input
                        value={voipSettings.voip_webhook_secret}
                        onChange={(e) => setVoipSettings(prev => ({ ...prev, voip_webhook_secret: e.target.value }))}
                        placeholder="Secret header expected by CRM webhook"
                        className="bg-slate-50 text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-800">CRM Telephony Webhook Endpoint</span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() => {
                          const url = `${typeof window !== 'undefined' ? window.location.origin : ''}/api/calls/voip/webhook`;
                          navigator.clipboard.writeText(url);
                          setCopiedVoipWebhook(true);
                          setTimeout(() => setCopiedVoipWebhook(false), 2000);
                        }}
                      >
                        {copiedVoipWebhook ? <><Check className="h-3 w-3 mr-1 text-emerald-600" /> Copied</> : <><Copy className="h-3 w-3 mr-1" /> Copy URL</>}
                      </Button>
                    </div>
                    <code className="block text-[11px] bg-white border border-slate-200 rounded px-2.5 py-1.5 text-slate-700 font-mono overflow-x-auto">
                      {typeof window !== 'undefined' ? `${window.location.origin}/api/calls/voip/webhook` : '/api/calls/voip/webhook'}
                    </code>
                    <p className="text-[11px] text-slate-500">
                      Configure your FreeSWITCH/Asterisk bridge (`voip-server/bridge.js`) to post status events and stereo audio files to this endpoint with header <code>x-voip-secret</code>.
                    </p>
                  </div>
                </CardContent>
                <CardFooter className="border-t border-slate-100 flex items-center justify-between bg-slate-50/40 py-3">
                  {voipSaved ? (
                    <span className="flex items-center gap-1.5 text-xs text-emerald-600 font-medium">
                      <CheckCircle2 className="h-4 w-4" /> Cloud VoIP settings saved!
                    </span>
                  ) : <span />}
                  <Button type="submit" disabled={voipSaving} className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs">
                    {voipSaving && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                    Save Cloud VoIP Config
                  </Button>
                </CardFooter>
              </form>
            </Card>
          </TabsContent>
        )}

        {/* 6. My Profile Tab */}
        <TabsContent value="profile">
          <div className="grid gap-6 md:grid-cols-2 items-start max-w-5xl">
            {/* My Profile Credentials */}
            <Card className="border-slate-200 bg-white text-slate-700 w-full shadow-xs">
              <CardHeader className="border-b border-slate-100 pb-4">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="text-lg text-slate-900">My Profile</CardTitle>
                    <CardDescription className="text-xs text-slate-500 mt-0.5">
                      Update your avatar image, personal details, and account credentials
                    </CardDescription>
                  </div>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-100 capitalize">
                    <Shield className="h-3 w-3" />
                    {currentUser?.role?.replace('_', ' ') || 'Staff'}
                  </div>
                </div>
              </CardHeader>
              <form onSubmit={handleUserSubmit}>
                <CardContent className="space-y-5 pt-5">
                  {/* Success notification banner */}
                  {profileSuccess && (
                    <div className="flex items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 animate-in fade-in">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      <span className="font-medium">Profile and avatar updated! Changes are reflected in your sidebar and header.</span>
                    </div>
                  )}

                  {/* Profile / Avatar Image Section */}
                  <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-4">
                    <label className="text-xs font-semibold text-slate-700 block mb-2.5">
                      Profile Picture / Logo Image
                    </label>
                    <div className="flex items-center gap-4">
                      {/* Avatar preview */}
                      <div className="relative group shrink-0">
                        <div className="h-16 w-16 rounded-full border-2 border-slate-200 bg-white shadow-xs overflow-hidden flex items-center justify-center">
                          {userProfile.avatar ? (
                            <img
                              src={userProfile.avatar}
                              alt="Avatar"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <span className="text-xl font-bold text-indigo-600 uppercase">
                              {userProfile.name ? userProfile.name[0] : 'U'}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => document.getElementById('avatar-file-input')?.click()}
                          className="absolute inset-0 rounded-full bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white"
                          title="Change Photo"
                        >
                          <Camera className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="flex-1 min-w-0 space-y-2">
                        <input
                          type="file"
                          id="avatar-file-input"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif"
                          onChange={handleAvatarUpload}
                          className="hidden"
                        />
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={avatarUploading}
                            onClick={() => document.getElementById('avatar-file-input')?.click()}
                            className="text-xs h-8 bg-white border-slate-200"
                          >
                            {avatarUploading ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin text-indigo-600" />
                                Uploading...
                              </>
                            ) : (
                              <>
                                <Upload className="h-3.5 w-3.5 mr-1.5" />
                                Upload Image
                              </>
                            )}
                          </Button>

                          {userProfile.avatar && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={handleRemoveAvatar}
                              className="text-xs h-8 text-red-600 hover:text-red-700 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5 mr-1" /> Remove
                            </Button>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 leading-relaxed">
                          JPG, PNG, WebP or SVG up to 5MB. Shows in top-right header and sidebar.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-600">Full Name</label>
                    <Input
                      required
                      value={userProfile.name}
                      onChange={(e) => setUserProfile({ ...userProfile, name: e.target.value })}
                      className="border-slate-200 bg-white text-slate-900 text-sm h-9"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-600">Email Login</label>
                    <Input
                      required
                      type="email"
                      value={userProfile.email}
                      onChange={(e) => setUserProfile({ ...userProfile, email: e.target.value })}
                      className="border-slate-200 bg-white text-slate-900 text-sm h-9"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-600">Contact Phone</label>
                    <Input
                      value={userProfile.phone}
                      onChange={(e) => setUserProfile({ ...userProfile, phone: e.target.value })}
                      placeholder="+1 (555) 000-0000"
                      className="border-slate-200 bg-white text-slate-900 text-sm h-9"
                    />
                  </div>

                  <hr className="border-slate-100 my-2" />

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-600">Change Password (Optional)</label>
                    <Input
                      type="password"
                      placeholder="Leave empty to keep existing password"
                      value={userProfile.password}
                      onChange={(e) => setUserProfile({ ...userProfile, password: e.target.value })}
                      className="border-slate-200 bg-white text-slate-900 text-sm h-9"
                    />
                  </div>
                </CardContent>

                <CardFooter className="border-t border-slate-100 pt-4 flex items-center justify-between">
                  <span className="text-xs text-slate-400">Available to all user roles</span>
                  <Button type="submit" disabled={userLoading} className="bg-indigo-600 hover:bg-indigo-700 text-white text-sm h-9 px-4">
                    {userLoading ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                        Saving...
                      </>
                    ) : (
                      'Update Profile'
                    )}
                  </Button>
                </CardFooter>
              </form>
            </Card>

            {/* Notification & Sound Settings */}
            <Card className="border-slate-200 bg-white text-slate-700 w-full">
              <CardHeader>
                <CardTitle className="text-lg text-slate-900">Notification Sound Settings</CardTitle>
                <CardDescription className="text-sm text-slate-500">Configure lead notification alert tones and volumes</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Sound Toggle */}
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <div>
                    <h4 className="text-base font-semibold text-slate-800">Lead Alert Ringtone</h4>
                    <p className="text-sm text-slate-500 mt-0.5">Play a ringtone sound when a new lead notification is received</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleSound(!soundEnabled)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      soundEnabled ? 'bg-indigo-650' : 'bg-slate-200'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                        soundEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Volume Slider */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-semibold text-slate-500">Ringtone Volume</label>
                    <span className="text-sm font-mono text-slate-600">{Math.round(soundVolume * 100)}%</span>
                  </div>
                  <div className="flex items-center gap-3">
                    {soundVolume === 0 || !soundEnabled ? (
                      <VolumeX className="h-4 w-4 text-slate-400" />
                    ) : (
                      <Volume2 className="h-4 w-4 text-indigo-500" />
                    )}
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      disabled={!soundEnabled}
                      value={soundVolume}
                      onChange={(e) => handleVolumeChange(e.target.value)}
                      className="w-full h-1.5 bg-slate-100 rounded-lg appearance-none cursor-pointer accent-indigo-600 disabled:opacity-50 disabled:cursor-not-allowed"
                    />
                  </div>
                </div>

                {/* Test Sound Button */}
                <div className="pt-2">
                  <Button
                    type="button"
                    onClick={handlePlayTestSound}
                    disabled={!soundEnabled || isPlayingTest}
                    className="w-full flex items-center justify-center gap-2 bg-slate-50 border border-slate-200 hover:bg-slate-100 text-slate-700 py-2 rounded-lg font-medium text-sm transition disabled:opacity-50"
                  >
                    {isPlayingTest ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-500" />
                        Playing Ringtone...
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5 text-indigo-500 fill-indigo-500/20" />
                        Test Play Ringtone
                      </>
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
