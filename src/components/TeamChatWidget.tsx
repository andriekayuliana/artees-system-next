'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { initializeApp, getApps } from 'firebase/app';
import {
  getDatabase,
  ref,
  query,
  limitToLast,
  onChildAdded,
  push,
  serverTimestamp,
  off,
} from 'firebase/database';
import type { SessionUser } from '@/lib/auth';
import { MessageCircle, X, Camera, Send } from 'lucide-react';

const FIREBASE_CFG = {
  apiKey: 'AIzaSyCZTjrAJ1Nrpkw9qilEM3E-4TJsmCK91Pc',
  authDomain: 'artees-chat.firebaseapp.com',
  databaseURL: 'https://artees-chat-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'artees-chat',
  storageBucket: 'artees-chat.firebasestorage.app',
  messagingSenderId: '24721836650',
  appId: '1:24721836650:web:827bd4ad810a1896415813',
};

type ChatMessage = {
  key: string;
  userId: string;
  nama: string;
  role: string;
  text?: string;
  image?: string;
  ts?: number;
};

const ALL_ROOMS = [
  { id: 'ALL', label: '🌐 Umum' },
  { id: 'KEPALA_PRODUKSI', label: '🏭 Kep. Produksi' },
  { id: 'SUBLIM', label: '🎨 Sublim' },
  { id: 'CUTTING', label: '✂️ Cutting' },
  { id: 'QC', label: '🔍 QC/Press' },
  { id: 'PACKING', label: '📦 Packing' },
  { id: 'ADMIN', label: '🧾 Admin' },
  { id: 'OWNER', label: '👑 Owner' },
];

function compressImageDataUrl(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 800;
        let w = img.width || 800;
        let h = img.height || 800;
        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const out = canvas.toDataURL('image/jpeg', 0.72);
          resolve(out.length < dataUrl.length ? out : dataUrl);
          return;
        }
        resolve(dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve('');
    img.src = dataUrl;
  });
}

export default function TeamChatWidget({ user }: { user: SessionUser }) {
  const roleUp = (user.role || 'ADMIN').toUpperCase();
  const rooms = useMemo(() => {
    if (roleUp === 'OWNER' || roleUp === 'ADMIN' || roleUp === 'SUPERADMIN' || roleUp === 'ADMIN_OPERASIONAL') {
      return ALL_ROOMS;
    }
    if (
      roleUp === 'KEPALA_PRODUKSI' ||
      roleUp === 'HEAD_OF_PRODUCTION' ||
      roleUp === 'KADIV_PRODUKSI' ||
      roleUp === 'PRODUCTION_LEAD'
    ) {
      return ALL_ROOMS.filter((r) => r.id !== 'OWNER');
    }
    const own = ALL_ROOMS.find((r) => r.id === roleUp);
    return own ? [ALL_ROOMS[0], own] : [ALL_ROOMS[0], { id: roleUp, label: `💬 ${roleUp}` }];
  }, [roleUp]);

  const [isOpen, setIsOpen] = useState(false);
  const [activeRoom, setActiveRoom] = useState<string>(
    roleUp !== 'OWNER' && roleUp !== 'ADMIN' && rooms.length > 1 ? rooms[1].id : 'ALL'
  );
  const [messagesByRoom, setMessagesByRoom] = useState<Record<string, ChatMessage[]>>({});
  const [unreadByRoom, setUnreadByRoom] = useState<Record<string, number>>({});
  const [text, setText] = useState('');
  const [pendingImage, setPendingImage] = useState('');
  const [zoomMsg, setZoomMsg] = useState<ChatMessage | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const msgEndRef = useRef<HTMLDivElement | null>(null);
  const isOpenRef = useRef(isOpen);
  const activeRoomRef = useRef(activeRoom);
  isOpenRef.current = isOpen;
  activeRoomRef.current = activeRoom;

  useEffect(() => {
    const app = getApps().length === 0 ? initializeApp(FIREBASE_CFG) : getApps()[0];
    const db = getDatabase(app);
    const startTs = Date.now() - 3000;

    const cleanups: Array<() => void> = [];
    rooms.forEach((rm) => {
      const q = query(ref(db, `team_chat/${rm.id}`), limitToLast(60));
      const unsub = onChildAdded(q, (snap) => {
        const val = snap.val();
        if (!val || !snap.key) return;
        const msg: ChatMessage = {
          key: snap.key,
          userId: String(val.userId || ''),
          nama: String(val.nama || 'Tim'),
          role: String(val.role || '-'),
          text: val.text ? String(val.text) : '',
          image: val.image ? String(val.image) : undefined,
          ts: typeof val.ts === 'number' ? val.ts : Date.now(),
        };

        setMessagesByRoom((prev) => {
          const cur = prev[rm.id] || [];
          if (cur.some((x) => x.key === msg.key)) return prev;
          return { ...prev, [rm.id]: [...cur, msg].slice(-80) };
        });

        const isOwn = msg.userId === user.userId || msg.userId === user.username;
        if ((msg.ts || 0) >= startTs && !isOwn && (!isOpenRef.current || activeRoomRef.current !== rm.id)) {
          setUnreadByRoom((prev) => ({ ...prev, [rm.id]: (prev[rm.id] || 0) + 1 }));
        }
      });
      cleanups.push(() => {
        try {
          off(q);
          unsub();
        } catch {}
      });
    });

    return () => cleanups.forEach((fn) => fn());
  }, [rooms, user.userId, user.username]);

  useEffect(() => {
    if (isOpen) {
      msgEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isOpen, activeRoom, messagesByRoom]);

  const totalUnread = Object.values(unreadByRoom).reduce((a, b) => a + b, 0);
  const currentMsgs = messagesByRoom[activeRoom] || [];

  async function handleFile(file: File | null | undefined) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      alert('Ukuran gambar maksimal 5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const compressed = await compressImageDataUrl(String(ev.target?.result || ''));
      if (compressed) setPendingImage(compressed);
    };
    reader.readAsDataURL(file);
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const cleanText = text.trim();
    if (!cleanText && !pendingImage) return;
    const app = getApps().length === 0 ? initializeApp(FIREBASE_CFG) : getApps()[0];
    const db = getDatabase(app);
    const payload: Record<string, unknown> = {
      userId: user.userId || user.username,
      nama: user.namaLengkap || user.username,
      role: user.role || '-',
      text: cleanText.slice(0, 500),
      ts: serverTimestamp(),
    };
    if (pendingImage) payload.image = pendingImage;
    setText('');
    setPendingImage('');
    await push(ref(db, `team_chat/${activeRoom}`), payload);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          const next = !isOpen;
          setIsOpen(next);
          if (next) setUnreadByRoom((p) => ({ ...p, [activeRoom]: 0 }));
        }}
        className="fixed bottom-5 right-5 z-40 rounded-full bg-gradient-to-r from-indigo-600 to-indigo-900 text-white px-4 py-2.5 shadow-xl flex items-center gap-2 text-xs font-extrabold cursor-pointer hover:scale-105 transition"
      >
        <MessageCircle className="w-4 h-4" />
        <span>Chat Tim</span>
        {totalUnread > 0 && (
          <span className="px-1.5 py-0.5 rounded-full bg-red-500 text-white text-[10px] font-black">
            {totalUnread > 99 ? '99+' : totalUnread}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="fixed bottom-20 right-5 z-40 w-[360px] max-w-[94vw] h-[480px] max-h-[76vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
          <div className="bg-gradient-to-r from-indigo-950 to-indigo-600 text-white px-4 py-3 flex items-center justify-between">
            <div>
              <div className="text-sm font-extrabold">💬 Live Chat Grup Tim</div>
              <div className="text-[10px] text-indigo-100">
                <span className="text-emerald-400">●</span> Real-Time Firebase • {user.role}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="px-2.5 py-2 border-b border-slate-200 flex gap-1.5 overflow-x-auto bg-white">
            {rooms.map((rm) => {
              const active = rm.id === activeRoom;
              const badge = unreadByRoom[rm.id] || 0;
              return (
                <button
                  key={rm.id}
                  type="button"
                  onClick={() => {
                    setActiveRoom(rm.id);
                    setUnreadByRoom((p) => ({ ...p, [rm.id]: 0 }));
                  }}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap flex items-center gap-1 cursor-pointer ${
                    active ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <span>{rm.label}</span>
                  {badge > 0 && <span className="px-1.5 rounded-full bg-red-500 text-white text-[9px]">{badge}</span>}
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto p-3 bg-slate-50 space-y-2">
            {currentMsgs.length === 0 ? (
              <div className="h-full flex items-center justify-center text-center text-xs text-slate-400 px-4">
                Belum ada pesan di grup <strong>{activeRoom}</strong>. Mulai koordinasi tim di sini!
              </div>
            ) : (
              currentMsgs.map((m) => {
                const isOwn = m.userId === user.userId || m.userId === user.username;
                const dt = m.ts ? new Date(m.ts) : new Date();
                const hh = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
                return (
                  <div key={m.key} className={`flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}>
                    {!isOwn && (
                      <div className="text-[10px] text-slate-500 mb-0.5 px-1">
                        <strong>{m.nama}</strong> • <span className="text-indigo-600 font-bold">{m.role}</span>
                      </div>
                    )}
                    <div
                      className={`max-w-[84%] px-3 py-2 rounded-xl text-xs break-words ${
                        isOwn
                          ? 'bg-indigo-600 text-white rounded-br-sm'
                          : 'bg-white text-slate-900 border border-slate-200 rounded-bl-sm'
                      }`}
                    >
                      {m.image && (
                        <img
                          src={m.image}
                          alt="Chat photo"
                          onClick={() => setZoomMsg(m)}
                          className="max-h-44 rounded-lg mb-1.5 cursor-pointer object-cover"
                        />
                      )}
                      {m.text && <div>{m.text}</div>}
                      <div className="text-[9px] opacity-75 text-right mt-1">{hh}</div>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={msgEndRef} />
          </div>

          {pendingImage && (
            <div className="px-3 py-1.5 bg-slate-100 border-t border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <img src={pendingImage} alt="Preview" className="w-10 h-10 rounded object-cover border" />
                <span className="text-[11px] font-semibold text-slate-700">Gambar siap dikirim</span>
              </div>
              <button
                type="button"
                onClick={() => setPendingImage('')}
                className="text-[11px] font-bold text-red-600 px-2 py-0.5 bg-white rounded border cursor-pointer"
              >
                ✕ Batal
              </button>
            </div>
          )}

          <form onSubmit={handleSend} className="p-2.5 bg-white border-t border-slate-200 flex items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                handleFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Kirim Gambar (atau Paste Ctrl+V)"
              className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
            </button>
            <input
              type="text"
              value={text}
              maxLength={500}
              onChange={(e) => setText(e.target.value)}
              onPaste={(e) => {
                const items = e.clipboardData?.items;
                if (!items) return;
                for (let i = 0; i < items.length; i++) {
                  if (items[i].type.startsWith('image/')) {
                    e.preventDefault();
                    handleFile(items[i].getAsFile());
                    break;
                  }
                }
              }}
              placeholder="Tulis pesan / Paste foto (Ctrl+V)..."
              className="flex-1 px-2.5 py-2 text-xs rounded-lg border border-slate-200 focus:border-indigo-500 outline-none"
            />
            <button
              type="submit"
              className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {zoomMsg?.image && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
          onClick={() => setZoomMsg(null)}
        >
          <div className="bg-slate-900 rounded-2xl max-w-2xl w-full p-4 space-y-2" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between text-white text-xs font-bold">
              <span>📷 Foto dari {zoomMsg.nama} ({zoomMsg.role})</span>
              <button onClick={() => setZoomMsg(null)} className="px-2 py-1 rounded bg-white/10 cursor-pointer">✕</button>
            </div>
            <img src={zoomMsg.image} alt="Zoom" className="max-h-[75vh] mx-auto rounded-lg object-contain" />
            {zoomMsg.text && <p className="text-center text-xs text-slate-200">{zoomMsg.text}</p>}
          </div>
        </div>
      )}
    </>
  );
}
