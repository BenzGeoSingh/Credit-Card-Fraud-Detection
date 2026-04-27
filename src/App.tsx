import { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  ShieldAlert, 
  Activity, 
  CreditCard, 
  Clock, 
  MapPin, 
  ChevronRight, 
  AlertTriangle,
  CheckCircle2,
  XCircle,
  BarChart3,
  Search,
  BrainCircuit,
  Terminal,
  LogOut,
  LogIn,
  Zap,
  TrendingUp,
  Cpu
} from "lucide-react";
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  AreaChart,
  Area
} from "recharts";
import { Transaction, RiskLevel, TransactionStatus, DashboardStats } from "./types";
import { MERCHANTS, LOCATIONS } from "./constants";
import { analyzeTransaction, getRiskInsights } from "./services/geminiService";
import { auth, db, loginWithGoogle, logout } from "./lib/firebase";
import { onAuthStateChanged, User } from "firebase/auth";
import { 
  collection, 
  query, 
  where, 
  onSnapshot, 
  addDoc, 
  updateDoc, 
  doc, 
  orderBy, 
  limit, 
  serverTimestamp,
  Timestamp,
  getDoc
} from "firebase/firestore";

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<string | null>(null);
  const [riskData, setRiskData] = useState<{time: string, risk: number}[]>([]);
  const [stats, setStats] = useState<DashboardStats>({
    totalProcessed: 0,
    fraudAlerts: 0,
    avgRiskScore: 0,
    volume24h: 0
  });

  // Auth Listener
  useEffect(() => {
    return onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthLoading(false);
      if (u) {
        try {
          const { setDoc, doc } = await import("firebase/firestore");
          await setDoc(doc(db, "users", u.uid), {
            email: u.email,
            userId: u.uid,
            role: "analyst",
            lastLogin: serverTimestamp()
          }, { merge: true });
        } catch (e) {
          console.error("Profile Sync Error:", e);
        }
      }
    });
  }, []);

  // Real-time Firestore Listener
  useEffect(() => {
    if (!user) {
      setTransactions([]);
      return;
    }

    const q = query(
      collection(db, "transactions"),
      where("userId", "==", user.uid),
      orderBy("timestamp", "desc"),
      limit(50)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const txs: Transaction[] = [];
      let totalValue = 0;
      let scoreSum = 0;
      let alerts = 0;

      snapshot.forEach((doc) => {
        const data = doc.data();
        const tx = { 
          ...data, 
          id: doc.id,
          timestamp: data.timestamp instanceof Timestamp ? data.timestamp.toDate().toISOString() : data.timestamp
        } as Transaction;
        txs.push(tx);
        
        totalValue += tx.amount;
        scoreSum += tx.riskScore;
        if (tx.riskLevel === RiskLevel.HIGH || tx.riskLevel === RiskLevel.CRITICAL) alerts++;
      });

      const reversedTxs = [...txs].reverse();
      setRiskData(reversedTxs.slice(-20).map(t => ({
        time: new Date(t.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        risk: t.riskScore
      })));

      setTransactions(txs);
      setStats({
        totalProcessed: txs.length,
        fraudAlerts: alerts,
        avgRiskScore: txs.length > 0 ? Math.floor(scoreSum / txs.length) : 0,
        volume24h: totalValue
      });
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, "transactions");
    });

    return () => unsubscribe();
  }, [user]);

  // Simulation of incoming transactions
  useEffect(() => {
    if (!user) return;

    const interval = setInterval(async () => {
      const merchant = MERCHANTS[Math.floor(Math.random() * MERCHANTS.length)];
      const location = LOCATIONS[Math.floor(Math.random() * LOCATIONS.length)];
      const amount = parseFloat((Math.random() * 2000).toFixed(2));
      
      let riskScore = Math.floor(Math.random() * 40);
      if (amount > 1200) riskScore += 35;
      if (location.country === "Nigeria" || location.country === "Russia") riskScore += 25;
      if (merchant.name === "Crypto Exchange X") riskScore += 20;

      let riskLevel = RiskLevel.LOW;
      if (riskScore > 80) riskLevel = RiskLevel.CRITICAL;
      else if (riskScore > 60) riskLevel = RiskLevel.HIGH;
      else if (riskScore > 30) riskLevel = RiskLevel.MEDIUM;

      try {
        await addDoc(collection(db, "transactions"), {
          timestamp: serverTimestamp(),
          amount,
          currency: "INR",
          merchant: merchant.name,
          category: merchant.category,
          location,
          cardType: Math.random() > 0.5 ? "Visa" : "Mastercard",
          lastFour: Math.floor(1000 + Math.random() * 9000).toString(),
          riskScore,
          riskLevel,
          status: TransactionStatus.PENDING,
          userId: user.uid
        });
      } catch (e) {
        handleFirestoreError(e, OperationType.CREATE, "transactions");
      }
    }, 20000); 

    return () => clearInterval(interval);
  }, [user]);

  const [batchInsights, setBatchInsights] = useState<string | null>(null);
  const [isGeneratingBatch, setIsGeneratingBatch] = useState(false);

  const handleBatchInsights = async () => {
    setIsGeneratingBatch(true);
    const insights = await getRiskInsights(transactions.slice(0, 5));
    setBatchInsights(insights);
    setIsGeneratingBatch(false);
  };

  const handleAnalyze = async (tx: Transaction) => {
    setIsAnalyzing(true);
    setAiAnalysis(null);
    const result = await analyzeTransaction(tx);
    setAiAnalysis(result);
    setIsAnalyzing(false);

    try {
      await updateDoc(doc(db, "transactions", tx.id), {
        analysis: result,
        updatedAt: serverTimestamp()
      });
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `transactions/${tx.id}`);
    }
  };

  const handleUpdateStatus = async (status: TransactionStatus) => {
    if (!selectedTx) return;
    try {
      await updateDoc(doc(db, "transactions", selectedTx.id), {
        status,
        updatedAt: serverTimestamp()
      });
      setSelectedTx(prev => prev ? { ...prev, status } : null);
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `transactions/${selectedTx.id}`);
    }
  };

  const getStatusColor = (status: TransactionStatus) => {
    switch (status) {
      case TransactionStatus.APPROVED: return "text-emerald-400 bg-emerald-400/10 border-emerald-400/20";
      case TransactionStatus.FLAGGED: return "text-amber-400 bg-amber-400/10 border-amber-400/20";
      case TransactionStatus.BLOCKED: return "text-rose-400 bg-rose-400/10 border-rose-400/20";
      default: return "text-slate-400 bg-slate-400/10 border-slate-400/20";
    }
  };

  const getRiskColor = (level: RiskLevel) => {
    switch (level) {
      case RiskLevel.LOW: return "text-emerald-400";
      case RiskLevel.MEDIUM: return "text-amber-400";
      case RiskLevel.HIGH: return "text-orange-400";
      case RiskLevel.CRITICAL: return "text-rose-500";
    }
  };

  return (
    <div className="min-h-screen text-[#E4E3E0] font-sans selection:bg-rose-500/30">
      {authLoading && (
        <div className="fixed inset-0 z-[100] bg-[#0A0A0C] flex flex-col items-center justify-center gap-6">
          <div className="relative">
            <Activity size={64} className="text-rose-600 animate-spin opacity-20" />
            <Activity size={64} className="text-rose-500 animate-pulse absolute inset-0" />
          </div>
          <p className="text-xs font-mono text-white uppercase tracking-[0.5em] font-black animate-pulse">Initializing Sentinel Neural Core</p>
        </div>
      )}

      {/* Top Navigation */}
      <nav className="border-b border-white/5 bg-[#0C0C0E]/60 backdrop-blur-xl sticky top-0 z-50 px-8 py-5 flex items-center justify-between">
        <div className="flex items-center gap-5">
          <div className="relative group">
            <div className="absolute -inset-1 bg-rose-600 rounded-xl blur opacity-30 group-hover:opacity-60 transition duration-1000"></div>
            <div className="relative w-12 h-12 bg-rose-600 rounded-xl flex items-center justify-center shadow-2xl border border-white/10">
              <ShieldAlert size={28} className="text-white" />
            </div>
          </div>
          <div className="space-y-0.5">
            <h1 className="text-2xl font-black tracking-tighter text-white flex items-center gap-1.5">
              SENTINEL <span className="text-rose-500">AI</span>
            </h1>
            <div className="flex items-center gap-2">
               <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
               <p className="text-[10px] uppercase tracking-[0.4em] font-mono text-slate-500 font-black">Global Threat Protocol Active</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-8">
          {user ? (
            <>
              <button 
                onClick={handleBatchInsights}
                disabled={isGeneratingBatch}
                className="flex items-center gap-2.5 px-5 py-2.5 bg-white/5 border border-white/10 rounded-2xl text-[10px] font-mono font-bold text-slate-300 hover:text-white transition-all hover:bg-white/10 hover:border-rose-500/30 disabled:opacity-50"
              >
                {isGeneratingBatch ? <Activity size={14} className="animate-spin text-rose-500" /> : <BrainCircuit size={16} className="text-rose-500" />}
                SYSTEM ANALYTICS
              </button>
              <div className="flex flex-col items-end">
                 <p className="text-[10px] font-mono text-slate-500 font-bold uppercase tracking-widest">{user.email?.split('@')[0]}</p>
                 <button onClick={logout} className="text-[9px] font-mono text-rose-500 hover:text-rose-400 font-black uppercase tracking-widest transition-colors">Terminate Session</button>
              </div>
              <div className="w-10 h-10 rounded-full border-2 border-white/5 p-0.5 overflow-hidden ring-2 ring-emerald-500/10">
                 <img src={`https://api.dicebear.com/7.x/identicon/svg?seed=${user.uid}`} alt="avatar" className="w-full h-full rounded-full" />
              </div>
            </>
          ) : (
            <button 
              onClick={loginWithGoogle}
              className="flex items-center gap-2.5 px-8 py-3 bg-white hover:bg-rose-500 text-black hover:text-white rounded-2xl text-xs font-black uppercase tracking-widest transition-all hover:scale-105 active:scale-95 shadow-xl shadow-white/5"
            >
              <LogIn size={18} />
              Analyst Authentication
            </button>
          )}
        </div>
      </nav>

      <AnimatePresence mode="wait">
        {batchInsights && (
          <motion.div 
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="border-b border-rose-500/30 bg-rose-500/5 backdrop-blur-2xl overflow-hidden shadow-2xl shadow-rose-950/20"
          >
            <div className="max-w-[1600px] mx-auto px-10 py-10 flex items-start justify-between gap-12">
              <div className="flex items-start gap-8">
                <div className="w-14 h-14 rounded-2xl bg-rose-600/20 flex items-center justify-center shrink-0 border border-rose-600/30 relative overflow-hidden group">
                  <div className="absolute inset-0 bg-rose-500/20 group-hover:translate-y-full transition-transform duration-1000"></div>
                  <BrainCircuit size={28} className="text-rose-500 relative z-10" />
                </div>
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <h4 className="text-[12px] font-mono uppercase tracking-[.4em] text-rose-500 font-black">Neural Network Assessment</h4>
                    <span className="px-2 py-0.5 bg-rose-500/10 rounded text-[9px] font-mono text-rose-500 border border-rose-500/20 uppercase">Confidence 98.4%</span>
                  </div>
                  <div className="text-base text-slate-200 max-w-5xl leading-relaxed whitespace-pre-wrap font-medium">
                    {batchInsights}
                  </div>
                </div>
              </div>
              <button 
                onClick={() => setBatchInsights(null)}
                className="p-3 hover:bg-rose-500/10 rounded-2xl transition-all text-slate-500 hover:text-white"
              >
                <XCircle size={28} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="max-w-[1600px] mx-auto p-10 grid grid-cols-12 gap-10">
        {!user ? (
          <section className="col-span-12 flex flex-col items-center justify-center min-h-[65vh] gap-10 text-center relative group">
             <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-96 bg-rose-500/5 blur-[120px] rounded-full pointer-events-none"></div>
             <motion.div 
               initial={{ scale: 0.8, opacity: 0 }}
               animate={{ scale: 1, opacity: 1 }}
               className="w-32 h-32 bg-rose-600 rounded-[40px] flex items-center justify-center border-4 border-white/10 relative shadow-2xl shadow-rose-900/40"
             >
                <ShieldAlert size={64} className="text-white" />
                <div className="absolute -inset-4 border border-rose-600/20 rounded-[50px] animate-pulse"></div>
             </motion.div>
             <div className="space-y-6 relative z-10">
               <h2 className="text-6xl font-black text-white tracking-tighter uppercase">Clearance <span className="text-rose-600">Denied</span></h2>
               <p className="text-slate-400 max-w-lg mx-auto text-lg font-medium leading-relaxed opacity-70">
                 The Sentinel AI dashboard is a restricted environment. Please verify your forensic analyst credentials to initialize the fraud detection interface.
               </p>
             </div>
             <button 
              onClick={loginWithGoogle}
              className="px-12 py-5 bg-white hover:bg-rose-600 text-black hover:text-white rounded-3xl text-sm font-black uppercase tracking-[.3em] shadow-2xl transition-all hover:scale-105 active:scale-95 group relative z-10"
            >
              Start Authorization Flow
            </button>
          </section>
        ) : (
          <>
            <section className="col-span-12 lg:col-span-8 flex flex-col gap-10">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-8">
                {[
                  { label: "Throughput", value: stats.totalProcessed.toLocaleString(), icon: BarChart3, color: "rose", trend: "+12.5%" },
                  { label: "Flow Volume", value: `₹${stats.volume24h.toLocaleString()}`, icon: CreditCard, color: "rose", trend: "+3.2%" },
                  { label: "Anomalies", value: stats.fraudAlerts, icon: AlertTriangle, color: "rose", trend: "-5.1%" },
                  { label: "Neural Index", value: `${stats.avgRiskScore}%`, icon: Activity, color: "rose", trend: "Stable" },
                ].map((stat, i) => (
                  <motion.div
                    initial={{ opacity: 0, y: 30 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.1, duration: 0.6 }}
                    key={stat.label}
                    className="glass-card p-6 rounded-[32px] flex flex-col justify-between group overflow-hidden relative border-white/5 hover:border-rose-500/40 transition-all hover:shadow-2xl hover:shadow-rose-900/10"
                  >
                    <div className="flex items-center justify-between mb-4">
                       <div className="w-12 h-12 rounded-2xl bg-white/5 flex items-center justify-center group-hover:bg-rose-600/10 transition-colors">
                          <stat.icon className="text-rose-500" size={24} />
                       </div>
                       <span className="text-[10px] font-mono font-black text-rose-500 bg-rose-500/10 px-2 py-0.5 rounded uppercase">{stat.trend}</span>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase text-slate-500 font-mono font-black tracking-widest mb-1">{stat.label}</p>
                      <p className="text-3xl font-black text-white tracking-tighter">{stat.value}</p>
                    </div>
                  </motion.div>
                ))}
              </div>

              {/* Real-time Risk Chart */}
              <motion.div 
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.4 }}
                className="glass-card rounded-[40px] p-8 border-white/5 relative overflow-hidden"
              >
                 <div className="flex items-center justify-between mb-8">
                    <div className="flex items-center gap-4">
                       <div className="w-10 h-10 rounded-xl bg-emerald-500/10 flex items-center justify-center">
                          <TrendingUp size={20} className="text-emerald-500" />
                       </div>
                       <div>
                          <h3 className="text-sm font-black text-white uppercase tracking-widest">Neural Risk Projection</h3>
                          <p className="text-[10px] font-mono text-slate-500 font-bold uppercase">Real-time threat evaluation timeline</p>
                       </div>
                    </div>
                 </div>
                 <div className="h-[240px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                       <AreaChart data={riskData}>
                          <defs>
                             <linearGradient id="colorRisk" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#E11D48" stopOpacity={0.3}/>
                                <stop offset="95%" stopColor="#E11D48" stopOpacity={0}/>
                             </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="#ffffff05" vertical={false} />
                          <XAxis 
                             dataKey="time" 
                             stroke="#475569" 
                             fontSize={10} 
                             tickLine={false} 
                             axisLine={false} 
                             dy={10}
                          />
                          <YAxis 
                             stroke="#475569" 
                             fontSize={10} 
                             tickLine={false} 
                             axisLine={false} 
                             domain={[0, 100]}
                          />
                          <Tooltip 
                             contentStyle={{ backgroundColor: '#151518', borderRadius: '16px', border: '1px solid #ffffff10', fontSize: '10px', fontFamily: 'JetBrains Mono', fontWeight: 'bold' }}
                             itemStyle={{ color: '#E11D48' }}
                          />
                          <Area 
                             type="monotone" 
                             dataKey="risk" 
                             stroke="#E11D48" 
                             strokeWidth={3} 
                             fillOpacity={1} 
                             fill="url(#colorRisk)" 
                             animationDuration={2000}
                          />
                       </AreaChart>
                    </ResponsiveContainer>
                 </div>
              </motion.div>

              <div className="glass-card rounded-[40px] flex flex-col overflow-hidden border-white/5">
                <div className="px-10 py-8 border-b border-white/5 flex items-center justify-between bg-white/[0.01]">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-2xl bg-white/5 flex items-center justify-center">
                      <Terminal size={18} className="text-rose-500" />
                    </div>
                    <div>
                        <h2 className="text-sm font-black uppercase tracking-[.3em] text-white">Digital Signal Feed</h2>
                        <p className="text-[10px] font-mono text-slate-500 font-bold uppercase">Processing global vector packets</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-10 text-[11px] font-mono font-black">
                    <div className="flex flex-col items-end">
                      <span className="text-slate-600 text-[9px] uppercase tracking-widest mb-1">Queue Load</span>
                      <span className="text-white">50 PACKETS</span>
                    </div>
                    <div className="flex items-center gap-2">
                       <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping"></div>
                       <span className="text-emerald-500 uppercase font-black">Active Link</span>
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="text-[11px] uppercase font-mono text-slate-500 border-b border-white/5 bg-white/[0.01]">
                        <th className="px-10 py-6 font-black tracking-widest">Temporal ID</th>
                        <th className="px-10 py-6 font-black tracking-widest">Entity Signature</th>
                        <th className="px-10 py-6 font-black tracking-widest">Amount</th>
                        <th className="px-10 py-6 font-black tracking-widest text-center">Threat Level</th>
                        <th className="px-10 py-6 font-black tracking-widest text-right">Cmd</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      <AnimatePresence initial={false}>
                        {transactions.map((tx, idx) => (
                          <motion.tr
                            layout
                            initial={{ opacity: 0, x: -30 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.3 } }}
                            transition={{ type: "spring", stiffness: 350, damping: 40, delay: idx < 10 ? idx * 0.05 : 0 }}
                            key={tx.id}
                            onClick={() => setSelectedTx(tx)}
                            className={`group cursor-pointer transition-all relative overflow-hidden ${selectedTx?.id === tx.id ? "bg-rose-500/[0.08]" : "hover:bg-white/[0.02]"}`}
                          >
                            <td className="px-10 py-8">
                              <div className="flex items-center gap-4">
                                 <Clock size={16} className="text-slate-600 group-hover:text-rose-500 transition-colors" />
                                 <span className="text-xs font-mono font-black text-slate-400 group-hover:text-white transition-colors">{new Date(tx.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                              </div>
                            </td>
                            <td className="px-10 py-8">
                              <div>
                                <p className="text-base font-black text-white group-hover:text-rose-500 transition-colors tracking-tight">{tx.merchant}</p>
                                <span className="inline-block px-2 py-0.5 mt-2 bg-white/5 rounded text-[10px] text-slate-500 font-mono font-black border border-white/5 tracking-wider uppercase">{tx.category}</span>
                              </div>
                            </td>
                            <td className="px-10 py-8">
                              <p className="text-lg font-black text-white">₹{tx.amount.toLocaleString()}</p>
                            </td>
                            <td className="px-10 py-8">
                              <div className="flex flex-col items-center gap-2">
                                <div className={`px-3 py-1 rounded-full text-[10px] font-mono font-black uppercase tracking-widest border ${getRiskColor(tx.riskLevel)} bg-current/5`}>
                                  {tx.riskLevel}
                                </div>
                                <div className="w-24 h-1 bg-white/5 rounded-full relative overflow-hidden">
                                   <div className={`absolute top-0 left-0 h-full bg-rose-500 transition-all duration-1000`} style={{ width: `${tx.riskScore}%` }}></div>
                                </div>
                              </div>
                            </td>
                            <td className="px-10 py-8 text-right">
                              <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-white/5 border border-white/5 group-hover:bg-rose-600 group-hover:scale-110 transition-all shadow-xl group-hover:shadow-rose-900/40">
                                <ChevronRight size={20} className="text-slate-500 group-hover:text-white" />
                              </div>
                            </td>
                          </motion.tr>
                        ))}
                      </AnimatePresence>
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            <section className="col-span-12 lg:col-span-4 flex flex-col gap-10">
              <div className={`glass-card rounded-[48px] flex flex-col min-h-[800px] sticky top-36 overflow-hidden transition-all duration-700 ${selectedTx ? 'border-rose-500/30 shadow-2xl shadow-rose-900/20' : 'opacity-40'}`}>
                 <div className="p-8 border-b border-white/5 flex items-center justify-between bg-white/[0.03]">
                    <div className="flex items-center gap-4">
                      <div className="w-14 h-14 rounded-2xl bg-rose-500/10 flex items-center justify-center border border-rose-500/20">
                        <BrainCircuit size={28} className="text-rose-500" />
                      </div>
                      <div>
                        <h2 className="text-sm font-black uppercase tracking-[.3em] text-white">Neural Triage</h2>
                        <p className="text-[10px] font-mono text-slate-500 font-bold uppercase">Analytic Verification Unit</p>
                      </div>
                    </div>
                    {selectedTx && (
                      <div className={`px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest border ${getStatusColor(selectedTx.status)} shadow-lg`}>
                        {selectedTx.status}
                      </div>
                    )}
                 </div>

                 {selectedTx ? (
                   <div className={`flex-1 flex flex-col p-10 gap-10 overflow-y-auto ${isAnalyzing ? 'scanline' : ''}`}>
                     <div className="space-y-2">
                        <h3 className="text-4xl font-black text-white tracking-tighter uppercase">{selectedTx.merchant}</h3>
                        <p className="text-[11px] text-slate-400 font-mono tracking-[0.3em] font-black flex items-center gap-3">
                           VECTOR_ID: <span className="text-rose-500">{selectedTx.id.toUpperCase()}</span>
                        </p>
                     </div>

                     <div className="grid grid-cols-2 gap-6">
                       <div className="glass-card bg-white/[0.02] p-6 rounded-3xl border border-white/5 relative overflow-hidden group">
                          <div className="absolute top-0 right-0 p-3 opacity-5 scale-150 rotate-12 transition-transform group-hover:rotate-45">
                            <Zap size={60} />
                          </div>
                          <p className="text-[11px] uppercase text-slate-500 font-mono font-black tracking-widest mb-3">Triage Verdict</p>
                          <p className={`text-2xl font-black flex items-center gap-2 ${getRiskColor(selectedTx.riskLevel)}`}>
                            {selectedTx.riskLevel.toUpperCase()}
                          </p>
                       </div>
                       <div className="glass-card bg-white/[0.02] p-6 rounded-3xl border border-white/5 relative group">
                          <div className="absolute top-0 right-0 p-3 opacity-5 scale-150 -rotate-12 group-hover:rotate-0 transition-transform">
                             <Cpu size={60} />
                          </div>
                          <p className="text-[11px] uppercase text-slate-500 font-mono font-black tracking-widest mb-3">Threat Confidence</p>
                          <p className="text-4xl font-black text-white font-mono">{selectedTx.riskScore}<span className="text-xs text-slate-600 ml-1">/100</span></p>
                       </div>
                     </div>

                     <div className="space-y-8">
                        <div className="flex items-start gap-6">
                          <div className="w-14 h-14 rounded-2xl bg-white/5 flex items-center justify-center shrink-0 border border-white/10 group hover:border-emerald-500/30 transition-colors">
                            <MapPin size={24} className="text-slate-500 group-hover:text-emerald-500" />
                          </div>
                          <div className="space-y-1">
                            <p className="text-[11px] font-mono font-black uppercase tracking-[.2em] text-slate-500">Terminal Coordinates</p>
                            <p className="text-lg text-slate-100 font-black">{selectedTx.location.city}, {selectedTx.location.country}</p>
                          </div>
                        </div>
                        <div className="flex items-start gap-6">
                          <div className="w-14 h-14 rounded-2xl bg-white/5 flex items-center justify-center shrink-0 border border-white/10 group hover:border-rose-500/30 transition-colors">
                            <CreditCard size={24} className="text-slate-500 group-hover:text-rose-500" />
                          </div>
                          <div className="space-y-1">
                            <p className="text-[11px] font-mono font-black uppercase tracking-[.2em] text-slate-500">Card Fingerprint</p>
                            <p className="text-lg text-slate-100 font-black">{selectedTx.cardType} SHA-256 <span className="text-rose-500">•••• {selectedTx.lastFour}</span></p>
                          </div>
                        </div>
                     </div>

                     <div className="pt-6 relative">
                        <div className="absolute -inset-1 bg-gradient-to-r from-rose-600 to-amber-600 rounded-[32px] blur opacity-20 transition-opacity duration-1000"></div>
                        <button
                          onClick={() => handleAnalyze(selectedTx)}
                          disabled={isAnalyzing}
                          className="w-full py-6 bg-rose-600 hover:bg-rose-500 disabled:bg-rose-900/50 text-white rounded-[32px] text-sm font-black uppercase tracking-[.4em] transition-all hover:scale-[1.02] active:scale-[0.98] shadow-2xl shadow-rose-900/30 flex items-center justify-center gap-4 relative group overflow-hidden"
                        >
                          {isAnalyzing ? (
                            <>
                              <Activity size={20} className="animate-spin" />
                              Synchronizing Forensics...
                            </>
                          ) : (
                            <>
                              <BrainCircuit size={22} className="group-hover:rotate-12 transition-transform" />
                              Invoke Deep neural Analysis
                            </>
                          )}
                        </button>
                     </div>

                     <AnimatePresence>
                       {(aiAnalysis || selectedTx.analysis) && (
                         <motion.div
                           initial={{ opacity: 0, y: 30 }}
                           animate={{ opacity: 1, y: 0 }}
                           className="p-8 bg-rose-500/5 border border-rose-500/20 rounded-[40px] relative overflow-hidden group shadow-2xl"
                         >
                           <div className="absolute top-0 right-0 p-6 opacity-5 rotate-12">
                              <ShieldAlert size={64} className="text-rose-500" />
                           </div>
                           <div className="relative z-10">
                             <div className="flex items-center gap-3 mb-5">
                                <div className="w-2 h-2 rounded-full bg-rose-500 animate-pulse ring-8 ring-rose-500/10"></div>
                                <span className="text-[11px] font-black font-mono text-rose-500 uppercase tracking-[.4em]">
                                   Network Intelligence Report
                                </span>
                             </div>
                             <p className="text-lg leading-relaxed text-slate-200 font-bold italic opacity-90">
                               "{aiAnalysis || selectedTx.analysis}"
                             </p>
                           </div>
                         </motion.div>
                       )}
                     </AnimatePresence>
                   </div>
                 ) : (
                   <div className="flex-1 flex flex-col items-center justify-center text-center p-16 bg-[radial-gradient(circle_at_center,rgba(225,29,72,0.04)_0%,transparent_75%)]">
                     <div className="w-32 h-32 rounded-[48px] bg-white/[0.02] border border-white/5 flex items-center justify-center mb-10 text-slate-800 rotate-12 transition-transform hover:rotate-0 shadow-2xl relative group">
                        <ShieldAlert size={64} />
                        <div className="absolute inset-0 bg-rose-500/5 blur-3xl rounded-full opacity-0 group-hover:opacity-100 transition-opacity"></div>
                     </div>
                     <h3 className="text-white font-black text-sm uppercase tracking-[.5em] mb-4 opacity-50">Interface Standby</h3>
                     <p className="text-slate-500 text-[13px] max-w-[280px] font-bold leading-relaxed tracking-wider opacity-60">
                       Awaiting selection of a transaction signature from the signal feed to initialize forensic neural triage.
                     </p>
                   </div>
                 )}
              </div>
            </section>
          </>
        )}
      </main>

      {/* Footer Connectivity Bar */}
      <footer className="fixed bottom-0 left-0 right-0 bg-[#0A0A0C]/90 backdrop-blur-2xl border-t border-white/5 px-10 py-4 flex items-center justify-between text-[11px] font-mono text-slate-500 z-50">
        <div className="flex items-center gap-12">
          <div className="flex items-center gap-3">
            <span className="w-2 h-2 rounded-full bg-emerald-500 ring-4 ring-emerald-500/20"></span> 
            <span className="font-black tracking-[.3em] uppercase text-white opacity-80">Kernel Sync Nominal</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="w-2 h-2 rounded-full bg-rose-500 ring-4 ring-rose-500/20"></span> 
            <span className="font-black tracking-[.3em] uppercase text-white opacity-80">Active Guard Enabled</span>
          </div>
        </div>
        <div className="flex items-center gap-12 font-black opacity-60">
          <div className="flex gap-8">
             <div className="flex items-center gap-2">
                <span className="text-slate-600">LOC</span>
                <span className="text-white">NODE_HK_04</span>
             </div>
             <div className="flex items-center gap-2">
                <span className="text-slate-600">RTT</span>
                <span className="text-white">5.1 MS</span>
             </div>
          </div>
          <span className="text-rose-500 tracking-[.4em] px-3 py-1 bg-rose-500/10 rounded-lg border border-rose-500/20 uppercase font-black">Encrypted Tunnel Active</span>
        </div>
      </footer>
    </div>
  );
}
