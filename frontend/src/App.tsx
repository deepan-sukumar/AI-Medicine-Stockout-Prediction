import React, { useEffect, useState } from 'react';
import {
  Activity,
  LayoutDashboard,
  Boxes,
  Truck,
  BrainCircuit,
  LogOut,
  Menu,
  X,
  Building2,
  type LucideIcon,
} from 'lucide-react';
import Auth from './Auth';
import { ThemeProvider, ThemeToggle } from './components/ThemeContext';
import { api, setAuthToken } from './services/api';
import { DashboardWorkspace } from './workspaces/DashboardWorkspace';
import { InventoryWorkspace } from './workspaces/InventoryWorkspace';
import { SupplyWorkspace } from './workspaces/SupplyWorkspace';
import { AIIntelligenceWorkspace } from './workspaces/AIIntelligenceWorkspace';
import type { AuthUser, Hospital, WorkspaceId } from './types/mediforecast';

const SESSION_KEY = 'mediforecast_session';

const WORKSPACES: Array<{
  id: WorkspaceId;
  label: string;
  title: string;
  subtitle: string;
  icon: LucideIcon;
}> = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    title: 'District Stock-Out Overview',
    subtitle: 'Consolidated monitoring across authorized government hospitals',
    icon: LayoutDashboard,
  },
  {
    id: 'inventory',
    label: 'Medicine Inventory',
    title: 'Medicine Inventory & Consumption',
    subtitle: 'Stock levels, FEFO batches, expiry dates, intake, and daily consumption',
    icon: Boxes,
  },
  {
    id: 'supply',
    label: 'Supply Management',
    title: 'Procurement, Deliveries & Transfers',
    subtitle: 'Suppliers, purchase requests, delayed deliveries, and approved inter-hospital transfers',
    icon: Truck,
  },
  {
    id: 'ai',
    label: 'AI Intelligence',
    title: 'AI Forecasting & Stock-Out Intelligence',
    subtitle: 'Demand forecasts, risk predictions, scenario simulations, accuracy metrics, and explainable AI',
    icon: BrainCircuit,
  },
];

function Portal({ user, onLogout }: { user: AuthUser; onLogout: () => void }) {
  const [workspace, setWorkspace] = useState<WorkspaceId>('dashboard');
  const [subTab, setSubTab] = useState<string | undefined>(undefined);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [selectedHospitalId, setSelectedHospitalId] = useState<string>(
    user.role === 'district_admin' || user.role === 'procurement_officer' ? 'ALL' : user.hospitalId
  );
  const [refreshTick, setRefreshTick] = useState(0);

  const isDistrictScoped = user.role === 'district_admin' || user.role === 'procurement_officer';

  useEffect(() => {
    api.getHospitals()
      .then((res) => setHospitals(res.hospitals))
      .catch(() => setHospitals([]));
  }, [user.userId]);

  const navigate = (ws: WorkspaceId, nextSubTab?: string) => {
    setWorkspace(ws);
    setSubTab(nextSubTab);
    setMobileOpen(false);
  };

  const activeMeta = WORKSPACES.find((w) => w.id === workspace) || WORKSPACES[0];

  const SidebarBody = () => (
    <div className="flex flex-col h-full">
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
            <Activity size={18} />
          </div>
          <div className="min-w-0">
            <div className="font-bold text-sm text-slate-900 dark:text-slate-100 leading-tight">MediForecast AI</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">Gov. Hospital Supply AI</div>
          </div>
        </div>
        <button onClick={() => setMobileOpen(false)} className="lg:hidden p-1 text-slate-400">
          <X size={18} />
        </button>
      </div>

      {/* Strictly 4 main workspaces */}
      <nav className="flex-1 p-3 space-y-1">
        {WORKSPACES.map((ws) => {
          const Icon = ws.icon;
          const active = workspace === ws.id;
          return (
            <button
              key={ws.id}
              onClick={() => navigate(ws.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                active
                  ? 'bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <Icon size={18} className={active ? 'text-teal-700 dark:text-teal-400' : 'text-slate-400'} />
              <span>{ws.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
        <div className="text-xs">
          <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{user.fullName}</div>
          <div className="text-teal-700 dark:text-teal-400 font-medium">{user.roleLabel}</div>
          <div className="text-slate-500 truncate mt-0.5">{user.hospitalName}</div>
        </div>
        <button
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <LogOut size={14} /> Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 sticky top-0 h-screen">
        <SidebarBody />
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-64 bg-white dark:bg-slate-900 h-full shadow-xl">
            <SidebarBody />
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700"
            >
              <Menu size={18} />
            </button>
            <div className="min-w-0">
              <h1 className="text-base lg:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">{activeMeta.title}</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{activeMeta.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {isDistrictScoped && hospitals.length > 0 ? (
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs">
                <Building2 size={14} className="text-teal-700 dark:text-teal-400" />
                <select
                  value={selectedHospitalId}
                  onChange={(e) => setSelectedHospitalId(e.target.value)}
                  className="bg-transparent font-medium focus:outline-none text-slate-800 dark:text-slate-200"
                >
                  <option value="ALL">All District Hospitals ({hospitals.length})</option>
                  {hospitals.map((h) => (
                    <option key={h.hospitalId} value={h.hospitalId}>
                      {h.shortName}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300">
                <Building2 size={13} /> {user.hospitalName}
              </span>
            )}
            <ThemeToggle />
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {workspace === 'dashboard' && (
            <DashboardWorkspace
              selectedHospitalId={selectedHospitalId}
              onNavigate={navigate}
              refreshTick={refreshTick}
            />
          )}
          {workspace === 'inventory' && (
            <InventoryWorkspace
              user={user}
              selectedHospitalId={selectedHospitalId}
              hospitals={hospitals}
              initialSubTab={subTab}
              onDataChanged={() => setRefreshTick((t) => t + 1)}
            />
          )}
          {workspace === 'supply' && (
            <SupplyWorkspace
              user={user}
              selectedHospitalId={selectedHospitalId}
              hospitals={hospitals}
              initialSubTab={subTab}
              onDataChanged={() => setRefreshTick((t) => t + 1)}
            />
          )}
          {workspace === 'ai' && (
            <AIIntelligenceWorkspace
              selectedHospitalId={selectedHospitalId}
              hospitals={hospitals}
              initialSubTab={subTab}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState<{ token: string; user: AuthUser } | null>(() => {
    try {
      const saved = localStorage.getItem(SESSION_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.token && parsed?.user?.userId) {
          setAuthToken(parsed.token);
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    return null;
  });

  const handleAuth = (token: string, user: AuthUser) => {
    setAuthToken(token);
    const s = { token, user };
    setSession(s);
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    } catch {
      // ignore
    }
  };

  const handleLogout = () => {
    setAuthToken('');
    setSession(null);
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
  };

  return (
    <ThemeProvider>
      {session ? <Portal user={session.user} onLogout={handleLogout} /> : <Auth onAuthenticated={handleAuth} />}
    </ThemeProvider>
  );
}
