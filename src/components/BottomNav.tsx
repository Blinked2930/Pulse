// src/components/BottomNav.tsx
import React from 'react';
import { ChartColumn, Wallet, Zap, Settings } from 'lucide-react';
import { cn } from '../utils/cn';

export type Tab = 'log' | 'budget' | 'insights' | 'settings';

interface BottomNavProps {
    active: Tab;
    onChange: (tab: Tab) => void;
}

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'log', label: 'Log', icon: <Zap className="w-5 h-5" /> },
    { id: 'budget', label: 'Budget', icon: <Wallet className="w-5 h-5" /> },
    { id: 'insights', label: 'Insights', icon: <ChartColumn className="w-5 h-5" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-5 h-5" /> },
];

export const BottomNav: React.FC<BottomNavProps> = ({ active, onChange }) => {
    return (
        <nav
            className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white"
            style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
            <div className="mx-auto grid max-w-md grid-cols-4 px-2 pt-2 pb-1.5">
                {TABS.map((tab) => {
                    const isActive = tab.id === active;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => onChange(tab.id)}
                            className={cn(
                                'flex flex-col items-center gap-1 rounded-xl pb-1 text-[12px] leading-tight transition-colors cursor-pointer',
                                isActive ? 'font-bold text-slate-900' : 'font-medium text-slate-400 hover:text-slate-700'
                            )}
                            aria-current={isActive ? 'page' : undefined}
                        >
                            <span
                                className={cn(
                                    'flex h-8 w-14 items-center justify-center rounded-full transition-colors',
                                    isActive && 'bg-panel text-white'
                                )}
                            >
                                {tab.icon}
                            </span>
                            <span>{tab.label}</span>
                        </button>
                    );
                })}
            </div>
        </nav>
    );
};
