import React, { createContext, useContext, useState, useEffect } from 'react';
import api from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('rms_auth_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('rms_auth_token');
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .get('/auth/me')
      .then((res) => {
        if (res.data?.data) {
          setUser(res.data.data);
          localStorage.setItem('rms_auth_user', JSON.stringify(res.data.data));
        }
      })
      .catch(() => {
        localStorage.removeItem('rms_auth_token');
        localStorage.removeItem('rms_auth_user');
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const claimGuestOrdersIfPresent = async () => {
    try {
      const guestToken = localStorage.getItem('rms_guest_token');
      if (guestToken) {
        await api.post('/orders/claim-guest', { guestToken });
      }
    } catch {
      // ignore non-critical claim errors
    }
  };

  const login = async (email, password) => {
    const res = await api.post('/auth/login', { email, password });
    const { token, user: loggedInUser } = res.data.data;
    localStorage.setItem('rms_auth_token', token);
    localStorage.setItem('rms_auth_user', JSON.stringify(loggedInUser));
    setUser(loggedInUser);
    await claimGuestOrdersIfPresent();
    return loggedInUser;
  };

  const registerCustomer = async ({ fullName, email, phone, password }) => {
    const res = await api.post('/auth/register', { fullName, email, phone, password });
    const { token, user: registeredUser } = res.data.data;
    localStorage.setItem('rms_auth_token', token);
    localStorage.setItem('rms_auth_user', JSON.stringify(registeredUser));
    setUser(registeredUser);
    await claimGuestOrdersIfPresent();
    return registeredUser;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore network error on logout
    }
    localStorage.removeItem('rms_auth_token');
    localStorage.removeItem('rms_auth_user');
    setUser(null);
  };

  const hasRole = (...roles) => {
    if (!user) return false;
    if (user.role === 'SUPER_ADMIN') return true;
    return roles.includes(user.role);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, registerCustomer, logout, hasRole }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
