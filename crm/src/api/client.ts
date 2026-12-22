import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { store } from '../store';
import { setAuth, logoutUser } from '../store/authSlice';
// Production backend URL (Live Server)
const LIVE_URL = 'https://demo.socialflymediatech.com';

// Local development URLs (commented out for live deployment)
// const USE_LOCAL_EMULATOR = false;
// const LOCAL_URL = Platform.OS === 'android' ? 'http://10.0.2.2:3000' : 'http://localhost:3000';

const BaseUrl = LIVE_URL;

export const getBaseUrl = () => {
  return `${BaseUrl}`;
};

export const getImageUrl = (path?: string | null): string | null => {
  if (!path) return null;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  const base = getBaseUrl();
  return path.startsWith('/') ? `${base}${path}` : `${base}/${path}`;
};

export interface FetchOptions extends RequestInit {
  bodyData?: any;
}

export async function uploadMobileFile(fileUri: string, fileName: string = 'avatar.jpg', fileType: string = 'image/jpeg') {
  const baseUrl = getBaseUrl();
  const token = await AsyncStorage.getItem('token');

  const formData = new FormData();
  formData.append('file', {
    uri: fileUri,
    name: fileName,
    type: fileType,
  } as any);

  const response = await fetch(`${baseUrl}/api/upload`, {
    method: 'POST',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: formData,
  });

  return response;
}

export async function mobileApiFetch(endpoint: string, options: FetchOptions = {}) {
  const baseUrl = getBaseUrl();
  const token = await AsyncStorage.getItem('token');

  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  if (options.bodyData) {
    headers.set('Content-Type', 'application/json');
    options.body = JSON.stringify(options.bodyData);
  }

  let response = await fetch(`${baseUrl}${endpoint}`, {
    ...options,
    headers,
  });

  if (response.status === 401) {
    const refreshToken = await AsyncStorage.getItem('refreshToken');
    if (refreshToken) {
      try {
        const refreshResponse = await fetch(`${baseUrl}/api/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });

        if (refreshResponse.ok) {
          const refreshData = await refreshResponse.json();
          const newToken = refreshData.token;
          if (newToken) {
            await AsyncStorage.setItem('token', newToken);

            const userStr = await AsyncStorage.getItem('user');
            const currentUser = userStr ? JSON.parse(userStr) : null;

            store.dispatch(setAuth({ token: newToken, user: currentUser }));

            headers.set('Authorization', `Bearer ${newToken}`);
            response = await fetch(`${baseUrl}${endpoint}`, {
              ...options,
              headers,
            });
            return response;
          }
        }
      } catch (err) {
        console.error('Error auto-refreshing token inside mobileApiFetch:', err);
      }
    }

    await AsyncStorage.removeItem('token');
    await AsyncStorage.removeItem('refreshToken');
    await AsyncStorage.removeItem('user');
    store.dispatch(logoutUser() as any);
  }

  return response;
}

/**
 * Upload a direct SIM call record and optional audio recording to CRM
 */
export async function uploadCallRecording(params: {
  fileUri?: string;
  fileName?: string;
  fileType?: string;
  leadId?: number;
  phoneNumber?: string;
  duration?: number;
  direction?: string;
  status?: string;
  leadStatus?: string;
  notes?: string;
}) {
  const baseUrl = getBaseUrl();
  const token = await AsyncStorage.getItem('token');

  const formData = new FormData();
  if (params.fileUri) {
    formData.append('file', {
      uri: params.fileUri,
      name: params.fileName || 'call_recording.m4a',
      type: params.fileType || 'audio/m4a',
    } as any);
  }
  if (params.leadId) formData.append('lead_id', String(params.leadId));
  if (params.phoneNumber) formData.append('phone_number', params.phoneNumber);
  if (params.duration !== undefined) formData.append('duration', String(params.duration));
  if (params.direction) formData.append('direction', params.direction);
  if (params.status) formData.append('status', params.status);
  if (params.leadStatus) formData.append('lead_status', params.leadStatus);
  if (params.notes) formData.append('notes', params.notes);

  return fetch(`${baseUrl}/api/calls/upload`, {
    method: 'POST',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: formData,
  });
}

/**
 * Fetch all call logs and recordings for a specific lead
 */
export async function fetchLeadCalls(leadId: number) {
  return mobileApiFetch(`/api/leads/${leadId}/calls`, {
    method: 'GET'
  });
}

/**
 * Check if self-hosted Cloud VoIP (FreeSWITCH) is enabled for the current workspace
 */
export async function fetchVoipStatus() {
  return mobileApiFetch('/api/calls/voip/status', {
    method: 'GET'
  });
}

/**
 * Trigger a 2-legged Cloud VoIP Click-to-Call (rings agent mobile/SIP first, then customer)
 */
export async function triggerVoipCall(params: {
  leadId?: number;
  phoneNumber: string;
  agentPhone: string;
}) {
  return mobileApiFetch('/api/calls/voip/click-to-call', {
    method: 'POST',
    bodyData: {
      lead_id: params.leadId,
      phone_number: params.phoneNumber,
      agent_phone: params.agentPhone
    }
  });
}
