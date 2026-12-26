import React, { useState } from 'react';
import { Activity, ShieldCheck, Building2, ClipboardList, UserCheck, type LucideIcon } from 'lucide-react';
import { api } from './services/api';
import type { AuthUser, UserRole } from './types/mediforecast';
import { ThemeToggle } from './components/ThemeContext';

interface Props {
  onAuthenticated: (token: string, user: AuthUser) => void;
}

const DEMO_ACCOUNTS: Array<{
  label: string;
  email: string;
  scope: string;
  icon: LucideIcon;
}> = [
  { label: 'District Administrator', email: 'district.admin@mediforecast.gov.in', scope: 'All 4 Hospitals + Approvals', icon: ShieldCheck },
  { label: 'Hospital Administrator', email: 'hospital.admin@mediforecast.gov.in', scope: 'DGH Central Only', icon: Building2 },
  { label: 'Hospital Pharmacist', email: 'pharmacist@mediforecast.gov.in', scope: 'DGH Central Inventory', icon: UserCheck },
  { label: 'Procurement Officer', email: 'procurement@mediforecast.gov.in', scope: 'District Supply & PRs', icon: ClipboardList },
];

export default function Auth({ onAuthenticated }: Props) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('district.admin@mediforecast.gov.in');
  const [password, setPassword] = useState('gov123');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<UserRole>('pharmacist');
  const [hospitalId, setHospitalId] = useState('HOSP-001');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await api.login(email, password);
        onAuthenticated(res.token, res.user);
      } else {
        const res = await api.register({ fullName, email, password, role, hospitalId });
        onAuthenticated(res.token, res.user);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const quickLogin = async (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword('gov123');
    setError('');
    setLoading(true);
    try {
      const res = await api.login(demoEmail, 'gov123');
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col">
      <header className="px-6 py-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-teal-700 text-white flex items-center justify-center">
            <Activity size={20} />
          </div>
          <div>
            <div className="font-bold text-slate-900 dark:text-slate-100 leading-tight">MediForecast AI</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Predict Shortages Before They Happen.</div>
          </div>
        </div>
        <ThemeToggle />
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
          {/* Left: System Overview */}
          <div className="space-y-5">
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
              Government Hospital Supply Intelligence
            </span>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-tight">
              AI Medicine Stock-Out Prediction System
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Forecast daily medicine demand, identify expiry-adjusted stock-out dates before shortages occur, flag delayed supplier deliveries, and coordinate approved inter-hospital transfers across your district.
            </p>

            <div className="pt-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
                Quick Demo Sign-In (Synthetic Data • Password: <code className="font-mono">gov123</code>)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {DEMO_ACCOUNTS.map((acc) => {
                  const Icon = acc.icon;
                  return (
                    <button
                      key={acc.email}
                      disabled={loading}
                      onClick={() => quickLogin(acc.email)}
                      className="text-left p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-600 dark:hover:border-teal-500 transition-colors"
                    >
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                        <Icon size={14} className="text-teal-700 dark:text-teal-400" />
                        {acc.label}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1">{acc.scope}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right: Auth Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {mode === 'login' ? 'Sign In' : 'Create Hospital Account'}
              </h2>
              <button
                type="button"
                onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}
                className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
              >
                {mode === 'login' ? 'Register Account' : 'Back to Sign In'}
              </button>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Full Name</label>
                    <input
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Dr. / Officer Name"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Role</label>
                      <select
                        value={role}
                        onChange={(e) => setRole(e.target.value as UserRole)}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                      >
                        <option value="pharmacist">Hospital Pharmacist</option>
                        <option value="hospital_admin">Hospital Administrator</option>
                        <option value="procurement_officer">Procurement Officer</option>
                        <option value="district_admin">District Administrator</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Hospital</label>
                      <select
                        value={hospitalId}
                        onChange={(e) => setHospitalId(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                      >
                        <option value="HOSP-001">DGH Central</option>
                        <option value="HOSP-002">CCH North</option>
                        <option value="HOSP-003">TGH East</option>
                        <option value="HOSP-004">CHC South</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Official Email</label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Password</label>
                <input
                  required
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors disabled:opacity-50"
              >
                {loading ? 'Signing in...' : mode === 'login' ? 'Sign In to Dashboard' : 'Create Account'}
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
