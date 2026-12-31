import { useState } from 'react';
import { useConvexAuth, useMutation, useQuery } from 'convex/react';
import { api } from '../../convex/_generated/api';
import widgetScript from '../../scriptable/pulse-left-today.js?raw';

const siteUrl = ((import.meta.env.VITE_CONVEX_URL as string | undefined) ?? '').replace(/\.convex\.cloud\/?$/, '.convex.site');

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

const buttonClass = 'w-full min-h-11 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer';

export function WidgetSettings({ onToast }: { onToast: (msg: string) => void }) {
    const { isAuthenticated } = useConvexAuth();
    const isOn = useQuery(api.widget.isOn, isAuthenticated ? {} : 'skip');
    const setKey = useMutation(api.widget.setKey);
    const turnOff = useMutation(api.widget.turnOff);
    const [key, setNewKey] = useState<string | null>(null);

    if (!isAuthenticated) return null;

    const copy = (text: string, done: string) =>
        navigator.clipboard.writeText(text).then(() => onToast(done), () => onToast("Couldn't copy. Try again"));

    const makeKey = async () => {
        try {
            const made = hex(crypto.getRandomValues(new Uint8Array(32)));
            const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(made));
            await setKey({ keyHash: hex(new Uint8Array(hash)) });
            setNewKey(made);
        } catch {
            onToast("Couldn't make a key. Try again");
        }
    };

    const stop = async () => {
        try {
            await turnOff({});
            setNewKey(null);
            onToast('Widget turned off');
        } catch {
            onToast("Couldn't turn it off. Try again");
        }
    };

    return (
        <section className="space-y-2">
            <h3 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider px-1">iPhone Widget</h3>
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
                <p className="text-xs text-slate-500 leading-relaxed">
                    Shows what's left today on your Home Screen, using the free Scriptable app. Copy the script into a new
                    script there, run it once, and paste your key.
                </p>
                <button
                    type="button"
                    onClick={() => copy(widgetScript.replace('__PULSE_API__', siteUrl).replace('__PULSE_APP__', window.location.origin), 'Script copied')}
                    className={`${buttonClass} bg-slate-100 text-slate-700 hover:bg-slate-200`}
                >
                    Copy script
                </button>
                {key ? (
                    <>
                        <button type="button" onClick={() => copy(key, 'Key copied')} className={`${buttonClass} bg-emerald-600 text-white hover:bg-emerald-700`}>
                            Copy key
                        </button>
                        <p className="text-xs text-slate-500">Copy it now. It won't be shown again, but you can make a new one.</p>
                    </>
                ) : (
                    <button type="button" onClick={() => void makeKey()} className={`${buttonClass} bg-emerald-600 text-white hover:bg-emerald-700`}>
                        {isOn ? 'Make a new key' : 'Make a key'}
                    </button>
                )}
                {isOn && (
                    <button type="button" onClick={() => void stop()} className={`${buttonClass} text-rose-700 hover:bg-rose-50`}>
                        Turn off widget
                    </button>
                )}
            </div>
        </section>
    );
}
