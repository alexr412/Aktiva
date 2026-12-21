'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/use-auth';
import { useLanguage } from '@/hooks/use-language';

import { Button } from '@/components/ui/button';
import { ArrowLeft, Wallet, Loader2, History, Banknote, Lock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { TrophyXpPopover } from '@/components/profile/TrophyXpPopover';
import { collection, query, orderBy, onSnapshot, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { format } from 'date-fns';


export default function WalletPage() {
    const { user, userProfile, loading: authLoading } = useAuth();
    const language = useLanguage();
    const router = useRouter();
    const [activeTab, setActiveTab] = useState<'fiat' | 'points'>('points');
    const [ledgerEntries, setLedgerEntries] = useState<any[]>([]);
    const [loadingLedger, setLoadingLedger] = useState(true);
    const [fiatTransactions, setFiatTransactions] = useState<any[]>([]);
    const [loadingFiat, setLoadingFiat] = useState(true);

    useEffect(() => {
        if (authLoading) return;
        if (!user) {
            router.push('/login?redirect=/wallet');
            return;
        }
        if (userProfile && userProfile.onboardingCompleted === false) {
            router.replace('/onboarding');
            return;
        }
    }, [user, userProfile, authLoading, router]);

    useEffect(() => {
        if (!user || !db) return;

        // Points Ledger
        const ledgerRef = collection(db, 'users', user.uid, 'pointsLedger');
        const pointsQ = query(ledgerRef, orderBy('createdAt', 'desc'));
        const unsubPoints = onSnapshot(pointsQ, (snapshot) => {
            const entries = snapshot.docs.map(docSnap => ({
                id: docSnap.id,
                ...docSnap.data()
            }));
            setLedgerEntries(entries);
            setLoadingLedger(false);
        }, (error) => {
            console.error('Error fetching points ledger:', error);
            setLoadingLedger(false);
        });

        // Fiat Transactions (Payout Requests & Refunds)
        const payoutQ = query(
            collection(db, 'payoutRequests'),
            where('userId', '==', user.uid)
        );
        const refundQ = query(
            collection(db, 'refunds'),
            where('userId', '==', user.uid)
        );

        let payouts: any[] = [];
        let refunds: any[] = [];

        const updateUnifiedTransactions = () => {
            const unified = [...payouts, ...refunds].sort((a, b) => {
                const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : new Date(a.createdAt || 0).getTime();
                const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : new Date(b.createdAt || 0).getTime();
                return timeB - timeA;
            });
            setFiatTransactions(unified);
            setLoadingFiat(false);
        };

        const unsubPayout = onSnapshot(payoutQ, (snap) => {
            payouts = snap.docs.map(docSnap => ({
                id: docSnap.id,
                transactionType: 'payout',
                ...docSnap.data()
            }));
            updateUnifiedTransactions();
        }, (err) => {
            console.error("Error loading payouts:", err);
            setLoadingFiat(false);
        });

        const unsubRefund = onSnapshot(refundQ, (snap) => {
            refunds = snap.docs.map(docSnap => ({
                id: docSnap.id,
                transactionType: 'refund',
                ...docSnap.data()
            }));
            updateUnifiedTransactions();
        }, (err) => {
            console.error("Error loading refunds:", err);
            setLoadingFiat(false);
        });

        return () => {
            unsubPoints();
            unsubPayout();
            unsubRefund();
        };
    }, [user]);

    const getLedgerTypeDetails = (type: string, metadata?: any) => {
        switch (type) {
            case 'friend_invite_completed':
            case 'referral_activation_bonus':
                return {
                    label: language === 'de' ? 'Freund geworben' : 'Referred Friend',
                    desc: metadata?.message || (language === 'de' ? 'Einladung abgeschlossen' : 'Referral completed'),
                    icon: '🎁'
                };
            case 'referral_milestone_bonus':
                return {
                    label: language === 'de' ? 'Referral Meilenstein' : 'Referral Milestone',
                    desc: metadata?.message || (language === 'de' ? 'Belohnung für Meilenstein erhalten' : 'Milestone reward unlocked'),
                    icon: '👑'
                };
            case 'invite_signup_bonus':
                return {
                    label: language === 'de' ? 'Willkommensbonus' : 'Welcome Bonus',
                    desc: metadata?.message || (language === 'de' ? 'Registrierung über Referral-Code' : 'Signed up with referral code'),
                    icon: '🔑'
                };
            case 'event_created':
                return {
                    label: language === 'de' ? 'Event erstellt' : 'Event Created',
                    desc: metadata?.message || (language === 'de' ? 'Neue Aktivität erstellt' : 'Created new activity'),
                    icon: '📍'
                };
            case 'event_joined_first':
                return {
                    label: language === 'de' ? 'Erster Teilnehmer' : 'First Participant',
                    desc: metadata?.message || (language === 'de' ? 'Erster Teilnehmer beigetreten' : 'First participant joined'),
                    icon: '⭐'
                };
            case 'first_activity_bonus':
                return {
                    label: language === 'de' ? 'Erste Aktivität' : 'First Activity Bonus',
                    desc: metadata?.message || (language === 'de' ? 'Erfolgreiche erste Aktivität' : 'Successful first activity'),
                    icon: '🔥'
                };
            default:
                return {
                    label: language === 'de' ? 'Bonus' : 'Bonus',
                    desc: metadata?.message || '',
                    icon: '🏆'
                };
        }
    };

    const formatTimestamp = (timestamp: any) => {
        if (!timestamp) return '';
        try {
            const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
            return format(date, 'dd.MM.yyyy, HH:mm');
        } catch (e) {
            return '';
        }
    };

    const currentBalance = userProfile?.balancesInCents
        ? (userProfile.fiatBalance || 0) / 100
        : (userProfile?.fiatBalance || 0);
    const escrowBalance = userProfile?.balancesInCents
        ? (userProfile.escrowBalance || 0) / 100
        : (userProfile?.escrowBalance || 0);
    return (
        <div className="flex h-full w-full flex-col bg-slate-50 dark:bg-neutral-950 overflow-y-auto">
            <header className="flex h-16 shrink-0 items-center px-4 bg-white dark:bg-neutral-900 border-b border-slate-100 dark:border-neutral-800 sticky top-0 z-10">
                <Button variant="ghost" size="icon" onClick={() => router.back()} className="mr-2 rounded-full text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-neutral-800">
                    <ArrowLeft className="h-5 w-5" />
                </Button>
                <h1 className="font-black text-lg text-slate-900 dark:text-white">{language === 'de' ? 'Mein Wallet' : 'My Wallet'}</h1>

            </header>

            <main className="flex-1 p-4 sm:p-8 flex flex-col items-center">
                <div className="w-full max-w-md space-y-6">
                    {/* Tab Selection */}
                    <div className="flex bg-slate-100 dark:bg-neutral-900 p-1.5 rounded-2xl w-full border border-slate-200/50 dark:border-neutral-800">
                        <button
                            onClick={() => setActiveTab('fiat')}
                            className={cn(
                                "flex-1 py-3 text-center text-xs font-black uppercase tracking-wider rounded-xl transition-all border-none outline-none",
                                activeTab === 'fiat'
                                    ? "bg-white dark:bg-neutral-800 text-slate-900 dark:text-white shadow-sm"
                                    : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                            )}
                        >
                            {language === 'de' ? 'Guthaben (€)' : 'Balance (€)'}
                        </button>
                        <button
                            onClick={() => setActiveTab('points')}
                            className={cn(
                                "flex-1 py-3 text-center text-xs font-black uppercase tracking-wider rounded-xl transition-all border-none outline-none",
                                activeTab === 'points'
                                    ? "bg-white dark:bg-neutral-800 text-slate-900 dark:text-white shadow-sm"
                                    : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                            )}
                        >
                            {language === 'de' ? 'Level & XP' : 'Level & XP'}
                        </button>
                    </div>

                    {activeTab === 'fiat' ? (
                        <>
                            {/* Balance Card */}
                            <div className="bg-slate-900 dark:bg-neutral-900 border border-transparent dark:border-neutral-800 rounded-[2.5rem] p-8 text-white shadow-2xl relative overflow-hidden text-left w-full">
                                <div className="relative z-10">
                                    <div className="flex items-center gap-2 mb-2 opacity-60">
                                        <Wallet className="h-4 w-4" />
                                        <span className="text-[10px] font-black uppercase tracking-[0.2em]">{language === 'de' ? 'Verfügbares Guthaben' : 'Available Balance'}</span>
                                    </div>
                                    <div className="flex items-baseline gap-2">
                                        <span className="text-5xl font-black">€{currentBalance.toFixed(2)}</span>
                                    </div>

                                    {/* Modul 16: Escrow Display */}
                                    <div className="mt-6 p-4 rounded-2xl bg-white/5 border border-white/10 flex justify-between items-center backdrop-blur-sm">
                                        <div className="flex items-center gap-2">
                                            <Lock className="h-3.5 w-3.5 text-blue-400" />
                                            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">{language === 'de' ? 'Ausstehend (Escrow)' : 'Pending (Escrow)'}</span>
                                        </div>
                                        <span className="text-sm font-black text-blue-400">€{escrowBalance.toFixed(2)}</span>
                                    </div>
                                    
                                    <p className="mt-6 text-sm text-slate-300">
                                        {language === 'de' ? 'Auszahlungen und der Ausweis-Upload sind derzeit deaktiviert.' : 'Withdrawals and identity document uploads are currently disabled.'}
                                    </p>
                                </div>
                                <Banknote className="absolute -bottom-6 -right-6 h-40 w-40 text-white/5 rotate-12" />
                            </div>

                            {/* Transaction History List */}
                            <div className="space-y-4 pt-4 w-full text-left">
                                <h3 className="font-black text-xs uppercase tracking-widest text-slate-400 dark:text-neutral-400 flex items-center gap-2">
                                    <History className="h-3 w-3" /> {language === 'de' ? 'Zahlungs-Verlauf' : 'Payment History'}
                                </h3>
                                {loadingFiat ? (
                                    <div className="flex items-center justify-center py-10">
                                        <Loader2 className="h-8 w-8 animate-spin text-primary" />
                                    </div>
                                ) : fiatTransactions.length === 0 ? (
                                    <div className="text-center p-10 bg-white dark:bg-neutral-900 rounded-3xl border-2 border-dashed border-slate-200 dark:border-neutral-800">
                                        <p className="text-slate-400 dark:text-neutral-400 text-sm font-medium">{language === 'de' ? 'Noch keine Transaktionen vorhanden.' : 'No transactions yet.'}</p>
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        {fiatTransactions.map((tx) => {
                                            const isPayout = tx.transactionType === 'payout';
                                            const statusLabel = 
                                                tx.status === 'completed' ? (language === 'de' ? 'Erfolgreich' : 'Completed') :
                                                tx.status === 'failed' ? (language === 'de' ? 'Fehlgeschlagen' : 'Failed') :
                                                (language === 'de' ? 'Ausstehend' : 'Pending');
                                                
                                            return (
                                                <div 
                                                    key={tx.id} 
                                                    className="p-4 rounded-2xl bg-white dark:bg-neutral-900 border border-slate-100 dark:border-neutral-800 flex items-center justify-between shadow-sm hover:scale-[1.01] transition-all"
                                                >
                                                    <div className="flex items-center gap-3">
                                                        <div className={cn(
                                                            "h-10 w-10 rounded-full flex items-center justify-center text-lg",
                                                            isPayout ? "bg-rose-50 dark:bg-rose-950/40 text-rose-500 dark:text-rose-400" : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-500 dark:text-emerald-400"
                                                        )}>
                                                            {isPayout ? '📤' : '📥'}
                                                        </div>
                                                        <div>
                                                            <h4 className="font-black text-slate-800 dark:text-neutral-100 text-sm leading-snug">
                                                                {isPayout 
                                                                    ? (language === 'de' ? 'Auszahlung' : 'Withdrawal Payout') 
                                                                    : (language === 'de' ? 'Rückerstattung' : 'Refund')}
                                                            </h4>
                                                            <p className="text-slate-400 dark:text-neutral-400 text-[10px] font-bold mt-0.5">
                                                                {formatTimestamp(tx.createdAt)}
                                                            </p>
                                                            <p className={cn(
                                                                "text-[10px] font-black uppercase tracking-wider mt-1",
                                                                tx.status === 'completed' ? "text-emerald-500 dark:text-emerald-400" :
                                                                tx.status === 'failed' ? "text-rose-500 dark:text-rose-400" :
                                                                "text-blue-500 dark:text-blue-400"
                                                            )}>
                                                                {statusLabel}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <div className="text-right shrink-0">
                                                        <span className={cn(
                                                            "font-mono font-black text-sm px-3 py-1 rounded-full border",
                                                            isPayout 
                                                                ? "text-rose-500 dark:text-rose-400 bg-rose-50/50 dark:bg-rose-950/30 border-rose-100 dark:border-rose-900/40" 
                                                                : "text-emerald-500 dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/30 border-emerald-100 dark:border-emerald-900/40"
                                                        )}>
                                                            {isPayout ? '-' : '+'}€{tx.amount?.toFixed(2)}
                                                        </span>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        </>
                    ) : (
                        <>
                            {/* XP & Level Card */}
                            <div className="bg-gradient-to-r from-emerald-600 to-teal-700 rounded-[2.5rem] p-8 text-white shadow-2xl relative overflow-hidden text-left w-full">
                                <div className="flex items-center justify-between mb-2 opacity-90">
                                    <TrophyXpPopover language={language} align="start">
                                        <div className="flex items-center gap-2 cursor-pointer hover:opacity-100 transition-opacity">
                                            <span>🏆</span>
                                            <span className="text-[10px] font-black uppercase tracking-[0.2em]">{language === 'de' ? 'Gesammelte XP (Lifetime)' : 'Earned XP (Lifetime)'}</span>
                                        </div>
                                    </TrophyXpPopover>
                                    <TrophyXpPopover language={language} align="end">
                                        <div className="bg-white/20 hover:bg-white/30 px-3 py-1 rounded-full text-xs font-black tracking-wider uppercase cursor-pointer transition-colors">
                                            {language === 'de' ? `Level ${userProfile?.level || 1}` : `Level ${userProfile?.level || 1}`}
                                        </div>
                                    </TrophyXpPopover>
                                </div>
                                <div className="relative z-10">
                                    <div className="flex items-baseline gap-2 mt-4">
                                        <span className="text-5xl font-black">{userProfile?.pointsLifetime || 0}</span>
                                        <span className="text-lg font-black uppercase tracking-wider text-emerald-200">XP</span>
                                    </div>
                                </div>
                                <Wallet className="absolute -bottom-6 -right-6 h-40 w-40 text-white/5 rotate-12" />
                            </div>

                            {/* Points / XP Ledger List */}
                            <div className="space-y-4 pt-4 w-full text-left">
                                <h3 className="font-black text-xs uppercase tracking-widest text-slate-400 dark:text-neutral-400 flex items-center gap-2">
                                    <History className="h-3 w-3" /> {language === 'de' ? 'XP-Verlauf' : 'XP History'}
                                </h3>

                                {loadingLedger ? (
                                    <div className="flex items-center justify-center py-10">
                                        <Loader2 className="h-8 w-8 animate-spin text-[#10b981]" />
                                    </div>
                                ) : ledgerEntries.length === 0 ? (
                                    <div className="text-center p-10 bg-white dark:bg-neutral-900 rounded-3xl border-2 border-dashed border-slate-200 dark:border-neutral-800">
                                        <p className="text-slate-400 dark:text-neutral-400 text-sm font-bold">
                                            {language === 'de' ? 'Bisher keine Punkte gesammelt.' : 'No points earned yet.'}
                                        </p>
                                        <p className="text-slate-400 dark:text-neutral-400 text-xs mt-2 leading-relaxed">
                                            {language === 'de' 
                                                ? 'Erstelle Aktivitäten oder nimm daran teil, um Activa Points zu erhalten!' 
                                                : 'Create or join activities to earn Activa Points!'}
                                        </p>
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        {ledgerEntries.map(entry => {
                                            const details = getLedgerTypeDetails(entry.type, entry.metadata);
                                            return (
                                                <div 
                                                    key={entry.id} 
                                                    className="p-4 rounded-2xl bg-white dark:bg-neutral-900 border border-slate-100 dark:border-neutral-800 flex items-center justify-between shadow-sm hover:scale-[1.01] transition-transform"
                                                >
                                                    <div className="flex items-center gap-3">
                                                        <div className="h-10 w-10 rounded-full bg-slate-50 dark:bg-neutral-800 flex items-center justify-center text-lg">
                                                            {details.icon}
                                                        </div>
                                                        <div>
                                                            <h4 className="font-black text-slate-800 dark:text-neutral-100 text-sm leading-snug">
                                                                {details.label}
                                                            </h4>
                                                            <p className="text-slate-400 dark:text-neutral-400 text-[10px] font-bold mt-0.5">
                                                                {formatTimestamp(entry.createdAt)}
                                                            </p>
                                                            {details.desc && (
                                                                <p className="text-slate-500 dark:text-neutral-400 text-xs font-semibold mt-1">
                                                                    {details.desc}
                                                                </p>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <div className="text-right shrink-0">
                                                        <span className="text-emerald-500 dark:text-emerald-400 font-black text-sm bg-emerald-50 dark:bg-emerald-950/30 px-3 py-1 rounded-full border border-emerald-100 dark:border-emerald-900/50">
                                                            +{entry.points}
                                                        </span>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        </>
                    )}
                </div>
            </main>
        </div>
    );
}
