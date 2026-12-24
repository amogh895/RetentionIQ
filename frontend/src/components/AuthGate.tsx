'use client';

import React, { useState } from 'react';
import { Layers, Loader2, Lock, Sparkles } from 'lucide-react';
import { api, setStoredToken } from '@/lib/api';
import type { AuthUser } from '@/lib/types';

interface Props {
  onAuthenticated: (user: AuthUser) => void;
  sessionMessage?: string;
}

export default function AuthGate({ onAuthenticated, sessionMessage }: Props) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [orgName, setOrgName] = useState('');
  const [industry, setIndustry] = useState('Telecom');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res =
        mode === 'login'
          ? await api.login({ email, password })
          : await api.register({
              email,
              password,
              full_name: fullName,
              organization_name: orgName,
              industry,
            });
      setStoredToken(res.access_token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoSignIn = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.login({ email: 'admin@retentioniq.ai', password: 'RetentionIQ!2026' });
      setStoredToken(res.access_token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 p-4">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-2xl border border-indigo-500/20 p-7 space-y-5">
        <div className="text-center space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold">
            <Layers className="w-3.5 h-3.5" /> RetentionIQ Enterprise
          </div>
          <h1 className="text-xl font-extrabold text-slate-900">
            {mode === 'login' ? 'Sign in to Your Workspace' : 'Create Organization Workspace'}
          </h1>
          <p className="text-xs text-slate-500">
            Tenant-isolated AI customer retention &amp; revenue intelligence
          </p>
        </div>

        {sessionMessage && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
            {sessionMessage}
          </div>
        )}
        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          {mode === 'register' && (
            <>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  placeholder="Alex Rivera"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Organization</label>
                  <input
                    type="text"
                    required
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                    placeholder="Acme Corp"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Industry</label>
                  <select
                    value={industry}
                    onChange={(e) => setIndustry(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 bg-white"
                  >
                    {['Telecom', 'SaaS', 'E-commerce', 'Banking', 'EdTech'].map((ind) => (
                      <option key={ind} value={ind}>
                        {ind}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </>
          )}

          <div>
            <label className="font-semibold text-slate-700 block mb-1">Work Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
              placeholder="manager@company.com"
            />
          </div>

          <div>
            <label className="font-semibold text-slate-700 block mb-1">Password</label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
              placeholder="••••••••"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
            {mode === 'login' ? 'Sign In' : 'Create Workspace'}
          </button>
        </form>

        <div className="pt-2 border-t border-slate-100 space-y-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={handleDemoSignIn}
            className="w-full py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
            Demo Enterprise Admin Sign-In
          </button>

          <div className="text-center text-xs text-slate-500">
            {mode === 'login' ? (
              <button type="button" onClick={() => setMode('register')} className="text-indigo-600 font-semibold hover:underline cursor-pointer">
                New organization? Register workspace
              </button>
            ) : (
              <button type="button" onClick={() => setMode('login')} className="text-indigo-600 font-semibold hover:underline cursor-pointer">
                Already have an account? Sign in
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
