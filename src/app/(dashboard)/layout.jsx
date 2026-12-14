'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { io } from 'socket.io-client';
import Sidebar from '@/components/Sidebar';
import Header from '@/components/Header';
import { Loader2, AlertCircle, Volume2, X } from 'lucide-react';
import { apiFetch } from '@/lib/clientApi';

export default function DashboardLayout({ children }) {
  const router = useRouter();
  const [user, setUser] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('user');
        return stored ? JSON.parse(stored) : null;
      } catch {
        return null;
      }
    }
    return null;
  });
  const [notifications, setNotifications] = useState([]);
  const [searchVal, setSearchVal] = useState('');
  const [loading, setLoading] = useState(true);
  const [toastAlert, setToastAlert] = useState(null);
  const socketRef = useRef(null);
  const sidebarOpenState = useState(false);
  const [sidebarOpen, setSidebarOpen] = sidebarOpenState;

  // Synthesizes a double-ding chime as a fallback if HTML5 Audio is blocked
  const playSynthesizedBeep = (volume = 0.8) => {
    try {
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') return;
      
      // First high tone
      const osc1 = audioCtx.createOscillator();
      const gain1 = audioCtx.createGain();
      osc1.connect(gain1);
      gain1.connect(audioCtx.destination);
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(880, audioCtx.currentTime); // A5 note
      gain1.gain.setValueAtTime(volume * 0.08, audioCtx.currentTime);
      osc1.start();
      gain1.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.15);
      
      // Second pitch tone
      setTimeout(() => {
        const osc2 = audioCtx.createOscillator();
        const gain2 = audioCtx.createGain();
        osc2.connect(gain2);
        gain2.connect(audioCtx.destination);
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(1046.5, audioCtx.currentTime); // C6 note
        gain2.gain.setValueAtTime(volume * 0.08, audioCtx.currentTime);
        osc2.start();
        gain2.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.28);
        setTimeout(() => osc2.stop(), 300);
      }, 120);

      setTimeout(() => osc1.stop(), 150);
    } catch (err) {
      console.warn('Audio tone synthesis failed:', err);
    }
  };

  // Play custom ringtone WAV file with browser autoplay fallback
  const playAlertSound = (notificationType = '') => {
    try {
      const soundEnabled = localStorage.getItem('crm_sound_enabled') !== 'false';
      const rawVolume = localStorage.getItem('crm_sound_volume');
      const soundVolume = rawVolume !== null ? parseFloat(rawVolume) : 0.8;

      if (!soundEnabled) return;

      const audio = new Audio('/sounds/ringtone.wav');
      audio.volume = soundVolume;
      
      const playPromise = audio.play();
      if (playPromise !== undefined) {
        playPromise.catch((err) => {
          console.warn('Audio play blocked by autoplay policy. Falling back to synth chime.', err);
          playSynthesizedBeep(soundVolume);
        });
      }
    } catch (err) {
      console.warn('Audio playback failed:', err);
    }
  };

  // Unlock audio capability on first user click or keydown
  useEffect(() => {
    const unlockAudio = () => {
      try {
        const audio = new Audio('/sounds/ringtone.wav');
        audio.volume = 0;
        audio.play()
          .then(() => {
            console.log('Audio playback unlocked successfully.');
            window.removeEventListener('click', unlockAudio);
            window.removeEventListener('keydown', unlockAudio);
          })
          .catch(() => {
            // Keep listening until permission allowed
          });
      } catch (err) {
        console.warn('Audio unlock failed:', err);
      }
    };

    window.addEventListener('click', unlockAudio);
    window.addEventListener('keydown', unlockAudio);

    return () => {
      window.removeEventListener('click', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, []);


  useEffect(() => {
    const handleProfileUpdate = (e) => {
      if (e?.detail) {
        setUser(prev => ({ ...prev, ...e.detail }));
      } else {
        const stored = localStorage.getItem('user');
        if (stored) {
          try {
            setUser(JSON.parse(stored));
          } catch (err) {
            console.error('Error parsing stored user:', err);
          }
        }
      }
    };
    window.addEventListener('user-profile-updated', handleProfileUpdate);
    window.addEventListener('storage', handleProfileUpdate);
    return () => {
      window.removeEventListener('user-profile-updated', handleProfileUpdate);
      window.removeEventListener('storage', handleProfileUpdate);
    };
  }, []);

  useEffect(() => {
    // 1. Session verification
    const storedUser = localStorage.getItem('user');
    if (!storedUser) {
      router.push('/login');
      return;
    }

    const userData = JSON.parse(storedUser);

    // Refresh user profile details to ensure fresh avatar/logo
    apiFetch('/api/auth/me')
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (data?.user) {
          setUser(prev => {
            const merged = { ...prev, ...data.user };
            localStorage.setItem('user', JSON.stringify(merged));
            return merged;
          });
        }
      })
      .catch(err => console.warn('Could not refresh user profile:', err));

    // 2. Fetch notifications
    const fetchNotifications = async () => {
      try {
        const res = await apiFetch('/api/notifications');
        if (res.ok) {
          const data = await res.json();
          setNotifications(data.notifications);
        }
      } catch (err) {
        console.error('Error fetching notifications:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchNotifications();

    // 3. Connect Socket.IO
    const socketUrl = window.location.origin;
    const socketConnection = io(socketUrl);
    socketRef.current = socketConnection;

    socketConnection.on('connect', () => {
      console.log('Socket.IO connected from client dashboard.');
      // Join company tenant room
      if (userData.companyId) {
        socketConnection.emit('join_company', userData.companyId);
      }
    });

    socketConnection.on('notification', (notif) => {
      console.log('Socket notification received:', notif);
      if (notif.userId && notif.userId !== userData.id) {
        return;
      }
      
      // Prepend to current list
      setNotifications(prev => [
        {
          id: notif.id,
          title: notif.title,
          message: notif.message,
          type: notif.type,
          lead_id: notif.leadId,
          is_read: false,
          created_at: new Date().toISOString()
        },
        ...prev
      ]);

      // Pop toast and play synthesis tone
      setToastAlert(notif);
      playAlertSound(notif.type);

      // Automatically hide banner after 8 seconds
      setTimeout(() => {
        setToastAlert(prev => prev?.id === notif.id ? null : prev);
      }, 8000);
    });

    socketConnection.on('social_synced', (payload) => {
      window.dispatchEvent(new CustomEvent('social-media-synced', { detail: payload }));
    });

    return () => {
      socketConnection.disconnect();
    };
  }, [router]);

  const handleMarkRead = async (id) => {
    try {
      const response = await apiFetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notificationIds: [id] })
      });
      if (response.ok) {
        setNotifications(prev => 
          prev.map(n => n.id === id ? { ...n, is_read: true } : n)
        );
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      const response = await apiFetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markAll: true })
      });
      if (response.ok) {
        setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleClearAll = async () => {
    try {
      const response = await apiFetch('/api/notifications', {
        method: 'DELETE'
      });
      if (response.ok) {
        setNotifications([]);
      }
    } catch (err) {
      console.error('Error clearing all notifications:', err);
    }
  };

  const handleClearNotification = async (id) => {
    try {
      const response = await apiFetch(`/api/notifications?id=${id}`, {
        method: 'DELETE'
      });
      if (response.ok) {
        setNotifications(prev => prev.filter(n => n.id !== id));
      }
    } catch (err) {
      console.error('Error clearing notification:', err);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      localStorage.removeItem('user');
      router.push('/login');
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  if (loading) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-slate-50 text-slate-800">
        <div className="text-center">
          <Loader2 className="mx-auto h-8 w-8 animate-spin text-indigo-500 mb-4" />
          <p className="text-sm font-medium text-slate-600">Loading Portal...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Sidebar navigation */}
      <Sidebar user={user} onLogout={handleLogout} open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {/* Main body area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen">
        {/* Top header navigation */}
        <Header 
          user={user} 
          notifications={notifications} 
          onMarkRead={handleMarkRead} 
          onMarkAllRead={handleMarkAllRead}
          onClearAll={handleClearAll}
          onClearNotification={handleClearNotification}
          onSearchChange={setSearchVal}
          searchValue={searchVal}
          onMenuToggle={() => setSidebarOpen(prev => !prev)}
          onLogout={handleLogout}
        />

        {/* Content Panel */}
        <main className="flex-1 pt-16 px-4 sm:px-6 lg:px-8 py-8 overflow-y-auto">
          {children}
        </main>
      </div>

      {/* Floating Dynamic WebSocket Alert Banner */}
      {toastAlert && (
        <div className="fixed bottom-6 right-6 z-50 w-[calc(100vw-3rem)] max-w-sm sm:max-w-sm rounded-xl border border-slate-200 bg-white/95 text-slate-800 shadow-xl backdrop-blur-md p-4 animate-in slide-in-from-bottom duration-300">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 rounded-lg bg-indigo-650 p-2 text-white shadow-md">
              <Volume2 className="h-5 w-5 animate-bounce" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-base font-semibold text-slate-900 tracking-wide">{toastAlert.title}</p>
              <p className="text-sm text-slate-600 mt-1 leading-relaxed">{toastAlert.message}</p>
              {toastAlert.leadId && (
                <button 
                  onClick={() => {
                    router.push(`/leads/${toastAlert.leadId}`);
                    setToastAlert(null);
                  }}
                  className="mt-2.5 inline-flex items-center justify-center rounded-md bg-indigo-650 px-3 py-1.5 text-sm font-semibold text-white hover:bg-indigo-500 transition duration-150 cursor-pointer"
                >
                  View Lead
                </button>
              )}
            </div>
            <button 
              onClick={() => setToastAlert(null)}
              className="text-slate-400 hover:text-slate-800 transition rounded p-0.5 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
